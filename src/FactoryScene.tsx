import { Suspense, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, RoundedBox } from '@react-three/drei'
import { SceneLabel } from './SceneLabel'
import { FactoryModel, modelCatalog } from './FactoryModels'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { sortingGate, sortingGateDeployment } from './sortingGate'
import { SoftwareRenderer } from './SoftwareRenderer'
import { SceneRecovery } from './SceneRecovery'

export type MachineId = 'motor' | 'inspection' | 'sorting'
type Vec3 = [number, number, number]
type MotionRef = { current: number }

export interface FactorySceneProps {
  running: boolean
  fault: boolean
  selected: MachineId | null
  onSelect: (id: MachineId) => void
  view: 'perspective' | 'top'
  resetKey: number
  showLabels: boolean
  speed: number
  assetIndex?: number | null
  autoRotate?: boolean
  motionRef?: MotionRef
  clockExternallyDriven?: boolean
}

const colors = { frame: '#a7b1b4', shell: '#e0e2d9', orange: '#ed814e', green: '#78c59f', red: '#f26856' }
const productCount = 8
const productSpacing = 1.5
const circuitLength = productCount * productSpacing
const beltVelocity = 0.625
const smooth = (value: number) => { const t = THREE.MathUtils.clamp(value, 0, 1); return t * t * (3 - 2 * t) }
const productTravel = (time: number, index: number) => ((index * productSpacing + time * beltVelocity) % circuitLength) - 5.6

function Block({ position, size, color, metalness = 0.2, roughness = 0.65, rotation, emissive, opacity = 1 }: {
  position: Vec3; size: Vec3; color: string; metalness?: number; roughness?: number; rotation?: Vec3; emissive?: string; opacity?: number
}) {
  return <mesh position={position} rotation={rotation} receiveShadow>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} emissive={emissive || '#000000'} emissiveIntensity={emissive ? 0.8 : 0} transparent={opacity < 1} opacity={opacity} />
  </mesh>
}

function Housing({ position, size, color = colors.shell, radius = 0.045 }: { position: Vec3; size: Vec3; color?: string; radius?: number }) {
  return <RoundedBox args={size} radius={radius} smoothness={2} position={position} castShadow receiveShadow>
    <meshStandardMaterial color={color} roughness={0.52} metalness={0.25} />
  </RoundedBox>
}

function SelectionOutline({ x, selected }: { x: number; selected: boolean }) {
  if (!selected) return null
  return <group>
    {[-1, 1].map(side => <group key={side}>
      <Block position={[x, 0.013, side * 1.42]} size={[3.55, 0.012, 0.028]} color={colors.orange} emissive={colors.orange} />
      <Block position={[x + side * 1.775, 0.013, 0]} size={[0.028, 0.012, 2.84]} color={colors.orange} emissive={colors.orange} />
    </group>)}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.007, 0]}>
      <planeGeometry args={[3.55, 2.84]} /><meshBasicMaterial color={colors.orange} transparent opacity={0.035} depthWrite={false} />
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


/** Every part reads the same transport clock, including after a camera reset. */
function Timeline({ motion, external, running, speed, gateOpen }: { motion: MotionRef; external: boolean; running: boolean; speed: number; gateOpen: MotionRef }) {
  useFrame((_, delta) => {
    if (!external && running) motion.current += delta * speed
    const rejectPosition = productTravel(motion.current, 3)
    gateOpen.current = sortingGateDeployment(rejectPosition)
  }, -1)
  return null
}

