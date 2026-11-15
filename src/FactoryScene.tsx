import { Suspense, useEffect, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, RoundedBox } from '@react-three/drei'
import { SceneLabel } from './SceneLabel'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'

export type MachineId = 'motor' | 'inspection' | 'sorting'

export interface FactorySceneProps {
  running: boolean
  fault: boolean
  selected: MachineId | null
  onSelect: (id: MachineId) => void
  view: 'perspective' | 'top'
  resetKey: number
  showLabels: boolean
  speed: number
}

type Vec3 = [number, number, number]

const colors = {
  frame: '#a7b1b4',
  shell: '#e0e2d9',
  orange: '#ed814e',
  dark: '#292e32',
  belt: '#353a3d',
  green: '#78c59f',
  blue: '#668d9a',
  red: '#f26856',
}

function Block({ position, size, color, metalness = 0.2, roughness = 0.65, rotation, emissive, opacity = 1 }: {
  position: Vec3
  size: Vec3
  color: string
  metalness?: number
  roughness?: number
  rotation?: Vec3
  emissive?: string
  opacity?: number
}) {
  return <mesh position={position} rotation={rotation} castShadow receiveShadow>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} emissive={emissive || '#000000'} emissiveIntensity={emissive ? 0.8 : 0} transparent={opacity < 1} opacity={opacity} />
  </mesh>
}

function Housing({ position, size, color = colors.shell, radius = 0.045 }: { position: Vec3; size: Vec3; color?: string; radius?: number }) {
  return <RoundedBox args={size} radius={radius} smoothness={2} position={position} castShadow receiveShadow>
    <meshStandardMaterial color={color} roughness={0.52} metalness={0.25} />
  </RoundedBox>
}

function Cylinder({ position, radius, length, color, rotation = [0, 0, Math.PI / 2], metalness = 0.55 }: {
  position: Vec3; radius: number; length: number; color: string; rotation?: Vec3; metalness?: number
}) {
  return <mesh position={position} rotation={rotation} castShadow receiveShadow>
    <cylinderGeometry args={[radius, radius, length, 20]} />
    <meshStandardMaterial color={color} metalness={metalness} roughness={0.44} />
  </mesh>
}

function Bolt({ position }: { position: Vec3 }) {
  return <mesh position={position} rotation={[Math.PI / 2, 0, 0]}>
    <cylinderGeometry args={[0.022, 0.022, 0.014, 6]} />
    <meshStandardMaterial color="#aeb6b8" metalness={0.8} roughness={0.3} />
  </mesh>
}

function SignalLight({ position, running, fault = false }: { position: Vec3; running: boolean; fault?: boolean }) {
  return <group position={position}>
    <Cylinder position={[0, 0.24, 0]} radius={0.035} length={0.48} color="#a4b1b5" rotation={[0, 0, 0]} />
    <Cylinder position={[0, 0.015, 0]} radius={0.11} length={0.03} color={colors.dark} rotation={[0, 0, 0]} />
    {['#e85f4d', '#e8ac4b', '#64c999'].map((color, i) => {
      const active = i === (fault ? 0 : running ? 2 : 1)
      return <mesh key={color} position={[0, 0.84 - i * 0.14, 0]}>
        <cylinderGeometry args={[0.085, 0.085, 0.12, 20]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={active ? 1.25 : 0.04} transparent opacity={active ? 1 : 0.45} roughness={0.3} />
      </mesh>
    })}
    <Cylinder position={[0, 0.92, 0]} radius={0.09} length={0.035} color={colors.dark} rotation={[0, 0, 0]} />
  </group>
}

function SelectionOutline({ x, length, selected }: { x: number; length: number; selected: boolean }) {
  if (!selected) return null
  return <group>
    {[-1, 1].map(side => <group key={side}>
      <Block position={[x, 0.013, side * 1.42]} size={[length, 0.012, 0.028]} color={colors.orange} emissive={colors.orange} />
      <Block position={[x + side * length / 2, 0.013, 0]} size={[0.028, 0.012, 2.84]} color={colors.orange} emissive={colors.orange} />
    </group>)}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.007, 0]}>
      <planeGeometry args={[length, 2.84]} />
      <meshBasicMaterial color={colors.orange} transparent opacity={0.035} depthWrite={false} />
    </mesh>
  </group>
}

