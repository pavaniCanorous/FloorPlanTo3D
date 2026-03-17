"""
Auto-furnish: 3-step AI pipeline (no paid APIs)

Step 1 – Ollama LLaVA:13b (local, free)
  → Detect room names and approximate positions from the floor-plan image.

Step 2 – Segmentation
  → BFS flood-fill on Mask R-CNN wall mask extracts room polygons.
    Matched to LLaVA room names by centroid distance.
    Falls back to using LLaVA positions directly when interior walls are sparse.

Step 3 – Groq llama-3.3-70b (free tier) as interior designer
  → Single API call: send ALL room descriptions (type + dimensions) and get back
    a room-relative furniture layout (x/y in 0–1 within each room).
    Falls back to deterministic rules if Groq is unavailable.

Coordinate mapping:
  room-relative (0–1) → global image fraction (0–1) → 3-D world (metres)
"""
from __future__ import annotations

import base64
import io
import json
import logging
import math
import os
import re
from collections import deque
from typing import Dict, List, Optional, Tuple

import httpx
import numpy as np

logger = logging.getLogger(__name__)

SCALE_BOOST: float = 1.5
DOOR_WIDTH_M: float = 0.90          # standard door ≈ 0.9 m

VALID_TYPES = {
    "chair", "table", "sofa", "bed", "wardrobe", "plant",
    "curtain", "tv", "bookshelf", "coffeetable", "lamp", "rug", "desk",
}

# ── Groq config ────────────────────────────────────────────────────────────

GROQ_URL   = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = "llama-3.3-70b-versatile"

# ── Ollama LLaVA config ────────────────────────────────────────────────────

OLLAMA_URL   = "http://localhost:11434/api/generate"
OLLAMA_MODEL = "llava:13b"

_ROOM_DETECT_PROMPT = (
    "You are analysing a 2D architectural floor plan image.\n"
    "List every room you can identify. For each room provide:\n"
    "  name : room type in lowercase "
    "(bedroom, living room, kitchen, bathroom, dining room, "
    "office, hallway, garage, laundry, study)\n"
    "  cx   : horizontal centre as a fraction 0.0–1.0 (0=left, 1=right)\n"
    "  cy   : vertical centre as a fraction 0.0–1.0 (0=top,  1=bottom)\n"
    "  rw   : room width  as a fraction of total image width\n"
    "  rh   : room height as a fraction of total image height\n\n"
    "Respond ONLY with a valid JSON array — no markdown, no explanation:\n"
    '[{"name":"bedroom","cx":0.3,"cy":0.4,"rw":0.25,"rh":0.30}]'
)

# ── JSON helpers ───────────────────────────────────────────────────────────

def _parse_json_list(text: str) -> list:
    text = text.strip()
    # strip markdown code fences
    text = re.sub(r"```(?:json)?", "", text).strip()
    try:
        val = json.loads(text)
        if isinstance(val, list):
            return val
        if isinstance(val, dict):
            for v in val.values():
                if isinstance(v, list):
                    return v
    except Exception:
        pass
    m = re.search(r'\[.*?\]', text, re.DOTALL)
    if m:
        try:
            return json.loads(m.group())
        except Exception:
            pass
    return []


def _parse_json_obj(text: str) -> dict:
    text = text.strip()
    text = re.sub(r"```(?:json)?", "", text).strip()
    try:
        val = json.loads(text)
        if isinstance(val, dict):
            return val
    except Exception:
        pass
    m = re.search(r'\{.*\}', text, re.DOTALL)
    if m:
        try:
            val = json.loads(m.group())
            if isinstance(val, dict):
                return val
        except Exception:
            pass
    return {}


# ══════════════════════════════════════════════════════════════════════════
# Step 1 — LLaVA room detection
# ══════════════════════════════════════════════════════════════════════════

async def ollama_detect_rooms(image_bytes: bytes) -> List[Dict]:
    """Call local LLaVA to get room names + positions. Returns [] on failure."""
    if not image_bytes:
        return []
    b64 = base64.b64encode(image_bytes).decode()
    payload = {
        "model":  OLLAMA_MODEL,
        "prompt": _ROOM_DETECT_PROMPT,
        "images": [b64],
        "stream": False,
    }
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.post(OLLAMA_URL, json=payload)
            resp.raise_for_status()
            raw = resp.json().get("response", "")
        rooms = _parse_json_list(raw)
        rooms = [r for r in rooms if isinstance(r, dict) and "name" in r and "cx" in r]
        logger.info("LLaVA detected %d rooms: %s", len(rooms), [r["name"] for r in rooms])
        return rooms
    except Exception as exc:
        logger.warning("LLaVA room detection failed (heuristic fallback): %s", exc)
        return []


# ══════════════════════════════════════════════════════════════════════════
# Step 2 — Segmentation (flood-fill on wall mask)
# ══════════════════════════════════════════════════════════════════════════

def _build_wall_mask(
    points: list, classes: list,
    gw: int, gh: int, img_w: float, img_h: float,
) -> np.ndarray:
    mask = np.zeros((gh, gw), dtype=bool)
    for pt, cls in zip(points, classes):
        if cls.get("name") == "wall":
            c1, c2 = sorted([int(pt["x1"] / img_w * gw), int(pt["x2"] / img_w * gw)])
            r1, r2 = sorted([int(pt["y1"] / img_h * gh), int(pt["y2"] / img_h * gh)])
            mask[r1:r2 + 1, c1:c2 + 1] = True

    # Block everything outside the floor-plan bounding box so the flood-fill
    # never treats the exterior image margin as a room.
    if points:
        all_x = [p["x1"] for p in points] + [p["x2"] for p in points]
        all_y = [p["y1"] for p in points] + [p["y2"] for p in points]
        bc0 = max(0, int(min(all_x) / img_w * gw) - 1)
        bc1 = min(gw - 1, int(max(all_x) / img_w * gw) + 1)
        br0 = max(0, int(min(all_y) / img_h * gh) - 1)
        br1 = min(gh - 1, int(max(all_y) / img_h * gh) + 1)
        mask[:br0, :]     = True
        mask[br1 + 1:, :] = True
        mask[:, :bc0]     = True
        mask[:, bc1 + 1:] = True
    else:
        mask[0, :] = mask[-1, :] = True
        mask[:, 0] = mask[:, -1] = True

    return mask


