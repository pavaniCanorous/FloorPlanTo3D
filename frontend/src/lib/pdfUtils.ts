import * as pdfjsLib from 'pdfjs-dist'
import type { PdfPage } from '../types'

// Point the worker at the bundled file (Vite ?url suffix)
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — Vite asset URL import
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

const RENDER_SCALE = 2.0   // 2× for sharp thumbnails

export async function extractPdfPages(file: File): Promise<PdfPage[]> {
  const arrayBuffer = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise

  const pages: PdfPage[] = []

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const viewport = page.getViewport({ scale: RENDER_SCALE })

    const canvas = document.createElement('canvas')
    canvas.width  = viewport.width
    canvas.height = viewport.height

    const ctx = canvas.getContext('2d')!
    await page.render({ canvasContext: ctx, viewport, canvas }).promise

    const imageBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => b ? resolve(b) : reject(new Error('canvas toBlob failed')), 'image/png')
    })

    pages.push({
      pageNum: i,
      thumbnailUrl: URL.createObjectURL(imageBlob),
      imageBlob,
    })
  }

  return pages
}
