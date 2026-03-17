#!/usr/bin/env bash
# FloorPlanTo3D-v3 — starts Mask R-CNN API + web backend + frontend
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONDA_PYTHON="/home/open-form/miniconda3/envs/floorplan_api/bin/python"
CONDA_UVICORN="/home/open-form/miniconda3/envs/floorplan_api/bin/uvicorn"
API_DIR="$SCRIPT_DIR/mask-rcnn-api"

echo "=== FloorPlanTo3D-v3 ==="
echo ""

# ── 0. Ollama (LLaVA vision model, port 11434) ──────────────────────────────
if curl -sf http://localhost:11434/api/tags >/dev/null 2>&1; then
  echo "[ollama]   Already running on          http://localhost:11434"
  OLLAMA_PID=""
else
  echo "[ollama]   Starting Ollama on           http://localhost:11434"
  /home/open-form/.local/bin/ollama serve &
  OLLAMA_PID=$!
  # wait until Ollama is ready (max 15s)
  for i in $(seq 1 15); do
    sleep 1
    if curl -sf http://localhost:11434/api/tags >/dev/null 2>&1; then break; fi
  done
  echo "[ollama]   Ready"
fi

# ── 1. Mask R-CNN API (Flask, port 5000) ────────────────────────────────────
echo "[api]      Starting Mask R-CNN API on  http://localhost:5000"
cd "$API_DIR"
PROTOCOL_BUFFERS_PYTHON_IMPLEMENTATION=python \
  /home/open-form/miniconda3/envs/floorplan_api/bin/gunicorn \
  -w 1 \
  -b 0.0.0.0:5000 \
  --timeout 300 \
  --worker-class sync \
  application:application &
API_PID=$!

# ── 2. FastAPI backend (port 8005) ─────────────────────────────────────────
echo "[backend]  Starting FastAPI proxy on   http://localhost:8005"
cd "$SCRIPT_DIR"
set -a && source "$SCRIPT_DIR/backend/.env" && set +a
"$CONDA_UVICORN" backend.server:app --host 0.0.0.0 --port 8005 --reload &
BACKEND_PID=$!

# ── 3. Vite dev server (port 5174) ─────────────────────────────────────────
echo "[frontend] Starting Vite dev server on http://localhost:5174"
cd "$SCRIPT_DIR/frontend"
npm run dev &
FRONTEND_PID=$!

echo ""
echo "  Open:  http://localhost:5174"
echo ""
echo "  Note: Mask R-CNN loads ~30s on first request (CPU inference)"
echo ""
echo "Press Ctrl+C to stop all servers."

trap "kill $API_PID $BACKEND_PID $FRONTEND_PID ${OLLAMA_PID:-} 2>/dev/null; exit" INT TERM
wait
