import { ThreeEvent } from '@react-three/fiber'
import type { SceneElement } from '../types'

interface Props {
  el: SceneElement
  scale: number
  wallHeight: number
  onClick?: (e: ThreeEvent<MouseEvent>, id: string) => void
}

/** Convert image bbox → Three.js position + size
 *  image X (right)  → 3D X (right)   — keeps left/right orientation
 *  image Y (down)   → 3D Z (forward) — keeps top/bottom orientation
 *  height           → 3D Y (up)
 */
function bboxToBox(bbox: SceneElement['bbox'], scale: number, wallHeight: number) {
  const { x1, y1, x2, y2 } = bbox
  const xDiff = Math.abs(x2 - x1)
  const yDiff = Math.abs(y2 - y1)
  const xCenter = x1 + xDiff / 2
  const yCenter = y1 + yDiff / 2
  return {
    position: [xCenter * scale, wallHeight / 2, yCenter * scale] as [number, number, number],
    size:     [xDiff * scale, wallHeight, yDiff * scale] as [number, number, number],
  }
}

export function WallMesh({ el, scale, wallHeight, onClick }: Props) {
  const { position, size } = bboxToBox(el.bbox, scale, wallHeight)

  const opacity = el.type === 'window' ? 0.45 : el.type === 'door' ? 0.75 : 1
  const transparent = el.type !== 'wall'

  return (
    <mesh
      position={position}
      castShadow
      receiveShadow
      onClick={onClick ? (e) => { e.stopPropagation(); onClick(e, el.id) } : undefined}
    >
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={el.color}
        transparent={transparent}
        opacity={opacity}
        roughness={el.type === 'wall' ? 0.8 : 0.4}
        metalness={0}
      />
    </mesh>
  )
}