function Platform() {
  return <group>
    <Housing position={[0.05, -0.24, 0.35]} size={[14.1, 0.42, 6.8]} color="#2f3538" radius={0.08} />
    <Block position={[0.05, -0.018, 0.35]} size={[13.9, 0.035, 6.6]} color="#3b4245" roughness={0.97} />
    {Array.from({ length: 15 }, (_, i) => <Block key={`x${i}`} position={[-6.85 + i * 0.98, 0.003, 0.35]} size={[0.009, 0.006, 6.5]} color="#50575a" roughness={1} />)}
    {Array.from({ length: 8 }, (_, i) => <Block key={`z${i}`} position={[0.05, 0.003, -2.8 + i * 0.9]} size={[13.8, 0.006, 0.009]} color="#50575a" roughness={1} />)}
    <Block position={[0.05, 0.013, -2.46]} size={[13.25, 0.008, 0.045]} color="#8b8b6c" />
    <Block position={[0.05, 0.013, 3.1]} size={[13.25, 0.008, 0.045]} color="#8b8b6c" />
    {[-6.56, 6.66].map(x => <Block key={x} position={[x, 0.013, 0.32]} size={[0.045, 0.008, 5.56]} color="#8b8b6c" />)}
    {/* A safety walkway and inset service hatch make the factory feel inhabited. */}
    {Array.from({ length: 23 }, (_, i) => <Block key={i} position={[-6.1 + i * 0.54, 0.014, 2.52]} size={[0.23, 0.01, 0.04]} color="#a2a18a" />)}
    <Block position={[-5.15, 0.014, -1.8]} size={[1.1, 0.008, 0.55]} color="#293134" />
    {Array.from({ length: 9 }, (_, i) => <Block key={`h${i}`} position={[-5.6 + i * 0.11, 0.022, -1.8]} size={[0.035, 0.008, 0.48]} color="#4a5357" />)}
    {[-4, -0.1, 3.8].map((x, i) => <group key={x}>
      <Block position={[x - 1.65, 0.015, -1.18]} size={[0.045, 0.009, 0.4]} color="#dcb96a" />
      <Block position={[x - 1.48, 0.015, -1.35]} size={[0.38, 0.009, 0.045]} color="#dcb96a" />
      <Block position={[x + 1.65, 0.015, 1.18]} size={[0.045, 0.009, 0.4]} color="#dcb96a" />
      <Block position={[x + 1.48, 0.015, 1.35]} size={[0.38, 0.009, 0.045]} color="#dcb96a" />
      {Array.from({ length: i + 1 }, (_, j) => <Block key={j} position={[x + j * 0.12, 0.02, -1.63]} size={[0.05, 0.012, 0.18]} color="#8d999c" />)}
    </group>)}
    {/* Cable tray behind the line. */}
    <Block position={[0, 0.07, -1.57]} size={[11.2, 0.1, 0.18]} color="#292f32" />
    <Block position={[0, 0.125, -1.57]} size={[11.2, 0.014, 0.045]} color="#727b7b" />
  </group>
}

function ConveyorFrame({ x, length }: { x: number; length: number }) {
  return <group position={[x, 0, 0]}>
    <Block position={[0, 0.88, 0]} size={[length, 0.21, 1.38]} color={colors.frame} metalness={0.65} />
    <Block position={[0, 1.005, 0]} size={[length - 0.08, 0.09, 1.13]} color={colors.belt} roughness={0.95} />
    {[-1, 1].map(side => <group key={side}>
      <Block position={[0, 0.91, side * 0.698]} size={[length - 0.08, 0.055, 0.025]} color="#67767e" metalness={0.7} />
      <Block position={[0, 1.17, side * 0.65]} size={[length - 0.08, 0.045, 0.035]} color="#ccd4d1" metalness={0.8} />
      <Block position={[0, 0.76, side * 0.58]} size={[length - 0.1, 0.055, 0.055]} color="#77868c" metalness={0.7} />
      {[-1, 1].map(end => <group key={end}>
        <Block position={[end * (length / 2 - 0.3), 0.43, side * 0.55]} size={[0.1, 0.81, 0.1]} color="#9da8ab" metalness={0.6} />
        <Block position={[end * (length / 2 - 0.3), 0.075, side * 0.55]} size={[0.24, 0.1, 0.22]} color={colors.dark} />
        <Block position={[end * (length / 2 - 0.3), 1.075, side * 0.65]} size={[0.035, 0.19, 0.035]} color="#b8c5c7" metalness={0.8} />
        <Bolt position={[end * (length / 2 - 0.14), 0.89, side * 0.72]} />
      </group>)}
    </group>)}
    {[-1, 1].map(end => <group key={end}>
      <Cylinder position={[end * (length / 2 - 0.12), 0.97, 0]} radius={0.12} length={1.2} color="#778386" rotation={[Math.PI / 2, 0, 0]} />
      <Block position={[end * (length / 2 - 0.3), 0.38, 0]} size={[0.06, 0.07, 1.1]} color="#8f9da2" metalness={0.7} />
    </group>)}
  </group>
}

