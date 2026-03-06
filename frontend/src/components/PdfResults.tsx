import React from 'react'
import { useSceneStore } from '../store/sceneStore'
import type { ProcessedScene } from '../types'

export function PdfResults() {
  const { processedScenes, loadProcessedScene, reset } = useSceneStore()

  return (
    <div style={s.page}>
      <div style={s.header}>
        <div>
          <h2 style={s.title}>Converted Scenes</h2>
          <p style={s.sub}>
            {processedScenes.length} scene{processedScenes.length !== 1 ? 's' : ''} ready —
            click a card to open it in the 3D viewer
          </p>
        </div>
        <button style={s.cancelBtn} onClick={reset}>← New Upload</button>
      </div>

      <div style={s.grid}>
        {processedScenes.map((scene) => (
          <SceneCard key={scene.pageNum} scene={scene} onOpen={loadProcessedScene} />
        ))}
      </div>
    </div>
  )
}

function SceneCard({
  scene, onOpen,
}: {
  scene: ProcessedScene
  onOpen: (scene: ProcessedScene) => void
}) {
  const { apiResponse: r } = scene
  const walls   = r.classes.filter((c) => c.name === 'wall').length
  const doors   = r.classes.filter((c) => c.name === 'door').length
  const windows = r.classes.filter((c) => c.name === 'window').length
  const hasData = r.points.length > 0

  return (
    <div style={s.card}>
      <div style={s.imgWrap}>
        <img src={scene.thumbnailUrl} alt={`Page ${scene.pageNum}`} style={s.img} />
        {!hasData && (
          <div style={s.noData}>No floor plan detected</div>
        )}
      </div>

      <div style={s.info}>
        <div style={s.pageLabel}>Page {scene.pageNum}</div>
        {hasData && (
          <div style={s.stats}>
            <Chip label='Walls'   n={walls}   color='#6b7280' />
            <Chip label='Doors'   n={doors}   color='#a0522d' />
            <Chip label='Windows' n={windows} color='#38bdf8' />
          </div>
        )}
      </div>

      <button
        style={{ ...s.openBtn, ...(hasData ? {} : s.openBtnDis) }}
        disabled={!hasData}
        onClick={() => onOpen(scene)}
      >
        {hasData ? 'Open in 3D →' : 'No data'}
      </button>
    </div>
  )
}

function Chip({ label, n, color }: { label: string; n: number; color: string }) {
  return (
    <span style={{ ...chipS.chip, borderColor: color + '55' }}>
      <span style={{ color }}>{n}</span> {label}
    </span>
  )
}

const s: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh', padding: '32px 28px',
    display: 'flex', flexDirection: 'column', gap: 24,
    maxWidth: 1200, margin: '0 auto',
  },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { fontSize: 26, fontWeight: 800, margin: 0 },
  sub:   { color: '#9ca3af', fontSize: 14, marginTop: 6 },
  cancelBtn: {
    background: 'transparent', border: '1px solid #374151',
    color: '#9ca3af', borderRadius: 8, padding: '7px 14px',
    cursor: 'pointer', fontSize: 13,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
    gap: 18,
  },
  card: {
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid #1f2937', borderRadius: 14,
    overflow: 'hidden', display: 'flex', flexDirection: 'column',
  },
  imgWrap: { position: 'relative', background: '#111827' },
  img: { width: '100%', display: 'block', aspectRatio: '3/4', objectFit: 'contain' },
  noData: {
    position: 'absolute', inset: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'rgba(0,0,0,0.6)', color: '#6b7280', fontSize: 13,
  },
  info: { padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 },
  pageLabel: { fontWeight: 700, fontSize: 14 },
  stats: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  openBtn: {
    margin: '0 14px 14px',
    background: 'linear-gradient(135deg,#7c3aed,#2563eb)',
    color: '#fff', border: 'none', borderRadius: 8,
    padding: '9px 0', cursor: 'pointer',
    fontWeight: 700, fontSize: 14,
  },
  openBtnDis: { opacity: 0.35, cursor: 'not-allowed' },
}

const chipS: Record<string, React.CSSProperties> = {
  chip: {
    fontSize: 12, color: '#9ca3af',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid',
    borderRadius: 6, padding: '2px 8px',
  },
}
