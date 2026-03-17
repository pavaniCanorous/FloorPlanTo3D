import { useMemo, useState, useEffect, useRef, useCallback } from 'react'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { Canvas, ThreeEvent, useThree, useFrame } from '@react-three/fiber'
import { OrbitControls, Grid, Environment, ContactShadows, SoftShadows } from '@react-three/drei'
import { VirtualTour } from './VirtualTour'
import { EffectComposer, SSAO, Bloom, Vignette } from '@react-three/postprocessing'
import { BlendFunction } from 'postprocessing'
import { useSceneStore } from '../store/sceneStore'
import { WallMesh } from './WallMesh'
import { DoorMesh } from './DoorMesh'
import { WindowMesh } from './WindowMesh'
import { FurnitureMesh } from './FurnitureMesh'
import { FirstPersonControls } from './FirstPersonControls'
import type { SceneElement, FurnitureType, DetectedRoom } from '../types'

// ── Procedural wood-plank floor texture ───────────────────────────────────

function makeWoodTexture(sizeX: number, sizeZ: number): THREE.CanvasTexture {
  const S = 1024
  const canvas = document.createElement('canvas')
  canvas.width = S; canvas.height = S
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#9A6B38'
  ctx.fillRect(0, 0, S, S)

  const nPlanks = 5
  const pH = S / nPlanks

  for (let pi = 0; pi < nPlanks; pi++) {
    const y0 = pi * pH
    const v = (Math.random() - 0.5) * 22
    ctx.fillStyle = v > 0 ? `rgba(255,220,140,${v / 255})` : `rgba(40,15,0,${-v / 255})`
    ctx.fillRect(0, y0 + 2, S, pH - 4)

    for (let g = 0; g < 40; g++) {
      const gy = y0 + 4 + Math.random() * (pH - 8)
      ctx.strokeStyle = `rgba(55,22,3,${0.04 + Math.random() * 0.10})`
      ctx.lineWidth = 0.3 + Math.random() * 1.8
      ctx.beginPath()
      ctx.moveTo(0, gy)
      ctx.bezierCurveTo(
        S * 0.33, gy + (Math.random() - 0.5) * 6,
        S * 0.66, gy + (Math.random() - 0.5) * 6,
        S,        gy + (Math.random() - 0.5) * 6,
      )
      ctx.stroke()
    }
    ctx.fillStyle = 'rgba(20,8,0,0.75)'
    ctx.fillRect(0, y0 + pH - 2, S, 3)
    ctx.fillStyle = 'rgba(210,170,90,0.22)'
    ctx.fillRect(0, y0, S, 1)
  }

  const vg = ctx.createLinearGradient(0, 0, S, 0)
  vg.addColorStop(0,    'rgba(0,0,0,0.14)')
  vg.addColorStop(0.05, 'rgba(0,0,0,0)')
  vg.addColorStop(0.95, 'rgba(0,0,0,0)')
  vg.addColorStop(1,    'rgba(0,0,0,0.12)')
  ctx.fillStyle = vg
  ctx.fillRect(0, 0, S, S)

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  const plankWidth = 0.30
  const tileSize   = plankWidth * nPlanks
  tex.repeat.set(sizeX / tileSize, sizeZ / tileSize)
  tex.needsUpdate = true
  return tex
}

// ── Ceiling texture ────────────────────────────────────────────────────────

function makeCeilingTexture(): THREE.CanvasTexture {
  const S = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = S
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#d4cfc8'
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 3000; i++) {
    const x = Math.random() * S, y = Math.random() * S
    ctx.fillStyle = `rgba(0,0,0,0.015)`
    ctx.fillRect(x, y, 1 + Math.random(), 1 + Math.random())
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(2, 2)
  return tex
}

// ── Floor plan bounds (3D coords) ─────────────────────────────────────────

function useFloorPlanBounds(elements: SceneElement[], scale: number, wallThickMult: number) {
  return useMemo(() => {
    if (elements.length === 0) return null
    let minBX = Infinity, maxBX = -Infinity
    let minBY = Infinity, maxBY = -Infinity
    for (const el of elements) {
      minBX = Math.min(minBX, el.bbox.x1); maxBX = Math.max(maxBX, el.bbox.x2)
      minBY = Math.min(minBY, el.bbox.y1); maxBY = Math.max(maxBY, el.bbox.y2)
    }
    const sizeX   = (maxBX - minBX) * scale
    const sizeZ   = (maxBY - minBY) * scale
    const centerX = (minBX + maxBX) / 2 * scale
    const centerZ = (minBY + maxBY) / 2 * scale

    const wallElements = elements.filter((e) => e.type === 'wall')
    const thicknesses = wallElements
      .map((w) => Math.min(
        Math.abs(w.bbox.x2 - w.bbox.x1),
        Math.abs(w.bbox.y2 - w.bbox.y1),
      ) * scale)
      .filter((t) => t > 0.02 && t < 2.0)
    const baseThick = thicknesses.length > 0
      ? thicknesses.reduce((a, b) => a + b) / thicknesses.length
      : 0.28
    const wallThick = baseThick * wallThickMult

    return { sizeX, sizeZ, centerX, centerZ, wallThick }
  }, [elements, scale, wallThickMult])
}

