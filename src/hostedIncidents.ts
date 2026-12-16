import { CAUSE_MAX_LENGTH, isCauseQuestion } from './incidents.ts'
import type { IncidentCapture, IncidentChatTurn, IncidentReport } from './incidents.ts'
import { demoReport } from './demoReport.ts'
import { createGroupResponse, explicitIncidentRef } from '../server/whatsappGroupReplies.mjs'

declare const __HOSTED_DEMO__: boolean
export const isHostedDemo = typeof __HOSTED_DEMO__ !== 'undefined' && __HOSTED_DEMO__
const STORAGE_KEY = 'factorymind-hosted-incidents-v1'
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const LIMIT = 20
let memory: IncidentReport[] = []
let storageAvailable = true

function isCapture(value: unknown): value is IncidentCapture {
  if (!value || typeof value !== 'object') return false
  const capture = value as IncidentCapture
  return UUID.test(capture.id) && capture.complete === true &&
    Number.isFinite(capture.triggeredAt) && Number.isFinite(capture.stoppedAt) &&
    (['before', 'during', 'after'] as const).every(key => Array.isArray(capture[key]) &&
      capture[key].length > 0 && capture[key].length <= 200 && capture[key].every(sample =>
        ['elapsed', 'current', 'vibration', 'temperature', 'rpm'].every(metric =>
          Number.isFinite(sample[metric as keyof typeof sample]))))
}

function readReports() {
  if (!storageAvailable) return memory
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    if (Array.isArray(saved)) memory = saved.filter((report): report is IncidentReport =>
      report && isCapture(report.capture) && typeof report.generatedAt === 'string' &&
      report.source === 'demo' && typeof report.text?.summary === 'string' &&
      Array.isArray(report.text?.observations) && report.text.observations.every((item: unknown) => typeof item === 'string') &&
      Array.isArray(report.text?.possibleCauses) && report.text.possibleCauses.every((item: unknown) => typeof item === 'string') &&
      Array.isArray(report.suggestions) && report.suggestions.every((item: { cause?: unknown; count: number; total: number }) =>
        typeof item.cause === 'string' && Number.isInteger(item.count) && item.count > 0 && Number.isInteger(item.total) && item.total >= item.count) &&
      (report.confirmedCause === null || typeof report.confirmedCause === 'string')
    ).slice(0, LIMIT)
  } catch { /* Keep an in-memory session when browser storage is unavailable. */ }
  return memory
}

function saveReports(reports: IncidentReport[]) {
  memory = reports.slice(0, LIMIT)
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(memory)) }
  catch { storageAvailable = false /* Reports remain available for this page session. */ }
}

