import type { SceneElement } from '../types'

interface Props {
  el: SceneElement
  scale: number
  wallHeight: number
}

const FRAME = '#F0EFEA'   // white PVC frame
const GLASS = '#A8D4E8'   // light sky-blue glass
const SILL  = '#D8D0C0'   // concrete/stone sill

function M({ p, s, c, r = 0.4, m = 0, t = false, o = 1 }: {
  p: [number, number, number]; s: [number, number, number]
  c: string; r?: number; m?: number; t?: boolean; o?: number
}) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial
        color={c} roughness={r} metalness={m}
        transparent={t} opacity={o}
      />
    </mesh>
  )
}

export function WindowMesh({ el, scale, wallHeight }: Props) {
  const { x1, y1, x2, y2 } = el.bbox

  const sx = Math.abs(x2 - x1) * scale   // 3D X size
  const sz = Math.abs(y2 - y1) * scale   // 3D Z size
  const cx = (x1 + x2) / 2 * scale
  const cz = (y1 + y2) / 2 * scale

  const alongX = sx >= sz
  const winW = Math.max(sx, sz)
  const wallT = Math.max(Math.min(sx, sz), 0.08)

  const ft   = Math.max(0.04, wallT * 0.18)   // frame bar width
  const gt   = 0.018                           // glass thickness
  const st   = Math.max(0.05, wallT * 0.5)    // sill depth (protrusion)

  // Window sits from 0.9m up to wallHeight - 0.15m (standard window height)
  const winBot = wallHeight * 0.3      // bottom of window opening
  const winTop = wallHeight - 0.1      // top of window opening
  const winH   = winTop - winBot       // height of glass area

  const glassColor = el.color ?? GLASS

  return (
    <group position={[cx, 0, cz]}>
      {alongX ? (
        <WindowAlongX
          winW={winW} wallT={wallT} winBot={winBot} winTop={winTop} winH={winH} wallHeight={wallHeight}
          ft={ft} gt={gt} st={st}
          glassColor={glassColor}
        />
      ) : (
        <WindowAlongZ
          winW={winW} wallT={wallT} winBot={winBot} winTop={winTop} winH={winH} wallHeight={wallHeight}
          ft={ft} gt={gt} st={st}
          glassColor={glassColor}
        />
      )}
    </group>
  )
}

// ── Window along X axis ───────────────────────────────────────────────────

function WindowAlongX({ winW, wallT, winBot, winTop, winH, wallHeight, ft, gt, st, glassColor }: {
  winW: number; wallT: number
  winBot: number; winTop: number; winH: number; wallHeight: number
  ft: number; gt: number; st: number
  glassColor: string
}) {
  const midY = winBot + winH / 2
  const openW = winW - ft * 2

  // Wall fill above and below window
  const wallFillMat = { color: '#c8c8c8', roughness: 0.8 }

  return (
    <>
      {/* Wall below window */}
      <mesh position={[0, winBot / 2, 0]} receiveShadow>
        <boxGeometry args={[winW, winBot, wallT]} />
        <meshStandardMaterial {...wallFillMat} />
      </mesh>

      {/* Wall above window */}
      {wallHeight - winTop > 0.01 && (
        <mesh position={[0, winTop + (wallHeight - winTop) / 2, 0]} receiveShadow>
          <boxGeometry args={[winW, wallHeight - winTop, wallT]} />
          <meshStandardMaterial {...wallFillMat} />
        </mesh>
      )}

      {/* ── Frame ─────────────────────────────────────────────────────── */}
      {/* Left post */}
      <M p={[-(winW / 2 - ft / 2), midY, 0]}   s={[ft, winH + ft, wallT]} c={FRAME} />
      {/* Right post */}
      <M p={[ winW / 2 - ft / 2,  midY, 0]}   s={[ft, winH + ft, wallT]} c={FRAME} />
      {/* Top rail */}
      <M p={[0, winTop - ft / 2,  0]}           s={[winW, ft, wallT]}      c={FRAME} />
      {/* Bottom rail */}
      <M p={[0, winBot + ft / 2,  0]}           s={[winW, ft, wallT]}      c={FRAME} />
      {/* Centre mullion */}
      <M p={[0, midY, 0]}                        s={[ft * 0.6, winH, wallT * 0.6]} c={FRAME} />
      {/* Horizontal rail (mid height) */}
      <M p={[0, midY, 0]}                        s={[openW, ft * 0.6, wallT * 0.6]} c={FRAME} />

      {/* ── Glass panes (4 quadrants) ──────────────────────────────────── */}
      {[[-openW / 4, (midY + winTop - ft) / 2], [openW / 4, (midY + winTop - ft) / 2],
        [-openW / 4, (winBot + ft + midY) / 2], [openW / 4, (winBot + ft + midY) / 2],
      ].map(([gx, gy], i) => (
        <mesh key={i} position={[gx, gy, 0]}>
          <boxGeometry args={[openW / 2 - ft * 0.3, winH / 2 - ft * 0.3, gt]} />
          <meshStandardMaterial color={glassColor} transparent opacity={0.28} roughness={0.0} metalness={0.1} envMapIntensity={1.5} />
        </mesh>
      ))}

      {/* ── Window sill (protrudes outward on both sides) ─────────────── */}
      <M p={[0, winBot - ft / 2 - 0.01, -wallT / 2 - st / 2 + 0.01]}
         s={[winW + ft, ft * 0.6, st]}
         c={SILL} r={0.6}
      />
      <M p={[0, winBot - ft / 2 - 0.01,  wallT / 2 + st / 2 - 0.01]}
         s={[winW + ft, ft * 0.6, st]}
         c={SILL} r={0.6}
      />
    </>
  )
}

