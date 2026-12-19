from __future__ import annotations

import asyncio
import math
import subprocess
import wave
from pathlib import Path
from typing import Any

import cv2
import imageio_ffmpeg
import numpy as np

from .config import SAMPLES_DIR


SAMPLE_CATALOG: dict[str, dict[str, Any]] = {
    "dadi-gajar-halwa": {
        "recipe_id": "dadi-gajar-halwa",
        "title": "Dadi's Winter Gajar ka Halwa",
        "subtitle": "Slow-caramelized winter red carrots in pure ghee & khoya — decoded from Dadi's kitchen commentary",
        "narrator": "Dadi (Indore Kitchen)",
        "language_mix": "Hinglish (hi-IN / en-IN)",
        "servings": 6,
        "total_time_min": 38,
        "difficulty_for_beginners": "Beginner-Friendly (Visual Checkpoints Included)",
        "voice": "en-IN-NeerjaNeural",
        "duration_sec": 24.0,
        "segments": [
            {
                "segment_id": "seg-01",
                "start_sec": 0.4,
                "end_sec": 4.8,
                "text": "Pehle bhari kadhai mein do chammach desi ghee garam karo dheemi aanch par.",
                "gesture_window": (2.2, 4.2, "ghee_pour"),
            },
            {
                "segment_id": "seg-02",
                "start_sec": 5.0,
                "end_sec": 10.8,
                "text": "Ab laal gajar daal kar jab tak ghee na chhode aur rang deep red na ho bhuno.",
                "gesture_window": (8.2, 10.4, "carrot_caramelize"),
            },
            {
                "segment_id": "seg-03",
                "start_sec": 11.0,
                "end_sec": 16.5,
                "text": "Ab ek katori doodh aur cheeni daal kar gaadha ho jaye tab tak pakao.",
                "gesture_window": (12.4, 14.8, "milk_pour"),
            },
            {
                "segment_id": "seg-04",
                "start_sec": 16.8,
                "end_sec": 23.4,
                "text": "Aakhir mein thoda sa elaichi powder aur mutthi bhar badam daal kar serve karo.",
                "gesture_window": (18.4, 21.8, "cardamom_pinch_and_nuts"),
            },
        ],
        "ingredients": [
            {
                "name": "Winter Red Carrots (Lal Gajar), finely grated",
                "dadi_phrase": "1 kilo lal gajar",
                "exact_metric": "1000 g (6 cups grated)",
                "imperial_or_spoon": "1 kg",
                "confidence": 0.96,
                "linked_cue_id": None,
            },
            {
                "name": "Pure Desi Ghee",
                "dadi_phrase": "do chammach desi ghee",
                "exact_metric": "45 ml (3 tbsp)",
                "imperial_or_spoon": "3 tbsp",
                "confidence": 0.91,
                "linked_cue_id": "cue-01",
            },
            {
                "name": "Full-Cream Milk",
                "dadi_phrase": "ek katori doodh",
                "exact_metric": "480 ml (2 cups)",
                "imperial_or_spoon": "2 cups",
                "confidence": 0.90,
                "linked_cue_id": "cue-04",
            },
            {
                "name": "Sugar (adjust for sweet carrots)",
                "dadi_phrase": "cheeni andaze se",
                "exact_metric": "100 g (1/2 cup)",
                "imperial_or_spoon": "1/2 cup",
                "confidence": 0.88,
                "linked_cue_id": "cue-04",
            },
            {
                "name": "Freshly Crushed Green Cardamom (Elaichi)",
                "dadi_phrase": "thoda sa elaichi powder",
                "exact_metric": "1.2 g (1/4 tsp)",
                "imperial_or_spoon": "1/4 tsp",
                "confidence": 0.92,
                "linked_cue_id": "cue-06",
            },
            {
                "name": "Slivered Roasted Almonds & Cashews",
                "dadi_phrase": "mutthi bhar badam",
                "exact_metric": "30 g (3 tbsp)",
                "imperial_or_spoon": "3 tbsp",
                "confidence": 0.90,
                "linked_cue_id": "cue-07",
            },
        ],
        "checkpoints": [
            {
                "step_number": 2,
                "title": "Before the Milk Goes In (Ghee Separation)",
                "dadi_quote": "Jab tak gajar halka ghee na chhode tab tak bhuno.",
                "visual_markers": [
                    "Carrots shrink ~35% and shift from bright orange to deep glossy crimson-amber",
                    "Tiny golden ghee beads shimmer along the kadhai rim",
                    "Raw watery steam stops and sweet roasted carrot aroma rises",
                ],
                "sensory_cues": {
                    "sight": "Glossy crimson sheen with tiny ghee droplets around pan edges",
                    "sound": "Sharp watery hiss softens into a gentle buttery crackle",
                    "aroma": "Warm caramelized carrot & toasted ghee sweetness",
                    "stir_feel": "Carrots clump lightly and glide off the spatula",
                },
                "common_beginner_mistake": "Pouring milk onto raw watery carrots gives boiled mush instead of caramelized halwa.",
            },
            {
                "step_number": 3,
                "title": "Milk Reduced & Thickened",
                "dadi_quote": "Doodh bilkul gaadha ho jaye tab tak pakao.",
                "visual_markers": [
                    "Milky foam subsides and clings tightly to carrot strands",
                    "Spoon drawn across kadhai bottom leaves a clean 2-second trail",
                    "Surface shows rich nutty sheen without loose milk pools",
                ],
                "sensory_cues": {
                    "sight": "Thick glossy fudge-like coat with zero watery milk pool",
                    "sound": "Slow gentle plop-simmer bubbles",
                    "aroma": "Rich mawa-like reduced milk fragrance",
                    "stir_feel": "Heavy, velvety drag against the ladle",
                },
                "common_beginner_mistake": "Stopping too early leaves runny milk at the bottom when chilled.",
            },
        ],
        "steps": [
            {
                "step_number": 1,
                "title": "Melt Ghee on Medium-Low Heat",
                "instruction": "Heat 3 tbsp (45 ml) desi ghee in a heavy-bottomed kadhai on Medium-Low heat until shimmering but not smoking.",
                "start_sec": 0.4,
                "end_sec": 4.8,
                "duration_min": 2.0,
                "heat_level": "Medium-Low",
                "linked_cue_ids": ["cue-01", "cue-02"],
                "pro_tip": "Use a heavy kadhai so carrots caramelize slowly without scorching.",
            },
            {
                "step_number": 2,
                "title": "Roast Carrots Until Ghee Separates",
                "instruction": "Add 1 kg grated red carrots and sauté for 10–12 minutes, stirring every 2 minutes, until moisture evaporates and glistening ghee beads appear along the rim.",
                "start_sec": 5.0,
                "end_sec": 10.8,
                "duration_min": 12.0,
                "heat_level": "Medium",
                "linked_cue_ids": ["cue-03"],
                "pro_tip": "Check your pan against Checkpoint 1 before adding any milk!",
            },
            {
                "step_number": 3,
                "title": "Simmer with Milk & Caramelize Sugar",
                "instruction": "Pour in 2 cups (480 ml) full-cream milk. Simmer 15 minutes until reduced by 60%, then fold in 1/2 cup (100 g) sugar and cook 5 more minutes until glossy.",
                "start_sec": 11.0,
                "end_sec": 16.5,
                "duration_min": 18.0,
                "heat_level": "Medium-Low",
                "linked_cue_ids": ["cue-04", "cue-05"],
                "pro_tip": "Add sugar only after milk thickens, otherwise it releases extra water.",
            },
            {
                "step_number": 4,
                "title": "Finish with Cardamom Pinch & Roasted Nuts",
                "instruction": "Turn heat to Low. Sprinkle 1/4 tsp (1.2 g) freshly crushed green cardamom and fold in 3 tbsp (30 g) roasted almonds & cashews. Serve piping hot.",
                "start_sec": 16.8,
                "end_sec": 23.4,
                "duration_min": 3.0,
                "heat_level": "Low",
                "linked_cue_ids": ["cue-06", "cue-07"],
                "pro_tip": "Crushing cardamom seeds fresh right at the end preserves peak winter aroma.",
            },
        ],
    },
    "chacha-dal-tadka": {
        "recipe_id": "chacha-dal-tadka",
        "title": "Chacha's Winter Dhaba Dal Tadka",
        "subtitle": "Smoky jeera-garlic ghee tadka with golden caramelized onions — timing & spice pinches decoded",
        "narrator": "Chacha (Bhopal Kitchen)",
        "language_mix": "Hinglish (hi-IN / en-IN)",
        "servings": 4,
        "total_time_min": 25,
        "difficulty_for_beginners": "Beginner-Friendly (Tadka Timing Guard)",
        "voice": "en-IN-PrabhatNeural",
        "duration_sec": 20.0,
        "segments": [
            {
                "segment_id": "seg-01",
                "start_sec": 0.4,
                "end_sec": 5.0,
                "text": "Pehle pan mein ek bada chammach ghee garam karo aur ek chutki hing jeera daalo.",
                "gesture_window": (2.0, 4.4, "tadka_pinch"),
            },
            {
                "segment_id": "seg-02",
                "start_sec": 5.2,
                "end_sec": 11.0,
                "text": "Ab pyaaz lehsun ko halka sunhera aur tel chhodne tak dheemi aanch par bhuno.",
                "gesture_window": (7.5, 10.6, "onion_golden"),
            },
            {
                "segment_id": "seg-03",
                "start_sec": 11.2,
                "end_sec": 15.6,
                "text": "Ab ubli dal aur namak swaad anusaar daal kar ek ubal aane tak pakao.",
                "gesture_window": (12.6, 14.8, "dal_pour"),
            },
            {
                "segment_id": "seg-04",
                "start_sec": 15.8,
                "end_sec": 19.6,
                "text": "Aakhir mein thoda sa kashmiri mirch tadka aur mutthi bhar hara dhaniya daalo.",
                "gesture_window": (17.2, 19.2, "garnish_scatter"),
            },
        ],
        "ingredients": [
            {
                "name": "Cooked Toor & Moong Dal Base",
                "dadi_phrase": "ubli dal",
                "exact_metric": "550 g (2.5 cups cooked)",
                "imperial_or_spoon": "2.5 cups",
                "confidence": 0.94,
                "linked_cue_id": None,
            },
            {
                "name": "Desi Ghee (for Tadka)",
                "dadi_phrase": "ek bada chammach ghee",
                "exact_metric": "30 ml (2 tbsp)",
                "imperial_or_spoon": "2 tbsp",
                "confidence": 0.90,
                "linked_cue_id": "cue-01",
            },
            {
                "name": "Asafoetida (Hing) & Cumin Seeds",
                "dadi_phrase": "ek chutki hing jeera",
                "exact_metric": "0.6 g hing + 1 tsp jeera",
                "imperial_or_spoon": "1/8 tsp + 1 tsp",
                "confidence": 0.89,
                "linked_cue_id": "cue-02",
            },
            {
                "name": "Salt",
                "dadi_phrase": "namak swaad anusaar",
                "exact_metric": "5 g (1 tsp)",
                "imperial_or_spoon": "1 tsp",
                "confidence": 0.88,
                "linked_cue_id": "cue-06",
            },
            {
                "name": "Kashmiri Red Chili & Fresh Coriander",
                "dadi_phrase": "thoda sa mirch aur mutthi bhar dhaniya",
                "exact_metric": "1/2 tsp chili + 20 g coriander",
                "imperial_or_spoon": "1/2 tsp + 1/4 cup",
                "confidence": 0.89,
                "linked_cue_id": "cue-08",
            },
        ],
        "checkpoints": [
            {
                "step_number": 2,
                "title": "Golden Onion-Garlic Masala (Halka Sunhera)",
                "dadi_quote": "Pyaaz lehsun ko halka sunhera aur tel chhodne tak bhuno.",
                "visual_markers": [
                    "Onions turn warm golden-amber without dark burnt edges",
                    "Garlic turns pale honey gold and ghee separates cleanly",
                ],
                "sensory_cues": {
                    "sight": "Warm golden-amber masala with shiny oil halo",
                    "sound": "Brisk sizzle slows to gentle crackle",
                    "aroma": "Sweet caramelized onion and roasted garlic",
                    "stir_feel": "Masala moves together as a loose glossy paste",
                },
                "common_beginner_mistake": "High heat chars garlic in 15 seconds — keep Medium-Low flame!",
            }
        ],
        "steps": [
            {
                "step_number": 1,
                "title": "Bloom Hing & Jeera in Warm Ghee",
                "instruction": "Warm 2 tbsp (30 ml) ghee on Medium-Low, add 1/8 tsp hing and 1 tsp cumin until fragrant.",
                "start_sec": 0.4,
                "end_sec": 5.0,
                "duration_min": 1.5,
                "heat_level": "Medium-Low",
                "linked_cue_ids": ["cue-01", "cue-02"],
                "pro_tip": "Never drop hing into smoking ghee or it turns bitter.",
            },
            {
                "step_number": 2,
                "title": "Caramelize Onion-Garlic Until Golden",
                "instruction": "Sauté chopped onions, ginger & garlic for 6 min on Medium-Low until halka sunhera and ghee separates.",
                "start_sec": 5.2,
                "end_sec": 11.0,
                "duration_min": 6.0,
                "heat_level": "Medium-Low",
                "linked_cue_ids": ["cue-03", "cue-04"],
                "pro_tip": "Use Check My Pan to verify golden amber hue before adding dal.",
            },
            {
                "step_number": 3,
                "title": "Simmer Dal with Calibrated Seasoning",
                "instruction": "Pour cooked dal with 1 tsp (5 g) salt and simmer 5 minutes until creamy and cohesive.",
                "start_sec": 11.2,
                "end_sec": 15.6,
                "duration_min": 5.0,
                "heat_level": "Medium",
                "linked_cue_ids": ["cue-06", "cue-07"],
                "pro_tip": "Mash 2 tbsp of dal against the side of the pot for dhaba body.",
            },
            {
                "step_number": 4,
                "title": "Top with Kashmiri Mirch & Coriander",
                "instruction": "Fold in 1/2 tsp Kashmiri chili bloom & 20 g fresh chopped coriander right before serving.",
                "start_sec": 15.8,
                "end_sec": 19.6,
                "duration_min": 1.5,
                "heat_level": "Low",
                "linked_cue_ids": ["cue-08", "cue-09"],
                "pro_tip": "Add Kashmiri mirch off the flame so it turns vibrant crimson, not black.",
            },
        ],
    },
}


