from __future__ import annotations

import subprocess
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import imageio_ffmpeg
import numpy as np

from .models import CVMetrics, DonenessCheckpoint


@dataclass
class FrameSnapshot:
    timestamp_sec: float
    frame_index: int
    motion_flux: float
    active_area_pct: float
    hsv_mean: list[float]
    hex_color: str
    gloss_index: float
    texture_energy: float


@dataclass
class VideoTimelineAnalysis:
    video_path: Path
    duration_sec: float
    fps: float
    width: int
    height: int
    frame_samples: list[FrameSnapshot]
    audio_energy_curve: list[tuple[float, float]]


def _rgb_to_hex(r: int, g: int, b: int) -> str:
    return f"#{max(0, min(255, r)):02X}{max(0, min(255, g)):02X}{max(0, min(255, b)):02X}"


def _extract_pan_roi(frame_bgr: np.ndarray) -> tuple[np.ndarray, tuple[int, int, int, int]]:
    h, w = frame_bgr.shape[:2]
    x1, y1 = int(w * 0.16), int(h * 0.16)
    x2, y2 = int(w * 0.84), int(h * 0.84)
    return frame_bgr[y1:y2, x1:x2], (x1, y1, x2, y2)


def compute_frame_metrics(
    frame_bgr: np.ndarray, prev_roi_gray: np.ndarray | None
) -> tuple[float, float, list[float], str, float, float, np.ndarray]:
    """Compute real pixel-level CV metrics inside the pan ROI."""
    roi_bgr, _ = _extract_pan_roi(frame_bgr)
    roi_gray = cv2.cvtColor(roi_bgr, cv2.COLOR_BGR2GRAY)
    roi_hsv = cv2.cvtColor(roi_bgr, cv2.COLOR_BGR2HSV)

    # HSV & Hex color of cooking mixture
    h_mean = float(np.mean(roi_hsv[:, :, 0])) * 2.0  # OpenCV H is 0..179 -> 0..358 deg
    s_mean = float(np.mean(roi_hsv[:, :, 1])) / 255.0 * 100.0
    v_mean = float(np.mean(roi_hsv[:, :, 2])) / 255.0 * 100.0

    # Robust median RGB for human-readable swatch
    b_med, g_med, r_med = [int(x) for x in np.median(roi_bgr.reshape(-1, 3), axis=0)]
    hex_color = _rgb_to_hex(r_med, g_med, b_med)

    # Specular / ghee-sheen gloss index: bright localized specular droplets + contrast
    v_chan = roi_hsv[:, :, 2].astype(np.float32)
    s_chan = roi_hsv[:, :, 1].astype(np.float32)
    specular_mask = (v_chan > 205) & (s_chan < 145)
    high_sheen_mask = (v_chan > 180) & (np.abs(cv2.Laplacian(roi_gray, cv2.CV_32F)) > 22)
    gloss_raw = (float(np.mean(specular_mask)) * 0.6 + float(np.mean(high_sheen_mask)) * 0.4) * 100.0
    gloss_index = round(min(100.0, gloss_raw * 3.8), 2)

    # Texture / simmer energy via Laplacian variance
    lap = cv2.Laplacian(roi_gray, cv2.CV_32F)
    texture_energy = round(min(100.0, float(np.var(lap)) / 28.0), 2)

    # Motion flux & active foreground percentage vs previous frame
    if prev_roi_gray is not None and prev_roi_gray.shape == roi_gray.shape:
        diff = cv2.absdiff(roi_gray, prev_roi_gray)
        motion_flux = round(float(np.mean(diff)) / 255.0 * 100.0, 2)
        active_area_pct = round(float(np.mean(diff > 18)) * 100.0, 2)
    else:
        motion_flux = 0.0
        active_area_pct = 0.0

    return (
        motion_flux,
        active_area_pct,
        [round(h_mean, 1), round(s_mean, 1), round(v_mean, 1)],
        hex_color,
        gloss_index,
        texture_energy,
        roi_gray,
    )


