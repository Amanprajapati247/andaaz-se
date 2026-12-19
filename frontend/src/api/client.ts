import type { AskCoachResponse, PanCheckResponse, RecipeDetail, RecipeSummary } from '../types/recipe';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export function resolveMediaUrl(path: string): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${API_BASE}${path}`;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, init);
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(detail || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function listRecipes(): Promise<RecipeSummary[]> {
  return apiFetch<RecipeSummary[]>('/api/recipes');
}

export async function getRecipe(recipeId: string): Promise<RecipeDetail> {
  return apiFetch<RecipeDetail>(`/api/recipes/${encodeURIComponent(recipeId)}`);
}

export async function analyzeSampleRecipe(sampleId: string): Promise<RecipeDetail> {
  return apiFetch<RecipeDetail>(`/api/samples/${encodeURIComponent(sampleId)}/analyze`, {
    method: 'POST',
  });
}

export async function uploadAndAnalyzeRecipe(params: {
  file: File;
  title: string;
  narrator: string;
  servings: number;
  transcriptText: string;
}): Promise<RecipeDetail> {
  const fd = new FormData();
  fd.append('video', params.file);
  fd.append('title', params.title);
  fd.append('narrator', params.narrator);
  fd.append('servings', String(params.servings));
  fd.append('transcript_text', params.transcriptText);
  return apiFetch<RecipeDetail>('/api/recipes/analyze', {
    method: 'POST',
    body: fd,
  });
}

export async function checkMyPan(params: {
  recipeId: string;
  checkpointId: string;
  file?: File;
  presetStage?: 'early' | 'almost' | 'target';
}): Promise<PanCheckResponse> {
  const fd = new FormData();
  fd.append('checkpoint_id', params.checkpointId);
  if (params.file) {
    fd.append('image', params.file);
  }
  if (params.presetStage) {
    fd.append('preset_stage', params.presetStage);
  }
  return apiFetch<PanCheckResponse>(
    `/api/recipes/${encodeURIComponent(params.recipeId)}/check-pan`,
    {
      method: 'POST',
      body: fd,
    }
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
