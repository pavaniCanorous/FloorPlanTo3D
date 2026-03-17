/**
 * VirtualTour — smooth auto-orbit camera around the floor plan centre.
 * Uses useFrame to drive the camera directly; OrbitControls must be
 * disabled by the parent while this is active.
 */
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'

interface Props {
  active: boolean
  /** World-space centre of the floor plan */
  center: [number, number, number]
  /** Half-diagonal of the floor plan (used to set orbit radius) */
  radius: number
}

export function VirtualTour({ active, center, radius }: Props) {
  const { camera } = useThree()
  const angle  = useRef(0)
  const tgt    = useRef(new THREE.Vector3())
  const lookAt = useRef(new THREE.Vector3())

  useEffect(() => {
    if (!active) return
    // Initialise orbit angle from wherever the camera currently is
    const cx = center[0], cz = center[2]
    angle.current = Math.atan2(camera.position.z - cz, camera.position.x - cx)
  }, [active, center, camera])

  useFrame((_, delta) => {
    if (!active) return

    // ~35 s for a full 360 °
    angle.current += delta * 0.18

    const r = Math.max(radius, 6) * 1.55
    const h = r * 0.50   // 50 % elevation — nice wide-angle overview

    tgt.current.set(
      center[0] + Math.cos(angle.current) * r,
      center[1] + h,
      center[2] + Math.sin(angle.current) * r,
    )
    lookAt.current.set(center[0], center[1] + 1.4, center[2])

    // Smooth chase so the start of the tour doesn't snap
    camera.position.lerp(tgt.current, Math.min(delta * 2.5, 0.07))
    camera.lookAt(lookAt.current)
  })

  return null
}