function Products({ motion }: { motion: MotionRef }) {
  const group = useRef<THREE.Group>(null)
  useFrame(() => {
    group.current?.children.forEach((carton, index) => {
      const distance = productTravel(motion.current, index)
      const reject = index === 3 && distance > sortingGate.turnStart
      if (reject) {
        const turn = smooth((distance - sortingGate.turnStart) / sortingGate.turnLength)
        const lane = THREE.MathUtils.clamp((distance - 3.8) / 1.85, 0, 1)
        carton.position.set(sortingGate.turnStart + sortingGate.turnLength * turn, 1.075 - 0.78 * smooth((distance - 4.95) / 0.7), sortingGate.turnOffset * turn + 2.15 * lane)
        carton.rotation.y = turn * Math.PI / 2
      } else {
        const delivery = smooth((distance - 5.35) / 0.8)
        carton.position.set(distance <= 5.35 ? distance : 5.35 + delivery * 0.73, 1.075 - delivery * 0.78, 0)
        carton.rotation.y = (index % 3 - 1) * 0.025
      }
      carton.visible = distance > -5.35 && distance < 6.3
    })
  })
  return <group ref={group} name="production-products">
    {Array.from({ length: productCount }, (_, index) => <group key={index} position={[index * productSpacing - 5.6, 1.075, 0]}><FactoryModel index={index === 3 ? 12 : 11} /></group>)}
  </group>
}

function InspectionGantry({ motion, running }: { motion: MotionRef; running: boolean }) {
  const scan = useRef<THREE.Group>(null)
  useFrame(() => {
    if (!scan.current) return
    const nearby = Array.from({ length: productCount }, (_, index) => productTravel(motion.current, index)).find(x => Math.abs(x) < 0.45)
    scan.current.visible = running && nearby !== undefined
    if (nearby !== undefined) scan.current.position.x = THREE.MathUtils.clamp(nearby, -0.28, 0.28)
  })
  return <group position={[0, 0, 0]}>
    {[-1, 1].map(side => <group key={side}>
      <Housing position={[0, 1.14, side * 0.91]} size={[0.67, 2.18, 0.23]} radius={0.035} />
      <Block position={[0.025, 1.38, side * 0.775]} size={[0.32, 1.1, 0.04]} color="#687c83" />
      <Block position={[0, 0.085, side * 0.91]} size={[0.95, 0.13, 0.48]} color="#88979b" />
      <Block position={[0.36, 1.6, side * 0.91]} size={[0.02, 0.48, 0.14]} color={colors.orange} />
    </group>)}
    <Housing position={[0, 2.28, 0]} size={[0.82, 0.38, 2.1]} radius={0.05} />
    <Block position={[0.425, 2.28, 0]} size={[0.015, 0.2, 1.68]} color="#516368" />
    <Block position={[0.437, 2.28, 0.55]} size={[0.01, 0.035, 0.33]} color={running ? colors.green : '#b6a06d'} emissive={running ? colors.green : undefined} />
    <Block position={[0, 2.49, 0]} size={[0.55, 0.035, 1.78]} color="#bcc5bf" />
    <group position={[0, 1.78, 0]}><FactoryModel index={5} running={running} motion={motion} /></group>
    {[-0.67, 0.67].map(z => <Block key={z} position={[0, 2.06, z]} size={[0.47, 0.035, 0.1]} color="#acddd4" emissive={running ? '#9cdbd0' : undefined} />)}
    <group ref={scan} visible={false}>
      <mesh position={[0, 1.45, 0]}><boxGeometry args={[0.008, 0.74, 1.06]} /><meshBasicMaterial color="#7be0d1" transparent opacity={0.12} depthWrite={false} /></mesh>
      <Block position={[0, 1.08, 0]} size={[0.017, 0.012, 1.1]} color="#8be2d0" emissive="#8be2d0" />
    </group>
    <Block position={[0.14, 1.2, 1.048]} size={[0.16, 0.2, 0.009]} color="#dfb854" />
    <Block position={[0.14, 1.2, 1.055]} size={[0.028, 0.09, 0.006]} color="#404441" />
  </group>
}