// ── Wood floor ────────────────────────────────────────────────────────────

function WoodFloor({
  sizeX, sizeZ, centerX, centerZ, onClick,
}: {
  sizeX: number; sizeZ: number; centerX: number; centerZ: number
  onClick: (e: ThreeEvent<MouseEvent>) => void
}) {
  const woodTex = useMemo(() => makeWoodTexture(sizeX, sizeZ), [])
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[centerX, 0.002, centerZ]} receiveShadow onClick={onClick}>
      <planeGeometry args={[sizeX, sizeZ]} />
      <meshPhysicalMaterial
        map={woodTex}
        roughness={0.18}
        metalness={0.0}
        clearcoat={0.55}
        clearcoatRoughness={0.18}
        envMapIntensity={1.2}
        reflectivity={0.5}
      />
    </mesh>
  )
}

// ── Ceiling ────────────────────────────────────────────────────────────────

function CeilingMesh({
  sizeX, sizeZ, centerX, centerZ, wallHeight,
}: {
  sizeX: number; sizeZ: number; centerX: number; centerZ: number; wallHeight: number
}) {
  const ceilTex = useMemo(() => makeCeilingTexture(), [])
  const overhang = 0.3
  return (
    <>
      <mesh position={[centerX, wallHeight + 0.13, centerZ]} castShadow receiveShadow>
        <boxGeometry args={[sizeX + overhang * 2, 0.26, sizeZ + overhang * 2]} />
        <meshStandardMaterial map={ceilTex} color="#d0cbc3" roughness={0.92} />
      </mesh>
      <mesh position={[centerX, wallHeight + 0.04, centerZ]}>
        <boxGeometry args={[sizeX + 0.08, 0.08, sizeZ + 0.08]} />
        <meshStandardMaterial color="#cbc6be" roughness={0.85} />
      </mesh>
    </>
  )
}

// ── GLB export (runs inside Canvas to access scene) ───────────────────────

function GLBExporter({ onReady }: { onReady: (fn: () => void) => void }) {
  const { scene } = useThree()
  useEffect(() => {
    onReady(() => {
      const exportScene = scene.clone()
      exportScene.background = null
      exportScene.environment = null

      exportScene.traverse((obj: any) => {
        if (!obj.isMesh) return
        const mats: THREE.Material[] = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mats) {
          const mat = m as any
          const isExportable = (tex: THREE.Texture | null) =>
            tex == null ||
            tex.image instanceof HTMLCanvasElement ||
            tex.image instanceof HTMLImageElement ||
            (typeof ImageBitmap !== 'undefined' && tex.image instanceof ImageBitmap) ||
            (typeof OffscreenCanvas !== 'undefined' && tex.image instanceof OffscreenCanvas)

          if (!isExportable(mat.map))           mat.map           = null
          if (!isExportable(mat.normalMap))     mat.normalMap     = null
          if (!isExportable(mat.roughnessMap))  mat.roughnessMap  = null
          if (!isExportable(mat.metalnessMap))  mat.metalnessMap  = null
          if (!isExportable(mat.emissiveMap))   mat.emissiveMap   = null
          if (!isExportable(mat.aoMap))         mat.aoMap         = null
          if (!isExportable(mat.clearcoatMap))  mat.clearcoatMap  = null
          mat.envMap = null
          mat.needsUpdate = true
        }
      })

      const exporter = new GLTFExporter()
      exporter.parse(
        exportScene,
        (result) => {
          const blob = new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' })
          const url  = URL.createObjectURL(blob)
          const a    = document.createElement('a')
          a.href     = url
          a.download = 'floorplan3d.glb'
          a.click()
          URL.revokeObjectURL(url)
        },
        (err) => console.error('GLB export failed', err),
        { binary: true },
      )
    })
  }, [scene, onReady])
  return null
}

// ── Drag handler ──────────────────────────────────────────────────────────

function DragHandler({ draggingId, onMove, onEnd }: {
  draggingId: string | null
  onMove: (id: string, pos: [number, number, number]) => void
  onEnd: () => void
}) {
  const { gl, raycaster, camera } = useThree()
  const floor  = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), [])
  const hit    = useMemo(() => new THREE.Vector3(), [])
  const onMoveRef = useRef(onMove)
  const onEndRef  = useRef(onEnd)
  onMoveRef.current = onMove; onEndRef.current = onEnd

  useEffect(() => {
    if (!draggingId) return
    const id = draggingId
    const el = gl.domElement
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      raycaster.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - r.left) / r.width) * 2 - 1,
         -((e.clientY - r.top) / r.height) * 2 + 1,
        ),
        camera,
      )
      if (raycaster.ray.intersectPlane(floor, hit)) {
        onMoveRef.current(id, [hit.x, 0, hit.z])
      }
    }
    const onUp = () => onEndRef.current()
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
    }
  }, [draggingId, gl, raycaster, camera, floor, hit])

  return null
}

