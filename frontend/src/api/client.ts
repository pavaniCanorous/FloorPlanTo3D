import type { ApiResponse } from '../types'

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
