import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createAudioSource, encodePcm, sampleRate, startFrameClock } from './whatsapp-audio.mjs'

const sdk = resolve('.factorymind', 'whatsapp-sdk', 'node_modules')
const auth = resolve('.factorymind', 'whatsapp-auth')
const CALL_MS = 60_000
const SEND_LIMIT = 128_000

export function localModule(path) {
  return import(pathToFileURL(resolve(sdk, path)).href)
}

export async function loadCaller() {
  const metadata = JSON.parse(await readFile(resolve(sdk, '@whiskeysockets', 'baileys', 'package.json'), 'utf8'))
  if (metadata.version !== '7.0.0-rc14') {
    throw new Error('Install the pinned Baileys release from the FactoryMind README.')
  }
  const upstream = await readFile(resolve(sdk, 'baileys-caller/dist/index.mjs'), 'utf8')
  const socketFactory = 'const createSocket = () => makeSocket({'
  const callListener = 'this.#sock.ws.on("CB:call", (node) => {'
  const audioFeeder = 'this.#feeder = new AudioFeeder('
  const authSetup = 'const authDir = resolve(this.#config.authDir);'
  const signalingSetup = 'this.#signaling = new SignalingBridge'
  const socketClose = 'this.#sock?.end?.();'
  const callMethod = '/** Place an outbound voice call. */'
  const anchors = [socketFactory, callListener, audioFeeder, authSetup, signalingSetup, socketClose, callMethod]
  if (anchors.some((anchor) => upstream.split(anchor).length !== 2)) {
    throw new Error('The installed baileys-caller SDK does not match the pinned version.')
  }

  // Extend the pinned SDK via a sibling entry, leaving the installed SDK intact.
  const adapted = upstream
    .replace(authSetup, `if (this.#config.socket) {
            this.#sock = this.#config.socket;
        } else {
        ${authSetup}`)
    .replace(signalingSetup, `}
        ${signalingSetup}`)
    .replace(socketClose, `if (!this.#config.socket) this.#sock?.end?.();`)
    .replace(callMethod, `factoryMindRelayStats = () => this.#relay?.getStats();
    ${callMethod}`)
    .replace(socketFactory, `const { version, isLatest } = await this.#baileys.fetchLatestWaWebVersion({
            signal: AbortSignal.timeout(8_000),
        });
        if (!isLatest) throw new Error("Could not look up the current WhatsApp Web version.");
        const createSocket = () => makeSocket({
            version,`)
    .replace(callListener, `this.#sock.ev.on("call", (calls) => {
            const active = this.#activeCall;
            if (active && calls.some((call) => call.id === active.callId && call.status === "accept")) {
                active.emit("answered");
            }
        });
        ${callListener}`)
    .replace(audioFeeder, `const createFeeder = this.#config.createAudioFeeder ?? ((...args) => new AudioFeeder(...args));
        this.#feeder = createFeeder(`)
  const entry = 'baileys-caller/dist/factorymind-index.mjs'
  const destination = resolve(sdk, entry)
  if (await readFile(destination, 'utf8').catch(() => null) !== adapted) {
    const temporary = destination + '.' + randomUUID()
    await writeFile(temporary, adapted, { flag: 'wx' })
    try {
      await rename(temporary, destination)
    } finally {
      await unlink(temporary).catch(() => {})
    }
  }
  return localModule(entry)
}

export function hasLinkedIdentity(credentials) {
  return Boolean(credentials?.me?.id && credentials?.account?.accountSignature)
}

export async function registered() {
  try {
    return hasLinkedIdentity(JSON.parse(await readFile(resolve(auth, 'creds.json'), 'utf8')))
  } catch {
    return false
  }
}

