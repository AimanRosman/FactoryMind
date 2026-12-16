import type { IncidentCapture, ReportText } from './incidents.ts'

export function demoReport(capture: IncidentCapture): ReportText {
  const peak = capture.during.reduce((highest, sample) => sample.current > highest.current ? sample : highest)
  const last = capture.after[capture.after.length - 1]
  return {
    summary: 'The simulated motor overload triggered a coordinated production stop. The report includes the readings leading up to the alarm, during the overload, and after the stop.',
    observations: [
      `Before the alarm, the last recorded current was ${capture.before[capture.before.length - 1].current.toFixed(2)} A.`,
      `During the event, sampled current peaked at ${peak.current.toFixed(2)} A with vibration at ${peak.vibration.toFixed(2)} mm/s at the same instant.`,
      `The motor was at ${capture.after[0].rpm} RPM at the stop and ${last.rpm} RPM at the end of the capture.`,
    ],
    possibleCauses: ['A conveyor obstruction or increased mechanical load could explain an overload. The engineer can confirm the cause after reviewing the scenario.'],
  }
}