function Assembly({ running, fault, selected, onSelect, showLabels, motion, gateOpen }: FactorySceneProps & { motion: MotionRef; gateOpen: MotionRef }) {
  const status = fault ? colors.red : running ? colors.green : '#d7ad61'
  const station = (id: MachineId) => ({
    onClick: (event: { stopPropagation: () => void }) => { event.stopPropagation(); onSelect(id) },
    onPointerOver: (event: { stopPropagation: () => void }) => { event.stopPropagation(); document.body.style.cursor = 'pointer' },
    onPointerOut: () => { document.body.style.cursor = 'auto' },
  })
  return <>
    <Platform />
    <SelectionOutline x={-3.6} selected={selected === 'motor'} />
    <SelectionOutline x={0} selected={selected === 'inspection'} />
    <SelectionOutline x={3.6} selected={selected === 'sorting'} />
    {/* Shared components are identical here and in the component inspector. */}
    <group {...station('motor')}>
      <group position={[-3.6, 0, 0]}><FactoryModel index={0} running={running} motion={motion} /></group>
      <group position={[-3.8, 0, 1.03]}><FactoryModel index={2} running={running} fault={fault} motion={motion} /></group>
      <group position={[-5.1, 0, -1.12]}><FactoryModel index={6} running={running} fault={fault} /></group>
      <group position={[-4.98, 1.12, -1.12]}><FactoryModel index={3} running={running} fault={fault} /></group>
      <Block position={[-5.14, 0.65, 1.12]} size={[0.08, 1.25, 0.08]} color="#9dabad" />
      <Block position={[-5.14, 0.07, 1.12]} size={[0.3, 0.1, 0.3]} color="#59666b" />
      <group position={[-5.14, 1.2, 1.12]}><FactoryModel index={7} fault={fault} /></group>
    </group>
    <group {...station('inspection')}>
      <FactoryModel index={1} running={running} motion={motion} />
      <InspectionGantry motion={motion} running={running} />
      <group position={[1.12, 0, -1.18]}><FactoryModel index={6} running={running} /></group>
      <group position={[1.24, 1.12, -1.18]}><FactoryModel index={3} running={running} /></group>
    </group>
    <group {...station('sorting')}>
      <group position={[3.6, 0, 0]}><FactoryModel index={0} running={running} motion={motion} /></group>
      <group position={sortingGate.mount}><FactoryModel index={4} running={running} motion={motion} gateOpen={gateOpen} /></group>
      <group position={[sortingGate.mount[0] + 0.33, 1.59, -0.92]}><FactoryModel index={3} running={running} /></group>
      {[-0.4, 0.4].map(x => <Block key={x} position={[sortingGate.mount[0] + x, 0.37, -0.92]} size={[0.1, 0.7, 0.1]} color={colors.frame} />)}
      <group position={[3.8, 0, 1.37]}><FactoryModel index={9} /></group>
      {/* Bearing rails bridge the frame's 0.91m top to the roller axles at 1.02m. */}
      <group name="rejection-roller-bearings" position={[3.8, 0, 1.37]}>
        {[-1, 1].map(side => <group key={side}>
          <Block position={[side * 0.52, 0.945, 0]} size={[0.1, 0.07, 1.5]} color="#8e9da1" metalness={0.6} />
          {Array.from({ length: 9 }, (_, index) => <Block key={index} position={[side * 0.53, 1.02, -0.65 + index * 0.16]} size={[0.09, 0.08, 0.105]} color="#667b83" metalness={0.55} />)}
        </group>)}
      </group>
      {Array.from({ length: 9 }, (_, index) => <group key={index} position={[3.8, 0.945, 0.72 + index * 0.16]}><FactoryModel index={8} running={running} motion={motion} /></group>)}
      <group position={[3.8, 0, 2.57]}><FactoryModel index={14} /></group>
      <group position={[6.08, 0, 0]}><FactoryModel index={13} /></group>
    </group>
    {[-3.45, 3.25].map(x => <group key={x} position={[x, 0, -2.14]}><FactoryModel index={10} /></group>)}
    <Products motion={motion} />
    {showLabels && <>
      <SceneLabel position={[-3.8, 2.65, 0]} text="A  Motor & Conveyor" compactText="A" active={selected === 'motor'} color={status} />
      <SceneLabel position={[0.05, 3.25, 0]} text="B  Quality Inspection" compactText="B" active={selected === 'inspection'} color={running ? colors.green : '#d7ad61'} />
      <SceneLabel position={[3.8, 2.75, 0]} text="C  Sorting Station" compactText="C" active={selected === 'sorting'} color={running ? colors.green : '#d7ad61'} />
    </>}
  </>
}

