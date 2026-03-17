import React from 'react'
import { useSceneStore } from '../store/sceneStore'

export function Toolbar() {
  const {
    viewMode, tool, paintColor,
    setViewMode, setTool, setPaintColor, reset,
    elements,
    selectedFurnitureId, showRoof,
    rotateFurniture, removeFurniture, toggleRoof,
    wallHeight, setWallHeight,
    wallThickness, setWallThickness,
  } = useSceneStore()

  const walls   = elements.filter((e) => e.type === 'wall').length
  const doors   = elements.filter((e) => e.type === 'door').length
  const windows = elements.filter((e) => e.type === 'window').length

  return (
    <div style={s.bar}>
      {/* Left: stats */}
      <div style={s.stats}>
        <span style={s.statItem}>🧱 {walls}</span>
        <span style={s.statItem}>🚪 {doors}</span>
        <span style={s.statItem}>🪟 {windows}</span>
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
          title="First-person walkthrough — click scene then WASD + mouse"
        >
          🚶 Walk
        </button>
      </div>

      {/* Wall controls */}
      <div style={s.group}>
        <label style={s.sliderLabel} title="Wall height (m)">
          <span style={s.sliderIcon}>🏗️</span>
          <span style={s.sliderText}>{wallHeight.toFixed(1)}m</span>
          <input
            type="range" min={2.0} max={5.0} step={0.1}
            value={wallHeight}
            onChange={(e) => setWallHeight(parseFloat(e.target.value))}
            style={s.slider}
          />
        </label>
        <label style={s.sliderLabel} title="Wall thickness multiplier">
          <span style={s.sliderIcon}>↔️</span>
          <span style={s.sliderText}>{wallThickness.toFixed(1)}×</span>
          <input
            type="range" min={0.4} max={2.5} step={0.1}
            value={wallThickness}
            onChange={(e) => setWallThickness(parseFloat(e.target.value))}
            style={s.slider}
          />
        </label>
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
          title="Place furniture"
        >
          🛋️ Furnish
        </button>
        <button
          style={{ ...s.btn, ...(tool === 'select' ? s.btnActive : {}) }}
          onClick={() => setTool(tool === 'select' ? 'none' : 'select')}
          title="Select &amp; move furniture"
        >
          ↖ Select
        </button>

        {tool === 'select' && selectedFurnitureId && (
          <>
            <button style={s.btn} onClick={() => rotateFurniture(selectedFurnitureId, -Math.PI / 36)} title="Rotate 5° CCW">↺</button>
            <button style={s.btn} onClick={() => rotateFurniture(selectedFurnitureId,  Math.PI / 36)} title="Rotate 5° CW">↻</button>
            <button style={{ ...s.btn, ...s.btnRed }} onClick={() => removeFurniture(selectedFurnitureId)} title="Delete">🗑 Del</button>
          </>
        )}
      </div>

      {/* Roof toggle */}
      <button
        style={{ ...s.btn, ...(showRoof ? s.btnActive : {}) }}
        onClick={toggleRoof}
        title="Toggle ceiling"
      >
        🏠 Roof
      </button>

      {/* New */}
      <button style={{ ...s.btn, ...s.btnDanger }} onClick={reset}>← New</button>
    </div>
  )
}

const s: Record<string, React.CSSProperties> = {
  bar: {
    height: 52, display: 'flex', alignItems: 'center', gap: 10,
    padding: '0 14px',
    background: '#111827', borderBottom: '1px solid #1f2937',
    flexShrink: 0, flexWrap: 'wrap', minHeight: 52,
  },
  stats: { display: 'flex', gap: 10, fontSize: 12, color: '#6b7280', flexShrink: 0 },
  statItem: { whiteSpace: 'nowrap' },
  group: { display: 'flex', gap: 5, alignItems: 'center' },
  btn: {
    background: 'transparent', color: '#9ca3af',
    border: '1px solid #374151', borderRadius: 8,
    padding: '5px 10px', cursor: 'pointer',
    fontSize: 12, fontWeight: 600,
    transition: 'all 0.15s', whiteSpace: 'nowrap',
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
    width: 22, height: 22, borderRadius: 6,
    border: '2px solid #374151', cursor: 'pointer', flexShrink: 0,
  },
  sliderLabel: {
    display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer',
    padding: '4px 8px', border: '1px solid #374151', borderRadius: 8,
  },
  sliderIcon: { fontSize: 13 },
  sliderText: { fontSize: 11, color: '#9ca3af', fontWeight: 700, minWidth: 32 },
  slider: {
    WebkitAppearance: 'none', appearance: 'none',
    width: 72, height: 3, borderRadius: 2,
    background: '#374151', outline: 'none', cursor: 'pointer',
    accentColor: '#7c3aed',
  },
}
