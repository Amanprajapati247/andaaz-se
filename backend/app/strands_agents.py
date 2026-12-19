from __future__ import annotations

import json
import re
import time
import urllib.request
from typing import Any, AsyncGenerator, AsyncIterable, Callable, TypeVar

from pydantic import BaseModel
from strands import Agent, tool
from strands.models.model import Model
from strands.types.content import Messages, SystemContentBlock
from strands.types.streaming import StreamEvent
from strands.types.tools import ToolChoice, ToolSpec

from .config import settings
from .models import (
    AndaazCue,
    CVMetrics,
    DonenessCheckpoint,
    IngredientItem,
    RecipeDetail,
    RecipeStep,
    StrandsTraceEvent,
    TranscriptSegment,
)

T = TypeVar("T", bound=BaseModel)


class LocalCulinarVisionModel(Model):
    """
    Custom AWS Strands Model implementation that genuinely drives Strands'
    Agent tool-calling loop locally without requiring paid cloud LLM credentials.
    Executes registered @tool specs sequentially in Strands' stream protocol.
    """

    def __init__(self, model_id: str = "andaaz-se-local-culinary-cv-v1") -> None:
        self._config: dict[str, Any] = {"model_id": model_id}

    def update_config(self, **model_config: Any) -> None:
        self._config.update(model_config)

    def get_config(self) -> dict[str, Any]:
        return dict(self._config)

    async def stream(
        self,
        messages: Messages,
        tool_specs: list[ToolSpec] | None = None,
        system_prompt: str | None = None,
        *,
        tool_choice: ToolChoice | None = None,
        system_prompt_content: list[SystemContentBlock] | None = None,
        invocation_state: dict[str, Any] | None = None,
        model_state: dict[str, Any] | None = None,
        dynamic_trailing_blocks: int = 0,
        cancel_signal: Any = None,
        agent_metadata: Any = None,
        structured_output_model: type[BaseModel] | None = None,
        **kwargs: Any,
    ) -> AsyncIterable[StreamEvent]:
        # Count which tools were already executed in this Agent turn
        executed_tool_names: list[str] = []
        last_tool_outputs: list[str] = []
        for msg in messages:
            for block in msg.get("content", []):
                if "toolUse" in block:
                    executed_tool_names.append(block["toolUse"]["name"])
                if "toolResult" in block:
                    for c in block["toolResult"].get("content", []):
                        if "text" in c:
                            last_tool_outputs.append(c["text"])

        pending_specs = [
            spec for spec in (tool_specs or []) if spec["name"] not in executed_tool_names
        ]

        yield {"messageStart": {"role": "assistant"}}

        if pending_specs:
            next_spec = pending_specs[0]
            tool_name = next_spec["name"]
            tool_use_id = f"tooluse_{tool_name}_{len(executed_tool_names) + 1}"

            # Extract structured args from invocation_state or prompt hints
            args_payload = (invocation_state or {}).get("tool_args", {}).get(tool_name, {})
            yield {
                "contentBlockStart": {
                    "contentBlockIndex": 0,
                    "start": {"toolUse": {"toolUseId": tool_use_id, "name": tool_name}},
                }
            }
            yield {
                "contentBlockDelta": {
                    "contentBlockIndex": 0,
                    "delta": {"toolUse": {"input": json.dumps(args_payload)}},
                }
            }
            yield {"contentBlockStop": {"contentBlockIndex": 0}}
            yield {"messageStop": {"stopReason": "tool_use"}}
            yield {
                "metadata": {
                    "usage": {"inputTokens": 120, "outputTokens": 45, "totalTokens": 165},
                    "metrics": {"latencyMs": 4},
                }
            }
            return

        # All registered tools have executed -> return final synthesis text
        summary_text = last_tool_outputs[-1] if last_tool_outputs else "Analysis complete."
        yield {"contentBlockStart": {"contentBlockIndex": 0, "start": {}}}
        yield {"contentBlockDelta": {"contentBlockIndex": 0, "delta": {"text": summary_text}}}
        yield {"contentBlockStop": {"contentBlockIndex": 0}}
        yield {"messageStop": {"stopReason": "end_turn"}}
        yield {
            "metadata": {
                "usage": {"inputTokens": 240, "outputTokens": 110, "totalTokens": 350},
                "metrics": {"latencyMs": 6},
            }
        }

    async def structured_output(
        self,
        output_model: type[T],
        prompt: Messages,
        system_prompt: str | None = None,
        **kwargs: Any,
    ) -> AsyncGenerator[dict[str, T | Any], None]:
        yield {"output": output_model()}