def extract_audio_energy_curve(video_path: Path, tmp_wav: Path) -> list[tuple[float, float]]:
    """Use bundled ffmpeg to extract 16kHz mono WAV and compute RMS speech energy."""
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe,
        "-y",
        "-i",
        str(video_path),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-f",
        "wav",
        str(tmp_wav),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    if proc.returncode != 0 or not tmp_wav.exists():
        return []
    try:
        with wave.open(str(tmp_wav), "rb") as wf:
            sr = wf.getframerate()
            n_frames = wf.getnframes()
            raw = wf.readframes(n_frames)
        samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        hop = max(1, int(sr * 0.25))  # 250ms bins
        curve: list[tuple[float, float]] = []
        for idx in range(0, len(samples), hop):
            chunk = samples[idx : idx + hop]
            if len(chunk) == 0:
                continue
            rms = float(np.sqrt(np.mean(chunk**2)))
            curve.append((round(idx / sr, 2), round(min(1.0, rms * 4.0), 3)))
        return curve
    except Exception:
        return []


def analyze_video_timeline(video_path: Path, artifact_dir: Path, sample_fps: float = 4.0) -> VideoTimelineAnalysis:
    """Scan an uploaded or sample cooking video at adaptive FPS and compute CV telemetry."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise ValueError(f"Could not open video file: {video_path}")

    fps = float(cap.get(cv2.CAP_PROP_FPS) or 24.0)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 640)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 360)

    duration_sec = round(total_frames / max(fps, 1.0), 2) if total_frames > 0 else 0.0
    frame_stride = max(1, int(round(fps / sample_fps)))

    snapshots: list[FrameSnapshot] = []
    prev_roi_gray: np.ndarray | None = None
    frame_idx = 0

    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if frame_idx % frame_stride == 0:
            # Normalize large 1080p/4K frames so CV metrics stay fast and bounded in RAM
            if frame.shape[1] > 960:
                frame = cv2.resize(frame, (960, int(frame.shape[0] * 960 / frame.shape[1])))
            t_sec = round(frame_idx / max(fps, 1.0), 2)
            (
                motion_flux,
                active_area,
                hsv_mean,
                hex_col,
                gloss_idx,
                tex_energy,
                roi_gray,
            ) = compute_frame_metrics(frame, prev_roi_gray)
            prev_roi_gray = roi_gray
            snapshots.append(
                FrameSnapshot(
                    timestamp_sec=t_sec,
                    frame_index=frame_idx,
                    motion_flux=motion_flux,
                    active_area_pct=active_area,
                    hsv_mean=hsv_mean,
                    hex_color=hex_col,
                    gloss_index=gloss_idx,
                    texture_energy=tex_energy,
                )
            )
        frame_idx += 1

    cap.release()
    if duration_sec <= 0 and snapshots:
        duration_sec = snapshots[-1].timestamp_sec

    wav_path = artifact_dir / "audio_16k.wav"
    audio_curve = extract_audio_energy_curve(video_path, wav_path)

    return VideoTimelineAnalysis(
        video_path=video_path,
        duration_sec=max(1.0, duration_sec),
        fps=fps,
        width=width,
        height=height,
        frame_samples=snapshots,
        audio_energy_curve=audio_curve,
    )


def _find_nearest_snapshot(samples: list[FrameSnapshot], target_sec: float) -> FrameSnapshot:
    return min(samples, key=lambda s: abs(s.timestamp_sec - target_sec))


def _annotate_keyframe(
    frame_bgr: np.ndarray,
    prev_frame_bgr: np.ndarray | None,
    cue_label: str,
    cv_metrics: CVMetrics,
    t_peak: float,
) -> np.ndarray:
    """Render CV motion ROI box, heatmap tint, and telemetry HUD onto keyframe."""
    canvas = frame_bgr.copy()
    h, w = canvas.shape[:2]
    _, (x1, y1, x2, y2) = _extract_pan_roi(canvas)

    # Highlight localized motion hotspots if previous frame is available
    if prev_frame_bgr is not None and prev_frame_bgr.shape == canvas.shape:
        diff = cv2.absdiff(
            cv2.cvtColor(canvas, cv2.COLOR_BGR2GRAY),
            cv2.cvtColor(prev_frame_bgr, cv2.COLOR_BGR2GRAY),
        )
        _, mask = cv2.threshold(diff, 22, 255, cv2.THRESH_BINARY)
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        big_contours = [c for c in contours if cv2.contourArea(c) > (w * h * 0.002)]
        if big_contours:
            overlay = canvas.copy()
            cv2.drawContours(overlay, big_contours, -1, (39, 107, 217), -1)  # saffron BGR
            cv2.addWeighted(overlay, 0.28, canvas, 0.72, 0, canvas)
            all_pts = np.vstack(big_contours)
            bx, by, bw, bh = cv2.boundingRect(all_pts)
            cv2.rectangle(canvas, (bx, by), (bx + bw, by + bh), (56, 168, 232), 2)
            cv2.putText(
                canvas,
                "GESTURE ROI",
                (bx, max(22, by - 8)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                (56, 168, 232),
                2,
                cv2.LINE_AA,
            )

    # Pan tracking frame border
    cv2.rectangle(canvas, (x1, y1), (x2, y2), (210, 230, 240), 1)

    # Bottom translucent telemetry ribbon
    ribbon_h = max(54, int(h * 0.14))
    ribbon = canvas.copy()
    cv2.rectangle(ribbon, (0, h - ribbon_h), (w, h), (22, 20, 18), -1)
    cv2.addWeighted(ribbon, 0.82, canvas, 0.18, 0, canvas)

    # Color swatch pill (Before -> Target)
    b_col = tuple(int(cv_metrics.hex_before.lstrip("#")[i : i + 2], 16) for i in (4, 2, 0))
    t_col = tuple(int(cv_metrics.hex_target.lstrip("#")[i : i + 2], 16) for i in (4, 2, 0))
    cv2.rectangle(canvas, (14, h - ribbon_h + 10), (42, h - 10), b_col, -1)
    cv2.rectangle(canvas, (48, h - ribbon_h + 10), (76, h - 10), t_col, -1)
    cv2.rectangle(canvas, (14, h - ribbon_h + 10), (42, h - 10), (245, 245, 245), 1)
    cv2.rectangle(canvas, (48, h - ribbon_h + 10), (76, h - 10), (245, 245, 245), 1)

    hud_line_1 = f"{cue_label[:38]}  @ {t_peak:.1f}s"
    hud_line_2 = (
        f"Motion {cv_metrics.motion_flux_peak:.1f}% | Area {cv_metrics.active_area_pct:.1f}% "
        f"| Gloss {cv_metrics.gloss_index_target:.1f} | {cv_metrics.hex_target}"
    )
    cv2.putText(
        canvas, hud_line_1, (90, h - ribbon_h + 24), cv2.FONT_HERSHEY_SIMPLEX, 0.54, (248, 244, 236), 1, cv2.LINE_AA
    )
    cv2.putText(
        canvas, hud_line_2, (90, h - 14), cv2.FONT_HERSHEY_SIMPLEX, 0.46, (232, 168, 56), 1, cv2.LINE_AA
    )
    return canvas


def extract_cue_window_evidence(
    analysis: VideoTimelineAnalysis,
    cue_id: str,
    cue_label: str,
    cue_type: str,
    speech_start: float,
    speech_end: float,
    artifact_dir: Path,
) -> tuple[float, str, CVMetrics, dict[str, Path]]:
    """
    Align a spoken vague cue with the actual CV peak inside [speech_start - 1.5, speech_end + 3.5].
    Returns (gesture_peak_sec, gesture_classification, CVMetrics, saved_frame_paths).
    """
    samples = analysis.frame_samples
    if not samples:
        raise ValueError("No video frames sampled")

    if cue_type == "quantity_gesture":
        win_start = max(0.0, speech_start - 0.2)
        win_end = min(analysis.duration_sec, speech_start + 2.0)
    else:
        win_start = max(0.0, speech_start - 0.8)
        win_end = min(analysis.duration_sec, speech_end + 2.6)
    window = [s for s in samples if win_start <= s.timestamp_sec <= win_end]
    if not window:
        window = [_find_nearest_snapshot(samples, (speech_start + speech_end) / 2.0)]

    before_snap = _find_nearest_snapshot(samples, max(0.0, speech_start - 0.6))

    if cue_type == "visual_doneness":
        # Score by combined gloss jump + hue/saturation shift + texture change
        def doneness_score(s: FrameSnapshot) -> float:
            gloss_jump = abs(s.gloss_index - before_snap.gloss_index)
            color_jump = abs(s.hsv_mean[0] - before_snap.hsv_mean[0]) * 0.4 + abs(
                s.hsv_mean[1] - before_snap.hsv_mean[1]
            ) * 0.5
            tex_jump = abs(s.texture_energy - before_snap.texture_energy) * 0.35
            return gloss_jump + color_jump + tex_jump + (s.timestamp_sec - win_start) * 0.3

        peak_snap = max(window, key=doneness_score)
        if peak_snap.gloss_index - before_snap.gloss_index >= 8.0:
            gesture_class = "ghee_separation_sheen"
        elif peak_snap.texture_energy > before_snap.texture_energy + 5.0:
            gesture_class = "simmer_reduction"
        else:
            gesture_class = "color_caramelization"
    else:
        # Quantity / timing gesture: find peak foreground motion flux
        peak_snap = max(window, key=lambda s: s.motion_flux * 0.7 + s.active_area_pct * 0.3)
        # Compute pour/gesture duration above 45% of peak
        thresh = max(1.5, peak_snap.motion_flux * 0.45)
        active_snaps = [s for s in window if s.motion_flux >= thresh]
        if len(active_snaps) >= 2:
            pour_dur = round(max(0.5, active_snaps[-1].timestamp_sec - active_snaps[0].timestamp_sec + 0.35), 2)
        else:
            pour_dur = 1.1

        if peak_snap.active_area_pct < 9.5 and pour_dur <= 1.8:
            gesture_class = "pinch_sprinkle"
        elif peak_snap.active_area_pct < 20.0 and pour_dur <= 3.0:
            gesture_class = "ladle_pour"
        elif cue_type == "timing_heat":
            gesture_class = "stir_fold"
        else:
            gesture_class = "cup_tip"

    if cue_type == "visual_doneness":
        pour_dur = round(max(1.2, peak_snap.timestamp_sec - before_snap.timestamp_sec), 2)

    cv_metrics = CVMetrics(
        motion_flux_peak=round(peak_snap.motion_flux, 2),
        active_area_pct=round(peak_snap.active_area_pct, 2),
        pour_duration_sec=pour_dur,
        hsv_before=before_snap.hsv_mean,
        hsv_target=peak_snap.hsv_mean,
        hex_before=before_snap.hex_color,
        hex_target=peak_snap.hex_color,
        gloss_index_before=before_snap.gloss_index,
        gloss_index_target=peak_snap.gloss_index,
        texture_energy_delta=round(peak_snap.texture_energy - before_snap.texture_energy, 2),
    )

    # Pass 2: Seek only to the 3 required keyframe indices (O(1) RAM regardless of video length)
    prev_idx = max(0, samples.index(peak_snap) - 1)
    prev_snap = samples[prev_idx] if prev_idx < len(samples) else before_snap

    def _load_frame(snap: FrameSnapshot) -> np.ndarray:
        cap = cv2.VideoCapture(str(analysis.video_path))
        cap.set(cv2.CAP_PROP_POS_FRAMES, snap.frame_index)
        ok, bgr = cap.read()
        if not ok:
            cap.set(cv2.CAP_PROP_POS_MSEC, snap.timestamp_sec * 1000.0)
            ok, bgr = cap.read()
        cap.release()
        if not ok or bgr is None:
            return np.zeros((360, 640, 3), dtype=np.uint8)
        if bgr.shape[1] > 960:
            bgr = cv2.resize(bgr, (960, int(bgr.shape[0] * 960 / bgr.shape[1])))
        return bgr

    before_bgr = _load_frame(before_snap)
    peak_bgr = _load_frame(peak_snap)
    prev_bgr = _load_frame(prev_snap) if prev_snap is not peak_snap else before_bgr

    annotated = _annotate_keyframe(
        peak_bgr,
        prev_bgr,
        cue_label,
        cv_metrics,
        peak_snap.timestamp_sec,
    )

    before_path = artifact_dir / f"{cue_id}_before.jpg"
    peak_path = artifact_dir / f"{cue_id}_peak.jpg"
    annotated_path = artifact_dir / f"{cue_id}_annotated.jpg"

    cv2.imwrite(str(before_path), before_bgr, [cv2.IMWRITE_JPEG_QUALITY, 88])
    cv2.imwrite(str(peak_path), peak_bgr, [cv2.IMWRITE_JPEG_QUALITY, 90])
    cv2.imwrite(str(annotated_path), annotated, [cv2.IMWRITE_JPEG_QUALITY, 92])

    return (
        round(peak_snap.timestamp_sec, 2),
        gesture_class,
        cv_metrics,
        {
            "before": before_path,
            "peak": peak_path,
            "annotated": annotated_path,
        },
    )


def compare_pan_image_to_checkpoint(
    image_bytes: bytes,
    checkpoint: DonenessCheckpoint,
    out_comparison_path: Path,
) -> dict[str, Any]:
    """Compare a user's live pan photo against Dadi's target visual doneness checkpoint."""
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    user_bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if user_bgr is None:
        raise ValueError("Uploaded pan photo could not be decoded as an image.")

    if user_bgr.shape[:2] != (540, 960):
        user_bgr = cv2.resize(user_bgr, (960, 540))
    _, _, user_hsv, user_hex, user_gloss, user_tex, _ = compute_frame_metrics(user_bgr, None)

    t_h, t_s, t_v = checkpoint.target_hsv
    u_h, u_s, u_v = user_hsv

    # Circular hue distance + saturation/value distance
    dh = min(abs(u_h - t_h), 360.0 - abs(u_h - t_h)) / 180.0 * 100.0
    ds = abs(u_s - t_s)
    dv = abs(u_v - t_v)
    color_delta = round(float(np.sqrt(dh**2 * 1.4 + ds**2 * 0.8 + dv**2 * 0.6)), 2)
    gloss_delta = round(user_gloss - checkpoint.target_gloss_index, 2)

    # Readiness scoring
    raw_penalty = color_delta * 0.72 + abs(gloss_delta) * 0.85
    readiness = round(max(12.0, min(99.0, 100.0 - raw_penalty)), 1)

    if u_v < t_v - 18 and u_s < t_s - 10 and gloss_delta < -10:
        verdict = "OVERCOOKED_RISK"
    elif readiness >= 78.0 and abs(gloss_delta) <= 14.0:
        verdict = "READY_FOR_NEXT_STEP"
    elif readiness >= 55.0 or (gloss_delta > -18.0 and color_delta < 36.0):
        verdict = "ALMOST_READY"
    else:
        verdict = "TOO_EARLY"

    # Side-by-side comparison visual card
    target_canvas = np.full((360, 420, 3), 245, dtype=np.uint8)
    u_thumb = cv2.resize(user_bgr, (420, 280))
    # Represent target swatch + target stats cleanly if local target image exists
    t_img_path = out_comparison_path.parent / Path(checkpoint.target_frame_url).name
    if t_img_path.exists():
        t_raw = cv2.imread(str(t_img_path))
        t_thumb = cv2.resize(t_raw, (420, 280)) if t_raw is not None else np.zeros((280, 420, 3), dtype=np.uint8)
    else:
        t_bgr = tuple(int(checkpoint.target_hex.lstrip("#")[i : i + 2], 16) for i in (4, 2, 0))
        t_thumb = np.full((280, 420, 3), t_bgr, dtype=np.uint8)

    u_panel = np.full((340, 420, 3), (28, 24, 20), dtype=np.uint8)
    t_panel = np.full((340, 420, 3), (28, 24, 20), dtype=np.uint8)
    u_panel[:280, :] = u_thumb
    t_panel[:280, :] = t_thumb

    cv2.putText(
        u_panel,
        f"YOUR PAN | {user_hex} | Gloss {user_gloss:.1f}",
        (14, 316),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.52,
        (248, 244, 236),
        1,
        cv2.LINE_AA,
    )
    cv2.putText(
        t_panel,
        f"DADI TARGET | {checkpoint.target_hex} | Gloss {checkpoint.target_gloss_index:.1f}",
        (14, 316),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.52,
        (232, 168, 56),
        1,
        cv2.LINE_AA,
    )
    combined = np.hstack([u_panel, t_panel])
    cv2.imwrite(str(out_comparison_path), combined, [cv2.IMWRITE_JPEG_QUALITY, 90])

    return {
        "user_hsv": user_hsv,
        "user_hex": user_hex,
        "user_gloss_index": user_gloss,
        "user_texture_energy": user_tex,
        "color_distance_delta": color_delta,
        "gloss_delta": gloss_delta,
        "readiness_score": readiness,
        "verdict": verdict,
    }
