import type { IncidentChatTurn, IncidentReport } from '../src/incidents.ts'

export function explicitIncidentRef(question: string): string | undefined

export function createGroupResponse(options: {
  question: string
  reports: IncidentReport[]
  referencedReport?: IncidentReport
  instructions?: string
  context?: IncidentChatTurn[]
  apiKey?: string
  model?: string
  send?: typeof fetch
  surface?: 'whatsapp' | 'dashboard'
}): Promise<{ text: string; incidentRef?: string; pdfReport?: IncidentReport }>