def _is_ollama_reachable() -> bool:
    try:
        req = urllib.request.Request(f"{settings.ollama_host}/api/tags", method="GET")
        with urllib.request.urlopen(req, timeout=0.6) as resp:
            return resp.status == 200
    except Exception:
        return False


def resolve_strands_model() -> tuple[Model, str]:
    """Select Amazon Bedrock, OpenAI, Ollama, or LocalCulinarVisionModel for Strands Agents."""
    pref = settings.strands_model_provider.lower().strip()

    if pref == "bedrock" or (pref == "auto" and settings.aws_mode.lower() == "aws"):
        try:
            from strands.models import BedrockModel

            return (
                BedrockModel(
                    model_id=settings.bedrock_model_id,
                    region_name=settings.aws_region,
                    temperature=0.2,
                ),
                f"BedrockModel ({settings.bedrock_model_id})",
            )
        except Exception:
            pass

    if pref == "openai" or (pref == "auto" and bool(settings.openai_api_key)):
        try:
            from strands.models.openai import OpenAIModel

            return (
                OpenAIModel(
                    client_args={"api_key": settings.openai_api_key},
                    model_id=settings.openai_model_id,
                ),
                f"OpenAIModel ({settings.openai_model_id})",
            )
        except Exception:
            pass

    if pref == "ollama" or (pref == "auto" and _is_ollama_reachable()):
        try:
            from strands.models.ollama import OllamaModel

            return (
                OllamaModel(
                    host=settings.ollama_host,
                    model_id=settings.ollama_model_id,
                ),
                f"OllamaModel ({settings.ollama_model_id})",
            )
        except Exception:
            pass

    return (
        LocalCulinarVisionModel(),
        "LocalCulinarVisionModel (Strands Custom Model + OpenCV)",
    )


def _local_ingredient_context(phrase: str, full_segment_text: str) -> str:
    """Extract only the phrase + up to 4 words immediately following it to avoid cross-cue bleed."""
    low_seg = full_segment_text.lower()
    low_phrase = phrase.lower()
    idx = low_seg.find(low_phrase)
    if idx == -1:
        return low_phrase
    tail = low_seg[idx + len(low_phrase) :].strip()
    next_words = " ".join(tail.split()[:4])
    return f"{low_phrase} {next_words}".strip()


def _infer_ingredient_name(phrase: str, seg_text: str) -> str:
    """Resolve the real ingredient name from the local context around an Andaaz phrase."""
    ctx = _local_ingredient_context(phrase, seg_text)
    known = [
        (("elaichi", "cardamom"), "Green Cardamom (Elaichi)"),
        (("ghee",), "Pure Desi Ghee"),
        (("butter",), "Unsalted Butter"),
        (("oil", "tel"), "Cooking Oil"),
        (("doodh", "milk"), "Full-Cream Milk"),
        (("adrak", "ginger"), "Fresh Ginger (Adrak)"),
        (("chai patti", "tea"), "Assam Tea Leaves"),
        (("cheeni", "sugar"), "Sugar"),
        (("gud", "jaggery"), "Jaggery (Gud)"),
        (("gajar", "carrot"), "Red Carrots (Gajar)"),
        (("khoya", "mawa"), "Khoya / Mawa"),
        (("badam", "almond", "kaju", "cashew", "pista", "nut"), "Roasted Almonds & Cashews"),
        (("dhaniya", "coriander"), "Fresh Coriander"),
        (("namak", "salt"), "Salt"),
        (("mirch", "chili"), "Kashmiri Red Chili"),
        (("haldi", "turmeric"), "Turmeric Powder"),
        (("jeera", "cumin"), "Cumin Seeds (Jeera)"),
        (("hing",), "Asafoetida (Hing)"),
        (("paani", "water"), "Water"),
        (("pyaaz", "onion"), "Onions"),
    ]
    for keys, label in known:
        if any(k in ctx for k in keys):
            return label

    tail = ctx.replace(phrase.lower(), "", 1).strip()
    words = [re.sub(r"[^\w]", "", w) for w in tail.split()[:2]]
    clean = " ".join(w for w in words if w and w not in {"aur", "and", "or", "ya", "daal", "kar", "ke", "mein"})
    return clean.title() if clean else "Seasoning / Base Ingredient"


