import { useCallback, useEffect, useRef, useState } from 'react'
import { LOOKBACK_SECONDS, POST_STOP_SECONDS } from './incidents.ts'
import type { IncidentCapture } from './incidents.ts'

export type SimulationPhase = 'running' | 'investigating' | 'pausing' | 'paused' | 'fault' | 'ready'
export type SimulationLog = {
  id: number
  time: string
  title: string
  detail: string
  kind: 'info' | 'success' | 'warning' | 'action'
}
export type TelemetrySample = {
  elapsed: number
  phase: SimulationPhase
  current: number
  vibration: number
  temperature: number
  rpm: number
}
export type SimulationState = {
  phase: SimulationPhase
  speed: number
  produced: number
  rejected: number
  elapsed: number
  phaseElapsed: number
  faultElapsed: number
  productProgress: number
  logs: SimulationLog[]
  history: TelemetrySample[]
  incidents: IncidentCapture[]
  nextLogId: number
}
export type SimulationAction =
  | { type: 'tick'; delta: number }
  | { type: 'speed'; value: number }
  | { type: 'inject'; incidentId?: string }
  | { type: 'pause' | 'resume' | 'clear' | 'reset' }

function timestamp(elapsed: number) {
  const seconds = 9 * 3600 + 41 * 60 + Math.floor(elapsed)
  return [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':')
}

export function createSimulation(): SimulationState {
  const state: SimulationState = {
    phase: 'running', speed: 1, produced: 1248, rejected: 18, elapsed: 0,
    phaseElapsed: 0, faultElapsed: 0, productProgress: 0, nextLogId: 4, history: [], incidents: [],
    logs: [
      { id: 1, time: '09:40:56', title: 'Digital twin initialized', detail: 'Three virtual stations loaded. Telemetry and device responses are simulated.', kind: 'info' },
      { id: 2, time: '09:40:58', title: 'All stations ready', detail: 'Motor, inspection, and sorting passed the preview readiness check.', kind: 'success' },
      { id: 3, time: '09:41:00', title: 'Production line running', detail: 'Simulated production started. Use Simulate overload to explore the recovery sequence.', kind: 'success' },
    ],
  }
  return { ...state, history: [sampleTelemetry(state)] }
}

function sampleTelemetry(state: SimulationState): TelemetrySample {
  return { elapsed: state.elapsed, phase: state.phase, ...getTelemetry(state) }
}

function recordIncidentSample(state: SimulationState, sample: TelemetrySample) {
  return state.incidents.map((incident): IncidentCapture => {
    if (incident.complete) return incident
    if (incident.stoppedAt !== null) {
      return {
        ...incident,
        after: [...incident.after, sample],
        complete: sample.elapsed >= incident.stoppedAt + POST_STOP_SECONDS,
      }
    }
    if (sample.phase === 'fault') {
      return { ...incident, stoppedAt: sample.elapsed, after: [sample] }
    }
    return { ...incident, during: [...incident.during, sample] }
  })
}

function addLog(state: SimulationState, title: string, detail: string, kind: SimulationLog['kind']): SimulationState {
  return {
    ...state,
    nextLogId: state.nextLogId + 1,
    logs: [...state.logs, { id: state.nextLogId, time: timestamp(state.elapsed), title, detail, kind }].slice(-80),
  }
}

export function isLineRunning(phase: SimulationPhase) {
  return phase === 'running' || phase === 'investigating' || phase === 'pausing'
}

export function hasFault(phase: SimulationPhase) {
  return phase === 'investigating' || phase === 'pausing' || phase === 'fault'
}

