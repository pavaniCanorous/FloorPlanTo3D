import React from 'react'
import { useSceneStore } from '../store/sceneStore'
import { analyzeFloorPlan } from '../api/client'
import type { ProcessedScene } from '../types'

export function PdfGallery() {
  const {
    pdfPages, selectedPdfPages,
    togglePdfPage, selectAllPdfPages, deselectAllPdfPages,
    setPdfProcessing, setPdfResults, setError, reset,
  } = useSceneStore()

  const handleConvert = async () => {
    const toProcess = pdfPages.filter((p) => selectedPdfPages.includes(p.pageNum))
    if (toProcess.length === 0) return

    setPdfProcessing()

    const results: ProcessedScene[] = []

    for (const page of toProcess) {
      try {
        const file = new File([page.imageBlob], `page-${page.pageNum}.png`, { type: 'image/png' })
        const apiResponse = await analyzeFloorPlan(file)
        results.push({
          pageNum: page.pageNum,
          thumbnailUrl: page.thumbnailUrl,
          apiResponse,
          imageBlob: page.imageBlob,
        })
      } catch {
        results.push({
          pageNum: page.pageNum,
          thumbnailUrl: page.thumbnailUrl,
          apiResponse: { points: [], classes: [], averageDoor: 1 },
          imageBlob: page.imageBlob,
        })
      }
    }

    if (results.length === 0) {
      setError('No floor plans could be processed.')
      return
    }

    setPdfResults(results)
  }

  const all = selectedPdfPages.length === pdfPages.length
  const count = selectedPdfPages.length

  return (
    <div style={s.page}>
      <div style={s.header}>
        <div>
          <h2 style={s.title}>Select Floor Plans</h2>
          <p style={s.sub}>
            {pdfPages.length} page{pdfPages.length !== 1 ? 's' : ''} found —
            click thumbnails to select which to convert to 3D
          </p>
        </div>
        <button style={s.cancelBtn} onClick={reset}>✕ Cancel</button>
      </div>

      <div style={s.toolbar}>
        <button style={s.tBtn} onClick={all ? deselectAllPdfPages : selectAllPdfPages}>
          {all ? 'Deselect All' : 'Select All'}
        </button>
        <span style={s.counter}>{count} selected</span>
      </div>

      <div style={s.grid}>
        {pdfPages.map((page) => {
          const selected = selectedPdfPages.includes(page.pageNum)
          return (
            <div
              key={page.pageNum}
              style={{ ...s.thumb, ...(selected ? s.thumbSel : {}) }}
              onClick={() => togglePdfPage(page.pageNum)}
            >
              <img src={page.thumbnailUrl} alt={`Page ${page.pageNum}`} style={s.img} />
              <div style={s.pageLabel}>Page {page.pageNum}</div>
              {selected && <div style={s.check}>✓</div>}
            </div>
          )
        })}
      </div>

      <div style={s.footer}>
        <button
          style={{ ...s.convertBtn, ...(count === 0 ? s.convertBtnDis : {}) }}
          disabled={count === 0}
          onClick={handleConvert}
        >
          Convert {count > 0 ? count : ''} Floor Plan{count !== 1 ? 's' : ''} to 3D →
        </button>
      </div>
    </div>
  )
}

// ── Processing overlay (shown while appState === 'pdf-processing') ─────────

export function PdfProcessing() {
  return (
    <div style={ov.wrap}>
      <div style={ov.spinner} />
      <p style={{ marginTop: 20, color: '#9ca3af', fontSize: 15 }}>
        Analyzing floor plans with Mask R-CNN…
      </p>
      <p style={{ color: '#6b7280', fontSize: 13 }}>This may take a moment per page</p>
    </div>
  )
}

// ── Styles ─────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh', padding: '32px 28px',
    display: 'flex', flexDirection: 'column', gap: 24,
    maxWidth: 1200, margin: '0 auto',
  },
  header: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
  },
  title: { fontSize: 26, fontWeight: 800, margin: 0 },
  sub:   { color: '#9ca3af', fontSize: 14, marginTop: 6 },
  cancelBtn: {
    background: 'transparent', border: '1px solid #374151',
    color: '#9ca3af', borderRadius: 8, padding: '7px 14px',
    cursor: 'pointer', fontSize: 13,
  },
  toolbar: { display: 'flex', alignItems: 'center', gap: 12 },
  tBtn: {
    background: 'rgba(255,255,255,0.06)', border: '1px solid #374151',
    color: '#d1d5db', borderRadius: 8, padding: '6px 14px',
    cursor: 'pointer', fontSize: 13,
  },
  counter: { color: '#9ca3af', fontSize: 13 },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
    gap: 16,
  },
  thumb: {
    position: 'relative', border: '2px solid #1f2937',
    borderRadius: 12, overflow: 'hidden',
    cursor: 'pointer', transition: 'all 0.15s',
    background: '#111827',
  },
  thumbSel: {
    border: '2px solid #7c3aed',
    boxShadow: '0 0 0 2px rgba(124,58,237,0.35)',
  },
  img: { width: '100%', display: 'block', aspectRatio: '3/4', objectFit: 'contain' },
  pageLabel: {
    textAlign: 'center', fontSize: 12, color: '#6b7280',
    padding: '6px 0', background: 'rgba(0,0,0,0.5)',
  },
  check: {
    position: 'absolute', top: 8, right: 8,
    width: 24, height: 24, borderRadius: '50%',
    background: '#7c3aed', color: '#fff',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 13, fontWeight: 700,
  },
  footer: { display: 'flex', justifyContent: 'center', paddingBottom: 32 },
  convertBtn: {
    background: 'linear-gradient(135deg,#7c3aed,#2563eb)',
    color: '#fff', border: 'none', borderRadius: 10,
    padding: '13px 36px', cursor: 'pointer',
    fontWeight: 700, fontSize: 16,
    transition: 'opacity 0.15s',
  },
  convertBtnDis: { opacity: 0.4, cursor: 'not-allowed' },
}

const ov: Record<string, React.CSSProperties> = {
  wrap: {
    display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center',
    height: '100vh', gap: 8,
  },
  spinner: {
    width: 48, height: 48,
    border: '4px solid #374151',
    borderTop: '4px solid #7c3aed',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
}
