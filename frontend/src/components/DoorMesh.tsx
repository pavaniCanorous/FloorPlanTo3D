import { useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { SceneElement } from '../types'

interface Props {
  el: SceneElement
  scale: number
  wallHeight: number
  onPaint?: () => void   // defined only when paint tool is active
}

const FRAME  = '#6B4C2A'
const PANEL  = '#9B7340'
const HANDLE = '#C8A030'
const THRESH = '#4A3218'

export function DoorMesh({ el, scale, wallHeight, onPaint }: Props) {
  const { x1, y1, x2, y2 } = el.bbox

  // 3D size (image X → 3D X, image Y → 3D Z)
  const sx = Math.abs(x2 - x1) * scale
  const sz = Math.abs(y2 - y1) * scale
  const cx = (x1 + x2) / 2 * scale
  const cz = (y1 + y2) / 2 * scale

  // Which image axis is the "long" dimension of the door opening?
  const alongX = sx >= sz
  const doorW  = Math.max(sx, sz)
  const wallT  = Math.max(Math.min(sx, sz), 0.08)

  const ft = Math.max(0.04, wallT * 0.12)   // frame bar thickness
  const pt = Math.max(0.03, wallT * 0.20)   // panel thickness
  const openW = doorW - ft * 2
  const openH = wallHeight - ft

  const [isOpen, setIsOpen] = useState(false)
  const [hovered, setHovered] = useState(false)
  const pivotRef = useRef<THREE.Group>(new THREE.Group())
  const angleRef = useRef(0)

  useFrame((_, delta) => {
    const target = isOpen ? -Math.PI / 2 : 0
    const diff = target - angleRef.current
    if (Math.abs(diff) > 0.0005) {
      angleRef.current += diff * Math.min(1, delta * 6)
      if (pivotRef.current) pivotRef.current.rotation.y = angleRef.current
    }
  })

  const panelCol = hovered ? '#C09050' : (el.color ?? PANEL)

  const handleClick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    if (onPaint) { onPaint(); return }
    setIsOpen((o) => !o)
  }
  const onEnter = (e: { stopPropagation: () => void }) => {
    e.stopPropagation()
    if (!onPaint) { setHovered(true); document.body.style.cursor = 'pointer' }
  }
  const onLeave = () => { setHovered(false); document.body.style.cursor = '' }

  return (
    <group position={[cx, 0, cz]}>
      {alongX ? (
        <DoorAlongX
          doorW={doorW} wallT={wallT} wallHeight={wallHeight}
          ft={ft} pt={pt} openW={openW} openH={openH}
          pivotRef={pivotRef}
          panelCol={panelCol}
          onClick={handleClick} onEnter={onEnter} onLeave={onLeave}
        />
      ) : (
        <DoorAlongZ
          doorW={doorW} wallT={wallT} wallHeight={wallHeight}
          ft={ft} pt={pt} openW={openW} openH={openH}
          pivotRef={pivotRef}
          panelCol={panelCol}
          onClick={handleClick} onEnter={onEnter} onLeave={onLeave}
        />
      )}
    </group>
  )
}

// ── Shared helper ────────────────────────────────────────────────────────

function M({ p, s, c, r = 0.75, m = 0, t = false, o = 1 }: {
  p: [number, number, number]; s: [number, number, number]
  c: string; r?: number; m?: number; t?: boolean; o?: number
}) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={r} metalness={m} transparent={t} opacity={o} />
    </mesh>
  )
}

// ── Door opening along X axis ─────────────────────────────────────────────

