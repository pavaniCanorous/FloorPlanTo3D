import { create } from 'zustand'
import type {
  AppState, ApiResponse, SceneElement, FurnitureItem,
  FurnitureType, ViewMode, Tool, PdfPage, ProcessedScene, DetectedRoom,
} from '../types'

interface SceneStore {
  // App flow
  appState: AppState
  error: string | null
  previewUrl: string | null

  // Scene data
  elements: SceneElement[]
  furniture: FurnitureItem[]
  rooms: DetectedRoom[]
  scale: number
  wallHeight: number
  wallThickness: number  // multiplier 0.5–2.0

  // UI
  viewMode: ViewMode
  tool: Tool
  paintColor: string
  selectedFurnitureType: FurnitureType | null
  selectedElementId: string | null
  selectedFurnitureId: string | null
  showRoof: boolean

  // PDF gallery
  pdfPages: PdfPage[]
  selectedPdfPages: number[]
  processedScenes: ProcessedScene[]

  furniturePending: boolean

  // Actions — core flow
  setUploading: (previewUrl: string) => void
  setAnalyzing: () => void
  setScene: (data: ApiResponse, previewUrl?: string) => void
  setSceneWithFurniture: (
    data: ApiResponse,
    autoFurniture: { type: FurnitureType; position: [number, number, number]; rotation: number }[],
    previewUrl?: string,
  ) => void
  setRooms: (rooms: DetectedRoom[]) => void
  setError: (msg: string) => void
  reset: () => void

  // Actions — 3D UI
  setViewMode: (mode: ViewMode) => void
  setTool: (tool: Tool) => void
  setPaintColor: (color: string) => void
  setSelectedFurniture: (type: FurnitureType | null) => void
  paintElement: (id: string) => void
  addFurniture: (type: FurnitureType, position: [number, number, number]) => void
  removeFurniture: (id: string) => void
  selectFurniture: (id: string | null) => void
  moveFurniture: (id: string, position: [number, number, number]) => void
  rotateFurniture: (id: string, delta: number) => void
  toggleRoof: () => void
  setWallHeight: (h: number) => void
  setWallThickness: (t: number) => void

  // Actions — PDF
  setPdfGallery: (pages: PdfPage[]) => void
  togglePdfPage: (pageNum: number) => void
  selectAllPdfPages: () => void
  deselectAllPdfPages: () => void
  setPdfProcessing: () => void
  setPdfResults: (scenes: ProcessedScene[]) => void
  loadProcessedScene: (scene: ProcessedScene) => void
}

let _nextId = 0
const uid = () => String(++_nextId)

const DEFAULT_COLORS: Record<string, string> = {
  wall:   '#c8c8c8',
  door:   '#a0522d',
  window: '#87ceeb',
}

// Must match SCALE_BOOST in backend/auto_furnish.py
const SCALE_BOOST = 1.5

function parseScene(data: ApiResponse): { elements: SceneElement[]; scale: number } {
  const scale = (data.averageDoor > 0 ? 1 / data.averageDoor : 0.01) * SCALE_BOOST
  const elements: SceneElement[] = data.points.map((bbox, i) => ({
    id: uid(),
    type: data.classes[i]?.name ?? 'wall',
    bbox,
    color: DEFAULT_COLORS[data.classes[i]?.name ?? 'wall'] ?? '#c8c8c8',
  }))
  return { elements, scale }
}