async function pair() {
  const { default: makeSocket, fetchLatestWaWebVersion, useMultiFileAuthState } =
    await localModule('@whiskeysockets/baileys/lib/index.js')
  const { default: qr } = await localModule('qrcode-terminal/lib/main.js')
  await mkdir(auth, { recursive: true })
  const { version, isLatest } = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(8_000) })
  if (!isLatest) throw new Error('Could not look up the current WhatsApp Web version.')

  // WhatsApp commonly requests a connection restart immediately after a QR scan.
  // Flush the credentials before reopening, then wait for a successful login.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { state, saveCreds } = await useMultiFileAuthState(auth)
    const quiet = {
      level: 'silent', child() { return this },
      trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {},
    }
    const socket = makeSocket({ auth: state, version, logger: quiet })
    let saved = Promise.resolve()
    try {
      const outcome = await new Promise((resolveOutcome, rejectOutcome) => {
        socket.ev.on('creds.update', () => {
          saved = saved.then(() => saveCreds()).catch(rejectOutcome)
        })
        socket.ev.on('connection.update', (update) => {
          if (update.qr) qr.generate(update.qr, { small: true })
          if (update.connection === 'open') resolveOutcome('open')
          if (update.connection === 'close') {
            const error = update.lastDisconnect?.error
            if (error?.output?.statusCode === 515) resolveOutcome('restart')
            else rejectOutcome(error ?? new Error('WhatsApp disconnected during pairing.'))
          }
        })
      })
      await saved
      if (outcome === 'restart') continue
      await saveCreds()
      if (!await registered()) throw new Error('Pairing credentials were not saved.')
      process.stdout.write('WhatsApp sender linked and saved locally.\n')
      return
    } finally {
      socket.end()
    }
  }
  throw new Error('WhatsApp requested repeated reconnects during pairing.')
}

export function startLiveAudio({ WebSocket, apiKey, model, facts, output, onFailure, recordedBriefing = false }) {
  const socket = new WebSocket('wss://api.openai.com/v1/live/sessions', {
    headers: { Authorization: 'Bearer ' + apiKey },
    handshakeTimeout: 10_000,
  })
  let ready = false
  let closing = false
  const startup = setTimeout(() => onFailure('GPT-Live did not start in time.'), 15_000)
  socket.on('open', () => {
    socket.send(JSON.stringify({
      type: 'session.start',
      session: {
        model,
        instructions: 'You are the FactoryMind AI assistant reporting a simulated incident. Use only the supplied facts. Give one short sentence per answer. Stop speaking immediately when the engineer speaks, and let them finish. Never suggest machine-control actions or claim to have saved a diagnosis.',
        audio: { format: { type: 'audio/pcm', rate: sampleRate }, output: { voice: 'marin' } },
        delegation: { type: 'client' },
        input: [{ type: 'message', role: 'developer', content: [{
          type: 'input_text',
          text: (recordedBriefing
            ? 'The call opens with a prerecorded FactoryMind AI notice about the simulated M-01 overload. Wait for the engineer to speak, then answer their question from these facts: '
            : 'Greet the engineer briefly. Say: "This is FactoryMind AI. The simulated M-01 motor overloaded. Any questions?" Then wait. Use these facts only if asked: ') + facts,
        }] }],
      },
    }))
  })
  socket.on('message', (message) => {
    try {
      const event = JSON.parse(message.toString())
      if (event.type === 'session.started') {
        ready = true
        clearTimeout(startup)
      } else if (event.type === 'session.output_audio.delta' && typeof event.delta === 'string' && event.delta && !closing) {
        output(Buffer.from(event.delta, 'base64'))
      } else if (event.type === 'error' && !closing) {
        onFailure('OpenAI rejected a GPT-Live audio request.')
      } else if (event.type === 'session.closed') {
        if (!closing) onFailure('GPT-Live ended the audio session early.')
        socket.close()
      }
    } catch {
      if (!closing) onFailure('GPT-Live returned an unreadable audio event.')
    }
  })
  socket.on('error', () => {
    if (!closing) onFailure('Could not connect the GPT-Live audio session.')
  })
  socket.on('close', () => {
    clearTimeout(startup)
    if (!closing) onFailure('GPT-Live disconnected from the WhatsApp call.')
  })
  return {
    send(samples) {
      if (ready && !closing && socket.readyState === 1 && socket.bufferedAmount < SEND_LIMIT) {
        socket.send(JSON.stringify({ type: 'session.input_audio.append', audio: encodePcm(samples).toString('base64') }))
      }
    },
    async close() {
      closing = true
      clearTimeout(startup)
      if (socket.readyState !== 1) {
        if (socket.readyState === 0) socket.terminate()
        return
      }
      await new Promise((resolveClose) => {
        const timeout = setTimeout(() => { socket.terminate(); resolveClose() }, 2_000)
        socket.once('close', () => { clearTimeout(timeout); resolveClose() })
        socket.send(JSON.stringify({ type: 'session.close' }))
      })
    },
  }
}