def _flood_fill(mask: np.ndarray, gh: int, gw: int) -> List[Dict]:
    visited = np.zeros((gh, gw), dtype=bool)
    rooms: List[Dict] = []
    for sr in range(1, gh - 1):
        for sc in range(1, gw - 1):
            if mask[sr, sc] or visited[sr, sc]:
                continue
            stack = [(sr, sc)]
            visited[sr, sc] = True
            cells: List[Tuple[int, int]] = []
            while stack:
                r, c = stack.pop()
                cells.append((r, c))
                for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    nr, nc = r + dr, c + dc
                    if (0 <= nr < gh and 0 <= nc < gw
                            and not mask[nr, nc] and not visited[nr, nc]):
                        visited[nr, nc] = True
                        stack.append((nr, nc))
            if len(cells) < 20:
                continue
            rows = [rc[0] for rc in cells]
            cols = [rc[1] for rc in cells]
            rooms.append({
                "cells": cells,
                "area":  len(cells),
                "r_min": min(rows), "r_max": max(rows),
                "c_min": min(cols), "c_max": max(cols),
                "cx":    sum(cols) / len(cols) / gw,
                "cy":    sum(rows) / len(rows) / gh,
                "rw":    (max(cols) - min(cols)) / gw,
                "rh":    (max(rows) - min(rows)) / gh,
            })
    rooms.sort(key=lambda r: -r["area"])
    return rooms


def _heuristic_name(seg: Dict, all_segs: List[Dict], total: int) -> str:
    frac = seg["area"] / max(total, 1)
    rank = sorted(all_segs, key=lambda s: -s["area"]).index(seg)
    if frac > 0.22:
        return "living room" if rank == 0 else "bedroom"
    if frac > 0.10:
        return "bedroom" if rank <= 1 else "kitchen"
    if frac > 0.04:
        return "kitchen" if rank <= 3 else "bathroom"
    return "hallway"


def _match_rooms(llava_rooms: List[Dict], segments: List[Dict]) -> List[Dict]:
    if not segments:
        return []
    total = sum(s["area"] for s in segments)
    result = []
    for seg in segments:
        name = _heuristic_name(seg, segments, total)
        if llava_rooms:
            best = min(
                llava_rooms,
                key=lambda r: (r["cx"] - seg["cx"]) ** 2 + (r["cy"] - seg["cy"]) ** 2,
            )
            dist = math.sqrt((best["cx"] - seg["cx"]) ** 2 + (best["cy"] - seg["cy"]) ** 2)
            half_diag = math.sqrt(seg["rw"] ** 2 + seg["rh"] ** 2) / 2
            if dist < max(half_diag * 1.5, 0.25):
                name = best["name"].lower().strip()
        result.append({**seg, "room_name": name})
    return result


def _room_window(room: Dict, windows: List[Dict]) -> Optional[str]:
    """Return compass wall the window is on ('top','bottom','left','right') or None."""
    cx, cy, rw, rh = room["cx"], room["cy"], room["rw"], room["rh"]
    for w in windows:
        wx = (w["x1"] + w["x2"]) / 2
        wy = (w["y1"] + w["y2"]) / 2
        if abs(wx - cx) <= rw * 0.65 and abs(wy - cy) <= rh * 0.65:
            dists = {
                "top":    abs(wy - (cy - rh / 2)),
                "bottom": abs(wy - (cy + rh / 2)),
                "left":   abs(wx - (cx - rw / 2)),
                "right":  abs(wx - (cx + rw / 2)),
            }
            return min(dists, key=dists.get)
    return None


# ══════════════════════════════════════════════════════════════════════════
# Step 2a — Proper room segmentation from wall bboxes
# ══════════════════════════════════════════════════════════════════════════

def detect_rooms(scene_data: dict) -> List[Dict]:
    """
    Build a binary occupancy grid from Mask R-CNN wall bboxes, then BFS-flood-
    fill to find distinct room regions.  Returns a list of room dicts each with:
      id, bbox, center, pixel_area, area_m2, doors, windows,
      cx/cy/rw/rh (normalised 0-1 for compatibility with the rest of the pipeline).
    """
    points   = scene_data.get("points",  [])
    classes  = scene_data.get("classes", [])
    img_w    = int(scene_data.get("Width",  1) or 1)
    img_h    = int(scene_data.get("Height", 1) or 1)
    avg_d    = float(scene_data.get("averageDoor", 37) or 37)
    m_per_px = DOOR_WIDTH_M / avg_d          # metres per original pixel

    # ── Downscale to ≤ 800 px on the long side ────────────────────────────
    MAX_DIM = 800
    sc = min(1.0, MAX_DIM / max(img_w, img_h))
    gw = max(10, int(img_w * sc))
    gh = max(10, int(img_h * sc))
    inv_sc = 1.0 / sc                        # scale grid coords → original px

    # ── Build occupancy grid ───────────────────────────────────────────────
    grid = np.zeros((gh, gw), dtype=bool)

    doors: List[Dict]   = []
    windows: List[Dict] = []

    for pt, cls in zip(points, classes):
        name = cls.get("name", "")
        gx1 = max(0, min(gw - 1, int(pt["x1"] * sc)))
        gy1 = max(0, min(gh - 1, int(pt["y1"] * sc)))
        gx2 = max(0, min(gw - 1, int(pt["x2"] * sc)))
        gy2 = max(0, min(gh - 1, int(pt["y2"] * sc)))
        gx1, gx2 = sorted([gx1, gx2])
        gy1, gy2 = sorted([gy1, gy2])

        if name == "wall":
            grid[gy1:gy2 + 1, gx1:gx2 + 1] = True
        elif name == "door":
            doors.append({"x1": pt["x1"], "y1": pt["y1"],
                          "x2": pt["x2"], "y2": pt["y2"]})
        elif name == "window":
            windows.append({"x1": pt["x1"], "y1": pt["y1"],
                            "x2": pt["x2"], "y2": pt["y2"]})

    # ── Block exterior margin ──────────────────────────────────────────────
    if points:
        all_px = [p["x1"] for p in points] + [p["x2"] for p in points]
        all_py = [p["y1"] for p in points] + [p["y2"] for p in points]
        bc0 = max(0, int(min(all_px) * sc) - 2)
        bc1 = min(gw - 1, int(max(all_px) * sc) + 2)
        br0 = max(0, int(min(all_py) * sc) - 2)
        br1 = min(gh - 1, int(max(all_py) * sc) + 2)
        grid[:br0, :]     = True
        grid[br1 + 1:, :] = True
        grid[:, :bc0]     = True
        grid[:, bc1 + 1:] = True
    else:
        grid[0, :] = grid[-1, :] = True
        grid[:, 0] = grid[:, -1] = True

    # ── BFS flood-fill from 20×20 seed grid ───────────────────────────────
    MIN_PIXELS = 200          # grid-cells; smaller regions are noise

    visited = np.zeros((gh, gw), dtype=bool)
    regions: List[Dict] = []

    seeds = [
        (int(r), int(c))
        for r in np.linspace(1, gh - 2, 20)
        for c in np.linspace(1, gw - 2, 20)
    ]

    for sr, sc_seed in seeds:
        if grid[sr, sc_seed] or visited[sr, sc_seed]:
            continue

        q: deque = deque()
        q.append((sr, sc_seed))
        visited[sr, sc_seed] = True
        cells: List[tuple] = []

        while q:
            r, c = q.popleft()
            cells.append((r, c))
            for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nr, nc = r + dr, c + dc
                if (0 <= nr < gh and 0 <= nc < gw
                        and not grid[nr, nc] and not visited[nr, nc]):
                    visited[nr, nc] = True
                    q.append((nr, nc))

        if len(cells) < MIN_PIXELS:
            continue

        rows_g = [cell[0] for cell in cells]
        cols_g = [cell[1] for cell in cells]
        min_r, max_r = min(rows_g), max(rows_g)
        min_c, max_c = min(cols_g), max(cols_g)

        # Back to original pixel coords
        orig_min_x = min_c * inv_sc
        orig_max_x = max_c * inv_sc
        orig_min_y = min_r * inv_sc
        orig_max_y = max_r * inv_sc
        orig_cx    = (sum(cols_g) / len(cols_g)) * inv_sc
        orig_cy    = (sum(rows_g) / len(rows_g)) * inv_sc

        pixel_area = len(cells) / (sc * sc)          # area in original pixels
        area_m2    = pixel_area * (m_per_px ** 2)

        BOUNDARY_THRESH = 30  # px in original coords
        def _adj(ox1, oy1, ox2, oy2) -> bool:
            on_h = orig_min_x - BOUNDARY_THRESH <= (ox1+ox2)/2 <= orig_max_x + BOUNDARY_THRESH
            on_v = orig_min_y - BOUNDARY_THRESH <= (oy1+oy2)/2 <= orig_max_y + BOUNDARY_THRESH
            return (
                (on_h and (abs((oy1+oy2)/2 - orig_min_y) < BOUNDARY_THRESH
                           or abs((oy1+oy2)/2 - orig_max_y) < BOUNDARY_THRESH))
                or
                (on_v and (abs((ox1+ox2)/2 - orig_min_x) < BOUNDARY_THRESH
                           or abs((ox1+ox2)/2 - orig_max_x) < BOUNDARY_THRESH))
            )

        adj_doors   = [d for d in doors
                       if _adj(d["x1"], d["y1"], d["x2"], d["y2"])]
        adj_windows = [w for w in windows
                       if _adj(w["x1"], w["y1"], w["x2"], w["y2"])]

        regions.append({
            "id":         len(regions),
            "bbox":       {"min_x": orig_min_x, "min_y": orig_min_y,
                           "max_x": orig_max_x, "max_y": orig_max_y},
            "center":     {"cx": orig_cx, "cy": orig_cy},
            "pixel_area": int(pixel_area),
            "area_m2":    round(area_m2, 2),
            "doors":      adj_doors,
            "windows":    adj_windows,
            # Normalised coords for pipeline compatibility
            "cx": orig_cx / img_w,
            "cy": orig_cy / img_h,
            "rw": (orig_max_x - orig_min_x) / img_w,
            "rh": (orig_max_y - orig_min_y) / img_h,
            "area": int(pixel_area),
        })

    regions.sort(key=lambda r: -r["pixel_area"])
    logger.info(
        "detect_rooms: found %d rooms, areas_m2=%s",
        len(regions), [r["area_m2"] for r in regions],
    )
    return regions


