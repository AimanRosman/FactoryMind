import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSimulation, simulationReducer, getTelemetry, isLineRunning, hasFault, advanceSimulationClock } from '../src/useSimulation.ts'

function advance(state, seconds) {
  for (let i = 0; i < seconds * 4; i++) state = simulationReducer(state, { type: 'tick', delta: 0.25 })
  return state
}

test('overload pauses the production line and requires fault clearance plus explicit approval', () => {
  let state = simulationReducer(createSimulation(), { type: 'inject' })
  assert.equal(state.phase, 'investigating')
  assert.equal(hasFault(state.phase), true)
  state = advance(state, 3)
  assert.equal(state.phase, 'pausing')
  assert.ok(getTelemetry(state).current > 7)
  state = advance(state, 2)
  assert.equal(state.phase, 'fault')
  assert.equal(isLineRunning(state.phase), false)
  assert.equal(getTelemetry(state).rpm, 0)
  assert.equal(simulationReducer(state, { type: 'resume' }), state)
  const count = state.produced
  state = advance(state, 10)
  assert.equal(state.produced, count)
  state = simulationReducer(state, { type: 'clear' })
  assert.equal(state.phase, 'ready')
  assert.equal(isLineRunning(state.phase), false)
  state = simulationReducer(state, { type: 'resume' })
  assert.equal(state.phase, 'running')
  assert.equal(hasFault(state.phase), false)
  assert.ok(state.logs.some(log => log.title === 'Capturing post-stop telemetry'))
})

test('manual pause freezes production and resume restores it', () => {
  let state = advance(createSimulation(), 6)
  assert.ok(state.produced > 1248)
  state = simulationReducer(state, { type: 'pause' })
  const count = state.produced
  state = advance(state, 6)
  assert.equal(state.produced, count)
  assert.equal(state.phase, 'paused')
  state = simulationReducer(state, { type: 'resume' })
  assert.ok(advance(state, 6).produced > count)
})

test('pause during investigation preserves the fault and cannot bypass recovery', () => {
  let state = simulationReducer(createSimulation(), { type: 'inject' })
  state = simulationReducer(state, { type: 'pause' })
  assert.equal(state.phase, 'fault')
  assert.equal(simulationReducer(state, { type: 'resume' }), state)
})

test('reset cancels pending fault progression and restores sample shift', () => {
  let state = advance(simulationReducer(createSimulation(), { type: 'inject' }), 3)
  state = simulationReducer(state, { type: 'reset' })
  assert.equal(state.produced, 1248)
  assert.equal(state.rejected, 18)
  state = advance(state, 10)
  assert.equal(state.phase, 'running')
  assert.equal(state.logs.length, 3)
})

test('speed is bounded and deterministically changes throughput', () => {
  const slow = advance(simulationReducer(createSimulation(), { type: 'speed', value: 0.5 }), 12)
  const fast = advance(simulationReducer(createSimulation(), { type: 'speed', value: 2 }), 12)
  assert.ok(fast.produced > slow.produced)
  assert.equal(simulationReducer(createSimulation(), { type: 'speed', value: Infinity }).speed, 1)
  assert.equal(simulationReducer(createSimulation(), { type: 'speed', value: 10 }).speed, 2)
})

test('telemetry history samples actual readings once per second without invented prehistory', () => {
  let state = createSimulation()
  assert.deepEqual(state.history, [{ elapsed: 0, phase: 'running', ...getTelemetry(state) }])
  state = advance(state, 0.75)
  assert.equal(state.history.length, 1)
  state = advance(state, 0.25)
  assert.equal(state.history.length, 2)
  assert.deepEqual(state.history.at(-1), { elapsed: 1, phase: 'running', ...getTelemetry(state) })
  state = simulationReducer(state, { type: 'pause' })
  state = advance(state, 1)
  assert.deepEqual(state.history.at(-1), { elapsed: 2, phase: 'paused', ...getTelemetry(state) })
})

test('telemetry history retains the latest minute and reset discards earlier samples', () => {
  let state = advance(createSimulation(), 75)
  assert.equal(state.history.length, 61)
  assert.equal(state.history[0].elapsed, 15)
  assert.equal(state.history.at(-1).elapsed, 75)
  state = simulationReducer(state, { type: 'reset' })
  assert.equal(state.history.length, 1)
  assert.equal(state.history[0].elapsed, 0)
})

test('a slow visible frame advances the full elapsed time and shared motion', () => {
  const result = advanceSimulationClock(createSimulation(), 6.25)
  assert.equal(result.state.elapsed, 6.25)
  assert.equal(result.motionDelta, 6.25)
  assert.equal(result.state.produced, 1250)
  assert.equal(result.state.history.length, 7)
  assert.equal(result.state.history.at(-1).elapsed, 6)
})

test('a frame spanning overload recovery stops shared motion at the fault', () => {
  const initial = simulationReducer(createSimulation(), { type: 'inject' })
  const result = advanceSimulationClock(initial, 8)
  assert.equal(result.state.elapsed, 8)
  assert.equal(result.state.phase, 'fault')
  assert.equal(result.motionDelta, 5)
  assert.ok(result.state.logs.some(log => log.title === 'Investigating motor telemetry'))
  assert.ok(result.state.logs.some(log => log.title === 'All stations paused'))
  assert.equal(result.state.logs.filter(log => log.title === 'Capturing post-stop telemetry').length, 1)
  const beforeStop = advanceSimulationClock(initial, 4.93)
  const acrossStop = advanceSimulationClock(beforeStop.state, 0.3)
  assert.equal(acrossStop.state.phase, 'fault')
  assert.ok(Math.abs(beforeStop.motionDelta + acrossStop.motionDelta - 5) < 1e-9)
})

test('captures a rolling baseline, trigger, stop, and post-stop readings across a restart', () => {
  const warmed = advanceSimulationClock(createSimulation(), 34.25).state
  const triggered = simulationReducer(warmed, { type: 'inject' })
  const stopped = advanceSimulationClock(triggered, 5).state
  const restarted = simulationReducer(simulationReducer(stopped, { type: 'clear' }), { type: 'resume' })
  const complete = advanceSimulationClock(restarted, 6).state.incidents[0]
  assert.equal(complete.before[0].elapsed, 5)
  assert.equal(complete.during[0].elapsed, 34.25)
  assert.equal(complete.stoppedAt, 39.25)
  assert.equal(complete.after[0].rpm, 0)
  assert.equal(complete.after.at(-1).phase, 'running')
  assert.ok(complete.after.at(-1).elapsed >= 44.25)
  assert.equal(complete.complete, true)
})

test('shared motion obeys speed and remains frozen until an approved restart', () => {
  const fast = simulationReducer(createSimulation(), { type: 'speed', value: 2 })
  const running = advanceSimulationClock(fast, 1.25)
  assert.equal(running.motionDelta, 2.5)
  const stopped = simulationReducer(running.state, { type: 'pause' })
  const paused = advanceSimulationClock(stopped, 3)
  assert.equal(paused.motionDelta, 0)
  assert.equal(paused.state.produced, running.state.produced)
  assert.equal(paused.state.elapsed, 4.25)
  const resumed = simulationReducer(paused.state, { type: 'resume' })
  assert.equal(advanceSimulationClock(resumed, 1).motionDelta, 2)
})