export const useSceneStore = create<SceneStore>((set, get) => ({
  appState: 'idle',
  error: null,
  previewUrl: null,
  elements: [],
  furniture: [],
  rooms: [],
  scale: 0.01,
  wallHeight: 2.8,
  wallThickness: 1.0,
  furniturePending: false,
  viewMode: 'orbit',
  tool: 'none',
  paintColor: '#e8d5b0',
  selectedFurnitureType: null,
  selectedElementId: null,
  selectedFurnitureId: null,
  showRoof: false,
  pdfPages: [],
  selectedPdfPages: [],
  processedScenes: [],

  setUploading: (previewUrl) => set({ appState: 'uploading', previewUrl, error: null }),
  setAnalyzing: () => set({ appState: 'analyzing' }),

  setScene: (data, previewUrl) => {
    const { elements, scale } = parseScene(data)
    set({
      appState: 'viewing',
      elements,
      scale,
      furniture: [],
      ...(previewUrl ? { previewUrl } : {}),
    })
  },

  setSceneWithFurniture: (data, autoFurniture, previewUrl) => {
    const { elements, scale } = parseScene(data)
    const furniture: FurnitureItem[] = autoFurniture.map((f) => ({
      id: uid(),
      type: f.type,
      position: f.position,
      rotation: f.rotation,
    }))
    set({
      appState: 'viewing',
      elements,
      scale,
      furniture,
      furniturePending: false,
      ...(previewUrl ? { previewUrl } : {}),
    })
  },

  setRooms: (rooms) => set({ rooms }),

  setError: (msg) => set({ appState: 'error', error: msg }),

  reset: () => set({
    appState: 'idle', error: null, previewUrl: null,
    elements: [], furniture: [], rooms: [], viewMode: 'orbit',
    tool: 'none', selectedFurnitureType: null, selectedElementId: null,
    selectedFurnitureId: null, showRoof: false,
    pdfPages: [], selectedPdfPages: [], processedScenes: [],
    wallHeight: 2.8, wallThickness: 1.0, furniturePending: false,
  }),

  setViewMode: (viewMode) => set({ viewMode }),
  setTool: (tool) => set({
    tool,
    selectedElementId: null,
    ...(tool !== 'select' ? { selectedFurnitureId: null } : {}),
  }),
  setPaintColor: (paintColor) => set({ paintColor }),
  setSelectedFurniture: (selectedFurnitureType) => set({ selectedFurnitureType }),

  paintElement: (id) => {
    const { paintColor, elements } = get()
    set({ elements: elements.map((el) => el.id === id ? { ...el, color: paintColor } : el) })
  },

  addFurniture: (type, position) => {
    set((s) => ({
      furniture: [...s.furniture, { id: uid(), type, position, rotation: 0 }],
      tool: 'none',
      selectedFurnitureType: null,
    }))
  },

  removeFurniture: (id) =>
    set((s) => ({
      furniture: s.furniture.filter((f) => f.id !== id),
      ...(s.selectedFurnitureId === id ? { selectedFurnitureId: null } : {}),
    })),

  selectFurniture: (id) => set({ selectedFurnitureId: id }),

  moveFurniture: (id, position) =>
    set((s) => ({
      furniture: s.furniture.map((f) => f.id === id ? { ...f, position } : f),
    })),

  rotateFurniture: (id, delta) =>
    set((s) => ({
      furniture: s.furniture.map((f) =>
        f.id === id ? { ...f, rotation: f.rotation + delta } : f
      ),
    })),

  toggleRoof: () => set((s) => ({ showRoof: !s.showRoof })),

  setWallHeight: (wallHeight) => set({ wallHeight }),
  setWallThickness: (wallThickness) => set({ wallThickness }),

  // ── PDF actions ──────────────────────────────────────────────────────────

  setPdfGallery: (pages) => set({
    appState: 'pdf-gallery',
    pdfPages: pages,
    selectedPdfPages: [],
    error: null,
  }),

  togglePdfPage: (pageNum) =>
    set((s) => ({
      selectedPdfPages: s.selectedPdfPages.includes(pageNum)
        ? s.selectedPdfPages.filter((n) => n !== pageNum)
        : [...s.selectedPdfPages, pageNum],
    })),

  selectAllPdfPages: () =>
    set((s) => ({ selectedPdfPages: s.pdfPages.map((p) => p.pageNum) })),

  deselectAllPdfPages: () => set({ selectedPdfPages: [] }),

  setPdfProcessing: () => set({ appState: 'pdf-processing' }),

  setPdfResults: (scenes) => set({ appState: 'pdf-results', processedScenes: scenes }),

  loadProcessedScene: (scene) => {
    const { elements, scale } = parseScene(scene.apiResponse)
    set({
      appState: 'viewing',
      elements,
      scale,
      furniture: [],
      previewUrl: scene.thumbnailUrl,
    })
  },
}))
