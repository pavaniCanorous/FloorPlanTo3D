import { useMemo, useState, useEffect, useRef } from 'react'
import * as THREE from 'three'
import { Canvas, ThreeEvent, useThree } from '@react-three/fiber'
import { OrbitControls, Grid, Environment } from '@react-three/drei'
import { useSceneStore } from '../store/sceneStore'
import { WallMesh } from './WallMesh'
import { DoorMesh } from './DoorMesh'
import { WindowMesh } from './WindowMesh'
import { FurnitureMesh } from './FurnitureMesh'
import { FirstPersonControls } from './FirstPersonControls'
import type { SceneElement, FurnitureType } from '../types'

// ── Procedural wood-plank texture ─────────────────────────────────────────

function makeWoodTexture(sizeX: number, sizeZ: number): THREE.CanvasTexture {
  const S = 512
  const canvas = document.createElement('canvas')
  canvas.width = S
  canvas.height = S
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#B8874A'
  ctx.fillRect(0, 0, S, S)

  const nPlanks = 4
  const pH = S / nPlanks

  for (let pi = 0; pi < nPlanks; pi++) {
    const y0 = pi * pH

    const v = (Math.random() - 0.5) * 18
    ctx.fillStyle = v > 0 ? `rgba(255,220,140,${v / 255})` : `rgba(50,20,0,${-v / 255})`
    ctx.fillRect(0, y0 + 2, S, pH - 4)

    for (let g = 0; g < 28; g++) {
      const gy = y0 + 4 + Math.random() * (pH - 8)
      ctx.strokeStyle = `rgba(65,30,5,${0.04 + Math.random() * 0.11})`
      ctx.lineWidth = 0.4 + Math.random() * 1.6
      ctx.beginPath()
      ctx.moveTo(0, gy)
      ctx.bezierCurveTo(
        S * 0.33, gy + (Math.random() - 0.5) * 5,
        S * 0.66, gy + (Math.random() - 0.5) * 5,
        S,        gy + (Math.random() - 0.5) * 5,
      )
      ctx.stroke()
    }

    ctx.fillStyle = 'rgba(30,12,0,0.80)'
    ctx.fillRect(0, y0 + pH - 2, S, 2)
    ctx.fillStyle = 'rgba(200,160,80,0.25)'
    ctx.fillRect(0, y0, S, 1)
  }

  const vg = ctx.createLinearGradient(0, 0, S, 0)
  vg.addColorStop(0,    'rgba(0,0,0,0.12)')
  vg.addColorStop(0.06, 'rgba(0,0,0,0)')
  vg.addColorStop(0.94, 'rgba(0,0,0,0)')
  vg.addColorStop(1,    'rgba(0,0,0,0.10)')
  ctx.fillStyle = vg
  ctx.fillRect(0, 0, S, S)

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping

  const plankWidth = 0.35
  const tileSize   = plankWidth * nPlanks
  tex.repeat.set(sizeX / tileSize, sizeZ / tileSize)
  tex.needsUpdate = true
  return tex
}

// ── Floor plan bounds (3D coords) ─────────────────────────────────────────

