from __future__ import annotations

import re
import threading
import wave
from pathlib import Path
from typing import Any

import numpy as np

from .andaaz_parser import build_word_timestamps, detect_cues_in_text
from .models import TranscriptSegment

_WHISPER_LOCK = threading.Lock()
_WHISPER_MODEL: Any = None

HINGLISH_INITIAL_PROMPT = (
    "Hinglish cooking recipe commentary: thoda sa, ek chutki, ek katori, do chammach, "
    "mutthi bhar, desi ghee, lal gajar, gajar ka halwa, elaichi powder, doodh, cheeni, "
    "dheemi aanch, jab tak ghee na chhode, halka sunhera, gaadha ho jaye, swaad anusaar."
)


def _load_wav_float32(wav_path: Path) -> np.ndarray | None:
    if not wav_path.exists():
        return None
    try:
        with wave.open(str(wav_path), "rb") as wf:
            raw = wf.readframes(wf.getnframes())
        if not raw:
            return None
        samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        if float(np.max(np.abs(samples))) < 0.03:
            return None
        return samples
    except Exception:
        return None


def _normalize_hinglish_terms(text: str) -> str:
    """Normalize common ASR transliterations into standard Hinglish culinary phrases."""
    replacements = [
        (r"\bmeh?thoda\s*sa\b", "mein thoda sa"),
        (r"\btoda\s*sa\b", "thoda sa"),
        (r"\bthoda\s*sah\b", "thoda sa"),
        (r"\bthora\s*sa\b", "thoda sa"),
        (r"\bek\s+chutk[iyee]+\b", "ek chutki"),
        (r"\babi?\s+kator[iyee]+\b", "ab ek katori"),
        (r"\bek\s+kator[iyee]+\b", "ek katori"),
        (r"\bdo\s+cham+ach\b", "do chammach"),
        (r"\bmut+h[iy]+\s+bhar\b", "mutthi bhar"),
        (r"\bgee\b", "ghee"),
        (r"\bila[iy]?\s*ch[iy]\b", "elaichi"),
        (r"\bdudh\b", "doodh"),
        (r"\bbada+m\b", "badam"),
        (r"\bgaadh[ao]+\s*jaye\b", "gaadha ho jaye"),
        (r"\b(dhini|dini|dhimi)\s+aanch\b", "dheemi aanch"),
        (r"\bswaad\s+anusar\b", "swaad anusaar"),
    ]
    out = text
    for pat, repl in replacements:
        out = re.sub(pat, repl, out, flags=re.I)
    return out.strip()


def _get_whisper_model() -> Any:
    global _WHISPER_MODEL
    with _WHISPER_LOCK:
        if _WHISPER_MODEL is None:
            from faster_whisper import WhisperModel

            _WHISPER_MODEL = WhisperModel("tiny", device="cpu", compute_type="int8")
        return _WHISPER_MODEL


def transcribe_video_audio(
    wav_path: Path, speaker: str = "Home Cook"
) -> list[TranscriptSegment]:
    """
    Transcribe actual spoken audio from an uploaded cooking video using faster-whisper
    with Hinglish prompt conditioning and word-level timestamps.
    """
    audio_arr = _load_wav_float32(wav_path)
    if audio_arr is None:
        return []

    try:
        model = _get_whisper_model()
        raw_segments, _info = model.transcribe(
            audio_arr,
            beam_size=2,
            vad_filter=True,
            word_timestamps=True,
            initial_prompt=HINGLISH_INITIAL_PROMPT,
        )

        segments: list[TranscriptSegment] = []
        for idx, seg in enumerate(raw_segments, start=1):
            text = _normalize_hinglish_terms(seg.text or "")
            if not text:
                continue
            start_s = round(float(seg.start), 2)
            end_s = round(max(start_s + 0.4, float(seg.end)), 2)
            cues = detect_cues_in_text(text)

            words = build_word_timestamps(
                text, start_s, end_s, [c["phrase"] for c in cues]
            )
            if getattr(seg, "words", None) and len(seg.words) == len(words):
                for w_obj, w_whisper in zip(words, seg.words):
                    w_obj.start_sec = round(float(w_whisper.start), 2)
                    w_obj.end_sec = round(float(w_whisper.end), 2)
                    w_obj.confidence = round(float(getattr(w_whisper, "probability", 0.92)), 2)

            segments.append(
                TranscriptSegment(
                    segment_id=f"seg-{idx:02d}",
                    start_sec=start_s,
                    end_sec=end_s,
                    text=text,
                    speaker=speaker,
                    has_andaaz_cue=len(cues) > 0,
                    cue_ids=[],
                    words=words,
                )
            )
        return segments
    except Exception:
        return []
