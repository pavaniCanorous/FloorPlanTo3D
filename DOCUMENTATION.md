# FloorPlanTo3D-v3 Complete Technical Documentation

## Table of Contents
1. [Project Overview](#project-overview)
2. [System Architecture](#system-architecture)
3. [Directory Structure](#directory-structure)
4. [Quick Start Guide](#quick-start-guide)
5. [Environment Configuration](#environment-configuration)
6. [API Reference](#api-reference)
7. [Component Documentation](#component-documentation)
8. [Key Features](#key-features)
9. [Technology Stack](#technology-stack)
10. [Troubleshooting](#troubleshooting)

---

## Project Overview

**FloorPlanTo3D-v3** is a complete system that converts 2D floor plan images (PNG/JPG or PDF) into interactive 3D scenes rendered in the browser. The system uses:

- **Mask R-CNN** - Deep learning model to detect architectural elements (walls, doors, windows)
- **FastAPI** - Backend proxy server with async job processing
- **React + Three.js** - Interactive 3D frontend with furniture placement and virtual tour
- **Ollama LLaVA** - Local AI for room detection and classification
- **Groq** - Free-tier AI for intelligent furniture layout generation

### Key Capabilities
- Upload floor plan images (PNG, JPG) or multi-page PDFs
- Automatic room detection and segmentation
- AI-powered furniture placement (bedroom, living room, kitchen, etc.)
- Interactive 3D viewer with orbit and first-person controls
- Paint walls with custom colors
- Add/remove/move furniture
- Toggle roof visibility
- Export to GLB/STL format for use in other applications
- Background job processing with S3 storage for brochure systems

---

## System Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         Browser (User)                               │
│                    http://localhost:5174                              │
│                                                                     │
│  ┌────────────────────────────────────────────────────────────────┐ │
│  │              React + Three.js Frontend (Vite)                 │ │
│  │                                                            │ │
│  │  FileUpload / PdfGallery  →  Zustand Store  →  Scene3D     │ │
│  └─────────────────────────┬────────────────────────────────────┘ │
└────────────────────────────│────────────────────────────────────────┘
                             │ POST /api/analyze  (multipart image)
                             ▼
┌─────────────────────────────────────────────────────────────────────┐
│              FastAPI Backend  (port 8005)                            │
│              backend/server.py                                        │
│                                                                     │
│  • CORS for localhost:5174                                          │
│  • GET  /api/health                                                 │
│  • POST /api/analyze  →  forwards image to Mask R-CNN API         │
│  • POST /api/auto-furnish  →  full pipeline with furniture         │
│  • POST /api/v3d/convert  →  direct GLB/STL export                 │
│  • POST /api/v3d/jobs  →  async job processing                      │
│  • Serves built frontend from /frontend/dist (production)          │
└────────────────────────────┬────────────────────────────────────────┘
                             │ POST /  (multipart image)
                             ▼
┌─────────────────────────────────────────────────────────────────────┐
│         Mask R-CNN API  (Flask, port 5000)                           │
│         mask-rcnn-api/application.py                                 │
│                                                                     │
│  • TensorFlow 1.15 + Keras                                          │
│  • Detects: walls, doors, windows                                    │
│  • Returns: { points:[{x1,y1,x2,y2}], classes:[{name}],            │
│              averageDoor, Width, Height }                           │
└─────────────────────────────────────────────────────────────────────┘
```

### Additional Services

| Service | Port | Purpose |
|---------|------|---------|
| Ollama | 11434 | Local LLaVA vision model for room detection |
| Gunicorn | 5000 | WSGI server for Mask R-CNN Flask app |

### Trust and Network Boundaries

| Boundary | Exposure | Auth |
|---|---|---|
| Browser → FastAPI (8005) | Public in production | CORS allowlist; `FLOORPLAN3D_API_KEY` on job endpoints |
| FastAPI → Mask R-CNN (5000) | Loopback only | None |
| FastAPI → Ollama (11434) | Loopback only | None |
| FastAPI → S3 / Groq | Outbound internet | AWS SigV4; `GROQ_API_KEY` |

Mask R-CNN and Ollama have **no authentication**. Neither should ever be bound to a public interface. Note that `config.json` sets the FastAPI host to `0.0.0.0` — that binds all interfaces, so in any shared-network deployment the backend must sit behind a reverse proxy or firewall.

---

## Request Lifecycle

The synchronous path, from drop-file to rendered scene:

```
1. Browser        FileUpload.tsx reads the File into memory.
                  PDFs first go through pdfUtils.ts → pdfjs-dist renders
                  each page to a canvas at 2x scale → PNG blob per page.

2. Browser        api/client.ts POSTs multipart/form-data to /api/analyze
                  (Vite dev server proxies /api → localhost:8005).

3. FastAPI        server.py receives the upload and forwards the image
                  body to MASK_RCNN_URL as a fresh multipart request
                  via httpx (async).

4. Mask R-CNN     application.py runs inference under a shared TensorFlow
                  session. Returns bounding boxes, per-box class names,
                  averageDoor, and source image dimensions.

5. FastAPI        Relays the detection JSON back to the browser unchanged
                  (on /api/analyze) — or continues into the auto-furnish
                  pipeline (on /api/auto-furnish).

6. Browser        sceneStore (Zustand) holds elements[]; Scene3D subscribes
                  and renders one mesh per element via React Three Fiber.
```

**The TensorFlow session is process-global and single-threaded.** Concurrent requests to Mask R-CNN serialize behind it. This is the system's throughput ceiling, and it is why the first request after boot takes ~30 seconds — the model is loaded lazily on first inference, not at import.

### Pixel-to-Metre Scale Inference

Detection returns pixel coordinates. The 3D scene is in metres. The bridge is `averageDoor` — the mean detected door width in pixels. Since interior doors are a near-universal ~0.8–0.9 m, the ratio of that constant to `averageDoor` yields a pixels-per-metre scale for the whole plan.

> **Unverified.** The exact assumed door width and where the division happens are not stated in the source material and were not confirmed against `backend/auto_furnish.py`. The `averageDoor` field's presence in the detection response and the `area_m2` field in the room response together imply this mechanism, but confirm before relying on it. This is the single most likely source of "the whole model is the wrong size" bugs.

---

## Directory Structure

```
FloorPlanTo3D-v3/
├── start.sh                   # Starts all servers
├── setup.sh                   # One-time setup script
├── config.json                # Ports and API URL configuration
├── requirements.txt            # Python dependencies (FastAPI backend)
│
├── backend/
│   ├── __init__.py
│   ├── server.py              # FastAPI main server (port 8005)
│   ├── worker.py              # Background job processor
│   ├── auto_furnish.py        # AI furniture placement pipeline
│   ├── db.py                 # SQLite job tracking database
│   ├── .env                  # Environment variables (API keys)
│   └── .env.example          # Environment template
│
├── frontend/
│   ├── package.json           # Node dependencies
│   ├── vite.config.ts        # Vite config with /api proxy
│   ├── tsconfig.json
│   ├── index.html
│   ├── dist/                  # Production build output
│   └── src/
│       ├── main.tsx          # React entry point
│       ├── App.tsx          # Root component
│       ├── types/
│       │   └── index.ts      # TypeScript interfaces
│       ├── store/
│       │   └── sceneStore.ts # Zustand global state
│       ├── api/
│       │   └── client.ts     # API client functions
│       ├── lib/
│       │   └── pdfUtils.ts  # PDF processing utilities
│       ├── pages/
│       │   └── HomePage.tsx  # Main page router
│       └── components/
│           ├── FileUpload.tsx        # Drag-drop upload
│           ├── PdfGallery.tsx        # PDF page selector
│           ├── PdfResults.tsx       # Converted scene gallery
│           ├── Toolbar.tsx          # View/tool switcher
│           ├── FurniturePanel.tsx   # Furniture type picker
│           ├── WalkHint.tsx          # First-person hint
│           └── 3D/
│               ├── Scene3D.tsx       # Main 3D canvas
│               ├── WallMesh.tsx      # Wall rendering
│               ├── DoorMesh.tsx      # Animated doors
│               ├── WindowMesh.tsx    # Window frames
│               ├── FurnitureMesh.tsx # All furniture types
│               └── FirstPersonControls.tsx
│
├── mask-rcnn-api/
│   ├── application.py         # Flask API (port 5000)
│   ├── requirements.txt      # TensorFlow dependencies
│   ├── mrcnn/               # Mask R-CNN implementation
│   └── weights/
│       └── maskrcnn_15_epochs.h5  # Model weights (downloaded at setup)
│
└── export-glb/
    ├── package.json          # Node dependencies (three.js)
    └── index.js             # GLB/STL export script
```

---

## Quick Start Guide

### Prerequisites

1. **Python 3.9+** with Miniconda
2. **Node.js 18+** with npm
3. **AWS CLI** (for S3 features)
4. **Ollama** installed (`curl -fsSL https://ollama.com/install.sh | sh`)
5. **Miniconda** installed

### Step 1: One-Time Setup

```bash
# Navigate to project directory
cd FloorPlanTo3D-v3

# Run setup (downloads model weights, installs deps)
./setup.sh

# Edit backend/.env with your credentials
nano backend/.env
```

### Step 2: Start All Services

```bash
./start.sh
```

This will start:
- **Ollama** (port 11434) - Vision AI
- **Mask R-CNN API** (port 5000) - Floor plan detection
- **FastAPI Backend** (port 8005) - Main API
- **Vite Dev Server** (port 5174) - Frontend

### Step 3: Access the Application

Open browser: http://localhost:5174

---

## Environment Configuration

### backend/.env

```bash
# AWS Credentials (required for job system)
AWS_ACCESS_KEY_ID=your_aws_access_key
AWS_SECRET_ACCESS_KEY=your_aws_secret_key
AWS_STORAGE_BUCKET_NAME=your_s3_bucket_name
AWS_S3_REGION_NAME=us-east-1

# API Configuration
MASK_RCNN_URL=http://localhost:5000
FLOORPLAN3D_API_KEY=your_api_key_here

# Optional AI Providers (used for fallback)
ANTHROPIC_API_KEY=
GEMINI_API_KEY=
GROQ_API_KEY=                    # Free tier at https://console.groq.com
ROBOFLOW_API_KEY=
```

### config.json

```json
{
  "app": { "name": "FloorPlanTo3D-v3", "version": "1.0.0" },
  "server": { "host": "0.0.0.0", "port": 8001, "frontend_port": 5174 },
  "maskrcnn_api": { "url": "http://localhost:5000" },
  "ollama": { "url": "http://localhost:11434" }
}
```

---

## API Reference

### Health Check

```http
GET /api/health
```

Response:
```json
{ "status": "ok" }
```

### Analyze Floor Plan

```http
POST /api/analyze
Content-Type: multipart/form-data

Body: image=<file>
```

Response:
```json
{
  "points": [
    { "x1": 897, "y1": 108, "x2": 911, "y2": 510 },
    ...
  ],
  "classes": [
    { "name": "wall" },
    { "name": "door" },
    { "name": "window" }
  ],
  "averageDoor": 37.0,
  "Width": 1902,
  "Height": 732
}
```

### Auto-Furnish (Full Pipeline)

```http
POST /api/auto-furnish
Content-Type: multipart/form-data

Body: image=<file>
```

Response:
```json
{
  "scene": { ... },
  "furniture": [
    { "type": "bed", "position": [2.5, 0, 1.2], "rotation": 0 },
    { "type": "sofa", "position": [3.0, 0, 4.5], "rotation": 1.57 },
    ...
  ],
  "rooms": [
    {
      "id": 0,
      "bbox": { "min_x": 100, "min_y": 200, "max_x": 500, "max_y": 600 },
      "center": { "cx": 300, "cy": 400 },
      "area_m2": 12.5,
      "type": "bedroom",
      "doors": [...],
      "windows": [...]
    },
    ...
  ]
}
```

### Convert to GLB/STL

```http
POST /api/v3d/convert?format=glb
Content-Type: multipart/form-data

Body: image=<file>
```

Response: Binary GLB/STL file download

### Async Job System

```http
# Create job
POST /api/v3d/jobs
Content-Type: application/json

{
  "image_url": "s3://bucket/floorplan.png",
  "user_id": "user123",
  "brochure_id": "brochure456",
  "floorplan_index": 0,
  "callback_url": "https://example.com/webhook"
}

# Get job status
GET /api/v3d/jobs/{job_id}

# List jobs for brochure
GET /api/v3d/jobs?brochure_id=brochure456
```

### Job System Internals

The synchronous endpoints block for the full inference duration — tens of seconds. The job system exists so a brochure backend can fire and forget.

```
POST /api/v3d/jobs
      │
      ├─ validates payload, inserts a row into backend/jobs.db (SQLite)
      ├─ returns a job_id immediately
      ▼
backend/worker.py  (separate process)
      │
      ├─ claims the pending row
      ├─ fetches image_url from S3
      ├─ runs the same pipeline as /api/v3d/convert
      ├─ uploads the resulting GLB back to S3
      ├─ writes the presigned URL onto the job row
      ▼
POST callback_url   ← webhook fires with the terminal status
```

**`worker.py` is a separate process from `server.py`.** If jobs sit forever in a pending state and the API is otherwise healthy, the worker is not running. Check that before debugging anything else.

**Job identity** is `(brochure_id, floorplan_index)` — `floorplan_index` distinguishes multiple plans within one brochure, which is what makes `GET /api/v3d/jobs?brochure_id=…` a meaningful query.

> **Unverified.** The exact job status values, the retry policy on failure, whether the callback is retried, and how the worker claims rows without racing a second worker are not documented in the source material. Read `backend/db.py` and `backend/worker.py` before assuming any of it. The SQLite backing store means **the worker does not safely scale past one process** — `db.py` would need to move to PostgreSQL first, as noted under Scaling Considerations.

---

## Configuration Precedence

Two files configure the system and they overlap. Which wins is not documented — verify against `server.py` before changing either.

| Setting | `config.json` | `backend/.env` |
|---|---|---|
| Backend port | `server.port` | — |
| Frontend port | `server.frontend_port` | — |
| Mask R-CNN URL | `maskrcnn_api.url` | `MASK_RCNN_URL` |
| Ollama URL | `ollama.url` | — |
| Credentials | — | AWS, Groq, etc. |

**The Mask R-CNN URL is specified in both places.** If the backend cannot reach Mask R-CNN despite the Flask app running, you are probably editing the file that loses.

> **Port discrepancy.** The `config.json` sample above shows `"port": 8001`, while the architecture diagram, `start.sh` output, health checks, and the `uvicorn` command all use **8005**. The `config.json` sample is likely stale. Assume 8005; if the backend comes up on 8001, this is why — and `frontend/vite.config.ts` will be proxying to the wrong place.

Rule of thumb: **credentials and secrets belong in `.env` and never in `config.json`**, which is committed.

---

## The Auto-Furnish Pipeline

`POST /api/auto-furnish` chains five stages in `backend/auto_furnish.py`. Every stage after the first degrades gracefully — the endpoint returns a usable scene even with Ollama down and no `GROQ_API_KEY` set.

### Stage 1 — Detection

Same Mask R-CNN call as `/api/analyze`. Yields wall/door/window boxes in pixel space.

### Stage 2 — Room Segmentation

Walls are rasterized into a binary mask. A **BFS flood-fill** over the non-wall pixels partitions the interior into connected components; each component becomes a candidate room.

**Fallback:** when interior walls are sparse or broken — a common failure on low-resolution scans, where wall segments don't quite touch — flood-fill leaks and returns one giant room. The pipeline detects this and falls back to **geometric partitioning**. The leak threshold is not documented; find it in `auto_furnish.py`.

### Stage 3 — Room Classification

Each room's bounding box is cropped from the source image and sent to **Ollama LLaVA 13b**, which names it. The vision model sees fixtures a geometric heuristic cannot — a toilet makes a bathroom regardless of the room's dimensions.

**Fallback:** `_heuristic_classify()` assigns a type from `area_m2`, aspect ratio, and door/window counts. Purely geometric, and noticeably worse: it cannot distinguish a small bedroom from a large bathroom.

Valid types live in `_ROOM_TYPE_LIST`.

### Stage 4 — Layout Generation

The room's type, dimensions, and door/window positions are serialized into a prompt for **Groq `llama-3.3-70b`**, which returns furniture placements as `{type, position, rotation}`.

**Fallback:** when `GROQ_API_KEY` is unset, deterministic rules in `ROOM_FURNITURE_RULES` place a fixed furniture set per room type at rule-derived positions. Always available, no network, and reproducible — the LLM path is not.

### Stage 5 — Overlap Resolution

Proposed placements are checked against `FOOTPRINTS` (a per-type width × depth rectangle). Overlapping items are displaced until no two footprints intersect and none clips a wall.

This stage exists because **an LLM will confidently place a bed on top of a wardrobe.** It is the guardrail on Stage 4, and it runs regardless of which Stage 4 path produced the layout.

### Degradation Summary

| Missing | Effect |
|---|---|
| Ollama | Room types from geometry alone; names get noticeably worse |
| `GROQ_API_KEY` | Deterministic rule-based layouts instead of LLM layouts |
| Both | Still returns a furnished scene; quality drops, nothing errors |

---

## Component Documentation

### Frontend State Management (Zustand)

The `sceneStore` manages all application state:

```typescript
interface SceneStore {
  // App Flow
  appState: 'idle' | 'uploading' | 'analyzing' | 'viewing' | 'error'
  
  // Scene Data
  elements: SceneElement[]   // Detected walls, doors, windows
  furniture: FurnitureItem[] // Placed furniture
  
  // UI State  
  viewMode: 'orbit' | 'firstperson'
  tool: 'none' | 'paint' | 'furniture' | 'select'
  showRoof: boolean
}
```

### 3D Components

| Component | Description |
|-----------|-------------|
| Scene3D | Main canvas with React Three Fiber |
| WallMesh | BoxGeometry for each detected wall |
| DoorMesh | Animated swinging door with frame |
| WindowMesh | Window with frame, glass, and sill |
| FurnitureMesh | 6 furniture types (chair, table, sofa, bed, wardrobe, plant) |
| FirstPersonControls | WASD + mouse look navigation |

### Furniture System

Six furniture types with primitive composition:

| Type | Composition |
|------|-------------|
| Chair | 4 legs + seat + backrest + cushion |
| Table | 4 legs + tabletop |
| Sofa | Frame + seat + back + 2 armrests + 2 cushions |
| Bed | Frame + mattress + headboard + footboard + blanket + pillows |
| Wardrobe | Body + 2 doors + handles + top molding |
| Plant | Terracotta pot + soil + foliage spheres |

### PDF Pipeline

1. `pdfjs-dist` extracts pages from PDF
2. Each page rendered to canvas at 2x scale
3. User selects pages in PdfGallery
4. Selected pages sent to analyze endpoint
5. Results displayed in PdfResults

---

## Key Features

### 1. AI-Powered Room Detection
- Uses Ollama LLaVA 13b to identify room names
- BFS flood-fill segmentation on wall mask
- Fallback to geometric partitioning when interior walls are sparse

### 2. Intelligent Furniture Placement
- Groq llama-3.3-70b for layout generation (if API key provided)
- Deterministic rules fallback (no external API required)
- Physics-based overlap prevention
- Per-room-type furniture rules

### 3. Interactive 3D View
- Orbit camera (default) or first-person walk mode
- Click to place furniture
- Drag to move, scroll to rotate
- Paint walls with custom colors
- Toggle roof visibility

### 4. Export Capabilities
- GLB format for web/AR applications
- STL format for 3D printing
- Presigned S3 URLs for brochure systems

---

## Technology Stack

### Backend
- **Python 3.9+**
- FastAPI - Web framework
- Uvicorn - ASGI server
- TensorFlow 1.15 - ML framework
- Keras - Neural network API
- SQLite - Job tracking
- httpx - Async HTTP client

### Frontend
- **React 18** - UI framework
- **TypeScript** - Type safety
- **Vite** - Build tool
- **Three.js** - 3D rendering
- **React Three Fiber** - React Three.js binding
- **Zustand** - State management
- **pdfjs-dist** - PDF processing

### ML/AI
- **Mask R-CNN** - Object detection for floor plans
- **Ollama LLaVA** - Vision language model (local)
- **Groq** - LLM for furniture layout (cloud, free tier)

---

## Troubleshooting

### Server Won't Start

1. Check if ports are available:
   ```bash
   lsof -i :5000  # Mask R-CNN
   lsof -i :8005  # FastAPI
   lsof -i :5174  # Frontend
   lsof -i :11434 # Ollama
   ```

2. Verify conda environment:
   ```bash
   conda activate floorplan_api
   ```

### Mask R-CNN Model Not Loading

- Ensure weights file exists: `mask-rcnn-api/weights/maskrcnn_15_epochs.h5`
- Run setup.sh to download from S3:
  ```bash
  aws s3 cp s3://devtestdemo-vv-mls/models/maskrcnn_15_epochs.h5 mask-rcnn-api/weights/
  ```

### Ollama Not Responding

1. Start Ollama service:
   ```bash
   ollama serve
   ```

2. Pull required model:
   ```bash
   ollama pull llava:13b
   ```

### Frontend API Errors

1. Check backend is running: `curl http://localhost:8005/api/health`
2. Check Vite proxy in `vite.config.ts` points to correct backend port

### Out of Memory Errors

- Reduce image resolution before upload
- Restart services to clear memory
- For production, use GPU-enabled TensorFlow

---

## Deployment Notes

### Production Build

```bash
cd frontend
npm run build
# Frontend will be served from frontend/dist by FastAPI
```

### Environment Variables for Production

Set these in `backend/.env`:
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_STORAGE_BUCKET_NAME`
- `GROQ_API_KEY` (optional, for better furniture layouts)

### Scaling Considerations

1. **Mask R-CNN**: Single-threaded due to TensorFlow session sharing. Run multiple instances behind a load balancer if needed.

2. **Ollama**: Can be run on a separate machine with GPU.

3. **Job System**: Uses SQLite by default. For high concurrency, migrate to PostgreSQL in `db.py`.

---

## Common Tasks

### Adding New Furniture Types

1. Add type to `VALID_TYPES` in `backend/auto_furnish.py`
2. Add footprint to `FOOTPRINTS` dictionary
3. Add to `ROOM_FURNITURE_RULES` for appropriate rooms
4. Create mesh component in `frontend/src/components/FurnitureMesh.tsx`

### Adding New Room Types

1. Update `_ROOM_TYPE_LIST` in `backend/auto_furnish.py`
2. Add furniture rules in `ROOM_FURNITURE_RULES`
3. Add heuristic classification logic in `_heuristic_classify()`

### Modifying Detection Model

1. Retrain Mask R-CNN with additional classes
2. Update `PredictionConfig.NUM_CLASSES` in `mask-rcnn-api/application.py`
3. Update `getClassNames()` mapping
4. Download new weights to `mask-rcnn-api/weights/`

---

## Known Gaps in This Document

This document was expanded without access to the source tree. The following are **not** covered, and each is a place where an implementer will need to read the code rather than trust this file:

| Area | What's missing | Where to look |
|---|---|---|
| Scale inference | Assumed door width; where pixels→metres happens | `backend/auto_furnish.py` |
| Job states | Status enum, retry policy, callback retries, worker row-claiming | `backend/db.py`, `backend/worker.py` |
| Error contracts | HTTP status codes and error body shape for every endpoint | `backend/server.py` |
| Auth | How `FLOORPLAN3D_API_KEY` is checked, and on which routes | `backend/server.py` |
| Flood-fill fallback | The threshold that triggers geometric partitioning | `backend/auto_furnish.py` |
| Config precedence | Whether `config.json` or `.env` wins for `MASK_RCNN_URL` | `backend/server.py` |
| Upload limits | Max image dimensions, file size cap, accepted MIME types | `backend/server.py` |
| Coordinate origin | Whether the 3D scene origin is the plan's corner or centroid | `frontend/src/store/sceneStore.ts` |

Sections marked **Unverified** above are inferences drawn from the shape of the documented API responses. They are plausible and internally consistent, but they are not confirmed.

---

## Support

For issues or questions:
- Check logs in each service terminal
- Review ARCHITECTURE.md for detailed design
- Verify all services are running with health endpoints
