import React, { useCallback, useRef, useState } from 'react'
import { analyzeFloorPlan } from '../api/client'
import { extractPdfPages } from '../lib/pdfUtils'
import { useSceneStore } from '../store/sceneStore'

export function FileUpload() {
  const { setUploading, setAnalyzing, setScene, setError, setPdfGallery } = useSceneStore()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handle = useCallback(async (file: File) => {
    // ── PDF → gallery flow ──────────────────────────────────────────────
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      try {
        const pages = await extractPdfPages(file)
        if (pages.length === 0) { setError('The PDF contains no pages.'); return }
        setPdfGallery(pages)
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Could not read PDF')
      }
      return
    }

    // ── Image → direct analyze flow ─────────────────────────────────────
    const url = URL.createObjectURL(file)
    setUploading(url)
    setAnalyzing()
    try {
      const data = await analyzeFloorPlan(file)
      setScene(data)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Analysis failed')
    }
  }, [setUploading, setAnalyzing, setScene, setError, setPdfGallery])

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragging(false)
    const f = e.dataTransfer.files[0]
    if (f) handle(f)
  }

  return (
    <div style={s.page}>
      <div style={s.card}>
        <div style={s.badge}>AI Floor Plan Analyzer</div>
        <h1 style={s.title}>FloorPlan to 3D</h1>
        <p style={s.sub}>
          Upload a 2D floor plan image or a <strong>PDF</strong>. The Mask R-CNN model detects
          walls, doors &amp; windows, then builds an interactive 3D scene you can walk through
          and customize.
        </p>

        <div
          style={{ ...s.drop, ...(dragging ? s.dropDrag : {}) }}
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
        >
          <input
            ref={inputRef} type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
            style={{ display: 'none' }}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handle(f) }}
          />
          <div style={s.icon}>🏗️</div>
          <p style={s.dropLabel}>{dragging ? 'Drop it!' : 'Drag & drop or click to upload'}</p>
          <p style={s.dropHint}>PNG / JPEG / WebP / <strong style={{ color: '#a78bfa' }}>PDF</strong></p>
        </div>

        <div style={s.grid}>
          {STEPS.map((st) => (
            <div key={st.n} style={s.step}>
              <div style={s.stepNum}>{st.n}</div>
              <div>
                <div style={s.stepTitle}>{st.title}</div>
                <div style={s.stepDesc}>{st.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

const STEPS = [
  { n: '1', title: 'Upload floor plan',    desc: 'Image (PNG/JPEG/WebP) or a multi-page PDF' },
  { n: '2', title: 'Select & analyze',     desc: 'Pick pages from PDF gallery, then Mask R-CNN detects walls, doors & windows' },
  { n: '3', title: 'Walk & customize',     desc: 'Explore in first-person, paint walls, place furniture' },
]

const s: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh', display: 'flex',
    alignItems: 'center', justifyContent: 'center', padding: 24,
  },
  card: {
    maxWidth: 560, width: '100%',
    display: 'flex', flexDirection: 'column', gap: 28, textAlign: 'center',
  },
  badge: {
    display: 'inline-block', alignSelf: 'center',
    background: 'linear-gradient(135deg,#7c3aed,#2563eb)',
    color: '#fff', fontSize: 11, fontWeight: 700,
    letterSpacing: 1.5, textTransform: 'uppercase',
    padding: '5px 16px', borderRadius: 999,
  },
  title: {
    fontSize: 42, fontWeight: 800,
    background: 'linear-gradient(135deg,#a78bfa,#60a5fa)',
    WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
  },
  sub: { color: '#9ca3af', lineHeight: 1.7, fontSize: 15 },
  drop: {
    border: '2px dashed #374151', borderRadius: 16,
    padding: '44px 32px', cursor: 'pointer',
    transition: 'all 0.2s', background: 'rgba(255,255,255,0.02)',
  },
  dropDrag: { borderColor: '#7c3aed', background: 'rgba(124,58,237,0.1)' },
  icon: { fontSize: 52, marginBottom: 12 },
  dropLabel: { fontSize: 17, fontWeight: 600, marginBottom: 6 },
  dropHint: { color: '#6b7280', fontSize: 13 },
  grid: { display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left' },
  step: {
    display: 'flex', gap: 14, alignItems: 'flex-start',
    background: 'rgba(255,255,255,0.03)', border: '1px solid #1f2937',
    borderRadius: 12, padding: '14px 18px',
  },
  stepNum: {
    width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
    background: 'linear-gradient(135deg,#7c3aed,#2563eb)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 13, fontWeight: 700,
  },
  stepTitle: { fontWeight: 600, fontSize: 14, marginBottom: 2 },
  stepDesc:  { color: '#6b7280', fontSize: 13 },
}
