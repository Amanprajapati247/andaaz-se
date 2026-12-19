from __future__ import annotations

import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .andaaz_parser import (
    build_segments_from_raw_transcript,
    build_word_timestamps,
    detect_cues_in_text,
)
from .aws_layer import aws_layer
from .config import ARTIFACTS_DIR, settings
from .cv_engine import (
    analyze_video_timeline,
    compare_pan_image_to_checkpoint,
    extract_cue_window_evidence,
)
from .models import (
    AWSTelemetrySnapshot,
    AndaazCue,
    CVMetrics,
    PanCheckResponse,
    RecipeDetail,
    StrandsTraceEvent,
    TranscriptSegment,
)
from .sample_generator import (
    SAMPLE_CATALOG,
    ensure_sample_video,
    generate_preset_pan_photo,
)
from .strands_agents import run_strands_coach_qa, run_strands_recipe_pipeline
from .transcriber import transcribe_video_audio


def _build_transcribe_json_schema(
    job_name: str, segments: list[TranscriptSegment]
) -> dict[str, Any]:
    """Produce standard Amazon Transcribe JSON output schema with word-level timestamps."""
    items: list[dict[str, Any]] = []
    for seg in segments:
        for w in seg.words:
            items.append(
                {
                    "start_time": f"{w.start_sec:.2f}",
                    "end_time": f"{w.end_sec:.2f}",
                    "alternatives": [
                        {"confidence": f"{w.confidence:.2f}", "content": w.word}
                    ],
                    "type": "pronunciation",
                }
            )
    return {
        "jobName": job_name,
        "accountId": "000000000000",
        "status": "COMPLETED",
        "results": {
            "transcripts": [
                {"transcript": " ".join(seg.text for seg in segments)}
            ],
            "items": items[:120],
        },
    }


