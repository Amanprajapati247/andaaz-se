from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


class TranscriptWord(BaseModel):
    word: str
    start_sec: float
    end_sec: float
    confidence: float = 0.96
    is_vague_cue: bool = False


class TranscriptSegment(BaseModel):
    segment_id: str
    start_sec: float
    end_sec: float
    text: str
    speaker: str = "Dadi"
    has_andaaz_cue: bool = False
    cue_ids: list[str] = Field(default_factory=list)
    words: list[TranscriptWord] = Field(default_factory=list)


class CVMetrics(BaseModel):
    motion_flux_peak: float
    active_area_pct: float
    pour_duration_sec: float
    hsv_before: list[float]
    hsv_target: list[float]
    hex_before: str
    hex_target: str
    gloss_index_before: float
    gloss_index_target: float
    texture_energy_delta: float


class AndaazCue(BaseModel):
    cue_id: str
    spoken_phrase: str
    cue_type: Literal["quantity_gesture", "visual_doneness", "timing_heat"]
    speech_start_sec: float
    speech_end_sec: float
    gesture_peak_sec: float
    alignment_offset_sec: float
    gesture_classification: str
    cv_signals: CVMetrics
    decoded_measurement: str
    confidence: float
    reasoning: str
    keyframe_before_url: str
    keyframe_peak_url: str
    keyframe_annotated_url: str
    s3_keyframe_uri: str


class DonenessCheckpoint(BaseModel):
    checkpoint_id: str
    step_number: int
    title: str
    dadi_quote: str
    target_sec: float
    before_frame_url: str
    target_frame_url: str
    annotated_target_url: str
    target_hex: str
    target_hsv: list[float]
    target_gloss_index: float
    visual_markers: list[str]
    sensory_cues: dict[str, str]
    common_beginner_mistake: str


class RecipeStep(BaseModel):
    step_number: int
    title: str
    instruction: str
    start_sec: float
    end_sec: float
    duration_min: float
    heat_level: Literal["Low", "Medium-Low", "Medium", "High"]
    linked_cue_ids: list[str] = Field(default_factory=list)
    checkpoint_id: str | None = None
    pro_tip: str


class IngredientItem(BaseModel):
    name: str
    dadi_phrase: str
    exact_metric: str
    imperial_or_spoon: str
    confidence: float
    linked_cue_id: str | None = None


class StrandsTraceEvent(BaseModel):
    agent_name: str
    tool_name: str
    tool_input: dict[str, Any] = Field(default_factory=dict)
    tool_output: dict[str, Any] = Field(default_factory=dict)
    duration_ms: float
    status: Literal["completed", "fallback", "error"] = "completed"


class S3ObjectInfo(BaseModel):
    key: str
    size_bytes: int
    content_type: str
    uri: str


class AWSTelemetrySnapshot(BaseModel):
    aws_mode: str
    region: str
    s3_bucket: str
    dynamodb_table: str
    s3_objects: list[S3ObjectInfo] = Field(default_factory=list)
    transcribe_job_name: str
    transcribe_status: str
    transcribe_sample_json: dict[str, Any] = Field(default_factory=dict)
    dynamodb_item_preview: dict[str, Any] = Field(default_factory=dict)
    strands_provider: str
    strands_agent_traces: list[StrandsTraceEvent] = Field(default_factory=list)
    pipeline_timing_ms: dict[str, float] = Field(default_factory=dict)


class RecipeDetail(BaseModel):
    recipe_id: str
    title: str
    subtitle: str
    narrator: str
    language_mix: str
    servings: int
    total_time_min: int
    difficulty_for_beginners: str
    duration_sec: float
    video_url: str
    source_s3_uri: str
    owner_id: str = "public"
    is_sample: bool = False
    transcript_segments: list[TranscriptSegment]
    andaaz_cues: list[AndaazCue]
    doneness_checkpoints: list[DonenessCheckpoint]
    steps: list[RecipeStep]
    ingredients: list[IngredientItem]
    aws_telemetry: AWSTelemetrySnapshot
    created_at: str


class RecipeSummary(BaseModel):
    recipe_id: str
    title: str
    subtitle: str
    narrator: str
    servings: int
    total_time_min: int
    cue_count: int
    checkpoint_count: int
    duration_sec: float
    source_s3_uri: str
    owner_id: str = "public"
    is_sample: bool = False
    created_at: str


class PresignUploadRequest(BaseModel):
    filename: str
    content_type: str = "video/mp4"
    file_size_bytes: int


class PresignUploadResponse(BaseModel):
    recipe_id: str
    s3_key: str
    upload_url: str
    method: Literal["PUT", "POST_FALLBACK"]
    expires_in_sec: int = 900


class AsyncAnalyzeStartRequest(BaseModel):
    recipe_id: str | None = None
    s3_key: str | None = None
    title: str = "Homemade Winter Recipe"
    narrator: str = "Home Cook"
    servings: int = 4
    transcript_text: str = ""


class JobStatusResponse(BaseModel):
    job_id: str
    recipe_id: str
    status: Literal["QUEUED", "TRANSCRIBING", "ANALYZING_CV", "RUNNING_STRANDS", "COMPLETED", "FAILED"]
    progress_pct: int
    stage_label: str
    error: str | None = None
    recipe: RecipeDetail | None = None


class PanCheckResponse(BaseModel):
    checkpoint_id: str
    checkpoint_title: str
    readiness_score: float
    verdict: Literal["TOO_EARLY", "ALMOST_READY", "READY_FOR_NEXT_STEP", "OVERCOOKED_RISK"]
    headline: str
    coaching_tip: str
    color_distance_delta: float
    gloss_delta: float
    user_hex: str
    target_hex: str
    user_gloss_index: float
    target_gloss_index: float
    comparison_overlay_url: str
    strands_trace: list[StrandsTraceEvent] = Field(default_factory=list)


class AskCoachRequest(BaseModel):
    question: str
    current_video_sec: float = 0.0
    active_step: int = 1


class AskCoachResponse(BaseModel):
    answer: str
    referenced_cue_id: str | None = None
    jump_to_sec: float | None = None
    strands_trace: list[StrandsTraceEvent] = Field(default_factory=list)
