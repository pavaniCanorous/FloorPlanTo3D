import { ThreeEvent } from '@react-three/fiber'
import type { SceneElement } from '../types'

interface Props {
  el: SceneElement
  scale: number
  wallHeight: number
  onClick?: (e: ThreeEvent<MouseEvent>, id: string) => void
  allWalls?: SceneElement[]
}

function trimWallEnds(
  bbox: SceneElement['bbox'],
  allWalls: SceneElement[],
): { x1: number; y1: number; x2: number; y2: number } {
  let { x1, y1, x2, y2 } = bbox

  // Average wall thickness in pixels
  const thicknesses = allWalls.map((w) =>
    Math.min(Math.abs(w.bbox.x2 - w.bbox.x1), Math.abs(w.bbox.y2 - w.bbox.y1)),
  ).filter((t) => t > 0)
  const wallThickPx = thicknesses.length > 0
    ? thicknesses.reduce((a, b) => a + b) / thicknesses.length
    : 0

  if (wallThickPx === 0) return { x1, y1, x2, y2 }

  const isHoriz = Math.abs(x2 - x1) >= Math.abs(y2 - y1)
  const thisCenterX = (x1 + x2) / 2
  const thisCenterY = (y1 + y2) / 2

  for (const other of allWalls) {
    if (other.bbox === bbox) continue
    const ox1 = other.bbox.x1, ox2 = other.bbox.x2
    const oy1 = other.bbox.y1, oy2 = other.bbox.y2
    const otherCenterX = (ox1 + ox2) / 2
    const otherCenterY = (oy1 + oy2) / 2

    if (isHoriz) {
      // This wall runs along X — check left (x1) and right (x2) ends against perpendicular walls
      if (
        Math.abs(otherCenterX - x1) < wallThickPx * 1.5 &&
        Math.abs(otherCenterY - thisCenterY) > wallThickPx
      ) {
        x1 = bbox.x1 + wallThickPx * 0.5
      }
      if (
        Math.abs(otherCenterX - x2) < wallThickPx * 1.5 &&
        Math.abs(otherCenterY - thisCenterY) > wallThickPx
      ) {
        x2 = bbox.x2 - wallThickPx * 0.5
      }
    } else {
      // This wall runs along Y — check top (y1) and bottom (y2) ends against horizontal walls
      if (
        Math.abs(otherCenterY - y1) < wallThickPx * 1.5 &&
        Math.abs(otherCenterX - thisCenterX) > wallThickPx
      ) {
        y1 = bbox.y1 + wallThickPx * 0.5
      }
      if (
        Math.abs(otherCenterY - y2) < wallThickPx * 1.5 &&
        Math.abs(otherCenterX - thisCenterX) > wallThickPx
      ) {
        y2 = bbox.y2 - wallThickPx * 0.5
      }
    }
  }

  return { x1, y1, x2, y2 }
}

/** Convert image bbox → Three.js position + size
 *  image X (right)  → 3D X (right)   — keeps left/right orientation
 *  image Y (down)   → 3D Z (forward) — keeps top/bottom orientation
 *  height           → 3D Y (up)
 */
function bboxToBox(
  bbox: SceneElement['bbox'],
  scale: number,
  wallHeight: number,
  allWalls?: SceneElement[],
) {
  const trimmed = allWalls ? trimWallEnds(bbox, allWalls) : bbox
  const { x1, y1, x2, y2 } = trimmed
  const xDiff = Math.abs(x2 - x1)
  const yDiff = Math.abs(y2 - y1)
  const xCenter = x1 + xDiff / 2
  const yCenter = y1 + yDiff / 2
  return {
    position: [xCenter * scale, wallHeight / 2, yCenter * scale] as [number, number, number],
    size:     [xDiff * scale, wallHeight, yDiff * scale] as [number, number, number],
  }
}

export function WallMesh({ el, scale, wallHeight, onClick, allWalls }: Props) {
  const { position, size } = bboxToBox(el.bbox, scale, wallHeight, allWalls)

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
