from __future__ import annotations

import base64
import json
from typing import Any

from .aws_layer import aws_layer
from .pipeline import run_pan_check, run_sample_recipe


def _json_response(status: int, body: Any) -> dict[str, Any]:
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
        },
        "body": json.dumps(body),
    }


def analyze_recipe_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    """AWS Lambda HTTP API handler mapped in infra/template.yaml."""
    aws_layer.ensure_initialized()
    route_key = event.get("routeKey", "")
    path_params = event.get("pathParameters") or {}
    recipe_id = path_params.get("recipe_id", "dadi-gajar-halwa")

    if route_key.startswith("GET /api/recipes/{"):
        recipe = aws_layer.get_recipe(recipe_id)
        if recipe is None:
            return _json_response(404, {"detail": "Recipe not found"})
        return _json_response(200, recipe.model_dump())

    if route_key == "GET /api/recipes":
        return _json_response(200, [r.model_dump() for r in aws_layer.list_recipes()])

    detail = run_sample_recipe(recipe_id)
    return _json_response(200, detail.model_dump())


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