# ══════════════════════════════════════════════════════════════════════════
# Step 2b — Per-room LLaVA classification
# ══════════════════════════════════════════════════════════════════════════

_ROOM_TYPE_LIST = (
    "bedroom, living_room, kitchen, bathroom, "
    "dining_room, hallway, office, storage, garage, unknown"
)
_ROOM_TYPE_SET = {t.strip() for t in _ROOM_TYPE_LIST.split(",")}

_classify_counter = 0   # used to alternate between tied heuristic options


def _heuristic_classify(area_m2: float) -> str:
    global _classify_counter
    _classify_counter += 1
    if area_m2 > 15:
        return "living_room"
    if area_m2 > 10:
        return "bedroom"
    if area_m2 > 6:
        return "kitchen" if _classify_counter % 2 == 0 else "dining_room"
    return "bathroom" if _classify_counter % 2 == 0 else "hallway"


async def classify_room_with_llava(
    image_bytes: bytes,
    room_bbox: Dict,
    area_m2: float = 0.0,
    ollama_url: str = OLLAMA_URL,
) -> str:
    """
    Crop the image to room_bbox, ask LLaVA to classify the room type.
    Returns one of the values in _ROOM_TYPE_SET.
    Falls back to _heuristic_classify() on failure.
    """
    # ── Try to crop the image with Pillow ─────────────────────────────────
    try:
        from PIL import Image as _PIL_Image
        img = _PIL_Image.open(io.BytesIO(image_bytes)).convert("RGB")
        pad = 20
        x0 = max(0, int(room_bbox["min_x"]) - pad)
        y0 = max(0, int(room_bbox["min_y"]) - pad)
        x1 = min(img.width,  int(room_bbox["max_x"]) + pad)
        y1 = min(img.height, int(room_bbox["max_y"]) + pad)
        cropped = img.crop((x0, y0, x1, y1))
        buf = io.BytesIO()
        cropped.save(buf, format="JPEG", quality=85)
        b64 = base64.b64encode(buf.getvalue()).decode()
    except Exception as exc:
        logger.warning("classify_room_with_llava: crop failed (%s); using full image", exc)
        b64 = base64.b64encode(image_bytes).decode()

    prompt = (
        "What type of room is this floor-plan region?\n"
        f"Reply with exactly one word from this list: {_ROOM_TYPE_LIST}"
    )

    async def _call() -> str:
        payload = {
            "model":  OLLAMA_MODEL,
            "prompt": prompt,
            "images": [b64],
            "stream": False,
        }
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(ollama_url, json=payload)
            resp.raise_for_status()
            return resp.json().get("response", "").strip().lower()

    def _extract(text: str) -> Optional[str]:
        for t in _ROOM_TYPE_SET:
            if t in text:
                return t
        return None

    try:
        result = await _call()
        room_type = _extract(result)
        if room_type:
            logger.info("classify_room_with_llava → %s (area=%.1f m²)", room_type, area_m2)
            return room_type
        # Retry once on unclear response
        logger.info("classify_room_with_llava: unclear response '%s', retrying", result[:60])
        result = await _call()
        room_type = _extract(result)
        if room_type:
            logger.info("classify_room_with_llava retry → %s", room_type)
            return room_type
    except Exception as exc:
        logger.warning("classify_room_with_llava: LLaVA failed (%s); using heuristic", exc)

    fallback = _heuristic_classify(area_m2)
    logger.info("classify_room_with_llava: heuristic → %s (area=%.1f m²)", fallback, area_m2)
    return fallback


# ══════════════════════════════════════════════════════════════════════════
# Step 3a — Groq interior-designer call (primary)
# ══════════════════════════════════════════════════════════════════════════

_GROQ_SYSTEM = (
    "You are a professional interior designer. "
    "You generate realistic, practical furniture layouts for residential rooms. "
    "You always return valid JSON with no extra text."
)