export async function waitForVoiceCall({ call, CallState, source, WebSocket, apiKey, model, facts, openingAudio, relayStats }) {
  let live
  let answered = false
  let generatedAudio = false
  let callerSpoke = false
  let liveFailure
  let mediaConnected = false
  let briefingQueued = false
  let answerTimeout
  let callTimeout
  let stopInputClock
  let lastInputAt = 0
  let callerSpeechAt = -Infinity
  let speechFrames = 0
  const inputSilence = new Float32Array(sampleRate / 50)
  const result = () => {
    if (source.forwardedAudio) {
      if (openingAudio) {
        if (relayStats?.()?.sentPackets === 0) {
          return { state: 'failed', detail: 'The briefing reached the local call engine, but the WhatsApp relay sent no packets.' }
        }
        if (liveFailure) return { state: 'accepted', detail: `The overload briefing reached the WhatsApp call engine. ${liveFailure}` }
        return { state: 'accepted', detail: generatedAudio
          ? 'The overload briefing reached the WhatsApp call engine and GPT-Live generated a follow-up.'
          : 'The overload briefing reached the WhatsApp call engine. No GPT-Live follow-up was generated.' }
      }
      return { state: 'accepted', detail: 'GPT-Live audio was sent to the WhatsApp call engine. Verify that you heard the briefing.' }
    }
    if (!answered) return { state: 'failed', detail: 'WhatsApp did not confirm that the call was answered.' }
    if (openingAudio && !briefingQueued) return { state: 'failed', detail: 'The call was answered, but the WhatsApp media connection did not open.' }
    if (!source.captureStarted) return { state: 'failed', detail: 'WhatsApp reported an answer, but its audio channel did not open.' }
    if (openingAudio) return { state: 'failed', detail: 'The WhatsApp audio channel opened, but the overload briefing did not reach the call engine.' }
    if (!generatedAudio) return { state: 'failed', detail: 'The WhatsApp audio channel opened, but GPT-Live did not send speech.' }
    return { state: 'failed', detail: 'GPT-Live sent audio, but no audible samples reached the WhatsApp call engine.' }
  }
  const queueBriefing = () => {
    if (!openingAudio || briefingQueued || !answered) return
    const relay = relayStats?.()
    if (!mediaConnected && !(relay?.openConnections && relay.receivedPackets)) return
    briefingQueued = true
    call.mute?.(false)
    source.enqueue(openingAudio)
  }
  try {
    return await new Promise((resolveCall) => {
      const failed = (detail) => resolveCall({ state: 'failed', detail })
      const connect = () => {
        if (answered) return
        answered = true
        clearTimeout(answerTimeout)
        callTimeout = setTimeout(() => resolveCall(result()), CALL_MS)
        live = startLiveAudio({
          WebSocket, apiKey, model, facts, recordedBriefing: Boolean(openingAudio),
          onFailure(detail) {
            if (openingAudio) liveFailure ??= detail
            else failed(detail)
          },
          output(bytes) {
            if (openingAudio && (!briefingQueued || !callerSpoke)) return
            if (speechFrames >= 3 && performance.now() - callerSpeechAt < 250) return
            generatedAudio ||= bytes.some(Boolean)
            source.enqueue(bytes)
          },
        })
        // The SDK only emits non-silent receive frames. Supply quiet frames
        // between them so GPT-Live can detect the end of the engineer's turn.
        stopInputClock = startFrameClock(20, () => {
          queueBriefing()
          if (performance.now() - lastInputAt >= 20) live.send(inputSilence)
        })
      }
      const connectMedia = () => {
        mediaConnected = true
        connect()
        queueBriefing()
      }
      answerTimeout = setTimeout(() => resolveCall(result()), 25_000)
      call.once('answered', connect)
      call.once('connected', connectMedia)
      call.on('audio', (samples) => {
        connectMedia()
        lastInputAt = performance.now()
        const energy = samples.reduce((sum, sample) => sum + sample * sample, 0)
        if (energy > samples.length * 0.018 ** 2) {
          speechFrames = lastInputAt - callerSpeechAt < 80 ? speechFrames + 1 : 1
          callerSpeechAt = lastInputAt
          if (speechFrames === 3) {
            callerSpoke = true
            if (!openingAudio || source.forwardedAudio) source.clear()
          }
        }
        live.send(samples)
      })
      call.once('error', () => failed('WhatsApp reported a call error.'))
      if (call.state === CallState.Active) connectMedia()
      else if (call.state === CallState.AcceptReceived) connect()
      void call.waitForEnd().then(() => resolveCall(result()))
    })
  } finally {
    clearTimeout(answerTimeout)
    clearTimeout(callTimeout)
    stopInputClock?.()
    try { call.end() } catch {}
    await live?.close()
  }
}