export function simulationReducer(state: SimulationState, action: SimulationAction): SimulationState {
  switch (action.type) {
    case 'reset': return createSimulation()
    case 'speed': return Number.isFinite(action.value)
      ? { ...state, speed: Math.min(2, Math.max(0.5, action.value)) }
      : state
    case 'inject': {
      if (state.phase !== 'running') return state
      const next: SimulationState = { ...state, phase: 'investigating', phaseElapsed: 0, faultElapsed: 0 }
      const trigger = sampleTelemetry(next)
      const incident: IncidentCapture = {
        id: action.incidentId ?? `overload-${state.nextLogId}`,
        triggeredAt: state.elapsed,
        stoppedAt: null,
        complete: false,
        before: state.history.filter((sample) => sample.elapsed >= state.elapsed - LOOKBACK_SECONDS),
        during: [trigger],
        after: [],
      }
      return addLog(
        { ...next, incidents: [...state.incidents, incident] },
        'Motor overload detected',
        'Simulated motor current and vibration are rising. Starting the simulated investigation.',
        'warning',
      )
    }
    case 'pause': {
      if (!isLineRunning(state.phase)) return state
      const fault = hasFault(state.phase)
      const next: SimulationState = { ...state, phase: fault ? 'fault' : 'paused', phaseElapsed: 0 }
      if (fault) next.incidents = recordIncidentSample(next, sampleTelemetry(next))
      return addLog(
        next,
        'Production paused by operator',
        fault ? 'The preview line is stopped. Clear the motor fault before approving a restart.' : 'All three virtual stations are paused. Production counters and conveyor motion are stopped.',
        'action',
      )
    }
    case 'resume': {
      if (state.phase !== 'paused' && state.phase !== 'ready') return state
      return addLog(
        { ...state, phase: 'running', phaseElapsed: 0, faultElapsed: 0 },
        state.phase === 'ready' ? 'Recovery approved · production resumed' : 'Production resumed',
        'Operator approved the simulated restart. All three virtual stations are running.',
        'success',
      )
    }
    case 'clear': {
      if (state.phase !== 'fault') return state
      return addLog(
        { ...state, phase: 'ready', phaseElapsed: 0, faultElapsed: 0 },
        'Motor fault cleared',
        'Preview conditions are safe. Production stays paused until the operator approves restart.',
        'success',
      )
    }
    case 'tick': {
      if (!Number.isFinite(action.delta) || action.delta <= 0) return state
      const delta = Math.min(action.delta, 1)
      let next: SimulationState = {
        ...state,
        elapsed: state.elapsed + delta,
        phaseElapsed: state.phaseElapsed + delta,
        faultElapsed: hasFault(state.phase) ? state.faultElapsed + delta : 0,
      }
      if (isLineRunning(state.phase)) {
        next.productProgress += delta * state.speed
        while (next.productProgress >= 2.4) {
          next.productProgress -= 2.4
          next.produced += 1
          if (next.produced % 47 === 0) next.rejected += 1
        }
      }
      if (state.phase === 'investigating' && state.faultElapsed < 1.8 && next.faultElapsed >= 1.8) {
        next = addLog(next, 'Investigating motor telemetry', 'Simulated tool: get_sensor_history() · rising current and vibration indicate a motor overload.', 'info')
      }
      if (state.phase === 'investigating' && next.faultElapsed >= 3) {
        next = addLog({ ...next, phase: 'pausing', phaseElapsed: 0 }, 'Coordinating production pause', 'Simulated tool: request_production_pause() · simulated commands sent to all three stations.', 'action')
      }
      if (state.phase === 'pausing' && next.faultElapsed >= 5) {
        next = addLog({ ...next, phase: 'fault', phaseElapsed: 0 }, 'All stations paused', 'Simulated acknowledgments: motor ✓ inspection ✓ sorting ✓. No physical devices are connected.', 'success')
        next = addLog(next, 'Capturing post-stop telemetry', 'Recording the readings after the simulated stop for the incident report.', 'info')
      }
      const sampled = Math.floor(next.elapsed) > Math.floor(state.elapsed)
      const stopped = next.phase === 'fault' && state.phase !== 'fault'
      if (sampled || stopped) {
        const sample = sampleTelemetry(next)
        if (sampled) next.history = [...state.history, sample].slice(-61)
        if (state.incidents.some((incident) => !incident.complete)) {
          next.incidents = recordIncidentSample(next, sample)
        }
      }
      return next
    }
  }
}

export function getTelemetry(state: SimulationState) {
  const running = isLineRunning(state.phase)
  const fault = hasFault(state.phase)
  const wave = Math.sin(state.elapsed * 1.23)
  const ramp = Math.min(state.faultElapsed / 4, 1)
  return {
    current: running ? (fault ? 4.25 + ramp * 5.1 : 4.21 + wave * 0.16) : 0.08,
    temperature: fault ? 42.4 + ramp * 25 : running ? 42.4 + Math.sin(state.elapsed * 0.17) * 0.8 : 37.5 + Math.max(0, 4.9 - state.phaseElapsed * 0.12),
    vibration: running ? (fault ? 0.32 + ramp * 3.48 : 0.32 + Math.sin(state.elapsed * 1.7) * 0.045) : 0.02,
    rpm: running ? Math.round((fault ? 1460 - ramp * 500 : 1460 + Math.sin(state.elapsed * 0.83) * 7) * state.speed) : 0,
  }
}