function DoorAlongX({ doorW, wallT, wallHeight, ft, pt, openW, openH, pivotRef, panelCol, onClick, onEnter, onLeave }: {
  doorW: number; wallT: number; wallHeight: number
  ft: number; pt: number; openW: number; openH: number
  pivotRef: React.RefObject<THREE.Group>
  panelCol: string
  onClick: (e: any) => void; onEnter: (e: any) => void; onLeave: () => void
}) {
  return (
    <>
      {/* Left post */}
      <M p={[-(doorW / 2 - ft / 2), wallHeight / 2, 0]} s={[ft, wallHeight, wallT]} c={FRAME} r={0.8} />
      {/* Right post */}
      <M p={[doorW / 2 - ft / 2,  wallHeight / 2, 0]} s={[ft, wallHeight, wallT]} c={FRAME} r={0.8} />
      {/* Top beam */}
      <M p={[0, wallHeight - ft / 2, 0]} s={[doorW, ft, wallT]} c={FRAME} r={0.8} />
      {/* Floor threshold */}
      <M p={[0, 0.015, 0]} s={[openW, 0.03, wallT * 0.55]} c={THRESH} r={0.9} />

      {/* Pivot group — hinge at left edge of opening, front face of wall */}
      <group ref={pivotRef} position={[-doorW / 2 + ft, 0, -wallT / 2 + pt / 2]}>
        {/* Panel */}
        <mesh
          position={[openW / 2, openH / 2, 0]}
          castShadow
          onClick={onClick} onPointerEnter={onEnter} onPointerLeave={onLeave}
        >
          <boxGeometry args={[openW, openH, pt]} />
          <meshStandardMaterial color={panelCol} roughness={0.6} />
        </mesh>

        {/* Decorative inset panel (recessed rectangle on front face) */}
        <M
          p={[openW / 2, openH * 0.55, pt / 2 + 0.001]}
          s={[openW * 0.72, openH * 0.52, 0.007]}
          c={FRAME} r={0.7}
        />
        <M
          p={[openW / 2, openH * 0.2, pt / 2 + 0.001]}
          s={[openW * 0.72, openH * 0.28, 0.007]}
          c={FRAME} r={0.7}
        />

        {/* Handle — vertical grip */}
        <M
          p={[openW * 0.82, openH * 0.46, pt / 2 + 0.018]}
          s={[0.022, 0.10, 0.022]}
          c={HANDLE} r={0.15} m={0.8}
        />
        {/* Handle — lever arm (extends toward viewer) */}
        <M
          p={[openW * 0.82, openH * 0.46 - 0.05, pt / 2 + 0.052]}
          s={[0.022, 0.022, 0.07]}
          c={HANDLE} r={0.15} m={0.8}
        />
        {/* Handle backing rose */}
        <M
          p={[openW * 0.82, openH * 0.46, pt / 2 + 0.009]}
          s={[0.055, 0.13, 0.008]}
          c='#8B7020' r={0.3} m={0.6}
        />
      </group>
    </>
  )
}

// ── Door opening along Z axis ─────────────────────────────────────────────

function DoorAlongZ({ doorW, wallT, wallHeight, ft, pt, openW, openH, pivotRef, panelCol, onClick, onEnter, onLeave }: {
  doorW: number; wallT: number; wallHeight: number
  ft: number; pt: number; openW: number; openH: number
  pivotRef: React.RefObject<THREE.Group>
  panelCol: string
  onClick: (e: any) => void; onEnter: (e: any) => void; onLeave: () => void
}) {
  return (
    <>
      {/* Near post (min Z) */}
      <M p={[0, wallHeight / 2, -(doorW / 2 - ft / 2)]} s={[wallT, wallHeight, ft]} c={FRAME} r={0.8} />
      {/* Far post (max Z) */}
      <M p={[0, wallHeight / 2,  doorW / 2 - ft / 2]}  s={[wallT, wallHeight, ft]} c={FRAME} r={0.8} />
      {/* Top beam */}
      <M p={[0, wallHeight - ft / 2, 0]} s={[wallT, ft, doorW]} c={FRAME} r={0.8} />
      {/* Threshold */}
      <M p={[0, 0.015, 0]} s={[wallT * 0.55, 0.03, openW]} c={THRESH} r={0.9} />

      {/* Pivot group — hinge at near (min-Z) edge, front face of wall */}
      <group ref={pivotRef} position={[-wallT / 2 + pt / 2, 0, -doorW / 2 + ft]}>
        {/* Panel */}
        <mesh
          position={[0, openH / 2, openW / 2]}
          castShadow
          onClick={onClick} onPointerEnter={onEnter} onPointerLeave={onLeave}
        >
          <boxGeometry args={[pt, openH, openW]} />
          <meshStandardMaterial color={panelCol} roughness={0.6} />
        </mesh>

        {/* Decorative insets */}
        <M
          p={[pt / 2 + 0.001, openH * 0.55, openW / 2]}
          s={[0.007, openH * 0.52, openW * 0.72]}
          c={FRAME} r={0.7}
        />
        <M
          p={[pt / 2 + 0.001, openH * 0.2, openW / 2]}
          s={[0.007, openH * 0.28, openW * 0.72]}
          c={FRAME} r={0.7}
        />

        {/* Handle grip (vertical) */}
        <M
          p={[pt / 2 + 0.018, openH * 0.46, openW * 0.82]}
          s={[0.022, 0.10, 0.022]}
          c={HANDLE} r={0.15} m={0.8}
        />
        {/* Handle lever arm (extends outward in +X) */}
        <M
          p={[pt / 2 + 0.052, openH * 0.46 - 0.05, openW * 0.82]}
          s={[0.07, 0.022, 0.022]}
          c={HANDLE} r={0.15} m={0.8}
        />
        {/* Backing rose */}
        <M
          p={[pt / 2 + 0.009, openH * 0.46, openW * 0.82]}
          s={[0.008, 0.13, 0.055]}
          c='#8B7020' r={0.3} m={0.6}
        />
      </group>
    </>
  )
}