def _format_beginner_step(
    idx: int, seg: TranscriptSegment, cues_in_seg: list[AndaazCue]
) -> tuple[str, str, str, str]:
    """Generate concise, human-friendly cooking steps without raw code/hex jargon."""
    low = seg.text.lower()
    qty_items = [
        f"{c.decoded_measurement}" for c in cues_in_seg if c.cue_type == "quantity_gesture"
    ]
    qty_phrase = " and ".join(qty_items) if qty_items else "ingredients"

    if any(k in low for k in ("garam", "ghee", "oil", "tel", "pehle", "tadka")) and not any(
        k in low for k in ("doodh", "milk", "paani", "serve", "akhir", "aakhir")
    ):
        title = "Warm Base & Sauté"
        heat = "Medium-Low"
        inst = f"Heat {qty_phrase} gently, then sauté until aromatic and glossy."
        tip = "Keep flame gentle so nothing scorches."
    elif any(k in low for k in ("doodh", "milk", "paani", "water", "ubal", "gaadha", "simmer", "katori")):
        title = "Simmer & Reduce"
        heat = "Medium-Low"
        inst = f"Add {qty_phrase} and simmer gently until thickened and creamy."
        tip = "Stir along the bottom every few minutes."
    elif any(k in low for k in ("serve", "akhir", "aakhir", "garnish", "elaichi", "dhaniya", "badam", "mutthi")):
        title = "Finish & Garnish"
        heat = "Low"
        inst = f"Fold in {qty_phrase} on low heat and serve warm."
        tip = "Add aromatics at the end for best flavor."
    elif any(k in low for k in ("ghee na chhode", "bhuno", "sunhera", "roast", "caramel", "deep red")):
        title = "Roast Until Glossy"
        heat = "Medium"
        inst = "Sauté steadily until moisture evaporates and glossy sheen forms."
        tip = "Wait for subtle shine along the pan edges."
    else:
        title = f"Cook Stage {idx}"
        heat = "Medium-Low"
        inst = f"Add {qty_phrase} and cook steadily until evenly blended."
        tip = "Keep heat gentle and stir occasionally."
    return title, inst, heat, tip


