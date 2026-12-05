import type { DispatchResult, IncidentDispatch, IncidentReport } from '../src/incidents.ts'
import { placeWhatsAppCall } from './whatsappDispatch.ts'
import { postWhatsAppGroupAlert } from './whatsappGroupDispatch.ts'

export type DispatchOptions = {
  onCallName?: string
  whatsappGroupJid?: string
  phone?: string
  sipProvider?: string
  sipUsername?: string
  sipPassword?: string
  sipCallerNumber?: string
  apiKey?: string
  liveModel?: string
  voiceProvider?: string
  whatsappPhone?: string
  whatsappDial?: typeof placeWhatsAppCall
  whatsappGroupPost?: typeof postWhatsAppGroupAlert
  send?: typeof fetch
}

const WHATSAPP_GROUP_PATTERN = /^\d+(?:-\d+)?@g\.us$/
const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/
const SIP_PATTERN = /^sips:[a-z0-9.-]+(?::\d{1,5})?(?:;transport=tcp)?$/i

export function initialDispatch(options: DispatchOptions): IncidentDispatch {
  return {
    onCall: options.onCallName?.trim() || 'On-call engineer',
    shift: 'All-day on-call shift',
    whatsappGroup: { state: 'sending', detail: 'Preparing the WhatsApp group alert.' },
    voice: { state: 'sending', detail: 'Preparing the GPT-Live call.' },
  }
}

type ReportBrief = { id: string; onCall: string; facts: string }

function makeBrief(report: IncidentReport, dispatch: IncidentDispatch): ReportBrief {
  const { before, during, after } = report.capture
  const peak = Math.max(...during.map(({ current }) => current))
  const baseline = before[before.length - 1]
  const stop = after[0]
  return {
    id: report.capture.id.slice(0, 8),
    onCall: dispatch.onCall,
    facts: `Station M-01 experienced a simulated motor overload and coordinated production pause. Current rose from ${baseline.current.toFixed(2)} A before the alarm to a sampled peak of ${peak.toFixed(2)} A, then measured ${stop.current.toFixed(2)} A at the stop. The cause is awaiting engineer confirmation.`,
  }
}

async function postWhatsAppGroup(report: IncidentReport, brief: ReportBrief, options: DispatchOptions): Promise<DispatchResult> {
  const groupJid = options.whatsappGroupJid?.trim()
  if (!groupJid) return { state: 'skipped', detail: 'WhatsApp group JID is unset.' }
  if (!WHATSAPP_GROUP_PATTERN.test(groupJid)) {
    return { state: 'failed', detail: 'Use a valid WhatsApp group JID ending in @g.us.' }
  }
  const history = report.suggestions?.map(({ cause, count, total }) =>
    `• ${cause} · ${Math.round(100 * count / total)}% (${count}/${total})`)
  if (history?.length) {
    const mockLabel = report.mockHistoryCount ? ` (includes ${report.mockHistoryCount} mock engineer replies)` : ''
    history.unshift(`Earlier confirmed causes${mockLabel}`)
  }
  const text = [
    'FactoryMind · Simulated motor overload',
    `Incident ${brief.id} · On call ${brief.onCall}`,
    brief.facts,
    report.text.summary,
    ...(history?.length ? [history.join('\n')] : []),
  ].join('\n\n')
  const { dispatch: _dispatch, ...savedReport } = report
  return (options.whatsappGroupPost ?? postWhatsAppGroupAlert)({ groupJid, text, report: savedReport })
}

async function dialEngineer(brief: ReportBrief, options: DispatchOptions): Promise<DispatchResult> {
  if (options.voiceProvider === 'whatsapp') {
    const { whatsappPhone, apiKey } = options
    if (!whatsappPhone || !apiKey) {
      return { state: 'skipped', detail: 'Set the WhatsApp recipient and OpenAI API key to enable calls.' }
    }
    if (!PHONE_PATTERN.test(whatsappPhone)) {
      return { state: 'failed', detail: 'Use the recipient’s international E.164 WhatsApp number.' }
    }
    const groupJid = options.whatsappGroupJid?.trim()
    return (options.whatsappDial ?? placeWhatsAppCall)({
      phone: whatsappPhone,
      apiKey,
      model: options.liveModel || 'gpt-live-1',
      facts: brief.facts,
      ...(groupJid && WHATSAPP_GROUP_PATTERN.test(groupJid) ? { groupJid } : {}),
    })
  }
  if (options.voiceProvider && options.voiceProvider !== 'sip') {
    return { state: 'failed', detail: 'Set the voice provider to sip or whatsapp.' }
  }
  const { phone, sipProvider, sipUsername, sipPassword, sipCallerNumber, apiKey } = options
  if (!phone || !sipProvider || !sipUsername || !sipPassword || !sipCallerNumber || !apiKey) {
    return { state: 'skipped', detail: 'Set the recipient’s phone number, SIP trunk settings, and OpenAI API key to enable calls.' }
  }
  if (!PHONE_PATTERN.test(phone) || !PHONE_PATTERN.test(sipCallerNumber) || !SIP_PATTERN.test(sipProvider)) {
    return { state: 'failed', detail: 'Use international E.164 phone numbers and a sips: provider endpoint.' }
  }
  const response = await (options.send ?? fetch)('https://api.openai.com/v1/live/sessions', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      session: {
        model: options.liveModel || 'gpt-live-1',
        audio: { output: { voice: 'marin' } },
        delegation: { type: 'client' },
        instructions: 'You are the FactoryMind AI voice assistant delivering an incident briefing. Speak English. All machine data is simulated. Use only the supplied incident facts. Keep the briefing short, ask for verbal acknowledgement, and pause to listen. Never claim a fault cause was confirmed, that equipment is physically stopped, or that a call acknowledgement was recorded. Do not provide machine-control instructions.',
        input: [{ type: 'message', role: 'developer', content: [{
          type: 'input_text',
          text: `Speak first when the call connects. Introduce yourself as the FactoryMind AI assistant and explicitly say this is a simulation. Explain incident ${brief.id} using these facts. ${brief.facts} Ask whether the engineer received the alert, then pause and listen.`,
        }] }],
      },
      transport: {
        type: 'sip',
        destination: phone,
        trunk: {
          provider_url: sipProvider,
          caller_number: sipCallerNumber,
          auth: { type: 'digest', username: sipUsername, password: sipPassword },
        },
      },
    }),
  })
  if (!response.ok) {
    await response.body?.cancel()
    const state = response.status >= 500 ? 'unknown' : 'failed'
    return { state, detail: `GPT-Live returned HTTP ${response.status}. Check the SIP trunk and OpenAI project.` }
  }
  const call = await response.json() as { session?: { id?: string } }
  return call.session?.id
    ? { state: 'accepted', detail: 'GPT-Live initialized the outbound call. Answer status is unverified.' }
    : { state: 'unknown', detail: 'GPT-Live did not return a call session ID.' }
}

export async function dispatchIncident(
  report: IncidentReport,
  pending: IncidentDispatch,
  options: DispatchOptions,
  update: (channel: 'whatsappGroup' | 'voice', result: DispatchResult) => void,
) {
  const brief = makeBrief(report, pending)
  await Promise.all([
    postWhatsAppGroup(report, brief, options)
      .catch((): DispatchResult => ({ state: 'unknown', detail: 'The WhatsApp group alert could not be verified.' }))
      .then((result) => update('whatsappGroup', result)),
    dialEngineer(brief, options)
      .catch((): DispatchResult => ({ state: 'unknown', detail: 'The GPT-Live call request could not be verified.' }))
      .then((result) => update('voice', result)),
  ])
}
