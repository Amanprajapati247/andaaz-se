from __future__ import annotations

import logging
import os
import re
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .aws_layer import aws_layer
from .config import settings
from .models import (
    AskCoachRequest,
    AskCoachResponse,
    AsyncAnalyzeStartRequest,
    JobStatusResponse,
    PanCheckResponse,
    PresignUploadRequest,
    PresignUploadResponse,
    RecipeDetail,
    RecipeSummary,
)
from .pipeline import (
    run_coach_question,
    run_pan_check,
    run_sample_recipe,
    run_user_upload,
    start_async_upload_job,
)
from .sample_generator import SAMPLE_CATALOG
from .security import (
    ALLOWED_IMAGE_EXTENSIONS,
    ALLOWED_VIDEO_EXTENSIONS,
    get_caller_owner_id,
    get_client_ip,
    rate_limiter,
    read_validated_upload,
    validate_safe_media_key,
)

logger = logging.getLogger("andaaz_se")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    aws_layer.ensure_initialized()
    if os.getenv("ANDAAZ_PRELOAD_SAMPLE", "1") == "1":
        try:
            run_sample_recipe("dadi-gajar-halwa")
        except Exception:
            logger.exception("Failed to preload sample recipe")
    yield


app = FastAPI(
    title="Andaaz Se API",
    description="Multimodal Winter Recipe & Kitchen Copilot powered by AWS Strands Agents, S3, Transcribe & DynamoDB",
    version="1.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Session-Id"],
)


def _enforce_rate(request: Request, scope: str, limit: int, window_sec: int) -> None:
    if settings.rate_limit_enabled:
        ip = get_client_ip(request)
        rate_limiter.check(f"{scope}:{ip}", limit=limit, window_sec=window_sec)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "aws_mode": aws_layer.mode_label,
        "service": "andaaz-se",
    }


@app.get("/api/samples")
def list_samples() -> list[dict[str, str]]:
    return [
        {
            "sample_id": sid,
            "title": meta["title"],
            "subtitle": meta["subtitle"],
            "narrator": meta["narrator"],
        }
        for sid, meta in SAMPLE_CATALOG.items()
    ]


@app.get("/api/recipes", response_model=list[RecipeSummary])
def get_recipes(request: Request) -> list[RecipeSummary]:
    owner_id = get_caller_owner_id(request)
    return aws_layer.list_recipes(caller_owner_id=owner_id)


@app.get("/api/recipes/{recipe_id}", response_model=RecipeDetail)
def get_recipe_detail(recipe_id: str) -> RecipeDetail:
    recipe = aws_layer.get_recipe(recipe_id)
    if recipe is None:
        if recipe_id in SAMPLE_CATALOG:
            return run_sample_recipe(recipe_id)
        raise HTTPException(status_code=404, detail=f"Recipe '{recipe_id}' not found")
    return aws_layer.with_public_media_urls(recipe)


@app.delete("/api/recipes/{recipe_id}")
def delete_recipe_endpoint(recipe_id: str, request: Request) -> dict[str, str]:
    owner_id = get_caller_owner_id(request)
    try:
        deleted = aws_layer.delete_recipe(recipe_id, caller_owner_id=owner_id)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Recipe '{recipe_id}' not found")
    return {"status": "deleted", "recipe_id": recipe_id}


@app.post("/api/samples/{sample_id}/analyze", response_model=RecipeDetail)
def analyze_sample(sample_id: str) -> RecipeDetail:
    if sample_id not in SAMPLE_CATALOG:
        raise HTTPException(status_code=404, detail=f"Sample '{sample_id}' not found")
    return run_sample_recipe(sample_id)


@app.post("/api/uploads/presign", response_model=PresignUploadResponse)
def presign_upload(body: PresignUploadRequest, request: Request) -> PresignUploadResponse:
    """Issue a direct S3 Presigned PUT URL in cloud mode, or local fallback in Moto mode."""
    _enforce_rate(request, "upload", limit=12, window_sec=3600)
    ext = Path(body.filename).suffix.lower()
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported video format '{ext or 'unknown'}'.",
        )
    if body.file_size_bytes <= 0 or body.file_size_bytes > settings.max_video_bytes:
        max_mb = settings.max_video_bytes // (1024 * 1024)
        raise HTTPException(
            status_code=413,
            detail=f"Video exceeds the {max_mb} MB size limit.",
        )
    recipe_id = f"custom-{uuid.uuid4().hex[:8]}"
    s3_key = f"recipes/{recipe_id}/source{ext}"
    if aws_layer.is_cloud_aws:
        url = aws_layer.create_presigned_put_url(s3_key, body.content_type)
        return PresignUploadResponse(
            recipe_id=recipe_id, s3_key=s3_key, upload_url=url, method="PUT"
        )
    return PresignUploadResponse(
        recipe_id=recipe_id,
        s3_key=s3_key,
        upload_url="/api/recipes/analyze-async",
        method="POST_FALLBACK",
    )


@app.post("/api/recipes/analyze", response_model=RecipeDetail)
async def analyze_uploaded_recipe(
    request: Request,
    video: UploadFile = File(...),
    title: str = Form("Homemade Winter Recipe"),
    narrator: str = Form("Home Cook"),
    servings: int = Form(4),
    transcript_text: str = Form(""),
) -> RecipeDetail:
    _enforce_rate(request, "upload", limit=12, window_sec=3600)
    filename, raw_bytes = await read_validated_upload(
        video,
        max_bytes=settings.max_video_bytes,
        allowed_extensions=ALLOWED_VIDEO_EXTENSIONS,
        expected_mime_prefix="video/",
        label="video",
    )
    owner_id = get_caller_owner_id(request)
    return run_user_upload(
        filename=filename,
        file_bytes=raw_bytes,
        title=title,
        narrator=narrator,
        servings=servings,
        transcript_text=transcript_text,
        owner_id=owner_id,
    )


