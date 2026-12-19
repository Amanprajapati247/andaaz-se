from __future__ import annotations

import json
import os
from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

os.environ["ANDAAZ_PRELOAD_SAMPLE"] = "0"
os.environ["AWS_MODE"] = "moto"
os.environ["STRANDS_MODEL_PROVIDER"] = "local-cv"

from app.andaaz_parser import build_segments_from_raw_transcript, detect_cues_in_text  # noqa: E402
from app.lambda_handlers import analyze_recipe_handler, check_my_pan_handler  # noqa: E402
from app.main import app  # noqa: E402


def test_hinglish_andaaz_cue_detection_and_word_timestamps() -> None:
    text = (
        "Pehle kadhai mein do chammach ghee dalo, phir jab tak ghee na chhode bhuno "
        "aur aakhir mein thoda sa elaichi powder daalo."
    )
    cues = detect_cues_in_text(text)
    phrases = [c["phrase"].lower() for c in cues]
    assert any("do chammach" in p for p in phrases)
    assert any("ghee na chhode" in p for p in phrases)
    assert any("thoda sa" in p for p in phrases)

    segs = build_segments_from_raw_transcript(text, duration_sec=18.0, speaker="Dadi")
    assert len(segs) >= 1
    assert any(w.is_vague_cue for seg in segs for w in seg.words)


def test_full_sample_pipeline_s3_transcribe_strands_dynamodb_and_media() -> None:
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert "moto" in health.json()["aws_mode"]

        res = client.post("/api/samples/dadi-gajar-halwa/analyze")
        assert res.status_code == 200, res.text
        data = res.json()

        assert data["recipe_id"] == "dadi-gajar-halwa"
        assert data["source_s3_uri"].startswith("s3://andaaz-se-media/recipes/dadi-gajar-halwa/")
        assert len(data["andaaz_cues"]) >= 5
        assert len(data["doneness_checkpoints"]) >= 2
        assert len(data["steps"]) >= 4
        assert len(data["ingredients"]) >= 5

        # Verify Strands multi-agent tool calls actually ran
        trace_agents = {t["agent_name"] for t in data["aws_telemetry"]["strands_agent_traces"]}
        assert {"CueAlignmentAgent", "VisualDonenessAgent", "FirstTimerCoachAgent"}.issubset(
            trace_agents
        )

        # Verify S3 objects and HTTP byte-range video streaming
        assert len(data["aws_telemetry"]["s3_objects"]) >= 6
        video_resp = client.get(data["video_url"], headers={"Range": "bytes=0-1023"})
        assert video_resp.status_code == 206
        assert video_resp.headers["accept-ranges"] == "bytes"
        assert len(video_resp.content) == 1024

        # Verify annotated CV ROI keyframe is served cleanly from S3
        kf_url = data["andaaz_cues"][0]["keyframe_annotated_url"]
        kf_resp = client.get(kf_url)
        assert kf_resp.status_code == 200
        assert kf_resp.headers["content-type"] == "image/jpeg"

        # Verify DynamoDB persistence via list and detail endpoints
        list_resp = client.get("/api/recipes")
        assert list_resp.status_code == 200
        assert any(item["recipe_id"] == "dadi-gajar-halwa" for item in list_resp.json())


def test_check_my_pan_early_vs_target_and_custom_photo() -> None:
    with TestClient(app) as client:
        client.post("/api/samples/dadi-gajar-halwa/analyze")

        early = client.post(
            "/api/recipes/dadi-gajar-halwa/check-pan",
            data={"checkpoint_id": "cp-01", "preset_stage": "early"},
        )
        assert early.status_code == 200, early.text
        early_json = early.json()

        target = client.post(
            "/api/recipes/dadi-gajar-halwa/check-pan",
            data={"checkpoint_id": "cp-01", "preset_stage": "target"},
        )
        assert target.status_code == 200, target.text
        target_json = target.json()

        assert target_json["verdict"] == "READY_FOR_NEXT_STEP"
        assert target_json["readiness_score"] >= early_json["readiness_score"]

        # Verify side-by-side comparison overlay JPEG exists in S3
        img_resp = client.get(target_json["comparison_overlay_url"])
        assert img_resp.status_code == 200

        # Upload a synthetic cold green/blue pan image -> must NOT report ready
        raw_img = np.full((240, 320, 3), (200, 120, 40), dtype=np.uint8)
        ok, buf = cv2.imencode(".jpg", raw_img)
        assert ok
        custom = client.post(
            "/api/recipes/dadi-gajar-halwa/check-pan",
            data={"checkpoint_id": "cp-01"},
            files={"image": ("cold_pan.jpg", buf.tobytes(), "image/jpeg")},
        )
        assert custom.status_code == 200
        assert custom.json()["verdict"] in ("TOO_EARLY", "ALMOST_READY")