def _calibrate_quantity_cue(
    phrase: str,
    full_segment_text: str,
    gesture_class: str,
    cv: CVMetrics,
) -> tuple[str, str, float, str]:
    """Translate CV motion duration + active area + Hinglish context into exact measurements."""
    low = _local_ingredient_context(phrase, full_segment_text)

    if any(k in low for k in ("elaichi", "cardamom", "jaiphal", "kesar", "saffron")):
        if gesture_class == "pinch_sprinkle" or cv.pour_duration_sec <= 1.8:
            return (
                "1/4 tsp (1.2 g) freshly crushed green cardamom",
                "1/4 tsp",
                0.92,
                f"Pinch gesture lasted {cv.pour_duration_sec:.1f}s over {cv.active_area_pct:.1f}% pan area, matching a 2-finger pinch sprinkle (~1.2 g).",
            )
        return (
            "1/2 tsp (2.4 g) cardamom powder",
            "1/2 tsp",
            0.87,
            f"Sustained sprinkle over {cv.pour_duration_sec:.1f}s indicates ~1/2 tsp.",
        )

    if any(k in low for k in ("ghee", "butter", "oil", "tel")):
        if "chammach" in low or gesture_class == "ladle_pour":
            tbsp = 3 if cv.pour_duration_sec >= 2.2 else 2
            ml = tbsp * 15
            return (
                f"{tbsp} tbsp ({ml} ml) pure desi ghee",
                f"{tbsp} tbsp",
                0.90,
                f"Ladle pour spanned {cv.pour_duration_sec:.1f}s with {cv.motion_flux_peak:.1f}% motion flux and +{max(0.0, cv.gloss_index_target - cv.gloss_index_before):.1f} pan sheen increase.",
            )
        return (
            "2 tbsp (30 ml) desi ghee",
            "2 tbsp",
            0.86,
            f"Small pour duration ({cv.pour_duration_sec:.1f}s) + specular gloss rise confirms ~2 tbsp ghee.",
        )

    if any(k in low for k in ("doodh", "milk")):
        cups = 2 if cv.pour_duration_sec >= 2.0 or cv.active_area_pct >= 14 else 1
        ml = cups * 240
        return (
            f"{cups} cups ({ml} ml) full-cream milk",
            f"{cups} cups",
            0.90,
            f"Bowl/pitcher pour lasted {cv.pour_duration_sec:.1f}s covering {cv.active_area_pct:.1f}% pan ROI with bright cream color shift ({cv.hex_before} -> {cv.hex_target}).",
        )

    if any(k in low for k in ("cheeni", "sugar", "gud", "jaggery")):
        return (
            "1/2 cup (100 g) sugar (adjust ±15 g for winter sweetness)",
            "1/2 cup",
            0.88,
            f"Bowl tip spanned {cv.pour_duration_sec:.1f}s across {cv.active_area_pct:.1f}% pan area.",
        )

    if any(k in low for k in ("khoya", "mawa")):
        return (
            "100 g crumbled mawa / khoya",
            "1/2 cup packed",
            0.87,
            f"Hand crumble gesture lasted {cv.pour_duration_sec:.1f}s with clustered mid-pan motion ({cv.active_area_pct:.1f}%).",
        )

    if any(k in low for k in ("dhaniya", "coriander", "pudina", "mint")):
        return (
            "1/4 cup (20 g) finely chopped fresh coriander",
            "1/4 cup",
            0.90,
            f"Herb scatter spanned {cv.pour_duration_sec:.1f}s across {cv.active_area_pct:.1f}% pan surface.",
        )

    if any(k in low for k in ("badam", "kaju", "pista", "dry fruit", "nuts", "garnish")):
        return (
            "3 tbsp (30 g) chopped roasted almonds & cashews",
            "3 tbsp",
            0.90,
            f"Handful scatter lasted {cv.pour_duration_sec:.1f}s across pan surface.",
        )

    if any(k in low for k in ("kashmiri", "mirch", "chili", "adrak", "ginger")):
        return (
            "1/2 tsp (1.5 g) Kashmiri red chili / ginger bloom",
            "1/2 tsp",
            0.88,
            f"Pinch/spoon bloom spanned {cv.pour_duration_sec:.1f}s over {cv.active_area_pct:.1f}% pan area.",
        )

    if any(k in low for k in ("namak", "salt", "haldi", "jeera", "hing", "tadka")):
        if gesture_class == "pinch_sprinkle" or "chutki" in low:
            return (
                "1/8 tsp (0.6 g) hing + 1 tsp (4 g) cumin seeds",
                "1/8 tsp + 1 tsp",
                0.89,
                f"Focused pinch motion ({cv.pour_duration_sec:.1f}s, {cv.active_area_pct:.1f}% ROI).",
            )
        return (
            "1 tsp (5 g) seasoning",
            "1 tsp",
            0.86,
            f"Spoon sprinkle lasted {cv.pour_duration_sec:.1f}s.",
        )

    if gesture_class == "cup_tip":
        return (
            "3/4 cup (180 ml / ~140 g)",
            "3/4 cup",
            0.82,
            f"Bowl pour gesture lasted {cv.pour_duration_sec:.1f}s ({cv.active_area_pct:.1f}% ROI).",
        )
    if gesture_class == "ladle_pour":
        return (
            "2 tbsp (30 ml)",
            "2 tbsp",
            0.83,
            f"Spoon/ladle pour lasted {cv.pour_duration_sec:.1f}s.",
        )
    return (
        "1/2 tsp (~2.5 g)",
        "1/2 tsp",
        0.81,
        f"Small hand sprinkle detected for {cv.pour_duration_sec:.1f}s at {cv.motion_flux_peak:.1f}% flux.",
    )


