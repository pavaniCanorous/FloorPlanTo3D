import type { ThreeEvent } from '@react-three/fiber'
import type { FurnitureItem, FurnitureType } from '../types'

export const FURNITURE_CATALOG: Record<FurnitureType, { label: string; emoji: string }> = {
  chair:    { label: 'Chair',    emoji: '🪑' },
  table:    { label: 'Table',    emoji: '🪵' },
  sofa:     { label: 'Sofa',     emoji: '🛋️' },
  bed:      { label: 'Bed',      emoji: '🛏️' },
  wardrobe: { label: 'Wardrobe', emoji: '🗄️' },
  plant:    { label: 'Plant',    emoji: '🪴' },
}

// Selection ring radius per furniture type (matches approx. footprint)
const RING_R: Record<FurnitureType, number> = {
  chair: 0.45, table: 0.90, sofa: 1.45, bed: 1.45, wardrobe: 0.85, plant: 0.38,
}

interface Props {
  item: FurnitureItem
  onRightClick?: (id: string) => void
  isSelected?: boolean
  onPointerDown?: (e: ThreeEvent<PointerEvent>, id: string) => void
}

// ── Helpers ───────────────────────────────────────────────────────────────

function B({
  p, s, c, r = 0.75,
}: {
  p: [number, number, number]
  s: [number, number, number]
  c: string
  r?: number
}) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={r} />
    </mesh>
  )
}

// ── Chair ─────────────────────────────────────────────────────────────────

function ChairMesh() {
  const wood = '#9C7A3C'
  const dark = '#6B5020'
  const legs: [number, number, number][] = [
    [-0.19, 0.225, -0.19], [-0.19, 0.225, 0.19],
    [ 0.19, 0.225, -0.19], [ 0.19, 0.225,  0.19],
  ]
  return (
    <>
      {legs.map((p, i) => <B key={i} p={p} s={[0.04, 0.45, 0.04]} c={dark} />)}
      <B p={[0, 0.48, 0]}    s={[0.50, 0.06, 0.50]} c={wood} />
      <B p={[0, 0.77, -0.22]} s={[0.50, 0.56, 0.06]} c={wood} />
      <B p={[0, 0.52, 0]}    s={[0.44, 0.04, 0.42]} c='#C8A878' r={0.95} />
    </>
  )
}

// ── Table ─────────────────────────────────────────────────────────────────

function TableMesh() {
  const top = '#C8A45A'
  const leg = '#A07840'
  const legs: [number, number, number][] = [
    [-0.52, 0.365, -0.32], [-0.52, 0.365, 0.32],
    [ 0.52, 0.365, -0.32], [ 0.52, 0.365, 0.32],
  ]
  return (
    <>
      {legs.map((p, i) => <B key={i} p={p} s={[0.07, 0.73, 0.07]} c={leg} />)}
      <B p={[0, 0.75, 0]} s={[1.2, 0.06, 0.75]} c={top} r={0.4} />
    </>
  )
}

// ── Sofa ──────────────────────────────────────────────────────────────────

function SofaMesh() {
  const fabric = '#4A7C8C'
  const frame  = '#2A5060'
  return (
    <>
      <B p={[0, 0.10, 0]}         s={[2.15, 0.20, 0.95]} c={frame} />
      <B p={[0, 0.33, 0.05]}      s={[1.73, 0.26, 0.72]} c={fabric} r={0.95} />
      <B p={[0, 0.72, -0.32]}     s={[1.73, 0.58, 0.20]} c={fabric} r={0.95} />
      <B p={[-0.965, 0.38, 0.05]} s={[0.20, 0.36, 0.72]} c={fabric} />
      <B p={[ 0.965, 0.38, 0.05]} s={[0.20, 0.36, 0.72]} c={fabric} />
      <B p={[-0.43, 0.47, 0.05]}  s={[0.78, 0.06, 0.65]} c='#5A9CAC' r={0.98} />
      <B p={[ 0.43, 0.47, 0.05]}  s={[0.78, 0.06, 0.65]} c='#5A9CAC' r={0.98} />
    </>
  )
}

// ── Bed ───────────────────────────────────────────────────────────────────

