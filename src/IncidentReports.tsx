import { useState } from 'react'
import type { FormEvent } from 'react'
import { ShieldCheck, Sparkles } from 'lucide-react'
import { CAUSE_MAX_LENGTH, LOOKBACK_SECONDS, POST_STOP_SECONDS } from './incidents'
import type { IncidentCapture, IncidentReport } from './incidents'
import type { useIncidentReports } from './useIncidentReports'

const windows = ['before', 'during', 'after'] as const

function dispatchDetail(detail: string) {
  return detail.replace(/\btest (group|phone|number|recipient|sender|channel|call)\b/gi, '$1')
}

function ReportDetails({ report, confirmCause }: {
  report: IncidentReport
  confirmCause: ReturnType<typeof useIncidentReports>['confirmCause']
}) {
  const [cause, setCause] = useState(report.confirmedCause ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { capture, dispatch, text } = report

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      setCause(await confirmCause(capture.id, cause) ?? '')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the confirmed cause.')
    } finally {
      setSaving(false)
    }
  }

  return <article className="incident-detail">
    <header className="incident-report-heading">
      <h3>M–01 motor overload</h3>
      <span className="status-pill"><Sparkles size={12}/>{report.source === 'openai' ? 'OpenAI report' : 'Local simulation report'}</span>
    </header>
    <p>{text.summary}</p>
    {dispatch && <>
      <h4>On-call dispatch</h4>
      <p>{dispatch.onCall === 'Demo engineer' ? 'On-call engineer' : dispatch.onCall} · {
        dispatch.shift === 'All-day mock on-call shift' ? 'All-day on-call shift' : dispatch.shift
      }</p>
      <ul>
        {dispatch.whatsappGroup && <li><strong>WhatsApp group alert</strong> · {dispatchDetail(dispatch.whatsappGroup.detail)}</li>}
        {!dispatch.whatsappGroup && dispatch.teams && <li><strong>Teams alert (historical)</strong> · {dispatchDetail(dispatch.teams.detail)}</li>}
        <li><strong>GPT-Live call</strong> · {dispatchDetail(dispatch.voice.detail)}</li>
      </ul>
    </>}
    <h4>Observed evidence</h4>
    <ul>{text.observations.map((observation, index) => <li key={index}>{observation}</li>)}</ul>
    <h4>Possible causes</h4>
    {text.possibleCauses.length
      ? <ul>{text.possibleCauses.map((hypothesis, index) => <li key={index}>{hypothesis}</li>)}</ul>
      : <p>The captured readings leave the cause undetermined.</p>}
    <h4>Engineer-confirmed history</h4>
    {Boolean(report.mockHistoryCount) && <p>Includes {report.mockHistoryCount} simulated engineer confirmations.</p>}
    {report.suggestions.length
      ? <ul className="incident-suggestions">{report.suggestions.map(({ cause, count, total }) =>
          <li key={cause}><strong>{cause}</strong><span>{Math.round(100 * count / total)}% of matching cases ({count}/{total})</span></li>
        )}</ul>
      : <p>No earlier confirmed cases for M–01 motor overload.</p>}
    <details className="incident-telemetry">
      <summary>Captured telemetry · {windows.map((window) => `${capture[window].length} ${window}`).join(' · ')}</summary>
      <div className="incident-table-scroll">
        <table>
          <caption>Time relative to the simulated overload trigger</caption>
          <thead><tr><th>Window</th><th>Time (s)</th><th>Phase</th><th>Current (A)</th><th>Vibration (mm/s)</th><th>Temp (°C)</th><th>RPM</th></tr></thead>
          <tbody>{windows.flatMap((window) => capture[window].map((sample, index) =>
            <tr key={`${window}-${index}`}>
              <td>{window}</td><td>{(sample.elapsed - capture.triggeredAt).toFixed(2)}</td><td>{sample.phase}</td>
              <td>{sample.current.toFixed(2)}</td><td>{sample.vibration.toFixed(2)}</td>
              <td>{sample.temperature.toFixed(1)}</td><td>{sample.rpm}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </details>
    <form className="incident-cause-form" onSubmit={submit}>
      <label htmlFor={`cause-${capture.id}`}>Engineer-confirmed cause</label>
      <div>
        <input id={`cause-${capture.id}`} value={cause} onChange={(event) => setCause(event.target.value)}
          placeholder="e.g. Carton jam at conveyor roller" maxLength={CAUSE_MAX_LENGTH} required disabled={saving}/>
        <button className="button primary" disabled={saving || !cause.trim() || report.confirmedCause === cause.trim()}>
          {saving ? 'Saving…' : 'Save confirmed cause'}
        </button>
      </div>
      {error && <p role="alert" className="text-warning">{error}</p>}
      {report.confirmedCause && <p role="status">Saved cause: {report.confirmedCause}</p>}
    </form>
  </article>
}

export function IncidentReports({ captures, service }: {
  captures: IncidentCapture[]
  service: ReturnType<typeof useIncidentReports>
}) {
  const [selected, setSelected] = useState('')
  const report = service.reports.find((item) => item.capture.id === selected) ?? service.reports[0]
  const reported = new Set(service.reports.map(({ capture }) => capture.id))
  const pending = captures.filter((capture) => !reported.has(capture.id))

  return <section className="panel incident-panel" aria-labelledby="overload-reports">
    <div className="panel-heading">
      <div className="panel-title"><ShieldCheck size={17}/><h2 id="overload-reports">Motor overload reports</h2></div>
      {service.reports.length > 1 && <label className="incident-select">
        Incident <select value={selected || report?.capture.id} onChange={(event) => setSelected(event.target.value)}>
          {service.reports.map(({ capture, generatedAt }) => <option key={capture.id} value={capture.id}>
            {new Date(generatedAt).toLocaleString()} · {capture.id.slice(0, 8)}
          </option>)}
        </select>
      </label>}
    </div>
    {service.loadError && <div className="incident-status">
      <p role="alert">{service.loadError}</p><button className="button" onClick={service.load}>Reload reports</button>
    </div>}
    {!report && !pending.length && <div className="incident-status">
      <p>Choose <strong>Simulate overload</strong> in Overview. FactoryMind saves up to {LOOKBACK_SECONDS} seconds of prior readings, the overload, and {POST_STOP_SECONDS} seconds of readings after the stop.</p>
    </div>}
    {pending.map((capture) => {
      const error = service.requests[capture.id]?.error
      return <div className="incident-status" key={capture.id}>
        {error ? <><p role="alert">{error}</p><button className="button" onClick={() => service.generate(capture)}>Retry report</button></> :
          <p role="status">{capture.complete ? 'Generating incident report…' : 'Capturing the simulated overload and post-stop readings…'}</p>}
      </div>
    })}
    {report && <ReportDetails key={report.capture.id} report={report} confirmCause={service.confirmCause}/>}
  </section>
}
