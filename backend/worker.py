import asyncio
import httpx
import json
import subprocess
import tempfile
import logging
import os
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import urlparse

import boto3
from backend.db import update_job
from backend.auto_furnish import (
    get_furniture_placements,
    rel_to_3d,
    detect_rooms,
    _heuristic_classify,
)

logger = logging.getLogger(__name__)

MASK_RCNN_URL = os.getenv("MASK_RCNN_URL", "http://localhost:5000")
AWS_BUCKET    = os.getenv("AWS_STORAGE_BUCKET_NAME", "")
EXPORT_SCRIPT = Path(__file__).parent.parent / "export-glb" / "index.js"


# ── S3 helpers ────────────────────────────────────────────────────────────────

CLOUDFRONT_BUCKET_MAP = {
    # Add your CloudFront domain → S3 bucket mappings here
    "d31efvhebzdi.cloudfront.net": os.getenv("AWS_STORAGE_BUCKET_NAME", "devtestdemo-vv-mls"),
}

def _parse_s3_url(image_url: str):
    if image_url.startswith("s3://"):
        without_scheme = image_url[5:]
        bucket, key = without_scheme.split("/", 1)
        return bucket, key
    parsed = urlparse(image_url)
    host = parsed.netloc
    # CloudFront URL → map domain to S3 bucket
    if host in CLOUDFRONT_BUCKET_MAP:
        bucket = CLOUDFRONT_BUCKET_MAP[host]
        key = parsed.path.lstrip("/")
        return bucket, key
    if ".s3." in host or host.startswith("s3."):
        if host.startswith("s3"):
            parts = parsed.path.lstrip("/").split("/", 1)
            return parts[0], parts[1] if len(parts) > 1 else ""
        else:
            bucket = host.split(".")[0]
            return bucket, parsed.path.lstrip("/")
    raise ValueError(f"Cannot parse S3 URL: {image_url}")


def download_from_s3(image_url: str) -> str:
    bucket, key = _parse_s3_url(image_url)
    suffix = Path(key).suffix or ".jpg"
    tmp = tempfile.NamedTemporaryFile(suffix=suffix, delete=False)
    tmp.close()
    boto3.client("s3").download_file(bucket, key, tmp.name)
    logger.info("Downloaded s3://%s/%s → %s", bucket, key, tmp.name)
    return tmp.name


def upload_glb_to_s3(glb_path: str, user_id: str,
                     brochure_id: str, job_id: str) -> str:
    key = f"3d-scenes/{user_id}/{brochure_id}/{job_id}.glb"
    boto3.client("s3").upload_file(
        glb_path, AWS_BUCKET, key,
        ExtraArgs={"ContentType": "model/gltf-binary"},
    )
    url = f"s3://{AWS_BUCKET}/{key}"
    logger.info("Uploaded GLB → %s", url)
    return url


def upload_json_to_s3(payload: dict, user_id: str,
                      brochure_id: str, job_id: str) -> str:
    """Upload the full scene JSON (scene + furniture + rooms) to S3."""
    key = f"3d-scenes/{user_id}/{brochure_id}/{job_id}.json"
    body = json.dumps(payload, separators=(",", ":")).encode()
    boto3.client("s3").put_object(
        Bucket=AWS_BUCKET,
        Key=key,
        Body=body,
        ContentType="application/json",
    )
    url = f"s3://{AWS_BUCKET}/{key}"
    logger.info("Uploaded scene JSON → %s", url)
    return url


def generate_presigned_url(s3_url: str, expiry: int = 3600) -> str:
    bucket, key = _parse_s3_url(s3_url)
    return boto3.client("s3").generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": key},
        ExpiresIn=expiry,
    )


# ── GLB export ────────────────────────────────────────────────────────────────

def export_glb(scene_json: dict) -> str:
    glb_path = tempfile.mktemp(suffix=".glb")
    result = subprocess.run(
        ["node", str(EXPORT_SCRIPT),
         "--scene", json.dumps(scene_json),
         "--out",   glb_path],
        capture_output=True, text=True, timeout=60,
    )
    if result.returncode != 0:
        raise RuntimeError(f"GLB export failed: {result.stderr}")
    logger.info("GLB exported → %s", glb_path)
    return glb_path


# ── Mask R-CNN call ───────────────────────────────────────────────────────────

def call_mask_rcnn(image_path: str) -> dict:
    with open(image_path, "rb") as f:
        resp = httpx.post(
            f"{MASK_RCNN_URL}/",
            files={"image": f},
            timeout=120.0,
        )
    resp.raise_for_status()
    return resp.json()


# ── Callback ──────────────────────────────────────────────────────────────────

def send_callback(callback_url: str, payload: dict) -> None:
    """Fire-and-forget POST to the external system when a job finishes."""
    if not callback_url:
        return
    try:
        resp = httpx.post(callback_url, json=payload, timeout=15.0)
        logger.info("Callback %s → HTTP %s", callback_url, resp.status_code)
    except Exception as exc:
        logger.warning("Callback to %s failed: %s", callback_url, exc)


