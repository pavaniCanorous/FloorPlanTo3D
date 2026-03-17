import React, { useCallback, useRef, useState } from 'react'
import { analyzeAndFurnish } from '../api/client'
import { extractPdfPages } from '../lib/pdfUtils'
import { useSceneStore } from '../store/sceneStore'

export function FileUpload() {
  const {
    setUploading, setAnalyzing, setSceneWithFurniture, setRooms, setError, setPdfGallery,
  } = useSceneStore()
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

    // ── Image → analyze + auto-furnish flow ─────────────────────────────
    const url = URL.createObjectURL(file)
    setUploading(url)
    setAnalyzing()
    try {
      const result = await analyzeAndFurnish(file)
      setSceneWithFurniture(result.scene, result.furniture, url)
      setRooms(result.rooms ?? [])
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Analysis failed')
    }
  }, [setUploading, setAnalyzing, setSceneWithFurniture, setRooms, setError, setPdfGallery])

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragging(false)
    const f = e.dataTransfer.files[0]
    if (f) handle(f)
  }

  return (
    <div style={s.page}>
      {/* ── Nav ─────────────────────────────────────────────────────────── */}
      <nav style={s.nav}>
        <span style={s.logo}>
          Floor<em style={{ color: '#2563eb', fontStyle: 'normal' }}>Vision</em>
        </span>
        <span style={s.navBadge}>Mask R-CNN · Free &amp; Local</span>
      </nav>

      {/* ── Hero ────────────────────────────────────────────────────────── */}
      <section style={s.hero}>
        <div style={s.heroBadge}>
          <span style={s.pulse} />
          AI-Powered · Runs Locally
        </div>
        <h1 style={s.h1}>Upload any floor plan.<br />Walk through it in 3D.</h1>
        <p style={s.subtitle}>
          Upload a photo or scan — Mask R-CNN detects every wall, door and window,
          then builds an immersive 3D walkthrough.
        </p>
      </section>

      {/* ── Upload zone ─────────────────────────────────────────────────── */}
      <div
        style={{ ...s.drop, ...(dragging ? s.dropActive : {}) }}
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
        <div style={s.dropIcon}>📐</div>
        <p style={s.dropHeading}>{dragging ? 'Drop it!' : 'Drop your floor plan here'}</p>
        <p style={s.dropHint}>PNG · JPG · WebP · PDF</p>
      </div>

      {/* ── Feature cards ───────────────────────────────────────────────── */}
      <div style={s.cards}>
        {CARDS.map((c) => (
          <div key={c.icon} style={s.card}>
            <div style={s.cardIcon}>{c.icon}</div>
            <div style={s.cardTitle}>{c.title}</div>
            <div style={s.cardDesc}>{c.desc}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

const CARDS = [
  { icon: '🧠', title: 'Mask R-CNN Detection',  desc: 'Detects walls, doors & windows automatically' },
  { icon: '🏗️', title: 'Instant 3D Build',       desc: 'Walls extruded to exact scale in seconds' },
  { icon: '🚶', title: 'First-Person Tour',       desc: 'Walk through your floor plan in full 3D' },
]

const s: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    background: '#f5f4f0',
    color: '#0b0c0e',
    fontFamily: "'Inter', -apple-system, sans-serif",
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    overflowY: 'auto',
  },

  // Nav
  nav: {
    width: '100%',
    height: 56,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 2rem',
    borderBottom: '1px solid #e3e5ea',
    background: '#ffffff',
    position: 'sticky',
    top: 0,
    zIndex: 10,
    flexShrink: 0,
  },
  logo: {
    fontFamily: "'Syne', sans-serif",
    fontWeight: 700,
    fontSize: 20,
    color: '#0b0c0e',
    letterSpacing: '-0.3px',
  },
  navBadge: {
    fontSize: 12,
    fontWeight: 500,
    color: '#6c7280',
    border: '1px solid #e3e5ea',
    borderRadius: 999,
    padding: '3px 12px',
    background: '#f5f4f0',
  },

  // Hero
  hero: {
    maxWidth: 580,
    width: '100%',
    padding: '3rem 1.5rem 1.75rem',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '1rem',
  },
  heroBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    fontSize: 12,
    fontWeight: 500,
    color: '#166534',
    background: '#dcfce7',
    border: '1px solid #bbf7d0',
    borderRadius: 999,
    padding: '4px 14px',
  },
  pulse: {
    display: 'inline-block',
    width: 7,
    height: 7,
    borderRadius: '50%',
    background: '#16a34a',
    boxShadow: '0 0 0 0 rgba(22,163,74,0.4)',
    animation: 'pulse 2s infinite',
  },
  h1: {
    fontFamily: "'Syne', sans-serif",
    fontWeight: 700,
    fontSize: 'clamp(28px, 5vw, 42px)',
    lineHeight: 1.15,
    color: '#0b0c0e',
    letterSpacing: '-0.5px',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 1.7,
    color: '#6c7280',
    maxWidth: 460,
  },

  // Drop zone
  drop: {
    maxWidth: 560,
    width: 'calc(100% - 3rem)',
    border: '2px dashed #e3e5ea',
    borderRadius: 16,
    padding: '2.75rem 2rem',
    cursor: 'pointer',
    transition: 'border-color 0.18s, background 0.18s',
    background: '#ffffff',
    textAlign: 'center',
    marginBottom: '1.75rem',
  },
  dropActive: {
    borderColor: '#2563eb',
    background: '#eff3ff',
  },
  dropIcon: { fontSize: 44, marginBottom: 12 },
  dropHeading: {
    fontSize: 17,
    fontWeight: 600,
    color: '#0b0c0e',
    marginBottom: 6,
  },
  dropHint: {
    fontSize: 13,
    color: '#6c7280',
  },

  // Feature cards
  cards: {
    display: 'flex',
    gap: '1rem',
    maxWidth: 560,
    width: 'calc(100% - 3rem)',
    marginBottom: '3rem',
    flexWrap: 'wrap' as const,
  },
  card: {
    flex: '1 1 140px',
    background: '#ffffff',
    border: '1px solid #e3e5ea',
    borderRadius: 14,
    padding: '1.25rem 1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  cardIcon:  { fontSize: 26 },
  cardTitle: { fontSize: 13, fontWeight: 600, color: '#0b0c0e' },
  cardDesc:  { fontSize: 12, color: '#6c7280', lineHeight: 1.5 },
}
