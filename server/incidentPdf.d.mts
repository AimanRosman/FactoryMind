import type { IncidentReport } from '../src/incidents.ts'

export function createIncidentPdf(report: IncidentReport): Promise<Buffer>