function Inspector({ index, motion, running, fault }: { index: number; motion: MotionRef; running: boolean; fault: boolean }) {
  const model = modelCatalog[index]
  const scale = 3 / Math.max(...model.size)
  return <>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow><circleGeometry args={[2.35, 80]} /><meshStandardMaterial color="#30383b" roughness={0.9} metalness={0.15} /></mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.012, 0]}><ringGeometry args={[2.31, 2.325, 80]} /><meshStandardMaterial color="#697573" roughness={0.7} /></mesh>
    <group name="inspected-model" scale={scale}><FactoryModel index={index} running={running} fault={fault} motion={motion} /></group>
  </>
}

function CameraRig({ view, resetKey, assetIndex, autoRotate }: Pick<FactorySceneProps, 'view' | 'resetKey' | 'assetIndex' | 'autoRotate'>) {
  const { camera, size, scene } = useThree()
  const controls = useRef<OrbitControlsImpl>(null)
  const sizeRef = useRef(size)
  const lastFit = useRef(1)
  sizeRef.current = size
  const inspector = assetIndex !== null && assetIndex !== undefined
  useEffect(() => {
    const { width, height } = sizeRef.current
    const fit = Math.max(1, (inspector ? 1 : 1.5) / (width / height))
    lastFit.current = fit
    const target = new THREE.Vector3(0.05, 0.1, 0.35)
    if (inspector) {
      const object = scene.getObjectByName('inspected-model')
      if (object) new THREE.Box3().setFromObject(object).getCenter(target)
      camera.position.copy(target).add(new THREE.Vector3(4.1, 3.1, 5.7).multiplyScalar(fit))
    } else {
      const position = view === 'top' ? [0, 16.5, 0.01] : [7.5, 6.5, 12.85]
      camera.position.set(position[0] * fit, position[1] * fit, position[2] * fit)
    }
    camera.up.set(0, 1, 0)
    camera.lookAt(target)
    controls.current?.target.copy(target)
    controls.current?.update()
  }, [camera, scene, view, resetKey, assetIndex, inspector])
  useEffect(() => {
    // Resize the viewing distance without discarding the user's orbit or pan.
    const fit = Math.max(1, (inspector ? 1 : 1.5) / (size.width / size.height))
    if (controls.current && fit !== lastFit.current) {
      const target = controls.current.target
      camera.position.sub(target).multiplyScalar(fit / lastFit.current).add(target)
      controls.current.update()
    }
    lastFit.current = fit
  }, [camera, inspector, size.width, size.height])
  return <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.08} autoRotate={Boolean(inspector && autoRotate)} autoRotateSpeed={0.65} minDistance={inspector ? 2 : 7} maxDistance={inspector ? 18 : 60} minPolarAngle={0.005} maxPolarAngle={Math.PI / 2.05} enablePan panSpeed={0.6} rotateSpeed={0.65} />
}

function Scene({ onReady, ...props }: FactorySceneProps & { onReady: () => void }) {
  const internalMotion = useRef(0)
  const gateOpen = useRef(0)
  const inspector = props.assetIndex !== undefined && props.assetIndex !== null
  const motion = inspector ? internalMotion : props.motionRef ?? internalMotion
  const ready = useRef(false)
  const gl = useThree(state => state.gl)
  useEffect(() => {
    if (gl instanceof SoftwareRenderer) gl.updateMotion(props.running)
  }, [gl, props.running, props.selected, props.fault, props.showLabels, props.assetIndex])
  useEffect(() => {
    gl.domElement.setAttribute('role', 'img')
    gl.domElement.setAttribute('aria-label', inspector ? `Interactive 3D model: ${modelCatalog[props.assetIndex!].name}` : 'Interactive 3D production line with motor, inspection and sorting stations')
  }, [gl, inspector, props.assetIndex])
  useFrame(() => { if (!ready.current) { ready.current = true; onReady() } })
  return <>
    <Timeline motion={motion} external={!inspector && Boolean(props.clockExternallyDriven)} running={props.running} speed={props.speed} gateOpen={gateOpen} />
    <ambientLight intensity={0.65} />
    <hemisphereLight args={['#d4e4e5', '#62645a', 1.25]} />
    <directionalLight position={[-3, 10, 5]} intensity={2.7} color="#fff5df" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={8} shadow-camera-bottom={-8} shadow-normalBias={0.035} shadow-bias={-0.00015} />
    <directionalLight position={[6, 5, -8]} intensity={2.3} color="#bed5dc" />
    <directionalLight position={[-8, 2, -3]} intensity={0.7} color="#ebae81" />
    {inspector ? <Inspector index={props.assetIndex!} motion={motion} running={props.running} fault={props.fault} /> : <Assembly {...props} motion={motion} gateOpen={gateOpen} />}
    <CameraRig {...props} />
  </>
}

