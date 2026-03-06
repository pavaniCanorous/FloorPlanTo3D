import React from 'react'
import { useSceneStore } from '../store/sceneStore'
import { FileUpload } from '../components/FileUpload'
import { Scene3D } from '../components/Scene3D'
import { Toolbar } from '../components/Toolbar'
import { FurniturePanel } from '../components/FurniturePanel'
import { WalkHint } from '../components/WalkHint'
import { PdfGallery, PdfProcessing } from '../components/PdfGallery'
import { PdfResults } from '../components/PdfResults'

export function HomePage() {
  const { appState, error, previewUrl, reset } = useSceneStore()

  if (appState === 'idle') return <FileUpload />

  if (appState === 'pdf-gallery') return <PdfGallery />

  if (appState === 'pdf-processing') return <PdfProcessing />

  if (appState === 'pdf-results') return <PdfResults />

  if (appState === 'uploading' || appState === 'analyzing') {
    return (
      <div style={loadingStyle}>
        <div style={spinner} />
        <p style={{ marginTop: 20, color: '#9ca3af' }}>
          {appState === 'uploading' ? 'Uploading…' : 'Analyzing floor plan with Mask R-CNN…'}
        </p>
        {previewUrl && (
          <img src={previewUrl} alt="preview" style={previewStyle} />
        )}
      </div>
    )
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

const loadingStyle: React.CSSProperties = {
  display: 'flex', flexDirection: 'column',
  alignItems: 'center', justifyContent: 'center',
  height: '100vh', gap: 8,
}

const previewStyle: React.CSSProperties = {
  maxWidth: 360, maxHeight: 260, borderRadius: 12,
  objectFit: 'contain', marginTop: 20,
  border: '1px solid #1f2937',
}

const retryBtn: React.CSSProperties = {
  marginTop: 20,
  background: 'linear-gradient(135deg,#7c3aed,#2563eb)',
  color: '#fff', border: 'none', borderRadius: 8,
  padding: '10px 24px', cursor: 'pointer',
  fontWeight: 700, fontSize: 15,
}

const spinner: React.CSSProperties = {
  width: 48, height: 48,
  border: '4px solid #374151',
  borderTop: '4px solid #7c3aed',
  borderRadius: '50%',
  animation: 'spin 0.8s linear infinite',
}
