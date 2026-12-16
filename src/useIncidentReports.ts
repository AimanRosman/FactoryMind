import { useCallback, useEffect, useRef, useState } from 'react'
import type { IncidentCapture, IncidentReport } from './incidents'
import { hostedIncidentRequest, isHostedDemo } from './hostedIncidents'

export async function incidentRequest<T>(path = '', method = 'GET', body?: unknown): Promise<T> {
  if (isHostedDemo) return hostedIncidentRequest<T>(path, method, body)
  const response = await fetch(`/api/incidents${path}`, {
    method,
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Open FactoryMind through its local server to use incident reporting.')
  }
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'The incident request failed. Please retry.')
  return result
}

export function useIncidentReports(captures: IncidentCapture[]) {
  const [reports, setReports] = useState<IncidentReport[]>([])
  const [requests, setRequests] = useState<Record<string, { error?: string }>>({})
  const [loadError, setLoadError] = useState('')
  const attempted = useRef(new Set<string>())
  const inFlight = useRef(new Set<string>())

  const load = useCallback(async () => {
    setLoadError('')
    try {
      const stored = await incidentRequest<IncidentReport[]>()
      setReports((current) => {
        const known = new Set(current.map(({ capture }) => capture.id))
        return [...current, ...stored.filter(({ capture }) => !known.has(capture.id))]
          .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))
      })
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load incident reports.')
    }
  }, [])

  const generate = useCallback(async (capture: IncidentCapture) => {
    if (inFlight.current.has(capture.id)) return
    attempted.current.add(capture.id)
    inFlight.current.add(capture.id)
    setRequests((current) => ({ ...current, [capture.id]: {} }))
    try {
      const report = await incidentRequest<IncidentReport>('', 'POST', capture)
      setReports((current) => [report, ...current.filter((item) => item.capture.id !== capture.id)])
      setRequests((current) => {
        const next = { ...current }
        delete next[capture.id]
        return next
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not generate the report.'
      setRequests((current) => ({ ...current, [capture.id]: { error: message } }))
    } finally {
      inFlight.current.delete(capture.id)
    }
  }, [])

  const confirmCause = useCallback(async (id: string, cause: string) => {
    const report = await incidentRequest<IncidentReport>(`/${id}`, 'PUT', { cause })
    setReports((current) => current.map((item) => item.capture.id === id ? report : item))
    return report.confirmedCause
  }, [])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    for (const capture of captures) {
      if (capture.complete && !attempted.current.has(capture.id)) void generate(capture)
    }
  }, [captures, generate])

  return { reports, requests, loadError, load, generate, confirmCause }
}
