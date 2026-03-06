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

_CFG_PATH = Path(__file__).parent.parent / "config.json"
with open(_CFG_PATH) as _f:
    CONFIG: Dict[str, Any] = json.load(_f)

MASKRCNN_URL   = CONFIG["maskrcnn_api"]["url"]
FRONTEND_PORT  = CONFIG["server"]["frontend_port"]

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
        async with httpx.AsyncClient(timeout=120.0) as client:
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


class JobRequest(BaseModel):
    image_url:       str
    user_id:         str
    brochure_id:     str
    floorplan_index: int = 0
    callback_url:    Optional[str] = None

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
    presigned = None
    if job.get("glb_s3_url"):
        try:
            presigned = generate_presigned_url(job["glb_s3_url"])
        except Exception:
            presigned = None
    scene = None
    if job.get("scene_json"):
        try:
            scene = json.loads(job["scene_json"])
        except Exception:
            scene = None
    return {
        "job_id":            job["job_id"],
        "status":            job["status"],
        "floorplan_index":   job["floorplan_index"],
        "source_image_url":  job.get("image_url"),
        "glb_s3_url":        job.get("glb_s3_url"),
        "glb_presigned_url": presigned,
        "scene_json":        scene,
        "error":             job.get("error_message"),
        "created_at":        job.get("created_at"),
        "completed_at":      job.get("completed_at"),
    }

@app.get("/api/v3d/jobs")
async def list_brochure_jobs(brochure_id: str):
    return {"jobs": list_jobs(brochure_id)}


# Serve pre-built frontend in production
_DIST = Path(__file__).parent.parent / "frontend" / "dist"
if _DIST.exists():
    app.mount("/", StaticFiles(directory=str(_DIST), html=True), name="static")
