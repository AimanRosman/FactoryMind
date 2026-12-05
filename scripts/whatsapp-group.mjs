import { randomBytes } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { createGroupResponse, explicitIncidentRef, getGroupMention } from '../server/whatsappGroupReplies.mjs'
import { localModule, registered, runWhatsAppCall } from './whatsapp-caller.mjs'

const GROUP_JID = /^\d+(?:-\d+)?@g\.us$/
const MEMBER_JID = /^(\d+)(?:_\d+)?(?::\d+)?@(lid|s\.whatsapp\.net|c\.us)$/
const THREAD_TIMEOUT_MS = 30 * 60_000
const MEDIA_UPLOAD_TIMEOUT_MS = 30_000
const safeLogger = {
  level: 'silent', child() { return this },
  trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {},
}

class GroupBotError extends Error {}

async function claimEndpoint(endpoint, { groupControlFile, readGroupBotEndpoint }) {
  await mkdir(dirname(groupControlFile), { recursive: true })
  try {
    await writeFile(groupControlFile, JSON.stringify(endpoint), { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const previous = await readGroupBotEndpoint()
    if (!previous) throw new GroupBotError('The WhatsApp bot is starting or its local endpoint file is unreadable.')
    try {
      process.kill(previous.pid, 0)
    } catch (pidError) {
      if (pidError.code === 'ESRCH') {
        await unlink(groupControlFile)
        await writeFile(groupControlFile, JSON.stringify(endpoint), { flag: 'wx', mode: 0o600 })
        return
      }
    }
    throw new GroupBotError('A WhatsApp bot is already running in this project.')
  }
}

async function readRequest(request, limit) {
  const chunks = []
  let bytes = 0
  for await (const chunk of request) {
    bytes += chunk.length
    if (bytes > limit) throw new Error('WhatsApp request exceeds the local limit.')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'))
}

async function reportPdfMessage(report, text) {
  const { createIncidentPdf } = await import('../server/incidentPdf.mjs')
  const caption = text.length > 1000 ? text.slice(0, 999).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + '…' : text
  return {
    document: await createIncidentPdf(report),
    mimetype: 'application/pdf',
    fileName: 'FactoryMind-incident-' + report.capture.id.slice(0, 8) + '.pdf',
    caption,
  }
}

function connectingResult() {
  return { state: 'skipped', detail: 'The WhatsApp bot is still connecting. Wait for its ready message.' }
}

async function sendGroupAlert(getSocket, groupJid, { text, report }) {
  let content = { text }
  if (report) {
    try {
      content = await reportPdfMessage(report, text)
    } catch {
      process.stderr.write('FactoryMind could not generate the PDF for a WhatsApp group alert.\n')
      content = { text: text + '\n\nThe incident PDF could not be generated.' }
    }
  }

  const socket = getSocket()
  if (!socket) return connectingResult()
  // Keep the alert and file in one message. An upload or send failure is
  // ambiguous, so only fall back to text if PDF generation itself fails.
  const sent = await socket.sendMessage(groupJid, content, content.document
    ? { mediaUploadTimeoutMs: MEDIA_UPLOAD_TIMEOUT_MS } : undefined)
  if (!sent?.key?.id) return { state: 'unknown', detail: 'WhatsApp did not confirm the group alert.' }
  if (content.document) return { state: 'accepted', detail: 'WhatsApp accepted the group alert with the incident PDF.' }
  if (report) return { state: 'accepted', detail: 'WhatsApp accepted the group alert. The incident PDF could not be generated.' }
  return { state: 'accepted', detail: 'WhatsApp accepted the group alert. Check the group for delivery.' }
}

export async function startGroupControl(groupJid, getSocket, dial = runWhatsAppCall) {
  const endpointStore = await import('../server/whatsappGroupDispatch.ts')
  const { groupControlFile, readGroupBotEndpoint } = endpointStore
  let calling = false
  const token = randomBytes(32).toString('hex')
  const server = createServer(async (request, response) => {
    if (request.method !== 'POST' || request.headers.authorization !== 'Bearer ' + token ||
        !['/alert', '/call'].includes(request.url)) {
      response.writeHead(404).end()
      return
    }
    let result
    try {
      const body = await readRequest(request, request.url === '/alert' ? 65_536 : 32_000)
      const socket = getSocket()
      if (body?.groupJid !== groupJid) {
        result = { state: 'failed', detail: 'FactoryMind and the WhatsApp bot are configured for different groups.' }
      } else if (!socket) {
        result = connectingResult()
      } else if (request.url === '/alert' && typeof body.text === 'string' && body.text.trim()) {
        result = await sendGroupAlert(getSocket, groupJid, body)
      } else if (request.url === '/call' && /^\+[1-9]\d{7,14}$/.test(body.phone ?? '') &&
                 [body.apiKey, body.model, body.facts].every((value) => typeof value === 'string' && value)) {
        if (calling) {
          result = { state: 'skipped', detail: 'The WhatsApp sender is already on a call.' }
        } else {
          calling = true
          try { result = await dial(body, socket) } finally { calling = false }
        }
      } else {
        result = { state: 'failed', detail: 'The WhatsApp bot received an invalid request.' }
      }
    } catch {
      result = { state: 'unknown', detail: 'The WhatsApp bot did not confirm the result. Check WhatsApp before retrying.' }
    }
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result))
  })
  await new Promise((ready, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', ready)
  })
  try {
    await claimEndpoint({ pid: process.pid, port: server.address().port, token }, endpointStore)
  } catch (error) {
    server.close()
    throw error
  }
  return async () => {
    server.close()
    server.closeAllConnections()
    if ((await readGroupBotEndpoint())?.token === token) await unlink(groupControlFile)
  }
}

function relevantReports(DatabaseSync, databasePath, question, context) {
  let database
  try {
    database = new DatabaseSync(databasePath, { readOnly: true, timeout: 500 })
    const rows = database.prepare(
      'SELECT id, report, confirmed_cause FROM simulated_overloads ORDER BY rowid DESC LIMIT 5',
    ).all()
    const reference = explicitIncidentRef(question) ?? context.findLast((turn) => turn.incidentRef)?.incidentRef
    const older = reference && !rows.some((row) => row.id.slice(0, 8).toLowerCase() === reference)
      ? database.prepare(
        'SELECT id, report, confirmed_cause FROM simulated_overloads WHERE lower(substr(id, 1, 8)) = ? ORDER BY rowid DESC LIMIT 1',
      ).get(reference) : undefined
    const parseRows = (records) => records.flatMap((row) => {
      try { return [{ ...JSON.parse(row.report), confirmedCause: row.confirmed_cause }] } catch { return [] }
    })
    return { reports: parseRows(rows), referencedReport: older && parseRows([older])[0] }
  } catch {
    return { reports: [] }
  } finally {
    database?.close()
  }
}

export function createMentionHandler({ groupJid, getSocket, getReports, getInstructions, apiKey, model, startedAt }) {
  const seen = new Set()
  const threads = new Map()
  let pending = Promise.resolve()
  return async ({ type, messages, requestId }) => {
    if (type !== 'notify' || requestId) return
    const socket = getSocket()
    if (!socket) return
    for (const message of messages) {
      const timestamp = Number(message.messageTimestamp)
      if (!Number.isFinite(timestamp) || timestamp < startedAt) continue
      const ownJids = [socket.user?.id, socket.user?.lid]
      const mention = getGroupMention({ message, groupJid, ownJids })
      if (!mention || seen.has(mention.id)) continue
      seen.add(mention.id)
      if (seen.size > 1024) seen.delete(seen.values().next().value)
      pending = pending.then(async () => {
        let sendingPdf = false
        try {
          if (!getSocket()) {
            seen.delete(mention.id)
            return
          }
          const memberKeys = [message.key.participant, message.key.participantAlt].flatMap((jid) => {
            const match = MEMBER_JID.exec(jid ?? '')
            return match ? [match[1] + '@' + (match[2] === 'c.us' ? 's.whatsapp.net' : match[2])] : []
          })
          const thread = memberKeys.map((key) => threads.get(key)).find((saved) => saved?.expiresAt > Date.now())
          const context = thread?.turns ?? []
          const response = await createGroupResponse({
            question: mention.text, ...getReports(mention.text, context),
            instructions: await getInstructions(), apiKey, model, context,
          })
          let content = { text: response.text }
          if (response.pdfReport) {
            try {
              content = await reportPdfMessage(response.pdfReport, response.text)
            } catch {
              content = { text: 'I found the incident, but the PDF could not be generated. Ask me about the readings or the engineer’s findings.' }
              process.stderr.write('FactoryMind could not generate a WhatsApp incident PDF.\n')
            }
          }
          const replySocket = getSocket()
          if (!replySocket) {
            seen.delete(mention.id)
            return
          }
          sendingPdf = Boolean(content.document)
          const sent = await replySocket.sendMessage(groupJid, content, {
            quoted: message,
            ...(sendingPdf ? { mediaUploadTimeoutMs: MEDIA_UPLOAD_TIMEOUT_MS } : {}),
          })
          if (sendingPdf) {
            if (sent?.key?.id) process.stdout.write('FactoryMind submitted a WhatsApp PDF attachment.\n')
            else process.stderr.write('FactoryMind could not confirm submission of a WhatsApp PDF attachment.\n')
          }
          const updatedThread = {
            turns: [...context.slice(-4),
              { role: 'user', text: mention.text },
              { role: 'assistant', text: content.text ?? content.caption, incidentRef: response.incidentRef },
            ],
            expiresAt: Date.now() + THREAD_TIMEOUT_MS,
          }
          for (const key of memberKeys) {
            threads.delete(key)
            threads.set(key, updatedThread)
          }
          while (threads.size > 256) threads.delete(threads.keys().next().value)
        } catch {
          process.stderr.write(sendingPdf
            ? 'FactoryMind could not send a WhatsApp PDF attachment.\n'
            : 'FactoryMind could not send a WhatsApp group reply.\n')
        }
      })
    }
    await pending
  }
}

export async function openSocket(signal) {
  if (!await registered()) throw new GroupBotError('Link the WhatsApp sender with npm run whatsapp:pair first.')
  let sdk
  try {
    sdk = await localModule('@whiskeysockets/baileys/lib/index.js')
  } catch {
    throw new GroupBotError('Install the optional WhatsApp SDK using the FactoryMind README.')
  }
  let version
  for (let attempt = 0; attempt < 3 && !signal.aborted; attempt++) {
    const latest = await sdk.fetchLatestWaWebVersion({ signal: AbortSignal.timeout(8_000) })
    if (latest.isLatest) {
      version = latest.version
      break
    }
    if (attempt < 2) await delay(1000, undefined, { signal })
  }
  if (signal.aborted) return null
  if (!version) throw new GroupBotError('Could not look up the current WhatsApp Web version.')
  const { state, saveCreds } = await sdk.useMultiFileAuthState(resolve('.factorymind', 'whatsapp-auth'))
  if (signal.aborted) return null
  const socket = sdk.default({
    auth: state, version, logger: safeLogger, syncFullHistory: false, markOnlineOnConnect: false,
  })
  let writes = Promise.resolve()
  const end = () => socket.end()
  signal.addEventListener('abort', end, { once: true })
  socket.ev.on('creds.update', () => {
    writes = writes.then(saveCreds).catch(() => {
      process.stderr.write('FactoryMind could not save WhatsApp credentials.\n')
      end()
    })
  })
  let resolveReady
  let resolveClosed
  const ready = new Promise((resolve) => { resolveReady = resolve })
  const closed = new Promise((resolve) => { resolveClosed = resolve })
  const startup = setTimeout(end, 25_000)
  socket.ev.on('connection.update', (update) => {
    if (update.connection === 'open') {
      clearTimeout(startup)
      resolveReady(true)
    }
    if (update.connection === 'close') {
      clearTimeout(startup)
      resolveReady(false)
      signal.removeEventListener('abort', end)
      const code = update.lastDisconnect?.error?.output?.statusCode
      const reason = sdk.DisconnectReason
      void writes.then(() => resolveClosed({
        relink: code === reason.loggedOut || code === reason.badSession,
        replaced: code === reason.connectionReplaced,
      }))
    }
  })
  return { socket, ready, closed }
}

async function listGroups(signal) {
  const active = await openSocket(signal)
  if (!active) return
  try {
    if (!await active.ready) throw new GroupBotError('WhatsApp did not connect. Check the linked sender and try again.')
    const groups = await active.socket.groupFetchAllParticipating()
    for (const { id, subject } of Object.values(groups).sort((a, b) => (a.subject ?? '').localeCompare(b.subject ?? ''))) {
      if (GROUP_JID.test(id)) console.log(id + '  ' + (subject ?? '').replace(/[\p{C}]/gu, ' '))
    }
    if (!Object.keys(groups).length) console.log('The linked sender has no WhatsApp groups.')
  } finally {
    active.socket.end()
    await active.closed
  }
}

async function listen(signal) {
  // Listing groups only needs the linked session. The bot also needs SQLite
  // and native TypeScript to read incident reports and accept dispatches.
  if (!process.features.typescript) {
    throw new GroupBotError('Start the WhatsApp bot with Node.js 24. This terminal is running ' + process.version + '.')
  }
  const [{ DatabaseSync }, { loadEnv }] = await Promise.all([import('node:sqlite'), import('vite')])
  const env = loadEnv('development', process.cwd(), ['OPENAI_', 'FACTORYMIND_'])
  const groupJid = env.FACTORYMIND_WHATSAPP_GROUP_JID?.trim()
  if (!GROUP_JID.test(groupJid ?? '')) {
    throw new GroupBotError('Set FACTORYMIND_WHATSAPP_GROUP_JID in .env.local using npm run whatsapp:groups.')
  }
  let socket
  const getSocket = () => socket
  const databasePath = env.FACTORYMIND_DB_PATH || resolve('.factorymind', 'incidents.sqlite')
  const onMention = createMentionHandler({
    groupJid, getSocket, apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL,
    getReports: (question, context) => relevantReports(DatabaseSync, databasePath, question, context),
    getInstructions: () => readFile(resolve('souls.md'), 'utf8').catch(() => ''),
    startedAt: Math.floor(Date.now() / 1000),
  })
  const stopControl = await startGroupControl(groupJid, getSocket)
  try {
    while (!signal.aborted) {
      const active = await openSocket(signal)
      if (!active) break
      if (await active.ready && !signal.aborted) {
        socket = active.socket
        socket.ev.on('messages.upsert', onMention)
        console.log('FactoryMind WhatsApp bot ready for group alerts and mentions.')
      }
      const status = await active.closed
      socket?.ev.off('messages.upsert', onMention)
      socket = undefined
      if (signal.aborted) break
      if (status.relink) throw new GroupBotError('The WhatsApp session needs to be linked again with npm run whatsapp:pair.')
      if (status.replaced) throw new GroupBotError('The WhatsApp session opened in another process. Close it and restart the bot.')
      console.log('WhatsApp disconnected. Reconnecting in 5 seconds.')
      await delay(5000, undefined, { signal })
    }
  } finally {
    await stopControl()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const shutdown = new AbortController()
  for (const event of ['SIGINT', 'SIGTERM']) process.once(event, () => shutdown.abort())
  try {
    const command = process.argv[2]
    if (command === '--groups') {
      await listGroups(shutdown.signal)
    } else if (command === '--listen') {
      await listen(shutdown.signal)
    } else {
      throw new GroupBotError('Run npm run whatsapp:groups or npm run whatsapp:bot.')
    }
  } catch (error) {
    if (!shutdown.signal.aborted) {
      const detail = error instanceof GroupBotError ? error.message : 'Check the local WhatsApp setup and connection, then try again.'
      process.stderr.write('WhatsApp bot stopped. ' + detail + '\n')
      process.exitCode = 1
    }
  }
}