// ── Window along Z axis ───────────────────────────────────────────────────

function WindowAlongZ({ winW, wallT, winBot, winTop, winH, wallHeight, ft, gt, st, glassColor }: {
  winW: number; wallT: number
  winBot: number; winTop: number; winH: number; wallHeight: number
  ft: number; gt: number; st: number
  glassColor: string
}) {
  const midY = winBot + winH / 2
  const openW = winW - ft * 2
  const wallFillMat = { color: '#c8c8c8', roughness: 0.8 }

  return (
    <>
      {/* Wall below */}
      <mesh position={[0, winBot / 2, 0]} receiveShadow>
        <boxGeometry args={[wallT, winBot, winW]} />
        <meshStandardMaterial {...wallFillMat} />
      </mesh>
      {/* Wall above */}
      {wallHeight - winTop > 0.01 && (
        <mesh position={[0, winTop + (wallHeight - winTop) / 2, 0]} receiveShadow>
          <boxGeometry args={[wallT, wallHeight - winTop, winW]} />
          <meshStandardMaterial {...wallFillMat} />
        </mesh>
      )}

      {/* Frame */}
      <M p={[0, midY, -(winW / 2 - ft / 2)]} s={[wallT, winH + ft, ft]}      c={FRAME} />
      <M p={[0, midY,  winW / 2 - ft / 2]}   s={[wallT, winH + ft, ft]}      c={FRAME} />
      <M p={[0, winTop - ft / 2, 0]}          s={[wallT, ft, winW]}           c={FRAME} />
      <M p={[0, winBot + ft / 2, 0]}          s={[wallT, ft, winW]}           c={FRAME} />
      <M p={[0, midY, 0]}                     s={[wallT * 0.6, winH, ft * 0.6]} c={FRAME} />
      <M p={[0, midY, 0]}                     s={[wallT * 0.6, ft * 0.6, openW]} c={FRAME} />

      {/* Glass panes */}
      {[[-(openW / 4), (midY + winTop - ft) / 2], [openW / 4, (midY + winTop - ft) / 2],
        [-(openW / 4), (winBot + ft + midY) / 2], [openW / 4, (winBot + ft + midY) / 2],
      ].map(([gz, gy], i) => (
        <mesh key={i} position={[0, gy, gz]}>
          <boxGeometry args={[gt, winH / 2 - ft * 0.3, openW / 2 - ft * 0.3]} />
          <meshStandardMaterial color={glassColor} transparent opacity={0.28} roughness={0.0} metalness={0.1} envMapIntensity={1.5} />
        </mesh>
      ))}

      {/* Sills */}
      <M p={[-wallT / 2 - st / 2 + 0.01, winBot - ft / 2 - 0.01, 0]}
         s={[st, ft * 0.6, winW + ft]}
         c={SILL} r={0.6}
      />
      <M p={[ wallT / 2 + st / 2 - 0.01, winBot - ft / 2 - 0.01, 0]}
         s={[st, ft * 0.6, winW + ft]}
         c={SILL} r={0.6}
      />
    </>
  )
}
