import React from 'react'
import { useSceneStore } from '../store/sceneStore'

export function WalkHint() {
  const { viewMode } = useSceneStore()
  if (viewMode !== 'firstperson') return null
  return (
    <div style={s.hint}>
      <strong>Click the scene</strong> to lock mouse · <strong>WASD</strong> to move · <strong>Esc</strong> to unlock
    </div>
  )
}

const s: Record<string, React.CSSProperties> = {
  hint: {
    position: 'absolute', top: 64, left: '50%', transform: 'translateX(-50%)',
    background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)',
    border: '1px solid #374151', borderRadius: 10,
    padding: '8px 18px', fontSize: 13, color: '#d1d5db',
    pointerEvents: 'none', zIndex: 10, whiteSpace: 'nowrap',
  },
}