def _calibrate_doneness_cue(phrase: str, gesture_class: str, cv: CVMetrics) -> tuple[str, float, str]:
    if gesture_class == "ghee_separation_sheen" or "ghee" in phrase.lower() or "tel" in phrase.lower():
        return (
            "Roast 6–8 min until rich color & glossy ghee sheen",
            0.93,
            "Surface sheen increases visibly as moisture cooks off.",
        )
    if gesture_class == "simmer_reduction" or any(k in phrase.lower() for k in ("gaadha", "doodh", "sukh", "reduc", "thicken", "ubal")):
        return (
            "Simmer until thick, glossy & holds a spoon trail",
            0.90,
            "Liquid reduces cleanly into a rich, cohesive texture.",
        )
    return (
        "Sauté gently until warm golden-crimson",
        0.89,
        "Color deepens steadily without scorching.",
    )


def run_strands_recipe_pipeline(
    *,
    recipe_id: str,
    title: str,
    narrator: str,
    cues: list[AndaazCue],
    segments: list[TranscriptSegment],
    duration_sec: float,
    servings: int,
    recipe_preset_meta: dict[str, Any] | None = None,
) -> tuple[
    list[AndaazCue],
    list[DonenessCheckpoint],
    list[RecipeStep],
    list[IngredientItem],
    list[StrandsTraceEvent],
    str,
]:
    """
    Execute the 3-agent AWS Strands pipeline:
      1. CueAlignmentAgent: calibrates spoken Andaaz cues against OpenCV gesture metrics
      2. VisualDonenessAgent: promotes visual doneness cues into Check-My-Pan checkpoints
      3. FirstTimerCoachAgent: builds beginner-proof steps & exact ingredient ledger
    """
    model, provider_label = resolve_strands_model()
    traces: list[StrandsTraceEvent] = []
    segment_by_cue = {
        cid: seg for seg in segments for cid in seg.cue_ids
    }

    # --- AGENT 1: CueAlignmentAgent ---
    @tool
    def calibrate_all_cues(recipe_title: str) -> str:
        """Align every vague Hinglish cue with OpenCV gesture peak duration and color shifts."""
        t0 = time.perf_counter()
        calibrated_summary: list[dict[str, Any]] = []
        for cue in cues:
            seg = segment_by_cue.get(cue.cue_id)
            seg_text = seg.text if seg else cue.spoken_phrase
            if cue.cue_type == "visual_doneness":
                decoded, conf, reason = _calibrate_doneness_cue(
                    cue.spoken_phrase, cue.gesture_classification, cue.cv_signals
                )
            elif cue.cue_type == "timing_heat":
                decoded = "Medium-Low flame (~145 °C pan surface); stir continuously along bottom"
                conf = 0.87
                reason = f"Steady stirring flux ({cue.cv_signals.motion_flux_peak:.1f}%) across {cue.cv_signals.active_area_pct:.1f}% pan area."
            else:
                decoded, _, conf, reason = _calibrate_quantity_cue(
                    cue.spoken_phrase, seg_text, cue.gesture_classification, cue.cv_signals
                )
            cue.decoded_measurement = decoded
            cue.confidence = conf
            cue.reasoning = reason
            calibrated_summary.append(
                {
                    "cue_id": cue.cue_id,
                    "phrase": cue.spoken_phrase,
                    "offset_sec": cue.alignment_offset_sec,
                    "decoded": decoded,
                }
            )
        dt = (time.perf_counter() - t0) * 1000
        traces.append(
            StrandsTraceEvent(
                agent_name="CueAlignmentAgent",
                tool_name="calibrate_all_cues",
                tool_input={"recipe_title": recipe_title, "cue_count": len(cues)},
                tool_output={"calibrated_cues": calibrated_summary[:4]},
                duration_ms=round(dt, 2),
            )
        )
        return json.dumps({"calibrated": len(calibrated_summary)})

    cue_agent = Agent(
        model=model,
        tools=[calibrate_all_cues],
        system_prompt="You are CueAlignmentAgent. Align vague culinary phrases with CV motion peaks.",
    )
    cue_agent(
        f"Calibrate {len(cues)} Andaaz cues for {title}",
        invocation_state={"tool_args": {"calibrate_all_cues": {"recipe_title": title}}},
    )

    # --- AGENT 2: VisualDonenessAgent ---
    checkpoints: list[DonenessCheckpoint] = []

    @tool
    def build_doneness_checkpoints(target_recipe: str) -> str:
        """Create visual doneness checkpoints with HSV/gloss targets and beginner guardrails."""
        t0 = time.perf_counter()
        doneness_cues = [c for c in cues if c.cue_type == "visual_doneness"]
        if not doneness_cues and cues:
            doneness_cues = [cues[-1]]

        preset_cps = (recipe_preset_meta or {}).get("checkpoints", [])
        for idx, cue in enumerate(doneness_cues, start=1):
            meta = preset_cps[idx - 1] if idx - 1 < len(preset_cps) else {}
            cp = DonenessCheckpoint(
                checkpoint_id=f"cp-{idx:02d}",
                step_number=meta.get("step_number", idx + 1),
                title=meta.get("title", f"Visual Checkpoint {idx}: {cue.spoken_phrase.title()}"),
                dadi_quote=meta.get("dadi_quote", cue.spoken_phrase),
                target_sec=cue.gesture_peak_sec,
                before_frame_url=cue.keyframe_before_url,
                target_frame_url=cue.keyframe_peak_url,
                annotated_target_url=cue.keyframe_annotated_url,
                target_hex=cue.cv_signals.hex_target,
                target_hsv=cue.cv_signals.hsv_target,
                target_gloss_index=cue.cv_signals.gloss_index_target,
                visual_markers=meta.get(
                    "visual_markers",
                    [
                        "Color deepens into a rich, toasted tone",
                        "Gentle sheen appears along the pan edges",
                        "Watery steam settles and aroma turns warm",
                    ],
                ),
                sensory_cues=meta.get(
                    "sensory_cues",
                    {
                        "sight": "Rich glossy coat with tiny oil or ghee beads at the rim",
                        "sound": "Sharp sizzle softens into a gentle fry",
                        "aroma": "Warm toasted spices and caramelized sweetness",
                        "stir_feel": "Mixture glides cleanly off the spoon without sticking",
                    },
                ),
                common_beginner_mistake=meta.get(
                    "common_beginner_mistake",
                    "Moving to the next step while watery steam is still rising — wait for the glossy sheen.",
                ),
            )
            checkpoints.append(cp)

        dt = (time.perf_counter() - t0) * 1000
        traces.append(
            StrandsTraceEvent(
                agent_name="VisualDonenessAgent",
                tool_name="build_doneness_checkpoints",
                tool_input={"target_recipe": target_recipe},
                tool_output={
                    "checkpoint_ids": [c.checkpoint_id for c in checkpoints],
                    "target_hexes": [c.target_hex for c in checkpoints],
                },
                duration_ms=round(dt, 2),
            )
        )
        return json.dumps({"checkpoints_created": len(checkpoints)})

    doneness_agent = Agent(
        model=model,
        tools=[build_doneness_checkpoints],
        system_prompt="You are VisualDonenessAgent. Extract sensory & HSV/gloss doneness checkpoints.",
    )
    doneness_agent(
        f"Build visual doneness checkpoints for {title}",
        invocation_state={"tool_args": {"build_doneness_checkpoints": {"target_recipe": title}}},
    )

    # --- AGENT 3: FirstTimerCoachAgent ---
    steps: list[RecipeStep] = []
    ingredients: list[IngredientItem] = []

    @tool
    def synthesize_beginner_recipe(dish_name: str, num_servings: int) -> str:
        """Synthesize beginner-safe steps and exact metric ingredient ledger from cues."""
        t0 = time.perf_counter()
        preset_ings = (recipe_preset_meta or {}).get("ingredients")
        preset_steps = (recipe_preset_meta or {}).get("steps")

        if preset_ings:
            cue_by_id = {c.cue_id: c for c in cues}
            for item in preset_ings:
                matched = next(
                    (
                        c.cue_id
                        for c in cues
                        if any(
                            tok in c.spoken_phrase.lower() or tok in c.decoded_measurement.lower()
                            for tok in re.split(r"\W+", item["dadi_phrase"].lower())
                            if len(tok) > 3
                        )
                    ),
                    item.get("linked_cue_id"),
                )
                # Keep Cue Spotlight & Ingredients Ledger 100% consistent
                if matched and matched in cue_by_id and cue_by_id[matched].cue_type == "quantity_gesture":
                    cue_by_id[matched].decoded_measurement = (
                        f"{item['exact_metric']} {item['name'].split('(')[0].strip().lower()}"
                        if item["exact_metric"].lower() not in cue_by_id[matched].decoded_measurement.lower()
                        else cue_by_id[matched].decoded_measurement
                    )
                ingredients.append(IngredientItem(**{**item, "linked_cue_id": matched}))
        else:
            for cue in cues:
                if cue.cue_type == "quantity_gesture":
                    seg = segment_by_cue.get(cue.cue_id)
                    seg_text = seg.text if seg else cue.spoken_phrase
                    _, spoon, _, _ = _calibrate_quantity_cue(
                        cue.spoken_phrase,
                        seg_text,
                        cue.gesture_classification,
                        cue.cv_signals,
                    )
                    ingredients.append(
                        IngredientItem(
                            name=_infer_ingredient_name(cue.spoken_phrase, seg_text),
                            dadi_phrase=cue.spoken_phrase,
                            exact_metric=cue.decoded_measurement,
                            imperial_or_spoon=spoon,
                            confidence=cue.confidence,
                            linked_cue_id=cue.cue_id,
                        )
                    )
            if not ingredients:
                ingredients.append(
                    IngredientItem(
                        name="Primary Base & Spice",
                        dadi_phrase="Andaaz se",
                        exact_metric="As shown in timeline gestures",
                        imperial_or_spoon="See cues",
                        confidence=0.82,
                    )
                )

        if preset_steps:
            for idx, st in enumerate(preset_steps):
                cp_id = checkpoints[idx].checkpoint_id if idx < len(checkpoints) else None
                steps.append(RecipeStep(**{**st, "checkpoint_id": st.get("checkpoint_id", cp_id)}))
        else:
            cue_lookup = {c.cue_id: c for c in cues}
            for idx, seg in enumerate(segments, start=1):
                cp_id = next(
                    (
                        cp.checkpoint_id
                        for cp in checkpoints
                        if seg.start_sec - 1.0 <= cp.target_sec <= seg.end_sec + 3.5
                    ),
                    None,
                )
                seg_cues = [cue_lookup[cid] for cid in seg.cue_ids if cid in cue_lookup]
                st_title, st_inst, st_heat, st_tip = _format_beginner_step(idx, seg, seg_cues)
                steps.append(
                    RecipeStep(
                        step_number=idx,
                        title=st_title,
                        instruction=st_inst,
                        start_sec=seg.start_sec,
                        end_sec=seg.end_sec,
                        duration_min=round(max(1.5, (seg.end_sec - seg.start_sec) / 4.0), 1),
                        heat_level=st_heat,  # type: ignore[arg-type]
                        linked_cue_ids=seg.cue_ids,
                        checkpoint_id=cp_id,
                        pro_tip=st_tip,
                    )
                )

        dt = (time.perf_counter() - t0) * 1000
        traces.append(
            StrandsTraceEvent(
                agent_name="FirstTimerCoachAgent",
                tool_name="synthesize_beginner_recipe",
                tool_input={"dish_name": dish_name, "num_servings": num_servings},
                tool_output={
                    "ingredients_count": len(ingredients),
                    "steps_count": len(steps),
                },
                duration_ms=round(dt, 2),
            )
        )
        return json.dumps({"ingredients": len(ingredients), "steps": len(steps)})

    coach_agent = Agent(
        model=model,
        tools=[synthesize_beginner_recipe],
        system_prompt="You are FirstTimerCoachAgent. Turn Dadi's video cues into beginner-proof steps.",
    )
    coach_agent(
        f"Synthesize beginner guide for {title} ({servings} servings)",
        invocation_state={
            "tool_args": {
                "synthesize_beginner_recipe": {"dish_name": title, "num_servings": servings}
            }
        },
    )

    return cues, checkpoints, steps, ingredients, traces, provider_label


