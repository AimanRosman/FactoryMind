import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { DispatchResult, IncidentReport } from '../src/incidents.ts'

export const groupControlFile = resolve('.factorymind', 'whatsapp-group-bot.json')

export type GroupAlert = { groupJid: string; text: string; report: Omit<IncidentReport, 'dispatch'> }
export type GroupCall = { groupJid: string; phone: string; apiKey: string; model: string; facts: string }

export type BotEndpoint = { pid: number; port: number; token: string }

export async function readGroupBotEndpoint(): Promise<BotEndpoint | null> {
  try {
    const { pid, port, token } = JSON.parse(await readFile(groupControlFile, 'utf8')) as BotEndpoint
    if (Number.isInteger(pid) && pid > 0 && Number.isInteger(port) && port > 0 && port <= 65_535 &&
        typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)) return { pid, port, token }
  } catch {
    // The listener publishes its endpoint only while it is running.
  }
  return null
}

async function requestGroupBot(path: '/alert' | '/call', request: GroupAlert | GroupCall): Promise<DispatchResult> {
  const endpoint = await readGroupBotEndpoint()
  const unavailable = { state: 'skipped', detail: 'Start the linked WhatsApp bot with npm run whatsapp:bot.' } as const
  if (!endpoint) return unavailable
  try {
    const response = await fetch(`http://127.0.0.1:${endpoint.port}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${endpoint.token}` },
      body: JSON.stringify(request),
      redirect: 'error',
      signal: AbortSignal.timeout(path === '/call' ? 120_000 : 40_000),
    })
    if (!response.ok) return unavailable
    const result = await response.json() as DispatchResult
    if (['accepted', 'failed', 'skipped', 'unknown'].includes(result.state) && typeof result.detail === 'string') return result
  } catch (error) {
    if (error instanceof Error && 'cause' in error &&
        (error.cause as NodeJS.ErrnoException | undefined)?.code === 'ECONNREFUSED') return unavailable
  }
  return { state: 'unknown', detail: 'The WhatsApp bot did not confirm the result. Check WhatsApp before retrying.' }
}

export function postWhatsAppGroupAlert(request: GroupAlert): Promise<DispatchResult> {
  return requestGroupBot('/alert', request)
}

export function dialThroughGroupBot(request: GroupCall): Promise<DispatchResult> {
  return requestGroupBot('/call', request)
}