function MovingBelt({ running, speed }: { running: boolean; speed: number }) {
  const strips = useRef<THREE.Group>(null)
  const distance = useRef(0)
  useFrame((_, delta) => {
    if (!strips.current) return
    if (running) distance.current += Math.min(delta, 0.05) * 0.63 * speed
    strips.current.children.forEach((child, index) => {
      child.position.x = ((index * 0.2 + distance.current) % 11.4) - 5.7
    })
  })
  return <group ref={strips}>
    {Array.from({ length: 57 }, (_, i) => <Block key={i} position={[-5.7 + i * 0.2, 1.055, 0]} size={[0.014, 0.008, 1.09]} color="#505658" roughness={1} />)}
  </group>
}

function Carton({ defective = false, index = 0 }: { defective?: boolean; index?: number }) {
  const tint = index % 3 === 0 ? '#bc986b' : index % 3 === 1 ? '#cca677' : '#c69d6b'
  return <group>
    <Housing position={[0, 0.235, 0]} size={[0.56, 0.45, 0.48]} color={tint} radius={0.015} />
    <Block position={[0, 0.465, 0]} size={[0.075, 0.009, 0.47]} color="#dec7a0" roughness={0.95} />
    <Block position={[0, 0.23, 0.245]} size={[0.075, 0.44, 0.009]} color="#d5bd92" roughness={0.95} />
    <Block position={[0.15, 0.28, 0.251]} size={[0.16, 0.15, 0.008]} color="#e5ded0" />
    {[0, 1, 2, 3, 4, 5].map(i => <Block key={i} position={[0.096 + i * 0.019, 0.283, 0.258]} size={[i % 2 ? 0.008 : 0.013, 0.075, 0.004]} color="#4d4c45" />)}
    <Block position={[0.285, 0.32, 0]} size={[0.008, 0.09, 0.2]} color={defective ? '#b85648' : '#716954'} />
    {defective && <Block position={[0.2, 0.47, 0.11]} size={[0.09, 0.009, 0.1]} color="#c85c4b" />}
  </group>
}

function ProductFlow({ running, speed }: { running: boolean; speed: number }) {
  const group = useRef<THREE.Group>(null)
  const elapsed = useRef(0)
  useFrame((_, delta) => {
    if (!group.current) return
    if (running) elapsed.current += Math.min(delta, 0.05) * speed * 0.63
    group.current.children.forEach((carton, i) => {
      const x = ((i * 1.55 + elapsed.current) % 12.4) - 6.1
      const reject = i % 5 === 3 && x > 3.3
      carton.position.x = reject ? Math.min(x, 3.8) : x
      carton.position.z = reject ? Math.min((x - 3.3) * 1.45, 3.2) : 0
      carton.position.y = 1.075 - (reject && x > 4.25 ? Math.min((x - 4.25) * 0.2, 0.55) : x > 5.7 ? Math.min((x - 5.7) * 0.6, 0.6) : 0)
      carton.rotation.y = reject ? Math.min((x - 3.3) * 0.7, 1.57) : (i % 3 - 1) * 0.035
      carton.visible = x > -5.6 && (reject ? x < 5.15 : x < 6.2)
    })
  })
  return <group ref={group}>
    {Array.from({ length: 8 }, (_, i) => <group key={i} position={[-5.5 + i * 1.55, 1.075, 0]}><Carton index={i} defective={i % 5 === 3} /></group>)}
  </group>
}