function borrowSocket(socket, unsubscribe) {
  function listeners(emitter) {
    return {
      on(event, callback) {
        emitter.on(event, callback)
        unsubscribe.push(() => emitter.off(event, callback))
      },
    }
  }
  return {
    ...socket,
    // The pinned caller wraps keys.set and adds signaling listeners. Its
    // per-call hooks must leave the group listener's socket intact.
    authState: { ...socket.authState, keys: { ...socket.authState.keys } },
    ev: listeners(socket.ev),
    ws: listeners(socket.ws),
  }
}

export async function runWhatsAppCall({ phone, apiKey, model, facts }, socket) {
  if (!await registered()) return { state: 'skipped', detail: 'Link the WhatsApp sender with npm run whatsapp:pair first.' }

  let modules
  try {
    modules = await Promise.all([
      loadCaller(), localModule('ws/wrapper.mjs'),
      readFile(new URL('./audio/overload-briefing.pcm', import.meta.url)).catch(() => null),
    ])
  } catch {
    return { state: 'failed', detail: 'The optional Baileys WhatsApp SDK could not load. Check the README installation steps.' }
  }
  const [{ VoipClient, CallState }, { default: WebSocket }, openingAudio] = modules
  const source = createAudioSource()
  const unsubscribe = []
  const client = new VoipClient({
    authDir: auth, createAudioFeeder: source.createFeeder,
    socket: socket && borrowSocket(socket, unsubscribe),
  })
  try {
    await client.connect()
    const call = await client.call(phone.replace(/^\+/, ''), { durationMs: 0 })
    return await waitForVoiceCall({
      call, CallState, source, WebSocket, apiKey, model, facts, openingAudio,
      relayStats: client.factoryMindRelayStats,
    })
  } finally {
    try { client.disconnect() } catch {}
    for (const remove of unsubscribe) remove()
    source.close()
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain && process.argv[2] === '--pair') {
  const timeout = setTimeout(() => {
    process.stderr.write('WhatsApp pairing timed out. Try the pairing command again.\n')
    process.exit(1)
  }, 120_000)
  try {
    await pair()
  } catch (error) {
    const status = error?.output?.statusCode
    const setupErrors = [
      'Could not look up the current WhatsApp Web version.',
      'The installed baileys-caller SDK does not match the pinned version.',
      'Install the pinned Baileys release from the FactoryMind README.',
      'Pairing credentials were not saved.',
      'WhatsApp requested repeated reconnects during pairing.',
    ]
    const detail = Number.isInteger(status)
      ? `WhatsApp closed the pairing connection (status ${status}).`
      : setupErrors.includes(error?.message) ? error.message
        : 'Check the optional SDK installation and the connection to WhatsApp.'
    process.stderr.write(`Could not link WhatsApp. ${detail}\n`)
    process.exitCode = 1
  } finally {
    clearTimeout(timeout)
  }
} else if (isMain && process.send) {
  process.once('disconnect', () => process.exit(1))
  process.once('message', async (request) => {
    let result
    try {
      result = await runWhatsAppCall(request)
    } catch {
      result = { state: 'unknown', detail: 'The WhatsApp attempt ended without a verified result.' }
    }
    process.send(result, () => process.exit(0))
  })
}
