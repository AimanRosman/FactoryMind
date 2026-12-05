import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { sortingGate, sortingGateAngle, sortingGateDeployment } from '../src/sortingGate.ts'

const epsilon = 1e-8
const cartonBase = 1.075
const smooth = value => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t) }
// Actual authored parts at the blade's height, including protruding labels.
const cartonParts = [
  ['body', [0, 0.225, 0], [0.56, 0.45, 0.48]],
  ['front tape', [0, 0.225, 0.245], [0.075, 0.44, 0.009]],
  ['shipping label', [0.15, 0.28, 0.251], [0.17, 0.135, 0.002]],
  ['inspection mark', [-0.16, 0.31, 0.246], [0.045, 0.08, 0.005]],
  ['side tag', [0.284, 0.32, 0], [0.008, 0.09, 0.20]],
]
const armParts = [
  ['blade', [sortingGate.armLength / 2, 0, 0], [sortingGate.armLength, 0.22, sortingGate.armThickness]],
  ['highlight', [0.57, 0.025, 0.06], [0.83, 0.07, 0.018]],
  ['connector', [0.10, 0, 0], [0.30, 0.08, 0.09]],
]

function gatePose(deployment) {
  const mount = new THREE.Group()
  mount.position.fromArray(sortingGate.mount)
  const hinge = new THREE.Group()
  hinge.position.fromArray(sortingGate.hinge)
  hinge.rotation.y = sortingGateAngle(deployment)
  mount.add(hinge)
  mount.updateMatrixWorld(true)
  return hinge
}

function cartonPose(x, z = 0, yaw = 0, y = cartonBase) {
  const carton = new THREE.Object3D()
  carton.position.set(x, y, z)
  carton.rotation.y = yaw
  carton.updateMatrixWorld(true)
  return carton
}

function box([name, center, size], parent) {
  const points = []
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    points.push(new THREE.Vector3(center[0] + x * size[0] / 2, center[1] + y * size[1] / 2, center[2] + z * size[2] / 2).applyMatrix4(parent.matrixWorld))
  }
  return {
    name, points,
    axes: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)].map(axis => axis.transformDirection(parent.matrixWorld)),
  }
}

// Separating-axis test for these horizontal boxes; positive means disjoint.
function separation(a, b) {
  const axes = [...a.axes, ...b.axes, new THREE.Vector3(0, 1, 0)]
  return Math.max(...axes.map(axis => {
    const pa = a.points.map(point => point.dot(axis))
    const pb = b.points.map(point => point.dot(axis))
    return Math.max(Math.min(...pb) - Math.max(...pa), Math.min(...pa) - Math.max(...pb))
  }))
}

function recordClearance(worst, gate, carton, context) {
  for (const arm of armParts.map(part => box(part, gate))) {
    for (const product of cartonParts.map(part => box(part, carton))) {
      const gap = separation(arm, product)
      if (gap < worst.gap) Object.assign(worst, { gap, context: `${context}: ${arm.name} / ${product.name}` })
    }
  }
}

function assertClear(worst) {
  assert.ok(worst.gap >= -epsilon, `${worst.context} overlap ${(-worst.gap).toFixed(6)}`)
}

test('parked arm leaves the accepted-carton corridor clear', () => {
  const gate = gatePose(0)
  const worst = { gap: Infinity }
  for (let step = 0; step <= 160; step++) {
    for (const yaw of [-0.025, 0, 0.025]) {
      const x = 2 + step / 40
      recordClearance(worst, gate, cartonPose(x, 0, yaw), `accepted x=${x}`)
    }
  }
  assertClear(worst)
  const blade = box(armParts[0], gate)
  assert.ok(Math.max(...blade.points.map(point => point.z)) < -0.25)
})

test('arm sweeps toward the reject lane about a fixed vertical hinge', () => {
  const expectedHinge = new THREE.Vector3(3.23, 1.29, -0.48)
  let previousZ = -Infinity
  for (let step = 0; step <= 100; step++) {
    const gate = gatePose(step / 100)
    const hinge = gate.getWorldPosition(new THREE.Vector3())
    const tip = gate.localToWorld(new THREE.Vector3(sortingGate.armLength, 0, 0))
    assert.ok(hinge.distanceTo(expectedHinge) < epsilon)
    assert.ok(Math.abs(tip.y - expectedHinge.y) < epsilon)
    assert.ok(Math.abs(tip.distanceTo(hinge) - sortingGate.armLength) < epsilon)
    assert.ok(tip.z >= previousZ - epsilon)
    previousZ = tip.z
    const blade = box(armParts[0], gate)
    assert.ok(Math.min(...blade.points.map(point => point.y)) > cartonBase)
    assert.ok(Math.max(...blade.points.map(point => point.y)) < cartonBase + 0.45)
  }
  assert.ok(previousZ > 0)
})

test('gate is fully deployed throughout the rejected-carton turn', () => {
  assert.equal(sortingGateDeployment(3.02), 0)
  for (let step = 0; step <= 100; step++) {
    assert.equal(sortingGateDeployment(sortingGate.turnStart + sortingGate.turnLength * step / 100), 1)
  }
  assert.equal(sortingGateDeployment(4.55), 0)
})

test('gate clears the rejected carton throughout approach, turn and side exit', () => {
  const worst = { gap: Infinity }
  for (let step = 0; step <= 3500; step++) {
    const travel = 2.2 + step / 1000
    const turn = smooth((travel - sortingGate.turnStart) / sortingGate.turnLength)
    const turning = travel > sortingGate.turnStart
    const lane = Math.max(0, Math.min(1, (travel - 3.8) / 1.85))
    const carton = cartonPose(
      turning ? sortingGate.turnStart + sortingGate.turnLength * turn : travel,
      turning ? sortingGate.turnOffset * turn + 2.15 * lane : 0,
      turning ? turn * Math.PI / 2 : -0.025,
      cartonBase - 0.78 * smooth((travel - 4.95) / 0.7),
    )
    recordClearance(worst, gatePose(sortingGateDeployment(travel)), carton, `reject travel=${travel.toFixed(3)}`)
  }
  assertClear(worst)
})

test('adjacent accepted cartons clear the complete deployment and return', () => {
  const worst = { gap: Infinity }
  for (let step = 0; step <= 2400; step++) {
    const rejectTravel = 2.4 + step / 1000
    const gate = gatePose(sortingGateDeployment(rejectTravel))
    for (const [offset, yaw] of [[-1.5, 0.025], [1.5, 0]]) {
      recordClearance(worst, gate, cartonPose(rejectTravel + offset, 0, yaw), `reject travel=${rejectTravel.toFixed(3)}, adjacent=${offset}`)
    }
  }
  assertClear(worst)
})
