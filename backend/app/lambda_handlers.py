from __future__ import annotations

import base64
import json
import os
from pathlib import Path
from typing import Any

from .aws_layer import aws_layer
from .config import ARTIFACTS_DIR
from .models import JobStatusResponse
from .pipeline import (
    process_recipe_video,
    run_coach_question,
    run_pan_check,
    run_sample_recipe,
)


def _json_response(status: int, body: Any) -> dict[str, Any]:
    origin = os.getenv("ALLOWED_ORIGINS", "*").split(",")[0].strip()
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": origin,
        },
        "body": json.dumps(body),
    }


def analyze_recipe_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """AWS Lambda HTTP API handler mapped in infra/template.yaml."""
    aws_layer.ensure_initialized()
    route_key = event.get("routeKey", "")
    path_params = event.get("pathParameters") or {}
    headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    owner_id = f"sess:{headers['x-session-id']}" if headers.get("x-session-id") else "anon"

    if route_key == "GET /api/recipes":
        return _json_response(
            200, [r.model_dump() for r in aws_layer.list_recipes(caller_owner_id=owner_id)]
        )

    if route_key.startswith("GET /api/recipes/{"):
        recipe_id = path_params.get("recipe_id", "dadi-gajar-halwa")
        recipe = aws_layer.get_recipe(recipe_id)
        if recipe is None:
            return _json_response(404, {"detail": "Recipe not found"})
        return _json_response(200, aws_layer.with_public_media_urls(recipe).model_dump())

    if route_key.startswith("DELETE /api/recipes/{"):
        recipe_id = path_params.get("recipe_id", "")
        try:
            ok = aws_layer.delete_recipe(recipe_id, caller_owner_id=owner_id)
        except PermissionError as exc:
            return _json_response(403, {"detail": str(exc)})
        return _json_response(200 if ok else 404, {"deleted": ok, "recipe_id": recipe_id})

    if route_key == "GET /api/jobs/{job_id}":
        job = aws_layer.get_job(path_params.get("job_id", ""))
        if job is None:
            return _json_response(404, {"detail": "Job not found"})
        return _json_response(200, job.model_dump())

    if route_key == "POST /api/recipes/{recipe_id}/ask":
        recipe_id = path_params.get("recipe_id", "dadi-gajar-halwa")
        body = json.loads(event.get("body") or "{}")
        ans, cid, jsec, traces = run_coach_question(
            recipe_id=recipe_id,
            question=body.get("question", ""),
            current_video_sec=float(body.get("current_video_sec", 0.0)),
            active_step=int(body.get("active_step", 1)),
        )
        return _json_response(
            200,
            {
                "answer": ans,
                "referenced_cue_id": cid,
                "jump_to_sec": jsec,
                "strands_trace": [t.model_dump() for t in traces],
            },
        )

    recipe_id = path_params.get("recipe_id", "dadi-gajar-halwa")
    detail = run_sample_recipe(recipe_id)
    return _json_response(200, detail.model_dump())


def sqs_worker_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """Async SQS worker Lambda for processing direct-to-S3 video uploads without 30s timeouts."""
    aws_layer.ensure_initialized()
    processed = 0
    for record in event.get("Records", []):
        msg = json.loads(record.get("body") or "{}")
        job_id = msg["job_id"]
        recipe_id = msg["recipe_id"]
        s3_key = msg["s3_key"]
        try:
            raw_vid, _ = aws_layer.get_bytes(s3_key)
            ext = Path(s3_key).suffix.lower() or ".mp4"
            artifact_dir = ARTIFACTS_DIR / recipe_id
            artifact_dir.mkdir(parents=True, exist_ok=True)
            local_vid = artifact_dir / f"source{ext}"
            local_vid.write_bytes(raw_vid)
            process_recipe_video(
                recipe_id=recipe_id,
                video_path=local_vid,
                title=msg.get("title", "Custom Kitchen Video"),
                subtitle="Decoded from S3 kitchen upload",
                narrator=msg.get("narrator", "Home Cook"),
                servings=int(msg.get("servings", 4)),
                raw_transcript=msg.get("transcript_text", ""),
                owner_id=msg.get("owner_id", "anon"),
                is_sample=False,
                skip_s3_video_upload=True,
            )
            aws_layer.save_job(
                JobStatusResponse(
                    job_id=job_id,
                    recipe_id=recipe_id,
                    status="COMPLETED",
                    progress_pct=100,
                    stage_label="Recipe ready!",
                )
            )
            processed += 1
        except Exception as exc:
            aws_layer.save_job(
                JobStatusResponse(
                    job_id=job_id,
                    recipe_id=recipe_id,
                    status="FAILED",
                    progress_pct=100,
                    stage_label="Analysis failed",
                    error=str(exc),
                )
            )
    return {"processed": processed}


def check_my_pan_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """AWS Lambda handler for live Check-My-Pan visual comparison."""
    aws_layer.ensure_initialized()
    path_params = event.get("pathParameters") or {}
    recipe_id = path_params.get("recipe_id", "dadi-gajar-halwa")
    raw_body = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        raw_body = base64.b64decode(raw_body).decode("utf-8")
    payload = json.loads(raw_body)
    image_b64 = payload.get("image_base64")
    image_bytes = base64.b64decode(image_b64) if image_b64 else None
    result = run_pan_check(
        recipe_id=recipe_id,
        checkpoint_id=payload.get("checkpoint_id", "cp-01"),
        image_bytes=image_bytes,
        preset_stage=payload.get("preset_stage", "target"),
    )
    return _json_response(200, result.model_dump())
