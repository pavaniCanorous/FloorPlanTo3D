
# FloorPlanTo3D-v3 — Architecture

## Overview

FloorPlanTo3D-v3 converts a 2D floor plan image (PNG/JPG or PDF) into an interactive 3D scene rendered in the browser. It uses a Mask R-CNN model to detect architectural elements, then renders walls, doors, and windows in 3D with placeable furniture, paint tools, and a toggleable roof.

---

## System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         Browser (User)                          │
│                    http://localhost:5174                         │
│                                                                 │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │              React + Three.js Frontend (Vite)            │   │
│  │                                                          │   │
│  │  FileUpload / PdfGallery  →  Zustand Store  →  Scene3D  │   │
│  └─────────────────────────┬────────────────────────────────┘   │
└────────────────────────────│────────────────────────────────────┘
                             │ POST /api/analyze  (multipart image)
                             ▼
┌────────────────────────────────────────────────────────────────┐
│              FastAPI Backend  (port 8001)                       │
│              backend/server.py                                  │
│                                                                 │
│  • CORS for localhost:5174                                      │
│  • GET  /api/health                                             │
│  • POST /api/analyze  →  forwards image to Mask R-CNN API      │
│  • Serves built frontend from /frontend/dist (production)       │
└────────────────────────────┬───────────────────────────────────┘
                             │ POST /  (multipart image)
                             ▼
┌────────────────────────────────────────────────────────────────┐
│         Mask R-CNN API  (Flask, port 5000)                      │
│         /home/open-form/FloorPlanTo3D-API/application.py        │
│                                                                 │
│  • TensorFlow 1.15 + Keras                                      │
│  • Detects: walls, doors, windows                               │
│  • Returns: { points:[{x1,y1,x2,y2}], classes:[{name}],        │
│              averageDoor, Width, Height }                       │
└────────────────────────────────────────────────────────────────┘
```

---

## Directory Structure

```
FloorPlanTo3D-v3/
├── start.sh                   # Starts all 3 servers
├── config.json                # Ports and API URL config
├── requirements.txt           # Python deps (FastAPI, uvicorn, httpx)
│
├── backend/
│   ├── __init__.py
│   └── server.py              # FastAPI proxy server
│
└── frontend/
    ├── index.html
    ├── vite.config.ts         # Dev server (5174) + /api proxy → 8001
    ├── tsconfig.json
    ├── package.json
    └── src/
        ├── main.tsx           # React entry point
        ├── App.tsx            # Root component
        │
        ├── types/
        │   └── index.ts       # BBox, SceneElement, FurnitureItem,
        │                      # AppState, Tool, ViewMode, PdfPage, etc.
        │
        ├── store/
        │   └── sceneStore.ts  # Zustand global state + all actions
        │
        ├── api/
        │   └── client.ts      # analyzeFloorPlan() → POST /api/analyze
        │
        ├── lib/
        │   └── pdfUtils.ts    # PDF → canvas pages via pdfjs-dist v5
        │
        ├── pages/
        │   └── HomePage.tsx   # Routes between app states
        │
        └── components/
            ├── FileUpload.tsx         # Drag-drop / file picker (PNG/PDF)
            ├── PdfGallery.tsx         # PDF page thumbnails + selection
            ├── PdfResults.tsx         # Converted scenes gallery
            ├── Toolbar.tsx            # View/tool switcher + roof toggle
            ├── FurniturePanel.tsx     # Furniture type picker
            ├── WalkHint.tsx           # First-person controls hint
            │
            └── 3D Scene
                ├── Scene3D.tsx        # Canvas root, all scene logic
                ├── WallMesh.tsx       # Detected wall boxes
                ├── DoorMesh.tsx       # Animated swinging door + frame
                ├── WindowMesh.tsx     # Window frame + glass panes
                ├── FurnitureMesh.tsx  # All furniture models
                └── FirstPersonControls.tsx  # WASD walk mode
```

---

## Data Flow

### Image / PDF Input → 3D Scene

```
User uploads image or PDF
        │
        ├─ PNG/JPG ──────────────────────────────────────────┐
        │                                                    │
        └─ PDF → pdfUtils.extractPdfPages()                  │
                    │                                        │
                    ▼                                        │
             PdfGallery (user selects pages)                 │
                    │                                        │
                    ▼                                        │
             each page rendered to canvas → Blob             │
                    │                                        ▼
                    └──────────────► analyzeFloorPlan(file)
                                              │
                                    POST /api/analyze
                                              │
                                    FastAPI → Mask R-CNN
                                              │
                                    ApiResponse {
                                      points: BBox[],
                                      classes: ClassLabel[],
                                      averageDoor: number,
                                      Width, Height
                                    }
                                              │
                                    sceneStore.setScene()
                                    ┌─────────────────────┐
                                    │ scale = 1/averageDoor│
                                    │ elements: SceneElement[]
                                    └─────────────────────┘
                                              │
                                         Scene3D renders
```

### Coordinate System

```
Image (pixels)     →    3D World (metres)
─────────────────────────────────────────
  image X          →    3D X  (right)
  image Y          →    3D Z  (depth)
  (no image Z)     →    3D Y  (up = wall height)