def process_recipe_video(
    *,
    recipe_id: str,
    video_path: Path,
    title: str,
    subtitle: str,
    narrator: str,
    servings: int,
    raw_transcript: str | None = None,
    preset_meta: dict[str, Any] | None = None,
) -> RecipeDetail:
    """Run the complete S3 -> Transcribe -> OpenCV -> AWS Strands -> DynamoDB pipeline."""
    timings: dict[str, float] = {}
    artifact_dir = ARTIFACTS_DIR / recipe_id
    artifact_dir.mkdir(parents=True, exist_ok=True)

    # 1. Upload source video to Amazon S3 via boto3
    t0 = time.perf_counter()
    ext = video_path.suffix.lower() or ".mp4"
    content_type = "video/webm" if ext == ".webm" else "video/mp4"
    video_s3_key = f"recipes/{recipe_id}/source{ext}"
    video_bytes = video_path.read_bytes()
    video_s3_obj = aws_layer.upload_bytes(video_s3_key, video_bytes, content_type)
    timings["s3_upload_ms"] = round((time.perf_counter() - t0) * 1000, 1)

    # 2. Run OpenCV + FFmpeg timeline analysis
    t1 = time.perf_counter()
    timeline = analyze_video_timeline(video_path, artifact_dir, sample_fps=4.0)
    timings["cv_timeline_scan_ms"] = round((time.perf_counter() - t1) * 1000, 1)

    # 3. Build Transcript Segments (from preset or user commentary)
    t2 = time.perf_counter()
    if preset_meta and preset_meta.get("segments"):
        segments: list[TranscriptSegment] = []
        for s in preset_meta["segments"]:
            cues_in_seg = detect_cues_in_text(s["text"])
            words = build_word_timestamps(
                s["text"],
                float(s["start_sec"]),
                float(s["end_sec"]),
                [c["phrase"] for c in cues_in_seg],
            )
            segments.append(
                TranscriptSegment(
                    segment_id=s["segment_id"],
                    start_sec=float(s["start_sec"]),
                    end_sec=float(s["end_sec"]),
                    text=s["text"],
                    speaker=narrator,
                    has_andaaz_cue=len(cues_in_seg) > 0,
                    cue_ids=[],
                    words=words,
                )
            )
    else:
        whisper_segments = []
        if not (raw_transcript or "").strip():
            whisper_segments = transcribe_video_audio(
                artifact_dir / "audio_16k.wav", speaker=narrator
            )
        if whisper_segments:
            segments = whisper_segments
        else:
            segments = build_segments_from_raw_transcript(
                raw_transcript or "", timeline.duration_sec, speaker=narrator
            )

    # Trigger Amazon Transcribe & upload word-timestamp JSON to S3
    transcribe_payload = _build_transcribe_json_schema(f"andaaz-se-{recipe_id}", segments)
    job_name, job_status, _ = aws_layer.record_transcribe_job(
        recipe_id, video_s3_obj.uri, transcribe_payload
    )
    timings["transcribe_ms"] = round((time.perf_counter() - t2) * 1000, 1)

    # 4. Extract Dense CV Gesture Evidence for every spoken Andaaz cue
    t3 = time.perf_counter()
    extracted_cues: list[AndaazCue] = []
    cue_counter = 1

    for seg in segments:
        detected = detect_cues_in_text(seg.text)
        seg_duration = max(0.5, seg.end_sec - seg.start_sec)
        for idx, match in enumerate(detected):
            cue_id = f"cue-{cue_counter:02d}"
            cue_counter += 1
            seg.cue_ids.append(cue_id)

            # Estimate exact spoken word span inside segment
            char_ratio = int(match["start_char"]) / max(1, len(seg.text))
            speech_start = round(seg.start_sec + seg_duration * char_ratio, 2)
            speech_end = round(min(seg.end_sec, speech_start + 1.4), 2)

            peak_sec, gesture_class, cv_metrics, frame_paths = extract_cue_window_evidence(
                timeline,
                cue_id=cue_id,
                cue_label=match["phrase"],
                cue_type=match["cue_type"],
                speech_start=speech_start,
                speech_end=speech_end,
                artifact_dir=artifact_dir,
            )

            # Upload extracted keyframes to S3 so /media serves directly from S3
            s3_keys: dict[str, str] = {}
            for kind, local_p in frame_paths.items():
                k = f"recipes/{recipe_id}/keyframes/{local_p.name}"
                aws_layer.upload_bytes(k, local_p.read_bytes(), "image/jpeg")
                s3_keys[kind] = k

            extracted_cues.append(
                AndaazCue(
                    cue_id=cue_id,
                    spoken_phrase=match["phrase"],
                    cue_type=match["cue_type"],  # type: ignore[arg-type]
                    speech_start_sec=speech_start,
                    speech_end_sec=speech_end,
                    gesture_peak_sec=peak_sec,
                    alignment_offset_sec=round(peak_sec - speech_start, 2),
                    gesture_classification=gesture_class,
                    cv_signals=cv_metrics,
                    decoded_measurement=match["default_metric"],
                    confidence=0.88,
                    reasoning="Pending Strands CueAlignmentAgent calibration.",
                    keyframe_before_url=f"/media/{s3_keys['before']}",
                    keyframe_peak_url=f"/media/{s3_keys['peak']}",
                    keyframe_annotated_url=f"/media/{s3_keys['annotated']}",
                    s3_keyframe_uri=f"s3://{settings.s3_bucket_name}/{s3_keys['annotated']}",
                )
            )

    timings["cv_cue_alignment_ms"] = round((time.perf_counter() - t3) * 1000, 1)

    # 5. Orchestrate 3 AWS Strands Agents
    t4 = time.perf_counter()
    servings_val = int(preset_meta["servings"]) if preset_meta else servings
    (
        calibrated_cues,
        checkpoints,
        steps,
        ingredients,
        strands_traces,
        provider_label,
    ) = run_strands_recipe_pipeline(
        recipe_id=recipe_id,
        title=title,
        narrator=narrator,
        cues=extracted_cues,
        segments=segments,
        duration_sec=timeline.duration_sec,
        servings=servings_val,
        recipe_preset_meta=preset_meta,
    )
    timings["strands_agents_ms"] = round((time.perf_counter() - t4) * 1000, 1)

    s3_objects = aws_layer.list_objects_for_recipe(recipe_id)
    now_iso = datetime.now(timezone.utc).isoformat()

    total_time = (
        int(preset_meta["total_time_min"])
        if preset_meta
        else max(10, int(round(sum(s.duration_min for s in steps))))
    )

    sample_json_preview = {
        "jobName": transcribe_payload["jobName"],
        "status": transcribe_payload["status"],
        "results": {
            "transcripts": transcribe_payload["results"]["transcripts"],
            "items_preview": transcribe_payload["results"]["items"][:6],
        },
    }

    telemetry = AWSTelemetrySnapshot(
        aws_mode=aws_layer.mode_label,
        region=settings.aws_region,
        s3_bucket=settings.s3_bucket_name,
        dynamodb_table=settings.dynamodb_table_name,
        s3_objects=s3_objects,
        transcribe_job_name=job_name,
        transcribe_status=job_status,
        transcribe_sample_json=sample_json_preview,
        dynamodb_item_preview={},
        strands_provider=provider_label,
        strands_agent_traces=strands_traces,
        pipeline_timing_ms=timings,
    )

    recipe = RecipeDetail(
        recipe_id=recipe_id,
        title=title,
        subtitle=subtitle,
        narrator=narrator,
        language_mix=(preset_meta or {}).get("language_mix", "Hinglish (hi-IN / en-IN)"),
        servings=servings_val,
        total_time_min=total_time,
        difficulty_for_beginners=(preset_meta or {}).get(
            "difficulty_for_beginners", "Beginner-Friendly (Decoded)"
        ),
        duration_sec=timeline.duration_sec,
        video_url=f"/media/{video_s3_key}",
        source_s3_uri=video_s3_obj.uri,
        transcript_segments=segments,
        andaaz_cues=calibrated_cues,
        doneness_checkpoints=checkpoints,
        steps=steps,
        ingredients=ingredients,
        aws_telemetry=telemetry,
        created_at=now_iso,
    )

    ddb_preview = aws_layer.save_recipe(recipe)
    recipe.aws_telemetry.dynamodb_item_preview = ddb_preview
    aws_layer.save_recipe(recipe)
    return recipe


