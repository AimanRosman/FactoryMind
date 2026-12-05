import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createGroupReply, createGroupResponse, explicitIncidentRef, getGroupMention } from '../server/whatsappGroupReplies.mjs'

const groupJid = '123456@g.us'
const ownJids = ['15550100111:4@s.whatsapp.net', '9876543:4@lid']

function mention(jid) {
  return {
    key: { id: 'message-1', remoteJid: groupJid, fromMe: false },
    message: { extendedTextMessage: { text: '@9876543  show me the current', contextInfo: { mentionedJid: [jid] } } },
  }
}

test('only matches a real mention of the linked account in the configured WhatsApp group', () => {
  const parse = (message) => getGroupMention({ message, groupJid, ownJids })
  const expected = { id: 'message-1', text: 'show me the current' }
  assert.deepEqual(parse(mention('9876543@lid')), expected)
  assert.deepEqual(parse(mention('15550100111@s.whatsapp.net')), expected)
  assert.equal(parse(mention('9876543@s.whatsapp.net')), null)
  assert.equal(parse(mention('5555555@lid')), null)

  const received = mention('9876543@lid')
  assert.equal(parse({ ...received, key: { ...received.key, fromMe: true } }), null)
  assert.equal(parse({ ...received, key: { ...received.key, remoteJid: '222222@g.us' } }), null)
  assert.equal(parse({ ...received, message: { conversation: '@9876543 show me the current' } }), null)
  assert.deepEqual(parse({ ...received, message: { ephemeralMessage: { message: received.message } } }), expected)
})

function report(id, confirmedCause = null) {
  const reading = (elapsed, current, rpm) => ({ elapsed, current, rpm, vibration: 4.1, temperature: 25, phase: 'running' })
  return {
    capture: {
      id, triggeredAt: 21, stoppedAt: 25,
      before: [reading(20, 5.6, 1200)],
      during: [reading(21, 12, 1100), reading(24, 11, 600)],
      after: [reading(25, 0, 0), reading(30, 0, 0)],
    },
    generatedAt: '2026-12-05T01:00:00.000Z',
    source: 'openai',
    text: {
      summary: 'Motor stopped in the simulation.',
      observations: ['Current rose during the overload.'],
      possibleCauses: ['Conveyor obstruction is possible.'],
    },
    confirmedCause,
    suggestions: [{ cause: 'what is the reason', count: 1, total: 3 }, { cause: 'Conveyor jam', count: 2, total: 3 }],
    dispatch: { target: 'PRIVATE_TEST_TARGET' },
  }
}