function BedMesh() {
  const wood     = '#8B6430'
  const mattress = '#F0ECE0'
  const blanket  = '#7A9AC0'
  const pillow   = '#FDFBF7'
  return (
    <>
      <B p={[0, 0.10, 0]}         s={[1.75, 0.20, 2.15]} c={wood} />
      <B p={[0, 0.38, 0]}         s={[1.55, 0.26, 1.90]} c={mattress} r={0.95} />
      <B p={[0, 0.62, -0.975]}    s={[1.65, 0.65, 0.12]} c={wood} />
      <B p={[0, 0.42,  0.975]}    s={[1.65, 0.22, 0.10]} c={wood} />
      <B p={[0, 0.53, 0.32]}      s={[1.50, 0.08, 1.10]} c={blanket} r={0.98} />
      <B p={[-0.38, 0.55, -0.68]} s={[0.62, 0.12, 0.40]} c={pillow} r={0.98} />
      <B p={[ 0.38, 0.55, -0.68]} s={[0.62, 0.12, 0.40]} c={pillow} r={0.98} />
    </>
  )
}

// ── Wardrobe ──────────────────────────────────────────────────────────────

function WardrobeMesh() {
  const body   = '#5C3D1E'
  const door   = '#7A5230'
  const handle = '#C8A050'
  return (
    <>
      <B p={[0, 1.05, 0]}        s={[1.30, 2.10, 0.65]} c={body} />
      <B p={[-0.31, 1.0, 0.345]} s={[0.63, 1.90, 0.04]} c={door} r={0.4} />
      <B p={[ 0.31, 1.0, 0.345]} s={[0.63, 1.90, 0.04]} c={door} r={0.4} />
      <B p={[-0.03, 1.0, 0.37]}  s={[0.04, 0.15, 0.04]} c={handle} r={0.2} />
      <B p={[ 0.03, 1.0, 0.37]}  s={[0.04, 0.15, 0.04]} c={handle} r={0.2} />
      <B p={[0, 2.16, 0]}        s={[1.38, 0.10, 0.68]} c={body} />
    </>
  )
}

// ── Plant ─────────────────────────────────────────────────────────────────

function PlantMesh() {
  return (
    <>
      <mesh position={[0, 0.17, 0]} castShadow>
        <cylinderGeometry args={[0.13, 0.17, 0.34, 12]} />
        <meshStandardMaterial color='#C1440E' roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.355, 0]}>
        <cylinderGeometry args={[0.13, 0.13, 0.03, 8]} />
        <meshStandardMaterial color='#2A1A08' roughness={1.0} />
      </mesh>
      <mesh position={[0, 0.80, 0]} castShadow scale={[1, 0.85, 1]}>
        <sphereGeometry args={[0.38, 10, 8]} />
        <meshStandardMaterial color='#2D7A3A' roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.12, 0]} castShadow scale={[1, 0.80, 1]}>
        <sphereGeometry args={[0.22, 8, 6]} />
        <meshStandardMaterial color='#3A9A4A' roughness={0.9} />
      </mesh>
    </>
  )
}

// ── Main component ────────────────────────────────────────────────────────

export function FurnitureMesh({ item, onRightClick, isSelected, onPointerDown }: Props) {
  const [px, , pz] = item.position

  const handleContext = onRightClick
    ? (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onRightClick(item.id) }
    : undefined

  const handlePointerDown = onPointerDown
    ? (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); onPointerDown(e, item.id) }
    : undefined

  // Stop click from bubbling to the floor plane (which would deselect via handleFloorClick)
  const handleClick = onPointerDown
    ? (e: ThreeEvent<MouseEvent>) => e.stopPropagation()
    : undefined

  const r = RING_R[item.type]

  return (
    <group
      position={[px, 0, pz]}
      rotation={[0, item.rotation, 0]}
      onContextMenu={handleContext}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
    >
      {/* Selection ring — gold halo on the floor */}
      {isSelected && (
        <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[r - 0.13, r, 48]} />
          <meshBasicMaterial color="#FFD700" transparent opacity={0.82} depthWrite={false} />
        </mesh>
      )}

      {item.type === 'chair'    && <ChairMesh />}
      {item.type === 'table'    && <TableMesh />}
      {item.type === 'sofa'     && <SofaMesh />}
      {item.type === 'bed'      && <BedMesh />}
      {item.type === 'wardrobe' && <WardrobeMesh />}
      {item.type === 'plant'    && <PlantMesh />}
    </group>
  )
}