def run_sample_recipe(sample_id: str) -> RecipeDetail:
    """Analyze (or load from DynamoDB) one of the built-in Hinglish sample recipes."""
    existing = aws_layer.get_recipe(sample_id)
    if existing is not None:
        return existing

    if sample_id not in SAMPLE_CATALOG:
        raise KeyError(f"Unknown sample_id: {sample_id}")

    meta = SAMPLE_CATALOG[sample_id]
    video_path = ensure_sample_video(sample_id)
    return process_recipe_video(
        recipe_id=sample_id,
        video_path=video_path,
        title=meta["title"],
        subtitle=meta["subtitle"],
        narrator=meta["narrator"],
        servings=meta["servings"],
        preset_meta=meta,
    )


def run_user_upload(
    *,
    filename: str,
    file_bytes: bytes,
    title: str,
    narrator: str,
    servings: int,
    transcript_text: str,
) -> RecipeDetail:
    recipe_id = f"custom-{uuid.uuid4().hex[:8]}"
    artifact_dir = ARTIFACTS_DIR / recipe_id
    artifact_dir.mkdir(parents=True, exist_ok=True)
    ext = Path(filename).suffix.lower() or ".mp4"
    video_path = artifact_dir / f"upload{ext}"
    video_path.write_bytes(file_bytes)

    return process_recipe_video(
        recipe_id=recipe_id,
        video_path=video_path,
        title=title.strip() or "Custom Kitchen Video",
        subtitle=f"Uploaded cooking video decoded into exact metrics & checkpoints ({filename})",
        narrator=narrator.strip() or "Home Cook",
        servings=max(1, servings),
        raw_transcript=transcript_text,
        preset_meta=None,
    )


