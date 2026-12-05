import { existsSync } from 'node:fs'
import { join } from 'node:path'
import PDFDocument from 'pdfkit'
import { isCauseQuestion } from '../src/incidents.ts'

const margin = 46
const color = {
  ink: '#172737', muted: '#4D6070', navy: '#142C40', teal: '#216954',
  paleGreen: '#EFF7F3', paleBlue: '#EFF4F8', line: '#CFD9E0', white: '#FFFFFF',
}
const windows = [
  ['Before', 'before'], ['During', 'during'], ['After', 'after'],
]
const windowsFontDir = join(process.env.WINDIR || 'C:/Windows', 'Fonts')
const localizedFonts = process.platform === 'win32' ? [
  { alias: 'Korean', file: 'malgun.ttf', script: /\p{Script=Hangul}/u },
  { alias: 'Japanese', file: 'YuGothR.ttc', face: 'YuGothic-Regular', script: /[\p{Script=Hiragana}\p{Script=Katakana}]/u },
  { alias: 'Chinese', file: 'msyh.ttc', face: 'MicrosoftYaHei', script: /\p{Script=Han}/u },
].filter(({ file }) => existsSync(join(windowsFontDir, file))) : []

function reportText(value, maxLength) {
  if (typeof value !== 'string') return ''
  return value.replace(/\bsk-[\w-]{8,}|https?:\/\/\S+|\b\d+(?:-\d+)?@(g\.us|s\.whatsapp\.net|lid)\b|\+[1-9]\d{7,14}\b/gi, '[redacted]')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[\u0000-\u001f\u007f\s]+/g, ' ')
    .trim().slice(0, maxLength)
}

function formatTime(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unavailable' : `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`
}

function reading(value, digits = 2) {
  if (!Number.isFinite(value)) return '-'
  return Math.abs(value) < 1000 || (digits === 0 && Math.abs(value) < 100000)
    ? value.toFixed(digits) : value.toExponential(1)
}

function range(samples, field, digits) {
  const values = samples.map((sample) => sample[field]).filter(Number.isFinite)
  const minimum = reading(Math.min(...values), digits)
  const maximum = reading(Math.max(...values), digits)
  return minimum === maximum ? minimum : `${minimum} - ${maximum}`
}

function contentWidth(doc) {
  return doc.page.width - margin * 2
}

function textFont(doc, value, options = {}) {
  const localized = localizedFonts.find(({ script }) => script.test(value))
  const font = localized?.alias ?? (options.bold ? 'Helvetica-Bold' : 'Helvetica')
  doc.font(font).fontSize(options.size ?? 11).fillColor(options.color ?? color.ink)
  return doc
}

function ensureSpace(doc, height) {
  if (doc.y + height > doc.page.height - margin) doc.addPage()
}

function body(doc, value, options = {}) {
  textFont(doc, value, options).text(value, margin, doc.y, { width: contentWidth(doc), lineGap: 2.5 })
  doc.moveDown(options.spacing ?? 0.45)
}

function heading(doc, label, minimumFollowingHeight = 32) {
  ensureSpace(doc, 22 + minimumFollowingHeight)
  body(doc, label, { size: 13, bold: true, spacing: 0.35 })
}

function header(doc, report) {
  doc.rect(0, 0, doc.page.width, 132).fill(color.navy)
  textFont(doc, 'FactoryMind', { size: 12, bold: true, color: '#A7E0CE' })
    .text('FactoryMind', margin, 27, { lineBreak: false })
  textFont(doc, 'M-01 motor overload', { size: 31, bold: true, color: color.white })
    .text('M-01 motor overload', margin, 46, { lineBreak: false })
  textFont(doc, 'SIMULATED INCIDENT REPORT', { size: 11, bold: true, color: '#A7E0CE' })
    .text('SIMULATED INCIDENT REPORT', margin, 96, { characterSpacing: 1, lineBreak: false })

  doc.y = 151
  body(doc, `Incident ${reportText(report.capture.id, 64)}`, { bold: true, spacing: 0.25 })
  const source = report.source === 'openai' ? 'OpenAI report' : 'Local report'
  body(doc, `Generated ${formatTime(report.generatedAt)}  |  ${source}`, { size: 10, color: color.muted, spacing: 1.15 })
  const alarm = reading(report.capture.triggeredAt)
  const stop = reading(report.capture.stoppedAt)
  body(doc, `Alarm triggered at ${alarm} s  |  Simulated stop at ${stop} s`, { spacing: 1.0 })
}

function confirmedCause(doc, value) {
  const cause = reportText(value, 160)
  const hasQuestion = isCauseQuestion(cause)
  const detail = !cause ? 'Pending engineer confirmation.' : hasQuestion
    ? 'Pending engineer confirmation. The saved response is a question.' : cause
  const x = margin + 13
  const width = contentWidth(doc) - 26
  const detailStyle = { bold: Boolean(cause && !hasQuestion) }
  const height = textFont(doc, detail, detailStyle).heightOfString(detail, { width, lineGap: 2 }) + 37
  ensureSpace(doc, height + 14)
  const y = doc.y
  doc.roundedRect(margin, y, contentWidth(doc), height, 5).fill(hasQuestion || !cause ? color.paleBlue : color.paleGreen)
  textFont(doc, 'Engineer-confirmed cause', { size: 10, bold: true, color: color.teal })
    .text('Engineer-confirmed cause', x, y + 10, { width, lineBreak: false })
  textFont(doc, detail, detailStyle).text(detail, x, y + 26, { width, lineGap: 2 })
  doc.y = y + height + 12
}

