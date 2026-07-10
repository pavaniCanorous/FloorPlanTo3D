# FloorPlanTo3D-v3 Quick Reference Guide



### One-Time Setup

On the shared machine (`/home/open-form/Desktop/FloorPlanTo3D-v3`) the lead already completed all of this:

- [x] Downloaded Mask R-CNN model weights
- [x] Installed Python dependencies
- [x] Installed Node.js dependencies
- [x] Created environment configuration
- [x] Pulled Ollama LLaVA model

**On that machine, skip to [Daily Start Procedure](#daily-start-procedure).**

If you are setting up a fresh machine, the two steps that trip people up are the Mask R-CNN weights and Ollama. Both are documented in full below.

---

## Setting Up a Fresh Machine

### A. Download the Mask R-CNN weights

The detection model does not ship with the repo. It is a Keras `.h5` file in a private S3 bucket, and the Flask API will not start without it.

**Destination path — the filename must match exactly:**

```
mask-rcnn-api/weights/maskrcnn_15_epochs.h5
```

**1. Configure AWS credentials.** The bucket is private, so `aws s3 cp` needs credentials that can read it. Get the key and secret from whoever administers the project's AWS account — they are not in the repo.

```bash
aws configure
```

```
AWS Access Key ID     [None]: <from your AWS admin>
AWS Secret Access Key [None]: <from your AWS admin>
Default region name   [None]: us-east-1
Default output format [None]: json
```

**2. Confirm you can see the object before downloading it.**

```bash
aws s3 ls s3://devtestdemo-vv-mls/models/
```

You should see `maskrcnn_15_epochs.h5` listed.

- `AccessDenied` → credentials are valid but lack read permission on the bucket. Go back to your admin.
- `InvalidAccessKeyId` → the credentials themselves are wrong.

**3. Download.**

```bash
cd /home/open-form/Desktop/FloorPlanTo3D-v3
mkdir -p mask-rcnn-api/weights
aws s3 cp s3://devtestdemo-vv-mls/models/maskrcnn_15_epochs.h5 mask-rcnn-api/weights/
```

**4. Verify the file is real and not a truncated error response.**

```bash
ls -lh mask-rcnn-api/weights/maskrcnn_15_epochs.h5
```

A healthy file is on the order of hundreds of megabytes. If it is a few hundred **bytes**, a failed `s3 cp` wrote the S3 error XML to disk under that name. Delete it and retry.

> `setup.sh` is documented as performing this download for you. Running `./setup.sh` may make the manual steps unnecessary.

**No AWS access?** There is no documented alternative source. Ask the lead to send you the `.h5` directly and drop it into `mask-rcnn-api/weights/`.

---

### B. Install Ollama and pull the vision model

Ollama runs the LLaVA vision model locally to look at each detected room and name it ("bedroom", "kitchen"). It is not strictly required — without it the system falls back to heuristic room classification — but room names will be worse.

**1. Install.**

```bash
curl -fsSL https://ollama.com/install.sh | sh
```

The installer places the binary and registers a systemd service. Verify:

```bash
ollama --version
```

**2. Start the server.** The installer may already have it listening. If not:

```bash
ollama serve
```

Leave that terminal open. To run it as a background service that survives reboots:

```bash
sudo systemctl enable --now ollama
```

Confirm it is up — this should return JSON, not a connection error:

```bash
curl http://localhost:11434/api/tags
```

**3. Pull the model.**

```bash
ollama pull llava:13b
```

**This is a large download — roughly 8 GB**, and it needs comparable free disk space. Models land in `~/.ollama/models`, or in `/usr/share/ollama/.ollama/models` when Ollama runs as a systemd service under its own user.

**4. Verify it registered and actually loads.**

```bash
ollama list                              # llava:13b should appear
ollama run llava:13b "describe what you see"
```

Press `Ctrl+D` to exit. The first run is slow because the model is being read into memory.

**Memory note.** `llava:13b` is a 13-billion-parameter model, and it runs alongside TensorFlow holding its own model in a separate process. On a 16 GB machine this is tight. If you hit out-of-memory errors, `llava:7b` is a reasonable substitute — but the project documents `llava:13b` specifically, so anywhere the model name is hardcoded will need changing to match.

---

### C. Remaining dependencies

```bash
conda create -n floorplan_api python=3.9
conda activate floorplan_api
pip install -r requirements.txt
pip install -r mask-rcnn-api/requirements.txt

cd frontend && npm install && cd ..
cd export-glb && npm install && cd ..

cp backend/.env.example backend/.env   # then fill in credentials
```

The conda env **must** be named `floorplan_api` — every troubleshooting step below assumes that name.

> TensorFlow 1.15 predates Python 3.9 and its wheels target the 3.7/3.8 era. If pip cannot resolve a matching TensorFlow build, recreate the env with `python=3.7`.

---

## Daily Start Procedure

### Step 1: Start All Servers

```bash
cd /home/open-form/Desktop/FloorPlanTo3D-v3
./start.sh
```

Expected output:
```
=== FloorPlanTo3D-v3 ===

[ollama]   Starting Ollama on           http://localhost:11434
[api]      Starting Mask R-CNN API on  http://localhost:5000
[backend]  Starting FastAPI proxy on   http://localhost:8005
[frontend] Starting Vite dev server on http://localhost:5174

  Open:  http://localhost:5174
```

### Step 2: Wait for Services to Initialize

- **Ollama**: ~5 seconds
- **Mask R-CNN**: ~30 seconds on first request (loads TensorFlow model)
- **FastAPI**: ~3 seconds
- **Frontend**: ~5 seconds

### Step 3: Access the Application

Open browser: **http://localhost:5174**

---

## Stopping the Project

Press `Ctrl+C` in the terminal running `./start.sh` to stop all servers.

---

## Verification Checklist

If the application isn't working, verify each service:

| Service | Port | Check Command |
|---------|------|---------------|
| Ollama | 11434 | `curl http://localhost:11434/api/tags` |
| Mask R-CNN | 5000 | `curl http://localhost:5000/` |
| FastAPI | 8005 | `curl http://localhost:8005/api/health` |
| Frontend | 5174 | `curl http://localhost:5174/` |

---

## Common Issues and Solutions

### 1. "Cannot connect to Mask R-CNN API"

**Cause**: Flask API not running

**Solution**:
```bash
cd /home/open-form/Desktop/FloorPlanTo3D-v3/mask-rcnn-api
/home/open-form/miniconda3/envs/floorplan_api/bin/python application.py
```

### 2. Frontend shows "API Error"

**Cause**: Backend not responding

**Solution**:
```bash
cd /home/open-form/Desktop/FloorPlanTo3D-v3
/home/open-form/miniconda3/envs/floorplan_api/bin/uvicorn backend.server:app --host 0.0.0.0 --port 8005
```

### 3. Ollama not responding

**Cause**: Ollama service not started

**Solution**:
```bash
# Start Ollama
/home/open-form/.local/bin/ollama serve &

# Pull model if needed
/home/open-form/.local/bin/ollama pull llava:13b
```

### 4. Missing Python packages

**Solution**:
```bash
conda activate floorplan_api
cd /home/open-form/Desktop/FloorPlanTo3D-v3
/home/open-form/miniconda3/envs/floorplan_api/bin/pip install -r requirements.txt
```

### 5. Missing Node modules

**Solution**:
```bash
cd /home/open-form/Desktop/FloorPlanTo3D-v3/frontend
npm install
```

---

## Project Structure Summary

```
FloorPlanTo3D-v3/
├── start.sh              # Main startup script
├── config.json           # Port configuration
├── backend/              # Python FastAPI backend
│   ├── server.py         # Main API
│   ├── auto_furnish.py   # AI furniture placement
│   └── .env             # API keys
├── frontend/             # React + Three.js frontend
│   └── src/              # Source code
├── mask-rcnn-api/         # Flask ML API
│   ├── application.py   # Flask app
│   └── weights/          # ML model
└── export-glb/           # GLB export tool
```

---

## Key Commands Reference

### Start all servers
```bash
./start.sh
```

### Check service health
```bash
curl http://localhost:8005/api/health
```

### Run backend only
```bash
conda activate floorplan_api
uvicorn backend.server:app --host 0.0.0.0 --port 8005
```

### Run Mask R-CNN only
```bash
conda activate floorplan_api
cd mask-rcnn-api
python application.py
```

### Build frontend for production
```bash
cd frontend
npm run build
```

---

## Important Notes

1. **Python Environment**: Always use `conda activate floorplan_api` before running Python commands

2. **Model Loading**: First request to Mask R-CNN takes ~30 seconds as TensorFlow loads the model

3. **Ollama**: Required for room detection. If not available, the system falls back to heuristic room classification

4. **API Keys**: If GROQ_API_KEY is set in .env, the system uses AI for furniture layout. Without it, deterministic rules are used

5. **Data Persistence**: Job data is stored in `backend/jobs.db` (SQLite)

---

## Contact for Issues

If you encounter issues not covered here:
1. Check all service logs in the terminal
2. Verify all services are running (see Verification Checklist)
3. Restart any failed services using the commands above

For technical details, see `DOCUMENTATION.md` or `ARCHITECTURE.md`.
