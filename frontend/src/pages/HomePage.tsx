import React, { useEffect, useState } from 'react'
import { useSceneStore } from '../store/sceneStore'
import { FileUpload } from '../components/FileUpload'
import { Scene3D } from '../components/Scene3D'
import { Toolbar } from '../components/Toolbar'
import { FurniturePanel } from '../components/FurniturePanel'
import { WalkHint } from '../components/WalkHint'
import { PdfGallery, PdfProcessing } from '../components/PdfGallery'
import { PdfResults } from '../components/PdfResults'

// ── Auto-load a specific job when ?job_id= is in the URL ───────────────────

function useJobIdLoader() {
  const { appState, setSceneWithFurniture, setRooms } = useSceneStore()

  useEffect(() => {
    if (appState !== 'idle') return
    const params = new URLSearchParams(window.location.search)
    const jobId = params.get('job_id')
    if (!jobId) return

    fetch(`/api/v3d/jobs/${jobId}`)
      .then((r) => r.json())
      .then((job) => {
        const sj = job.scene_json
        if (!sj?.scene) return
        setSceneWithFurniture(sj.scene, sj.furniture || [])
        if (sj.rooms?.length) setRooms(sj.rooms)
      })
      .catch((e) => console.warn('Failed to load job', jobId, e))
  }, [appState, setSceneWithFurniture, setRooms])
}

// ── Step progress screen ───────────────────────────────────────────────────

const STEPS = [
  'Reading floor plan image',
  'Detecting walls, doors & windows',
  'Building 3D geometry & walls',
  'Launching immersive tour',
]

