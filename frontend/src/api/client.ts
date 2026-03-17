import type { ApiResponse, FurnitureType, DetectedRoom } from '../types'

export async function analyzeFloorPlan(file: File): Promise<ApiResponse> {
  const form = new FormData()
  form.append('image', file)
  const res = await fetch('/api/analyze', { method: 'POST', body: form })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `HTTP ${res.status}`)
  }
  return res.json() as Promise<ApiResponse>
}

export interface AutoFurnishResult {
  scene: ApiResponse
  furniture: { type: FurnitureType; position: [number, number, number]; rotation: number }[]
  rooms: DetectedRoom[]
}

/** Single call: runs Mask R-CNN + auto-furniture-placement in one shot. */
export async function analyzeAndFurnish(file: File): Promise<AutoFurnishResult> {
  const form = new FormData()
  form.append('image', file)
  const res = await fetch('/api/auto-furnish', { method: 'POST', body: form })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `HTTP ${res.status}`)
  }
  return res.json() as Promise<AutoFurnishResult>
}