function Motor({ running, fault, speed }: { running: boolean; fault: boolean; speed: number }) {
  const body = useRef<THREE.Group>(null)
  const fan = useRef<THREE.Group>(null)
  const phase = useRef(0)
  useFrame((_, delta) => {
    if (running) phase.current += Math.min(delta, 0.05) * speed
    if (fan.current && running) fan.current.rotation.x += Math.min(delta, 0.05) * 12 * speed
    if (body.current) {
      body.current.position.y = fault && running ? Math.sin(phase.current * 65) * 0.018 : 0
      body.current.rotation.z = fault && running ? Math.sin(phase.current * 54) * 0.012 : 0
    }
  })
  return <group position={[-3.8, 0.61, 1.0]}>
    <Block position={[0, -0.21, 0]} size={[1.34, 0.095, 0.75]} color="#78878d" metalness={0.7} />
    <Block position={[-0.43, -0.37, 0]} size={[0.12, 0.3, 0.55]} color={colors.frame} />
    <Block position={[0.43, -0.37, 0]} size={[0.12, 0.3, 0.55]} color={colors.frame} />
    <group ref={body}>
      <Cylinder position={[-0.19, 0.06, 0]} radius={0.27} length={0.83} color={fault ? '#aa685b' : '#607d8a'} />
      {Array.from({ length: 12 }, (_, i) => <Cylinder key={i} position={[-0.54 + i * 0.062, 0.06, 0]} radius={0.304} length={0.023} color={fault ? '#b16b56' : '#74919a'} />)}
      <Cylinder position={[-0.68, 0.06, 0]} radius={0.29} length={0.12} color="#506975" />
      <Cylinder position={[-0.75, 0.06, 0]} radius={0.23} length={0.015} color="#34464e" />
      <group ref={fan} position={[-0.765, 0.06, 0]}>
        {[0, 1, 2, 3, 4, 5].map(i => <Block key={i} position={[0, 0, 0]} size={[0.012, 0.39, 0.032]} color="#91a3a8" rotation={[i * Math.PI / 3, 0, 0]} />)}
      </group>
      <Cylinder position={[-0.78, 0.06, 0]} radius={0.055} length={0.035} color="#b2bdbb" />
      <Housing position={[-0.06, 0.37, 0]} size={[0.34, 0.14, 0.28]} color="#516c76" radius={0.02} />
      <Block position={[-0.06, 0.445, 0]} size={[0.18, 0.01, 0.13]} color="#b6c1be" />
      <Cylinder position={[0.41, 0.06, 0]} radius={0.08} length={0.37} color="#c7cdca" />
      <Housing position={[0.62, 0.06, 0]} size={[0.35, 0.49, 0.49]} color="#9ba5a6" radius={0.04} />
      <Cylinder position={[0.63, 0.06, -0.32]} radius={0.11} length={0.34} color="#8f9c9e" rotation={[Math.PI / 2, 0, 0]} />
      <Bolt position={[0.53, 0.2, 0.25]} /><Bolt position={[0.73, -0.08, 0.25]} />
      <Block position={[0.63, 0.32, 0]} size={[0.27, 0.03, 0.42]} color={colors.orange} />
      {fault && <pointLight position={[0, 0.32, 0.12]} color="#ff5036" intensity={2.4} distance={2} />}
    </group>
    <Block position={[0, -0.22, 0.385]} size={[0.9, 0.035, 0.008]} color="#d1ad5c" />
    {Array.from({ length: 6 }, (_, i) => <Block key={i} position={[-0.4 + i * 0.15, -0.22, 0.392]} size={[0.07, 0.038, 0.01]} color="#3e413c" rotation={[0, 0, 0.25]} />)}
  </group>
}

function Controller({ position, running, fault = false }: { position: Vec3; running: boolean; fault?: boolean }) {
  return <group position={position}>
    <Housing position={[0, 0.55, 0]} size={[0.62, 1.1, 0.43]} />
    <Block position={[0, 0.58, 0.222]} size={[0.5, 0.86, 0.012]} color="#c9cec8" />
    <Block position={[0, 0.83, 0.235]} size={[0.36, 0.22, 0.02]} color="#2f4246" />
    <Block position={[-0.095, 0.86, 0.25]} size={[0.1, 0.012, 0.008]} color="#9fc5b8" emissive="#9fc5b8" />
    <Block position={[-0.035, 0.81, 0.25]} size={[0.22, 0.012, 0.008]} color="#6e9692" />
    <Cylinder position={[-0.13, 0.57, 0.25]} radius={0.045} length={0.02} color="#d9b454" rotation={[Math.PI / 2, 0, 0]} />
    <Cylinder position={[0.13, 0.57, 0.25]} radius={0.035} length={0.02} color={running ? colors.green : colors.orange} rotation={[Math.PI / 2, 0, 0]} />
    <Block position={[0.19, 0.33, 0.25]} size={[0.035, 0.15, 0.025]} color="#778789" />
    <Block position={[0, 0.12, 0]} size={[0.69, 0.24, 0.48]} color="#657277" />
    <SignalLight position={[0.12, 1.12, 0]} running={running} fault={fault} />
  </group>
}