// Request the actual canvas context. A browser can expose WebGL APIs while
// refusing to create a context, even with antialiasing disabled.
function createRenderer({ canvas }: { canvas: unknown }, software: boolean) {
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Expected a browser canvas.')
  if (!software) {
    let context: WebGL2RenderingContext | null = null
    try {
      context = canvas.getContext('webgl2', { alpha: true, antialias: true })
        ?? canvas.getContext('webgl2', { alpha: true, antialias: false })
    } catch {
      // Managed browsers may throw instead of returning null.
    }
    if (context) return new THREE.WebGLRenderer({ canvas, context, alpha: true })
  }
  return new SoftwareRenderer(canvas)
}

function SceneCanvas({ forceSoftware, ...props }: FactorySceneProps & { forceSoftware: boolean }) {
  const [readyKey, setReadyKey] = useState<string | number | null>(null)
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  const [contextLost, setContextLost] = useState(false)
  const [software, setSoftware] = useState(forceSoftware)
  const [renderer, setRenderer] = useState<'software' | 'webgl'>()
  useEffect(() => {
    if (!canvas || renderer !== 'webgl') return
    const lost = (event: Event) => { event.preventDefault(); setContextLost(true) }
    const restored = () => setContextLost(false)
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', restored)
    return () => {
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
    }
  }, [canvas, renderer])
  function switchToSoftware() {
    setContextLost(false)
    setReadyKey(null)
    setSoftware(true)
  }
  useEffect(() => {
    if (!contextLost) return
    const timeout = window.setTimeout(switchToSoftware, 6000)
    return () => window.clearTimeout(timeout)
  }, [contextLost])
  useEffect(() => () => { document.body.style.cursor = 'auto' }, [])
  const inspector = props.assetIndex !== undefined && props.assetIndex !== null
  const sceneKey = inspector ? props.assetIndex! : 'assembly'
  return <div data-renderer={renderer} data-models-ready={!contextLost && readyKey === sceneKey} data-model-index={sceneKey} style={{ width: '100%', height: '100%', position: 'relative' }}>
    <Canvas key={String(software)} shadows={!software} dpr={[1, 1.5]} camera={{ position: [7.5, 6.5, 12.85], fov: 38, near: 0.1, far: 100 }}
      gl={defaults => createRenderer(defaults, software)} style={{ width: '100%', height: '100%', touchAction: 'none' }}
      onCreated={({ gl }) => {
        setCanvas(gl.domElement)
        setRenderer(gl instanceof SoftwareRenderer ? 'software' : 'webgl')
        if (gl instanceof THREE.WebGLRenderer) {
          gl.toneMapping = THREE.ACESFilmicToneMapping
          gl.toneMappingExposure = 1.12
        }
      }}>
      <Suspense fallback={null}><Scene key={sceneKey} {...props} onReady={() => setReadyKey(sceneKey)} /></Suspense>
    </Canvas>
    {contextLost && <div className="scene-context-recovery" role="status">
      <strong>3D rendering paused</strong><p>Waiting for the browser to restore its graphics connection.</p>
      <button className="button" type="button" onClick={switchToSoftware}>Use software 3D</button>
    </div>}
  </div>
}

export default function FactoryScene(props: FactorySceneProps) {
  return <SceneRecovery>{forceSoftware => <SceneCanvas {...props} forceSoftware={forceSoftware} />}</SceneRecovery>
}
