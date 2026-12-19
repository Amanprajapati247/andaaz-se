from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable

from .models import TranscriptSegment, TranscriptWord


@dataclass(frozen=True)
class CueRule:
    pattern: re.Pattern[str]
    cue_type: str  # "quantity_gesture" | "visual_doneness" | "timing_heat"
    canonical_hint: str
    default_metric: str
    ingredient_hint: str


CUE_RULES: list[CueRule] = [
    CueRule(
        pattern=re.compile(r"\b(thoda\s*sa|thodi\s*si|thoda|a\s+little\s+bit|tiny\s+bit|splash\s+of)\b", re.I),
        cue_type="quantity_gesture",
        canonical_hint="pinch_or_small_pour",
        default_metric="1/4 tsp to 1 tbsp (calibrated by hand gesture duration)",
        ingredient_hint="spice or ghee",
    ),
    CueRule(
        pattern=re.compile(r"\b(ek\s+chutki|chutki\s+bhar|a\s+pinch)\b", re.I),
        cue_type="quantity_gesture",
        canonical_hint="pinch_sprinkle",
        default_metric="1/8 tsp (~0.6 g)",
        ingredient_hint="spice",
    ),
    CueRule(
        pattern=re.compile(r"\b(swaad\s+anusaar|swad\s+anusar|to\s+taste)\b", re.I),
        cue_type="quantity_gesture",
        canonical_hint="seasoning_sprinkle",
        default_metric="1 tsp (~5 g, split in two sprinkles)",
        ingredient_hint="salt or seasoning",
    ),
    CueRule(
        pattern=re.compile(r"\b(ek\s+katori|katori\s+bhar|aadha\s+katori|one\s+bowl|half\s+bowl)\b", re.I),
        cue_type="quantity_gesture",
        canonical_hint="cup_tip",
        default_metric="150–240 ml (calibrated by bowl tilt duration)",
        ingredient_hint="milk, sugar, or nuts",
    ),
    CueRule(
        pattern=re.compile(r"\b(ek\s+chammach|do\s+chammach|bada\s+chammach|spoonful|ladle)\b", re.I),
        cue_type="quantity_gesture",
        canonical_hint="ladle_pour",
        default_metric="15–30 ml (1–2 tbsp)",
        ingredient_hint="ghee or oil",
    ),
    CueRule(
        pattern=re.compile(r"\b(mutthi\s+bhar|handful|andaze\s+se|andaaz\s+se)\b", re.I),
        cue_type="quantity_gesture",
        canonical_hint="handful_scatter",
        default_metric="25–35 g",
        ingredient_hint="dry fruits or garnish",
    ),
    CueRule(
        pattern=re.compile(
            r"\b(ghee\s+na\s+chhode|ghee\s+chhod|tel\s+chhod|oil\s+separat\w*|leaves\s+the\s+sides|pan\s+glisten\w*)\b",
            re.I,
        ),
        cue_type="visual_doneness",
        canonical_hint="ghee_separation_sheen",
        default_metric="Cook until surface specular gloss rises +25% and fat beads at pan rim",
        ingredient_hint="fat separation",
    ),
    CueRule(
        pattern=re.compile(
            r"\b(halka\s+sunhera|sunhera|golden\s+brown|rang\s+badal|carameliz\w*|deep\s+red|soften\w*|bhun\s+jay\w*)\b",
            re.I,
        ),
        cue_type="visual_doneness",
        canonical_hint="color_caramelization",
        default_metric="Cook until HSV hue shifts deeper warm amber-crimson",
        ingredient_hint="roast/caramelization state",
    ),
    CueRule(
        pattern=re.compile(
            r"\b(gaadha\s+ho\s+jay\w*|doodh\s+sukh|thicken\w*|reduc\w*|simmer|ubal\s+aan\w*|khushboo\s+aan\w*)\b",
            re.I,
        ),
        cue_type="visual_doneness",
        canonical_hint="simmer_reduction",
        default_metric="Reduce until liquid level drops ~60% and coat holds a spoon trail",
        ingredient_hint="reduction state",
    ),
    CueRule(
        pattern=re.compile(r"\b(dheemi\s+aanch|madhyam\s+aanch|tez\s+aanch|low\s+flame|medium\s+heat)\b", re.I),
        cue_type="timing_heat",
        canonical_hint="heat_control",
        default_metric="Medium-Low heat (140–160 °C pan surface)",
        ingredient_hint="burner setting",
    ),
]


