import React from 'react'
import { useSceneStore } from '../store/sceneStore'

export function Toolbar() {
  const {
    viewMode, tool, paintColor,
    setViewMode, setTool, setPaintColor, reset,
    elements,
    selectedFurnitureId, showRoof,
    rotateFurniture, removeFurniture, toggleRoof,
  } = useSceneStore()

  const walls   = elements.filter((e) => e.type === 'wall').length
  const doors   = elements.filter((e) => e.type === 'door').length
  const windows = elements.filter((e) => e.type === 'window').length

  return (
    <div style={s.bar}>
      {/* Left: stats */}
      <div style={s.stats}>
        <span style={s.statItem}>🧱 {walls} walls</span>
        <span style={s.statItem}>🚪 {doors} doors</span>
        <span style={s.statItem}>🪟 {windows} windows</span>
      </div>

      {/* View mode */}
      <div style={s.group}>
        <button
          style={{ ...s.btn, ...(viewMode === 'orbit' ? s.btnActive : {}) }}
          onClick={() => setViewMode('orbit')}
          title="Bird's-eye orbit view"
        >
          🗺️ Orbit
        </button>
        <button
          style={{ ...s.btn, ...(viewMode === 'firstperson' ? s.btnActive : {}) }}
          onClick={() => setViewMode('firstperson')}
          title="First-person walk (WASD + mouse)"
        >
          🚶 Walk
        </button>
      </div>

      {/* Tools */}
      <div style={s.group}>
        <button
          style={{ ...s.btn, ...(tool === 'paint' ? s.btnActive : {}) }}
          onClick={() => setTool(tool === 'paint' ? 'none' : 'paint')}
          title="Paint walls"
        >
          🎨 Paint
        </button>
        {tool === 'paint' && (
          <label style={s.colorWrap} title="Pick paint color">
            <input
              type="color"
              value={paintColor}
              onChange={(e) => setPaintColor(e.target.value)}
              style={s.colorInput}
            />
            <span style={{ ...s.colorSwatch, background: paintColor }} />
          </label>
        )}
        <button
          style={{ ...s.btn, ...(tool === 'furniture' ? s.btnActive : {}) }}
          onClick={() => setTool(tool === 'furniture' ? 'none' : 'furniture')}
          title="Place furniture — click floor to place"
        >
          🛋️ Furniture
        </button>
        <button
          style={{ ...s.btn, ...(tool === 'select' ? s.btnActive : {}) }}
          onClick={() => setTool(tool === 'select' ? 'none' : 'select')}
          title="Select furniture — click to select, drag to move, R to rotate 45°"
        >
          ↖ Select
        </button>

        {/* Rotation & delete controls shown when a furniture item is selected */}
        {tool === 'select' && selectedFurnitureId && (
          <>
            <button
              style={s.btn}
              onClick={() => rotateFurniture(selectedFurnitureId, -Math.PI / 36)}
              title="Rotate 5° counter-clockwise"
            >
              ↺
            </button>
            <button
              style={s.btn}
              onClick={() => rotateFurniture(selectedFurnitureId, Math.PI / 36)}
              title="Rotate 5° clockwise"
            >
              ↻
            </button>
            <button
              style={{ ...s.btn, ...s.btnRed }}
              onClick={() => removeFurniture(selectedFurnitureId)}
              title="Delete selected furniture"
            >
              🗑 Del
            </button>
          </>
        )}
      </div>

      {/* Roof toggle */}
      <button
        style={{ ...s.btn, ...(showRoof ? s.btnActive : {}) }}
        onClick={toggleRoof}
        title="Toggle building roof"
      >
        🏠 Roof
      </button>

      {/* New */}
      <button style={{ ...s.btn, ...s.btnDanger }} onClick={reset}>
        ← New
      </button>
    </div>
  )
}

const s: Record<string, React.CSSProperties> = {
  bar: {
    height: 52, display: 'flex', alignItems: 'center', gap: 12,
    padding: '0 16px',
    background: '#111827', borderBottom: '1px solid #1f2937',
    flexShrink: 0, flexWrap: 'wrap',
  },
  stats: { display: 'flex', gap: 12, fontSize: 13, color: '#6b7280', flexShrink: 0 },
  statItem: { whiteSpace: 'nowrap' },
  group: { display: 'flex', gap: 6, alignItems: 'center' },
  btn: {
    background: 'transparent', color: '#9ca3af',
    border: '1px solid #374151', borderRadius: 8,
    padding: '6px 12px', cursor: 'pointer',
    fontSize: 13, fontWeight: 600,
    transition: 'all 0.15s',
    whiteSpace: 'nowrap',
  },
  btnActive: {
    background: 'linear-gradient(135deg,#7c3aed,#2563eb)',
    color: '#fff', border: '1px solid transparent',
  },
  btnRed:    { color: '#f87171', borderColor: '#7f1d1d' },
  btnDanger: { marginLeft: 'auto', color: '#9ca3af' },
  colorWrap: { display: 'flex', alignItems: 'center', cursor: 'pointer' },
  colorInput: { width: 0, height: 0, opacity: 0, position: 'absolute' },
  colorSwatch: {
    width: 24, height: 24, borderRadius: 6,
    border: '2px solid #374151', cursor: 'pointer', flexShrink: 0,
  },
}