// ── Camera tracker (inside Canvas, updates refs every frame) ──────────────

interface CamState { x: number; z: number; dirX: number; dirZ: number }

const ROOM_LABELS: Record<string, string> = {
  bedroom: 'Bedroom', living_room: 'Living Room', kitchen: 'Kitchen',
  bathroom: 'Bathroom', dining_room: 'Dining Room', hallway: 'Hallway',
  office: 'Office', storage: 'Storage', garage: 'Garage', unknown: 'Room',
}

function CameraTracker({
  stateRef,
  showBadgeRef,
  elementsRef,
  scaleRef,
  roomsRef,
}: {
  stateRef: React.MutableRefObject<CamState>
  showBadgeRef: React.MutableRefObject<(text: string) => void>
  elementsRef: React.MutableRefObject<SceneElement[]>
  scaleRef: React.MutableRefObject<number>
  roomsRef: React.MutableRefObject<DetectedRoom[]>
}) {
  const { camera } = useThree()
  const dir = useMemo(() => new THREE.Vector3(), [])
  const frameCount = useRef(0)
  const lastLabel = useRef('')

  useFrame(() => {
    camera.getWorldDirection(dir)
    stateRef.current = { x: camera.position.x, z: camera.position.z, dirX: dir.x, dirZ: dir.z }

    frameCount.current++
    if (frameCount.current % 20 !== 0) return

    const scale = scaleRef.current
    if (scale <= 0) return

    const cx = camera.position.x
    const cz = camera.position.z

    // Priority: check detected rooms first
    const rooms = roomsRef.current
    if (rooms.length > 0) {
      let foundLabel = ''
      for (const room of rooms) {
        const wxMin = room.bbox.min_x * scale
        const wxMax = room.bbox.max_x * scale
        const wzMin = room.bbox.min_y * scale
        const wzMax = room.bbox.max_y * scale
        if (cx >= wxMin && cx <= wxMax && cz >= wzMin && cz <= wzMax) {
          foundLabel = ROOM_LABELS[room.type] ?? 'Room'
          break
        }
      }
      if (foundLabel !== lastLabel.current) {
        lastLabel.current = foundLabel
        if (foundLabel) showBadgeRef.current(foundLabel)
      }
      return
    }

    // Fallback: proximity to nearest element type
    const elements = elementsRef.current
    if (elements.length === 0) return
    const camPixX = cx / scale
    const camPixZ = cz / scale
    const threshold = 5 / scale

    let minDist = Infinity
    let nearType = ''
    for (const el of elements) {
      const ecx = (el.bbox.x1 + el.bbox.x2) / 2
      const ecz = (el.bbox.y1 + el.bbox.y2) / 2
      const dx = ecx - camPixX, dz = ecz - camPixZ
      const d = Math.sqrt(dx * dx + dz * dz)
      if (d < minDist) { minDist = d; nearType = el.type }
    }

    const elLabels: Record<string, string> = {
      wall: 'Near Wall', door: 'Near Door', window: 'Near Window',
    }
    const label = minDist < threshold ? (elLabels[nearType] ?? `Near ${nearType}`) : ''
    if (label !== lastLabel.current) {
      lastLabel.current = label
      if (label) showBadgeRef.current(label)
    }
  })
  return null
}

// ── Camera fly (smoothly moves camera toward flyTargetRef) ─────────────────

function CameraFly({
  targetRef,
  orbitRef,
  isOrbitRef,
}: {
  targetRef: React.MutableRefObject<[number, number, number] | null>
  orbitRef: React.RefObject<any>
  isOrbitRef: React.MutableRefObject<boolean>
}) {
  const { camera } = useThree()
  const dest = useMemo(() => new THREE.Vector3(), [])

  useFrame(() => {
    const t = targetRef.current
    if (!t) return
    dest.set(t[0], t[1], t[2])
    camera.position.lerp(dest, 0.07)
    if (isOrbitRef.current && orbitRef.current) {
      orbitRef.current.target.lerp(new THREE.Vector3(t[0], 0, t[2]), 0.07)
    }
    if (camera.position.distanceTo(dest) < 0.15) {
      targetRef.current = null
    }
  })
  return null
}

// ── 2D plan drawing utility ────────────────────────────────────────────────

