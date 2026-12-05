import type { TelemetrySample } from './useSimulation.ts'

export const LOOKBACK_SECONDS = 30
export const POST_STOP_SECONDS = 5
export const CAUSE_MAX_LENGTH = 160

export function isCauseQuestion(value: string) {
  const cause = value.trim()
  return /^(?:what|why|how|when|where|which|who|is|are|can|could|does|did|do|apa|kenapa|mengapa|bagaimana|macam mana|adakah)\b/i.test(cause) ||
    /[?？]$/.test(cause)
}

export type IncidentCapture = {
  id: string
  triggeredAt: number
  stoppedAt: number | null
  complete: boolean
  before: TelemetrySample[]
  during: TelemetrySample[]
  after: TelemetrySample[]
}

export type CauseSuggestion = {
  cause: string
  count: number
  total: number
}

export type ReportText = {
  summary: string
  observations: string[]
  possibleCauses: string[]
}

export type DispatchResult = {
  state: 'sending' | 'accepted' | 'skipped' | 'failed' | 'unknown'
  detail: string
}

export type IncidentDispatch = {
  onCall: string
  shift: string
  whatsappGroup?: DispatchResult
  teams?: DispatchResult
  voice: DispatchResult
}

export type IncidentReport = {
  capture: IncidentCapture
  generatedAt: string
  source: 'openai' | 'demo'
  text: ReportText
  suggestions: CauseSuggestion[]
  mockHistoryCount?: number
  confirmedCause: string | null
  dispatch?: IncidentDispatch
}

export type IncidentChatTurn = {
  role: 'user' | 'assistant'
  text: string
  incidentRef?: string
}

export type IncidentChatResponse = {
  text: string
  incidentRef?: string
  pdf?: { url: string; fileName: string }
}
