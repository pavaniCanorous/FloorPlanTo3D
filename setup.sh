#!/usr/bin/env bash
# FloorPlanTo3D-v3 — one-time setup
# Downloads model weights from S3 and installs all dependencies.
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONDA_PIP="/home/open-form/miniconda3/envs/floorplan_api/bin/pip"
WEIGHTS_DIR="$SCRIPT_DIR/mask-rcnn-api/weights"
WEIGHTS_FILE="$WEIGHTS_DIR/maskrcnn_15_epochs.h5"
S3_WEIGHTS="s3://devtestdemo-vv-mls/models/maskrcnn_15_epochs.h5"

echo "=== FloorPlanTo3D-v3 Setup ==="
echo ""

# ── 1. Copy .env if missing ──────────────────────────────────────────────────
if [ ! -f "$SCRIPT_DIR/backend/.env" ]; then
  cp "$SCRIPT_DIR/backend/.env.example" "$SCRIPT_DIR/backend/.env"
  echo "[env]      Created backend/.env from .env.example"
  echo "           → Fill in your AWS keys and API keys before running start.sh"
else
  echo "[env]      backend/.env already exists — skipping"
fi

# ── 2. Download Mask R-CNN weights from S3 ───────────────────────────────────
mkdir -p "$WEIGHTS_DIR"
if [ -f "$WEIGHTS_FILE" ]; then
  echo "[weights]  Already downloaded — skipping"
else
  echo "[weights]  Downloading maskrcnn_15_epochs.h5 from S3..."
  aws s3 cp "$S3_WEIGHTS" "$WEIGHTS_FILE"
  echo "[weights]  Done"
fi

# ── 3. Python deps (backend + mask-rcnn-api) ────────────────────────────────
echo "[pip]      Installing backend requirements..."
"$CONDA_PIP" install -r "$SCRIPT_DIR/requirements.txt" --quiet

echo "[pip]      Installing mask-rcnn-api requirements..."
"$CONDA_PIP" install -r "$SCRIPT_DIR/mask-rcnn-api/requirements.txt" --quiet

# ── 4. Node deps (export-glb) ────────────────────────────────────────────────
echo "[npm]      Installing export-glb dependencies..."
cd "$SCRIPT_DIR/export-glb" && npm install --silent

# ── 5. Node deps (frontend) ──────────────────────────────────────────────────
echo "[npm]      Installing frontend dependencies..."
cd "$SCRIPT_DIR/frontend" && npm install --silent

echo ""
echo "=== Setup complete ==="
echo ""
echo "Next steps:"
echo "  1. Edit backend/.env and fill in your credentials"
echo "  2. Run ./start.sh"