function telemetry(doc, capture) {
  const columnWidths = [51, 52, 82, 76, 90, 72]
  const headers = ['Window', 'Samples', 'Elapsed (s)', 'Current (A)', 'Vibration (mm/s)', 'Temp (°C)', 'Speed (RPM)']
  const rows = windows.map(([label, key]) => {
    const samples = Array.isArray(capture[key]) ? capture[key].slice(0, 32) : []
    return [label, String(samples.length), range(samples, 'elapsed', 2), range(samples, 'current', 2),
      range(samples, 'vibration', 2), range(samples, 'temperature', 1), range(samples, 'rpm', 0)]
  })

  heading(doc, 'Captured telemetry', 132)
  body(doc, 'Ranges summarize the saved readings. Elapsed time starts with the simulation.', { size: 10, color: color.muted, spacing: 0.55 })
  const top = doc.y
  const rowHeight = 24
  for (const [index, row] of [headers, ...rows].entries()) {
    const y = top + index * rowHeight
    doc.rect(margin, y, contentWidth(doc), rowHeight).fill(index === 0 ? color.navy : index % 2 ? color.paleBlue : color.white)
    let x = margin
    for (const [column, value] of row.entries()) {
      textFont(doc, value, { size: 8.7, bold: index === 0 || column === 0, color: index === 0 ? color.white : color.ink })
        .text(value, x + 7, y + 7.3, { lineBreak: false })
      x += columnWidths[column]
    }
  }
  doc.moveTo(margin, top + rowHeight * 4).lineTo(margin + contentWidth(doc), top + rowHeight * 4).strokeColor(color.line).stroke()
  doc.y = top + rowHeight * 4 + 15
}

function list(doc, label, entries) {
  if (!entries.length) return
  heading(doc, label)
  for (const entry of entries) body(doc, `- ${entry}`, { size: 10.5 })
  doc.moveDown(0.35)
}

function history(doc, suggestions, mockHistoryCount) {
  const displayed = suggestions.filter(({ cause, count, total }) => cause && !isCauseQuestion(cause) &&
    Number.isInteger(count) && Number.isInteger(total) && count > 0 && total >= count)
  if (!displayed.length) return
  heading(doc, 'Earlier engineer-confirmed history')
  if (mockHistoryCount > 0) body(doc, `Includes ${mockHistoryCount} simulated engineer confirmations.`, { size: 9.5, color: color.muted })
  for (const { cause, count, total } of displayed) {
    body(doc, `${cause}  |  ${Math.round(100 * count / total)}% (${count}/${total} earlier matching cases)`, { size: 10.5 })
  }
  body(doc, 'Percentages use the original saved case counts.', { size: 9.5, color: color.muted })
}

function footer(doc) {
  const { start, count } = doc.bufferedPageRange()
  for (let page = start; page < start + count; page++) {
    doc.switchToPage(page)
    if (page > start) textFont(doc, 'FactoryMind | Simulated M-01 motor overload', { size: 9, color: color.muted })
      .text('FactoryMind | Simulated M-01 motor overload', margin, 21, { lineBreak: false })
    const y = doc.page.height - 37
    doc.moveTo(margin, y).lineTo(doc.page.width - margin, y).strokeColor(color.line).stroke()
    textFont(doc, 'Simulated production-line data', { size: 9, color: color.muted })
      .text('Simulated production-line data', margin, y + 7, { lineBreak: false })
    const pageNumber = `${page - start + 1} / ${count}`
    doc.text(pageNumber, doc.page.width - margin - doc.widthOfString(pageNumber), y + 7, { lineBreak: false })
  }
}

export async function createIncidentPdf(report) {
  const doc = new PDFDocument({ size: 'A4', margin, bufferPages: true, info: {
    Title: 'FactoryMind simulated motor overload', Author: 'FactoryMind', Subject: 'Simulated incident report',
  } })
  for (const { alias, file, face } of localizedFonts) doc.registerFont(alias, join(windowsFontDir, file), face)
  const chunks = []
  doc.on('data', (chunk) => chunks.push(chunk))
  const complete = new Promise((resolve, reject) => {
    doc.once('end', () => resolve(Buffer.concat(chunks)))
    doc.once('error', reject)
  })
  header(doc, report)
  confirmedCause(doc, report.confirmedCause)
  heading(doc, 'Incident summary')
  body(doc, reportText(report.text.summary, 4200) || 'A saved summary is unavailable.', { spacing: 0.95 })
  telemetry(doc, report.capture)
  list(doc, 'Observed evidence', report.text.observations.slice(0, 8).map((value) => reportText(value, 450)).filter(Boolean))
  list(doc, 'Possible causes under review', report.text.possibleCauses.slice(0, 8)
    .map((value) => reportText(value, 450).replace(/^hypothesis\s*:\s*/i, '')).filter(Boolean))
  history(doc, report.suggestions.slice(0, 3).map((entry) => ({ ...entry, cause: reportText(entry.cause, 160) })), report.mockHistoryCount)
  footer(doc)
  doc.end()
  return complete
}
