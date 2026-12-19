from __future__ import annotations

import os
import re
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .aws_layer import aws_layer
from .models import (
    AskCoachRequest,
    AskCoachResponse,
    PanCheckResponse,
    RecipeDetail,
    RecipeSummary,
)
from .pipeline import (
    run_coach_question,
    run_pan_check,
    run_sample_recipe,
    run_user_upload,
)
from .sample_generator import SAMPLE_CATALOG


@asynccontextmanager
async def lifespan(_app: FastAPI):
    aws_layer.ensure_initialized()
    # Pre-seed the hero demo recipe on startup unless disabled (e.g. fast unit tests)
    if os.getenv("ANDAAZ_PRELOAD_SAMPLE", "1") == "1":
        try:
            run_sample_recipe("dadi-gajar-halwa")
        except Exception:
            pass
    yield


app = FastAPI(
    title="Andaaz Se API",
    description="Multimodal Winter Recipe & Kitchen Copilot powered by AWS Strands Agents, S3, Transcribe & DynamoDB",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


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
def get_recipes() -> list[RecipeSummary]:
    return aws_layer.list_recipes()


@app.get("/api/recipes/{recipe_id}", response_model=RecipeDetail)
def get_recipe_detail(recipe_id: str) -> RecipeDetail:
    recipe = aws_layer.get_recipe(recipe_id)
    if recipe is None:
        if recipe_id in SAMPLE_CATALOG:
            return run_sample_recipe(recipe_id)
        raise HTTPException(status_code=404, detail=f"Recipe '{recipe_id}' not found")
    return recipe


@app.post("/api/samples/{sample_id}/analyze", response_model=RecipeDetail)
def analyze_sample(sample_id: str) -> RecipeDetail:
    if sample_id not in SAMPLE_CATALOG:
        raise HTTPException(status_code=404, detail=f"Sample '{sample_id}' not found")
    return run_sample_recipe(sample_id)


@app.post("/api/recipes/analyze", response_model=RecipeDetail)
async def analyze_uploaded_recipe(
    video: UploadFile = File(...),
    title: str = Form("Homemade Winter Recipe"),
    narrator: str = Form("Home Cook"),
    servings: int = Form(4),
    transcript_text: str = Form(""),
) -> RecipeDetail:
    raw_bytes = await video.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded video file is empty.")
    return run_user_upload(
        filename=video.filename or "kitchen_video.mp4",
        file_bytes=raw_bytes,
        title=title,
        narrator=narrator,
        servings=servings,
        transcript_text=transcript_text,
    )


@app.post("/api/recipes/{recipe_id}/check-pan", response_model=PanCheckResponse)
async def check_pan_endpoint(
    recipe_id: str,
    checkpoint_id: str = Form("cp-01"),
    preset_stage: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
) -> PanCheckResponse:
    img_bytes: bytes | None = None
    if image is not None:
        img_bytes = await image.read()
        if not img_bytes:
            img_bytes = None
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
def ask_coach_endpoint(recipe_id: str, body: AskCoachRequest) -> AskCoachResponse:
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
    """Stream objects stored in Amazon S3 (with HTTP 206 Range support for video seeking)."""
    try:
        data, content_type = aws_layer.get_bytes(s3_key)
    except Exception as exc:
        raise HTTPException(status_code=404, detail=f"S3 object not found: {s3_key}") from exc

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
    return JSONResponse(status_code=500, content={"detail": str(exc)})