function Inspection({ running, speed }: { running: boolean; speed: number }) {
  const scanner = useRef<THREE.Group>(null)
  const phase = useRef(0)
  useFrame((_, delta) => {
    if (running) phase.current += Math.min(delta, 0.05) * speed
    if (scanner.current) scanner.current.position.x = Math.sin(phase.current * 2.5) * 0.28
  })
  return <group position={[0.05, 0, 0]}>
    {[-1, 1].map(side => <group key={side}>
      <Housing position={[0, 1.14, side * 0.91]} size={[0.67, 2.18, 0.23]} radius={0.035} />
      <Block position={[0.025, 1.38, side * 0.775]} size={[0.32, 1.1, 0.04]} color="#687c83" />
      <Block position={[0, 0.085, side * 0.91]} size={[0.95, 0.13, 0.48]} color="#88979b" />
      <Block position={[0.36, 1.6, side * 0.91]} size={[0.02, 0.48, 0.14]} color={colors.orange} />
    </group>)}
    <Housing position={[0, 2.28, 0]} size={[0.82, 0.38, 2.1]} radius={0.05} />
    <Block position={[0.425, 2.28, 0]} size={[0.015, 0.2, 1.68]} color="#516368" />
    <Block position={[0.437, 2.28, 0.55]} size={[0.01, 0.035, 0.33]} color={colors.green} emissive={colors.green} />
    <Block position={[0, 2.49, 0]} size={[0.55, 0.035, 1.78]} color="#bcc5bf" />
    <Housing position={[0, 2.02, 0]} size={[0.34, 0.24, 0.35]} color="#374a53" radius={0.025} />
    <Cylinder position={[0, 1.86, 0]} radius={0.1} length={0.14} color="#20323c" rotation={[0, 0, 0]} />
    <Cylinder position={[0, 1.785, 0]} radius={0.07} length={0.018} color="#80ced1" rotation={[0, 0, 0]} />
    <Block position={[0, 2.06, 0.67]} size={[0.47, 0.035, 0.1]} color="#acddd4" emissive="#9cdbd0" />
    <Block position={[0, 2.06, -0.67]} size={[0.47, 0.035, 0.1]} color="#acddd4" emissive="#9cdbd0" />
    <group ref={scanner} visible={running}>
      <mesh position={[0, 1.45, 0]}>
        <boxGeometry args={[0.008, 0.74, 1.06]} />
        <meshBasicMaterial color="#7be0d1" transparent opacity={0.1} depthWrite={false} />
      </mesh>
      <Block position={[0, 1.065, 0]} size={[0.017, 0.012, 1.1]} color="#8be2d0" emissive="#8be2d0" />
    </group>
    <Block position={[0.14, 1.2, 1.048]} size={[0.16, 0.2, 0.009]} color="#dfb854" />
    <Block position={[0.14, 1.2, 1.055]} size={[0.028, 0.09, 0.006]} color="#404441" />
    <Controller position={[1.12, 0, -1.18]} running={running} />
  </group>
}

