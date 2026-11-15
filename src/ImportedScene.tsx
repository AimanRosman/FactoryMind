import { createContext, Suspense, useContext, useEffect, useId, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, Splat } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { FactorySceneProps, MachineId } from './FactoryScene'
import { SceneLabel } from './SceneLabel'
import manifest from '../public/models/models.json'

type Vec3 = [number, number, number]
type Props = FactorySceneProps & { assetIndex: number | null; autoRotate?: boolean }
const models = manifest.models
const SplatContext = createContext({ key: '', inspector: false })

/** Every asset keeps its original Gaussian color, opacity, scale and rotation. */
function Asset({ index, position = [0, 0, 0], scale = 1, yaw = 0, grounded = true }: { index: number; position?: Vec3; scale?: number; yaw?: number; grounded?: boolean }) {
  const model = models[index]
  const context = useContext(SplatContext)
  // Drei caches GPU loader state by URL. Scope URLs to the Canvas so a newly
  // mounted inspector never inherits textures belonging to a disposed renderer.
  const source = context.inspector ? model.src : model.previewSrc
  const sourceUrl = `${source}?canvas=${encodeURIComponent(context.key)}`
  const lift = grounded ? -model.worldBounds.min[1] * scale : 0
  return <group position={[position[0], position[1] + lift, position[2]]} rotation={[0, yaw, 0]}>
    <Splat key={sourceUrl} name={`uploaded-${model.id}`} userData={{ splatExpected: context.inspector ? model.splatCount : model.previewSplats }} src={sourceUrl} rotation={[Math.PI / 2, 0, 0]} scale={scale} toneMapped={false} alphaHash alphaTest={0.02} />
  </group>
}

function Block({ position, size, color = '#69777b', opacity = 1 }: { position: Vec3; size: Vec3; color?: string; opacity?: number }) {
  return <mesh position={position} receiveShadow>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} roughness={0.75} metalness={0.25} transparent={opacity < 1} opacity={opacity} />
  </mesh>
}

function Floor({ inspector = false }: { inspector?: boolean }) {
  if (inspector) return <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]}><circleGeometry args={[2.6, 80]} /><meshStandardMaterial color="#30383b" roughness={1} /></mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.035, 0]}><ringGeometry args={[2.56, 2.575, 80]} /><meshBasicMaterial color="#626c6d" /></mesh>
  </group>
  return <group>
    <Block position={[0, -0.19, 0.2]} size={[14, 0.32, 6.8]} color="#30373a" />
    <Block position={[0, -0.02, 0.2]} size={[13.9, 0.025, 6.7]} color="#3a4346" />
    {Array.from({ length: 15 }, (_, i) => <Block key={`x${i}`} position={[-6.8 + i * 0.97, -0.004, 0.2]} size={[0.009, 0.005, 6.65]} color="#4e575a" />)}
    {Array.from({ length: 8 }, (_, i) => <Block key={`z${i}`} position={[0, -0.004, -3 + i * 0.91]} size={[13.8, 0.005, 0.009]} color="#4e575a" />)}
    {[-2.63, 3.07].map(z => <Block key={z} position={[0, 0.001, z]} size={[13.3, 0.008, 0.04]} color="#a5a076" />)}
    {[-6.65, 6.65].map(x => <Block key={x} position={[x, 0.001, 0.22]} size={[0.04, 0.008, 5.7]} color="#a5a076" />)}
    {Array.from({ length: 27 }, (_, i) => <Block key={i} position={[-6.3 + i * 0.48, 0.002, 2.35]} size={[0.22, 0.009, 0.035]} color="#808c85" />)}
    <Block position={[0, 0.015, -1.5]} size={[10, 0.04, 0.11]} color="#242c30" />
  </group>
}

function StationTag({ id, x, label, code, selected, running, fault }: { id: MachineId; x: number; label: string; code: string; selected: MachineId | null; running: boolean; fault: boolean }) {
  const color = fault && id === 'motor' ? '#f28a72' : running ? '#93c7ab' : '#c7ad7a'
  return <SceneLabel position={[x, id === 'inspection' ? 3.25 : 2.7, 0]} text={`${code}  ${label}`} compactText={code} color={color} active={selected === id} />
}

function AnimatedMotor({ running, fault, speed }: Pick<Props, 'running' | 'fault' | 'speed'>) {
  const group = useRef<THREE.Group>(null)
  const phase = useRef(0)
  useFrame((_, delta) => {
    if (running) phase.current += Math.min(delta, 0.05) * speed
    if (group.current) {
      group.current.position.x = -3.75 + (fault && running ? Math.sin(phase.current * 60) * 0.025 : 0)
      group.current.rotation.z = fault && running ? Math.sin(phase.current * 55) * 0.02 : 0
    }
  })
  return <group ref={group} position={[-3.75, 0, 1.22]}>
    <Asset index={2} scale={1.35} yaw={Math.PI / 2} />
    {fault && <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}><ringGeometry args={[0.65, 0.69, 48]} /><meshBasicMaterial color="#e8745b" transparent opacity={0.8} /></mesh>
      <SceneLabel position={[0, 1.05, 0]} text="OVERLOAD" color="#ff9f7b" active />
    </>}
  </group>
}