def _render_cooking_frame(
    t: float,
    duration: float,
    recipe_id: str,
    rng: np.random.Generator,
    width: int = 960,
    height: int = 540,
) -> np.ndarray:
    """Render a high-detail procedural top-down kitchen pan scene with realistic stages & gestures."""
    # Warm wooden kitchen countertop backdrop
    frame = np.zeros((height, width, 3), dtype=np.uint8)
    frame[:, :] = (46, 56, 72)  # dark walnut wood BGR
    for row in range(0, height, 6):
        grain = int(6 * math.sin(row * 0.08))
        frame[row : row + 3, :] = (42 + grain, 52 + grain, 68 + grain)

    cx, cy = width // 2, height // 2 - 10
    pan_r = 185

    # Kadhai rim & handles
    cv2.circle(frame, (cx - pan_r - 22, cy), 24, (85, 85, 92), 8)
    cv2.circle(frame, (cx + pan_r + 22, cy), 24, (85, 85, 92), 8)
    cv2.circle(frame, (cx, cy), pan_r + 14, (58, 60, 66), -1)
    cv2.circle(frame, (cx, cy), pan_r + 14, (118, 124, 132), 4)

    progress = min(1.0, max(0.0, t / max(duration, 1.0)))

    if recipe_id == "dadi-gajar-halwa":
        # Color evolution across 4 cooking phases:
        # 0..0.20: golden ghee pool
        # 0.20..0.46: bright grated carrot -> deep caramelized crimson + ghee sheen
        # 0.46..0.72: creamy milky coral -> thick reduced crimson-gold
        # 0.72..1.00: deep glossy halwa + cardamom + almond garnish
        if progress < 0.20:
            base_bgr = np.array([65, 175, 225], dtype=np.float32)  # golden ghee
            gloss_boost = 0.35
            strand_density = 80
        elif progress < 0.46:
            p = (progress - 0.20) / 0.26
            base_bgr = (1 - p) * np.array([38, 118, 240]) + p * np.array([26, 68, 198])
            gloss_boost = 0.25 + p * 0.65
            strand_density = 320
        elif progress < 0.72:
            p = (progress - 0.46) / 0.26
            base_bgr = (1 - p) * np.array([150, 185, 242]) + p * np.array([42, 92, 208])
            gloss_boost = 0.35 + p * 0.55
            strand_density = 260
        else:
            p = (progress - 0.72) / 0.28
            base_bgr = np.array([30, 74, 192], dtype=np.float32)
            gloss_boost = 0.92
            strand_density = 240
    else:
        # Dal tadka color progression: golden ghee -> amber onion masala -> warm turmeric dal
        if progress < 0.25:
            base_bgr = np.array([58, 165, 222], dtype=np.float32)
            gloss_boost = 0.5
            strand_density = 90
        elif progress < 0.55:
            p = (progress - 0.25) / 0.30
            base_bgr = (1 - p) * np.array([70, 155, 210]) + p * np.array([40, 108, 182])
            gloss_boost = 0.45 + p * 0.55
            strand_density = 220
        else:
            base_bgr = np.array([52, 168, 232], dtype=np.float32)
            gloss_boost = 0.78
            strand_density = 180

    # Pan interior base
    pan_mask = np.zeros((height, width), dtype=np.uint8)
    cv2.circle(pan_mask, (cx, cy), pan_r, 255, -1)
    y_idx, x_idx = np.where(pan_mask > 0)
    frame[y_idx, x_idx] = np.clip(base_bgr, 0, 255).astype(np.uint8)

    # Organic texture strands (carrots / onions / simmer bubbles)
    local_rng = np.random.default_rng(int(t * 6) + 42)
    for _ in range(strand_density):
        ang = local_rng.uniform(0, 2 * math.pi)
        rad = local_rng.uniform(0, pan_r - 18)
        px = int(cx + rad * math.cos(ang))
        py = int(cy + rad * math.sin(ang))
        dx = int(local_rng.integers(-14, 15))
        dy = int(local_rng.integers(-10, 11))
        shade = local_rng.integers(-28, 32)
        col = tuple(int(max(0, min(255, c + shade))) for c in base_bgr)
        cv2.line(frame, (px, py), (px + dx, py + dy), col, 2, cv2.LINE_AA)

    # Specular ghee sheen droplets (increases dramatically during ghee separation!)
    num_sheen = int(20 + gloss_boost * 95)
    for _ in range(num_sheen):
        ang = local_rng.uniform(0, 2 * math.pi)
        rad = local_rng.uniform(25, pan_r - 10)
        sx = int(cx + rad * math.cos(ang))
        sy = int(cy + rad * math.sin(ang))
        sr = int(local_rng.integers(2, 6))
        cv2.circle(frame, (sx, sy), sr, (220, 240, 255), -1)

    # Rim ghee halo during high gloss phases
    if gloss_boost > 0.65:
        cv2.circle(frame, (cx, cy), pan_r - 5, (140, 212, 248), 3)

    # Gesture animation overlays inside exact gesture windows!
    # Notice: hand/pour gesture occurs with natural delay relative to speech start
    is_halwa = recipe_id == "dadi-gajar-halwa"
    if is_halwa:
        # 2.2..4.2 ghee ladle pour
        if 2.2 <= t <= 4.2:
            phase = (t - 2.2) / 2.0
            hand_x = int(cx - 50 + 45 * math.sin(phase * math.pi))
            hand_y = int(cy - 60 + 25 * math.sin(phase * math.pi))
            cv2.ellipse(frame, (hand_x, hand_y), (42, 24), -25, 0, 360, (145, 165, 200), -1)
            cv2.line(frame, (hand_x + 20, hand_y + 10), (cx, cy), (90, 205, 245), 9, cv2.LINE_AA)
            cv2.circle(frame, (cx, cy), int(20 + 40 * phase), (130, 220, 250), 3)
        # 12.4..14.8 milk bowl tip
        if 12.4 <= t <= 14.8:
            phase = (t - 12.4) / 2.4
            bx, by = int(cx + 85 - 30 * math.sin(phase * math.pi)), int(cy - 70)
            cv2.circle(frame, (bx, by), 46, (215, 220, 225), -1)
            cv2.line(frame, (bx - 25, by + 15), (cx - 10, cy + 10), (245, 248, 252), 18, cv2.LINE_AA)
            cv2.circle(frame, (cx - 10, cy + 10), int(25 + 65 * phase), (235, 240, 245), -1)
        # 18.4..19.9 cardamom pinch sprinkle (small focused ROI!)
        if 18.4 <= t <= 19.9:
            phase = (t - 18.4) / 1.5
            px, py = int(cx + 18 * math.sin(phase * 6.0)), int(cy - 18)
            cv2.circle(frame, (px, py - 24), 22, (150, 175, 210), -1)
            for k in range(18):
                jx = int(px + local_rng.integers(-28, 29))
                jy = int(py + local_rng.integers(-15, 45))
                cv2.circle(frame, (jx, jy), 3, (72, 118, 76), -1)
        # 20.0..22.2 almond handful scatter
        if 20.0 <= t <= 22.2 or t > 22.2:
            count = 26 if t > 22.2 else int(26 * (t - 20.0) / 2.2)
            nut_rng = np.random.default_rng(777)
            for _ in range(max(4, count)):
                ang = nut_rng.uniform(0, 2 * math.pi)
                rad = nut_rng.uniform(10, pan_r - 25)
                nx = int(cx + rad * math.cos(ang))
                ny = int(cy + rad * math.sin(ang))
                cv2.ellipse(frame, (nx, ny), (9, 4), int(nut_rng.integers(0, 180)), 0, 360, (215, 232, 245), -1)
    else:
        # Dal tadka gestures
        if 2.0 <= t <= 4.4:
            phase = (t - 2.0) / 2.4
            px, py = int(cx - 20 + 30 * phase), cy
            cv2.circle(frame, (px, py - 25), 24, (150, 175, 210), -1)
            for _ in range(16):
                cv2.circle(
                    frame,
                    (int(px + local_rng.integers(-25, 25)), int(py + local_rng.integers(-10, 35))),
                    3,
                    (60, 88, 120),
                    -1,
                )
        if 12.6 <= t <= 14.8:
            phase = (t - 12.6) / 2.2
            cv2.circle(frame, (cx + 75, cy - 60), 42, (200, 208, 214), -1)
            cv2.line(frame, (cx + 50, cy - 35), (cx, cy + 5), (65, 180, 240), 16, cv2.LINE_AA)
        if 17.2 <= t <= 19.2 or t > 19.2:
            leaf_rng = np.random.default_rng(555)
            for _ in range(24):
                ang = leaf_rng.uniform(0, 2 * math.pi)
                rad = leaf_rng.uniform(8, pan_r - 24)
                lx = int(cx + rad * math.cos(ang))
                ly = int(cy + rad * math.sin(ang))
                cv2.circle(frame, (lx, ly), 6, (45, 145, 58), -1)

    # Clean top-left subtle camcorder timestamp badge
    cv2.rectangle(frame, (18, 16), (255, 48), (22, 20, 18), -1)
    cv2.circle(frame, (34, 32), 6, (45, 65, 235), -1)
    cv2.putText(
        frame,
        f"REC  {t:05.1f}s / {duration:04.1f}s",
        (50, 37),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.55,
        (244, 236, 224),
        1,
        cv2.LINE_AA,
    )
    return frame