def test_voice_coach_qa_and_custom_video_upload(tmp_path: Path) -> None:
    with TestClient(app) as client:
        client.post("/api/samples/dadi-gajar-halwa/analyze")

        ask1 = client.post(
            "/api/recipes/dadi-gajar-halwa/ask",
            json={
                "question": "How much cardamom is thoda sa?",
                "current_video_sec": 18.0,
                "active_step": 4,
            },
        )
        assert ask1.status_code == 200
        a1 = ask1.json()
        assert "cardamom" in a1["answer"].lower() or "tsp" in a1["answer"].lower()
        assert a1["jump_to_sec"] is not None

        ask_ing = client.post(
            "/api/recipes/dadi-gajar-halwa/ask",
            json={"question": "What ingredients do I need?", "current_video_sec": 0.0, "active_step": 1},
        )
        assert ask_ing.status_code == 200
        assert "ghee" in ask_ing.json()["answer"].lower()

        ask_sub = client.post(
            "/api/recipes/dadi-gajar-halwa/ask",
            json={"question": "Can I substitute butter for ghee?", "current_video_sec": 0.0, "active_step": 1},
        )
        assert ask_sub.status_code == 200
        assert "butter" in ask_sub.json()["answer"].lower()

        # Create a 4-second synthetic MP4 video with a motion burst around t=2.0s
        vid_path = tmp_path / "custom_chai.mp4"
        writer = cv2.VideoWriter(
            str(vid_path), cv2.VideoWriter_fourcc(*"mp4v"), 10.0, (480, 270)
        )
        for idx in range(40):
            frame = np.full((270, 480, 3), (50, 110, 175), dtype=np.uint8)
            if 15 <= idx <= 28:
                cv2.circle(frame, (240 + (idx - 15) * 6, 135), 40, (240, 240, 240), -1)
            writer.write(frame)
        writer.release()

        up = client.post(
            "/api/recipes/analyze",
            data={
                "title": "Test Masala Chai",
                "narrator": "Aman",
                "servings": "2",
                "transcript_text": "Pehle ek katori doodh daalo, phir thoda sa adrak aur ubal aane tak pakao.",
            },
            files={"video": ("custom_chai.mp4", vid_path.read_bytes(), "video/mp4")},
        )
        assert up.status_code == 200, up.text
        up_json = up.json()
        assert up_json["title"] == "Test Masala Chai"
        assert len(up_json["andaaz_cues"]) >= 2
        ing_names = {i["name"] for i in up_json["ingredients"]}
        assert "Full-Cream Milk" in ing_names
        assert "Fresh Ginger (Adrak)" in ing_names
        assert "Thoda Sa" not in ing_names


def test_auto_transcribe_uploaded_video_without_text() -> None:
    sample_mp4 = Path(__file__).resolve().parent.parent / "samples" / "dadi-gajar-halwa.mp4"
    assert sample_mp4.exists()
    with TestClient(app) as client:
        up = client.post(
            "/api/recipes/analyze",
            data={
                "title": "Auto Transcribed Halwa",
                "narrator": "Dadi",
                "servings": "6",
                "transcript_text": "",
            },
            files={"video": ("dadi_halwa.mp4", sample_mp4.read_bytes(), "video/mp4")},
        )
        assert up.status_code == 200, up.text
        data = up.json()
        full_text = " ".join(s["text"].lower() for s in data["transcript_segments"])
        assert len(data["transcript_segments"]) >= 2
        assert any(k in full_text for k in ("gajar", "ghee", "halwa", "elaichi", "doodh", "karo"))
        assert len(data["andaaz_cues"]) >= 1


def test_aws_lambda_handlers_direct() -> None:
    res = analyze_recipe_handler(
        {
            "routeKey": "POST /api/recipes/{recipe_id}/analyze",
            "pathParameters": {"recipe_id": "chacha-dal-tadka"},
        },
        None,
    )
    assert res["statusCode"] == 200
    body = json.loads(res["body"])
    assert body["recipe_id"] == "chacha-dal-tadka"

    pan_res = check_my_pan_handler(
        {
            "pathParameters": {"recipe_id": "chacha-dal-tadka"},
            "body": json.dumps({"checkpoint_id": "cp-01", "preset_stage": "target"}),
        },
        None,
    )
    assert pan_res["statusCode"] == 200
    assert json.loads(pan_res["body"])["verdict"] == "READY_FOR_NEXT_STEP"