_GROQ_PROMPT_TEMPLATE = """\
Place furniture in the following rooms. For each room, use room-relative coordinates:
  x = 0.0 is the LEFT wall, x = 1.0 is the RIGHT wall
  y = 0.0 is the TOP wall,  y = 1.0 is the BOTTOM wall
Keep every item at least 0.08 from each wall (range 0.08–0.92).

ROOMS:
{room_list}

FURNITURE RULES per room type:
- bedroom      → bed (headboard to a wall), wardrobe (corner), lamp (beside bed), desk (near window if any), plant (by window). 4–5 items.
- living room  → sofa (against wall), coffeetable (in front of sofa), tv (opposite wall), 2 chairs (flanking), rug (under seating group), lamp, bookshelf (side wall), plant (by window). 7–8 items.
- kitchen      → table (center), 2–4 chairs around it, plant (by window if any). 3–5 items.
- dining room  → table (center), 4 chairs (one per side). 5 items.
- office/study → desk (facing wall near window), chair, bookshelf (side wall), lamp. 4 items.
- bathroom / hallway / garage / laundry → return empty list [] for these.

AVAILABLE TYPES: chair, table, sofa, bed, wardrobe, plant, tv, bookshelf, coffeetable, lamp, rug, desk
ROTATION: 0 = facing toward bottom wall, 90 = facing left, 180 = facing top, 270 = facing right.

Return ONLY this JSON object — no markdown, no explanation:
{{"1":[{{"type":"bed","x":0.5,"y":0.15,"rotation":0}}],"2":[...]}}
"""


async def groq_layout(
    rooms: List[Dict],
    api_key: str,
    avg_door: float,
    img_w: float,
    img_h: float,
) -> Dict[int, List[Dict]]:
    """
    Single Groq call: describe all rooms → get room-relative furniture JSON.
    Returns {room_index: [{type, x, y, rotation}, ...]}
    """
    if not api_key:
        return {}

    lines = []
    for i, r in enumerate(rooms, 1):
        w_m = round(r["rw"] * img_w / avg_door * DOOR_WIDTH_M, 1)
        h_m = round(r["rh"] * img_h / avg_door * DOOR_WIDTH_M, 1)
        # Clamp to realistic room sizes (2–15 m)
        w_m = max(2.0, min(15.0, w_m))
        h_m = max(2.0, min(15.0, h_m))
        line = f"  Room {i}: {r['room_name']}  {w_m}m wide × {h_m}m deep"
        win = r.get("window_wall")
        if win:
            line += f", window on {win} wall"
        lines.append(line)

    prompt = _GROQ_PROMPT_TEMPLATE.format(room_list="\n".join(lines))

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                GROQ_URL,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": GROQ_MODEL,
                    "messages": [
                        {"role": "system", "content": _GROQ_SYSTEM},
                        {"role": "user",   "content": prompt},
                    ],
                    "max_tokens": 1200,
                    "temperature": 0.25,
                },
            )
            resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"]
        raw = _parse_json_obj(content)
        result: Dict[int, List[Dict]] = {}
        for k, v in raw.items():
            if not isinstance(v, list):
                continue
            cleaned = []
            for item in v:
                if not isinstance(item, dict):
                    continue
                t = str(item.get("type", "")).lower().strip()
                if t not in VALID_TYPES:
                    continue
                try:
                    x = float(item["x"])
                    y = float(item["y"])
                    rot = float(item.get("rotation", 0))
                except (KeyError, ValueError, TypeError):
                    continue
                cleaned.append({"type": t, "x": x, "y": y, "rotation": rot})
            result[int(k)] = cleaned
        logger.info(
            "Groq furnished %d rooms: %s",
            len(result),
            {k: [i["type"] for i in v] for k, v in result.items()},
        )
        return result
    except Exception as exc:
        logger.warning("Groq furniture layout failed (deterministic fallback): %s", exc)
        return {}


# ══════════════════════════════════════════════════════════════════════════
# Step 3b — Deterministic fallback rules (used when Groq is unavailable)
# ══════════════════════════════════════════════════════════════════════════

_WALL_ROT = {"top": 0.0, "bottom": 180.0, "left": 90.0, "right": 270.0}
_OPP      = {"top": "bottom", "bottom": "top", "left": "right", "right": "left"}


def _nearest_wall(cx: float, cy: float) -> str:
    dist = {"top": cy, "bottom": 1.0 - cy, "left": cx, "right": 1.0 - cx}
    return min(dist, key=dist.get)


def _P(t: str, x: float, y: float, rot: float = 0.0) -> Dict:
    return {"type": t, "x": round(x, 4), "y": round(y, 4), "rotation": rot}


def _deterministic_layout(room_name: str, win_wall: Optional[str]) -> List[Dict]:
    """Return room-relative furniture list (0–1 coords) for a given room type."""
    items: List[Dict] = []
    n = room_name.lower()

    if "bed" in n:
        items = [
            _P("bed",         0.50, 0.15, 0),    # headboard against top wall
            _P("wardrobe",    0.88, 0.88, 180),   # far corner
            _P("coffeetable", 0.65, 0.15),        # nightstand
            _P("lamp",        0.65, 0.20),
            _P("desk",        0.15, 0.80, 0),
            _P("chair",       0.15, 0.65, 0),
        ]
        if win_wall:
            items.append(_P("plant", 0.88, 0.15))

    elif any(k in n for k in ("living", "lounge", "sitting", "family", "great")):
        items = [
            _P("sofa",        0.50, 0.15, 0),     # against top wall
            _P("coffeetable", 0.50, 0.42),
            _P("tv",          0.50, 0.82, 180),
            _P("rug",         0.50, 0.50),
            _P("chair",       0.20, 0.42, 270),
            _P("chair",       0.80, 0.42,  90),
            _P("bookshelf",   0.88, 0.20, 90),
            _P("lamp",        0.20, 0.20),
            _P("plant",       0.12, 0.82),
        ]

    elif "kitchen" in n:
        items = [
            _P("table",  0.50, 0.50),
            _P("chair",  0.50, 0.28,   0),
            _P("chair",  0.50, 0.72, 180),
            _P("chair",  0.28, 0.50,  90),
            _P("chair",  0.72, 0.50, 270),
        ]
        if win_wall:
            items.append(_P("plant", 0.88, 0.12))

    elif any(k in n for k in ("dining", "eating", "breakfast")):
        items = [
            _P("table",  0.50, 0.50),
            _P("chair",  0.50, 0.24,   0),
            _P("chair",  0.50, 0.76, 180),
            _P("chair",  0.24, 0.50,  90),
            _P("chair",  0.76, 0.50, 270),
        ]

    elif any(k in n for k in ("office", "study", "work", "library")):
        wall_x = 0.15 if win_wall == "left" else 0.85
        rot = 90 if win_wall == "left" else 270
        items = [
            _P("desk",      wall_x, 0.30, rot),
            _P("chair",     wall_x, 0.48),
            _P("bookshelf", 0.88,   0.80, 270),
            _P("lamp",      wall_x, 0.20),
        ]
        if win_wall:
            items.append(_P("plant", 0.88, 0.15))

    elif any(k in n for k in ("hall", "corridor", "entry", "foyer")):
        items = [_P("plant", 0.80, 0.80)]

    # bathrooms, garages, laundry → empty
    return items