function CollectionBin({ position, rejected = false }: { position: Vec3; rejected?: boolean }) {
  const stripe = rejected ? '#bd6b57' : '#7b9d82'
  return <group position={position}>
    <Block position={[0, 0.24, 0]} size={[1.03, 0.1, 0.94]} color="#747f7c" />
    {[-1, 1].map(side => <group key={side}>
      <Housing position={[side * 0.51, 0.48, 0]} size={[0.065, 0.54, 1.02]} color="#a3ada4" radius={0.02} />
      <Housing position={[0, 0.48, side * 0.49]} size={[1.03, 0.54, 0.06]} color="#a3ada4" radius={0.02} />
      <Block position={[0, 0.59, side * 0.527]} size={[0.96, 0.15, 0.012]} color={stripe} />
      <Block position={[side * 0.549, 0.59, 0]} size={[0.012, 0.15, 0.94]} color={stripe} />
      <Block position={[side * 0.36, 0.12, 0]} size={[0.12, 0.18, 0.77]} color="#5f6966" />
    </group>)}
    <group position={[-0.17, 0.29, 0.03]} rotation={[0, 0.15, 0]} scale={0.72}><Carton defective={rejected} /></group>
    <group position={[0.2, 0.28, -0.13]} rotation={[0, -0.21, 0]} scale={0.62}><Carton defective={rejected} /></group>
    <Block position={[0, 0.4, 0.534]} size={[0.25, 0.1, 0.008]} color="#d0d3c6" />
  </group>
}

function Sorting({ running, speed }: { running: boolean; speed: number }) {
  const gate = useRef<THREE.Group>(null)
  const phase = useRef(0)
  useFrame((_, delta) => {
    if (running) phase.current += Math.min(delta, 0.05) * speed
    if (gate.current) gate.current.rotation.y = -0.15 - (Math.sin(phase.current * 0.8) > 0.65 ? 0.65 : 0)
  })
  return <group>
    <Housing position={[3.85, 1.13, -0.92]} size={[1.06, 0.87, 0.48]} radius={0.05} />
    <Block position={[3.85, 1.13, -0.668]} size={[0.83, 0.54, 0.025]} color="#5c737c" />
    <Block position={[3.52, 1.15, -0.645]} size={[0.055, 0.37, 0.01]} color={colors.orange} />
    <Cylinder position={[3.68, 1.24, -0.48]} radius={0.14} length={0.38} color="#82979e" rotation={[0, 0, 0]} />
    <Cylinder position={[3.68, 1.47, -0.48]} radius={0.085} length={0.12} color="#d2d8ce" rotation={[0, 0, 0]} />
    <group ref={gate} position={[3.68, 1.29, -0.48]}>
      <Housing position={[-0.3, 0, 0.34]} size={[0.11, 0.22, 1.1]} color={colors.orange} radius={0.025} />
      <Block position={[-0.36, 0.025, 0.35]} size={[0.018, 0.07, 0.83]} color="#f3b57c" />
    </group>
    {/* Rollers in the rejection lane turn ninety degrees off the main conveyor. */}
    <group position={[3.8, 0, 1.37]}>
      <Block position={[0, 0.91, 0]} size={[1.08, 0.16, 1.5]} color={colors.frame} />
      {Array.from({ length: 9 }, (_, i) => <Cylinder key={i} position={[0, 1.02, -0.65 + i * 0.16]} radius={0.075} length={0.98} color={i % 2 ? '#9aa9ab' : '#788b92'} />)}
      {[-1, 1].map(side => <group key={side}>
        <Block position={[side * 0.53, 1.13, 0]} size={[0.035, 0.1, 1.5]} color="#bec8c4" />
        <Block position={[side * 0.43, 0.47, 0.54]} size={[0.09, 0.88, 0.09]} color={colors.frame} />
        <Block position={[side * 0.43, 0.07, 0.54]} size={[0.2, 0.08, 0.2]} color={colors.dark} />
      </group>)}
    </group>
    <CollectionBin position={[3.8, 0, 2.57]} rejected />
    <CollectionBin position={[6.08, 0, 0]} />
    <SignalLight position={[4.13, 1.59, -0.92]} running={running} />
    <Block position={[4.27, 0.59, -0.91]} size={[0.1, 0.8, 0.1]} color={colors.frame} />
    <Block position={[3.46, 0.59, -0.91]} size={[0.1, 0.8, 0.1]} color={colors.frame} />
  </group>
}

function CameraRig({ view, resetKey }: Pick<FactorySceneProps, 'view' | 'resetKey'>) {
  const { camera, size } = useThree()
  const controls = useRef<OrbitControlsImpl>(null)
  useEffect(() => {
    const fit = Math.max(1, 1.5 / (size.width / size.height))
    const position = view === 'top' ? [0, 16.5, 0.01] : [9, 7.3, 10.7]
    camera.position.set(position[0] * fit, position[1] * fit, position[2] * fit)
    camera.up.set(0, 1, 0)
    camera.lookAt(0, 0.5, 0)
    controls.current?.target.set(0, 0.5, 0)
    controls.current?.update()
  }, [camera, view, resetKey, size.width, size.height])
  return <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.08} minDistance={9} maxDistance={60} minPolarAngle={0.005} maxPolarAngle={Math.PI / 2.08} target={[0, 0.5, 0]} enablePan panSpeed={0.6} rotateSpeed={0.65} />
}