export async function hostedIncidentRequest<T>(route = '', method = 'GET', body?: unknown): Promise<T> {
  const reports = readReports()
  if (route === '' && method === 'GET') return structuredClone(reports) as T
  if (route === '' && method === 'POST') {
    if (!isCapture(body)) throw new Error('The simulated incident capture is incomplete.')
    const existing = reports.find(report => report.capture.id === body.id)
    if (existing) return structuredClone(existing) as T
    const confirmed = reports.filter(report => report.confirmedCause && !isCauseQuestion(report.confirmedCause))
    const counts = new Map<string, { cause: string; count: number; total: number }>()
    for (const report of confirmed) {
      const cause = report.confirmedCause!.trim()
      const key = cause.toLowerCase()
      const count = counts.get(key)
      if (count) count.count++
      else counts.set(key, { cause, count: 1, total: confirmed.length })
    }
    const report: IncidentReport = {
      capture: structuredClone(body), source: 'demo', text: demoReport(body),
      generatedAt: new Date().toISOString(), confirmedCause: null,
      suggestions: [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 3),
      dispatch: {
        onCall: 'Browser demo', shift: 'Simulated shift',
        whatsappGroup: { state: 'skipped', detail: 'Hosted demo: no messages are sent.' },
        voice: { state: 'skipped', detail: 'Hosted demo: no calls are placed.' },
      },
    }
    saveReports([report, ...reports])
    return structuredClone(report) as T
  }
  if (route === '/chat' && method === 'POST') {
    const request = body as { question?: string; context?: IncidentChatTurn[] }
    if (typeof request?.question !== 'string' || !request.question.trim()) throw new Error('Enter an incident question.')
    const context = request.context ?? []
    const reference = explicitIncidentRef(request.question) ?? [...context].reverse().find(turn => turn.incidentRef)?.incidentRef
    const referencedReport = reference ? reports.find(report => report.capture.id.slice(0, 8).toLowerCase() === reference) : undefined
    const result = await createGroupResponse({ question: request.question.slice(0, 1000),
      reports, referencedReport, context, surface: 'dashboard' })
    return { text: result.text, incidentRef: result.incidentRef,
      ...(result.pdfReport ? { pdf: {
        url: '/api/incidents/' + result.pdfReport.capture.id + '/pdf',
        fileName: 'FactoryMind-incident-' + result.pdfReport.capture.id.slice(0, 8) + '.pdf',
      } } : {}),
    } as T
  }
  if (method === 'PUT' && UUID.test(route.slice(1))) {
    const cause = (body as { cause?: string })?.cause?.trim().replace(/\s+/g, ' ') ?? ''
    if (!cause || cause.length > CAUSE_MAX_LENGTH || isCauseQuestion(cause)) throw new Error('Enter a confirmed diagnosis of up to ' + CAUSE_MAX_LENGTH + ' characters.')
    const report = reports.find(item => item.capture.id === route.slice(1))
    if (!report) throw new Error('Incident report not found on this device.')
    report.confirmedCause = cause
    saveReports(reports)
    return structuredClone(report) as T
  }
  throw new Error('Unsupported browser demo request.')
}

export async function downloadHostedPdf(id: string) {
  const report = readReports().find(item => item.capture.id === id)
  if (!report) throw new Error('This report is no longer saved on this device.')
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  let page = pdf.addPage([595, 842])
  let y = 792
  const lines = [
    'FACTORYMIND | SIMULATED INCIDENT REPORT',
    'Browser demo - synthetic telemetry, no connected machinery or external dispatch.',
    'Reference: #' + id.slice(0, 8) + ' | Generated: ' + report.generatedAt,
    '', 'SUMMARY', report.text.summary, '', 'OBSERVED EVIDENCE', ...report.text.observations,
    '', 'POSSIBLE CAUSES (HYPOTHESES)', ...report.text.possibleCauses,
    '', 'ENGINEER-CONFIRMED CAUSE', report.confirmedCause ?? 'Not yet confirmed.',
    '', 'EARLIER CONFIRMED CASES', ...report.suggestions.map(item => item.cause + ': ' + item.count + '/' + item.total),
    '', 'TELEMETRY: window | seconds relative to trigger | A | mm/s | C | RPM',
    ...(['before', 'during', 'after'] as const).flatMap(window => report.capture[window].map(sample =>
      [window, (sample.elapsed - report.capture.triggeredAt).toFixed(2), sample.current.toFixed(2),
        sample.vibration.toFixed(2), sample.temperature.toFixed(1), sample.rpm].join(' | '))),
  ]
  for (const line of lines) {
    // Standard PDF fonts cannot represent every Unicode character.
    const safe = [...line].map(char => { try { font.encodeText(char); return char } catch { return '?' } }).join('')
    const chunks: string[] = []
    let current = ''
    for (const word of safe.split(' ')) {
      const candidate = current ? current + ' ' + word : word
      if (font.widthOfTextAtSize(candidate, 9) <= 515) { current = candidate; continue }
      if (current) chunks.push(current)
      current = ''
      for (const character of word) {
        if (font.widthOfTextAtSize(current + character, 9) > 515) { chunks.push(current); current = '' }
        current += character
      }
    }
    chunks.push(current)
    for (const chunk of chunks) {
      if (y < 45) { page = pdf.addPage([595, 842]); y = 792 }
      page.drawText(chunk.trim(), { x: 40, y, size: 9, font, color: rgb(0.1, 0.2, 0.22) })
      y -= 15
    }
  }
  const bytes = await pdf.save()
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'FactoryMind-incident-' + id.slice(0, 8) + '.pdf'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