function useFloorPlanBounds(elements: SceneElement[], scale: number) {
  return useMemo(() => {
    if (elements.length === 0) return null

    let minBX = Infinity, maxBX = -Infinity
    let minBY = Infinity, maxBY = -Infinity

    for (const el of elements) {
      minBX = Math.min(minBX, el.bbox.x1)
      maxBX = Math.max(maxBX, el.bbox.x2)
      minBY = Math.min(minBY, el.bbox.y1)
      maxBY = Math.max(maxBY, el.bbox.y2)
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
    const wallThick = thicknesses.length > 0
      ? thicknesses.reduce((a, b) => a + b) / thicknesses.length
      : 0.28

    return { sizeX, sizeZ, centerX, centerZ, wallThick }
  }, [elements, scale])
}

// ── Helpers ───────────────────────────────────────────────────────────────

function makeSegments(lo: number, hi: number, holes: [number, number][]): [number, number][] {
  const sorted = [...holes].sort((a, b) => a[0] - b[0])
  const segs: [number, number][] = []
  let cur = lo
  for (const [hs, he] of sorted) {
    if (hs > cur + 0.005) segs.push([cur, hs])
    cur = Math.max(cur, he)
  }
  if (cur < hi - 0.005) segs.push([cur, hi])
  return segs
}

// ── Closure walls — 4 perimeter walls with gaps for outer doors/windows ───

function BoundaryWalls({
  sizeX, sizeZ, centerX, centerZ, wallThick, wallHeight, elements, scale,
}: {
  sizeX: number; sizeZ: number
  centerX: number; centerZ: number
  wallThick: number; wallHeight: number
  elements: SceneElement[]; scale: number
}) {
  const t   = wallThick
  const minX = centerX - sizeX / 2
  const maxX = centerX + sizeX / 2
  const minZ = centerZ - sizeZ / 2
  const maxZ = centerZ + sizeZ / 2

  // Only doors and windows punch gaps
  const openings = elements.filter((e) => e.type === 'door' || e.type === 'window')

  // Convert to 3D coords, normalising so x1≤x2, z1≤z2 (API may return inverted bboxes)
  const o3 = openings.map((el) => ({
    x1: Math.min(el.bbox.x1, el.bbox.x2) * scale,
    x2: Math.max(el.bbox.x1, el.bbox.x2) * scale,
    z1: Math.min(el.bbox.y1, el.bbox.y2) * scale,
    z2: Math.max(el.bbox.y1, el.bbox.y2) * scale,
  }))

  // Generous tolerance: ≥4 wall-thicknesses, ≥12% of shorter plan dimension, ≥0.6 m
  const TOL = Math.max(t * 4, Math.min(sizeX, sizeZ) * 0.12, 0.6)
  const expand = t * 0.8

  const thinX = (e: { x1: number; x2: number }) => e.x2 - e.x1 < t * 3.5
  const thinZ = (e: { z1: number; z2: number }) => e.z2 - e.z1 < t * 3.5

  const nearX = (e: { x1: number; x2: number }, face: number) =>
    e.x1 < face + TOL && e.x2 > face - TOL
  const nearZ = (e: { z1: number; z2: number }, face: number) =>
    e.z1 < face + TOL && e.z2 > face - TOL

  const gapsMinX = o3
    .filter((e) => thinX(e) && nearX(e, minX))
    .map((e): [number, number] => [e.z1 - expand, e.z2 + expand])

  const gapsMaxX = o3
    .filter((e) => thinX(e) && nearX(e, maxX))
    .map((e): [number, number] => [e.z1 - expand, e.z2 + expand])

  const gapsMinZ = o3
    .filter((e) => thinZ(e) && nearZ(e, minZ))
    .map((e): [number, number] => [e.x1 - expand, e.x2 + expand])

  const gapsMaxZ = o3
    .filter((e) => thinZ(e) && nearZ(e, maxZ))
    .map((e): [number, number] => [e.x1 - expand, e.x2 + expand])

  const zLo = minZ - t
  const zHi = maxZ + t

  const WallSeg = ({ pos, size }: { pos: [number, number, number]; size: [number, number, number] }) => (
    <mesh position={pos} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color="#c8c8c8" roughness={0.8} />
    </mesh>
  )

  return (
    <>
      {makeSegments(zLo, zHi, gapsMinX).map(([s, e], i) => (
        <WallSeg key={`nx${i}`}
          pos={[minX - t / 2, wallHeight / 2, (s + e) / 2]}
          size={[t, wallHeight, e - s]}
        />
      ))}

      {makeSegments(zLo, zHi, gapsMaxX).map(([s, e], i) => (
        <WallSeg key={`px${i}`}
          pos={[maxX + t / 2, wallHeight / 2, (s + e) / 2]}
          size={[t, wallHeight, e - s]}
        />
      ))}

      {makeSegments(minX, maxX, gapsMinZ).map(([s, e], i) => (
        <WallSeg key={`nz${i}`}
          pos={[(s + e) / 2, wallHeight / 2, minZ - t / 2]}
          size={[e - s, wallHeight, t]}
        />
      ))}

      {makeSegments(minX, maxX, gapsMaxZ).map(([s, e], i) => (
        <WallSeg key={`pz${i}`}
          pos={[(s + e) / 2, wallHeight / 2, maxZ + t / 2]}
          size={[e - s, wallHeight, t]}
        />
      ))}
    </>
  )
}

// ── Wood floor ────────────────────────────────────────────────────────────

function WoodFloor({
  sizeX, sizeZ, centerX, centerZ, onClick,
}: {
  sizeX: number; sizeZ: number
  centerX: number; centerZ: number
  onClick: (e: ThreeEvent<MouseEvent>) => void
}) {
  const woodTex = useMemo(
    () => makeWoodTexture(sizeX, sizeZ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[centerX, 0.002, centerZ]}
      receiveShadow
      onClick={onClick}
    >
      <planeGeometry args={[sizeX, sizeZ]} />
      <meshStandardMaterial map={woodTex} roughness={0.72} metalness={0.0} />
    </mesh>
  )
}

// ── Roof slab (togglable) ─────────────────────────────────────────────────

function RoofMesh({
  sizeX, sizeZ, centerX, centerZ, wallHeight,
}: {
  sizeX: number; sizeZ: number
  centerX: number; centerZ: number
  wallHeight: number
}) {
  const overhang = 0.5
  return (
    <mesh position={[centerX, wallHeight + 0.12, centerZ]} castShadow receiveShadow>
      <boxGeometry args={[sizeX + overhang * 2, 0.24, sizeZ + overhang * 2]} />
      <meshStandardMaterial color="#c8c8c8" roughness={0.8} />
    </mesh>
  )
}

// ── Drag handler (must live inside Canvas to access useThree) ─────────────

function DragHandler({ draggingId, onMove, onEnd }: {
  draggingId: string | null
  onMove: (id: string, pos: [number, number, number]) => void
  onEnd: () => void
}) {
  const { gl, raycaster, camera } = useThree()
  const floor = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), [])
  const hit   = useMemo(() => new THREE.Vector3(), [])

  // Use refs so the effect doesn't need to re-register on every render
  const onMoveRef = useRef(onMove)
  const onEndRef  = useRef(onEnd)
  onMoveRef.current = onMove
  onEndRef.current  = onEnd

  useEffect(() => {
    if (!draggingId) return
    const id = draggingId
    const el = gl.domElement

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      raycaster.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - r.left) / r.width)  *  2 - 1,
         -((e.clientY - r.top)  / r.height) *  2 + 1,
        ),
        camera,
      )
      if (raycaster.ray.intersectPlane(floor, hit)) {
        onMoveRef.current(id, [hit.x, 0, hit.z])
      }
    }
    const onUp = () => onEndRef.current()

    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup',   onUp)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup',   onUp)
    }
  }, [draggingId, gl, raycaster, camera, floor, hit])

  return null
}

