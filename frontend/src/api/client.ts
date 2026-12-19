import type {
  AskCoachResponse,
  JobStatusResponse,
  PanCheckResponse,
  RecipeDetail,
  RecipeSummary,
} from '../types/recipe';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export function getSessionId(): string {
  const key = 'andaaz_se_session_id';
  try {
    let existing = window.localStorage.getItem(key);
    if (!existing) {
      existing =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID().replace(/-/g, '')
          : `s${Date.now()}${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(key, existing);
    }
    return existing;
  } catch {
    return 'browser-session';
  }
}

export function resolveMediaUrl(path: string): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${API_BASE}${path}`;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {});
  headers.set('X-Session-Id', getSessionId());
  const res = await fetch(`${API_BASE}${url}`, { ...init, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (data?.detail) message = data.detail;
    } catch {
      const text = await res.text();
      if (text) message = text;
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function listRecipes(): Promise<RecipeSummary[]> {
  return apiFetch<RecipeSummary[]>('/api/recipes');
}

export async function getRecipe(recipeId: string): Promise<RecipeDetail> {
  return apiFetch<RecipeDetail>(`/api/recipes/${encodeURIComponent(recipeId)}`);
}

export async function deleteRecipe(recipeId: string): Promise<void> {
  await apiFetch<{ status: string }>(`/api/recipes/${encodeURIComponent(recipeId)}`, {
    method: 'DELETE',
  });
}

export async function analyzeSampleRecipe(sampleId: string): Promise<RecipeDetail> {
  return apiFetch<RecipeDetail>(`/api/samples/${encodeURIComponent(sampleId)}/analyze`, {
    method: 'POST',
  });
}

export async function uploadAndAnalyzeWithProgress(
  params: {
    file: File;
    title: string;
    narrator: string;
    servings: number;
    transcriptText: string;
  },
  onProgress: (stageLabel: string, pct: number) => void
): Promise<RecipeDetail> {
  onProgress('Checking upload permissions...', 8);
  const presign = await apiFetch<{
    recipe_id: string;
    s3_key: string;
    upload_url: string;
    method: 'PUT' | 'POST_FALLBACK';
  }>('/api/uploads/presign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: params.file.name,
      content_type: params.file.type || 'video/mp4',
      file_size_bytes: params.file.size,
    }),
  });

  let job: JobStatusResponse;
  if (presign.method === 'PUT') {
    onProgress('Uploading directly to Amazon S3...', 20);
    const putRes = await fetch(presign.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': params.file.type || 'video/mp4' },
      body: params.file,
    });
    if (!putRes.ok) {
      throw new Error(`Direct S3 upload failed (${putRes.status})`);
    }
    job = await apiFetch<JobStatusResponse>('/api/jobs/analyze-s3', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipe_id: presign.recipe_id,
        s3_key: presign.s3_key,
        title: params.title,
        narrator: params.narrator,
        servings: params.servings,
        transcript_text: params.transcriptText,
      }),
    });
  } else {
    onProgress('Uploading video...', 18);
    const fd = new FormData();
    fd.append('video', params.file);
    fd.append('recipe_id', presign.recipe_id);
    fd.append('title', params.title);
    fd.append('narrator', params.narrator);
    fd.append('servings', String(params.servings));
    fd.append('transcript_text', params.transcriptText);
    job = await apiFetch<JobStatusResponse>('/api/recipes/analyze-async', {
      method: 'POST',
      body: fd,
    });
  }

  onProgress(job.stage_label || 'Queued...', job.progress_pct);

  for (let i = 0; i < 240; i++) {
    await new Promise((r) => setTimeout(r, 450));
    const status = await apiFetch<JobStatusResponse>(
      `/api/jobs/${encodeURIComponent(job.job_id)}`
    );
    onProgress(status.stage_label, status.progress_pct);
    if (status.status === 'COMPLETED' && status.recipe) {
      return status.recipe;
    }
    if (status.status === 'FAILED') {
      throw new Error(status.error || 'Video analysis failed.');
    }
  }

  throw new Error('Analysis timed out. Please try a shorter video clip.');
}

export async function checkMyPan(params: {
  recipeId: string;
  checkpointId: string;
  file?: File;
  presetStage?: 'early' | 'almost' | 'target';
}): Promise<PanCheckResponse> {
  const fd = new FormData();
  fd.append('checkpoint_id', params.checkpointId);
  if (params.file) fd.append('image', params.file);
  if (params.presetStage) fd.append('preset_stage', params.presetStage);
  return apiFetch<PanCheckResponse>(
    `/api/recipes/${encodeURIComponent(params.recipeId)}/check-pan`,
    { method: 'POST', body: fd }
  );
}

export async function askCoach(params: {
  recipeId: string;
  question: string;
  currentVideoSec: number;
  activeStep: number;
}): Promise<AskCoachResponse> {
  return apiFetch<AskCoachResponse>(
    `/api/recipes/${encodeURIComponent(params.recipeId)}/ask`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: params.question,
        current_video_sec: params.currentVideoSec,
        active_step: params.activeStep,
      }),
    }
  );
}
