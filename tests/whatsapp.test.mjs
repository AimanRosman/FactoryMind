import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createAudioSource, encodePcm } from '../scripts/whatsapp-audio.mjs'
import { hasLinkedIdentity, startLiveAudio, waitForVoiceCall } from '../scripts/whatsapp-caller.mjs'

class FakeSocket extends EventEmitter {
  readyState = 1
  bufferedAmount = 0
  sent = []

  send(value) {
    const event = JSON.parse(value)
    this.sent.push(event)
    if (event.type === 'session.close') this.receive({ type: 'session.closed' })
  }

  receive(event) { this.emit('message', JSON.stringify(event)) }
  close() { this.emit('close') }
}

test('QR-linked credentials are recognized even when the phone-code registered flag is false', () => {
  assert.equal(hasLinkedIdentity({
    registered: false,
    me: { id: 'test-device' },
    account: { accountSignature: 'test-signature' },
  }), true)
  assert.equal(hasLinkedIdentity({ registered: true }), false)
  assert.equal(hasLinkedIdentity({ me: { id: 'test-device' } }), false)
})

test('bridges incoming and outgoing audio using the GPT-Live WebSocket event format', async () => {
  let socket
  class TestSocket extends FakeSocket {
    constructor(url, { headers }) {
      super()
      socket = this
      assert.equal(url, 'wss://api.openai.com/v1/live/sessions')
      assert.equal(headers.Authorization, 'Bearer test')
    }
  }
  const received = []
  const live = startLiveAudio({
    WebSocket: TestSocket,
    apiKey: 'test',
    model: 'gpt-live-1',
    facts: 'M-01 simulated overload.',
    output: (audio) => { received.push(audio); return true },
    onFailure: assert.fail,
  })
  try {
    socket.emit('open')
    assert.deepEqual(socket.sent[0].session.audio.format, { type: 'audio/pcm', rate: 16000 })
    socket.emit('message', JSON.stringify({ type: 'session.started' }))
    live.send(Float32Array.of(-1, 0, 1))
    const audio = Buffer.from(socket.sent[1].audio, 'base64')
    assert.deepEqual([...audio], [0, 128, 0, 0, 255, 127])
    socket.emit('message', JSON.stringify({ type: 'session.output_audio.delta', delta: audio.toString('base64') }))
    assert.deepEqual(received, [audio])
  } finally {
    await live.close()
  }
  assert.equal(socket.sent.at(-1).type, 'session.close')
})

test('WhatsApp accept starts one briefing even when the call engine has yet to report connected', { timeout: 2_000 }, async () => {
  const call = new EventEmitter()
  const ended = once(call, 'ended')
  call.waitForEnd = () => ended
  call.end = () => call.emit('ended')
  const source = createAudioSource()
  let socket
  let sessions = 0
  class TestSocket extends FakeSocket {
    constructor() {
      super()
      socket = this
      sessions++
    }
  }
  const pending = waitForVoiceCall({
    call, CallState: { Active: 6, AcceptReceived: 5 }, source,
    WebSocket: TestSocket, apiKey: 'test', model: 'gpt-live-1', facts: 'Simulated overload.',
  })
  try {
    assert.equal(sessions, 0)
    call.emit('answered')
    assert.equal(sessions, 1)
    socket.emit('open')
    socket.receive({ type: 'session.started' })
    call.emit('connected')
    call.emit('audio', Float32Array.of(-1, 0, 1))
    assert.equal(sessions, 1)
    assert.equal(socket.sent.at(-1).type, 'session.input_audio.append')
    const frames = new EventEmitter()
    source.createFeeder(16_000, 1, 320, (frame) => {
      if (frame.some(Boolean)) frames.emit('speech', frame)
    }).start()
    const pcm = encodePcm(new Float32Array(320).fill(0.5))
    socket.receive({ type: 'session.output_audio.delta', delta: pcm.toString('base64') })
    const [frame] = await once(frames, 'speech')
    assert.deepEqual(frame, new Float32Array(320).fill(0.5))
    assert.equal(source.forwardedAudio, true)
    call.end()
    assert.equal((await pending).state, 'accepted')
  } finally {
    call.end()
    source.close()
    await pending
  }
})

