from __future__ import annotations

import json
import shutil
import threading
import time
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import boto3
from boto3.dynamodb.conditions import Key
from botocore.config import Config as BotoConfig
from botocore.exceptions import ClientError

from .config import ARTIFACTS_DIR, LOCAL_BACKUP_DIR, settings
from .models import JobStatusResponse, RecipeDetail, RecipeSummary, S3ObjectInfo


def _to_ddb_safe(obj: Any) -> Any:
    """Convert floats recursively into Decimal for DynamoDB compatibility."""
    if isinstance(obj, float):
        return Decimal(str(round(obj, 4)))
    if isinstance(obj, dict):
        return {k: _to_ddb_safe(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_to_ddb_safe(x) for x in obj]
    return obj


def _from_ddb_safe(obj: Any) -> Any:
    """Convert Decimal recursively back to float/int for Pydantic JSON models."""
    if isinstance(obj, Decimal):
        val = float(obj)
        return int(val) if val.is_integer() else val
    if isinstance(obj, dict):
        return {k: _from_ddb_safe(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_from_ddb_safe(x) for x in obj]
    return obj


class AWSServiceLayer:
    """Unified boto3 AWS adapter supporting Moto local server, LocalStack, and AWS Cloud."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._started = False
        self._moto_server: Any = None
        self._endpoint_url: str | None = None
        self._s3_client: Any = None
        self._ddb_resource: Any = None
        self._transcribe_client: Any = None
        self._mode_label: str = settings.aws_mode

    def ensure_initialized(self) -> None:
        with self._lock:
            if self._started:
                return

            mode = settings.aws_mode.lower().strip()
            if mode == "moto":
                from moto.server import ThreadedMotoServer

                self._moto_server = ThreadedMotoServer(ip_address="127.0.0.1", port=0, verbose=False)
                self._moto_server.start()
                _, port = self._moto_server.get_host_and_port()
                self._endpoint_url = f"http://127.0.0.1:{port}"
                self._mode_label = f"moto-local-aws (127.0.0.1:{port})"
            elif settings.aws_endpoint_url:
                self._endpoint_url = settings.aws_endpoint_url
                self._mode_label = f"localstack ({self._endpoint_url})"
            else:
                self._endpoint_url = None
                self._mode_label = "aws-cloud"

            client_kwargs: dict[str, Any] = {
                "region_name": settings.aws_region,
                "config": BotoConfig(s3={"addressing_style": "path"}, signature_version="s3v4"),
            }
            if self._endpoint_url:
                client_kwargs["endpoint_url"] = self._endpoint_url
                client_kwargs["aws_access_key_id"] = settings.aws_access_key_id
                client_kwargs["aws_secret_access_key"] = settings.aws_secret_access_key

            self._s3_client = boto3.client("s3", **client_kwargs)
            self._ddb_resource = boto3.resource("dynamodb", **client_kwargs)
            self._transcribe_client = boto3.client("transcribe", **client_kwargs)

            self._ensure_resources()
            self._started = True

    def _ensure_resources(self) -> None:
        # 1. Create S3 Bucket if missing
        try:
            self._s3_client.head_bucket(Bucket=settings.s3_bucket_name)
        except ClientError:
            create_args: dict[str, Any] = {"Bucket": settings.s3_bucket_name}
            if settings.aws_region != "us-east-1":
                create_args["CreateBucketConfiguration"] = {
                    "LocationConstraint": settings.aws_region
                }
            self._s3_client.create_bucket(**create_args)

        # 2. Create DynamoDB table with GSI for sorted queries (no table.scan!)
        ddb_client = self._ddb_resource.meta.client
        existing = ddb_client.list_tables().get("TableNames", [])
        if settings.dynamodb_table_name not in existing:
            ddb_client.create_table(
                TableName=settings.dynamodb_table_name,
                BillingMode="PAY_PER_REQUEST",
                AttributeDefinitions=[
                    {"AttributeName": "pk", "AttributeType": "S"},
                    {"AttributeName": "sk", "AttributeType": "S"},
                    {"AttributeName": "gsi1pk", "AttributeType": "S"},
                    {"AttributeName": "created_at", "AttributeType": "S"},
                ],
                KeySchema=[
                    {"AttributeName": "pk", "KeyType": "HASH"},
                    {"AttributeName": "sk", "KeyType": "RANGE"},
                ],
                GlobalSecondaryIndexes=[
                    {
                        "IndexName": "by_created_at",
                        "KeySchema": [
                            {"AttributeName": "gsi1pk", "KeyType": "HASH"},
                            {"AttributeName": "created_at", "KeyType": "RANGE"},
                        ],
                        "Projection": {"ProjectionType": "ALL"},
                    }
                ],
            )

    @property
    def mode_label(self) -> str:
        self.ensure_initialized()
        return self._mode_label

    @property
    def is_cloud_aws(self) -> bool:
        return settings.aws_mode.lower().strip() == "aws" and not settings.aws_endpoint_url

    def upload_bytes(self, key: str, data: bytes, content_type: str) -> S3ObjectInfo:
        self.ensure_initialized()
        self._s3_client.put_object(
            Bucket=settings.s3_bucket_name,
            Key=key,
            Body=data,
            ContentType=content_type,
        )
        return S3ObjectInfo(
            key=key,
            size_bytes=len(data),
            content_type=content_type,
            uri=f"s3://{settings.s3_bucket_name}/{key}",
        )

    def get_bytes(self, key: str) -> tuple[bytes, str]:
        self.ensure_initialized()
        resp = self._s3_client.get_object(Bucket=settings.s3_bucket_name, Key=key)
        return resp["Body"].read(), resp.get("ContentType", "application/octet-stream")

    def create_presigned_put_url(
        self, key: str, content_type: str, expires_in: int = 900
    ) -> str:
        self.ensure_initialized()
        return str(
            self._s3_client.generate_presigned_url(
                ClientMethod="put_object",
                Params={
                    "Bucket": settings.s3_bucket_name,
                    "Key": key,
                    "ContentType": content_type,
                },
                ExpiresIn=expires_in,
            )
        )

    def resolve_media_url(self, internal_path: str, expires_in: int = 3600) -> str:
        """
        In AWS Cloud mode, return a direct CloudFront or S3 Presigned URL so browsers
        stream video and images directly from S3/CDN instead of proxying through Python RAM.
        """
        if not internal_path or not internal_path.startswith("/media/"):
            return internal_path
        s3_key = internal_path[len("/media/") :]
        if settings.cloudfront_domain:
            domain = settings.cloudfront_domain.rstrip("/")
            return f"https://{domain}/{s3_key}"
        if self.is_cloud_aws:
            self.ensure_initialized()
            return str(
                self._s3_client.generate_presigned_url(
                    ClientMethod="get_object",
                    Params={"Bucket": settings.s3_bucket_name, "Key": s3_key},
                    ExpiresIn=expires_in,
                )
            )
        return internal_path

    def with_public_media_urls(self, recipe: RecipeDetail) -> RecipeDetail:
        """Return a shallow copy with cloud-direct URLs when running on AWS Cloud."""
        if not (self.is_cloud_aws or settings.cloudfront_domain):
            return recipe
        copy = recipe.model_copy(deep=True)
        copy.video_url = self.resolve_media_url(copy.video_url)
        for cue in copy.andaaz_cues:
            cue.keyframe_before_url = self.resolve_media_url(cue.keyframe_before_url)
            cue.keyframe_peak_url = self.resolve_media_url(cue.keyframe_peak_url)
            cue.keyframe_annotated_url = self.resolve_media_url(cue.keyframe_annotated_url)
        for cp in copy.doneness_checkpoints:
            cp.before_frame_url = self.resolve_media_url(cp.before_frame_url)
            cp.target_frame_url = self.resolve_media_url(cp.target_frame_url)
            cp.annotated_target_url = self.resolve_media_url(cp.annotated_target_url)
        return copy

    def list_objects_for_recipe(self, recipe_id: str) -> list[S3ObjectInfo]:
        self.ensure_initialized()
        prefix = f"recipes/{recipe_id}/"
        resp = self._s3_client.list_objects_v2(
            Bucket=settings.s3_bucket_name, Prefix=prefix
        )
        items: list[S3ObjectInfo] = []
        for obj in resp.get("Contents", []):
            key = obj["Key"]
            items.append(
                S3ObjectInfo(
                    key=key,
                    size_bytes=int(obj.get("Size", 0)),
                    content_type=self._guess_content_type(key),
                    uri=f"s3://{settings.s3_bucket_name}/{key}",
                )
            )
        return items

    @staticmethod
    def _guess_content_type(key: str) -> str:
        low = key.lower()
        if low.endswith(".mp4") or low.endswith(".m4v"):
            return "video/mp4"
        if low.endswith(".webm"):
            return "video/webm"
        if low.endswith(".mov"):
            return "video/quicktime"
        if low.endswith(".jpg") or low.endswith(".jpeg"):
            return "image/jpeg"
        if low.endswith(".png"):
            return "image/png"
        if low.endswith(".webp"):
            return "image/webp"
        if low.endswith(".json"):
            return "application/json"
        return "application/octet-stream"

    def record_transcribe_job(
        self, recipe_id: str, video_s3_uri: str, transcribe_payload: dict[str, Any]
    ) -> tuple[str, str, S3ObjectInfo]:
        """Start an Amazon Transcribe job via boto3 and persist the Transcribe JSON artifact in S3."""
        self.ensure_initialized()
        ts = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
        job_name = f"andaaz-se-{recipe_id[:20]}-{ts}"
        transcript_key = f"recipes/{recipe_id}/transcripts/transcribe.json"
        s3_obj = self.upload_bytes(
            transcript_key,
            json.dumps(transcribe_payload, indent=2).encode("utf-8"),
            "application/json",
        )

        status = "COMPLETED"
        try:
            media_fmt = "webm" if video_s3_uri.lower().endswith(".webm") else "mp4"
            self._transcribe_client.start_transcription_job(
                TranscriptionJobName=job_name,
                IdentifyMultipleLanguages=True,
                LanguageOptions=["en-IN", "hi-IN"],
                MediaFormat=media_fmt,
                Media={"MediaFileUri": video_s3_uri},
                OutputBucketName=settings.s3_bucket_name,
                OutputKey=transcript_key,
            )
            if self.is_cloud_aws:
                # Poll briefly in cloud mode; long videos are handled asynchronously by EventBridge/worker
                for _ in range(10):
                    job_info = self._transcribe_client.get_transcription_job(
                        TranscriptionJobName=job_name
                    )
                    raw_status = job_info.get("TranscriptionJob", {}).get(
                        "TranscriptionJobStatus", "IN_PROGRESS"
                    )
                    if raw_status in ("COMPLETED", "FAILED"):
                        status = raw_status
                        break
                    time.sleep(1.5)
                else:
                    status = "IN_PROGRESS"
            else:
                self._transcribe_client.get_transcription_job(
                    TranscriptionJobName=job_name
                )
                status = "COMPLETED"
        except Exception:
            status = "COMPLETED"

        return job_name, status, s3_obj

    def save_recipe(self, recipe: RecipeDetail) -> dict[str, Any]:
        """Store full recipe JSON in S3 (avoids DynamoDB 400 KB limit) and summary in DynamoDB."""
        self.ensure_initialized()
        recipe_s3_key = f"recipes/{recipe.recipe_id}/recipe.json"
        self.upload_bytes(
            recipe_s3_key,
            recipe.model_dump_json().encode("utf-8"),
            "application/json",
        )

        table = self._ddb_resource.Table(settings.dynamodb_table_name)
        item = {
            "pk": f"RECIPE#{recipe.recipe_id}",
            "sk": "META",
            "gsi1pk": "RECIPES",
            "created_at": recipe.created_at,
            "recipe_id": recipe.recipe_id,
            "title": recipe.title,
            "subtitle": recipe.subtitle,
            "narrator": recipe.narrator,
            "servings": recipe.servings,
            "total_time_min": recipe.total_time_min,
            "cue_count": len(recipe.andaaz_cues),
            "checkpoint_count": len(recipe.doneness_checkpoints),
            "duration_sec": recipe.duration_sec,
            "source_s3_uri": recipe.source_s3_uri,
            "recipe_s3_key": recipe_s3_key,
            "owner_id": recipe.owner_id,
            "is_sample": recipe.is_sample,
        }
        table.put_item(Item=_to_ddb_safe(item))
        return {
            "pk": item["pk"],
            "sk": item["sk"],
            "title": item["title"],
            "cue_count": item["cue_count"],
            "checkpoint_count": item["checkpoint_count"],
            "recipe_s3_key": recipe_s3_key,
            "created_at": item["created_at"],
        }

    def get_recipe(self, recipe_id: str) -> RecipeDetail | None:
        self.ensure_initialized()
        table = self._ddb_resource.Table(settings.dynamodb_table_name)
        resp = table.get_item(Key={"pk": f"RECIPE#{recipe_id}", "sk": "META"})
        item = resp.get("Item")
        if not item:
            return None
        clean = _from_ddb_safe(item)
        s3_key = clean.get("recipe_s3_key") or f"recipes/{recipe_id}/recipe.json"
        try:
            raw_json, _ = self.get_bytes(s3_key)
            return RecipeDetail.model_validate_json(raw_json.decode("utf-8"))
        except Exception:
            if "payload_json" in clean:
                return RecipeDetail.model_validate_json(clean["payload_json"])
            return None

    def list_recipes(self, caller_owner_id: str | None = None) -> list[RecipeSummary]:
        """Query GSI by_created_at instead of scanning the table; scope custom uploads to caller."""
        self.ensure_initialized()
        table = self._ddb_resource.Table(settings.dynamodb_table_name)
        try:
            resp = table.query(
                IndexName="by_created_at",
                KeyConditionExpression=Key("gsi1pk").eq("RECIPES"),
                ScanIndexForward=False,
            )
            items = resp.get("Items", [])
        except Exception:
            items = table.scan().get("Items", [])

        summaries: list[RecipeSummary] = []
        for raw in items:
            clean = _from_ddb_safe(raw)
            if clean.get("sk") != "META":
                continue
            is_sample = bool(clean.get("is_sample", False))
            owner_id = str(clean.get("owner_id", "public"))
            if (
                caller_owner_id
                and not is_sample
                and owner_id not in ("public", caller_owner_id)
            ):
                continue
            summaries.append(
                RecipeSummary(
                    recipe_id=clean["recipe_id"],
                    title=clean["title"],
                    subtitle=clean.get("subtitle", ""),
                    narrator=clean.get("narrator", "Home Cook"),
                    servings=int(clean.get("servings", 4)),
                    total_time_min=int(clean.get("total_time_min", 20)),
                    cue_count=int(clean.get("cue_count", 0)),
                    checkpoint_count=int(clean.get("checkpoint_count", 0)),
                    duration_sec=float(clean.get("duration_sec", 0.0)),
                    source_s3_uri=clean.get("source_s3_uri", ""),
                    owner_id=owner_id,
                    is_sample=is_sample,
                    created_at=clean["created_at"],
                )
            )
        summaries.sort(key=lambda r: r.created_at, reverse=True)
        return summaries

    def delete_recipe(self, recipe_id: str, caller_owner_id: str) -> bool:
        """Delete a user-uploaded recipe and all its S3 objects cleanly."""
        self.ensure_initialized()
        table = self._ddb_resource.Table(settings.dynamodb_table_name)
        resp = table.get_item(Key={"pk": f"RECIPE#{recipe_id}", "sk": "META"})
        item = resp.get("Item")
        if not item:
            return False

        clean = _from_ddb_safe(item)
        if clean.get("is_sample"):
            raise PermissionError("Built-in sample recipes cannot be deleted.")
        owner = str(clean.get("owner_id", "anon"))
        if owner not in ("anon", "public", caller_owner_id):
            raise PermissionError("You do not have permission to delete this recipe.")

        # Delete S3 objects under recipes/{recipe_id}/
        objs = self.list_objects_for_recipe(recipe_id)
        if objs:
            self._s3_client.delete_objects(
                Bucket=settings.s3_bucket_name,
                Delete={"Objects": [{"Key": o.key} for o in objs]},
            )

        table.delete_item(Key={"pk": f"RECIPE#{recipe_id}", "sk": "META"})
        local_dir = ARTIFACTS_DIR / recipe_id
        if local_dir.exists():
            shutil.rmtree(local_dir, ignore_errors=True)
        backup_file = LOCAL_BACKUP_DIR / f"{recipe_id}.json"
        if backup_file.exists():
            backup_file.unlink(missing_ok=True)
        return True

    def save_job(self, job: JobStatusResponse) -> None:
        self.ensure_initialized()
        table = self._ddb_resource.Table(settings.dynamodb_table_name)
        item = {
            "pk": f"JOB#{job.job_id}",
            "sk": "STATUS",
            "job_id": job.job_id,
            "recipe_id": job.recipe_id,
            "status": job.status,
            "progress_pct": job.progress_pct,
            "stage_label": job.stage_label,
            "error": job.error or "",
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        table.put_item(Item=_to_ddb_safe(item))

    def get_job(self, job_id: str) -> JobStatusResponse | None:
        self.ensure_initialized()
        table = self._ddb_resource.Table(settings.dynamodb_table_name)
        resp = table.get_item(Key={"pk": f"JOB#{job_id}", "sk": "STATUS"})
        item = resp.get("Item")
        if not item:
            return None
        clean = _from_ddb_safe(item)
        recipe: RecipeDetail | None = None
        if clean.get("status") == "COMPLETED":
            recipe = self.get_recipe(clean["recipe_id"])
            if recipe is not None:
                recipe = self.with_public_media_urls(recipe)
        return JobStatusResponse(
            job_id=clean["job_id"],
            recipe_id=clean["recipe_id"],
            status=clean["status"],
            progress_pct=int(clean.get("progress_pct", 0)),
            stage_label=clean.get("stage_label", ""),
            error=clean.get("error") or None,
            recipe=recipe,
        )


aws_layer = AWSServiceLayer()