def detect_cues_in_text(text: str) -> list[dict[str, str]]:
    """Find all vague Andaaz phrases inside a spoken segment."""
    matches: list[dict[str, str]] = []
    seen_spans: set[tuple[int, int]] = set()
    for rule in CUE_RULES:
        for m in rule.pattern.finditer(text):
            span = (m.start(), m.end())
            if any(not (span[1] <= s[0] or span[0] >= s[1]) for s in seen_spans):
                continue
            seen_spans.add(span)
            matches.append(
                {
                    "phrase": m.group(0),
                    "cue_type": rule.cue_type,
                    "canonical_hint": rule.canonical_hint,
                    "default_metric": rule.default_metric,
                    "ingredient_hint": rule.ingredient_hint,
                    "start_char": str(span[0]),
                    "end_char": str(span[1]),
                }
            )
    matches.sort(key=lambda item: int(item["start_char"]))
    return matches


def build_word_timestamps(
    text: str, start_sec: float, end_sec: float, vague_phrases: Iterable[str]
) -> list[TranscriptWord]:
    """Generate Amazon Transcribe-compatible word-level timestamps with cue tags."""
    tokens = text.split()
    if not tokens:
        return []
    duration = max(0.3, end_sec - start_sec)
    total_chars = sum(max(2, len(t)) for t in tokens)
    cursor = start_sec
    lowered_phrases = [p.lower() for p in vague_phrases]

    # Identify token indices covered by any multi-word vague phrase
    vague_token_indices: set[int] = set()
    lower_tokens = [re.sub(r"[^\w]", "", t.lower()) for t in tokens]
    for phrase in lowered_phrases:
        p_words = [re.sub(r"[^\w]", "", w) for w in phrase.split() if w]
        if not p_words:
            continue
        for idx in range(len(lower_tokens) - len(p_words) + 1):
            if lower_tokens[idx : idx + len(p_words)] == p_words:
                for offset in range(len(p_words)):
                    vague_token_indices.add(idx + offset)

    words: list[TranscriptWord] = []
    for idx, tok in enumerate(tokens):
        weight = max(2, len(tok)) / total_chars
        word_dur = duration * weight
        w_start = round(cursor, 2)
        w_end = round(min(end_sec, cursor + word_dur), 2)
        words.append(
            TranscriptWord(
                word=tok,
                start_sec=w_start,
                end_sec=w_end,
                confidence=0.94 if idx in vague_token_indices else 0.97,
                is_vague_cue=idx in vague_token_indices,
            )
        )
        cursor += word_dur
    return words


def build_segments_from_raw_transcript(
    raw_transcript: str, duration_sec: float, speaker: str = "Home Cook"
) -> list[TranscriptSegment]:
    """Split a plain-text Hinglish/English transcript across the video duration."""
    chunks = [
        c.strip()
        for c in re.split(r"(?<=[.!?।])\s+|\n+", raw_transcript.strip())
        if c.strip()
    ]
    if not chunks:
        chunks = [
            "Pehle kadhai mein thoda sa ghee garam karo dheemi aanch par.",
            "Ab main ingredient daal ke jab tak rang badal jaye aur ghee na chhode tab tak bhuno.",
            "Ab ek katori liquid ya paani daal kar gaadha ho jaye tab tak pakao.",
            "Aakhir mein ek chutki elaichi aur mutthi bhar garnish daal kar serve karo.",
        ]

    total_words = sum(max(3, len(c.split())) for c in chunks)
    cursor = 0.2
    usable_dur = max(2.0, duration_sec - 0.4)
    segments: list[TranscriptSegment] = []
    for idx, chunk in enumerate(chunks, start=1):
        w_count = max(3, len(chunk.split()))
        seg_dur = usable_dur * (w_count / total_words)
        start_s = round(cursor, 2)
        end_s = round(min(duration_sec, cursor + seg_dur), 2)
        cues = detect_cues_in_text(chunk)
        words = build_word_timestamps(chunk, start_s, end_s, [c["phrase"] for c in cues])
        segments.append(
            TranscriptSegment(
                segment_id=f"seg-{idx:02d}",
                start_sec=start_s,
                end_sec=end_s,
                text=chunk,
                speaker=speaker,
                has_andaaz_cue=len(cues) > 0,
                cue_ids=[],
                words=words,
            )
        )
        cursor += seg_dur
    return segments