test('converts mono Live audio to the WhatsApp capture rate and emits silence when the queue drains', { timeout: 2_000 }, async () => {
  const source = createAudioSource()
  const frames = new EventEmitter()
  try {
    const pcm = encodePcm(Float32Array.of(0, 0.5, 0.5))
    source.enqueue(pcm.subarray(0, 3))
    source.enqueue(pcm.subarray(3))
    source.createFeeder(32_000, 2, 6, (frame) => {
      frames.emit('frame', frame)
      if (frame.some(Boolean)) frames.emit('speech', frame)
    }).start()
    const [speech] = await once(frames, 'speech')
    assert.deepEqual([...speech], [0, 0, 0.25, 0.25, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5])
    const [silence] = await once(frames, 'frame')
    assert.deepEqual(silence, new Float32Array(12))
  } finally {
    source.close()
  }
})

test('caller speech clears pending model audio before playing the next reply', { timeout: 2_000 }, async () => {
  const call = new EventEmitter()
  call.waitForEnd = () => once(call, 'ended')
  call.end = () => call.emit('ended')
  let socket
  let cleared = 0
  let queued = 0
  const source = {
    enqueue() { queued++ },
    clear() { cleared++; queued = 0 },
  }
  class TestSocket extends FakeSocket {
    constructor() {
      super()
      socket = this
    }
  }
  const result = waitForVoiceCall({
    call, CallState: { Active: 6, AcceptReceived: 5 }, source,
    WebSocket: TestSocket, apiKey: 'test', model: 'gpt-live-1', facts: 'Simulated overload.',
  })
  try {
    call.emit('answered')
    socket.emit('open')
    socket.receive({ type: 'session.started' })
    const samples = new Float32Array(320).fill(0.2)
    const reply = { type: 'session.output_audio.delta', delta: encodePcm(samples).toString('base64') }
    socket.receive(reply)
    assert.equal(queued, 1)
    for (let frame = 0; frame < 3; frame++) call.emit('audio', samples)
    assert.equal(cleared, 1)
    assert.equal(queued, 0)
    socket.receive(reply)
    assert.equal(queued, 0)
  } finally {
    call.end()
    await result
  }
})

test('the recorded briefing waits for the WhatsApp relay and plays if GPT-Live is silent', { timeout: 2_000 }, async () => {
  const openingAudio = await readFile(new URL('../scripts/audio/overload-briefing.pcm', import.meta.url))
  const call = new EventEmitter()
  call.waitForEnd = () => once(call, 'ended')
  call.end = () => call.emit('ended')
  const source = createAudioSource()
  let relayConnected = false
  let queued = false
  const enqueue = source.enqueue
  source.enqueue = (bytes) => { queued = true; return enqueue(bytes) }
  const frames = new EventEmitter()
  source.createFeeder(16_000, 1, 320, (samples) => {
    if (samples.some((sample) => Math.abs(sample) > 0.01)) frames.emit('speech')
  }).start()
  let socket
  class SilentSocket extends FakeSocket {
    constructor() {
      super()
      socket = this
    }
  }
  const pending = waitForVoiceCall({
    call, CallState: { Active: 6, AcceptReceived: 5 }, source, openingAudio,
    relayStats: () => ({ openConnections: Number(relayConnected), sentPackets: 1, receivedPackets: 1 }),
    WebSocket: SilentSocket, apiKey: 'test', model: 'gpt-live-1', facts: 'Simulated overload.',
  })
  try {
    call.emit('answered')
    socket.emit('open')
    socket.receive({ type: 'session.started' })
    assert.match(socket.sent[0].session.input[0].content[0].text, /Wait for the engineer/)
    assert.equal(queued, false)
    relayConnected = true
    await once(frames, 'speech')
    call.end()
    const result = await pending
    assert.equal(result.state, 'accepted')
    assert.match(result.detail, /briefing reached the WhatsApp call engine/)
    assert.match(result.detail, /No GPT-Live follow-up/)
  } finally {
    call.end()
    source.close()
    await pending
  }
})
