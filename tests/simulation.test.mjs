import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSimulation, simulationReducer, getTelemetry, isLineRunning, hasFault } from '../src/useSimulation.ts'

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
  assert.ok(state.logs.some(log => log.title === 'Maintenance report created'))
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
  assert.deepEqual(state.history, [{ elapsed: 0, current: getTelemetry(state).current, vibration: getTelemetry(state).vibration }])
  state = advance(state, 0.75)
  assert.equal(state.history.length, 1)
  state = advance(state, 0.25)
  assert.equal(state.history.length, 2)
  assert.deepEqual(state.history.at(-1), { elapsed: 1, current: getTelemetry(state).current, vibration: getTelemetry(state).vibration })
  state = simulationReducer(state, { type: 'pause' })
  state = advance(state, 1)
  assert.deepEqual(state.history.at(-1), { elapsed: 2, current: 0.08, vibration: 0.02 })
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
