import { useMemo } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { ThreeEvent } from '@react-three/fiber'
import type { FurnitureItem, FurnitureType } from '../types'

export const FURNITURE_CATALOG: Record<FurnitureType, { label: string; emoji: string }> = {
  chair:       { label: 'Chair',        emoji: '🪑' },
  table:       { label: 'Dining Table', emoji: '🪵' },
  sofa:        { label: 'Sofa',         emoji: '🛋️' },
  bed:         { label: 'Bed',          emoji: '🛏️' },
  wardrobe:    { label: 'Wardrobe',     emoji: '🗄️' },
  plant:       { label: 'Plant',        emoji: '🪴' },
  curtain:     { label: 'Curtain',      emoji: '🪟' },
  tv:          { label: 'TV & Stand',   emoji: '📺' },
  bookshelf:   { label: 'Bookshelf',    emoji: '📚' },
  coffeetable: { label: 'Coffee Table', emoji: '☕' },
  lamp:        { label: 'Floor Lamp',   emoji: '💡' },
  rug:         { label: 'Area Rug',     emoji: '🪆' },
  desk:        { label: 'Desk',         emoji: '🖥️' },
}

const RING_R: Record<FurnitureType, number> = {
  chair: 0.50, table: 1.00, sofa: 1.50, bed: 1.50,
  wardrobe: 0.90, plant: 0.40, curtain: 1.20, tv: 0.70,
  bookshelf: 0.95, coffeetable: 0.80, lamp: 0.35, rug: 1.80, desk: 1.10,
}

interface Props {
  item: FurnitureItem
  onRightClick?: (id: string) => void
  isSelected?: boolean
  onPointerDown?: (e: ThreeEvent<PointerEvent>, id: string) => void
}

// ── Texture generators ─────────────────────────────────────────────────────

function makeFabricTex(h: number, s: number, l: number): THREE.CanvasTexture {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  ctx.fillStyle = `hsl(${h},${s}%,${l}%)`
  ctx.fillRect(0, 0, S, S)
  // Weave cross-hatch
  for (let i = 0; i < S; i += 3) {
    ctx.fillStyle = `hsla(${h},${s}%,${l + 6}%,0.35)`
    ctx.fillRect(i, 0, 1.5, S)
    ctx.fillStyle = `hsla(${h},${s}%,${l - 4}%,0.25)`
    ctx.fillRect(0, i, S, 1.5)
  }
  // Subtle noise
  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * S, y = Math.random() * S
    ctx.fillStyle = `hsla(0,0%,${Math.random() > 0.5 ? 100 : 0}%,0.04)`
    ctx.fillRect(x, y, 1, 1)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(5, 5)
  return tex
}