function Products({ running, speed }: Pick<Props, 'running' | 'speed'>) {
  const group = useRef<THREE.Group>(null)
  const phase = useRef(0)
  useFrame((_, delta) => {
    if (running) phase.current += Math.min(delta, 0.05) * speed * 0.65
    group.current?.children.forEach((box, i) => {
      const x = ((phase.current + i * 3.5) % 11) - 5.5
      const reject = i === 2 && x > 3.2
      box.position.x = reject ? Math.min(x, 3.8) : x
      box.position.z = reject ? Math.min((x - 3.2) * 1.9, 2.65) : 0
      box.position.y = reject && x > 4.2 ? 1.2 - Math.min((x - 4.2) * 0.6, 0.7) : 1.2
      box.visible = x > -5.03 && (reject ? x < 4.85 : x < 5.1)
    })
  })
  return <group ref={group}>{[11, 11, 12].map((index, i) => <group key={i} position={[-4.5 + i * 3.5, 1.2, 0]}><Asset index={index} scale={0.63} /></group>)}</group>
}

function Scanner({ running, speed }: Pick<Props, 'running' | 'speed'>) {
  const plane = useRef<THREE.Mesh>(null)
  const phase = useRef(0)
  useFrame((_, delta) => {
    if (running) phase.current += Math.min(delta, 0.05) * speed
    if (plane.current) plane.current.position.x = Math.sin(phase.current * 2.1) * 0.25
  })
  return <mesh ref={plane} position={[0, 1.65, 0]} visible={running}>
    <boxGeometry args={[0.014, 0.85, 0.95]} /><meshBasicMaterial color="#a0e9d1" transparent opacity={0.13} depthWrite={false} />
  </mesh>
}

function Assembly(props: Props) {
  const { running, fault, speed, selected, onSelect, showLabels } = props
  return <>
    <Floor />
    <Asset index={0} position={[-3.6, 0, 0]} scale={3.2} />
    <Asset index={1} position={[0, 0, 0]} scale={4} />
    <Asset index={0} position={[3.6, 0, 0]} scale={3.2} />
    <AnimatedMotor running={running} fault={fault} speed={speed} />
    <Asset index={5} position={[0, 1.24, -0.44]} scale={1.2} />
    {/* A minimal camera gantry supports the original uploaded vision camera. */}
    {[-0.92, 0.92].map(z => <Block key={z} position={[0, 1.15, z]} size={[0.09, 2.3, 0.09]} color="#c0c6c0" />)}
    <Block position={[0, 2.32, 0]} size={[0.18, 0.13, 1.98]} color="#c0c6c0" />
    <Scanner running={running} speed={speed} />
    <Asset index={4} position={[3.55, 1.2, -0.31]} scale={1.2} yaw={0.72} />
    {[1.06, 1.34, 1.62, 1.9].map(z => <Asset key={z} index={8} position={[3.8, 0.95, z]} scale={1.15} />)}
    <Asset index={9} position={[3.8, 0, 1.68]} scale={1.07} />
    <Asset index={13} position={[5.95, 0, 0]} scale={2.35} />
    <Asset index={14} position={[3.8, 0, 2.59]} scale={1.2} />
    <Asset index={10} position={[-3.4, 0, -2.23]} scale={2.6} />
    <Asset index={10} position={[3.4, 0, -2.23]} scale={2.6} />
    {[-4.7, 0.8, 4.7].map(x => <group key={x}>
      <Asset index={6} position={[x, 0, -1.27]} scale={0.95} />
      <Asset index={3} position={[x + 0.15, 0.74, -1.27]} scale={0.63} />
    </group>)}
    <Block position={[-5.15, 0.5, 1.32]} size={[0.06, 1, 0.06]} />
    <Block position={[-5.15, 0.035, 1.32]} size={[0.28, 0.07, 0.28]} color="#58686c" />
    <Asset index={7} position={[-5.15, 0.96, 1.32]} scale={0.31} />
    <Products running={running} speed={speed} />
    {(['motor', 'inspection', 'sorting'] as const).map((id, i) => {
      const x = (i - 1) * 3.6
      return <group key={id}>
        {selected === id && <>
          {[-1.05, 1.05].map(z => <Block key={z} position={[x, 0.008, z]} size={[3.4, 0.015, 0.025]} color="#d7976d" />)}
          {[-1.7, 1.7].map(dx => <Block key={dx} position={[x + dx, 0.008, 0]} size={[0.025, 0.015, 2.12]} color="#d7976d" />)}
        </>}
        <mesh position={[x, 0.95, 0]} onClick={event => { event.stopPropagation(); onSelect(id) }} onPointerOver={event => { event.stopPropagation(); document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = 'auto' }}>
          <boxGeometry args={[3.45, 2, 2.15]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
    })}
    {showLabels && <>
      <StationTag id="motor" x={-3.6} label="Motor & conveyor" code="A" selected={selected} running={running} fault={fault} />
      <StationTag id="inspection" x={0} label="Quality inspection" code="B" selected={selected} running={running} fault={fault} />
      <StationTag id="sorting" x={3.6} label="Sorting station" code="C" selected={selected} running={running} fault={fault} />
    </>}
  </>
}

function Camera({ assetIndex, view, resetKey, autoRotate = false }: Pick<Props, 'assetIndex' | 'view' | 'resetKey' | 'autoRotate'>) {
  const controls = useRef<OrbitControlsImpl>(null)
  const { camera, size } = useThree()
  useEffect(() => {
    const inspector = assetIndex !== null
    const fit = Math.max(1, (inspector ? 1 : 1.55) / (size.width / size.height))
    const model = inspector ? models[assetIndex] : null
    const objectScale = model ? 3 / Math.max(...model.worldBounds.size) : 1
    const targetY = model ? model.worldBounds.size[1] * objectScale / 2 : 0.7
    const position = inspector ? [3.9, 3.1, 5] : view === 'top' ? [0, 16, 0.01] : [8.6, 7.6, 11.3]
    camera.position.set(position[0] * fit, position[1] * fit + (inspector ? targetY * 0.45 : 0), position[2] * fit)
    camera.lookAt(0, targetY, 0)
    controls.current?.target.set(0, targetY, 0)
    controls.current?.update()
  }, [assetIndex, camera, view, resetKey, size.width, size.height])
  return <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.08} autoRotate={autoRotate} autoRotateSpeed={0.65} minDistance={assetIndex === null ? 7 : 2.5} maxDistance={65} minPolarAngle={0.01} maxPolarAngle={Math.PI / 2.05} rotateSpeed={0.65} panSpeed={0.6} />
}