function drawPlan(
  ctx: CanvasRenderingContext2D,
  w: number, h: number,
  elements: SceneElement[],
  scale: number,
  camWorldX: number, camWorldZ: number,
  camDirX: number, camDirZ: number,
  padding = 8,
  drawBg = true,
) {
  ctx.clearRect(0, 0, w, h)
  if (elements.length === 0) return

  if (drawBg) {
    ctx.fillStyle = 'rgba(8,8,12,0.82)'
    ctx.beginPath()
    if ((ctx as any).roundRect) {
      ;(ctx as any).roundRect(0, 0, w, h, 10)
    } else {
      ctx.rect(0, 0, w, h)
    }
    ctx.fill()
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const el of elements) {
    minX = Math.min(minX, el.bbox.x1); maxX = Math.max(maxX, el.bbox.x2)
    minY = Math.min(minY, el.bbox.y1); maxY = Math.max(maxY, el.bbox.y2)
  }
  const bw = maxX - minX, bh = maxY - minY
  if (bw === 0 || bh === 0) return

  const drawW = w - padding * 2
  const drawH = h - padding * 2
  const sc = Math.min(drawW / bw, drawH / bh)
  const offX = padding + (drawW - bw * sc) / 2
  const offY = padding + (drawH - bh * sc) / 2

  const toX = (px: number) => offX + (px - minX) * sc
  const toY = (py: number) => offY + (py - minY) * sc

  for (const el of elements) {
    const mx = toX(el.bbox.x1)
    const my = toY(el.bbox.y1)
    const mw = Math.max(1, (el.bbox.x2 - el.bbox.x1) * sc)
    const mh = Math.max(1, (el.bbox.y2 - el.bbox.y1) * sc)
    if (el.type === 'wall')        ctx.fillStyle = 'rgba(210,205,195,0.92)'
    else if (el.type === 'door')   ctx.fillStyle = 'rgba(74,222,128,0.85)'
    else                           ctx.fillStyle = 'rgba(96,165,250,0.85)'
    ctx.fillRect(mx, my, mw, mh)
  }

  if (scale <= 0) return
  const camPxX = camWorldX / scale
  const camPxZ = camWorldZ / scale
  const cmx = toX(camPxX)
  const cmz = toY(camPxZ)

  // FOV cone
  const coneLen = w * 0.13
  const halfFov = Math.PI / 3.5
  const cosH = Math.cos(halfFov), sinH = Math.sin(halfFov)
  const lx = camDirX * cosH - camDirZ * sinH
  const lz = camDirX * sinH + camDirZ * cosH
  const rx = camDirX * cosH + camDirZ * sinH
  const rz = -camDirX * sinH + camDirZ * cosH

  ctx.strokeStyle = 'rgba(239,68,68,0.3)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(cmx, cmz)
  ctx.lineTo(cmx + lx * coneLen, cmz + lz * coneLen)
  ctx.moveTo(cmx, cmz)
  ctx.lineTo(cmx + rx * coneLen, cmz + rz * coneLen)
  ctx.stroke()

  // Arrow
  const arrowLen = w * 0.07
  ctx.strokeStyle = '#ef4444'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(cmx, cmz)
  ctx.lineTo(cmx + camDirX * arrowLen, cmz + camDirZ * arrowLen)
  ctx.stroke()

  ctx.fillStyle = '#ef4444'
  ctx.beginPath()
  ctx.arc(cmx, cmz, 3, 0, Math.PI * 2)
  ctx.fill()
}

// ── Room floor-tint colors ─────────────────────────────────────────────────

const ROOM_TINT_COLORS: Record<string, string> = {
  bedroom:     '#f9e8e8',
  living_room: '#d4e6f1',
  kitchen:     '#cde9d8',
  bathroom:    '#e8f0fe',
  dining_room: '#fdf2e9',
  hallway:     '#f0ece6',
  office:      '#f3ecf9',
  storage:     '#efefef',
  garage:      '#e8ece8',
  unknown:     '#f5f5f0',
}

// ── HUD glass button style ─────────────────────────────────────────────────

const glassBtn: React.CSSProperties = {
  background: 'rgba(255,255,255,0.12)',
  border: '1px solid rgba(255,255,255,0.22)',
  backdropFilter: 'blur(8px)',
  WebkitBackdropFilter: 'blur(8px)',
  color: '#fff',
  borderRadius: 8,
  padding: '5px 12px',
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: 500,
  fontFamily: "'Inter', sans-serif",
  letterSpacing: 0.2,
  pointerEvents: 'all' as const,
}

// ── Scene ─────────────────────────────────────────────────────────────────