def run_pan_check(
    *,
    recipe_id: str,
    checkpoint_id: str,
    image_bytes: bytes | None = None,
    preset_stage: str | None = None,
) -> PanCheckResponse:
    recipe = aws_layer.get_recipe(recipe_id)
    if recipe is None:
        raise KeyError(f"Recipe not found: {recipe_id}")

    cp = next(
        (c for c in recipe.doneness_checkpoints if c.checkpoint_id == checkpoint_id),
        recipe.doneness_checkpoints[0] if recipe.doneness_checkpoints else None,
    )
    if cp is None:
        raise ValueError("This recipe has no visual doneness checkpoints.")

    if image_bytes is None:
        stage = (preset_stage or "target").lower()
        if stage == "target":
            t_key = cp.target_frame_url.lstrip("/").replace("media/", "", 1)
            image_bytes, _ = aws_layer.get_bytes(t_key)
        elif stage == "early":
            b_key = cp.before_frame_url.lstrip("/").replace("media/", "", 1)
            image_bytes, _ = aws_layer.get_bytes(b_key)
        elif recipe_id in SAMPLE_CATALOG:
            image_bytes = generate_preset_pan_photo(recipe_id, stage)
        else:
            b_key = cp.before_frame_url.lstrip("/").replace("media/", "", 1)
            t_key = cp.target_frame_url.lstrip("/").replace("media/", "", 1)
            b_raw, _ = aws_layer.get_bytes(b_key)
            t_raw, _ = aws_layer.get_bytes(t_key)
            import cv2, numpy as np
            b_img = cv2.imdecode(np.frombuffer(b_raw, np.uint8), cv2.IMREAD_COLOR)
            t_img = cv2.imdecode(np.frombuffer(t_raw, np.uint8), cv2.IMREAD_COLOR)
            mid = cv2.addWeighted(b_img, 0.55, t_img, 0.45, 0)
            _, buf = cv2.imencode(".jpg", mid)
            image_bytes = buf.tobytes()

    artifact_dir = ARTIFACTS_DIR / recipe_id
    artifact_dir.mkdir(parents=True, exist_ok=True)
    comp_name = f"pancheck_{uuid.uuid4().hex[:6]}.jpg"
    comp_path = artifact_dir / comp_name

    # Ensure target image is available locally for side-by-side comparison rendering
    target_filename = Path(cp.target_frame_url).name
    local_target = artifact_dir / target_filename
    if not local_target.exists():
        try:
            key = cp.target_frame_url.lstrip("/").replace("media/", "", 1)
            raw_t, _ = aws_layer.get_bytes(key)
            local_target.write_bytes(raw_t)
        except Exception:
            pass

    t0 = time.perf_counter()
    metrics = compare_pan_image_to_checkpoint(image_bytes, cp, comp_path)
    s3_key = f"recipes/{recipe_id}/panchecks/{comp_name}"
    aws_layer.upload_bytes(s3_key, comp_path.read_bytes(), "image/jpeg")

    verdict = metrics["verdict"]
    if verdict == "READY_FOR_NEXT_STEP":
        headline = "Ready! Your pan matches Dadi's target sheen."
        tip = f"Color ({metrics['user_hex']}) and gloss ({metrics['user_gloss_index']:.1f}) align with Dadi's checkpoint. Proceed to the next step now!"
    elif verdict == "ALMOST_READY":
        headline = "Almost there — give it 2–3 more minutes!"
        tip = f"Your pan gloss is {metrics['user_gloss_index']:.1f} vs Dadi's target {cp.target_gloss_index:.1f}. Keep stirring gently on Medium-Low until fat beads along the edges."
    elif verdict == "OVERCOOKED_RISK":
        headline = "Lower heat immediately — browning fast!"
        tip = "Pan looks darker than Dadi's target swatch. Reduce to Low flame, stir vigorously, and move promptly to the next ingredient."
    else:
        headline = "Too early — keep cooking off the raw moisture."
        tip = f"Color delta is Δ{metrics['color_distance_delta']:.1f} and gloss is still {metrics['user_gloss_index']:.1f} (target {cp.target_gloss_index:.1f}). Wait for steam to subside before moving forward."

    trace = StrandsTraceEvent(
        agent_name="VisualDonenessAgent",
        tool_name="compare_live_pan_frame",
        tool_input={"checkpoint_id": cp.checkpoint_id, "preset_stage": preset_stage or "uploaded_photo"},
        tool_output={"verdict": verdict, "readiness_score": metrics["readiness_score"]},
        duration_ms=round((time.perf_counter() - t0) * 1000, 2),
    )

    return PanCheckResponse(
        checkpoint_id=cp.checkpoint_id,
        checkpoint_title=cp.title,
        readiness_score=metrics["readiness_score"],
        verdict=verdict,
        headline=headline,
        coaching_tip=tip,
        color_distance_delta=metrics["color_distance_delta"],
        gloss_delta=metrics["gloss_delta"],
        user_hex=metrics["user_hex"],
        target_hex=cp.target_hex,
        user_gloss_index=metrics["user_gloss_index"],
        target_gloss_index=cp.target_gloss_index,
        comparison_overlay_url=f"/media/{s3_key}",
        strands_trace=[trace],
    )


def run_coach_question(
    *, recipe_id: str, question: str, current_video_sec: float, active_step: int
) -> tuple[str, str | None, float | None, list[StrandsTraceEvent]]:
    recipe = aws_layer.get_recipe(recipe_id)
    if recipe is None:
        raise KeyError(f"Recipe not found: {recipe_id}")
    return run_strands_coach_qa(
        recipe=recipe,
        question=question,
        current_video_sec=current_video_sec,
        active_step=active_step,
    )