async def _synthesize_edge_tts_track(segments: list[dict[str, Any]], voice: str, tmp_dir: Path, duration: float) -> Path | None:
    """Try synthesizing natural Indian-English/Hinglish spoken voice segments via edge-tts."""
    try:
        import edge_tts

        ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
        part_wavs: list[tuple[float, Path]] = []
        for seg in segments:
            mp3_p = tmp_dir / f"{seg['segment_id']}.mp3"
            wav_p = tmp_dir / f"{seg['segment_id']}.wav"
            comm = edge_tts.Communicate(seg["text"], voice=voice, rate="+4%")
            await comm.save(str(mp3_p))
            subprocess.run(
                [ffmpeg_exe, "-y", "-i", str(mp3_p), "-ac", "1", "-ar", "16000", str(wav_p)],
                capture_output=True,
                timeout=20,
            )
            if wav_p.exists():
                part_wavs.append((float(seg["start_sec"]), wav_p))

        if not part_wavs:
            return None

        # Mix speech segments onto silent 16kHz mono timeline
        sr = 16000
        mix = np.zeros(int(duration * sr), dtype=np.float32)
        for start_s, wp in part_wavs:
            with wave.open(str(wp), "rb") as wf:
                raw = wf.readframes(wf.getnframes())
            arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
            idx = int(start_s * sr)
            end_idx = min(len(mix), idx + len(arr))
            if end_idx > idx:
                mix[idx:end_idx] += arr[: end_idx - idx]

        mix = np.clip(mix, -0.95, 0.95)
        out_wav = tmp_dir / "combined_narration.wav"
        with wave.open(str(out_wav), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sr)
            wf.writeframes((mix * 32767).astype(np.int16).tobytes())
        return out_wav
    except Exception:
        return None