export function Scene3D() {
  const {
    elements, furniture, rooms, scale, wallHeight, wallThickness,
    viewMode, tool, selectedFurnitureType, selectedFurnitureId,
    paintElement, addFurniture, removeFurniture,
    selectFurniture, moveFurniture, rotateFurniture,
    showRoof, toggleRoof, reset,
  } = useSceneStore()

  const bounds = useFloorPlanBounds(elements, scale, wallThickness)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [tourActive, setTourActive] = useState(false)
  const [showTeleport, setShowTeleport] = useState(false)
  const [show2DPlan, setShow2DPlan] = useState(false)
  const [pointerLocked, setPointerLocked] = useState(false)
  const orbitRef = useRef<any>(null)
  const exportFnRef = useRef<(() => void) | null>(null)
  const handleExportReady = useCallback((fn: () => void) => { exportFnRef.current = fn }, [])
  const isOrbit = viewMode === 'orbit'
  const isOrbitRef = useRef(isOrbit)
  isOrbitRef.current = isOrbit

  // Camera state shared between Canvas (CameraTracker) and HTML (minimap, overlay)
  const cameraStateRef = useRef<CamState>({ x: 0, z: 0, dirX: 0, dirZ: -1 })
  const flyTargetRef = useRef<[number, number, number] | null>(null)

  // Pass elements/scale/rooms to CameraTracker without triggering re-render
  const elementsRef = useRef(elements)
  const scaleRef    = useRef(scale)
  const roomsRef    = useRef(rooms)
  elementsRef.current = elements
  scaleRef.current    = scale
  roomsRef.current    = rooms

  // Badge DOM manipulation (avoids re-renders)
  const badgeDivRef   = useRef<HTMLDivElement>(null)
  const badgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const showBadgeFnRef = useRef((text: string) => {
    if (!badgeDivRef.current) return
    badgeDivRef.current.textContent = text
    badgeDivRef.current.style.opacity = '1'
    if (badgeTimerRef.current) clearTimeout(badgeTimerRef.current)
    badgeTimerRef.current = setTimeout(() => {
      if (badgeDivRef.current) badgeDivRef.current.style.opacity = '0'
    }, 3000)
  })

  // Minimap canvas
  const minimapRef = useRef<HTMLCanvasElement>(null)
  // 2D plan canvas
  const planCanvasRef = useRef<HTMLCanvasElement>(null)
  // Canvas wrapper (for pointer lock click forwarding)
  const canvasWrapperRef = useRef<HTMLDivElement>(null)

  const tourCenter: [number, number, number] = bounds
    ? [bounds.centerX, 0, bounds.centerZ] : [0, 0, 0]
  const tourRadius = bounds
    ? Math.max(bounds.sizeX, bounds.sizeZ) * 0.5 : 8

  // ── Pointer lock listener ───────────────────────────────────────────────
  useEffect(() => {
    const onChange = () => setPointerLocked(!!document.pointerLockElement)
    document.addEventListener('pointerlockchange', onChange)
    return () => document.removeEventListener('pointerlockchange', onChange)
  }, [])

  // ── Minimap rAF loop ────────────────────────────────────────────────────
  useEffect(() => {
    let rafId: number
    const loop = () => {
      const canvas = minimapRef.current
      if (canvas) {
        const ctx = canvas.getContext('2d')
        if (ctx) {
          const s = cameraStateRef.current
          drawPlan(ctx, 168, 128, elements, scale, s.x, s.z, s.dirX, s.dirZ, 6, true)
        }
      }
      rafId = requestAnimationFrame(loop)
    }
    rafId = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(rafId)
  }, [elements, scale])

  // ── 2D plan overlay draw ────────────────────────────────────────────────
  useEffect(() => {
    if (!show2DPlan) return
    const canvas = planCanvasRef.current
    if (!canvas) return
    canvas.width  = window.innerWidth
    canvas.height = window.innerHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const s = cameraStateRef.current
    ctx.fillStyle = 'rgba(10,10,14,0.92)'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    drawPlan(ctx, canvas.width, canvas.height, elements, scale, s.x, s.z, s.dirX, s.dirZ, 40, false)
  }, [show2DPlan, elements, scale])

  // ── Keyboard / selection ───────────────────────────────────────────────
  useEffect(() => {
    if (!selectedFurnitureId || tool !== 'select') return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      rotateFurniture(selectedFurnitureId, (e.deltaY / 100) * (Math.PI / 60))
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => window.removeEventListener('wheel', onWheel)
  }, [selectedFurnitureId, tool, rotateFurniture])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') selectFurniture(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectFurniture])

  const handleWallClick = (_e: ThreeEvent<MouseEvent>, id: string) => {
    if (tool === 'paint') paintElement(id)
  }

  const handleFloorClick = (e: ThreeEvent<MouseEvent>) => {
    if (tool === 'furniture' && selectedFurnitureType) {
      addFurniture(selectedFurnitureType as FurnitureType, [e.point.x, 0, e.point.z])
    } else if (tool === 'select') {
      selectFurniture(null)
    }
  }

  const handleFurnitureDragStart = (id: string) => {
    selectFurniture(id)
    setDraggingId(id)
    document.body.style.cursor = 'grabbing'
    if (orbitRef.current) orbitRef.current.enabled = false
    window.addEventListener('pointerup', () => {
      setDraggingId(null)
      document.body.style.cursor = ''
      if (orbitRef.current) orbitRef.current.enabled = true
    }, { once: true })
  }

  const handleDragEnd = () => {
    setDraggingId(null)
    document.body.style.cursor = ''
    if (orbitRef.current) orbitRef.current.enabled = isOrbit
  }

  // ── Teleport fly-to ────────────────────────────────────────────────────
  const flyToGroup = (group: SceneElement[]) => {
    if (group.length === 0) return
    const avgX = group.reduce((s, e) => s + (e.bbox.x1 + e.bbox.x2) / 2, 0) / group.length * scale
    const avgZ = group.reduce((s, e) => s + (e.bbox.y1 + e.bbox.y2) / 2, 0) / group.length * scale
    flyTargetRef.current = [avgX, isOrbit ? 8 : 1.62, avgZ]
    setShowTeleport(false)
  }

  const wallEls   = elements.filter((e) => e.type === 'wall')
  const doorEls   = elements.filter((e) => e.type === 'door')
  const windowEls = elements.filter((e) => e.type === 'window')

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>

      {/* ── Three.js canvas ─────────────────────────────────────────────── */}
      <div ref={canvasWrapperRef} style={{ width: '100%', height: '100%' }}>
        <Canvas
          shadows={{ type: THREE.PCFSoftShadowMap }}
          camera={{ position: [0, 12, 12], fov: 55 }}
          gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.10 }}
          style={{ width: '100%', height: '100%', background: '#2a2d35' }}
        >
          <SoftShadows size={16} samples={24} focus={0.5} />
          <ambientLight intensity={0.55} color="#fff8f0" />
          <directionalLight
            position={[14, 24, 10]} intensity={2.4} color="#fff5d6"
            castShadow
            shadow-mapSize={[4096, 4096]}
            shadow-camera-near={0.5}
            shadow-camera-far={100}
            shadow-camera-left={-30}
            shadow-camera-right={30}
            shadow-camera-top={30}
            shadow-camera-bottom={-30}
            shadow-bias={-0.0003}
            shadow-normalBias={0.02}
          />
          <directionalLight position={[-12, 16, -14]} intensity={0.55} color="#b8d4ff" />
          <directionalLight position={[0, -4, 0]} intensity={0.30} color="#ffe8b0" />
          <pointLight position={[0, 8, 0]} intensity={1.2} color="#fff8e8" distance={40} decay={2} />
          <Environment preset="apartment" />

          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow onClick={handleFloorClick}>
            <planeGeometry args={[400, 400]} />
            <meshStandardMaterial color="#1e2028" roughness={0.92} metalness={0.0} />
          </mesh>

          {bounds && (
            <>
              <WoodFloor
                sizeX={bounds.sizeX} sizeZ={bounds.sizeZ}
                centerX={bounds.centerX} centerZ={bounds.centerZ}
                onClick={(e) => { e.stopPropagation(); handleFloorClick(e) }}
              />

              {/* Room floor tints — subtle colored planes per detected room */}
              {rooms.map((room) => {
                const wx = (room.bbox.min_x + room.bbox.max_x) / 2 * scale
                const wz = (room.bbox.min_y + room.bbox.max_y) / 2 * scale
                const ww = (room.bbox.max_x - room.bbox.min_x) * scale
                const wh = (room.bbox.max_y - room.bbox.min_y) * scale
                const color = ROOM_TINT_COLORS[room.type] ?? ROOM_TINT_COLORS.unknown
                return (
                  <mesh
                    key={room.id}
                    rotation={[-Math.PI / 2, 0, 0]}
                    position={[wx, 0.003, wz]}
                  >
                    <planeGeometry args={[ww, wh]} />
                    <meshBasicMaterial
                      color={color}
                      transparent
                      opacity={0.06}
                      depthWrite={false}
                    />
                  </mesh>
                )
              })}

              <ContactShadows
                position={[bounds.centerX, 0.004, bounds.centerZ]}
                width={bounds.sizeX + 6}
                height={bounds.sizeZ + 6}
                opacity={0.70}
                blur={2.8}
                far={14}
                resolution={512}
                color="#1a0e04"
              />
            </>
          )}

          {bounds && showRoof && (
            <CeilingMesh
              sizeX={bounds.sizeX} sizeZ={bounds.sizeZ}
              centerX={bounds.centerX} centerZ={bounds.centerZ}
              wallHeight={wallHeight}
            />
          )}

          {isOrbit && (
            <Grid
              args={[200, 200]}
              cellSize={1} cellThickness={0.3}
              sectionSize={5} sectionThickness={0.6}
              cellColor="#a09880" sectionColor="#807060"
              fadeDistance={80}
              position={[0, 0.012, 0]}
            />
          )}

          {elements.filter((el) => el.type === 'wall').map((el) => (
            <WallMesh
              key={el.id} el={el} scale={scale} wallHeight={wallHeight}
              onClick={tool === 'paint' ? handleWallClick : undefined}
              allWalls={elements.filter((e) => e.type === 'wall')}
            />
          ))}

          {elements.filter((el) => el.type === 'door').map((el) => (
            <DoorMesh
              key={el.id} el={el} scale={scale} wallHeight={wallHeight}
              onPaint={tool === 'paint' ? () => paintElement(el.id) : undefined}
            />
          ))}

          {elements.filter((el) => el.type === 'window').map((el) => (
            <WindowMesh key={el.id} el={el} scale={scale} wallHeight={wallHeight} />
          ))}

          {furniture.map((item) => (
            <FurnitureMesh
              key={item.id} item={item}
              onRightClick={removeFurniture}
              isSelected={item.id === selectedFurnitureId}
              onPointerDown={tool === 'select' ? (_, id) => handleFurnitureDragStart(id) : undefined}
            />
          ))}

          <DragHandler draggingId={draggingId} onMove={moveFurniture} onEnd={handleDragEnd} />

          {!tourActive && (isOrbit ? (
            <OrbitControls
              ref={orbitRef} makeDefault
              minDistance={2} maxDistance={100}
              maxPolarAngle={Math.PI / 2 - 0.02}
            />
          ) : (
            <FirstPersonControls active={!isOrbit} />
          ))}

          <EffectComposer enableNormalPass>
            <SSAO
              samples={32} radius={0.22} intensity={22}
              luminanceInfluence={0.4}
              worldDistanceThreshold={12.0} worldDistanceFalloff={1.2}
              worldProximityThreshold={0.4} worldProximityFalloff={0.08}
              blendFunction={BlendFunction.MULTIPLY}
            />
            <Bloom
              luminanceThreshold={0.80} luminanceSmoothing={0.9}
              intensity={0.50} blendFunction={BlendFunction.SCREEN}
            />
            <Vignette offset={0.32} darkness={0.48} blendFunction={BlendFunction.NORMAL} />
          </EffectComposer>

          <VirtualTour active={tourActive} center={tourCenter} radius={tourRadius} />
          <GLBExporter onReady={handleExportReady} />

          {/* HUD support components inside Canvas */}
          <CameraTracker
            stateRef={cameraStateRef}
            showBadgeRef={showBadgeFnRef}
            elementsRef={elementsRef}
            scaleRef={scaleRef}
            roomsRef={roomsRef}
          />
          <CameraFly
            targetRef={flyTargetRef}
            orbitRef={orbitRef}
            isOrbitRef={isOrbitRef}
          />
        </Canvas>
      </div>

      {/* ── HUD overlay ─────────────────────────────────────────────────── */}
      <div style={{
        position: 'absolute', inset: 0,
        pointerEvents: 'none', zIndex: 5,
        fontFamily: "'Inter', -apple-system, sans-serif",
      }}>

        {/* ── 1. Top bar ─────────────────────────────────────────────────── */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 54,
          background: 'linear-gradient(180deg, rgba(8,8,12,0.88) 0%, rgba(8,8,12,0) 100%)',
          display: 'flex', alignItems: 'center',
          justifyContent: 'space-between', padding: '0 14px',
          pointerEvents: 'none',
        }}>
          {/* Left: back button */}
          <button style={glassBtn} onClick={reset}>← New Upload</button>

          {/* Center: plan title */}
          <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13, fontWeight: 500 }}>
            Floor Plan
          </span>

          {/* Right: action buttons */}
          <div style={{ display: 'flex', gap: 6 }}>
            <button style={glassBtn} onClick={toggleRoof}>
              {showRoof ? '⬛ Ceiling' : '□ Ceiling'}
            </button>
            <button
              style={{ ...glassBtn, ...(show2DPlan ? { background: 'rgba(37,99,235,0.45)', borderColor: 'rgba(96,165,250,0.5)' } : {}) }}
              onClick={() => setShow2DPlan((v) => !v)}
            >
              2D Plan
            </button>
            <button
              style={{ ...glassBtn, ...(showTeleport ? { background: 'rgba(37,99,235,0.45)', borderColor: 'rgba(96,165,250,0.5)' } : {}) }}
              onClick={() => setShowTeleport((v) => !v)}
            >
              Rooms ▾
            </button>
          </div>
        </div>

        {/* ── 2. Room badge ───────────────────────────────────────────────── */}
        <div
          ref={badgeDivRef}
          style={{
            position: 'absolute', top: 66, left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(8,8,12,0.80)',
            color: '#fff', fontSize: 12, fontWeight: 500,
            padding: '5px 14px', borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.14)',
            opacity: 0, transition: 'opacity 0.3s',
            whiteSpace: 'nowrap',
            backdropFilter: 'blur(8px)',
          }}
        />

        {/* ── 3. Crosshair (walk mode only) ──────────────────────────────── */}
        {!isOrbit && (
          <div style={{
            position: 'absolute', top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 18, height: 18,
          }}>
            <div style={{
              position: 'absolute', top: '50%', left: 0, right: 0, height: 1,
              background: 'rgba(255,255,255,0.75)', transform: 'translateY(-50%)',
            }} />
            <div style={{
              position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1,
              background: 'rgba(255,255,255,0.75)', transform: 'translateX(-50%)',
            }} />
          </div>
        )}

        {/* ── 4. Minimap ─────────────────────────────────────────────────── */}
        <canvas
          ref={minimapRef}
          width={168} height={128}
          style={{
            position: 'absolute', bottom: 16, right: 16,
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.18)',
            display: 'block',
          }}
        />

        {/* ── 5. Enter hint ──────────────────────────────────────────────── */}
        {!isOrbit && !pointerLocked && (
          <div
            style={{
              position: 'absolute', bottom: 72, left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(8,8,12,0.78)',
              color: 'rgba(255,255,255,0.82)',
              fontSize: 12, fontWeight: 400,
              padding: '6px 16px', borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.12)',
              backdropFilter: 'blur(8px)',
              cursor: 'pointer', pointerEvents: 'all',
              whiteSpace: 'nowrap',
            }}
            onClick={() => {
              const canvas = canvasWrapperRef.current?.querySelector('canvas')
              canvas?.click()
            }}
          >
            🖱 Click to enter · WASD / arrows · Mouse to look
          </div>
        )}

        {/* ── 6. Teleport panel ──────────────────────────────────────────── */}
        <div style={{
          position: 'absolute', right: 0, top: 54,
          width: 200,
          background: 'rgba(8,8,12,0.82)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          borderLeft: '1px solid rgba(255,255,255,0.10)',
          transform: showTeleport ? 'translateX(0)' : 'translateX(100%)',
          transition: 'transform 0.22s ease',
          pointerEvents: showTeleport ? 'all' : 'none',
          padding: '14px 12px',
          display: 'flex', flexDirection: 'column', gap: 8,
        }}>
          <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: 11, fontWeight: 600,
            textTransform: 'uppercase', letterSpacing: 1, margin: 0 }}>
            Teleport to
          </p>
          {[
            { label: `Walls (${wallEls.length})`,   group: wallEls },
            { label: `Doors (${doorEls.length})`,   group: doorEls },
            { label: `Windows (${windowEls.length})`, group: windowEls },
          ].map(({ label, group }) => (
            <button
              key={label}
              disabled={group.length === 0}
              onClick={() => flyToGroup(group)}
              style={{
                background: 'rgba(255,255,255,0.07)',
                border: '1px solid rgba(255,255,255,0.12)',
                color: group.length === 0 ? 'rgba(255,255,255,0.3)' : '#fff',
                borderRadius: 8, padding: '8px 12px',
                cursor: group.length === 0 ? 'default' : 'pointer',
                fontSize: 13, fontWeight: 500, textAlign: 'left',
                fontFamily: "'Inter', sans-serif",
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ── 7. 2D Plan overlay ─────────────────────────────────────────── */}
        {show2DPlan && (
          <div style={{
            position: 'absolute', inset: 0,
            pointerEvents: 'all',
          }}>
            <canvas
              ref={planCanvasRef}
              style={{ display: 'block', width: '100%', height: '100%' }}
            />
            <button
              onClick={() => setShow2DPlan(false)}
              style={{
                position: 'absolute', top: 16, right: 16,
                ...glassBtn,
                fontSize: 13, padding: '6px 14px',
              }}
            >
              ✕ Close
            </button>
            <div style={{
              position: 'absolute', bottom: 20, left: '50%',
              transform: 'translateX(-50%)',
              color: 'rgba(255,255,255,0.45)', fontSize: 11,
              display: 'flex', gap: 18,
            }}>
              <span>
                <span style={{ display: 'inline-block', width: 10, height: 10, background: 'rgba(210,205,195,0.9)', marginRight: 5, verticalAlign: 'middle' }} />
                Wall
              </span>
              <span>
                <span style={{ display: 'inline-block', width: 10, height: 10, background: 'rgba(74,222,128,0.85)', marginRight: 5, verticalAlign: 'middle' }} />
                Door
              </span>
              <span>
                <span style={{ display: 'inline-block', width: 10, height: 10, background: 'rgba(96,165,250,0.85)', marginRight: 5, verticalAlign: 'middle' }} />
                Window
              </span>
              <span>
                <span style={{ display: 'inline-block', width: 10, height: 10, background: '#ef4444', borderRadius: '50%', marginRight: 5, verticalAlign: 'middle' }} />
                Camera
              </span>
            </div>
          </div>
        )}

        {/* ── Existing bottom buttons (kept) ─────────────────────────────── */}
        <button
          onClick={() => setTourActive((v) => !v)}
          style={{
            ...glassBtn,
            position: 'absolute', bottom: 20, right: showTeleport ? 216 : 16,
            transition: 'right 0.22s ease',
            background: tourActive
              ? 'rgba(220,38,38,0.45)'
              : 'rgba(124,58,237,0.45)',
            borderColor: tourActive
              ? 'rgba(248,113,113,0.4)'
              : 'rgba(167,139,250,0.4)',
            padding: '9px 18px',
            fontSize: 13, fontWeight: 700, letterSpacing: 0.5,
            boxShadow: '0 4px 16px rgba(0,0,0,0.5)',
          }}
        >
          {tourActive ? '⏹ Stop Tour' : '🎥 360° Virtual Tour'}
        </button>

        <button
          onClick={() => exportFnRef.current?.()}
          title="Download 3D scene as GLB"
          style={{
            ...glassBtn,
            position: 'absolute', bottom: 20, left: 16,
            background: 'rgba(5,150,105,0.45)',
            borderColor: 'rgba(52,211,153,0.4)',
            padding: '9px 18px',
            fontSize: 13, fontWeight: 700, letterSpacing: 0.5,
            boxShadow: '0 4px 16px rgba(0,0,0,0.5)',
          }}
        >
          💾 Save GLB
        </button>

      </div>
    </div>
  )
}
