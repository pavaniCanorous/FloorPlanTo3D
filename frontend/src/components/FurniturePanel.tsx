import React from 'react'
import { useSceneStore } from '../store/sceneStore'
import { FURNITURE_CATALOG } from './FurnitureMesh'
import type { FurnitureType } from '../types'

const CATEGORIES: { label: string; types: FurnitureType[] }[] = [
  { label: 'Seating',  types: ['chair', 'sofa'] },
  { label: 'Tables',   types: ['table', 'coffeetable', 'desk'] },
  { label: 'Bedroom',  types: ['bed', 'wardrobe'] },
  { label: 'Decor',    types: ['plant', 'curtain', 'lamp', 'rug'] },
  { label: 'Storage',  types: ['bookshelf'] },
  { label: 'Tech',     types: ['tv'] },
]

export function FurniturePanel() {
  const { tool, selectedFurnitureType, setSelectedFurniture } = useSceneStore()
  if (tool !== 'furniture') return null

  return (
    <div style={s.panel}>
      <div style={s.title}>Place Furniture</div>
      <div style={s.hint}>Click a piece → click floor to place · Right-click to remove</div>
      <div style={s.categories}>
        {CATEGORIES.map((cat) => (
          <div key={cat.label} style={s.catGroup}>
            <div style={s.catLabel}>{cat.label}</div>
            <div style={s.row}>
              {cat.types.map((type) => {
                const cfg = FURNITURE_CATALOG[type]
                return (
                  <button
                    key={type}
                    style={{
                      ...s.item,
                      ...(selectedFurnitureType === type ? s.itemActive : {}),
                    }}
                    onClick={() => setSelectedFurniture(selectedFurnitureType === type ? null : type)}
                    title={cfg.label}
                  >
                    <span style={s.emoji}>{cfg.emoji}</span>
                    <span style={s.label}>{cfg.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

const s: Record<string, React.CSSProperties> = {
  panel: {
    position: 'absolute', bottom: 20, left: '50%',
    transform: 'translateX(-50%)',
    background: 'rgba(10,12,20,0.97)',
    border: '1px solid #1f2937', borderRadius: 16,
    padding: '14px 18px',
    display: 'flex', flexDirection: 'column', gap: 10,
    zIndex: 10,
    backdropFilter: 'blur(12px)',
    maxWidth: '92vw',
    boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
  },
  title: { fontWeight: 800, fontSize: 14, textAlign: 'center', color: '#e5e7eb', letterSpacing: 0.5 },
  hint:  { fontSize: 11, color: '#6b7280', textAlign: 'center' },
  categories: { display: 'flex', flexDirection: 'column', gap: 8 },
  catGroup: { display: 'flex', flexDirection: 'column', gap: 4 },
  catLabel: { fontSize: 10, color: '#4b5563', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 },
  row: { display: 'flex', gap: 6, flexWrap: 'wrap' },
  item: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
    background: 'rgba(255,255,255,0.04)', border: '1px solid #1f2937',
    borderRadius: 10, padding: '8px 10px', cursor: 'pointer',
    transition: 'all 0.12s', minWidth: 60,
  },
  itemActive: {
    background: 'rgba(124,58,237,0.22)',
    border: '1px solid #7c3aed',
    boxShadow: '0 0 10px rgba(124,58,237,0.35)',
  },
  emoji: { fontSize: 22 },
  label: { fontSize: 10, color: '#9ca3af', fontWeight: 600, textAlign: 'center', whiteSpace: 'nowrap' },
}
