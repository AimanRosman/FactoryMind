import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rmdir, unlink } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createIncidentApi, generateReport } from '../server/incidentReports.ts'
import { seedDemoEngineerHistory } from '../server/demoEngineerHistory.ts'
import { dispatchIncident, initialDispatch } from '../server/incidentDispatch.ts'
import { advanceSimulationClock, createSimulation, simulationReducer } from '../src/useSimulation.ts'

function captureIncident() {
  const baseline = advanceSimulationClock(createSimulation(), 2.5).state
  const triggered = simulationReducer(baseline, { type: 'inject', incidentId: randomUUID() })
  return advanceSimulationClock(triggered, 12).state.incidents[0]
}

test('a WhatsApp dispatch uses the group and dedicated call recipient without using SIP', async () => {
  const calls = []
  const alerts = []
  const options = {
    voiceProvider: 'whatsapp',
    apiKey: 'test-key',
    phone: '+14155550100',
    whatsappPhone: '+60123456789',
    whatsappGroupJid: '  120363123456789012@g.us  ',
    send: () => { throw new Error('Unexpected network request') },
    whatsappGroupPost: async (request) => {
      alerts.push(request)
      return { state: 'accepted', detail: 'Test WhatsApp group alert sent.' }
    },
    whatsappDial: async (request) => {
      calls.push(request)
      return { state: 'accepted', detail: 'Test WhatsApp recipient answered.' }
    },
  }
  const results = {}
  const report = { capture: captureIncident(), text: { summary: 'Simulated overload report summary.' } }
  await dispatchIncident(report, initialDispatch(options), options,
    (channel, result) => { results[channel] = result })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].phone, '+60123456789')
  assert.equal(calls[0].groupJid, '120363123456789012@g.us')
  assert.match(calls[0].facts, /simulated motor overload/)
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0].groupJid, calls[0].groupJid)
  assert.match(alerts[0].text, /Simulated overload report summary/)
  assert.ok(!alerts[0].text.includes(calls[0].phone))
  assert.deepEqual(alerts[0].report, report)
  assert.equal(results.voice.state, 'accepted')
  assert.equal(results.whatsappGroup.state, 'accepted')
})

test('a number used as a group JID fails the alert and leaves the WhatsApp call available', async () => {
  const options = {
    voiceProvider: 'whatsapp',
    apiKey: 'test-key',
    whatsappPhone: '+60123456789',
    whatsappGroupJid: '60123456789@s.whatsapp.net',
    whatsappGroupPost: () => { assert.fail('Invalid group JIDs must never reach the worker') },
    whatsappDial: async ({ groupJid }) => {
      assert.equal(groupJid, undefined)
      return { state: 'accepted', detail: 'Test WhatsApp recipient answered.' }
    },
  }
  const results = {}
  await dispatchIncident({ capture: captureIncident() }, initialDispatch(options), options,
    (channel, result) => { results[channel] = result })
  assert.equal(results.whatsappGroup.state, 'failed')
  assert.equal(results.voice.state, 'accepted')
})