# ══════════════════════════════════════════════════════════════════════════
# Coordinate mapping  room-relative (0–1) → global image (0–1)
# ══════════════════════════════════════════════════════════════════════════

def _room_to_global(x: float, y: float, room: Dict) -> Tuple[float, float]:
    """
    Map room-relative (0–1) to normalised image coords (0–1).
    Room spans [cx - rw/2, cx + rw/2] × [cy - rh/2, cy + rh/2].
    """
    cx, cy, rw, rh = room["cx"], room["cy"], room["rw"], room["rh"]
    gx = (cx - rw / 2) + x * rw
    gy = (cy - rh / 2) + y * rh
    return gx, gy


def _clamp_inside_room(it: Dict, room: Dict, margin: float = 0.08) -> Dict:
    cx, cy, rw, rh = room["cx"], room["cy"], room["rw"], room["rh"]
    hw, hh = rw / 2, rh / 2
    x0, x1 = cx - hw + margin * rw, cx + hw - margin * rw
    y0, y1 = cy - hh + margin * rh, cy + hh - margin * rh
    it["rel_x"] = round(max(x0, min(x1, it["rel_x"])), 4)
    it["rel_y"] = round(max(y0, min(y1, it["rel_y"])), 4)
    return it


# ══════════════════════════════════════════════════════════════════════════
# Overlap prevention
# ══════════════════════════════════════════════════════════════════════════

_ITEM_RADIUS: Dict[str, float] = {
    "bed": 0.055, "sofa": 0.050, "wardrobe": 0.045, "table": 0.050,
    "desk": 0.040, "tv": 0.032, "bookshelf": 0.032, "coffeetable": 0.028,
    "chair": 0.025, "plant": 0.016, "lamp": 0.014,
}
_FLAT = {"rug", "curtain"}


def _spread(items: List[Dict], iters: int = 80) -> List[Dict]:
    if len(items) <= 1:
        return items
    items = [dict(i) for i in items]
    for _ in range(iters):
        moved = False
        for i in range(len(items)):
            if items[i]["type"] in _FLAT:
                continue
            for j in range(i + 1, len(items)):
                if items[j]["type"] in _FLAT:
                    continue
                ri = _ITEM_RADIUS.get(items[i]["type"], 0.032)
                rj = _ITEM_RADIUS.get(items[j]["type"], 0.032)
                dx = items[j]["rel_x"] - items[i]["rel_x"]
                dy = items[j]["rel_y"] - items[i]["rel_y"]
                dist = math.sqrt(dx * dx + dy * dy)
                need = ri + rj
                if dist >= need:
                    continue
                if dist < 1e-6:
                    dx, dy, dist = 0.707, 0.707, 1.0
                push = (need - dist) / dist * 0.5
                items[i]["rel_x"] = round(max(0.0, min(1.0, items[i]["rel_x"] - dx * push)), 4)
                items[i]["rel_y"] = round(max(0.0, min(1.0, items[i]["rel_y"] - dy * push)), 4)
                items[j]["rel_x"] = round(max(0.0, min(1.0, items[j]["rel_x"] + dx * push)), 4)
                items[j]["rel_y"] = round(max(0.0, min(1.0, items[j]["rel_y"] + dy * push)), 4)
                moved = True
        if not moved:
            break
    return items


# ══════════════════════════════════════════════════════════════════════════
# Fallback: partition floor-plan bbox into virtual rooms
# ══════════════════════════════════════════════════════════════════════════

def _partition_floorplan(
    fp_x0: float, fp_y0: float, fp_x1: float, fp_y1: float,
) -> List[Dict]:
    """
    When flood-fill gives 0/1 segments AND LLaVA fails, divide the floor-plan
    bounding box into a sensible grid of named rooms so furniture still gets
    spread throughout the floor plan.

    Layout (landscape: width > height):
      ┌──────────┬───────────┐
      │  living  │  bedroom  │
      │  room    │           │
      ├──────────┼───────────┤
      │  kitchen │  bathroom │
      └──────────┴───────────┘

    Layout (portrait: height >= width) – rotated 90°.
    """
    w = fp_x1 - fp_x0
    h = fp_y1 - fp_y0
    mx = fp_x0 + w * 0.55   # split X at 55 % (living room slightly wider)
    my = fp_y0 + h * 0.55   # split Y at 55 %

    def room(name: str, x0: float, y0: float, x1: float, y1: float) -> Dict:
        cx = (x0 + x1) / 2
        cy = (y0 + y1) / 2
        rw = x1 - x0
        rh = y1 - y0
        return {"cx": cx, "cy": cy, "rw": rw, "rh": rh, "area": int(rw * rh * 1e4),
                "room_name": name}

    if w >= h:
        # Landscape
        return [
            room("living room", fp_x0, fp_y0, mx,   my),
            room("bedroom",     mx,   fp_y0, fp_x1, my),
            room("kitchen",     fp_x0, my,   mx,    fp_y1),
            room("bathroom",    mx,   my,    fp_x1, fp_y1),
        ]
    else:
        # Portrait
        return [
            room("living room", fp_x0, fp_y0, fp_x1, my),
            room("bedroom",     fp_x0, my,    mx,    fp_y1),
            room("kitchen",     mx,   my,    fp_x1, fp_y1),
        ]


# ══════════════════════════════════════════════════════════════════════════
# Physics-based placement engine
# ══════════════════════════════════════════════════════════════════════════

# Furniture footprints: (width_m, depth_m)
FOOTPRINTS: Dict[str, Tuple[float, float]] = {
    "bed":          (1.6,  2.0),
    "sofa":         (2.2,  0.9),
    "dining_table": (1.2,  0.8),
    "table":        (1.2,  0.8),
    "chair":        (0.5,  0.5),
    "desk":         (1.2,  0.6),
    "wardrobe":     (1.2,  0.6),
    "coffee_table": (1.0,  0.6),
    "coffeetable":  (1.0,  0.6),
    "plant":        (0.4,  0.4),
    "floor_lamp":   (0.3,  0.3),
    "lamp":         (0.3,  0.3),
    "bookshelf":    (0.9,  0.35),
    "tv_stand":     (1.4,  0.45),
    "tv":           (1.4,  0.45),
    "area_rug":     (2.0,  1.4),
    "rug":          (2.0,  1.4),
}

# Per room-type furniture sequence (order matters: large pieces first)
ROOM_FURNITURE_RULES: Dict[str, List[str]] = {
    "bedroom":     ["bed", "wardrobe", "wardrobe", "desk", "plant", "lamp"],
    "living_room": ["tv", "sofa", "coffeetable", "lamp", "lamp", "plant", "plant", "rug"],
    "kitchen":     [],
    "dining_room": ["table", "chair", "chair", "chair", "chair"],
    "bathroom":    [],
    "hallway":     ["plant"],
    "office":      ["desk", "chair", "bookshelf", "lamp"],
    "storage":     [],
    "garage":      [],
    "unknown":     ["chair", "plant"],
}