function World(props: Props) {
  const model = props.assetIndex !== null ? models[props.assetIndex] : null
  const scale = model ? 3 / Math.max(...model.worldBounds.size) : 1
  return <>
    <ambientLight intensity={1.1} />
    <hemisphereLight args={['#e3ebe9', '#687679', 1.9]} />
    <directionalLight position={[-3, 8, 6]} intensity={2} color="#fff2df" />
    <directionalLight position={[5, 4, -4]} intensity={1.2} color="#c4dae2" />
    {model ? <><Floor inspector /><Asset index={props.assetIndex!} scale={scale} /></> : <Assembly {...props} />}
    <Camera {...props} />
  </>
}

/** Network completion is not render readiness: wait for the sorted GPU geometry. */
function ModelReadiness({ onReady }: { onReady: (ready: boolean) => void }) {
  const previous = useRef(false)
  useFrame(({ scene }) => {
    let expected = 0
    let rendered = 0
    scene.traverse(object => {
      const count = object.userData.splatExpected as number | undefined
      if (count) {
        expected += count
        const geometry = (object as THREE.Mesh).geometry as THREE.InstancedBufferGeometry
        rendered += Math.min(count, geometry?.instanceCount ?? 0)
      }
    })
    const ready = expected > 0 && rendered >= expected
    if (ready !== previous.current) {
      previous.current = ready
      onReady(ready)
    }
  })
  return null
}

export default function ImportedScene(props: Props) {
  const canvasKey = useId()
  const [ready, setReady] = useState(false)
  useEffect(() => { setReady(false) }, [props.assetIndex])
  useEffect(() => () => { document.body.style.cursor = 'auto' }, [])
  return <div data-models-ready={ready} style={{ width: '100%', height: '100%', position: 'relative' }}>
    <Canvas dpr={[1, 1.5]} camera={{ position: [8.6, 7.6, 11.3], fov: 38, near: 0.1, far: 120 }} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }} style={{ width: '100%', height: '100%', touchAction: 'none' }} fallback={<div style={{ padding: 32, color: '#c4ceca' }}>The uploaded 3D models require a browser with WebGL 2 enabled.</div>}>
      <SplatContext.Provider value={{ key: canvasKey, inspector: props.assetIndex !== null }}><Suspense fallback={null}><World {...props} /><ModelReadiness key={props.assetIndex ?? 'assembly'} onReady={setReady} /></Suspense></SplatContext.Provider>
    </Canvas>
    {!ready && <div role="status" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none', zIndex: 2 }}><span style={{ background: '#20292ee8', border: '1px solid #465254', color: '#c3d0cc', borderRadius: 6, padding: '12px 16px', fontSize: 12 }}>Preparing your {props.assetIndex === null ? 'production line' : '3D component'}…</span></div>}
  </div>
}
