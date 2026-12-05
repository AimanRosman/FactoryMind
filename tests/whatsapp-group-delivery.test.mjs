import assert from 'node:assert/strict'
import { mkdtemp, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createMentionHandler, startGroupControl } from '../scripts/whatsapp-group.mjs'

function report(id) {
  const reading = (elapsed, current, rpm) => ({ elapsed, current, rpm, vibration: 3.2, temperature: 30 })
  return {
    capture: {
      id, triggeredAt: 20, stoppedAt: 24, complete: true,
      before: [reading(19, 5, 1200)],
      during: [reading(20, 10, 900)],
      after: [reading(24, 0, 0), reading(29, 0, 0)],
    },
    generatedAt: '2026-12-05T01:00:00.000Z',
    source: 'demo',
    text: { summary: 'A simulated overload paused the line.', observations: [], possibleCauses: [] },
    suggestions: [],
    confirmedCause: null,
  }
}

test('submits the automatic alert as one PDF message and does not retry an uncertain upload as text', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'factorymind-whatsapp-alert-'))
  const project = process.cwd()
  const groupJid = '123456@g.us'
  const sends = []
  let failUpload = false
  const socket = {
    sendMessage: async (...args) => {
      sends.push(args)
      if (failUpload) throw new Error('External upload result is unknown')
      return { key: { id: 'outbound-1' } }
    },
  }
  let stopControl
  try {
    process.chdir(scratch)
    const { postWhatsAppGroupAlert } = await import('../server/whatsappGroupDispatch.ts')
    stopControl = await startGroupControl(groupJid, () => socket)
    const text = 'FactoryMind · Simulated motor overload\nIncident deadbeef'
    const { state, detail } = await postWhatsAppGroupAlert({ groupJid, text, report: report('deadbeef-first') })
    assert.equal(state, 'accepted')
    assert.match(detail, /incident PDF/)
    assert.equal(sends.length, 1)
    const [[jid, content, options]] = sends
    assert.equal(jid, groupJid)
    assert.equal(content.caption, text)
    assert.equal(content.fileName, 'FactoryMind-incident-deadbeef.pdf')
    assert.equal(content.mimetype, 'application/pdf')
    assert.equal(content.document.subarray(0, 5).toString(), '%PDF-')
    assert.equal(options.mediaUploadTimeoutMs, 30_000)

    failUpload = true
    const unknown = await postWhatsAppGroupAlert({ groupJid, text, report: report('cafebabe-next') })
    assert.equal(unknown.state, 'unknown')
    assert.equal(sends.length, 2)
    assert.ok(sends[1][1].document)
  } finally {
    try {
      await stopControl?.()
    } finally {
      process.chdir(project)
    }
    await rmdir(join(scratch, '.factorymind'))
    await rmdir(scratch)
  }
})

test('quotes requested PDF attachments and keeps report follow-ups scoped to the sender', async () => {
  const groupJid = '123456@g.us'
  const botJid = '4444@lid'
  const firstMember = '1111@lid'
  const secondMember = '2222@lid'
  const sends = []
  const socket = {
    user: { lid: botJid },
    sendMessage: async (...args) => {
      sends.push(args)
      return { key: { id: 'outbound-' + sends.length } }
    },
  }
  let activeSocket = { user: socket.user, sendMessage: async () => assert.fail('The disconnected socket was used.') }
  const handler = createMentionHandler({
    groupJid, getSocket: () => activeSocket,
    getReports: () => ({ reports: [report('deadbeef-new'), report('cafebabe-older')] }),
    getInstructions: async () => {
      activeSocket = socket
      return ''
    },
    startedAt: 100,
  })
  function mention(id, participant, text) {
    return {
      key: { id, remoteJid: groupJid, participant, fromMe: false },
      messageTimestamp: 101,
      message: { extendedTextMessage: { text, contextInfo: { mentionedJid: [botJid] } } },
    }
  }
  const earlier = mention('m1', firstMember, 'What happened in case #cafebabe?')
  await handler({ type: 'notify', messages: [earlier] })
  assert.equal(sends.length, 1)
  assert.equal(typeof sends[0][1].text, 'string')
  assert.equal(sends[0][2].quoted, earlier)

  const ownPdf = mention('m2', firstMember, 'Send me that report as a PDF')
  const otherPdf = mention('m3', secondMember, 'boleh bagi report pdf?')
  await handler({ type: 'notify', messages: [ownPdf, ownPdf, otherPdf] })
  assert.equal(sends.length, 3)
  assert.equal(sends[1][1].fileName, 'FactoryMind-incident-cafebabe.pdf')
  assert.equal(sends[2][1].fileName, 'FactoryMind-incident-deadbeef.pdf')
  for (const [index, original] of [[1, ownPdf], [2, otherPdf]]) {
    const [to, content, options] = sends[index]
    assert.equal(to, groupJid)
    assert.equal(content.mimetype, 'application/pdf')
    assert.equal(content.document.subarray(0, 5).toString(), '%PDF-')
    assert.equal(options.quoted, original)
    assert.equal(options.mediaUploadTimeoutMs, 30_000)
  }
})
