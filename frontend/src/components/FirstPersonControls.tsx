import { useEffect, useRef } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import { PointerLockControls } from '@react-three/drei'
import * as THREE from 'three'
import type { PointerLockControls as PLCImpl } from 'three-stdlib'

const EYE_HEIGHT  = 1.62  // metres
const WALK_SPEED  = 4.5
const RUN_SPEED   = 8.0
const BOB_FREQ    = 2.2
const BOB_AMP     = 0.035
const ACCEL       = 18     // how fast velocity ramps up
const DECEL       = 14     // how fast it damps down

interface Props {
  active: boolean
}

export function FirstPersonControls({ active }: Props) {
  const { camera } = useThree()
  const plcRef  = useRef<PLCImpl>(null)
  const keys    = useRef({ w: false, a: false, s: false, d: false, shift: false })
  const vel     = useRef(new THREE.Vector3())
  const forward = useRef(new THREE.Vector3())
  const right   = useRef(new THREE.Vector3())
  const bobT    = useRef(0)

  useEffect(() => {
    if (active) {
      camera.position.y = EYE_HEIGHT
      vel.current.set(0, 0, 0)
      bobT.current = 0
    }
  }, [active, camera])

  useEffect(() => {
    if (!active) return
    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp')    keys.current.w = true
      if (e.code === 'KeyS' || e.code === 'ArrowDown')  keys.current.s = true
      if (e.code === 'KeyA' || e.code === 'ArrowLeft')  keys.current.a = true
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.current.d = true
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.current.shift = true
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp')    keys.current.w = false
      if (e.code === 'KeyS' || e.code === 'ArrowDown')  keys.current.s = false
      if (e.code === 'KeyA' || e.code === 'ArrowLeft')  keys.current.a = false
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.current.d = false
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.current.shift = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup',   up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup',   up)
      keys.current = { w: false, a: false, s: false, d: false, shift: false }
    }
  }, [active])

  useFrame((_, delta) => {
    if (!active || !plcRef.current?.isLocked) return

    const speed = keys.current.shift ? RUN_SPEED : WALK_SPEED

    // Desired direction
    camera.getWorldDirection(forward.current)
    forward.current.y = 0
    forward.current.normalize()
    right.current.crossVectors(forward.current, camera.up).normalize()

    const desired = new THREE.Vector3()
    if (keys.current.w) desired.addScaledVector(forward.current,  1)
    if (keys.current.s) desired.addScaledVector(forward.current, -1)
    if (keys.current.a) desired.addScaledVector(right.current,   -1)
    if (keys.current.d) desired.addScaledVector(right.current,    1)

    const moving = desired.lengthSq() > 0
    if (moving) {
      desired.normalize().multiplyScalar(speed)
      vel.current.lerp(desired, Math.min(1, ACCEL * delta))
    } else {
      vel.current.lerp(new THREE.Vector3(), Math.min(1, DECEL * delta))
    }

    camera.position.addScaledVector(vel.current, delta)

    // Head bob
    const spd = vel.current.length()
    if (spd > 0.3) {
      bobT.current += delta * BOB_FREQ * (spd / WALK_SPEED)
      const bob = Math.sin(bobT.current * Math.PI * 2) * BOB_AMP * Math.min(spd / WALK_SPEED, 1)
      camera.position.y = EYE_HEIGHT + bob
    } else {
      bobT.current = 0
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, EYE_HEIGHT, 8 * delta)
    }
  })

  if (!active) return null
  return <PointerLockControls ref={plcRef} />
}