_OPPOSITE_WALL: Dict[str, str] = {
    "top": "bottom", "bottom": "top", "left": "right", "right": "left",
}


def _get_aabb(
    x: float, z: float, item_type: str, rotation: float,
) -> Tuple[float, float, float, float]:
    """AABB for an item: (x_min, z_min, x_max, z_max)."""
    w, d = FOOTPRINTS.get(item_type, (0.5, 0.5))
    # 90° / 270° swaps width and depth
    if abs(rotation % 180) > 45:
        w, d = d, w
    return x - w / 2, z - d / 2, x + w / 2, z + d / 2


def check_collision(
    x: float, z: float, item_type: str, rotation: float,
    placed_items: List[Dict], padding: float = 0.15,
) -> bool:
    """Returns True if the new item overlaps any already-placed item."""
    ax1, az1, ax2, az2 = _get_aabb(x, z, item_type, rotation)
    ax1 -= padding; az1 -= padding; ax2 += padding; az2 += padding
    for item in placed_items:
        bx1, bz1, bx2, bz2 = _get_aabb(
            item["position"][0], item["position"][2],
            item["type"], item.get("rotation", 0),
        )
        if ax1 < bx2 and ax2 > bx1 and az1 < bz2 and az2 > bz1:
            return True
    return False


def _nearest_wall_for_point(
    px: float, py: float,
    min_x: float, max_x: float, min_y: float, max_y: float,
) -> str:
    """Return which room wall a pixel-coord point is closest to."""
    dists = {
        "top":    abs(py - min_y),
        "bottom": abs(py - max_y),
        "left":   abs(px - min_x),
        "right":  abs(px - max_x),
    }
    return min(dists, key=dists.__getitem__)


def _find_door_wall(room: Dict) -> Optional[str]:
    """Return which room wall has a door adjacent, or None."""
    doors = room.get("doors", [])
    if not doors:
        return None
    mn_x = room["bbox"]["min_x"]; mx_x = room["bbox"]["max_x"]
    mn_y = room["bbox"]["min_y"]; mx_y = room["bbox"]["max_y"]
    d = doors[0]
    return _nearest_wall_for_point(
        (d["x1"] + d["x2"]) / 2, (d["y1"] + d["y2"]) / 2,
        mn_x, mx_x, mn_y, mx_y,
    )


def _find_window_wall(room: Dict) -> Optional[str]:
    """Return which room wall has a window adjacent, or None."""
    windows = room.get("windows", [])
    if not windows:
        return None
    mn_x = room["bbox"]["min_x"]; mx_x = room["bbox"]["max_x"]
    mn_y = room["bbox"]["min_y"]; mx_y = room["bbox"]["max_y"]
    w = windows[0]
    return _nearest_wall_for_point(
        (w["x1"] + w["x2"]) / 2, (w["y1"] + w["y2"]) / 2,
        mn_x, mx_x, mn_y, mx_y,
    )


