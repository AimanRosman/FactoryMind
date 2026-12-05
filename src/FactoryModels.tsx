import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { sortingGate, sortingGateAngle } from './sortingGate'

type Vec3 = [number, number, number]
export type ModelProps = {
  running?: boolean
  fault?: boolean
  speed?: number
  time?: number
  /** Shared transport time supplied by the assembled line. */
  motion?: { current: number }
  /** Shared reject-gate position, from closed (0) to diverted (1). */
  gateOpen?: { current: number }
}
export const modelPalette = {
  frame: '#a7b1b4', shell: '#e0e2d9', edge: '#77898f', dark: '#292e32',
  belt: '#353a3d', blue: '#668d9a', orange: '#d99062', green: '#86b49a',
  red: '#bd6b57', yellow: '#c7b16d', paper: '#e6dfcc',
}
const c = modelPalette
export type ModelDefinition = {
  index: number; id: string; name: string; category: string; description: string; size: Vec3
}
/** Dimensions describe this authored illustration, not measured equipment. */
export const modelCatalog: ModelDefinition[] = [
  { index: 0, id: 'object_0', name: 'Conveyor belt', category: 'Transport', description: 'Charcoal belt, machined end rollers and a braced steel frame. Moving belt seams show the direction of travel.', size: [3.6, 1.19, 1.44] },
  { index: 1, id: 'object_1', name: 'Guided conveyor', category: 'Transport', description: 'An inspection conveyor with elevated guide rails, adjustable supports and a compact photoelectric sensor.', size: [3.6, 1.36, 1.47] },
  { index: 2, id: 'object_2', name: 'Motor & gearbox', category: 'Drive', description: 'A finned blue motor, rotating cooling fan and ivory gearbox, mounted on a steel base with a guarded output shaft.', size: [1.62, 0.91, 0.85] },
  { index: 3, id: 'object_3', name: 'Status tower light', category: 'Control', description: 'A three-segment signal tower. Green indicates running, amber indicates paused, and red indicates a fault.', size: [0.23, 0.94, 0.23] },
  { index: 4, id: 'object_4', name: 'Sorting gate', category: 'Sorting', description: 'An ivory actuator enclosure and a copper diverter arm. The arm pivots to direct rejected cartons into the side lane.', size: [1.42, 0.88, 1.34] },
  { index: 5, id: 'object_5', name: 'Inspection camera', category: 'Inspection', description: 'A downward-facing vision camera with a recessed lens, cooling fins, mounting bracket and a status indicator.', size: [0.48, 0.50, 0.49] },
  { index: 6, id: 'object_6', name: 'Controller enclosure', category: 'Control', description: 'An ivory control cabinet with a recessed display, start and stop controls, service handle and ventilation slots.', size: [0.69, 1.10, 0.53] },
  { index: 7, id: 'object_7', name: 'Emergency stop', category: 'Control', description: 'A red mushroom button on a yellow safety collar and a bolted metal enclosure. A visual component in this simulated line.', size: [0.32, 0.25, 0.29] },
  { index: 8, id: 'object_8', name: 'Conveyor roller', category: 'Transport', description: 'A brushed steel roller with dark end caps, bearing collars and an exposed axle. Its subtle seam shows rotation.', size: [1.12, 0.15, 0.15] },
  { index: 9, id: 'object_9', name: 'Support frame', category: 'Structure', description: 'A four-leg steel frame with cross braces, adjustable foot pads and an open center for the rejection rollers.', size: [1.14, 0.91, 1.58] },
  { index: 10, id: 'object_10', name: 'Safety barrier', category: 'Structure', description: 'A steel safety screen with a fine welded mesh, bolted floor plates and a muted yellow top rail.', size: [2.80, 1.25, 0.30] },
  { index: 11, id: 'object_11', name: 'Good product box', category: 'Product', description: 'A sealed kraft carton with packing tape, a printed shipping label and a small accepted-inspection mark.', size: [0.58, 0.48, 0.52] },
  { index: 12, id: 'object_12', name: 'Defective product box', category: 'Product', description: 'A matching carton with a lifted corner and a coral rejection tag, so defects remain recognizable along the line.', size: [0.58, 0.50, 0.52] },
  { index: 13, id: 'object_13', name: 'Accepted bin', category: 'Collection', description: 'An open steel collection bin with a sage identification band, reinforced rim, fork pockets and settled cartons.', size: [1.35, 0.75, 1.30] },
  { index: 14, id: 'object_14', name: 'Rejected bin', category: 'Collection', description: 'A matching collection bin with a coral identification band and visibly marked rejected cartons.', size: [1.35, 0.75, 1.30] },
]