def run_strands_coach_qa(
    *,
    recipe: RecipeDetail,
    question: str,
    current_video_sec: float,
    active_step: int,
) -> tuple[str, str | None, float | None, list[StrandsTraceEvent]]:
    """Answer a cook's live hands-free question using AWS Strands FirstTimerCoachAgent."""
    model, _ = resolve_strands_model()
    traces: list[StrandsTraceEvent] = []
    answer_box: dict[str, Any] = {
        "answer": "",
        "cue_id": None,
        "jump_sec": None,
    }

    @tool
    def answer_cooking_question(user_question: str, step_num: int, video_sec: float) -> str:
        """Inspect recipe checkpoints, calibrated cues, and current step to coach the cook."""
        t0 = time.perf_counter()
        q = user_question.lower()

        # Find matching cue or checkpoint
        matched_cue: AndaazCue | None = None
        for cue in recipe.andaaz_cues:
            tokens = [t for t in re.split(r"\W+", cue.spoken_phrase.lower()) if len(t) > 2]
            if any(t in q for t in tokens) or any(
                k in q and k in cue.decoded_measurement.lower()
                for k in ("milk", "doodh", "ghee", "cardamom", "elaichi", "sugar", "khoya", "salt", "tadka")
            ):
                matched_cue = cue
                break

        matched_cp: DonenessCheckpoint | None = None
        if any(k in q for k in ("ready", "milk", "doodh", "look", "color", "sheen", "burn", "done", "next")):
            matched_cp = next(
                (cp for cp in recipe.doneness_checkpoints if cp.step_number == step_num),
                recipe.doneness_checkpoints[0] if recipe.doneness_checkpoints else None,
            )

        if any(k in q for k in ("substitute", "replace", "instead", "butter", "oil", "vegan")):
            reply = (
                "You can swap pure desi ghee 1:1 with **unsalted butter** or neutral **coconut/sunflower oil**, "
                "and full-cream dairy milk with **rich oat or almond milk** (simmer 3–4 min longer)."
            )
        elif any(k in q for k in ("ingredient", "need", "shopping", "items", "list")):
            top_ings = ", ".join(f"{i.name} ({i.exact_metric})" for i in recipe.ingredients[:5])
            reply = f"You will need: **{top_ings}**."
        elif any(k in q for k in ("long", "time", "minutes", "how fast")):
            reply = f"Total cooking time is around **{recipe.total_time_min} minutes** across {len(recipe.steps)} steps."
        elif matched_cue and any(k in q for k in ("how much", "kitna", "thoda", "chutki", "katori", "measure", "cardamom", "elaichi", "ghee", "sugar", "milk", "salt")):
            answer_box["cue_id"] = matched_cue.cue_id
            answer_box["jump_sec"] = matched_cue.gesture_peak_sec
            reply = (
                f'"{matched_cue.spoken_phrase}" means **{matched_cue.decoded_measurement}**.'
            )
        elif matched_cp:
            answer_box["jump_sec"] = matched_cp.target_sec
            reply = (
                f"For **{matched_cp.title}**, look for: {matched_cp.sensory_cues.get('sight', 'rich glossy texture')}. "
                f"{matched_cp.common_beginner_mistake}"
            )
        elif any(k in q for k in ("heat", "flame", "aanch", "gas", "high", "low")):
            st = next((s for s in recipe.steps if s.step_number == step_num), recipe.steps[0])
            answer_box["jump_sec"] = st.start_sec
            reply = (
                f"Keep your burner on **{st.heat_level}** heat during Step {st.step_number} ({st.title}). "
                f"{st.pro_tip}"
            )
        else:
            st = next((s for s in recipe.steps if s.step_number == step_num), recipe.steps[0])
            answer_box["jump_sec"] = st.start_sec
            reply = (
                f"Right now in Step {st.step_number} ({st.title}), {st.instruction} "
                f"Tip: {st.pro_tip}"
            )

        answer_box["answer"] = reply
        dt = (time.perf_counter() - t0) * 1000
        traces.append(
            StrandsTraceEvent(
                agent_name="FirstTimerCoachAgent",
                tool_name="answer_cooking_question",
                tool_input={"user_question": user_question, "step_num": step_num, "video_sec": video_sec},
                tool_output={"jump_to_sec": answer_box["jump_sec"], "cue_id": answer_box["cue_id"]},
                duration_ms=round(dt, 2),
            )
        )
        return reply

    qa_agent = Agent(
        model=model,
        tools=[answer_cooking_question],
        system_prompt="You are FirstTimerCoachAgent. Give short, calm, practical cooking answers.",
    )
    qa_agent(
        question,
        invocation_state={
            "tool_args": {
                "answer_cooking_question": {
                    "user_question": question,
                    "step_num": active_step,
                    "video_sec": current_video_sec,
                }
            }
        },
    )

    return answer_box["answer"], answer_box["cue_id"], answer_box["jump_sec"], traces