/** Consume a whole visible frame, including slow frames, without bypassing timed transitions. */
export function advanceSimulationClock(state: SimulationState, delta: number) {
  let next = state
  let motionDelta = 0
  if (!Number.isFinite(delta) || delta <= 0) return { state: next, motionDelta }
  let remaining = delta
  while (remaining > 0) {
    // The reducer caps a tick at one second. Smaller steps also preserve the
    // investigation events and the history samples during a long frame.
    const phaseBoundary = next.phase === 'investigating'
      ? (next.faultElapsed < 1.8 ? 1.8 : 3)
      : next.phase === 'pausing' ? 5 : Infinity
    const untilTransition = phaseBoundary - next.faultElapsed
    const untilSample = Math.floor(next.elapsed) + 1 - next.elapsed
    const step = Math.min(remaining, 0.25, untilSample, untilTransition > 0 ? untilTransition : Infinity)
    if (isLineRunning(next.phase)) motionDelta += step * next.speed
    next = simulationReducer(next, { type: 'tick', delta: step })
    remaining -= step
  }
  return { state: next, motionDelta }
}

export function useSimulation() {
  const [state, setState] = useState(createSimulation)
  const current = useRef(state)
  const motionRef = useRef(0)
  const previousTime = useRef<number | null>(null)
  const visible = useRef(true)
  const publishedPhase = useRef(state.phase)

  const advanceTo = useCallback((now: number) => {
    const previous = previousTime.current
    // An input handler may run after this frame's RAF timestamp was sampled.
    if (previous !== null && now < previous) return
    previousTime.current = now
    if (!visible.current || previous === null) return
    const next = advanceSimulationClock(current.current, (now - previous) / 1000)
    current.current = next.state
    motionRef.current += next.motionDelta
  }, [])

  const publish = useCallback(() => {
    publishedPhase.current = current.current.phase
    setState(current.current)
  }, [])

  useEffect(() => {
    let frame = 0
    let lastPublished = performance.now()
    previousTime.current = lastPublished
    visible.current = !document.hidden
    const tick = (now: number) => {
      advanceTo(now)
      // Scene transforms read motionRef every frame; the dashboard only needs
      // periodic snapshots. State transitions are published immediately.
      if (now - lastPublished >= 250 || publishedPhase.current !== current.current.phase) {
        lastPublished = now
        publish()
      }
      frame = requestAnimationFrame(tick)
    }
    const onVisibilityChange = () => {
      // Account for the final visible interval, then reset the time baseline.
      // Returning to the tab never catches up motion or counters from hidden time.
      advanceTo(performance.now())
      visible.current = !document.hidden
      publish()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      previousTime.current = null
    }
  }, [advanceTo, publish])

  const dispatch = useCallback((action: SimulationAction) => {
    // Apply operator input to the latest frame, not the last dashboard snapshot.
    advanceTo(performance.now())
    current.current = simulationReducer(current.current, action)
    if (action.type === 'reset') motionRef.current = 0
    publish()
  }, [advanceTo, publish])
  const setSpeed = useCallback((value: number) => dispatch({ type: 'speed', value }), [dispatch])
  const injectFault = useCallback(() => dispatch({ type: 'inject', incidentId: crypto.randomUUID() }), [dispatch])
  const pause = useCallback(() => dispatch({ type: 'pause' }), [dispatch])
  const resume = useCallback(() => dispatch({ type: 'resume' }), [dispatch])
  const clearFault = useCallback(() => dispatch({ type: 'clear' }), [dispatch])
  const reset = useCallback(() => dispatch({ type: 'reset' }), [dispatch])
  return {
    ...state,
    ...getTelemetry(state),
    running: isLineRunning(state.phase),
    fault: hasFault(state.phase),
    events: state.logs,
    motionRef,
    setSpeed, injectFault, pause, resume, clearFault, reset,
  }
}