scale = 1 / averageDoor   (door width ≈ 1 metre → pixels/metre)
```

---

## State Management (Zustand)

```
sceneStore
│
├── App Flow
│   appState: idle | uploading | analyzing | viewing | error
│             pdf-gallery | pdf-processing | pdf-results
│   previewUrl, error
│
├── Scene Data
│   elements: SceneElement[]   { id, type, bbox, color }
│   furniture: FurnitureItem[] { id, type, position, rotation }
│   scale, wallHeight
│
├── UI State
│   viewMode: orbit | firstperson
│   tool: none | paint | furniture | select
│   paintColor, selectedFurnitureType
│   selectedFurnitureId, showRoof
│
└── PDF State
    pdfPages, selectedPdfPages, processedScenes
```

---

## Frontend Components

### Scene3D.tsx — Core 3D Engine

The central component. Renders a `<Canvas>` (React Three Fiber) containing:

| Sub-component | Role |
|---|---|
| `WoodFloor` | Procedural wood-plank texture (canvas-generated) scoped to floor plan bounds |
| `BoundaryWalls` | 4 perimeter walls with gap detection for outer doors/windows (`makeSegments`) |
| `RoofMesh` | Flat slab at wallHeight + 0.12 m, toggled by `showRoof` |
| `WallMesh` | BoxGeometry per detected wall, click-to-paint in paint mode |
| `DoorMesh` | Frame + animated panel (lerp via `useFrame`), click to open/close |
| `WindowMesh` | Frame + 4 glass panes + sill, wall fill above/below |
| `FurnitureMesh` | Composed primitive furniture + gold selection ring |
| `DragHandler` | Inside Canvas; uses `useThree` to raycast against Y=0 plane for drag-move |
| `OrbitControls` | Bird's-eye orbit (disabled during furniture drag via ref) |
| `FirstPersonControls` | WASD + pointer-lock walk mode |

### Furniture System

Six furniture types, each composed of `BoxGeometry` / `CylinderGeometry` / `SphereGeometry` primitives:

| Type | Key Geometry |
|---|---|
| Chair | 4 legs + seat + backrest + cushion |
| Table | 4 legs + tabletop |
| Sofa | Frame + seat + back + 2 armrests + 2 cushions |
| Bed | Frame + mattress + headboard + footboard + blanket + pillows |
| Wardrobe | Body + 2 doors + handles + top molding |
| Plant | Terracotta pot + soil disc + 2 foliage spheres |

**Interaction:**
- **Place** — `furniture` tool → click floor → `addFurniture(type, [x,0,z])`
- **Select** — `select` tool → click furniture → gold ring appears
- **Move** — drag selected furniture; `DragHandler` raycasts to floor plane
- **Rotate** — scroll wheel (any angle) or `↺`/`↻` buttons (5° steps)
- **Delete** — right-click or 🗑 Del button

### PDF Pipeline

```
pdfjs-dist v5 (worker via Vite ?url import)
    │
    ▼
extractPdfPages(file)
  → renders each page at 2× scale to OffscreenCanvas
  → returns PdfPage[] { pageNum, thumbnailUrl, imageBlob }
    │
    ▼
PdfGallery — checkbox grid, Select All, Convert button
    │  (for each selected page)
    ▼
analyzeFloorPlan(blob) → Mask R-CNN → ApiResponse
    │
    ▼
PdfResults — cards with thumbnail + element counts
    │  (click "Open in 3D →")
    ▼
Scene3D renders the selected floor plan
```

---

## API Reference

### Mask R-CNN API (Flask, port 5000)

```
POST /
Content-Type: multipart/form-data
Body: image=<file>

Response 200:
{
  "points":      [{ "x1": 897, "y1": 108, "x2": 911, "y2": 510 }, ...],
  "classes":     [{ "name": "wall" }, { "name": "door" }, ...],
  "averageDoor": 37.0,
  "Width":       1902,
  "Height":      732
}
```

### FastAPI Backend (port 8001)

```
GET  /api/health      → { "status": "ok" }

POST /api/analyze
  Content-Type: multipart/form-data
  Body: image=<file>
  → proxies to Mask R-CNN, returns same JSON
  → HTTP 503 if Mask R-CNN unreachable
  → HTTP 120s timeout
```

---

## Servers

| Server | Port | Technology | Start command |
|---|---|---|---|
| Mask R-CNN API | 5000 | Flask + TF 1.15 | `python application.py` |
| FastAPI backend | 8001 | FastAPI + uvicorn | `uvicorn backend.server:app` |
| Vite dev server | 5174 | Vite 5 + React 18 | `npm run dev` |

All three started together via `./start.sh`.

**Vite proxy:** In development, `/api/*` requests from the browser are proxied by Vite to `http://localhost:8001`, avoiding CORS issues.

---

## Key Design Decisions

| Decision | Reason |
|---|---|
| FastAPI proxy instead of direct browser → Flask | Flask API has no CORS headers; proxy adds them cleanly |
| `scale = 1 / averageDoor` | Normalises any image resolution — door width ≈ 1 m in scene |
| Image X → 3D X, Image Y → 3D Z | Correct axis mapping (Y-up 3D, floor is XZ plane) |
| `DragHandler` inside Canvas with `useThree` | Raycasts against mathematical Y=0 plane; works even when mouse is over other meshes |
| Immediate `window.addEventListener('pointerup', cleanup, { once: true })` | Catches quick-click pointerup before React's async render cycle |
| `e.stopPropagation()` on WoodFloor click | Prevents double-firing on the dark base plane underneath (R3F fires on all ray intersections) |
| `makeSegments()` for boundary walls | Punches clean gaps for outer doors/windows without requiring complex polygon math |
| Procedural wood texture via Canvas API | No external texture file needed; tiled to floor plan scale |
