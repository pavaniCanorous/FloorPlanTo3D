"""
FloorPlanTo3D-v3 backend
Proxies floor-plan images to the Mask R-CNN API (localhost:5000)
and returns the scene JSON to the React frontend.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict

import httpx
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

_CFG_PATH = Path(__file__).parent.parent / "config.json"
with open(_CFG_PATH) as _f:
    CONFIG: Dict[str, Any] = json.load(_f)

MASKRCNN_URL   = CONFIG["maskrcnn_api"]["url"]
FRONTEND_PORT  = CONFIG["server"]["frontend_port"]

app = FastAPI(title="FloorPlanTo3D-v3 API", version="1.0.0")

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


# Serve pre-built frontend in production
_DIST = Path(__file__).parent.parent / "frontend" / "dist"
if _DIST.exists():
    app.mount("/", StaticFiles(directory=str(_DIST), html=True), name="static")
