/** Bounding box from Mask R-CNN API */
export interface BBox {
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface ClassLabel {
  name: 'wall' | 'door' | 'window'
}

/** Full API response from FloorPlanTo3D-API */
export interface ApiResponse {
  points: BBox[]
  classes: ClassLabel[]
  averageDoor: number
}

/** A single scene element (wall / door / window) with color override */
export interface SceneElement {
  id: string
  type: 'wall' | 'door' | 'window'
  bbox: BBox
  color: string
}

/** A placed furniture item */
export interface FurnitureItem {
  id: string
  type: FurnitureType
  position: [number, number, number]
  rotation: number   // Y-axis rotation in radians
}

export type FurnitureType = 'chair' | 'table' | 'sofa' | 'bed' | 'wardrobe' | 'plant'

export type AppState =
  | 'idle'
  | 'uploading'
  | 'analyzing'
  | 'viewing'
  | 'error'
  | 'pdf-gallery'
  | 'pdf-processing'
  | 'pdf-results'

export type ViewMode = 'orbit' | 'firstperson'
export type Tool = 'none' | 'paint' | 'furniture' | 'select'

/** One rendered page from a PDF */
export interface PdfPage {
  pageNum: number
  thumbnailUrl: string
  imageBlob: Blob
}

/** A floor plan processed from a PDF page */
export interface ProcessedScene {
  pageNum: number
  thumbnailUrl: string
  apiResponse: ApiResponse
  imageBlob: Blob
}
