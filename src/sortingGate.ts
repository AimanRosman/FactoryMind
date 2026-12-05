/** Layout and motion shared by the diverter and the carton it guides. */
export const sortingGate = {
  mount: [3.40, 0.69, -0.92] as [number, number, number],
  hinge: [-0.17, 0.60, 0.44] as [number, number, number],
  armLength: 1.0,
  armThickness: 0.11,
  turnStart: 3.15,
  turnLength: 0.65,
  turnOffset: 0.42,
}

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

/** Park along +X; sweep toward the +Z reject lane about a fixed vertical shaft. */
export function sortingGateAngle(deployment: number) {
  return -Math.atan2(sortingGate.turnOffset, sortingGate.turnLength) * Math.max(0, Math.min(1, deployment))
}

export function sortingGateDeployment(rejectTravel: number) {
  // Let the leading carton pass, finish deploying before the rejected carton
  // turns, and return before the following accepted carton reaches the blade.
  const opening = smooth((rejectTravel - 3.02) / (sortingGate.turnStart - 3.02))
  const closing = 1 - smooth((rejectTravel - 4.1) / 0.45)
  return opening * closing
}
