import React from 'react'
import { useSceneStore } from '../store/sceneStore'
import { FURNITURE_CATALOG } from './FurnitureMesh'
import type { FurnitureType } from '../types'

export function FurniturePanel() {
  const { tool, selectedFurnitureType, setSelectedFurniture } = useSceneStore()
  if (tool !== 'furniture') return null

  return (
    <div style={s.panel}>
      <div style={s.title}>Select furniture</div>
      <div style={s.hint}>Then click on the floor to place it.<br/>Right-click placed items to remove.</div>
      <div style={s.grid}>
        {(Object.entries(FURNITURE_CATALOG) as [FurnitureType, typeof FURNITURE_CATALOG[FurnitureType]][]).map(
          ([type, cfg]) => (
            <button
              key={type}
              style={{
                ...s.item,
                ...(selectedFurnitureType === type ? s.itemActive : {}),
              }}
              onClick={() => setSelectedFurniture(selectedFurnitureType === type ? null : type)}
            >
              <span style={s.emoji}>{cfg.emoji}</span>
              <span style={s.label}>{cfg.label}</span>
            </button>
          )
        )}
      </div>
    </div>
  )
}

const s: Record<string, React.CSSProperties> = {
  panel: {
    position: 'absolute', bottom: 24, left: '50%',
    transform: 'translateX(-50%)',
    background: 'rgba(17,24,39,0.95)',
    border: '1px solid #1f2937', borderRadius: 16,
    padding: '16px 20px',
    display: 'flex', flexDirection: 'column', gap: 10,
    zIndex: 10,
    backdropFilter: 'blur(8px)',
  },
  title: { fontWeight: 700, fontSize: 14, textAlign: 'center' },
  hint: { fontSize: 12, color: '#6b7280', textAlign: 'center', lineHeight: 1.5 },
  grid: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
  item: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
    background: 'rgba(255,255,255,0.04)', border: '1px solid #374151',
    borderRadius: 10, padding: '10px 14px', cursor: 'pointer',
    transition: 'all 0.15s', minWidth: 72,
  },
  itemActive: {
    background: 'rgba(124,58,237,0.2)',
    border: '1px solid #7c3aed',
  },
  emoji: { fontSize: 26 },
  label: { fontSize: 11, color: '#9ca3af', fontWeight: 600 },
}