export function ModelBlock({ position = [0, 0, 0], size, color = c.frame, rotation, metalness = 0.25, roughness = 0.65, emissive, shadow = true }: {
  position?: Vec3; size: Vec3; color?: string; rotation?: Vec3; metalness?: number; roughness?: number; emissive?: string; shadow?: boolean
}) {
  return <mesh position={position} rotation={rotation} castShadow={shadow} receiveShadow>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} emissive={emissive ?? '#000000'} emissiveIntensity={emissive ? 0.65 : 0} />
  </mesh>
}
export function ModelHousing({ position = [0, 0, 0], size, color = c.shell, radius = 0.035 }: { position?: Vec3; size: Vec3; color?: string; radius?: number }) {
  return <RoundedBox position={position} args={size} radius={radius} smoothness={2} castShadow receiveShadow>
    <meshStandardMaterial color={color} metalness={0.25} roughness={0.52} />
  </RoundedBox>
}
export function ModelCylinder({ position = [0, 0, 0], radius, length, color = c.frame, rotation = [0, 0, Math.PI / 2], metalness = 0.6, shadow = true }: {
  position?: Vec3; radius: number; length: number; color?: string; rotation?: Vec3; metalness?: number; shadow?: boolean
}) {
  return <mesh position={position} rotation={rotation} castShadow={shadow} receiveShadow>
    <cylinderGeometry args={[radius, radius, length, 24]} />
    <meshStandardMaterial color={color} metalness={metalness} roughness={0.43} />
  </mesh>
}
function Bolt({ position, rotation = [Math.PI / 2, 0, 0] }: { position: Vec3; rotation?: Vec3 }) {
  return <mesh position={position} rotation={rotation}>
    <cylinderGeometry args={[0.022, 0.022, 0.016, 6]} />
    <meshStandardMaterial color="#bbc3c0" metalness={0.8} roughness={0.36} />
  </mesh>
}
function useMotion(props: ModelProps, update: (time: number) => void) {
  const local = useRef(0)
  useFrame((_, delta) => {
    if (props.motion) local.current = props.motion.current
    else if (props.time !== undefined) local.current = props.time
    else if (props.running) local.current += Math.min(delta, 0.1) * (props.speed ?? 1)
    update(local.current)
  })
}
function BeltSeams(props: ModelProps) {
  const strips = useRef<THREE.InstancedMesh>(null)
  const transform = useMemo(() => new THREE.Object3D(), [])
  useMotion(props, time => {
    if (!strips.current) return
    for (let i = 0; i < 18; i++) {
      transform.position.set(((i * 0.195 + time * 0.625) % 3.51) - 1.755, 1.076, 0)
      transform.updateMatrix()
      strips.current.setMatrixAt(i, transform.matrix)
    }
    strips.current.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={strips} args={[undefined, undefined, 18]} frustumCulled={false}>
    <boxGeometry args={[0.014, 0.006, 1.09]} /><meshStandardMaterial color="#596064" roughness={1} />
  </instancedMesh>
}
function Conveyor({ guided = false, ...props }: ModelProps & { guided?: boolean }) {
  return <group>
    <ModelBlock position={[0, 0.88, 0]} size={[3.6, 0.21, 1.38]} metalness={0.65} />
    <ModelBlock position={[0, 1.025, 0]} size={[3.52, 0.1, 1.13]} color={c.belt} roughness={0.96} />
    <BeltSeams {...props} />
    {[-1, 1].map(side => <group key={side}>
      <ModelBlock position={[0, 0.91, side * 0.698]} size={[3.52, 0.055, 0.025]} color={c.edge} metalness={0.7} />
      <ModelBlock position={[0, 0.76, side * 0.58]} size={[3.5, 0.055, 0.055]} color={c.edge} metalness={0.7} />
      <ModelBlock position={[0, guided ? 1.29 : 1.17, side * 0.65]} size={[3.52, guided ? 0.08 : 0.045, guided ? 0.055 : 0.035]} color={guided ? c.shell : '#ccd4d1'} metalness={0.6} />
      {[-1, 1].map(end => <group key={end}>
        <ModelBlock position={[end * 1.5, 0.44, side * 0.55]} size={[0.1, 0.8, 0.1]} color="#9da8ab" metalness={0.6} />
        <ModelBlock position={[end * 1.5, 0.05, side * 0.55]} size={[0.24, 0.1, 0.22]} color={c.dark} />
        <ModelBlock position={[end * 1.5, guided ? 1.16 : 1.075, side * 0.65]} size={[0.035, guided ? 0.28 : 0.19, 0.035]} color="#b8c5c7" metalness={0.8} />
        <Bolt position={[end * 1.66, 0.89, side * 0.72]} />
      </group>)}
    </group>)}
    {[-1, 1].map(end => <group key={end}>
      <ModelCylinder position={[end * 1.68, 0.955, 0]} radius={0.12} length={1.2} color="#778386" rotation={[Math.PI / 2, 0, 0]} />
      <ModelBlock position={[end * 1.5, 0.38, 0]} size={[0.06, 0.07, 1.1]} color="#8f9da2" metalness={0.7} />
    </group>)}
    {guided && <group position={[-0.85, 1.30, -0.69]}>
      <ModelHousing size={[0.15, 0.12, 0.09]} color={c.blue} radius={0.012} />
      <ModelCylinder position={[0, 0, 0.05]} radius={0.025} length={0.01} color={props.running ? '#a4d5ba' : '#455956'} rotation={[Math.PI / 2, 0, 0]} shadow={false} />
      <ModelBlock position={[0, -0.085, 0]} size={[0.04, 0.17, 0.035]} color={c.edge} />
    </group>}
  </group>
}
function Motor(props: ModelProps) {
  const body = useRef<THREE.Group>(null)
  const fan = useRef<THREE.Group>(null)
  const coupling = useRef<THREE.Group>(null)
  useMotion(props, time => {
    if (fan.current) fan.current.rotation.x = time * 12
    if (coupling.current) coupling.current.rotation.z = -time * 3.5
    if (body.current) {
      body.current.position.y = props.fault && props.running ? Math.sin(time * 54) * 0.012 : 0
      body.current.rotation.z = props.fault && props.running ? Math.sin(time * 49) * 0.009 : 0
    }
  })
  return <group>
    <ModelBlock position={[0, 0.12, 0]} size={[1.34, 0.095, 0.75]} color="#78878d" metalness={0.7} />
    {[-0.43, 0.43].map(x => <ModelBlock key={x} position={[x, 0.04, 0]} size={[0.22, 0.08, 0.68]} color={c.dark} />)}
    <group ref={body}>
      <ModelCylinder position={[-0.19, 0.47, 0]} radius={0.27} length={0.83} color={props.fault ? '#aa685b' : '#607d8a'} />
      {Array.from({ length: 12 }, (_, i) => <ModelCylinder key={i} position={[-0.54 + i * 0.062, 0.47, 0]} radius={0.304} length={0.023} color={props.fault ? '#b16b56' : '#74919a'} />)}
      <ModelCylinder position={[-0.68, 0.47, 0]} radius={0.29} length={0.12} color="#506975" />
      <ModelCylinder position={[-0.75, 0.47, 0]} radius={0.23} length={0.015} color="#34464e" />
      <group ref={fan} position={[-0.765, 0.47, 0]}>
        {[0, 1, 2].map(i => <ModelBlock key={i} size={[0.012, 0.39, 0.032]} color="#91a3a8" rotation={[i * Math.PI / 3, 0, 0]} shadow={false} />)}
      </group>
      <ModelCylinder position={[-0.78, 0.47, 0]} radius={0.055} length={0.035} color="#b2bdbb" />
      <ModelHousing position={[-0.06, 0.80, 0]} size={[0.34, 0.14, 0.28]} color="#516c76" radius={0.02} />
      <ModelBlock position={[-0.06, 0.875, 0]} size={[0.18, 0.01, 0.13]} color="#b6c1be" shadow={false} />
      <ModelCylinder position={[0.41, 0.47, 0]} radius={0.08} length={0.37} color="#c7cdca" />
      <ModelHousing position={[0.62, 0.43, 0]} size={[0.35, 0.49, 0.49]} color="#c5ccc5" radius={0.04} />
      <ModelCylinder position={[0.63, 0.43, -0.32]} radius={0.11} length={0.34} color="#8f9c9e" rotation={[Math.PI / 2, 0, 0]} />
      <group ref={coupling} position={[0.63, 0.43, 0.29]}>
        <ModelCylinder radius={0.095} length={0.12} color="#7b8c8f" rotation={[Math.PI / 2, 0, 0]} />
        <ModelBlock position={[0.04, 0, 0.064]} size={[0.06, 0.018, 0.006]} color={c.paper} shadow={false} />
      </group>
      <Bolt position={[0.53, 0.57, 0.25]} /><Bolt position={[0.73, 0.29, 0.25]} />
      <ModelBlock position={[0.63, 0.69, 0]} size={[0.27, 0.03, 0.42]} color={c.orange} />
      {[-0.43, 0.08].map(x => <ModelBlock key={x} position={[x, 0.20, 0]} size={[0.12, 0.11, 0.56]} color={c.blue} />)}
    </group>
    <ModelBlock position={[0, 0.12, 0.385]} size={[0.9, 0.035, 0.008]} color={c.yellow} shadow={false} />
    {Array.from({ length: 6 }, (_, i) => <ModelBlock key={i} position={[-0.4 + i * 0.15, 0.12, 0.392]} size={[0.07, 0.038, 0.01]} color="#3e413c" rotation={[0, 0, 0.25]} shadow={false} />)}
  </group>
}
function TowerLight({ running, fault }: ModelProps) {
  return <group>
    <ModelCylinder position={[0, 0.24, 0]} radius={0.035} length={0.48} color="#a4b1b5" rotation={[0, 0, 0]} />
    <ModelCylinder position={[0, 0.015, 0]} radius={0.11} length={0.03} color={c.dark} rotation={[0, 0, 0]} />
    {['#bd6b57', '#c7ab67', '#78b89a'].map((color, i) => {
      const active = i === (fault ? 0 : running ? 2 : 1)
      return <group key={color}>
        <mesh position={[0, 0.84 - i * 0.14, 0]} castShadow>
          <cylinderGeometry args={[0.085, 0.085, 0.12, 24]} />
          <meshStandardMaterial color={active ? color : new THREE.Color(color).multiplyScalar(0.40)} emissive={color} emissiveIntensity={active ? 0.9 : 0} roughness={0.3} />
        </mesh>
        <ModelCylinder position={[0, 0.775 - i * 0.14, 0]} radius={0.087} length={0.018} color={c.dark} rotation={[0, 0, 0]} shadow={false} />
      </group>
    })}
    <ModelCylinder position={[0, 0.92, 0]} radius={0.09} length={0.035} color={c.dark} rotation={[0, 0, 0]} />
  </group>
}
function SortingGate(props: ModelProps) {
  const arm = useRef<THREE.Group>(null)
  useMotion(props, time => {
    const cycle = (time % 6) / 6
    const demoOpen = THREE.MathUtils.smoothstep(cycle, 0.24, 0.32) * (1 - THREE.MathUtils.smoothstep(cycle, 0.57, 0.68))
    if (arm.current) arm.current.rotation.y = sortingGateAngle(props.gateOpen?.current ?? demoOpen)
  })
  return <group>
    <ModelHousing position={[0, 0.435, 0]} size={[1.06, 0.87, 0.48]} radius={0.045} />
    <ModelBlock position={[0, 0.435, 0.252]} size={[0.83, 0.54, 0.025]} color="#5c737c" />
    <ModelBlock position={[-0.33, 0.455, 0.274]} size={[0.055, 0.37, 0.012]} color={c.orange} shadow={false} />
    {[-0.33, 0.33].map(x => <Bolt key={x} position={[x, 0.66, 0.273]} />)}
    <ModelCylinder position={[-0.17, 0.55, 0.44]} radius={0.14} length={0.38} color="#82979e" rotation={[0, 0, 0]} />
    <ModelCylinder position={[-0.17, 0.78, 0.44]} radius={0.085} length={0.12} color="#d2d8ce" rotation={[0, 0, 0]} />
    <group ref={arm} position={sortingGate.hinge}>
      <ModelHousing position={[sortingGate.armLength / 2, 0, 0]} size={[sortingGate.armLength, 0.22, sortingGate.armThickness]} color={c.orange} radius={0.025} />
      <ModelBlock position={[0.57, 0.025, 0.06]} size={[0.83, 0.07, 0.018]} color="#e9b58a" shadow={false} />
      <ModelBlock position={[0.10, 0, 0]} size={[0.30, 0.08, 0.09]} color="#8b9b9e" />
    </group>
    <ModelBlock position={[0.22, 0.78, 0.25]} size={[0.16, 0.025, 0.012]} color={props.running ? c.green : c.yellow} shadow={false} />
  </group>
}
function InspectionCamera({ running, fault }: ModelProps) {
  return <group>
    <ModelHousing position={[0, 0.32, 0]} size={[0.42, 0.26, 0.37]} color={c.blue} radius={0.025} />
    <ModelBlock position={[0, 0.455, 0]} size={[0.48, 0.045, 0.32]} color={c.shell} />
    <ModelBlock position={[0, 0.49, 0]} size={[0.24, 0.02, 0.28]} color="#8c9d9f" />
    {[-0.18, 0.18].map(x => <Bolt key={x} position={[x, 0.48, 0]} rotation={[0, 0, 0]} />)}
    <ModelCylinder position={[0, 0.15, 0]} radius={0.115} length={0.15} color="#24353e" rotation={[0, 0, 0]} />
    <ModelCylinder position={[0, 0.065, 0]} radius={0.10} length={0.05} color="#516973" rotation={[0, 0, 0]} />
    <ModelCylinder position={[0, 0.029, 0]} radius={0.084} length={0.022} color="#1e303a" rotation={[0, 0, 0]} />
    <ModelCylinder position={[0, 0.013, 0]} radius={0.059} length={0.014} color="#80b9bd" rotation={[0, 0, 0]} metalness={0.8} />
    {[-1, 1].map(side => <group key={side}>
      {Array.from({ length: 5 }, (_, i) => <ModelBlock key={i} position={[side * 0.218, 0.24 + i * 0.033, 0]} size={[0.022, 0.012, 0.26]} color="#394f5a" shadow={false} />)}
    </group>)}
    <ModelBlock position={[0, 0.33, 0.19]} size={[0.29, 0.10, 0.012]} color={c.shell} shadow={false} />
    <ModelBlock position={[-0.07, 0.33, 0.198]} size={[0.11, 0.012, 0.004]} color="#4e646b" shadow={false} />
    <ModelBlock position={[0.10, 0.33, 0.198]} size={[0.025, 0.025, 0.004]} color={fault ? c.red : running ? c.green : c.yellow} shadow={false} />
    <ModelCylinder position={[0.07, 0.34, -0.225]} radius={0.035} length={0.08} color={c.dark} rotation={[Math.PI / 2, 0, 0]} />
  </group>
}
function Controller({ running, fault }: ModelProps) {
  const stateColor = fault ? c.red : running ? c.green : c.yellow
  return <group>
    <ModelHousing position={[0, 0.57, 0]} size={[0.62, 1.06, 0.43]} />
    <ModelBlock position={[0, 0.59, 0.222]} size={[0.50, 0.86, 0.012]} color="#c9cec8" />
    <ModelBlock position={[0, 0.83, 0.235]} size={[0.36, 0.22, 0.02]} color="#2f4246" />
    <ModelBlock position={[-0.095, 0.86, 0.25]} size={[0.10, 0.012, 0.008]} color={stateColor} emissive={stateColor} shadow={false} />
    <ModelBlock position={[-0.035, 0.81, 0.25]} size={[0.22, 0.012, 0.008]} color="#6e9692" shadow={false} />
    <ModelCylinder position={[-0.13, 0.57, 0.25]} radius={0.045} length={0.02} color={c.red} rotation={[Math.PI / 2, 0, 0]} />
    <ModelCylinder position={[0.13, 0.57, 0.25]} radius={0.035} length={0.02} color={stateColor} rotation={[Math.PI / 2, 0, 0]} />
    <ModelBlock position={[0.19, 0.33, 0.25]} size={[0.035, 0.15, 0.025]} color="#778789" />
    <ModelBlock position={[0, 0.10, 0]} size={[0.69, 0.20, 0.48]} color="#657277" />
    {Array.from({ length: 5 }, (_, i) => <ModelBlock key={i} position={[-0.055, 0.28 + i * 0.025, 0.235]} size={[0.18, 0.008, 0.008]} color="#7e8c8a" shadow={false} />)}
    {[-0.38, 0.38].map(y => <ModelBlock key={y} position={[-0.27, 0.59 + y, 0.224]} size={[0.035, 0.09, 0.02]} color="#899895" />)}
  </group>
}
function EmergencyStop({ fault }: ModelProps) {
  return <group>
    <ModelHousing position={[0, 0.055, 0]} size={[0.32, 0.11, 0.29]} color={c.shell} radius={0.018} />
    <ModelCylinder position={[0, 0.12, 0]} radius={0.115} length={0.025} color={c.yellow} rotation={[0, 0, 0]} metalness={0.1} />
    <ModelCylinder position={[0, 0.151, 0]} radius={0.064} length={0.05} color={c.dark} rotation={[0, 0, 0]} />
    <ModelCylinder position={[0, fault ? 0.183 : 0.205, 0]} radius={0.093} length={0.073} color="#bc5848" rotation={[0, 0, 0]} metalness={0.05} />
    <ModelCylinder position={[0, fault ? 0.221 : 0.243, 0]} radius={0.075} length={0.008} color="#cc7160" rotation={[0, 0, 0]} metalness={0.05} shadow={false} />
    {[-1, 1].flatMap(x => [-1, 1].map(z => <Bolt key={x + ':' + z} position={[x * 0.128, 0.114, z * 0.108]} rotation={[0, 0, 0]} />))}
  </group>
}
function Roller(props: ModelProps) {
  const roll = useRef<THREE.Group>(null)
  useMotion(props, time => { if (roll.current) roll.current.rotation.x = time * 0.625 / 0.075 })
  return <group>
    <group ref={roll} position={[0, 0.075, 0]}>
      <ModelCylinder radius={0.075} length={0.98} color="#a9b8b9" />
      <ModelBlock position={[0, 0.075, 0]} size={[0.88, 0.002, 0.011]} color="#82979c" shadow={false} />
    </group>
    {[-1, 1].map(side => <group key={side}>
      <ModelCylinder position={[side * 0.49, 0.075, 0]} radius={0.07} length={0.035} color={c.dark} />
      <ModelCylinder position={[side * 0.53, 0.075, 0]} radius={0.028} length={0.06} color="#c9ceca" />
    </group>)}
  </group>
}
function SupportFrame() {
  return <group>
    {[-1, 1].map(side => <group key={side}>
      <ModelBlock position={[side * 0.52, 0.83, 0]} size={[0.1, 0.16, 1.50]} color={c.frame} />
      <ModelBlock position={[0, 0.82, side * 0.70]} size={[1.10, 0.12, 0.1]} color={c.frame} />
      {[-1, 1].map(end => <group key={end}>
        <ModelBlock position={[side * 0.43, 0.44, end * 0.64]} size={[0.09, 0.80, 0.09]} color={c.frame} metalness={0.6} />
        <ModelBlock position={[side * 0.43, 0.04, end * 0.64]} size={[0.22, 0.08, 0.20]} color={c.dark} />
        <Bolt position={[side * 0.43, 0.84, end * 0.755]} />
      </group>)}
      <ModelBlock position={[0, 0.30, side * 0.64]} size={[0.94, 0.055, 0.055]} color={c.edge} />
      <ModelBlock position={[side * 0.43, 0.30, 0]} size={[0.055, 0.055, 1.28]} color={c.edge} />
    </group>)}
    <ModelBlock position={[0, 0.56, -0.65]} size={[0.98, 0.045, 0.045]} color={c.edge} rotation={[0, 0, 0.48]} />
  </group>
}
function SafetyBarrier() {
  const lattice = useMemo(() => {
    const positions: number[] = []
    for (let x = -1.2; x <= 1.21; x += 0.12) positions.push(x, 0.24, 0, x, 1.16, 0)
    for (let y = 0.25; y <= 1.17; y += 0.12) positions.push(-1.22, y, 0, 1.22, y, 0)
    return new Float32Array(positions)
  }, [])
  return <group>
    {[-1, 1].map(side => <group key={side}>
      <ModelBlock position={[side * 1.3, 0.625, 0]} size={[0.09, 1.25, 0.09]} color={c.edge} />
      <ModelBlock position={[side * 1.3, 0.03, 0]} size={[0.20, 0.06, 0.30]} color={c.dark} />
      {[-0.1, 0.1].map(z => <Bolt key={z} position={[side * 1.3, 0.067, z]} rotation={[0, 0, 0]} />)}
    </group>)}
    <ModelBlock position={[0, 1.20, 0]} size={[2.64, 0.08, 0.08]} color={c.yellow} />
    <ModelBlock position={[0, 0.20, 0]} size={[2.64, 0.07, 0.07]} color={c.edge} />
    <lineSegments>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[lattice, 3]} /></bufferGeometry>
      <lineBasicMaterial color="#829291" />
    </lineSegments>
    <ModelBlock position={[0, 0.95, 0.016]} size={[0.20, 0.13, 0.012]} color={c.yellow} shadow={false} />
    <ModelBlock position={[0, 0.96, 0.024]} size={[0.018, 0.055, 0.004]} color={c.dark} shadow={false} />
  </group>
}

let shippingTexture: THREE.CanvasTexture | undefined
function getShippingTexture() {
  if (shippingTexture) return shippingTexture
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 96
  const context = canvas.getContext('2d')!
  context.fillStyle = '#e6dfcc'
  context.fillRect(0, 0, 128, 96)
  context.fillStyle = '#55594e'
  context.font = 'bold 13px sans-serif'
  context.fillText('FM / 01', 10, 21)
  const widths = [2, 4, 2, 1, 3, 2, 4, 1, 2, 3, 1, 2, 4, 2, 1, 3, 2]
  let x = 10
  widths.forEach(width => { context.fillRect(x, 34, width, 41); x += width + 3 })
  context.fillRect(10, 83, 54, 2)
  shippingTexture = new THREE.CanvasTexture(canvas)
  shippingTexture.colorSpace = THREE.SRGBColorSpace
  shippingTexture.anisotropy = 4
  return shippingTexture
}
function Carton({ defective = false }: { defective?: boolean }) {
  const label = useMemo(getShippingTexture, [])
  return <group>
    <ModelHousing position={[0, 0.225, 0]} size={[0.56, 0.45, 0.48]} color={defective ? '#bf976a' : '#c6a071'} radius={0.012} />
    <ModelBlock position={[0, 0.454, 0]} size={[0.075, 0.008, 0.47]} color="#dec7a0" roughness={0.95} shadow={false} />
    <ModelBlock position={[0, 0.225, 0.245]} size={[0.075, 0.44, 0.009]} color="#d5bd92" shadow={false} />
    <mesh position={[0.15, 0.28, 0.251]}>
      <planeGeometry args={[0.17, 0.135]} /><meshStandardMaterial map={label} roughness={0.98} />
    </mesh>
    <ModelBlock position={[-0.16, 0.31, 0.246]} size={[0.045, 0.08, 0.005]} color={defective ? c.red : '#7c9173'} shadow={false} />
    <ModelBlock position={[0.284, 0.32, 0]} size={[0.008, 0.09, 0.20]} color={defective ? '#b85648' : '#716954'} shadow={false} />
    <ModelBlock position={[0, 0.047, 0.244]} size={[0.51, 0.008, 0.006]} color="#aa855e" shadow={false} />
    {defective && <>
      <ModelBlock position={[0.20, 0.467, 0.11]} size={[0.09, 0.009, 0.10]} color={c.red} rotation={[0, 0, -0.12]} shadow={false} />
      <ModelBlock position={[0.20, 0.46, -0.13]} size={[0.14, 0.012, 0.19]} color="#d1ae7b" rotation={[0.2, 0, -0.25]} />
    </>}
  </group>
}
function CollectionBin({ rejected = false }: { rejected?: boolean }) {
  const stripe = rejected ? c.red : '#7b9d82'
  return <group>
    <ModelBlock position={[0, 0.22, 0]} size={[1.25, 0.10, 1.20]} color="#747f7c" />
    {[-1, 1].map(side => <group key={side}>
      <ModelHousing position={[side * 0.635, 0.48, 0]} size={[0.08, 0.54, 1.30]} color="#a3ada4" radius={0.018} />
      <ModelHousing position={[0, 0.48, side * 0.61]} size={[1.27, 0.54, 0.08]} color="#a3ada4" radius={0.018} />
      <ModelBlock position={[0, 0.59, side * 0.654]} size={[1.22, 0.15, 0.009]} color={stripe} shadow={false} />
      <ModelBlock position={[side * 0.679, 0.59, 0]} size={[0.009, 0.15, 1.18]} color={stripe} shadow={false} />
      <ModelBlock position={[side * 0.43, 0.09, 0]} size={[0.14, 0.18, 1.10]} color="#5f6966" />
      <ModelBlock position={[0, 0.735, side * 0.61]} size={[1.30, 0.03, 0.085]} color="#c2cac0" />
      <ModelBlock position={[side * 0.635, 0.735, 0]} size={[0.085, 0.03, 1.30]} color="#c2cac0" />
      {[-0.47, 0.47].map(x => <ModelBlock key={x} position={[x, 0.41, side * 0.655]} size={[0.035, 0.25, 0.01]} color="#8a9891" shadow={false} />)}
    </group>)}
    <group position={[-0.27, 0.27, 0.15]} rotation={[0, 0.13, 0]} scale={0.72}><Carton defective={rejected} /></group>
    <group position={[0.20, 0.27, -0.17]} rotation={[0, -0.20, 0]} scale={0.68}><Carton defective={rejected} /></group>
    <group position={[0.29, 0.28, 0.26]} rotation={[0, 0.18, -0.07]} scale={0.50}><Carton defective={rejected} /></group>
    <ModelBlock position={[0, 0.40, 0.66]} size={[0.30, 0.11, 0.008]} color={c.paper} shadow={false} />
    <ModelBlock position={[0, 0.40, 0.666]} size={[0.19, 0.022, 0.004]} color={stripe} shadow={false} />
  </group>
}
/** One catalog, shared by the assembled line and the component inspector. */
export function FactoryModel({ index, ...props }: ModelProps & { index: number }) {
  const renderers = [
    <Conveyor {...props} />, <Conveyor {...props} guided />, <Motor {...props} />,
    <TowerLight {...props} />, <SortingGate {...props} />, <InspectionCamera {...props} />,
    <Controller {...props} />, <EmergencyStop {...props} />, <Roller {...props} />,
    <SupportFrame />, <SafetyBarrier />, <Carton />, <Carton defective />,
    <CollectionBin />, <CollectionBin rejected />,
  ]
  return <group name={'model-' + (modelCatalog[index]?.id ?? 'unknown')} userData={{ modelIndex: index }}>{renderers[index] ?? null}</group>
}
