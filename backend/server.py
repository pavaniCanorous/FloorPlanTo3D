"""
FloorPlanTo3D-v3 backend
Proxies floor-plan images to the Mask R-CNN API (localhost:5000)
and returns the scene JSON to the React frontend.
"""
from __future__ import annotations

import json
import uuid
import os
from pathlib import Path
from typing import Any, Dict, Optional
from concurrent.futures import ThreadPoolExecutor

from pydantic import BaseModel

import httpx
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from backend.db import init_db, save_job, get_job, list_jobs
from backend.worker import run_3d_pipeline, generate_presigned_url
from backend.auto_furnish import (
    get_furniture_placements, rel_to_3d,
    detect_rooms, classify_room_with_llava,
    _heuristic_classify,
)

_CFG_PATH = Path(__file__).parent.parent / "config.json"
with open(_CFG_PATH) as _f:
    CONFIG: Dict[str, Any] = json.load(_f)

MASKRCNN_URL   = CONFIG["maskrcnn_api"]["url"]
FRONTEND_PORT  = CONFIG["server"]["frontend_port"]
OLLAMA_URL     = CONFIG.get("ollama", {}).get("url", "http://localhost:11434")

app = FastAPI(title="FloorPlanTo3D-v3 API", version="1.0.0")
init_db()
_worker_pool = ThreadPoolExecutor(max_workers=6)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        f"http://localhost:{FRONTEND_PORT}",
        "http://localhost:4174",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


@app.post("/api/analyze")
async def analyze(image: UploadFile = File(...)):
    """
    Forward the floor-plan image to the Mask R-CNN API.
    Returns JSON: { points: [{x1,y1,x2,y2},...], classes: [{name},...], averageDoor: float }
    """
    content = await image.read()
    filename = image.filename or "upload.png"
    content_type = image.content_type or "image/png"

    try:
        async with httpx.AsyncClient(timeout=300.0) as client:
            resp = await client.post(
                MASKRCNN_URL,
                files={"image": (filename, content, content_type)},
            )
            resp.raise_for_status()
            return JSONResponse(resp.json())
    except httpx.ConnectError:
        raise HTTPException(
            503,
            f"Cannot connect to Mask R-CNN API at {MASKRCNN_URL}. "
            "Make sure it is running (python application.py in FloorPlanTo3D-API)."
        )
    except httpx.HTTPStatusError as e:
        raise HTTPException(e.response.status_code, f"API error: {e.response.text}")