function makeWoodTex(r: number, g: number, b: number): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  ctx.fillStyle = `rgb(${r},${g},${b})`
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 60; i++) {
    const y = (Math.random() * S * 1.4) - S * 0.2
    const freq = 0.8 + Math.random() * 0.4
    ctx.strokeStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.09})`
    ctx.lineWidth = 0.5 + Math.random() * 2
    ctx.beginPath()
    ctx.moveTo(0, y)
    for (let x = 0; x < S; x += 4) {
      ctx.lineTo(x, y + Math.sin(x * freq * 0.04) * 6 + (Math.random() - 0.5) * 3)
    }
    ctx.stroke()
  }
  // plank seams
  for (let i = 0; i < 4; i++) {
    const y = (i / 4) * S
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.fillRect(0, y, S, 2)
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    ctx.fillRect(0, y + 2, S, 1)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(2, 2)
  return tex
}

function makeMarbleTex(): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#e8e4df'
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 12; i++) {
    const x0 = Math.random() * S, y0 = Math.random() * S
    const angle = Math.random() * Math.PI
    ctx.strokeStyle = `rgba(160,150,140,${0.15 + Math.random() * 0.25})`
    ctx.lineWidth = 0.5 + Math.random() * 2
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    for (let t = 0; t < 200; t++) {
      ctx.lineTo(
        x0 + Math.cos(angle + t * 0.05) * t * 3,
        y0 + Math.sin(angle + t * 0.05) * t * 3,
      )
    }
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 1)
  return tex
}

function makeRugTex(): THREE.CanvasTexture {
  const S = 512
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#8B3A3A'
  ctx.fillRect(0, 0, S, S)
  // Border
  ctx.strokeStyle = '#C8A060'
  ctx.lineWidth = 18
  ctx.strokeRect(20, 20, S - 40, S - 40)
  ctx.lineWidth = 6
  ctx.strokeRect(32, 32, S - 64, S - 64)
  // Geometric diamond pattern
  ctx.strokeStyle = '#C8A060'
  ctx.lineWidth = 2
  const step = 48
  for (let x = 48; x < S - 48; x += step) {
    for (let y = 48; y < S - 48; y += step) {
      ctx.beginPath()
      ctx.moveTo(x, y - 16); ctx.lineTo(x + 16, y)
      ctx.lineTo(x, y + 16); ctx.lineTo(x - 16, y)
      ctx.closePath(); ctx.stroke()
      ctx.fillStyle = '#A04040'
      ctx.fill()
    }
  }
  // Center medallion
  ctx.beginPath()
  ctx.arc(S / 2, S / 2, 60, 0, Math.PI * 2)
  ctx.strokeStyle = '#C8A060'; ctx.lineWidth = 3; ctx.stroke()
  ctx.beginPath()
  ctx.arc(S / 2, S / 2, 40, 0, Math.PI * 2)
  ctx.fillStyle = '#702020'; ctx.fill()
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 1)
  return tex
}

// ── Shared material helpers ────────────────────────────────────────────────

function WoodMat({ color = '#9C7A3C', roughness = 0.4 }: { color?: string; roughness?: number }) {
  return <meshPhysicalMaterial color={color} roughness={roughness} metalness={0.0} clearcoat={0.22} clearcoatRoughness={0.30} envMapIntensity={1.0} />
}

function MetalMat({ color = '#A0A0A0', roughness = 0.25 }: { color?: string; roughness?: number }) {
  return <meshPhysicalMaterial color={color} roughness={roughness} metalness={0.92} reflectivity={1.0} envMapIntensity={2.5} />
}

// ── Physically-based materials ──────────────────────────────────────────────

/** Velvet / upholstery — sheen gives the characteristic fabric glow */
function FabricPhy({
  map, color, roughness = 0.95, sheenColor = '#9A7040',
}: {
  map?: THREE.CanvasTexture; color?: string; roughness?: number; sheenColor?: string
}) {
  return (
    <meshPhysicalMaterial
      {...(map   ? { map }   : {})}
      {...(color ? { color } : {})}
      roughness={roughness}
      metalness={0}
      sheen={1.0}
      sheenRoughness={0.72}
      sheenColor={sheenColor}
      envMapIntensity={0.7}
    />
  )
}

/** Lacquered / polished wood — clear-coat gives a glossy protective finish */
function ClearcoatWood({
  map, color = '#9C7A3C', roughness = 0.14,
}: {
  map?: THREE.CanvasTexture; color?: string; roughness?: number
}) {
  return (
    <meshPhysicalMaterial
      {...(map ? { map } : {})}
      color={map ? undefined : color}
      roughness={roughness}
      metalness={0}
      clearcoat={0.85}
      clearcoatRoughness={0.06}
      envMapIntensity={1.6}
      reflectivity={0.6}
    />
  )
}

/** Glass / crystal — transmission makes it see-through like real glass */
function GlassMat({ color = '#C8E8E0' }: { color?: string }) {
  return (
    <meshPhysicalMaterial
      color={color}
      roughness={0.02}
      metalness={0.0}
      transmission={0.92}
      ior={1.52}
      thickness={0.12}
      envMapIntensity={3.0}
      transparent
      opacity={0.65}
    />
  )
}

// Box shorthand
function B({
  p, s, children,
}: {
  p: [number, number, number]
  s: [number, number, number]
  children: React.ReactNode
}) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <boxGeometry args={s} />
      {children}
    </mesh>
  )
}

// Rounded box — for cushions, pillows, padded surfaces
function RBox({
  p, s, r = 0.05, rot, children,
}: {
  p: [number, number, number]
  s: [number, number, number]
  r?: number
  rot?: [number, number, number]
  children: React.ReactNode
}) {
  const geom = useMemo(
    () => new RoundedBoxGeometry(s[0], s[1], s[2], 4, r),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s[0], s[1], s[2], r],
  )
  return (
    <mesh position={p} rotation={rot} geometry={geom} castShadow receiveShadow>
      {children}
    </mesh>
  )
}

// Cylinder shorthand
function Cyl({
  p, args, children,
}: {
  p: [number, number, number]
  args: [number, number, number, number]
  children: React.ReactNode
}) {
  return (
    <mesh position={p} castShadow>
      <cylinderGeometry args={args} />
      {children}
    </mesh>
  )
}

// Turned wooden leg — uses LatheGeometry for a realistic, hand-crafted look
function TurnedLeg({
  p, h = 0.72, color = '#6B4A1E', segments = 10,
}: {
  p: [number, number, number]; h?: number; color?: string; segments?: number
}) {
  const points = useMemo(() => {
    const pts: THREE.Vector2[] = []
    const n = 28
    for (let i = 0; i <= n; i++) {
      const t = i / n   // 0=bottom, 1=top
      let r: number
      if      (t < 0.06) r = 0.026 + (1 - t / 0.06) * 0.010   // foot flare
      else if (t < 0.18) r = 0.026 - (t - 0.06) / 0.12 * 0.008 // taper in
      else if (t < 0.36) r = 0.018 + Math.sin((t - 0.18) / 0.18 * Math.PI) * 0.014 // lower bulge
      else if (t < 0.52) r = 0.018 - (t - 0.36) / 0.16 * 0.004 // taper
      else if (t < 0.68) r = 0.014 + Math.sin((t - 0.52) / 0.16 * Math.PI) * 0.010 // upper bulge
      else if (t < 0.84) r = 0.014 - (t - 0.68) / 0.16 * 0.004 // neck
      else                r = 0.010 + (t - 0.84) / 0.16 * 0.018 // top collar
      pts.push(new THREE.Vector2(r, t * h))
    }
    return pts
  }, [h])
  return (
    <mesh position={[p[0], p[1], p[2]]} castShadow>
      <latheGeometry args={[points, segments]} />
      <meshStandardMaterial color={color} roughness={0.28} metalness={0} envMapIntensity={0.5} />
    </mesh>
  )
}

// ── Chair ─────────────────────────────────────────────────────────────────

function ChairMesh() {
  const fabricTex = useMemo(() => makeFabricTex(28, 62, 40), [])
  const woodColor = '#7A5228'
  const legH = 0.44
  const legPos: [number, number, number][] = [
    [-0.20, 0, -0.20], [-0.20, 0, 0.20], [0.20, 0, -0.20], [0.20, 0, 0.20],
  ]
  return (
    <>
      {/* Turned wood legs */}
      {legPos.map((p, i) => <TurnedLeg key={i} p={p} h={legH} color={woodColor} />)}
      {/* Seat frame — RoundedBox */}
      <RBox p={[0, legH + 0.025, 0]} s={[0.48, 0.05, 0.48]} r={0.02}>
        <ClearcoatWood color={woodColor} roughness={0.35} />
      </RBox>
      {/* Seat cushion — rounded + velvet sheen */}
      <RBox p={[0, legH + 0.082, 0]} s={[0.44, 0.09, 0.44]} r={0.035}>
        <FabricPhy map={fabricTex} sheenColor="#C08040" />
      </RBox>
      {/* Curved back uprights — TubeGeometry along bent path */}
      {[-0.19, 0.19].map((bx, i) => {
        const upCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(bx, legH + 0.06, -0.21),
          new THREE.Vector3(bx, legH + 0.45, -0.20),
          new THREE.Vector3(bx, legH + 0.72, -0.14),
          new THREE.Vector3(bx, legH + 0.82, -0.08),
        ])
        const upGeom = new THREE.TubeGeometry(upCurve, 16, 0.018, 8, false)
        return (
          <mesh key={i} geometry={upGeom} castShadow>
            <meshStandardMaterial color={woodColor} roughness={0.28} envMapIntensity={0.5} />
          </mesh>
        )
      })}
      {/* Top rail — horizontal curved bar */}
      {(() => {
        const railCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.21, legH + 0.82, -0.08),
          new THREE.Vector3( 0.00, legH + 0.86, -0.07),
          new THREE.Vector3( 0.21, legH + 0.82, -0.08),
        ])
        const railGeom = new THREE.TubeGeometry(railCurve, 16, 0.018, 8, false)
        return (
          <mesh geometry={railGeom} castShadow>
            <meshStandardMaterial color={woodColor} roughness={0.28} envMapIntensity={0.5} />
          </mesh>
        )
      })()}
      {/* Back cushion — rounded + velvet */}
      <RBox p={[0, legH + 0.46, -0.18]} s={[0.36, 0.58, 0.07]} r={0.04}>
        <FabricPhy map={fabricTex} sheenColor="#C08040" />
      </RBox>
    </>
  )
}

// ── Dining Table ──────────────────────────────────────────────────────────

function TableMesh() {
  const woodTex = useMemo(() => makeWoodTex(155, 105, 60), [])
  const legColor = '#5C3A12'
  const legH = 0.72
  const legPos: [number, number, number][] = [
    [-0.54, 0, -0.32], [-0.54, 0, 0.32], [0.54, 0, -0.32], [0.54, 0, 0.32],
  ]
  return (
    <>
      {legPos.map((p, i) => <TurnedLeg key={i} p={p} h={legH} color={legColor} />)}
      {/* Apron */}
      <B p={[0, legH - 0.04, 0]} s={[1.14, 0.055, 0.68]}><WoodMat color={legColor} roughness={0.45} /></B>
      {/* Tabletop — lacquered RoundedBox, clearcoat polished wood */}
      <RBox p={[0, legH + 0.035, 0]} s={[1.30, 0.06, 0.82]} r={0.02}>
        <ClearcoatWood map={woodTex} roughness={0.14} />
      </RBox>
    </>
  )
}

// ── Sofa ──────────────────────────────────────────────────────────────────

/** Curved armrest built with TubeGeometry along a CatmullRomCurve3 path.
 *  This is what separates real sofa geometry from box primitives. */
function SofaArmCurved({ x, flip, fabricTex }: { x: number; flip: number; fabricTex: THREE.CanvasTexture }) {
  const geom = useMemo(() => {
    // C-shaped curve: bottom-front → rises → arcs over top → descends to bottom-back
    const pts = [
      new THREE.Vector3(0, 0.14, 0.40),
      new THREE.Vector3(0, 0.32, 0.44),
      new THREE.Vector3(0, 0.60, 0.40),
      new THREE.Vector3(0, 0.76, 0.18),
      new THREE.Vector3(0, 0.80, 0.00),
      new THREE.Vector3(0, 0.76, -0.18),
      new THREE.Vector3(0, 0.58, -0.38),
      new THREE.Vector3(0, 0.32, -0.42),
      new THREE.Vector3(0, 0.14, -0.38),
    ]
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5)
    // Oval cross-section: wider than tall, like a real padded arm
    return new THREE.TubeGeometry(curve, 32, 0.105, 10, false)
  }, [])

  return (
    // scale x to flatten tube from round → slightly oval (arm-shaped)
    <mesh position={[x, 0, 0]} scale={[flip * 1.35, 1.0, 1.0]} geometry={geom} castShadow receiveShadow>
      <FabricPhy map={fabricTex} sheenColor="#D4A860" />
    </mesh>
  )
}

function SofaMesh() {
  const fabricTex = useMemo(() => makeFabricTex(30, 38, 58), [])  // warm linen/camel
  const legColor = '#1C1C1C'
  const feet: [number, number, number][] = [
    [-0.86, 0, -0.34], [-0.86, 0, 0.34], [0.86, 0, -0.34], [0.86, 0, 0.34],
  ]
  return (
    <>
      {/* Tapered metal feet */}
      {feet.map((p, i) => (
        <mesh key={i} position={[p[0], p[1] + 0.06, p[2]]} castShadow>
          <cylinderGeometry args={[0.018, 0.026, 0.12, 8]} />
          <MetalMat color={legColor} roughness={0.2} />
        </mesh>
      ))}

      {/* Upholstered base platform */}
      <RBox p={[0, 0.14, 0]} s={[2.02, 0.14, 0.90]} r={0.04}>
        <FabricPhy map={fabricTex} sheenColor="#D4A860" />
      </RBox>

      {/* 3 seat cushions — deep rounded/puffy */}
      {[-0.64, 0, 0.64].map((x, i) => (
        <RBox key={i} p={[x, 0.32, 0.06]} s={[0.60, 0.22, 0.68]} r={0.08}>
          <FabricPhy map={fabricTex} sheenColor="#D4A860" />
        </RBox>
      ))}

      {/* 3 back cushions — tall rounded */}
      {[-0.64, 0, 0.64].map((x, i) => (
        <RBox key={i} p={[x, 0.68, -0.26]} s={[0.60, 0.48, 0.24]} r={0.09}>
          <FabricPhy map={fabricTex} sheenColor="#D4A860" />
        </RBox>
      ))}

      {/* ── CURVED ARMS — the key to realistic sofa geometry ─────────── */}
      <SofaArmCurved x={-1.00} flip={1}  fabricTex={fabricTex} />
      <SofaArmCurved x={ 1.00} flip={-1} fabricTex={fabricTex} />

      {/* 2 accent toss pillows — leaning against back cushions */}
      {[-0.36, 0.36].map((x, i) => (
        <RBox key={i} p={[x, 0.64, -0.14]} s={[0.40, 0.40, 0.12]} r={0.10}
          rot={[0.25, i === 0 ? 0.22 : -0.22, i === 0 ? -0.12 : 0.12]}>
          <FabricPhy
            color={i === 0 ? '#D4A850' : '#8B4030'}
            sheenColor={i === 0 ? '#E8C870' : '#C06048'}
          />
        </RBox>
      ))}
    </>
  )
}

// ── Bed ───────────────────────────────────────────────────────────────────

function BedMesh() {
  const mattressTex = useMemo(() => makeFabricTex(40, 12, 94), [])
  const duvetTex    = useMemo(() => makeFabricTex(220, 30, 82), [])
  const woodColor   = '#5C3A1E'  // walnut

  // 4 corner legs (h=0.22, so top of leg is at y=0.22)
  const legCorners: [number,number,number][] = [
    [-0.80, 0.11, -1.00], [-0.80, 0.11, 1.00],
    [ 0.80, 0.11, -1.00], [ 0.80, 0.11, 1.00],
  ]

  return (
    <>
      {/* 4 turned legs — CylinderGeometry 16 seg */}
      {legCorners.map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 0.22, 16]} />
          <ClearcoatWood color={woodColor} roughness={0.30} />
        </mesh>
      ))}

      {/* Bed frame — RoundedBox walnut, center y=0.22 */}
      <RBox p={[0, 0.22, 0]} s={[1.70, 0.12, 2.10]} r={0.03}>
        <ClearcoatWood color={woodColor} roughness={0.30} />
      </RBox>

      {/* Mattress — RoundedBox fabric, center y=0.44 */}
      <RBox p={[0, 0.44, 0]} s={[1.55, 0.22, 1.95]} r={0.04}>
        <FabricPhy map={mattressTex} roughness={0.95} sheenColor="#E0D0B0" />
      </RBox>

      {/* Headboard — RoundedBox tufted velvet */}
      <RBox p={[0, 0.70, -0.93]} s={[1.65, 0.70, 0.08]} r={0.03}>
        <meshPhysicalMaterial
          color='#4A2C58'
          roughness={0.88}
          sheen={1.0}
          sheenRoughness={0.65}
          sheenColor='#9060B0'
          envMapIntensity={0.6}
        />
      </RBox>

      {/* Headboard tufting — 3 cols × 4 rows of gold buttons */}
      {([-0.50, 0.00, 0.50] as number[]).flatMap((x, ix) =>
        ([0.40, 0.60, 0.80, 1.00] as number[]).map((y, iy) => (
          <mesh key={`${ix}-${iy}`} position={[x, y, -0.89]}>
            <sphereGeometry args={[0.04, 8, 6]} />
            <meshPhysicalMaterial color='#C8A030' roughness={0.08} metalness={0.95} envMapIntensity={3.0} />
          </mesh>
        ))
      )}

      {/* Footboard — RoundedBox walnut, z=+1.0 */}
      <RBox p={[0, 0.14, 1.00]} s={[1.65, 0.28, 0.07]} r={0.02}>
        <ClearcoatWood color={woodColor} roughness={0.30} />
      </RBox>

      {/* Blanket / duvet — puffy RoundedBox */}
      <RBox p={[0, 0.58, 0.28]} s={[1.40, 0.06, 1.30]} r={0.04}>
        <FabricPhy map={duvetTex} sheenColor="#B8C8E0" />
      </RBox>
      {/* Duvet fold-back at pillow end */}
      <RBox p={[0, 0.61, -0.38]} s={[1.38, 0.09, 0.18]} r={0.04}>
        <FabricPhy map={duvetTex} sheenColor="#B8C8E0" />
      </RBox>

      {/* Two pillows — RoundedBox linen */}
      {([-0.36, 0.36] as number[]).map((x, i) => (
        <RBox key={i} p={[x, 0.60, -0.70]} s={[0.55, 0.10, 0.38]} r={0.06}
          rot={[0, (i === 0 ? 1 : -1) * 0.03, 0]}>
          <FabricPhy color='#F8F4EE' roughness={0.88} sheenColor="#E0D8C8" />
        </RBox>
      ))}
    </>
  )
}

// ── Wardrobe ──────────────────────────────────────────────────────────────

function WardrobeMesh() {
  const woodTex = useMemo(() => makeWoodTex(95, 60, 30), [])
  const bodyColor = '#3A2010'
  const doorColor = '#4E2C14'
  return (
    <>
      {/* Body */}
      <mesh position={[0, 1.10, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.35, 2.20, 0.60]} />
        <meshStandardMaterial map={woodTex} roughness={0.35} />
      </mesh>
      {/* Crown molding */}
      <B p={[0, 2.23, 0]} s={[1.40, 0.08, 0.64]}><meshStandardMaterial color={bodyColor} roughness={0.4} /></B>
      <B p={[0, 2.20, 0.32]} s={[1.38, 0.06, 0.05]}><meshStandardMaterial color={bodyColor} roughness={0.35} /></B>
      {/* Plinth base */}
      <B p={[0, 0.05, 0]} s={[1.38, 0.10, 0.62]}><meshStandardMaterial color={bodyColor} roughness={0.4} /></B>
      {/* Door panels */}
      {[-0.33, 0.33].map((x, i) => (
        <group key={i}>
          <mesh position={[x, 1.10, 0.315]} castShadow receiveShadow>
            <boxGeometry args={[0.64, 2.00, 0.04]} />
            <meshStandardMaterial map={woodTex} roughness={0.28} />
          </mesh>
          {/* Raised panel inset */}
          <B p={[x, 1.22, 0.338]} s={[0.50, 0.78, 0.015]}>
            <meshStandardMaterial color={doorColor} roughness={0.30} />
          </B>
          <B p={[x, 0.52, 0.338]} s={[0.50, 0.68, 0.015]}>
            <meshStandardMaterial color={doorColor} roughness={0.30} />
          </B>
          {/* Handle */}
          <mesh position={[i === 0 ? x + 0.26 : x - 0.26, 1.05, 0.34]} castShadow>
            <boxGeometry args={[0.025, 0.18, 0.025]} />
            <MetalMat color='#C8A040' roughness={0.15} />
          </mesh>
        </group>
      ))}
      {/* Center divider */}
      <B p={[0, 1.10, 0.30]} s={[0.035, 2.02, 0.02]}>
        <meshStandardMaterial color={bodyColor} roughness={0.4} />
      </B>
    </>
  )
}

// ── Plant ─────────────────────────────────────────────────────────────────

function PlantMesh() {
  const dark = '#1C3010'
  const mid  = '#2D5018'
  const light = '#4A7828'
  return (
    <>
      {/* Pot — terra cotta with rim */}
      <mesh position={[0, 0.18, 0]} castShadow>
        <cylinderGeometry args={[0.155, 0.195, 0.36, 16]} />
        <meshStandardMaterial color='#B84020' roughness={0.82} />
      </mesh>
      {/* Pot rim */}
      <mesh position={[0, 0.37, 0]}>
        <torusGeometry args={[0.155, 0.018, 8, 20]} />
        <meshStandardMaterial color='#A03018' roughness={0.8} />
      </mesh>
      {/* Soil */}
      <mesh position={[0, 0.37, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.14, 16]} />
        <meshStandardMaterial color='#1A0E06' roughness={1.0} />
      </mesh>
      {/* Main stem */}
      <mesh position={[0, 0.72, 0]} castShadow>
        <cylinderGeometry args={[0.018, 0.025, 0.72, 8]} />
        <meshStandardMaterial color={dark} roughness={0.9} />
      </mesh>
      {/* Foliage clusters at different heights & angles */}
      {[
        { pos: [0, 0.90, 0] as [number,number,number], r: [0.3, 0, 0] as [number,number,number], s: 0.32, c: mid },
        { pos: [0.18, 1.12, 0.08] as [number,number,number], r: [0.4, 0.5, 0.2] as [number,number,number], s: 0.26, c: light },
        { pos: [-0.14, 1.20, -0.10] as [number,number,number], r: [0.5, -0.4, -0.2] as [number,number,number], s: 0.24, c: mid },
        { pos: [0.08, 1.38, -0.06] as [number,number,number], r: [-0.2, 0.3, 0.1] as [number,number,number], s: 0.20, c: light },
        { pos: [-0.10, 1.48, 0.12] as [number,number,number], r: [0.2, -0.6, 0.3] as [number,number,number], s: 0.18, c: mid },
        { pos: [0, 1.60, 0] as [number,number,number], r: [0, 0, 0] as [number,number,number], s: 0.16, c: light },
      ].map(({ pos, r, s, c }, i) => (
        <mesh key={i} position={pos} rotation={r as [number, number, number]} castShadow>
          <sphereGeometry args={[s, 10, 8]} />
          <meshStandardMaterial color={c} roughness={0.88} />
        </mesh>
      ))}
      {/* Large flat monstera-style leaves */}
      {[
        { a: 0.0, h: 1.05, d: 0.28 },
        { a: 1.8, h: 0.98, d: 0.24 },
        { a: 3.6, h: 1.14, d: 0.30 },
        { a: 5.1, h: 1.22, d: 0.22 },
      ].map(({ a, h, d }, i) => (
        <mesh key={i}
          position={[Math.sin(a) * d, h, Math.cos(a) * d]}
          rotation={[0.5 + Math.sin(a) * 0.3, a, 0.3]}
          scale={[1, 1.35, 0.12]}
          castShadow>
          <sphereGeometry args={[0.20, 8, 6]} />
          <meshStandardMaterial color={i % 2 === 0 ? mid : light} roughness={0.85} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  )
}

// ── Curtain ───────────────────────────────────────────────────────────────

function CurtainMesh() {
  const fabricTex = useMemo(() => makeFabricTex(0, 60, 60), [])
  const rodColor = '#A8906A'
  const panelW = 0.52
  const panelH = 2.40
  const pleatCount = 6
  const pleatDepth = 0.04
  return (
    <>
      {/* Curtain rod */}
      <mesh position={[0, panelH + 0.06, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.018, 0.018, 2.60, 12]} />
        <meshStandardMaterial color={rodColor} roughness={0.25} metalness={0.7} />
      </mesh>
      {/* Rod finials */}
      {[-1.32, 1.32].map((x, i) => (
        <mesh key={i} position={[x, panelH + 0.06, 0]} castShadow>
          <sphereGeometry args={[0.035, 10, 8]} />
          <meshStandardMaterial color={rodColor} roughness={0.2} metalness={0.8} />
        </mesh>
      ))}
      {/* Left curtain panel — pleated */}
      {Array.from({ length: pleatCount }).map((_, i) => {
        const x = -1.28 + (i / pleatCount) * panelW
        const zOff = i % 2 === 0 ? 0 : pleatDepth
        return (
          <mesh key={`l${i}`} position={[x + panelW / pleatCount / 2, panelH / 2, zOff]} castShadow receiveShadow>
            <boxGeometry args={[panelW / pleatCount, panelH, 0.01]} />
            <meshStandardMaterial map={fabricTex} roughness={0.95} side={THREE.DoubleSide} />
          </mesh>
        )
      })}
      {/* Right curtain panel — pleated */}
      {Array.from({ length: pleatCount }).map((_, i) => {
        const x = 0.78 + (i / pleatCount) * panelW
        const zOff = i % 2 === 0 ? 0 : pleatDepth
        return (
          <mesh key={`r${i}`} position={[x + panelW / pleatCount / 2, panelH / 2, zOff]} castShadow receiveShadow>
            <boxGeometry args={[panelW / pleatCount, panelH, 0.01]} />
            <meshStandardMaterial map={fabricTex} roughness={0.95} side={THREE.DoubleSide} />
          </mesh>
        )
      })}
    </>
  )
}

// ── TV & Stand ────────────────────────────────────────────────────────────

function TvMesh() {
  return (
    <>
      {/* TV stand base */}
      <mesh position={[0, 0.025, 0]}>
        <boxGeometry args={[0.50, 0.05, 0.28]} />
        <MetalMat color='#2A2A2A' roughness={0.3} />
      </mesh>
      {/* Stand neck */}
      <mesh position={[0, 0.22, 0]}>
        <boxGeometry args={[0.06, 0.38, 0.06]} />
        <MetalMat color='#252525' roughness={0.3} />
      </mesh>
      {/* Back of screen + frame */}
      <mesh position={[0, 0.64, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.32, 0.76, 0.048]} />
        <MetalMat color='#1A1A1A' roughness={0.25} />
      </mesh>
      {/* Bezel */}
      <mesh position={[0, 0.64, 0.025]}>
        <boxGeometry args={[1.32, 0.76, 0.004]} />
        <meshStandardMaterial color='#111' roughness={0.1} metalness={0.4} />
      </mesh>
      {/* Screen — emissive OLED with subtle wallpaper */}
      <mesh position={[0, 0.64, 0.028]}>
        <boxGeometry args={[1.26, 0.70, 0.002]} />
        <meshStandardMaterial
          color='#080D18'
          emissive='#1030C0'
          emissiveIntensity={0.25}
          roughness={0.02}
          metalness={0.0}
        />
      </mesh>
      {/* Screen glow point light */}
      <pointLight position={[0, 0.64, 0.15]} intensity={0.4} color='#204090' distance={3} decay={2} />
      {/* Status LED */}
      <mesh position={[0.58, 0.30, 0.030]}>
        <sphereGeometry args={[0.008, 6, 4]} />
        <meshStandardMaterial color='#FF4040' emissive='#FF2020' emissiveIntensity={2.0} />
      </mesh>
    </>
  )
}

// ── Bookshelf ─────────────────────────────────────────────────────────────

function BookshelfMesh() {
  const woodTex = useMemo(() => makeWoodTex(90, 58, 28), [])
  const bookColors = ['#C02020', '#2060A0', '#20A040', '#A06020', '#8020A0', '#C08020', '#204060', '#A03060']

  const shelves = [0.26, 0.62, 0.98, 1.34, 1.70]
  const books: { x: number; h: number; w: number; c: string }[] = []
  let bx = -0.44
  for (let si = 0; si < shelves.length; si++) {
    bx = -0.44
    while (bx < 0.38) {
      const w = 0.04 + Math.random() * 0.06
      const h = 0.18 + Math.random() * 0.14
      books.push({ x: bx + w / 2, h, w, c: bookColors[Math.floor(Math.random() * bookColors.length)] })
      bx += w + 0.005
    }
  }

  return (
    <>
      {/* Back panel */}
      <mesh position={[0, 1.05, -0.21]} castShadow receiveShadow>
        <boxGeometry args={[1.0, 2.10, 0.02]} />
        <meshStandardMaterial map={woodTex} roughness={0.4} />
      </mesh>
      {/* Side panels */}
      {[-0.49, 0.49].map((x, i) => (
        <mesh key={i} position={[x, 1.05, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.02, 2.10, 0.42]} />
          <meshStandardMaterial map={woodTex} roughness={0.4} />
        </mesh>
      ))}
      {/* Shelves */}
      {[0, ...shelves, 2.10].map((y, i) => (
        <mesh key={i} position={[0, y, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.98, 0.028, 0.40]} />
          <meshStandardMaterial map={woodTex} roughness={0.35} />
        </mesh>
      ))}
      {/* Books on each shelf */}
      {shelves.map((sy, si) => {
        const startIdx = si * 8
        const shelfBooks = books.slice(startIdx, startIdx + 8)
        return shelfBooks.map((bk, bi) => (
          <mesh key={`${si}-${bi}`}
            position={[bk.x, sy + bk.h / 2 + 0.02, -0.04]}
            rotation={[0, (Math.random() - 0.5) * 0.06, 0]}
            castShadow receiveShadow>
            <boxGeometry args={[bk.w, bk.h, 0.22]} />
            <meshStandardMaterial color={bk.c} roughness={0.7} />
          </mesh>
        ))
      })}
      {/* Top decorative items */}
      <mesh position={[-0.3, 2.18, -0.02]}>
        <cylinderGeometry args={[0.042, 0.060, 0.22, 12]} />
        <meshStandardMaterial color='#C88040' roughness={0.4} metalness={0.2} />
      </mesh>
      <mesh position={[0.25, 2.14, -0.02]}>
        <boxGeometry args={[0.14, 0.14, 0.14]} />
        <meshStandardMaterial color='#5090A0' roughness={0.3} metalness={0.1} />
      </mesh>
    </>
  )
}

// ── Coffee Table ───────────────────────────────────────────────────────────

function CoffeeTableMesh() {
  const glassColor = '#A8C8C0'
  const marbleTex = useMemo(() => makeMarbleTex(), [])
  // Hairpin legs
  const legPos: [number, number, number][] = [
    [-0.54, 0, -0.28], [-0.54, 0, 0.28], [0.54, 0, -0.28], [0.54, 0, 0.28],
  ]
  return (
    <>
      {legPos.map((p, i) => (
        <group key={i} position={p}>
          {/* Hairpin leg — two thin rods */}
          <mesh position={[0, 0.20, -0.02]} rotation={[0.12, 0, 0]}>
            <cylinderGeometry args={[0.008, 0.008, 0.40, 6]} />
            <MetalMat color='#2A2A2A' roughness={0.15} />
          </mesh>
          <mesh position={[0, 0.20, 0.02]} rotation={[-0.12, 0, 0]}>
            <cylinderGeometry args={[0.008, 0.008, 0.40, 6]} />
            <MetalMat color='#2A2A2A' roughness={0.15} />
          </mesh>
        </group>
      ))}
      {/* Marble tabletop — RoundedBox */}
      <RBox p={[0, 0.42, 0]} s={[1.20, 0.04, 0.62]} r={0.02}>
        <meshPhysicalMaterial map={marbleTex} roughness={0.06} metalness={0.0} clearcoat={0.8} clearcoatRoughness={0.04} envMapIntensity={2.0} />
      </RBox>
      {/* Glass edge highlight */}
      <RBox p={[0, 0.42, 0]} s={[1.21, 0.04, 0.63]} r={0.02}>
        <GlassMat color={glassColor} />
      </RBox>
      {/* Decorative items on top */}
      <Cyl p={[-0.28, 0.46, 0.08]} args={[0.052, 0.038, 0.15, 12]}>
        <meshStandardMaterial color='#E8D8C0' roughness={0.5} />
      </Cyl>
      <mesh position={[0.22, 0.445, -0.06]}>
        <boxGeometry args={[0.18, 0.02, 0.14]} />
        <meshStandardMaterial color='#2A2A60' roughness={0.7} />
      </mesh>
    </>
  )
}

// ── Floor Lamp ────────────────────────────────────────────────────────────

function LampMesh() {
  return (
    <>
      {/* Heavy base disc */}
      <mesh position={[0, 0.035, 0]}>
        <cylinderGeometry args={[0.22, 0.22, 0.07, 20]} />
        <MetalMat color='#2A2A2A' roughness={0.2} />
      </mesh>
      {/* Slim pole */}
      <mesh position={[0, 0.94, 0]} castShadow>
        <cylinderGeometry args={[0.014, 0.014, 1.76, 8]} />
        <MetalMat color='#404040' roughness={0.18} />
      </mesh>
      {/* Shade neck curve */}
      <mesh position={[0, 1.86, 0]}>
        <cylinderGeometry args={[0.025, 0.014, 0.16, 8]} />
        <MetalMat color='#3A3A3A' roughness={0.2} />
      </mesh>
      {/* Drum shade */}
      <mesh position={[0, 1.68, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.20, 0.34, 20, 1, true]} />
        <meshStandardMaterial color='#E8D8B0' roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      {/* Shade top ring */}
      <mesh position={[0, 1.86, 0]}>
        <torusGeometry args={[0.21, 0.010, 6, 24]} />
        <MetalMat color='#3A3A3A' roughness={0.2} />
      </mesh>
      {/* Shade bottom ring */}
      <mesh position={[0, 1.51, 0]}>
        <torusGeometry args={[0.20, 0.010, 6, 24]} />
        <MetalMat color='#3A3A3A' roughness={0.2} />
      </mesh>
      {/* Emissive light bulb glow */}
      <mesh position={[0, 1.75, 0]}>
        <sphereGeometry args={[0.055, 10, 8]} />
        <meshStandardMaterial
          color='#FFF8E0'
          emissive='#FFD060'
          emissiveIntensity={5.0}
          roughness={0.05}
        />
      </mesh>
      {/* Point light for actual illumination */}
      <pointLight position={[0, 1.72, 0]} intensity={2.8} color='#FFCF70' distance={8} decay={2} castShadow />
    </>
  )
}

// ── Area Rug ──────────────────────────────────────────────────────────────

function RugMesh() {
  const rugTex = useMemo(() => makeRugTex(), [])
  return (
    <>
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[2.40, 1.60]} />
        <meshStandardMaterial map={rugTex} roughness={0.98} metalness={0} />
      </mesh>
      {/* Fringe — short strips on each end */}
      {[-1.19, 1.19].map((x, side) =>
        Array.from({ length: 20 }).map((_, i) => (
          <mesh key={`${side}-${i}`}
            position={[x + (side === 0 ? -0.02 : 0.02), 0.004, -0.72 + i * 0.076]}
            rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.05, 0.010]} />
            <meshStandardMaterial color='#C8A060' roughness={0.9} side={THREE.DoubleSide} />
          </mesh>
        ))
      )}
    </>
  )
}

// ── Desk ──────────────────────────────────────────────────────────────────

function DeskMesh() {
  const woodTex = useMemo(() => makeWoodTex(135, 70, 45), [])
  const frameColor = '#1A1A1A'
  return (
    <>
      {/* Metal frame legs (L-shaped) */}
      {[-0.62, 0.62].map((x, i) => (
        <group key={i} position={[x, 0, 0]}>
          {/* Vertical post */}
          <mesh position={[0, 0.37, 0]}>
            <boxGeometry args={[0.04, 0.74, 0.04]} />
            <MetalMat color={frameColor} roughness={0.2} />
          </mesh>
          {/* Front horizontal bar */}
          <mesh position={[0, 0.038, 0.30]}>
            <boxGeometry args={[0.04, 0.04, 0.60]} />
            <MetalMat color={frameColor} roughness={0.2} />
          </mesh>
          {/* Back horizontal bar */}
          <mesh position={[0, 0.038, -0.30]}>
            <boxGeometry args={[0.04, 0.04, 0.60]} />
            <MetalMat color={frameColor} roughness={0.2} />
          </mesh>
          {/* Feet pads */}
          {[-0.30, 0.30].map((z, j) => (
            <mesh key={j} position={[0, 0.012, z]}>
              <boxGeometry args={[0.06, 0.024, 0.08]} />
              <meshStandardMaterial color='#111' roughness={0.9} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Cross brace */}
      <mesh position={[0, 0.38, 0]}>
        <boxGeometry args={[1.30, 0.025, 0.025]} />
        <MetalMat color={frameColor} roughness={0.2} />
      </mesh>
      {/* Desktop — lacquered RoundedBox */}
      <RBox p={[0, 0.76, 0]} s={[1.42, 0.04, 0.72]} r={0.02}>
        <ClearcoatWood map={woodTex} roughness={0.15} />
      </RBox>
      {/* Monitor (optional decoration) */}
      <mesh position={[0, 1.14, -0.25]} castShadow>
        <boxGeometry args={[0.58, 0.36, 0.03]} />
        <MetalMat color='#1A1A1A' roughness={0.2} />
      </mesh>
      <mesh position={[0, 1.14, -0.235]}>
        <boxGeometry args={[0.54, 0.32, 0.004]} />
        <meshStandardMaterial color='#050A10' emissive='#0A1825' emissiveIntensity={0.5} roughness={0.05} />
      </mesh>
      <mesh position={[0, 0.78, -0.26]}>
        <boxGeometry args={[0.05, 0.04, 0.12]} />
        <MetalMat color='#222' roughness={0.25} />
      </mesh>
      {/* Keyboard */}
      <mesh position={[0, 0.782, 0.06]}>
        <boxGeometry args={[0.44, 0.014, 0.16]} />
        <meshStandardMaterial color='#2A2A2A' roughness={0.5} metalness={0.1} />
      </mesh>
      {/* Mouse */}
      <mesh position={[0.30, 0.783, 0.06]}>
        <boxGeometry args={[0.062, 0.018, 0.112]} />
        <meshStandardMaterial color='#222' roughness={0.4} metalness={0.1} />
      </mesh>
    </>
  )
}

// ── Main component ────────────────────────────────────────────────────────

export function FurnitureMesh({ item, onRightClick, isSelected, onPointerDown }: Props) {
  const [px, , pz] = item.position
  const r = RING_R[item.type]

  const handleContext = onRightClick
    ? (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onRightClick(item.id) }
    : undefined

  const handlePointerDown = onPointerDown
    ? (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); onPointerDown(e, item.id) }
    : undefined

  const handleClick = onPointerDown
    ? (e: ThreeEvent<MouseEvent>) => e.stopPropagation()
    : undefined

  return (
    <group
      position={[px, 0, pz]}
      rotation={[0, item.rotation, 0]}
      onContextMenu={handleContext}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
    >
      {/* Selection ring */}
      {isSelected && (
        <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[r - 0.14, r, 52]} />
          <meshBasicMaterial color="#FFD700" transparent opacity={0.80} depthWrite={false} />
        </mesh>
      )}

      {item.type === 'chair'       && <ChairMesh />}
      {item.type === 'table'       && <TableMesh />}
      {item.type === 'sofa'        && <SofaMesh />}
      {item.type === 'bed'         && <BedMesh />}
      {item.type === 'wardrobe'    && <WardrobeMesh />}
      {item.type === 'plant'       && <PlantMesh />}
      {item.type === 'curtain'     && <CurtainMesh />}
      {item.type === 'tv'          && <TvMesh />}
      {item.type === 'bookshelf'   && <BookshelfMesh />}
      {item.type === 'coffeetable' && <CoffeeTableMesh />}
      {item.type === 'lamp'        && <LampMesh />}
      {item.type === 'rug'         && <RugMesh />}
      {item.type === 'desk'        && <DeskMesh />}
    </group>
  )
}