def _synthesize_fallback_audio(segments: list[dict[str, Any]], out_wav: Path, duration: float) -> Path:
    """Offline fallback audio track with subtle kitchen sizzle & speech cadence markers."""
    sr = 16000
    t_arr = np.linspace(0, duration, int(sr * duration), endpoint=False, dtype=np.float32)
    rng = np.random.default_rng(12)
    # Soft warm pan sizzle bed
    audio = rng.normal(0.0, 0.015, size=t_arr.shape).astype(np.float32)
    for seg in segments:
        s_idx = int(seg["start_sec"] * sr)
        e_idx = min(len(audio), int(seg["end_sec"] * sr))
        seg_len = max(1, e_idx - s_idx)
        seg_t = np.linspace(0, seg_len / sr, seg_len, endpoint=False, dtype=np.float32)
        syllable_env = 0.5 * (1.0 + np.sin(2 * np.pi * 4.2 * seg_t))
        tone = 0.09 * syllable_env * np.sin(2 * np.pi * 240.0 * seg_t)
        audio[s_idx:e_idx] += tone

    audio = np.clip(audio, -0.9, 0.9)
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes((audio * 32767).astype(np.int16).tobytes())
    return out_wav


def ensure_sample_video(sample_id: str) -> Path:
    """Create (and cache) a real browser-playable H.264 MP4 sample video with Hinglish voiceover."""
    if sample_id not in SAMPLE_CATALOG:
        raise KeyError(f"Unknown sample_id: {sample_id}")

    spec = SAMPLE_CATALOG[sample_id]
    out_mp4 = SAMPLES_DIR / f"{sample_id}.mp4"
    if out_mp4.exists() and out_mp4.stat().st_size > 50_000:
        return out_mp4

    tmp_dir = SAMPLES_DIR / f"_build_{sample_id}"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    raw_avi = tmp_dir / "video_silent.avi"
    duration = float(spec["duration_sec"])
    fps = 12.0
    total_frames = int(duration * fps)
    width, height = 960, 540

    fourcc = cv2.VideoWriter_fourcc(*"MJPG")
    writer = cv2.VideoWriter(str(raw_avi), fourcc, fps, (width, height))
    rng = np.random.default_rng(101)
    for i in range(total_frames):
        frame = _render_cooking_frame(i / fps, duration, sample_id, rng, width=width, height=height)
        writer.write(frame)
    writer.release()

    # Audio narration via edge-tts (or offline fallback)
    audio_wav: Path | None = None
    try:
        audio_wav = asyncio.run(
            _synthesize_edge_tts_track(spec["segments"], spec["voice"], tmp_dir, duration)
        )
    except RuntimeError:
        # Inside existing event loop
        audio_wav = None

    if audio_wav is None or not audio_wav.exists():
        audio_wav = _synthesize_fallback_audio(
            spec["segments"], tmp_dir / "fallback_narration.wav", duration
        )

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe,
        "-y",
        "-i",
        str(raw_avi),
        "-i",
        str(audio_wav),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "fast",
        "-crf",
        "23",
        "-c:a",
        "aac",
        "-shortest",
        str(out_mp4),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
    if proc.returncode != 0 or not out_mp4.exists():
        raise RuntimeError(f"FFmpeg sample encode failed: {proc.stderr[-400:]}")
    return out_mp4


def generate_preset_pan_photo(sample_id: str, stage: str) -> bytes:
    """Render an authentic test pan snapshot ('early' | 'almost' | 'target') for Check My Pan."""
    spec = SAMPLE_CATALOG.get(sample_id, SAMPLE_CATALOG["dadi-gajar-halwa"])
    dur = float(spec["duration_sec"])
    if stage == "early":
        t = dur * 0.24
    elif stage == "almost":
        t = dur * 0.35
    else:
        t = dur * 0.44  # Peak ghee-separation / target look!
    frame = _render_cooking_frame(t, dur, sample_id if sample_id in SAMPLE_CATALOG else "dadi-gajar-halwa", np.random.default_rng(99))
    ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 90])
    if not ok:
        raise RuntimeError("Failed to encode preset pan image")
    return buf.tobytes()