// ── Scene ─────────────────────────────────────────────────────────────────

export function Scene3D() {
  const {
    elements, furniture, scale, wallHeight,
    viewMode, tool, selectedFurnitureType, selectedFurnitureId,
    paintElement, addFurniture, removeFurniture,
    selectFurniture, moveFurniture, rotateFurniture,
    showRoof,
  } = useSceneStore()

  const bounds = useFloorPlanBounds(elements, scale)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const orbitRef = useRef<any>(null)
  const isOrbit = viewMode === 'orbit'

  // Scroll wheel rotates selected furniture freely (any degree)
  useEffect(() => {
    if (!selectedFurnitureId || tool !== 'select') return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // ~3° per scroll unit, direction matches natural scroll
      const delta = (e.deltaY / 100) * (Math.PI / 60)
      rotateFurniture(selectedFurnitureId, delta)
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => window.removeEventListener('wheel', onWheel)
  }, [selectedFurnitureId, tool, rotateFurniture])

  // Keyboard: Escape to deselect
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') selectFurniture(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectFurniture])

  const handleWallClick = (_e: ThreeEvent<MouseEvent>, id: string) => {
    if (tool === 'paint') paintElement(id)
  }

  const handleFloorClick = (e: ThreeEvent<MouseEvent>) => {
    if (tool === 'furniture' && selectedFurnitureType) {
      const { x, z } = e.point
      addFurniture(selectedFurnitureType as FurnitureType, [x, 0, z])
    } else if (tool === 'select') {
      selectFurniture(null)
    }
  }

  const handleFurnitureDragStart = (id: string) => {
    selectFurniture(id)
    setDraggingId(id)
    document.body.style.cursor = 'grabbing'
    if (orbitRef.current) orbitRef.current.enabled = false

    // Register pointerup immediately (synchronously during the pointerdown event)
    // so it is always caught even for quick clicks before React re-renders
    const cleanup = () => {
      setDraggingId(null)
      document.body.style.cursor = ''
      if (orbitRef.current) orbitRef.current.enabled = true
    }
    window.addEventListener('pointerup', cleanup, { once: true })
  }

  const handleDragEnd = () => {
    setDraggingId(null)
    document.body.style.cursor = ''
    if (orbitRef.current) orbitRef.current.enabled = isOrbit
  }

  return (
    <Canvas
      shadows
      camera={{ position: [0, 12, 12], fov: 60 }}
      style={{ width: '100%', height: '100%', background: '#1a1a2e' }}
    >
      {/* Lighting */}
      <ambientLight intensity={0.55} />
      <directionalLight
        position={[10, 20, 10]} intensity={1.2}
        castShadow
        shadow-mapSize={[2048, 2048]}
      />
      <directionalLight position={[-10, 10, -10]} intensity={0.3} />

      {/* Environment */}
      <Environment preset="apartment" />

      {/* Dark base plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow onClick={handleFloorClick}>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#1e1e1e" roughness={0.9} />
      </mesh>

      {/* Wood floor — within floor plan bounds */}
      {bounds && (
        <WoodFloor
          sizeX={bounds.sizeX}
          sizeZ={bounds.sizeZ}
          centerX={bounds.centerX}
          centerZ={bounds.centerZ}
          onClick={(e) => { e.stopPropagation(); handleFloorClick(e) }}
        />
      )}

      {/* Closure walls */}
      {bounds && (
        <BoundaryWalls
          sizeX={bounds.sizeX}
          sizeZ={bounds.sizeZ}
          centerX={bounds.centerX}
          centerZ={bounds.centerZ}
          wallThick={bounds.wallThick}
          wallHeight={wallHeight}
          elements={elements}
          scale={scale}
        />
      )}

      {/* Roof (togglable) */}
      {bounds && showRoof && (
        <RoofMesh
          sizeX={bounds.sizeX}
          sizeZ={bounds.sizeZ}
          centerX={bounds.centerX}
          centerZ={bounds.centerZ}
          wallHeight={wallHeight}
        />
      )}

      {/* Grid helper */}
      {isOrbit && (
        <Grid
          args={[200, 200]}
          cellSize={1}
          cellThickness={0.4}
          sectionSize={5}
          sectionThickness={0.8}
          cellColor="#333"
          sectionColor="#555"
          fadeDistance={80}
          position={[0, 0.012, 0]}
        />
      )}

      {/* Walls */}
      {elements.filter((el) => el.type === 'wall').map((el) => (
        <WallMesh
          key={el.id}
          el={el}
          scale={scale}
          wallHeight={wallHeight}
          onClick={tool === 'paint' ? handleWallClick : undefined}
        />
      ))}

      {/* Doors */}
      {elements.filter((el) => el.type === 'door').map((el) => (
        <DoorMesh
          key={el.id}
          el={el}
          scale={scale}
          wallHeight={wallHeight}
          onPaint={tool === 'paint' ? () => paintElement(el.id) : undefined}
        />
      ))}

      {/* Windows */}
      {elements.filter((el) => el.type === 'window').map((el) => (
        <WindowMesh
          key={el.id}
          el={el}
          scale={scale}
          wallHeight={wallHeight}
        />
      ))}

      {/* Furniture */}
      {furniture.map((item) => (
        <FurnitureMesh
          key={item.id}
          item={item}
          onRightClick={removeFurniture}
          isSelected={item.id === selectedFurnitureId}
          onPointerDown={tool === 'select'
            ? (_, id) => handleFurnitureDragStart(id)
            : undefined}
        />
      ))}

      {/* Drag handler — raycasts against Y=0 plane via native pointer events */}
      <DragHandler
        draggingId={draggingId}
        onMove={moveFurniture}
        onEnd={handleDragEnd}
      />

      {/* Controls */}
      {isOrbit ? (
        <OrbitControls
          ref={orbitRef}
          makeDefault
          minDistance={2}
          maxDistance={100}
          maxPolarAngle={Math.PI / 2 - 0.05}
        />
      ) : (
        <FirstPersonControls active={!isOrbit} />
      )}
    </Canvas>
  )
}