def place_furniture_in_room(
    room: Dict,
    room_type: str,
    scale: float,
    placed_so_far: List[Dict],
) -> List[Dict]:
    """
    Place furniture for one room.  Returns list of
      {type, position:[x, 0, z], rotation, room_id}
    working entirely in 3-D metres.

    room  – dict produced by detect_rooms(), must have 'bbox' with min_x/y max_x/y
            in original image pixel coords, plus 'doors' and 'windows' lists.
    scale – metres-per-pixel (SCALE_BOOST / averageDoor)
    placed_so_far – items already placed (any room); used for collision detection.
    """
    rules = ROOM_FURNITURE_RULES.get(room_type, ROOM_FURNITURE_RULES["unknown"])
    if not rules:
        return []

    room_id = room.get("id", 0)

    # ── Room bounds in metres ──────────────────────────────────────────────
    min_x = room["bbox"]["min_x"] * scale
    max_x = room["bbox"]["max_x"] * scale
    min_z = room["bbox"]["min_y"] * scale
    max_z = room["bbox"]["max_y"] * scale
    cx    = (min_x + max_x) / 2
    cz    = (min_z + max_z) / 2

    WALL_MARGIN = 0.35  # minimum clearance from every wall

    # ── Mutable working list (grows as we place each item) ─────────────────
    all_placed: List[Dict] = list(placed_so_far)
    placed:     List[Dict] = []

    # ── Corner pool for general items ──────────────────────────────────────
    corner_pool = [
        (min_x + WALL_MARGIN + 0.25, min_z + WALL_MARGIN + 0.25),  # TL
        (max_x - WALL_MARGIN - 0.25, min_z + WALL_MARGIN + 0.25),  # TR
        (min_x + WALL_MARGIN + 0.25, max_z - WALL_MARGIN - 0.25),  # BL
        (max_x - WALL_MARGIN - 0.25, max_z - WALL_MARGIN - 0.25),  # BR
    ]
    corner_iter = iter(corner_pool)

    def _next_corner() -> Tuple[float, float]:
        try:
            return next(corner_iter)
        except StopIteration:
            return cx, cz   # fallback: room centre

    def _try_place(
        itype: str, x: float, z: float, rotation: float,
    ) -> Optional[Dict]:
        """
        Attempt to place item at (x, z).  If collision, try 8 shifted alternatives.
        Returns placed dict on success, None if all positions are blocked.
        """
        shifts = [
            (0.0, 0.0),
            (0.5, 0.0), (-0.5, 0.0), (0.0, 0.5), (0.0, -0.5),
            (0.5, 0.5), (-0.5, 0.5), (0.5, -0.5), (-0.5, -0.5),
        ]
        fp = FOOTPRINTS.get(itype, (0.5, 0.5))
        half_w = (fp[1] if abs(rotation % 180) > 45 else fp[0]) / 2
        half_d = (fp[0] if abs(rotation % 180) > 45 else fp[1]) / 2

        for dx, dz_s in shifts:
            tx = max(min_x + WALL_MARGIN + half_w,
                     min(max_x - WALL_MARGIN - half_w, x + dx))
            tz = max(min_z + WALL_MARGIN + half_d,
                     min(max_z - WALL_MARGIN - half_d, z + dz_s))
            if not check_collision(tx, tz, itype, rotation, all_placed):
                item: Dict = {
                    "type":     itype,
                    "position": [round(tx, 3), 0.0, round(tz, 3)],
                    "rotation": rotation,
                    "room_id":  room_id,
                }
                all_placed.append(item)
                return item
        return None

    door_wall   = _find_door_wall(room)
    window_wall = _find_window_wall(room)

    # Track tv/sofa wall so they face each other
    tv_wall: Optional[str] = None

    # Count how many chairs have been placed in this room (for table-orbit logic)
    def _chairs_placed() -> int:
        return sum(1 for i in all_placed
                   if i["type"] == "chair" and i.get("room_id") == room_id)

    for item_type in rules:

        # ── BED ────────────────────────────────────────────────────────────
        if item_type == "bed":
            head_wall = _OPPOSITE_WALL.get(door_wall, "top") if door_wall else "top"
            if head_wall == "top":
                item = _try_place("bed", cx, min_z + 1.0, 0)
            elif head_wall == "bottom":
                item = _try_place("bed", cx, max_z - 1.0, 180)
            elif head_wall == "left":
                item = _try_place("bed", min_x + 1.0, cz, 90)
            else:
                item = _try_place("bed", max_x - 1.0, cz, 270)
            if item:
                placed.append(item)

        # ── WARDROBE ───────────────────────────────────────────────────────
        elif item_type == "wardrobe":
            head_wall = _OPPOSITE_WALL.get(door_wall, "top") if door_wall else "top"
            # Put wardrobes on the same wall as the headboard, near corners
            if head_wall == "top":
                candidates = [
                    (min_x + WALL_MARGIN + 0.6, min_z + WALL_MARGIN + 0.3, 0),
                    (max_x - WALL_MARGIN - 0.6, min_z + WALL_MARGIN + 0.3, 0),
                ]
            elif head_wall == "bottom":
                candidates = [
                    (min_x + WALL_MARGIN + 0.6, max_z - WALL_MARGIN - 0.3, 180),
                    (max_x - WALL_MARGIN - 0.6, max_z - WALL_MARGIN - 0.3, 180),
                ]
            elif head_wall == "left":
                candidates = [
                    (min_x + WALL_MARGIN + 0.3, min_z + WALL_MARGIN + 0.6, 90),
                    (min_x + WALL_MARGIN + 0.3, max_z - WALL_MARGIN - 0.6, 90),
                ]
            else:
                candidates = [
                    (max_x - WALL_MARGIN - 0.3, min_z + WALL_MARGIN + 0.6, 270),
                    (max_x - WALL_MARGIN - 0.3, max_z - WALL_MARGIN - 0.6, 270),
                ]
            for wx, wz, wrot in candidates:
                item = _try_place("wardrobe", wx, wz, wrot)
                if item:
                    placed.append(item)
                    break

        # ── TV / TV_STAND ──────────────────────────────────────────────────
        elif item_type in ("tv", "tv_stand"):
            # Default: bottom wall; sofa will go on top wall
            tv_wall = "bottom"
            tx, tz, rot = cx, max_z - WALL_MARGIN - 0.23, 180
            item = _try_place(item_type, tx, tz, rot)
            if item:
                placed.append(item)

        # ── SOFA ───────────────────────────────────────────────────────────
        elif item_type == "sofa":
            # Face TV wall; sit against the opposite wall
            face = tv_wall or "bottom"
            sofa_wall = _OPPOSITE_WALL.get(face, "top")
            if sofa_wall == "top":
                item = _try_place("sofa", cx, min_z + WALL_MARGIN + 0.45, 0)
            elif sofa_wall == "bottom":
                item = _try_place("sofa", cx, max_z - WALL_MARGIN - 0.45, 180)
            elif sofa_wall == "left":
                item = _try_place("sofa", min_x + WALL_MARGIN + 0.45, cz, 90)
            else:
                item = _try_place("sofa", max_x - WALL_MARGIN - 0.45, cz, 270)
            if item:
                placed.append(item)

        # ── COFFEE TABLE ───────────────────────────────────────────────────
        elif item_type in ("coffeetable", "coffee_table"):
            item = _try_place(item_type, cx, cz, 0)
            if item:
                placed.append(item)

        # ── DINING / GENERAL TABLE ─────────────────────────────────────────
        elif item_type == "table":
            item = _try_place("table", cx, cz, 0)
            if item:
                placed.append(item)

        # ── CHAIR ──────────────────────────────────────────────────────────
        elif item_type == "chair":
            # Orbit the first table in this room (N/S/E/W pattern)
            table_item = next(
                (i for i in all_placed
                 if i["type"] in ("table", "dining_table")
                 and i.get("room_id") == room_id),
                None,
            )
            if table_item:
                tx_t = table_item["position"][0]
                tz_t = table_item["position"][2]
                chair_spots = [
                    (tx_t,        tz_t - 0.7,  0),
                    (tx_t,        tz_t + 0.7, 180),
                    (tx_t - 0.7,  tz_t,        90),
                    (tx_t + 0.7,  tz_t,       270),
                ]
                n = _chairs_placed()
                if n < len(chair_spots):
                    sx, sz, srot = chair_spots[n]
                    item = _try_place("chair", sx, sz, srot)
                else:
                    px_c, pz_c = _next_corner()
                    item = _try_place("chair", px_c, pz_c, 0)
            else:
                px_c, pz_c = _next_corner()
                item = _try_place("chair", px_c, pz_c, 0)
            if item:
                placed.append(item)

        # ── DESK ───────────────────────────────────────────────────────────
        elif item_type == "desk":
            target_wall = window_wall or "top"
            if target_wall == "top":
                dx, dz, drot = cx, min_z + WALL_MARGIN + 0.3, 0
                chair_pos = (dx, dz + 0.7, 0)
            elif target_wall == "bottom":
                dx, dz, drot = cx, max_z - WALL_MARGIN - 0.3, 180
                chair_pos = (dx, dz - 0.7, 180)
            elif target_wall == "left":
                dx, dz, drot = min_x + WALL_MARGIN + 0.3, cz, 90
                chair_pos = (dx + 0.7, dz, 90)
            else:
                dx, dz, drot = max_x - WALL_MARGIN - 0.3, cz, 270
                chair_pos = (dx - 0.7, dz, 270)
            item = _try_place("desk", dx, dz, drot)
            if item:
                placed.append(item)
                ch = _try_place("chair", chair_pos[0], chair_pos[1], chair_pos[2])
                if ch:
                    placed.append(ch)

        # ── BOOKSHELF ──────────────────────────────────────────────────────
        elif item_type == "bookshelf":
            # Against the right wall, mid-depth
            item = _try_place("bookshelf", max_x - WALL_MARGIN - 0.175, cz, 270)
            if item:
                placed.append(item)

        # ── AREA RUG ───────────────────────────────────────────────────────
        elif item_type in ("rug", "area_rug"):
            item = _try_place(item_type, cx, cz, 0)
            if item:
                placed.append(item)

        # ── GENERAL (plant, lamp, floor_lamp) ──────────────────────────────
        elif item_type in ("plant", "lamp", "floor_lamp"):
            px_c, pz_c = _next_corner()
            item = _try_place(item_type, px_c, pz_c, 0)
            if item:
                placed.append(item)

    logger.info(
        "place_furniture_in_room: room_id=%d type=%s → %d items: %s",
        room_id, room_type, len(placed), [i["type"] for i in placed],
    )
    return placed


