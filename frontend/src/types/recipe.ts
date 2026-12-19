export interface TranscriptWord {
  word: string;
  start_sec: number;
  end_sec: number;
  confidence: number;
  is_vague_cue: boolean;
}

export interface TranscriptSegment {
  segment_id: string;
  start_sec: number;
  end_sec: number;
  text: string;
  speaker: string;
  has_andaaz_cue: boolean;
  cue_ids: string[];
  words: TranscriptWord[];
}

export interface CVMetrics {
  motion_flux_peak: number;
  active_area_pct: number;
  pour_duration_sec: number;
  hsv_before: number[];
  hsv_target: number[];
  hex_before: string;
  hex_target: string;
  gloss_index_before: number;
  gloss_index_target: number;
  texture_energy_delta: number;
}

export interface AndaazCue {
  cue_id: string;
  spoken_phrase: string;
  cue_type: 'quantity_gesture' | 'visual_doneness' | 'timing_heat';
  speech_start_sec: number;
  speech_end_sec: number;
  gesture_peak_sec: number;
  alignment_offset_sec: number;
  gesture_classification: string;
  cv_signals: CVMetrics;
  decoded_measurement: string;
  confidence: number;
  reasoning: string;
  keyframe_before_url: string;
  keyframe_peak_url: string;
  keyframe_annotated_url: string;
  s3_keyframe_uri: string;
}

export interface DonenessCheckpoint {
  checkpoint_id: string;
  step_number: number;
  title: string;
  dadi_quote: string;
  target_sec: number;
  before_frame_url: string;
  target_frame_url: string;
  annotated_target_url: string;
  target_hex: string;
  target_hsv: number[];
  target_gloss_index: number;
  visual_markers: string[];
  sensory_cues: Record<string, string>;
  common_beginner_mistake: string;
}

export interface RecipeStep {
  step_number: number;
  title: string;
  instruction: string;
  start_sec: number;
  end_sec: number;
  duration_min: number;
  heat_level: 'Low' | 'Medium-Low' | 'Medium' | 'High';
  linked_cue_ids: string[];
  checkpoint_id: string | null;
  pro_tip: string;
}

export interface IngredientItem {
  name: string;
  dadi_phrase: string;
  exact_metric: string;
  imperial_or_spoon: string;
  confidence: number;
  linked_cue_id: string | null;
}

export interface StrandsTraceEvent {
  agent_name: string;
  tool_name: string;
  tool_input: Record<string, unknown>;
  tool_output: Record<string, unknown>;
  duration_ms: number;
  status: 'completed' | 'fallback' | 'error';
}

export interface S3ObjectInfo {
  key: string;
  size_bytes: number;
  content_type: string;
  uri: string;
}

export interface AWSTelemetrySnapshot {
  aws_mode: string;
  region: string;
  s3_bucket: string;
  dynamodb_table: string;
  s3_objects: S3ObjectInfo[];
  transcribe_job_name: string;
  transcribe_status: string;
  transcribe_sample_json: Record<string, unknown>;
  dynamodb_item_preview: Record<string, unknown>;
  strands_provider: string;
  strands_agent_traces: StrandsTraceEvent[];
  pipeline_timing_ms: Record<string, number>;
}

export interface RecipeDetail {
  recipe_id: string;
  title: string;
  subtitle: string;
  narrator: string;
  language_mix: string;
  servings: number;
  total_time_min: number;
  difficulty_for_beginners: string;
  duration_sec: number;
  video_url: string;
  source_s3_uri: string;
  owner_id?: string;
  is_sample?: boolean;
  transcript_segments: TranscriptSegment[];
  andaaz_cues: AndaazCue[];
  doneness_checkpoints: DonenessCheckpoint[];
  steps: RecipeStep[];
  ingredients: IngredientItem[];
  aws_telemetry: AWSTelemetrySnapshot;
  created_at: string;
}

export interface RecipeSummary {
  recipe_id: string;
  title: string;
  subtitle: string;
  narrator: string;
  servings: number;
  total_time_min: int_like;
  cue_count: number;
  checkpoint_count: number;
  duration_sec: number;
  source_s3_uri: string;
  owner_id?: string;
  is_sample?: boolean;
  created_at: string;
}

export interface JobStatusResponse {
  job_id: string;
  recipe_id: string;
  status: 'QUEUED' | 'TRANSCRIBING' | 'ANALYZING_CV' | 'RUNNING_STRANDS' | 'COMPLETED' | 'FAILED';
  progress_pct: number;
  stage_label: string;
  error?: string | null;
  recipe?: RecipeDetail | null;
}

type int_like = number;

export interface PanCheckResponse {
  checkpoint_id: string;
  checkpoint_title: string;
  readiness_score: number;
  verdict: 'TOO_EARLY' | 'ALMOST_READY' | 'READY_FOR_NEXT_STEP' | 'OVERCOOKED_RISK';
  headline: string;
  coaching_tip: string;
  color_distance_delta: number;
  gloss_delta: number;
  user_hex: string;
  target_hex: string;
  user_gloss_index: number;
  target_gloss_index: number;
  comparison_overlay_url: string;
  strands_trace: StrandsTraceEvent[];
}

export interface AskCoachResponse {
  answer: string;
  referenced_cue_id: string | null;
  jump_to_sec: number | null;
  strands_trace: StrandsTraceEvent[];
}