function Scene({ running, fault, selected, onSelect, view, resetKey, showLabels, speed }: FactorySceneProps) {
  const status = fault ? colors.red : running ? colors.green : '#d7ad61'
  return <>
    <ambientLight intensity={0.65} />
    <hemisphereLight args={['#d4e4e5', '#62645a', 1.25]} />
    <directionalLight position={[-3, 10, 5]} intensity={2.7} color="#fff5df" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={8} shadow-camera-bottom={-8} shadow-normalBias={0.035} shadow-bias={-0.00015} />
    <directionalLight position={[6, 5, -8]} intensity={2.3} color="#bed5dc" />
    <directionalLight position={[-8, 2, -3]} intensity={0.7} color="#ebae81" />
    <Platform />
    <SelectionOutline x={-3.8} length={3.7} selected={selected === 'motor'} />
    <SelectionOutline x={0} length={3.7} selected={selected === 'inspection'} />
    <SelectionOutline x={3.8} length={3.7} selected={selected === 'sorting'} />
    <group onClick={e => { e.stopPropagation(); onSelect('motor') }} onPointerOver={e => { e.stopPropagation(); document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = 'auto' }}>
      <ConveyorFrame x={-3.8} length={3.78} />
      <Motor running={running} fault={fault} speed={speed} />
      <Controller position={[-5.1, 0, -1.12]} running={running} fault={fault} />
      {/* Emergency stop on its own small pedestal. */}
      <Block position={[-5.14, 0.65, 1.12]} size={[0.08, 1.25, 0.08]} color="#9dabad" />
      <Block position={[-5.14, 0.07, 1.12]} size={[0.3, 0.1, 0.3]} color="#59666b" />
      <Housing position={[-5.14, 1.29, 1.12]} size={[0.22, 0.2, 0.2]} color="#d7af54" radius={0.02} />
      <Cylinder position={[-5.14, 1.4, 1.12]} radius={0.07} length={0.04} color="#d25b4d" rotation={[0, 0, 0]} />
    </group>
    <group onClick={e => { e.stopPropagation(); onSelect('inspection') }} onPointerOver={e => { e.stopPropagation(); document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = 'auto' }}>
      <ConveyorFrame x={0} length={3.78} /><Inspection running={running} speed={speed} />
    </group>
    <group onClick={e => { e.stopPropagation(); onSelect('sorting') }} onPointerOver={e => { e.stopPropagation(); document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = 'auto' }}>
      <ConveyorFrame x={3.8} length={3.78} /><Sorting running={running} speed={speed} />
    </group>
    <MovingBelt running={running} speed={speed} />
    <ProductFlow running={running} speed={speed} />
    {showLabels && <>
      <SceneLabel position={[-3.8, 2.65, 0]} text="A  Motor & Conveyor" compactText="A" active={selected === 'motor'} color={status} />
      <SceneLabel position={[0.05, 3.25, 0]} text="B  Quality Inspection" compactText="B" active={selected === 'inspection'} color={running ? colors.green : '#d7ad61'} />
      <SceneLabel position={[3.8, 2.75, 0]} text="C  Sorting Station" compactText="C" active={selected === 'sorting'} color={running ? colors.green : '#d7ad61'} />
    </>}
    <CameraRig view={view} resetKey={resetKey} />
  </>
}

export default function FactoryScene(props: FactorySceneProps) {
  useEffect(() => () => { document.body.style.cursor = 'auto' }, [])
  return <Canvas
    shadows
    dpr={[1, 1.7]}
    camera={{ position: [9, 7.3, 10.7], fov: 38, near: 0.1, far: 100 }}
    gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
    style={{ width: '100%', height: '100%', touchAction: 'none' }}
    fallback={<div style={{ padding: 32, color: '#c4ceca' }}>The 3D preview requires a browser with WebGL enabled.</div>}
    onCreated={({ gl }) => { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.12 }}
  >
    <Suspense fallback={null}><Scene {...props} /></Suspense>
  </Canvas>
}