async function startApi(databasePath, options = {}) {
  const api = createIncidentApi({ ...options, databasePath })
  const server = createServer((request, response) => {
    api.middleware(request, response, () => { response.writeHead(404).end() })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    request(path = '', method = 'GET', body, headers = {}) {
      return fetch(`http://127.0.0.1:${server.address().port}/api/incidents${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    },
    async close() {
      await new Promise((resolve) => server.close(resolve))
      api.close()
    },
  }
}

test('incident API retains confirmed causes across restarts and suggests them on the next report', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'factorymind-test-'))
  const databasePath = join(directory, 'incidents.sqlite')
  let api = await startApi(databasePath)
  try {
    const capture = captureIncident()
    const create = await api.request('', 'POST', capture)
    assert.equal(create.status, 200)
    const report = await create.json()
    assert.equal(report.source, 'demo')
    assert.equal(report.dispatch.whatsappGroup.state, 'skipped')
    assert.equal(report.dispatch.voice.state, 'skipped')
    assert.deepEqual(report.suggestions, [])
    const duplicate = await api.request('', 'POST', capture)
    assert.deepEqual(await duplicate.json(), report)
    const invalid = await api.request('', 'POST', { ...capture, after: [] })
    assert.equal(invalid.status, 400)
    const saved = await api.request(`/${capture.id}`, 'PUT', { cause: '  Carton jam  ' })
    assert.equal((await saved.json()).confirmedCause, 'Carton jam')
    await api.close()
    const { onCall, shift, voice } = report.dispatch
    const legacyDispatch = { onCall, shift, voice, teams: { state: 'accepted', detail: 'Teams alert sent.' } }
    const database = new DatabaseSync(databasePath)
    try {
      database.prepare('UPDATE simulated_overloads SET report = ? WHERE id = ?')
        .run(JSON.stringify({ ...report, dispatch: legacyDispatch }), capture.id)
    } finally {
      database.close()
    }
    api = await startApi(databasePath)
    const list = await api.request()
    const [stored] = await list.json()
    assert.equal(stored.confirmedCause, 'Carton jam')
    assert.deepEqual(stored.dispatch, legacyDispatch)
    const repeat = await api.request('', 'POST', captureIncident())
    assert.equal(repeat.status, 200)
    assert.deepEqual((await repeat.json()).suggestions, [{ cause: 'Carton jam', count: 1, total: 1 }])
  } finally {
    await api.close()
    await unlink(databasePath)
    await rmdir(directory)
  }
})

test('mock engineer replies are seeded once and later confirmations update the case frequencies', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'factorymind-history-'))
  const databasePath = join(directory, 'incidents.sqlite')
  const alerts = []
  const api = await startApi(databasePath, { dispatch: {
    whatsappGroupJid: '120363123456789012@g.us',
    whatsappGroupPost: async ({ text }) => {
      alerts.push(text)
      return { state: 'accepted', detail: 'Test alert sent.' }
    },
  } })
  try {
    const db = new DatabaseSync(databasePath)
    try {
      assert.equal(seedDemoEngineerHistory(db), 10)
      assert.equal(seedDemoEngineerHistory(db), 0)
    } finally {
      db.close()
    }
    const capture = captureIncident()
    const first = await api.request('', 'POST', capture)
    assert.equal(first.status, 200)
    const report = await first.json()
    assert.equal(report.mockHistoryCount, 10)
    assert.equal(report.confirmedCause, null)
    assert.deepEqual(report.suggestions, [
      { cause: 'Carton jam at conveyor roller', count: 6, total: 10 },
      { cause: 'Conveyor belt misalignment', count: 3, total: 10 },
      { cause: 'Worn motor bearing', count: 1, total: 10 },
    ])
    assert.match(alerts[0], /10 mock engineer replies/)
    assert.match(alerts[0], /Carton jam at conveyor roller · 60% \(6\/10\)/)
    const question = await api.request(`/${capture.id}`, 'PUT', { cause: 'What is the reason' })
    assert.equal(question.status, 400)
    const dbWithLegacyReport = new DatabaseSync(databasePath)
    try {
      dbWithLegacyReport.prepare('INSERT INTO simulated_overloads (id, report, confirmed_cause) VALUES (?, ?, ?)')
        .run(randomUUID(), JSON.stringify(report), 'what is the reason')
    } finally {
      dbWithLegacyReport.close()
    }
    const saved = await api.request(`/${capture.id}`, 'PUT', { cause: 'Carton jam at conveyor roller' })
    assert.equal(saved.status, 200)
    const repeat = await api.request('', 'POST', captureIncident())
    assert.equal(repeat.status, 200)
    const next = await repeat.json()
    assert.equal(next.mockHistoryCount, 10)
    assert.deepEqual(next.suggestions.map(({ count, total }) => [count, total]), [[7, 11], [3, 11], [1, 11]])
    assert.match(alerts[1], /Carton jam at conveyor roller · 64% \(7\/11\)/)
  } finally {
    await api.close()
    await unlink(databasePath)
    await rmdir(directory)
  }
})

test('a saved overload forwards one report for the WhatsApp PDF and dials the SIP test phone', async () => {
  const order = []
  const alerts = []
  const capture = captureIncident()
  const whatsappGroupJid = '120363123456789012@g.us'
  const phone = '+14155550123'
  const api = await startApi(':memory:', {
    apiKey: 'fake-openai-key',
    dispatch: {
      onCallName: 'Test engineer', whatsappGroupJid, phone,
      sipProvider: 'sips:sip.example.com:5061', sipCallerNumber: '+14155550100',
      sipUsername: 'fake-user', sipPassword: 'fake-password',
      whatsappGroupPost: async ({ groupJid, text, report }) => {
        order.push('whatsapp-group')
        alerts.push(report)
        assert.equal(groupJid, whatsappGroupJid)
        assert.match(text, /Test engineer/)
        assert.match(text, /simulated motor overload/i)
        assert.match(text, /Simulated report\./)
        assert.ok(text.includes(capture.id.slice(0, 8)))
        assert.ok(!text.includes(phone))
        return { state: 'accepted', detail: 'Test WhatsApp group alert sent.' }
      },
    },
    send: async (url, request) => {
      order.push(url)
      const body = JSON.parse(request.body)
      if (url.endsWith('/responses')) {
        return Response.json({ status: 'completed', output: [{
          type: 'message', content: [{ type: 'output_text', text: JSON.stringify({
            summary: 'Simulated report.', observations: [], possibleCauses: [],
          }) }],
        }] })
      }
      assert.equal(url, 'https://api.openai.com/v1/live/sessions')
      assert.equal(body.transport.destination, phone)
      assert.equal(body.transport.trunk.auth.type, 'digest')
      assert.match(body.session.input[0].content[0].text, /this is a simulation\b/i)
      return Response.json({ session: { id: 'live_test' } })
    },
  })
  try {
    const results = await Promise.all([api.request('', 'POST', capture), api.request('', 'POST', capture)])
    for (const result of results) {
      assert.equal(result.status, 200)
      const report = await result.json()
      const { dispatch, ...savedReport } = report
      assert.equal(dispatch.whatsappGroup.state, 'accepted')
      assert.equal(dispatch.voice.state, 'accepted')
      assert.match(dispatch.voice.detail, /unverified/)
      assert.deepEqual(alerts[0], savedReport)
      assert.deepEqual(alerts[0].capture, capture)
      assert.equal(alerts[0].source, 'openai')
      const serialized = JSON.stringify(report)
      for (const secret of [whatsappGroupJid, phone, 'fake-openai-key', 'fake-password']) {
        assert.ok(!serialized.includes(secret))
      }
    }
    assert.equal(order[0], 'https://api.openai.com/v1/responses')
    assert.equal(order.length, 3)
    const duplicate = await api.request('', 'POST', capture)
    assert.equal((await duplicate.json()).dispatch.whatsappGroup.state, 'accepted')
    assert.equal(order.length, 3)
    assert.equal(alerts.length, 1)
  } finally {
    await api.close()
  }
})

test('OpenAI request includes all capture windows and confirmed history and reads the structured report', async () => {
  const capture = captureIncident()
  const history = [{ cause: 'Carton jam', count: 1, total: 1 }]
  const text = { summary: 'Motor stopped.', observations: ['Motor at 0 RPM after trip.'], possibleCauses: ['Carton jam'] }
  const result = await generateReport(capture, history, { apiKey: 'test-key' }, async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses')
    assert.equal(options.headers.Authorization, 'Bearer test-key')
    const request = JSON.parse(options.body)
    assert.equal(request.store, false)
    assert.equal(request.text.format.strict, true)
    const input = JSON.parse(request.input)
    assert.deepEqual(input.capture, capture)
    assert.deepEqual(input.confirmedHistory, history)
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(text) }] }],
    })
  })
  assert.deepEqual(result, { source: 'openai', text })
})

test('dashboard chat reads saved simulations and returns a download for the case in context', async () => {
  const chatRequests = []
  const dispatches = []
  const api = await startApi(':memory:', {
    apiKey: 'fake-openai-key',
    dispatch: {
      whatsappGroupJid: '120363123456789012@g.us', whatsappPhone: '+60123456789', voiceProvider: 'whatsapp',
      whatsappGroupPost: async () => {
        dispatches.push('group')
        return { state: 'accepted', detail: 'Group accepted the alert.' }
      },
      whatsappDial: async () => {
        dispatches.push('voice')
        return { state: 'accepted', detail: 'Call accepted.' }
      },
    },
    send: async (url, request) => {
      assert.equal(url, 'https://api.openai.com/v1/responses')
      const body = JSON.parse(request.body)
      const incident = body.text.format.name === 'factorymind_incident'
      const content = incident
        ? { summary: 'A simulated motor paused.', observations: [], possibleCauses: [] }
        : { reply: 'Saved simulation answer.' }
      if (!incident) chatRequests.push(body)
      return Response.json({ status: 'completed', output: [{
        type: 'message', content: [{ type: 'output_text', text: JSON.stringify(content) }],
      }] })
    },
  })

  try {
    const captures = Array.from({ length: 7 }, captureIncident)
    for (const capture of captures) assert.equal((await api.request('', 'POST', capture)).status, 200)
    const oldest = captures[0]
    const oldestRef = oldest.id.slice(0, 8)
    const latestRef = captures.at(-1).id.slice(0, 8)
    assert.equal((await api.request(`/${oldest.id}`, 'PUT', { cause: 'Carton jam' })).status, 200)
    assert.equal(dispatches.length, 14)

    const latest = await api.request('/chat', 'POST', { question: 'What happened in the latest incident?' })
    assert.deepEqual(await latest.json(), { text: 'Saved simulation answer.', incidentRef: latestRef })
    const context = Array.from({ length: 8 }, (_, index) => ({ role: 'user', text: `${index} ${'x'.repeat(605)}` }))
    const older = await api.request('/chat', 'POST', { question: `What happened in #${oldestRef}?`, context })
    const olderReply = await older.json()
    assert.deepEqual(olderReply, { text: 'Saved simulation answer.', incidentRef: oldestRef })
    assert.equal(chatRequests.length, 2)
    assert.equal(chatRequests[1].store, false)
    assert.match(chatRequests[1].instructions, /FactoryMind dashboard chat/)
    const input = JSON.parse(chatRequests[1].input)
    assert.equal(input.focusIncidentRef, oldestRef)
    assert.equal(input.conversation.length, 6)
    assert.equal(input.conversation[0].text[0], '2')
    assert.equal(input.conversation[0].text.length, 600)
    assert.equal(input.recentIncidents.length, 5)
    const matching = input.recentIncidents.find(({ reference }) => reference === oldestRef)
    assert.equal(matching.currentEngineerConfirmedCause, 'Carton jam')
    assert.ok(matching.telemetry.beforeAlarm.length && matching.telemetry.fromAlarmToPause.length && matching.telemetry.afterPause.length)

    const download = await api.request('/chat', 'POST', {
      question: 'Download that report as a PDF.',
      context: [{ role: 'assistant', ...olderReply }],
    })
    const { pdf, incidentRef } = await download.json()
    assert.equal(incidentRef, oldestRef)
    assert.deepEqual(pdf, { url: `/api/incidents/${oldest.id}/pdf`, fileName: `FactoryMind-incident-${oldestRef}.pdf` })
    const numbered = await api.request('/chat', 'POST', {
      question: 'Download report 5 as a PDF.',
      context: [{ role: 'assistant', ...olderReply }],
    })
    const numberedReport = await numbered.json()
    assert.equal(numberedReport.pdf.url, `/api/incidents/${captures.at(-5).id}/pdf`)
    const attachment = await api.request(pdf.url.slice('/api/incidents'.length))
    assert.equal(attachment.status, 200)
    assert.equal(attachment.headers.get('content-type'), 'application/pdf')
    assert.equal(attachment.headers.get('content-disposition'), `attachment; filename="${pdf.fileName}"`)
    assert.equal(attachment.headers.get('cache-control'), 'no-store')
    const bytes = Buffer.from(await attachment.arrayBuffer())
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
    assert.equal(Number(attachment.headers.get('content-length')), bytes.length)
    assert.equal(chatRequests.length, 2, 'PDFs are handled locally')
    assert.equal(dispatches.length, 14, 'Chat and PDF requests do not dispatch alerts or calls')
  } finally {
    await api.close()
  }
})

test('dashboard chat validates input, respects the same-origin guard and works without OpenAI', async () => {
  const api = await startApi(':memory:')
  try {
    const question = 'What caused the overload?'
    const empty = await api.request('/chat', 'POST', { question })
    assert.equal(empty.status, 200)
    assert.match((await empty.json()).text, /no recent simulated overload report/i)
    const capture = captureIncident()
    assert.equal((await api.request('', 'POST', capture)).status, 200)
    assert.equal((await api.request(`/${capture.id}`, 'PUT', { cause: 'Carton jam' })).status, 200)
    const fallback = await api.request('/chat', 'POST', { question })
    assert.match((await fallback.json()).text, /confirmed.*Carton jam/)
    for (const input of [{ question: ' ' }, { question: 'x'.repeat(1001) }, { question, context: [{ role: 'system', text: question }] }]) {
      assert.equal((await api.request('/chat', 'POST', input)).status, 400)
    }
    const crossSite = { Origin: 'https://other.invalid' }
    assert.equal((await api.request('/chat', 'POST', { question }, crossSite)).status, 403)
    assert.equal((await api.request(`/${capture.id}/pdf`, 'GET', undefined, crossSite)).status, 403)
    assert.equal((await api.request(`/${randomUUID()}/pdf`)).status, 404)
  } finally {
    await api.close()
  }
})
