import * as THREE from 'three'
import { RasterSurface, Vertex, type TexturePixels } from './RasterSurface'

// The factory uses solid meshes, belt instances, wire fences and canvas labels.
// Keep this path scoped to those materials. R3F still owns the models, camera,
// animation, pointer picking and resize lifecycle, including on a disabled GPU.
type Mesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial | THREE.MeshBasicMaterial>
type Lines = THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>

function rgba(rgb: number, brightness: number) {
  const r = Math.min(255, (rgb >> 16) * brightness)
  const g = Math.min(255, ((rgb >> 8) & 255) * brightness)
  const b = Math.min(255, (rgb & 255) * brightness)
  return 0xff000000 | (b << 16) | (g << 8) | r
}

export class SoftwareRenderer {
  readonly domElement: HTMLCanvasElement
  private readonly context: CanvasRenderingContext2D
  private surface = new RasterSurface(1, 1)
  private readonly textures = new WeakMap<THREE.Texture, TexturePixels>()
  private readonly cameraMatrix = new THREE.Matrix4()
  private readonly transform = new THREE.Matrix4()
  private readonly instance = new THREE.Matrix4()
  private readonly normalMatrix = new THREE.Matrix3()
  private readonly normal = new THREE.Vector3()
  private readonly vertices: Vertex[] = []
  private readonly transparent: Mesh[] = []
  private readonly labels: THREE.Sprite[] = []
  private lastFrame = -Infinity
  private moving = true
  private readonly view = new THREE.Matrix4()

  updateMotion(running: boolean) {
    this.moving = running
    this.lastFrame = -Infinity
  }

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Canvas drawing is unavailable in this browser.')
    this.domElement = canvas
    this.context = context
  }

  // Limit the software framebuffer independently of monitor density.
  setPixelRatio() {}
  setSize(width: number, height: number, updateStyle = true) {
    if (width <= 0 || height <= 0) return
    const scale = Math.min(1.5, Math.sqrt(800_000 / (width * height)))
    const w = Math.max(1, Math.round(width * scale))
    const h = Math.max(1, Math.round(height * scale))
    if (updateStyle) {
      this.domElement.style.width = width + 'px'
      this.domElement.style.height = height + 'px'
    }
    if (w === this.surface.image.width && h === this.surface.image.height) return
    this.domElement.width = w
    this.domElement.height = h
    this.surface = new RasterSurface(w, h)
    this.lastFrame = -Infinity
  }

  render(scene: THREE.Scene, camera: THREE.Camera) {
    const now = performance.now()
    if (now - this.lastFrame < 30) return
    camera.updateMatrixWorld()
    if (!this.moving && Number.isFinite(this.lastFrame) && this.view.equals(camera.matrixWorldInverse)) return
    this.lastFrame = now
    this.view.copy(camera.matrixWorldInverse)
    scene.updateMatrixWorld()
    this.cameraMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.surface.clear()
    this.transparent.length = 0
    this.labels.length = 0
    scene.traverseVisible(object => {
      if (object instanceof THREE.Sprite) this.labels.push(object)
      else if (object instanceof THREE.InstancedMesh) {
        for (let i = 0; i < object.count; i++) {
          object.getMatrixAt(i, this.instance)
          this.draw(object, this.instance.premultiply(object.matrixWorld))
        }
      } else if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
        if (object.material.transparent) this.transparent.push(object as Mesh)
        else this.draw(object, object.matrixWorld)
      }
    })
    for (const mesh of this.transparent) this.draw(mesh, mesh.matrixWorld)
    this.context.putImageData(this.surface.image, 0, 0)
    for (const label of this.labels) this.drawLabel(label, camera)
  }

  private drawLabel(label: THREE.Sprite, camera: THREE.Camera) {
    const image = label.material.map?.image
    if (!(image instanceof HTMLCanvasElement)) return
    const p = this.normal.setFromMatrixPosition(label.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
    const distance = -p.z
    if (distance < 0.1) return
    p.applyMatrix4(camera.projectionMatrix)
    const { width, height } = this.surface.image
    const s = height * camera.projectionMatrix.elements[5] * 0.5 / distance
    const w = label.scale.x * s, h = label.scale.y * s
    this.context.drawImage(image, ((1 + p.x) * width - w) / 2, ((1 - p.y) * height - h) / 2, w, h)
  }

  private texture(map: THREE.Texture) {
    const cached = this.textures.get(map)
    if (cached) return cached
    const canvas = map.image
    if (!(canvas instanceof HTMLCanvasElement)) return
    const { width, height } = canvas
    const data = canvas.getContext('2d')?.getImageData(0, 0, width, height)
    if (!data) return
    const texture = { width, height, pixels: new Uint32Array(data.data.buffer) }
    this.textures.set(map, texture)
    return texture
  }

  private draw(object: Mesh | Lines, world: THREE.Matrix4) {
    const { geometry, material } = object
    const { position, normal, uv } = geometry.attributes
    if (!position || !material.visible) return
    const m = this.transform.multiplyMatrices(this.cameraMatrix, world).elements
    const { width, height } = this.surface.image
    const points = this.vertices
    const map = material.map && uv ? this.texture(material.map) : undefined
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      const p = points[i] ??= new Vertex()
      const w = m[3] * x + m[7] * y + m[11] * z + m[15]
      p.z = w > 0.1 ? 1 / w : 0
      p.x = (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) * p.z) * width / 2
      p.y = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) * p.z) * height / 2
      if (map) { p.u = uv.getX(i); p.v = 1 - uv.getY(i) }
    }
    const rgb = material.color.getHex()
    if (object instanceof THREE.LineSegments) {
      for (let j = 0; j < position.count; j += 2) {
        if (points[j].z && points[j + 1].z) this.surface.line(points[j], points[j + 1], rgba(rgb, 0.85))
      }
      return
    }

    const indices = geometry.index?.array
    const count = indices?.length ?? position.count
    const lit = material instanceof THREE.MeshStandardMaterial
    const glow = lit && material.emissive.getHex() !== 0 ? material.emissiveIntensity * 0.5 : 0
    this.normalMatrix.getNormalMatrix(world)
    for (let j = 0; j < count; j += 3) {
      const ia = indices ? indices[j] : j
      const a = points[ia], b = points[indices ? indices[j + 1] : j + 1], c = points[indices ? indices[j + 2] : j + 2]
      if (!a.z || !b.z || !c.z) continue
      // Back-face culling in screen space (the canvas Y axis points down).
      if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) >= -0.001) continue
      let light = 1
      if (lit && normal) {
        const n = this.normal.fromBufferAttribute(normal, ia).applyNormalMatrix(this.normalMatrix)
        const key = Math.max(0, -0.26 * n.x + 0.86 * n.y + 0.43 * n.z)
        const rim = Math.max(0, 0.54 * n.x + 0.45 * n.y - 0.72 * n.z)
        light = 0.53 + 0.52 * key + 0.32 * rim + glow
      }
      this.surface.triangle(a, b, c, rgba(rgb, light), material.opacity, map)
    }
  }
}