# ── Auto-furnish (sync wrapper for async functions) ───────────────────────────

def _run_auto_furnish(image_bytes: bytes, content_type: str,
                      scene_data: dict) -> tuple:
    """
    Run the async furniture pipeline in a new event loop (worker thread safe).
    Returns (furniture_list, rooms_list).
    """
    async def _pipeline():
        raw_items = await get_furniture_placements(
            image_bytes, content_type, scene_data,
        )
        furniture = []
        for it in raw_items:
            x3, _, z3 = rel_to_3d(it["rel_x"], it["rel_y"], scene_data)
            rot_rad = round(float(it.get("rotation", 0)) * 3.14159265 / 180.0, 4)
            furniture.append({
                "type":     it["type"],
                "position": [round(x3, 3), 0.0, round(z3, 3)],
                "rotation": rot_rad,
            })
        return furniture

    furniture = asyncio.run(_pipeline())

    # Room detection is synchronous
    raw_rooms = detect_rooms(scene_data)
    rooms = []
    for r in raw_rooms:
        rooms.append({
            "id":      str(r.get("id", len(rooms))),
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

    return furniture, rooms


# ── Main pipeline ─────────────────────────────────────────────────────────────

def run_3d_pipeline(job_id: str, req) -> None:
    """
    Full async-compatible pipeline (runs in ThreadPoolExecutor):

      1. Download floor-plan image from S3
      2. Mask R-CNN  → walls / doors / windows
      3. Auto-furnish → furniture placements + room bboxes
      4. Build combined payload { scene, furniture, rooms }
      5. Upload payload as JSON to S3
      6. Export GLB from Mask R-CNN scene → upload to S3
      7. Mark job completed + fire optional callback
    """
    local_image = None
    glb_path    = None
    try:
        update_job(job_id, status="processing")
        logger.info("Job %s — processing started", job_id)

        # ── 1. Download image from S3 ─────────────────────────────────────
        local_image  = download_from_s3(req.image_url)
        image_bytes  = Path(local_image).read_bytes()
        content_type = (
            "image/jpeg" if local_image.endswith((".jpg", ".jpeg")) else "image/png"
        )

        # ── 2. Mask R-CNN ─────────────────────────────────────────────────
        scene_data = call_mask_rcnn(local_image)

        # ── 3. Auto-furnish ───────────────────────────────────────────────
        furniture, rooms = _run_auto_furnish(image_bytes, content_type, scene_data)

        # ── 4. Combined payload ───────────────────────────────────────────
        payload = {
            "scene":     scene_data,
            "furniture": furniture,
            "rooms":     rooms,
        }

        # ── 5. Upload scene JSON to S3 ────────────────────────────────────
        scene_s3_url = upload_json_to_s3(
            payload, req.user_id, req.brochure_id, job_id,
        )

        # ── 6. Export + upload GLB ────────────────────────────────────────
        glb_path   = export_glb(scene_data)
        glb_s3_url = upload_glb_to_s3(
            glb_path, req.user_id, req.brochure_id, job_id,
        )

        # ── 7. Mark completed ─────────────────────────────────────────────
        completed_at = datetime.now(timezone.utc).isoformat()
        update_job(
            job_id,
            status="completed",
            glb_s3_url=glb_s3_url,
            scene_s3_url=scene_s3_url,
            scene_json=json.dumps(payload),
            completed_at=completed_at,
        )
        logger.info("Job %s — completed ✓", job_id)

        # ── 8. Webhook callback ───────────────────────────────────────────
        callback_url = getattr(req, "callback_url", None)
        if callback_url:
            try:
                glb_presigned   = generate_presigned_url(glb_s3_url)
                scene_presigned = generate_presigned_url(scene_s3_url)
            except Exception:
                glb_presigned = scene_presigned = None
            send_callback(callback_url, {
                "job_id":                job_id,
                "status":                "completed",
                "brochure_id":           req.brochure_id,
                "floorplan_index":       req.floorplan_index,
                "glb_url":               glb_s3_url,
                "glb_presigned_url":     glb_presigned,
                "scene_json_presigned":  scene_presigned,
                "completed_at":          completed_at,
            })

    except Exception as exc:
        logger.error("Job %s — failed: %s", job_id, exc)
        update_job(
            job_id,
            status="failed",
            error_message=str(exc),
            completed_at=datetime.now(timezone.utc).isoformat(),
        )
        # Notify caller of failure too
        callback_url = getattr(req, "callback_url", None)
        if callback_url:
            send_callback(callback_url, {
                "job_id":      job_id,
                "status":      "failed",
                "brochure_id": getattr(req, "brochure_id", ""),
                "error":       str(exc),
            })
    finally:
        if local_image and Path(local_image).exists():
            Path(local_image).unlink(missing_ok=True)
        if glb_path and Path(glb_path).exists():
            Path(glb_path).unlink(missing_ok=True)
