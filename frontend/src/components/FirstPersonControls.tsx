import { useEffect, useRef } from 'react'
import { useThree, useFrame } from '@react-three/fiber'
import { PointerLockControls } from '@react-three/drei'
import * as THREE from 'three'
import type { PointerLockControls as PLCImpl } from 'three-stdlib'

interface Props {
  active: boolean
}

export function FirstPersonControls({ active }: Props) {
  const { camera } = useThree()
  const plcRef = useRef<PLCImpl>(null)
  const keys = useRef({ w: false, a: false, s: false, d: false })
  const forward = useRef(new THREE.Vector3())
  const right = useRef(new THREE.Vector3())

  // Set initial camera height
  useEffect(() => {
    if (active) {
      camera.position.y = 1.6  // eye height
    }
  }, [active, camera])

  useEffect(() => {
    if (!active) return
    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyW') keys.current.w = true
      if (e.code === 'KeyS') keys.current.s = true
      if (e.code === 'KeyA') keys.current.a = true
      if (e.code === 'KeyD') keys.current.d = true
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'KeyW') keys.current.w = false
      if (e.code === 'KeyS') keys.current.s = false
      if (e.code === 'KeyA') keys.current.a = false
      if (e.code === 'KeyD') keys.current.d = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      keys.current = { w: false, a: false, s: false, d: false }
    }
  }, [active])

  useFrame((_, delta) => {
    if (!active || !plcRef.current?.isLocked) return
    const speed = 4 * delta
    camera.getWorldDirection(forward.current)
    forward.current.y = 0
    forward.current.normalize()
    right.current.crossVectors(forward.current, camera.up).normalize()

    if (keys.current.w) camera.position.addScaledVector(forward.current,  speed)
    if (keys.current.s) camera.position.addScaledVector(forward.current, -speed)
    if (keys.current.a) camera.position.addScaledVector(right.current,   -speed)
    if (keys.current.d) camera.position.addScaledVector(right.current,    speed)
    camera.position.y = 1.6  // lock to eye height
  })

  if (!active) return null
  return <PointerLockControls ref={plcRef} />
}
