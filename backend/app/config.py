from __future__ import annotations

import os
from pathlib import Path
from pydantic import BaseModel


BASE_DIR = Path(__file__).resolve().parent.parent.parent
BACKEND_DIR = BASE_DIR / "backend"
SAMPLES_DIR = BACKEND_DIR / "samples"
STORAGE_DIR = BACKEND_DIR / "storage"
UPLOADS_DIR = STORAGE_DIR / "uploads"
ARTIFACTS_DIR = STORAGE_DIR / "artifacts"
LOCAL_BACKUP_DIR = STORAGE_DIR / "recipes_backup"

for _d in (SAMPLES_DIR, STORAGE_DIR, UPLOADS_DIR, ARTIFACTS_DIR, LOCAL_BACKUP_DIR):
    _d.mkdir(parents=True, exist_ok=True)


class Settings(BaseModel):
    aws_mode: str = os.getenv("AWS_MODE", "moto")
    aws_region: str = os.getenv("AWS_REGION", "ap-south-1")
    aws_access_key_id: str = os.getenv("AWS_ACCESS_KEY_ID", "andaaz-local-key")
    aws_secret_access_key: str = os.getenv("AWS_SECRET_ACCESS_KEY", "andaaz-local-secret")
    aws_endpoint_url: str = os.getenv("AWS_ENDPOINT_URL", "").strip()
    s3_bucket_name: str = os.getenv("S3_BUCKET_NAME", "andaaz-se-media")
    dynamodb_table_name: str = os.getenv("DYNAMODB_TABLE_NAME", "AndaazSeRecipes")
    cloudfront_domain: str = os.getenv("CLOUDFRONT_DOMAIN", "").strip()
    strands_model_provider: str = os.getenv("STRANDS_MODEL_PROVIDER", "auto")
    bedrock_model_id: str = os.getenv(
        "BEDROCK_MODEL_ID", "apac.anthropic.claude-3-5-sonnet-20241022-v2:0"
    )
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "").strip()
    openai_model_id: str = os.getenv("OPENAI_MODEL_ID", "gpt-4o-mini")
    ollama_host: str = os.getenv("OLLAMA_HOST", "http://localhost:11434")
    ollama_model_id: str = os.getenv("OLLAMA_MODEL_ID", "llama3.2-vision")

    # Public security & upload guardrails
    allowed_origins: list[str] = [
        o.strip()
        for o in os.getenv(
            "ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if o.strip()
    ]
    max_video_bytes: int = int(os.getenv("MAX_VIDEO_MB", "50")) * 1024 * 1024
    max_image_bytes: int = int(os.getenv("MAX_IMAGE_MB", "10")) * 1024 * 1024
    rate_limit_enabled: bool = os.getenv("RATE_LIMIT_ENABLED", "1") == "1"
    local_persistence: bool = os.getenv("LOCAL_PERSISTENCE", "1") == "1"
    cognito_user_pool_id: str = os.getenv("COGNITO_USER_POOL_ID", "").strip()


settings = Settings()