@app.post("/api/auto-furnish")
async def auto_furnish(image: UploadFile = File(...)):
    """
    Room-aware placement pipeline:
      1. Mask R-CNN              → walls / doors / windows + scene geometry
      2. get_furniture_placements → BFS segmentation + deterministic layout
                                    (Groq LLM used if GROQ_API_KEY set, else pure rules)
      3. detect_rooms            → room bboxes for the frontend HUD (no LLaVA needed)

    Returns:
      {
        "scene":     <Mask R-CNN response>,
        "furniture": [{ type, position:[x,y,z], rotation }, ...],
        "rooms":     [{ id, bbox, center, area_m2, type, ... }, ...]
      }
    """
    content      = await image.read()
    filename     = image.filename or "upload.png"
    content_type = image.content_type or "image/png"

    # ── Step 1: Mask R-CNN ───────────────────────────────────────────────
    try:
        async with httpx.AsyncClient(timeout=300.0) as client:
            resp = await client.post(
                MASKRCNN_URL,
                files={"image": (filename, content, content_type)},
            )
            resp.raise_for_status()
            scene_data = resp.json()
    except httpx.ConnectError:
        raise HTTPException(
            503,
            f"Cannot connect to Mask R-CNN API at {MASKRCNN_URL}."
        )
    except httpx.HTTPStatusError as e:
        raise HTTPException(e.response.status_code, f"API error: {e.response.text}")

    # ── Step 2: Furniture placement (BFS segmentation + rule-based layout) ─
    # get_furniture_placements uses a reliable 120×120 occupancy grid,
    # room-relative (0–1) coordinates, and _spread() overlap removal.
    # Falls back to deterministic rules if Groq/LLaVA are unavailable.
    raw_items = await get_furniture_placements(content, content_type, scene_data)

    all_furniture = []
    for it in raw_items:
        x3, _, z3 = rel_to_3d(it["rel_x"], it["rel_y"], scene_data)
        # rotation from _deterministic_layout is in degrees → convert to radians
        rot_rad = round(float(it.get("rotation", 0)) * 3.14159265 / 180.0, 4)
        all_furniture.append({
            "type":     it["type"],
            "position": [round(x3, 3), 0.0, round(z3, 3)],
            "rotation": rot_rad,
        })

    # ── Step 3: Room bboxes for frontend HUD (heuristic type, no LLaVA) ──
    rooms = detect_rooms(scene_data)
    rooms_out = []
    for r in rooms:
        rooms_out.append({
            "id":      str(r.get("id", len(rooms_out))),
            "bbox":    r.get("bbox"),
            "center":  r.get("center"),
            "area_m2": r.get("area_m2"),
            "type":    _heuristic_classify(r.get("area_m2", 0.0)),
            "doors":   [
                {"x1": d["x1"], "y1": d["y1"], "x2": d["x2"], "y2": d["y2"]}
                for d in r.get("doors", [])
            ],
            "windows": [
                {"x1": w["x1"], "y1": w["y1"], "x2": w["x2"], "y2": w["y2"]}
                for w in r.get("windows", [])
            ],
        })

    return JSONResponse({
        "scene":     scene_data,
        "furniture": all_furniture,
        "rooms":     rooms_out,
    })


class JobRequest(BaseModel):
    image_url:       str          # s3:// or https:// URL of the floor-plan image
    user_id:         str
    brochure_id:     str
    floorplan_index: int = 0
    callback_url:    Optional[str] = None  # webhook: POST when job completes/fails

@app.post("/api/v3d/jobs")
async def create_job(req: JobRequest):
    job_id = str(uuid.uuid4())
    save_job(job_id, req)
    _worker_pool.submit(run_3d_pipeline, job_id, req)
    return {"job_id": job_id, "status": "pending"}

@app.get("/api/v3d/jobs/{job_id}")
async def get_job_status(job_id: str):
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    # GLB presigned URL
    glb_presigned = None
    if job.get("glb_s3_url"):
        try:
            glb_presigned = generate_presigned_url(job["glb_s3_url"])
        except Exception:
            pass

    # Scene JSON presigned URL
    scene_presigned = None
    if job.get("scene_s3_url"):
        try:
            scene_presigned = generate_presigned_url(job["scene_s3_url"])
        except Exception:
            pass

    # Inline scene JSON (parsed)
    scene = None
    if job.get("scene_json"):
        try:
            scene = json.loads(job["scene_json"])
        except Exception:
            pass

    return {
        "job_id":                   job["job_id"],
        "status":                   job["status"],
        "floorplan_index":          job["floorplan_index"],
        "source_image_url":         job.get("image_url"),
        # GLB
        "glb_s3_url":               job.get("glb_s3_url"),
        "glb_presigned_url":        glb_presigned,
        # Scene JSON in S3
        "scene_s3_url":             job.get("scene_s3_url"),
        "scene_json_presigned_url": scene_presigned,
        # Inline scene payload { scene, furniture, rooms }
        "scene_json":               scene,
        "error":                    job.get("error_message"),
        "created_at":               job.get("created_at"),
        "completed_at":             job.get("completed_at"),
    }

@app.get("/api/v3d/jobs")
async def list_brochure_jobs(brochure_id: str):
    return {"jobs": list_jobs(brochure_id)}


# Serve pre-built frontend in production
_DIST = Path(__file__).parent.parent / "frontend" / "dist"
if _DIST.exists():
    app.mount("/", StaticFiles(directory=str(_DIST), html=True), name="static")
