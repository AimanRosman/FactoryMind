import { Vector3 } from 'three'

// After projection z is reciprocal camera distance, so it interpolates linearly
// across a screen-space triangle. The largest z wins at each pixel.
export class Vertex extends Vector3 {
  u = 0
  v = 0
}

export type TexturePixels = { width: number; height: number; pixels: Uint32Array }

export class RasterSurface {
  readonly image: ImageData
  private readonly pixels: Uint32Array
  private readonly depth: Float32Array

  constructor(width: number, height: number) {
    this.image = new ImageData(width, height)
    this.pixels = new Uint32Array(this.image.data.buffer)
    this.depth = new Float32Array(width * height)
  }

  clear() {
    this.pixels.fill(0)
    this.depth.fill(0)
  }

  line(a: Vertex, b: Vertex, color: number) {
    const { width, height } = this.image
    const steps = Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)))
    if (!steps || steps > 8 * (width + height)) return
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const x = Math.floor(a.x + t * (b.x - a.x))
      const y = Math.floor(a.y + t * (b.y - a.y))
      if (x < 0 || x >= width || y < 0 || y >= height) continue
      const index = y * width + x
      const z = a.z + t * (b.z - a.z)
      if (z > this.depth[index]) {
        this.depth[index] = z
        this.pixels[index] = color
      }
    }
  }

  // Fill horizontal spans between the long edge and each of the short edges.
  triangle(a: Vertex, b: Vertex, c: Vertex, color: number, opacity: number, map?: TexturePixels) {
    if (a.y > b.y) [a, b] = [b, a]
    if (b.y > c.y) [b, c] = [c, b]
    if (a.y > b.y) [a, b] = [b, a]
    const { width, height } = this.image
    const y0 = Math.max(0, Math.ceil(a.y - 0.5))
    const y1 = Math.min(height, Math.ceil(c.y - 0.5))
    if (y0 >= y1) return

    const bx = b.x - a.x, by = b.y - a.y
    const cx = c.x - a.x, cy = c.y - a.y
    const invArea = 1 / (bx * cy - by * cx)
    const dzdx = ((b.z - a.z) * cy - (c.z - a.z) * by) * invArea
    const dzdy = ((c.z - a.z) * bx - (b.z - a.z) * cx) * invArea
    const longSlope = cx / cy
    const upperSlope = by ? bx / by : 0
    const lowerSlope = c.y > b.y ? (c.x - b.x) / (c.y - b.y) : 0
    const { depth, pixels } = this
    for (let y = y0; y < y1; y++) {
      const dy = y + 0.5 - a.y
      const left = a.x + dy * longSlope
      const right = dy < by ? a.x + dy * upperSlope : b.x + (dy - by) * lowerSlope
      const start = Math.max(0, Math.ceil(Math.min(left, right) - 0.5))
      const end = Math.min(width, Math.ceil(Math.max(left, right) - 0.5))
      let z = a.z + dzdy * dy + dzdx * (start + 0.5 - a.x)
      let index = y * width + start
      for (let x = start; x < end; x++, index++, z += dzdx) {
        if (z <= depth[index]) continue
        if (opacity < 1) {
          // Translucent inspection beam and station highlights draw last.
          const base = pixels[index]
          const rb = (((base & 0xff00ff) * (1 - opacity) + (color & 0xff00ff) * opacity) & 0xff00ff)
          const g = (((base & 0xff00) * (1 - opacity) + (color & 0xff00) * opacity) & 0xff00)
          pixels[index] = 0xff000000 | rb | g
        } else if (map) {
          const dx = x + 0.5 - a.x
          const wb = (dx * cy - dy * cx) * invArea * b.z / z
          const wc = (dy * bx - dx * by) * invArea * c.z / z
          const u = a.u + (b.u - a.u) * wb + (c.u - a.u) * wc
          const v = a.v + (b.v - a.v) * wb + (c.v - a.v) * wc
          pixels[index] = map.pixels[Math.floor(v * map.height) * map.width + Math.floor(u * map.width)] ?? color
          depth[index] = z
        } else {
          pixels[index] = color
          depth[index] = z
        }
      }
    }
  }
}