function AnalysisProgress({ appState, previewUrl }: { appState: string; previewUrl: string | null }) {
  const [step, setStep] = useState(1)

  useEffect(() => {
    if (appState === 'uploading') {
      setStep(1)
      return
    }
    if (appState === 'analyzing') {
      const t1 = setTimeout(() => setStep(2), 800)
      const t2 = setTimeout(() => setStep(3), 3200)
      const t3 = setTimeout(() => setStep(4), 5600)
      return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3) }
    }
  }, [appState])

  // Derive filename from previewUrl (blob URL has no name, so use placeholder)
  const filename = previewUrl ? 'floor-plan' : '—'

  return (
    <div style={p.page}>
      <div style={p.layout}>
        {/* ── Left: image preview ── */}
        <div style={p.left}>
          <div style={p.imgCard}>
            {previewUrl
              ? <img src={previewUrl} alt="preview" style={p.img} />
              : <div style={p.imgPlaceholder}>📐</div>
            }
          </div>
          <p style={p.filename}>{filename}</p>
          <p style={p.analyzingLabel}>Analyzing…</p>
        </div>

        {/* ── Right: step list ── */}
        <div style={p.right}>
          <h2 style={p.h2}>Analysing your floor plan…</h2>
          <p style={p.subtitle}>
            Mask R-CNN is detecting walls, doors and windows,
            then building your 3D walkthrough.
          </p>

          <div style={p.steps}>
            {STEPS.map((label, i) => {
              const n = i + 1
              const isDone   = step > n
              const isActive = step === n
              return (
                <div key={n} style={p.stepRow}>
                  <div style={{
                    ...p.dot,
                    ...(isDone   ? p.dotDone   : {}),
                    ...(isActive ? p.dotActive : {}),
                  }}>
                    {isDone
                      ? <span style={{ fontSize: 13 }}>✓</span>
                      : isActive
                        ? <span style={p.spinner} />
                        : <span style={{ fontSize: 11, color: '#6c7280' }}>{n}</span>
                    }
                  </div>
                  <span style={{
                    ...p.stepLabel,
                    ...(isDone   ? p.stepLabelDone   : {}),
                    ...(isActive ? p.stepLabelActive : {}),
                  }}>
                    {label}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Main router ────────────────────────────────────────────────────────────

export function HomePage() {
  const { appState, error, previewUrl, reset } = useSceneStore()
  useJobIdLoader()

  if (appState === 'idle') return <FileUpload />

  if (appState === 'pdf-gallery') return <PdfGallery />

  if (appState === 'pdf-processing') return <PdfProcessing />

  if (appState === 'pdf-results') return <PdfResults />

  if (appState === 'uploading' || appState === 'analyzing') {
    return <AnalysisProgress appState={appState} previewUrl={previewUrl} />
  }

  if (appState === 'error') {
    return (
      <div style={loadingStyle}>
        <div style={{ fontSize: 48 }}>⚠️</div>
        <h2 style={{ marginTop: 16, fontSize: 20, fontWeight: 700 }}>Analysis failed</h2>
        <p style={{ color: '#9ca3af', marginTop: 8, maxWidth: 480, textAlign: 'center', lineHeight: 1.6 }}>
          {error}
        </p>
        <button style={retryBtn} onClick={reset}>← Try Again</button>
      </div>
    )
  }

  // viewing
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Toolbar />
      <div style={{ flex: 1, position: 'relative' }}>
        <Scene3D />
        <FurniturePanel />
        <WalkHint />
      </div>
    </div>
  )
}

// ── Styles ─────────────────────────────────────────────────────────────────

const p: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    background: '#f5f4f0',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '2rem 1.5rem',
    fontFamily: "'Inter', -apple-system, sans-serif",
    color: '#0b0c0e',
  },
  layout: {
    display: 'flex',
    gap: '3rem',
    maxWidth: 860,
    width: '100%',
    alignItems: 'flex-start',
    flexWrap: 'wrap' as const,
  },

  // Left column
  left: {
    flex: '0 0 300px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 10,
  },
  imgCard: {
    width: '100%',
    aspectRatio: '4/3',
    borderRadius: 16,
    overflow: 'hidden',
    background: '#ffffff',
    border: '1px solid #e3e5ea',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  img: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  imgPlaceholder: {
    fontSize: 56,
  },
  filename: {
    fontSize: 13,
    color: '#6c7280',
    fontWeight: 500,
  },
  analyzingLabel: {
    fontSize: 12,
    color: '#6c7280',
  },

  // Right column
  right: {
    flex: '1 1 320px',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  h2: {
    fontFamily: "'Syne', sans-serif",
    fontWeight: 700,
    fontSize: 26,
    color: '#0b0c0e',
    lineHeight: 1.2,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 1.65,
    color: '#6c7280',
  },
  steps: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.9rem',
    marginTop: '0.5rem',
  },
  stepRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 14,
  },

  // Dot states
  dot: {
    width: 26,
    height: 26,
    borderRadius: '50%',
    flexShrink: 0,
    border: '2px solid #e3e5ea',
    background: '#f5f4f0',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotActive: {
    border: '2px solid #2563eb',
    background: '#eff3ff',
  },
  dotDone: {
    border: '2px solid #16a34a',
    background: '#dcfce7',
  },

  // Spinner inside active dot
  spinner: {
    display: 'inline-block',
    width: 12,
    height: 12,
    border: '2px solid #bfdbfe',
    borderTop: '2px solid #2563eb',
    borderRadius: '50%',
    animation: 'spin 0.75s linear infinite',
  },

  // Label states
  stepLabel: {
    fontSize: 14,
    color: '#6c7280',
    fontWeight: 400,
  },
  stepLabelActive: {
    color: '#0b0c0e',
    fontWeight: 600,
  },
  stepLabelDone: {
    color: '#16a34a',
    fontWeight: 500,
  },
}

// Existing loading/error styles (kept for error screen)
const loadingStyle: React.CSSProperties = {
  display: 'flex', flexDirection: 'column',
  alignItems: 'center', justifyContent: 'center',
  height: '100vh', gap: 8,
}

const retryBtn: React.CSSProperties = {
  marginTop: 20,
  background: 'linear-gradient(135deg,#7c3aed,#2563eb)',
  color: '#fff', border: 'none', borderRadius: 8,
  padding: '10px 24px', cursor: 'pointer',
  fontWeight: 700, fontSize: 15,
}