@app.post("/api/recipes/analyze-async", response_model=JobStatusResponse)
async def analyze_uploaded_recipe_async(
    request: Request,
    video: Optional[UploadFile] = File(None),
    recipe_id: Optional[str] = Form(None),
    s3_key: Optional[str] = Form(None),
    title: str = Form("Homemade Winter Recipe"),
    narrator: str = Form("Home Cook"),
    servings: int = Form(4),
    transcript_text: str = Form(""),
) -> JobStatusResponse:
    _enforce_rate(request, "upload", limit=12, window_sec=3600)
    owner_id = get_caller_owner_id(request)
    filename = "upload.mp4"
    raw_bytes: bytes | None = None
    if video is not None:
        filename, raw_bytes = await read_validated_upload(
            video,
            max_bytes=settings.max_video_bytes,
            allowed_extensions=ALLOWED_VIDEO_EXTENSIONS,
            expected_mime_prefix="video/",
            label="video",
        )
    elif s3_key:
        validate_safe_media_key(s3_key)
    else:
        raise HTTPException(status_code=400, detail="Provide either a video file or S3 key.")

    return start_async_upload_job(
        filename=filename,
        file_bytes=raw_bytes,
        s3_key=s3_key,
        recipe_id=recipe_id,
        title=title,
        narrator=narrator,
        servings=servings,
        transcript_text=transcript_text,
        owner_id=owner_id,
    )


@app.post("/api/jobs/analyze-s3", response_model=JobStatusResponse)
def analyze_s3_recipe_async(
    body: AsyncAnalyzeStartRequest, request: Request
) -> JobStatusResponse:
    _enforce_rate(request, "upload", limit=12, window_sec=3600)
    if not body.s3_key:
        raise HTTPException(status_code=400, detail="s3_key is required.")
    safe_key = validate_safe_media_key(body.s3_key)
    owner_id = get_caller_owner_id(request)
    return start_async_upload_job(
        filename=Path(safe_key).name,
        file_bytes=None,
        s3_key=safe_key,
        recipe_id=body.recipe_id,
        title=body.title,
        narrator=body.narrator,
        servings=body.servings,
        transcript_text=body.transcript_text,
        owner_id=owner_id,
    )


@app.get("/api/jobs/{job_id}", response_model=JobStatusResponse)
def get_job_status(job_id: str) -> JobStatusResponse:
    job = aws_layer.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.post("/api/recipes/{recipe_id}/check-pan", response_model=PanCheckResponse)
async def check_pan_endpoint(
    recipe_id: str,
    request: Request,
    checkpoint_id: str = Form("cp-01"),
    preset_stage: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
) -> PanCheckResponse:
    _enforce_rate(request, "check_pan", limit=30, window_sec=60)
    img_bytes: bytes | None = None
    if image is not None and image.filename:
        _, img_bytes = await read_validated_upload(
            image,
            max_bytes=settings.max_image_bytes,
            allowed_extensions=ALLOWED_IMAGE_EXTENSIONS,
            expected_mime_prefix="image/",
            label="image",
        )
    try:
        return run_pan_check(
            recipe_id=recipe_id,
            checkpoint_id=checkpoint_id,
            image_bytes=img_bytes,
            preset_stage=preset_stage,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/recipes/{recipe_id}/ask", response_model=AskCoachResponse)
def ask_coach_endpoint(
    recipe_id: str, body: AskCoachRequest, request: Request
) -> AskCoachResponse:
    _enforce_rate(request, "ask", limit=60, window_sec=60)
    try:
        answer, cue_id, jump_sec, traces = run_coach_question(
            recipe_id=recipe_id,
            question=body.question,
            current_video_sec=body.current_video_sec,
            active_step=body.active_step,
        )
        return AskCoachResponse(
            answer=answer,
            referenced_cue_id=cue_id,
            jump_to_sec=jump_sec,
            strands_trace=traces,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/media/{s3_key:path}")
def serve_s3_media(s3_key: str, request: Request) -> Response:
    """Stream validated recipe media objects stored in Amazon S3 (with HTTP 206 Range)."""
    safe_key = validate_safe_media_key(s3_key)
    try:
        data, content_type = aws_layer.get_bytes(safe_key)
    except Exception as exc:
        raise HTTPException(status_code=404, detail="Media object not found.") from exc

    total_len = len(data)
    range_header = request.headers.get("range")
    if range_header:
        match = re.match(r"bytes=(\d+)-(\d*)", range_header.strip())
        if match:
            start = int(match.group(1))
            end = int(match.group(2)) if match.group(2) else total_len - 1
            start = max(0, min(start, total_len - 1))
            end = max(start, min(end, total_len - 1))
            chunk = data[start : end + 1]
            return Response(
                content=chunk,
                status_code=206,
                media_type=content_type,
                headers={
                    "Content-Range": f"bytes {start}-{end}/{total_len}",
                    "Accept-Ranges": "bytes",
                    "Content-Length": str(len(chunk)),
                },
            )

    return Response(
        content=data,
        status_code=200,
        media_type=content_type,
        headers={
            "Accept-Ranges": "bytes",
            "Content-Length": str(total_len),
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(_req: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled server error: %s", exc)
    return JSONResponse(status_code=500, content={"detail": "Internal server error."})
