import { fork } from 'node:child_process'
import { resolve } from 'node:path'
import type { DispatchResult } from '../src/incidents.ts'
import { dialThroughGroupBot } from './whatsappGroupDispatch.ts'

type WhatsAppCall = { phone: string; apiKey: string; model: string; facts: string; groupJid?: string }
let active = false

export async function placeWhatsAppCall(request: WhatsAppCall): Promise<DispatchResult> {
  if (request.groupJid) return dialThroughGroupBot({ ...request, groupJid: request.groupJid })
  if (active) return { state: 'skipped', detail: 'The WhatsApp sender is already on a call.' }
  active = true
  try {
    const child = fork(resolve('scripts', 'whatsapp-caller.mjs'), [], {
      execArgv: [],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      windowsHide: true,
    })
    return await new Promise((resolveResult) => {
      let settled = false
      const finish = (result: DispatchResult) => {
        if (settled) return
        settled = true
        clearTimeout(timeout)
        if (child.connected) child.disconnect()
        resolveResult(result)
      }
      const unavailable = { state: 'unknown', detail: 'The WhatsApp call worker did not return a result.' } as const
      const timeout = setTimeout(() => {
        child.kill()
        finish({ state: 'unknown', detail: 'The WhatsApp call timed out. Check the recipient’s phone before retrying.' })
      }, 120_000)
      child.once('message', (result: DispatchResult) => {
        finish(result)
      })
      child.once('exit', () => finish(unavailable))
      child.once('error', () => finish(unavailable))
      child.send(request, (error) => {
        if (error) finish(unavailable)
      })
    })
  } finally {
    active = false
  }
}
