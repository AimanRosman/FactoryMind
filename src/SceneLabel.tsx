import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'

export interface SceneLabelProps {
  position: [number, number, number]
  text: string
  color?: string
  active?: boolean
  compactText?: string
}

/** A renderer-owned label: no separate React roots or DOM portals to tear down. */
export function SceneLabel({ position, text, color = '#78c59f', active = false, compactText }: SceneLabelProps) {
  const width = useThree(state => state.size.width)
  const compact = width < 500
  const displayedText = compact && compactText ? compactText : text
  const label = useMemo(() => {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) return null

    const font = '600 48px Arial, sans-serif'
    context.font = font
    canvas.width = Math.max(128, Math.ceil(context.measureText(displayedText).width + 100))
    canvas.height = 96
    context.font = font
    context.textBaseline = 'middle'

    context.beginPath()
    if (typeof context.roundRect === 'function') context.roundRect(2, 2, canvas.width - 4, canvas.height - 4, 14)
    else context.rect(2, 2, canvas.width - 4, canvas.height - 4)
    context.fillStyle = active ? 'rgba(58, 48, 40, 0.97)' : 'rgba(24, 30, 33, 0.94)'
    context.fill()
    context.lineWidth = 3
    context.strokeStyle = active ? '#b37950' : '#4b5356'
    context.stroke()

    context.fillStyle = active ? '#ffe0ca' : '#edf0ed'
    context.fillText(displayedText, 24, 49)
    context.beginPath()
    context.arc(canvas.width - 31, 48, 10, 0, Math.PI * 2)
    context.fillStyle = color
    context.fill()

    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.minFilter = THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.generateMipmaps = false
    return { texture, aspect: canvas.width / canvas.height }
  }, [displayedText, color, active])

  useEffect(() => () => label?.texture.dispose(), [label])
  if (!label) return null
  // The camera backs away on narrow screens. Keep the short station tags legible.
  const height = compact && compactText ? Math.min(1.25, 300 / Math.max(1, width)) : 0.46
  return <sprite position={position} scale={[height * label.aspect, height, 1]} renderOrder={1000} raycast={() => {}}>
    <spriteMaterial map={label.texture} transparent depthTest={false} depthWrite={false} toneMapped={false} />
  </sprite>
}

export default SceneLabel