# ══════════════════════════════════════════════════════════════════════════
# Main entry point
# ══════════════════════════════════════════════════════════════════════════

async def get_furniture_placements(
    image_bytes: bytes,
    content_type: str,
    scene_data: dict,
) -> List[Dict]:
    """
    3-step pipeline → returns list of {type, rel_x, rel_y, rotation}.
    """
    points  = scene_data.get("points",  [])
    classes = scene_data.get("classes", [])
    img_w   = float(scene_data.get("Width",  1) or 1)
    img_h   = float(scene_data.get("Height", 1) or 1)
    avg_d   = float(scene_data.get("averageDoor", 37) or 37)

    groq_key = os.getenv("GROQ_API_KEY", "")

    windows_norm = [
        {"x1": p["x1"]/img_w, "y1": p["y1"]/img_h,
         "x2": p["x2"]/img_w, "y2": p["y2"]/img_h}
        for p, c in zip(points, classes) if c.get("name") == "window"
    ]

    # Floor-plan bounding box (normalised)
    all_px = [p["x1"] for p in points] + [p["x2"] for p in points]
    all_py = [p["y1"] for p in points] + [p["y2"] for p in points]
    fp_x0  = (min(all_px) / img_w) if all_px else 0.0
    fp_x1  = (max(all_px) / img_w) if all_px else 1.0
    fp_y0  = (min(all_py) / img_h) if all_py else 0.0
    fp_y1  = (max(all_py) / img_h) if all_py else 1.0
    fp_rw  = fp_x1 - fp_x0
    fp_rh  = fp_y1 - fp_y0

    # ── Step 1: LLaVA room detection (retry once on empty result) ─────────
    llava_rooms = await ollama_detect_rooms(image_bytes)
    if not llava_rooms:
        logger.info("LLaVA returned empty on first attempt, retrying…")
        llava_rooms = await ollama_detect_rooms(image_bytes)

    # ── Step 2: Segmentation ──────────────────────────────────────────────
    GW, GH    = 120, 120
    wall_mask = _build_wall_mask(points, classes, GW, GH, img_w, img_h)
    segments  = _flood_fill(wall_mask, GH, GW)

    named_rooms: List[Dict]

    if len(segments) <= 1:
        # Sparse or no interior walls → use geometric partition for positions,
        # overlay LLaVA names where available.
        partitions = _partition_floorplan(fp_x0, fp_y0, fp_x1, fp_y1)

        if llava_rooms:
            # Label each partition quadrant with the closest LLaVA room name
            # (use LLaVA names only — do NOT trust LLaVA positions which are often wrong)
            logger.info(
                "Flood-fill=%d seg; partitioned into %d rooms, labelling with %d LLaVA names",
                len(segments), len(partitions), len(llava_rooms),
            )
            # The partition already has sensible default names (living room, bedroom,
            # kitchen, bathroom).  We only add LLaVA room types that are *extra*
            # beyond what the partition already covers — we NEVER remove bedroom.
            _FURNISHABLE = {"bedroom", "living room", "kitchen", "dining room",
                            "office", "study", "lounge", "family room"}
            llava_extra = [
                r["name"].lower().strip() for r in llava_rooms
                if r["name"].lower().strip() in _FURNISHABLE
                and r["name"].lower().strip() not in {p["room_name"] for p in partitions}
            ]
            # Only override "bathroom" / "hallway" type partitions (non-furnishable slots)
            # with extra LLaVA rooms — never overwrite living room or bedroom.
            _OVERRIDE_OK = {"bathroom", "hallway", "laundry", "garage"}
            extra_iter = iter(llava_extra)
            for part in partitions:
                if part["room_name"] in _OVERRIDE_OK:
                    try:
                        part["room_name"] = next(extra_iter)
                    except StopIteration:
                        break
            named_rooms = partitions
        else:
            logger.info("Flood-fill=%d seg, LLaVA empty → partitioning floor-plan bbox", len(segments))
            named_rooms = partitions
    else:
        named_rooms = _match_rooms(llava_rooms, segments)

    # Attach window wall info
    for room in named_rooms:
        room["window_wall"] = _room_window(room, windows_norm)

    # Skip tiny rooms (probably misdetected artefacts)
    named_rooms = [r for r in named_rooms if r["rw"] * r["rh"] > 0.002]

    if not named_rooms:
        return []

    # ── Step 3: Groq interior-designer layout ─────────────────────────────
    groq_result = await groq_layout(named_rooms, groq_key, avg_d, img_w, img_h)

    all_items: List[Dict] = []

    for idx, room in enumerate(named_rooms, 1):
        # Use Groq result if available; otherwise deterministic fallback
        if idx in groq_result and groq_result[idx]:
            room_items_rel = groq_result[idx]
        else:
            room_items_rel = _deterministic_layout(room["room_name"], room.get("window_wall"))

        for it in room_items_rel:
            # Map room-relative (0–1) → global image (0–1)
            gx, gy = _room_to_global(
                max(0.08, min(0.92, float(it["x"]))),
                max(0.08, min(0.92, float(it["y"]))),
                room,
            )
            item = {
                "type":     it["type"],
                "rel_x":    round(gx, 4),
                "rel_y":    round(gy, 4),
                "rotation": float(it.get("rotation", 0)),
                "_room":    (room["cx"], room["cy"], room["rw"], room["rh"]),
            }
            all_items.append(item)

    # Overlap removal
    all_items = _spread(all_items)

    # Re-clamp to room bounds + floor-plan bounds after spread
    for it in all_items:
        bounds = it.pop("_room", None)
        if bounds:
            rcx, rcy, rrw, rrh = bounds
            hw, hh = rrw / 2, rrh / 2
            mg = 0.07
            it["rel_x"] = round(max(rcx - hw + mg * rrw, min(rcx + hw - mg * rrw, it["rel_x"])), 4)
            it["rel_y"] = round(max(rcy - hh + mg * rrh, min(rcy + hh - mg * rrh, it["rel_y"])), 4)

    # Final floor-plan-bbox safety net
    for it in all_items:
        it["rel_x"] = round(max(fp_x0 + 0.005, min(fp_x1 - 0.005, it["rel_x"])), 4)
        it["rel_y"] = round(max(fp_y0 + 0.005, min(fp_y1 - 0.005, it["rel_y"])), 4)

    return all_items


# ══════════════════════════════════════════════════════════════════════════
# 3-D coordinate conversion (used by server.py)
# ══════════════════════════════════════════════════════════════════════════

def rel_to_3d(
    rel_x: float, rel_y: float, scene_data: dict
) -> Tuple[float, float, float]:
    """Convert normalised image coords → 3-D world coordinates (metres)."""
    img_w = float(scene_data.get("Width",  1) or 1)
    img_h = float(scene_data.get("Height", 1) or 1)
    avg_d = float(scene_data.get("averageDoor", 37) or 37)
    scale = SCALE_BOOST / avg_d
    return rel_x * img_w * scale, 0.0, rel_y * img_h * scale