def test_security_validation_media_guard_and_rate_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi import HTTPException
    from app.config import settings
    from app.security import rate_limiter

    with TestClient(app) as client:
        # 1. Invalid video extension -> 415
        bad_vid = client.post(
            "/api/recipes/analyze",
            data={"title": "Bad"},
            files={"video": ("malware.exe", b"MZ...", "application/octet-stream")},
        )
        assert bad_vid.status_code == 415

        # 2. Fake image magic bytes -> 415
        client.post("/api/samples/dadi-gajar-halwa/analyze")
        fake_img = client.post(
            "/api/recipes/dadi-gajar-halwa/check-pan",
            data={"checkpoint_id": "cp-01"},
            files={"image": ("spoof.jpg", b"not-a-real-jpeg", "image/jpeg")},
        )
        assert fake_img.status_code == 415

        # 3. Oversized upload -> 413
        monkeypatch.setattr(settings, "max_video_bytes", 1024)
        big_vid = client.post(
            "/api/recipes/analyze",
            data={"title": "Too Big"},
            files={"video": ("huge.mp4", b"x" * 2048, "video/mp4")},
        )
        assert big_vid.status_code == 413
        monkeypatch.setattr(settings, "max_video_bytes", 50 * 1024 * 1024)

        # 4. Path traversal & non-media JSON blocked on /media/ -> 403
        assert client.get("/media/recipes/dadi-gajar-halwa/recipe.json").status_code == 403
        assert client.get("/media/transcripts/secret.json").status_code == 403

        # 5. Rate limiter blocks burst above limit -> 429
        rate_limiter.reset()
        rate_limiter.check("test:ip", limit=2, window_sec=60)
        rate_limiter.check("test:ip", limit=2, window_sec=60)
        with pytest.raises(HTTPException) as exc_info:
            rate_limiter.check("test:ip", limit=2, window_sec=60)
        assert exc_info.value.status_code == 429
        rate_limiter.reset()


def test_session_isolation_delete_and_async_jobs(tmp_path: Path) -> None:
    import time

    vid_path = tmp_path / "async_clip.mp4"
    writer = cv2.VideoWriter(
        str(vid_path), cv2.VideoWriter_fourcc(*"mp4v"), 10.0, (480, 270)
    )
    for idx in range(30):
        frame = np.full((270, 480, 3), (60, 130, 190), dtype=np.uint8)
        if 10 <= idx <= 22:
            cv2.circle(frame, (240, 135), 35, (235, 235, 235), -1)
        writer.write(frame)
    writer.release()

    with TestClient(app) as client:
        # Presign check
        pre = client.post(
            "/api/uploads/presign",
            json={
                "filename": "async_clip.mp4",
                "content_type": "video/mp4",
                "file_size_bytes": vid_path.stat().st_size,
            },
        )
        assert pre.status_code == 200
        pre_data = pre.json()
        assert pre_data["recipe_id"].startswith("custom-")

        # Async upload scoped to session alpha
        alpha_headers = {"X-Session-Id": "alpha_session_1234"}
        beta_headers = {"X-Session-Id": "beta_session_5678"}

        job_resp = client.post(
            "/api/recipes/analyze-async",
            headers=alpha_headers,
            data={
                "recipe_id": pre_data["recipe_id"],
                "title": "Alpha Private Halwa",
                "narrator": "Alpha",
                "servings": "2",
                "transcript_text": "Pehle thoda sa ghee dalo aur bhuno.",
            },
            files={"video": ("async_clip.mp4", vid_path.read_bytes(), "video/mp4")},
        )
        assert job_resp.status_code == 200, job_resp.text
        job_id = job_resp.json()["job_id"]

        final_job = None
        for _ in range(40):
            poll = client.get(f"/api/jobs/{job_id}")
            assert poll.status_code == 200
            final_job = poll.json()
            if final_job["status"] in ("COMPLETED", "FAILED"):
                break
            time.sleep(0.15)
        assert final_job is not None and final_job["status"] == "COMPLETED"
        rid = final_job["recipe"]["recipe_id"]

        # Visible to Alpha, hidden from Beta's library list
        alpha_ids = {r["recipe_id"] for r in client.get("/api/recipes", headers=alpha_headers).json()}
        beta_ids = {r["recipe_id"] for r in client.get("/api/recipes", headers=beta_headers).json()}
        assert rid in alpha_ids
        assert rid not in beta_ids

        # Built-in sample cannot be deleted; Beta cannot delete Alpha's recipe
        assert client.delete("/api/recipes/dadi-gajar-halwa", headers=alpha_headers).status_code == 403
        assert client.delete(f"/api/recipes/{rid}", headers=beta_headers).status_code == 403

        # Alpha deletes cleanly -> 404 on subsequent fetch
        assert client.delete(f"/api/recipes/{rid}", headers=alpha_headers).status_code == 200
        assert client.get(f"/api/recipes/{rid}").status_code == 404
