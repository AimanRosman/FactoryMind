import { useCallback, useEffect, useReducer } from 'react'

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
  current: number
  vibration: number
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
  nextLogId: number
}
export type SimulationAction =
  | { type: 'tick'; delta: number }
  | { type: 'speed'; value: number }
  | { type: 'inject' | 'pause' | 'resume' | 'clear' | 'reset' }

function timestamp(elapsed: number) {
  const seconds = 9 * 3600 + 41 * 60 + Math.floor(elapsed)
  return [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':')
}

export function createSimulation(): SimulationState {
  const state: SimulationState = {
    phase: 'running', speed: 1, produced: 1248, rejected: 18, elapsed: 0,
    phaseElapsed: 0, faultElapsed: 0, productProgress: 0, nextLogId: 4, history: [],
    logs: [
      { id: 1, time: '09:40:56', title: 'Digital twin initialized', detail: 'Three virtual stations loaded. Telemetry and device responses are simulated.', kind: 'info' },
      { id: 2, time: '09:40:58', title: 'All stations ready', detail: 'Motor, inspection, and sorting passed the preview readiness check.', kind: 'success' },
      { id: 3, time: '09:41:00', title: 'Production line running', detail: 'Demo production started. Use Simulate overload to explore the recovery sequence.', kind: 'success' },
    ],
  }
  const { current, vibration } = getTelemetry(state)
  return { ...state, history: [{ elapsed: 0, current, vibration }] }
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
      return addLog(
        { ...state, phase: 'investigating', phaseElapsed: 0, faultElapsed: 0 },
        'Motor overload detected',
        'Simulated motor current and vibration are rising. Starting the demo investigation.',
        'warning',
      )
    }
    case 'pause': {
      if (!isLineRunning(state.phase)) return state
      const fault = hasFault(state.phase)
      return addLog(
        { ...state, phase: fault ? 'fault' : 'paused', phaseElapsed: 0 },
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
        'Operator approved the demo restart. All three virtual stations are running.',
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
        next = addLog(next, 'Investigating motor telemetry', 'Demo tool: get_sensor_history() · rising current and vibration indicate a motor overload.', 'info')
      }
      if (state.phase === 'investigating' && next.faultElapsed >= 3) {
        next = addLog({ ...next, phase: 'pausing', phaseElapsed: 0 }, 'Coordinating production pause', 'Demo tool: request_production_pause() · simulated commands sent to all three stations.', 'action')
      }
      if (state.phase === 'pausing' && next.faultElapsed >= 5) {
        next = addLog({ ...next, phase: 'fault', phaseElapsed: 0 }, 'All stations paused', 'Simulated acknowledgments: motor ✓ inspection ✓ sorting ✓. No physical devices are connected.', 'success')
        next = addLog(next, 'Maintenance report created', 'Demo incident recorded. Clear the overload, then approve restart to recover the line.', 'info')
      }
      if (Math.floor(next.elapsed) > Math.floor(state.elapsed)) {
        const { current, vibration } = getTelemetry(next)
        next.history = [...state.history, { elapsed: next.elapsed, current, vibration }].slice(-61)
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

export function useSimulation() {
  const [state, dispatch] = useReducer(simulationReducer, undefined, createSimulation)
  useEffect(() => {
    const timer = window.setInterval(() => dispatch({ type: 'tick', delta: 0.25 }), 250)
    return () => window.clearInterval(timer)
  }, [])
  const setSpeed = useCallback((value: number) => dispatch({ type: 'speed', value }), [])
  const injectFault = useCallback(() => dispatch({ type: 'inject' }), [])
  const pause = useCallback(() => dispatch({ type: 'pause' }), [])
  const resume = useCallback(() => dispatch({ type: 'resume' }), [])
  const clearFault = useCallback(() => dispatch({ type: 'clear' }), [])
  const reset = useCallback(() => dispatch({ type: 'reset' }), [])
  return {
    ...state,
    ...getTelemetry(state),
    running: isLineRunning(state.phase),
    fault: hasFault(state.phase),
    events: state.logs,
    setSpeed, injectFault, pause, resume, clearFault, reset,
  }
}
