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

logger = logging.getLogger(__name__)

MASK_RCNN_URL = os.getenv("MASK_RCNN_URL", "http://localhost:5000")
AWS_BUCKET    = os.getenv("AWS_STORAGE_BUCKET_NAME", "")
EXPORT_SCRIPT = Path(__file__).parent.parent / "export-glb" / "index.js"


def _parse_s3_url(image_url: str):
    if image_url.startswith("s3://"):
        without_scheme = image_url[5:]
        bucket, key = without_scheme.split("/", 1)
        return bucket, key
    parsed = urlparse(image_url)
    host = parsed.netloc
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
    s3 = boto3.client("s3")
    s3.download_file(bucket, key, tmp.name)
    logger.info(f"Downloaded s3://{bucket}/{key} → {tmp.name}")
    return tmp.name


def call_mask_rcnn(image_path: str) -> dict:
    with open(image_path, "rb") as f:
        resp = httpx.post(
            f"{MASK_RCNN_URL}/",
            files={"image": f},
            timeout=120.0
        )
    resp.raise_for_status()
    return resp.json()


def export_glb(scene_json: dict) -> str:
    glb_path = tempfile.mktemp(suffix=".glb")
    result = subprocess.run(
        [
            "node",
            str(EXPORT_SCRIPT),
            "--scene", json.dumps(scene_json),
            "--out",   glb_path,
        ],
        capture_output=True,
        text=True,
        timeout=60
    )
    if result.returncode != 0:
        raise RuntimeError(f"GLB export failed: {result.stderr}")
    logger.info(f"GLB exported → {glb_path}")
    return glb_path


def upload_glb_to_s3(glb_path: str, user_id: str,
                     brochure_id: str, job_id: str) -> str:
    key = f"3d-scenes/{user_id}/{brochure_id}/{job_id}.glb"
    s3 = boto3.client("s3")
    s3.upload_file(
        glb_path,
        AWS_BUCKET,
        key,
        ExtraArgs={"ContentType": "model/gltf-binary"}
    )
    url = f"s3://{AWS_BUCKET}/{key}"
    logger.info(f"Uploaded GLB → {url}")
    return url


def generate_presigned_url(s3_url: str, expiry: int = 3600) -> str:
    bucket, key = _parse_s3_url(s3_url)
    s3 = boto3.client("s3")
    return s3.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": key},
        ExpiresIn=expiry
    )


def run_3d_pipeline(job_id: str, req):
    local_image = None
    glb_path    = None
    try:
        update_job(job_id, status="processing")
        logger.info(f"Job {job_id} — processing started")

        local_image = download_from_s3(req.image_url)
        scene_json  = call_mask_rcnn(local_image)
        glb_path    = export_glb(scene_json)
        glb_s3_url  = upload_glb_to_s3(
            glb_path, req.user_id, req.brochure_id, job_id
        )

        update_job(
            job_id,
            status="completed",
            glb_s3_url=glb_s3_url,
            scene_json=json.dumps(scene_json),
            completed_at=datetime.now(timezone.utc).isoformat()
        )
        logger.info(f"Job {job_id} — completed ✓")

    except Exception as e:
        logger.error(f"Job {job_id} — failed: {e}")
        update_job(
            job_id,
            status="failed",
            error_message=str(e),
            completed_at=datetime.now(timezone.utc).isoformat()
        )
    finally:
        if local_image and Path(local_image).exists():
            Path(local_image).unlink(missing_ok=True)
        if glb_path and Path(glb_path).exists():
            Path(glb_path).unlink(missing_ok=True)