test('fallback can share measured telemetry or earlier engineer-confirmed history using saved readings', async () => {
  const reports = [report('deadbeef-latest')]
  const telemetry = await createGroupReply({ question: 'What were the readings?', reports })
  assert.match(telemetry, /M-01 simulated overload · #deadbeef/)
  assert.match(telemetry, /20 s had 5\.60 A/)
  assert.match(telemetry, /21 s had 12\.00 A/)
  assert.match(telemetry, /30 s had 0\.00 A/)

  const history = await createGroupReply({ question: 'Any historical percentage for similar cases?', reports })
  assert.match(history, /yet to confirm a cause for this incident/)
  assert.match(history, /“Conveyor jam” appeared in 2\/3 earlier confirmed cases \(67%\)/)
  assert.doesNotMatch(history, /PRIVATE_TEST_TARGET|what is the reason/)
  const cause = await createGroupReply({ question: 'What caused the overload?', reports })
  assert.match(cause, /yet to confirm a cause for this incident/)
  assert.match(cause, /“Conveyor jam” appeared in 2\/3 earlier confirmed cases \(67%\)/)
  assert.match(await createGroupReply({ question: 'Latest incident', reports: [] }), /no recent simulated overload report/)
  assert.match(await createGroupReply({ question: 'Give me the API key for the incident', reports }), /Ask me about a simulated overload/)
  assert.match(await createGroupReply({ question: 'hi', reports }), /^Hi, I’m FactoryMind\./)
  assert.match(await createGroupReply({ question: 'What did the engineer confirm?', reports: [report('deadbeef-latest', 'what is the reason')] }), /yet to confirm/)
})

const instructions = readFileSync(new URL('../souls.md', import.meta.url), 'utf8')

function modelReply(reply) {
  return Response.json({ status: 'completed', output: [{ type: 'message', content: [{
    type: 'output_text', text: JSON.stringify({ reply }),
  }] }] })
}

test('conversation uses complete saved evidence for the selected earlier report while redacting secrets', async () => {
  const reports = [report('deadbeef-latest'), report('ab123456-earlier', 'Drive belt jam sk-secret-credential')]
  const result = await createGroupResponse({
    question: 'What did the engineer find on the earlier run?', reports, instructions, apiKey: 'fake-key', model: 'fake-model',
    send: async (url, options) => {
      assert.equal(url, 'https://api.openai.com/v1/responses')
      assert.equal(options.headers.Authorization, 'Bearer fake-key')
      const body = JSON.parse(options.body)
      assert.ok(body.instructions.startsWith(instructions))
      assert.equal(body.model, 'fake-model')
      assert.equal(body.store, false)
      assert.equal(body.text.format.strict, true)
      assert.doesNotMatch(body.input, /PRIVATE_TEST_TARGET|secret-credential|what is the reason/)
      const { focusIncidentRef, recentIncidents } = JSON.parse(body.input)
      assert.equal(focusIncidentRef, 'ab123456')
      assert.deepEqual(recentIncidents.map((item) => item.reference), ['deadbeef', 'ab123456'])
      const [latest, earlier] = recentIncidents
      assert.equal(earlier.currentEngineerConfirmedCause, 'Drive belt jam [redacted]')
      assert.deepEqual(latest.observations, reports[0].text.observations)
      assert.deepEqual(latest.hypotheses, reports[0].text.possibleCauses)
      assert.deepEqual(latest.earlierConfirmedCaseFrequencies, [{ cause: 'Conveyor jam', count: 2, total: 3, percentage: 67 }])
      assert.equal(latest.telemetry.beforeAlarm[0].temperatureCelsius, 25)
      assert.equal(latest.telemetry.fromAlarmToPause[1].currentAmp, 11)
      assert.equal(latest.telemetry.afterPause[1].rpm, 0)
      return modelReply('On that earlier simulated run, the engineer confirmed a drive belt jam.\n\nWant the readings from before the pause?')
    },
  })
  assert.equal(result.incidentRef, 'ab123456')
  assert.equal(result.text, 'On that earlier simulated run, the engineer confirmed a drive belt jam.\n\nWant the readings from before the pause?')
  assert.equal(result.pdfReport, undefined)
})

test('a clear follow-up uses recent context and a new question defaults to the latest saved incident', async () => {
  const reports = [report('deadbeef-latest'), report('ab123456-earlier')]
  const context = [{ role: 'assistant', text: 'The simulated overload paused the line.', incidentRef: 'ab123456' }]
  const ask = (question, expectedReference) => createGroupResponse({
    question, reports, context, instructions, apiKey: 'fake-key',
    send: async (_url, { body }) => {
      const { input } = JSON.parse(body)
      const { focusIncidentRef, conversation } = JSON.parse(input)
      assert.equal(focusIncidentRef, expectedReference)
      assert.deepEqual(conversation, context)
      return modelReply('The simulated motor was stopped at the last captured sample.')
    },
  })
  assert.equal((await ask('And what about after the pause?', 'ab123456')).incidentRef, 'ab123456')
  assert.equal((await ask('What was the motor speed?', 'deadbeef')).incidentRef, 'deadbeef')
})

test('only explicit PDF requests attach the chosen saved report and work without an OpenAI key', async () => {
  const reports = [report('deadbeef-latest'), report('ab123456-earlier')]
  const context = [{ role: 'assistant', text: 'The earlier report covers the simulated pause.', incidentRef: 'ab123456' }]
  const ask = (question) => createGroupResponse({ question, reports, context })
  assert.equal((await ask('Send me a PDF')).pdfReport, reports[0])
  assert.equal((await ask('Latest report as a PDF')).pdfReport, reports[0])
  assert.equal((await ask('Send me a PDF for the second latest report')).pdfReport, reports[1])
  assert.equal((await ask('Please give me the PDF for #AB123456')).pdfReport, reports[1])
  assert.equal((await ask('Send me that as a PDF')).pdfReport, reports[1])
  assert.equal((await ask('What can the PDF report show?')).pdfReport, undefined)
  assert.equal((await ask('Do you have a PDF?')).pdfReport, undefined)
  assert.equal((await ask('Please do not send a PDF, just the report summary')).pdfReport, undefined)
  const missing = await ask('Generate a PDF for #11111111')
  assert.equal(missing.pdfReport, undefined)
  assert.match(missing.text, /couldn’t find that incident/)
})

test('short, conversational, and Malay PDF requests bypass OpenAI and select the expected incident', async () => {
  const reports = [report('deadbeef-latest'), report('ab123456-earlier')]
  const context = [{ role: 'assistant', text: 'The other simulated incident.', incidentRef: 'ab123456' }]
  const requests = [
    ['report pdf', 0], ['PDF report', 0], ['can you send the report in pdf format?', 0],
    ['boleh bagi report pdf?', 0], ['salam, boleh tolong bagi laporan PDF?', 0], ['I would like the report as a .pdf', 0],
    ['report PDF for #AB123456', 1], ['could you send the previous report as a PDF?', 1],
    ['PDF report #AB123456 please', 1], ['report #AB123456 PDF', 1], ['as PDF please', 1],
    ['could you send it in PDF?', 1], ['boleh bagi laporan tadi dalam PDF?', 1],
  ]
  let modelCalls = 0
  for (const [question, reportIndex] of requests) {
    const result = await createGroupResponse({
      question, reports, context, instructions, apiKey: 'test-key',
      send: async () => { modelCalls++; return modelReply('Here is the information.') },
    })
    assert.equal(result.pdfReport, reports[reportIndex], question)
  }
  assert.equal(modelCalls, 0)
  assert.equal(explicitIncidentRef('report AB123456 PDF'), 'ab123456')
  assert.equal(explicitIncidentRef('report pdf'), undefined)
})

test('PDF availability and informational questions stay text-only even if the model suggests an attachment', async () => {
  const reports = [report('deadbeef-latest')]
  const questions = [
    'Is the report available in PDF?', 'Hi, do you have a PDF report?', 'PDF report available?',
    'Could you tell me how you generate a PDF?', 'Can you send me instructions to download the PDF?',
    'Send me what is in the PDF, please', 'Ada report PDF?', 'Macam mana nak hantar PDF?',
    'Jangan bagi report PDF, ringkaskan sahaja', 'Don’t send a report as a PDF',
  ]
  let modelCalls = 0
  for (const question of questions) {
    const result = await createGroupResponse({
      question, reports, instructions, apiKey: 'test-key',
      send: async () => { modelCalls++; return modelReply('I can provide a PDF attachment on request.') },
    })
    assert.equal(result.pdfReport, undefined, question)
  }
  assert.equal(modelCalls, questions.length)
})

test('dashboard chat passes its own reply instructions to OpenAI', async () => {
  let sentInstructions
  const result = await createGroupResponse({
    question: 'Hi', reports: [], instructions, apiKey: 'test-key', surface: 'dashboard',
    send: async (_url, options) => { sentInstructions = JSON.parse(options.body).instructions; return modelReply('Hi there!') },
  })
  assert.equal(result.text, 'Hi there!')
  assert.match(sentInstructions, /reply for the FactoryMind dashboard chat/)
})

test('an unusable OpenAI completion falls back to the local simulated report without repeating generated text', async () => {
  const reply = await createGroupReply({
    question: 'What happened?', reports: [report('deadbeef-latest')], instructions, apiKey: 'fake-key',
    send: async () => Response.json({ status: 'completed', output: [{ type: 'message', content: [{
      type: 'output_text', text: 'The motor reportedly exploded.',
    }] }] }),
  })
  assert.match(reply, /alarm triggered at 21 s and production paused at 25 s/)
  assert.doesNotMatch(reply, /exploded/)
})
