import React, { useState } from 'react';
import { Camera, CheckCircle2, Flame, Loader2, PlayCircle, Upload } from 'lucide-react';
import type { DonenessCheckpoint, PanCheckResponse } from '../types/recipe';
import { checkMyPan, resolveMediaUrl } from '../api/client';
import { formatShortTime } from '../utils/format';

interface DonenessCheckpointsPanelProps {
  recipeId: string;
  checkpoints: DonenessCheckpoint[];
  onSeekVideo: (sec: number) => void;
}

export const DonenessCheckpointsPanel: React.FC<DonenessCheckpointsPanelProps> = ({
  recipeId,
  checkpoints,
  onSeekVideo,
}) => {
  const [selectedCpId, setSelectedCpId] = useState<string>(
    checkpoints[0]?.checkpoint_id ?? ''
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PanCheckResponse | null>(null);

  const activeCp =
    checkpoints.find((c) => c.checkpoint_id === selectedCpId) ?? checkpoints[0] ?? null;

  if (!activeCp) return null;

  const runPanCheck = async (opts: {
    file?: File;
    presetStage?: 'early' | 'almost' | 'target';
  }) => {
    setLoading(true);
    setError(null);
    try {
      const resp = await checkMyPan({
        recipeId,
        checkpointId: activeCp.checkpoint_id,
        file: opts.file,
        presetStage: opts.presetStage,
      });
      setResult(resp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check pan.');
    } finally {
      setLoading(false);
    }
  };

  const verdictLabel = (verdict: PanCheckResponse['verdict']) => {
    switch (verdict) {
      case 'READY_FOR_NEXT_STEP':
        return { text: 'Ready', badge: 'bg-cardamom/15 text-cardamom' };
      case 'ALMOST_READY':
        return { text: 'Almost There', badge: 'bg-ghee/25 text-amber-900' };
      case 'OVERCOOKED_RISK':
        return { text: 'Lower Heat', badge: 'bg-red-100 text-red-800' };
      default:
        return { text: 'Keep Cooking', badge: 'bg-stone-100 text-stone-700' };
    }
  };

  return (
    <div className="space-y-5">
      <section className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-ink">{activeCp.title}</h2>
          {checkpoints.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {checkpoints.map((cp, idx) => (
                <button
                  key={cp.checkpoint_id}
                  type="button"
                  onClick={() => {
                    setSelectedCpId(cp.checkpoint_id);
                    setResult(null);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition border ${
                    activeCp.checkpoint_id === cp.checkpoint_id
                      ? 'bg-ink text-cream border-ink'
                      : 'bg-cream text-stone-700 border-stone-200 hover:border-saffron'
                  }`}
                >
                  Stage {idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-7 grid grid-cols-2 gap-3">
            <div className="rounded-2xl overflow-hidden border border-stone-200">
              <img
                src={resolveMediaUrl(activeCp.before_frame_url)}
                alt="Start"
                className="w-full aspect-video object-cover"
              />
              <div className="px-3 py-1.5 text-xs font-medium text-stone-600 bg-white">
                Start
              </div>
            </div>

            <div className="rounded-2xl overflow-hidden border-2 border-cardamom/60 relative">
              <img
                src={resolveMediaUrl(activeCp.target_frame_url)}
                alt="Ready"
                className="w-full aspect-video object-cover"
              />
              <button
                type="button"
                onClick={() => onSeekVideo(activeCp.target_sec)}
                className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/70 hover:bg-terracotta text-white text-[11px] font-medium"
              >
                <PlayCircle className="w-3 h-3" />
                {formatShortTime(activeCp.target_sec)}
              </button>
              <div className="px-3 py-1.5 text-xs font-semibold text-cardamom bg-emerald-50/70">
                Ready Look
              </div>
            </div>
          </div>

          <ul className="lg:col-span-5 space-y-2.5">
            {activeCp.visual_markers.slice(0, 3).map((m, idx) => (
              <li key={idx} className="flex items-start gap-2 text-sm text-stone-700">
                <CheckCircle2 className="w-4 h-4 text-cardamom shrink-0 mt-0.5" />
                <span>{m}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="rounded-3xl bg-charcoal text-cream p-5 sm:p-6 shadow-md space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Camera className="w-5 h-5 text-ghee" />
              <h3 className="font-display text-lg font-bold">Check Your Pan</h3>
            </div>
            <p className="text-xs text-stone-300 mt-0.5">
              Upload your pan photo, or test with sample stages:
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-saffron hover:bg-terracotta text-white text-xs font-semibold transition">
              <Upload className="w-3.5 h-3.5" />
              Upload Photo
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (f.size > 10 * 1024 * 1024) {
                    setError('Photo exceeds 10 MB limit.');
                    return;
                  }
                  runPanCheck({ file: f });
                }}
              />
            </label>

            <button
              type="button"
              disabled={loading}
              onClick={() => runPanCheck({ presetStage: 'early' })}
              className="px-3 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium disabled:opacity-50"
            >
              Sample: Too Early
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runPanCheck({ presetStage: 'almost' })}
              className="px-3 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium disabled:opacity-50"
            >
              Sample: Almost
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runPanCheck({ presetStage: 'target' })}
              className="px-3 py-2 rounded-full bg-cardamom hover:bg-emerald-700 text-xs font-semibold disabled:opacity-50"
            >
              Sample: Ready Look
            </button>
          </div>
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-xs text-amber-200">
            <Loader2 className="w-4 h-4 animate-spin" />
            Checking pan...
          </div>
        )}

        {error && <div className="text-xs text-red-300">{error}</div>}

        {result && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 bg-white text-ink rounded-2xl p-4 items-center">
            <div className="lg:col-span-6 space-y-2.5">
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-semibold px-3 py-1 rounded-full ${
                    verdictLabel(result.verdict).badge
                  }`}
                >
                  {verdictLabel(result.verdict).text}
                </span>
                <span className="text-sm font-bold">{result.readiness_score}% Match</span>
              </div>

              <div className="h-2 rounded-full bg-stone-200 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    result.verdict === 'READY_FOR_NEXT_STEP'
                      ? 'bg-cardamom'
                      : result.verdict === 'ALMOST_READY'
                      ? 'bg-ghee'
                      : 'bg-saffron'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(8, result.readiness_score))}%` }}
                />
              </div>

              <h4 className="font-display text-base font-bold flex items-center gap-1.5">
                {result.verdict === 'READY_FOR_NEXT_STEP' ? (
                  <CheckCircle2 className="w-4 h-4 text-cardamom shrink-0" />
                ) : (
                  <Flame className="w-4 h-4 text-saffron shrink-0" />
                )}
                {result.headline}
              </h4>
              <p className="text-xs text-stone-600">{result.coaching_tip}</p>
            </div>

            <div className="lg:col-span-6 rounded-xl overflow-hidden border border-stone-200">
              <img
                src={resolveMediaUrl(result.comparison_overlay_url)}
                alt="Pan comparison"
                className="w-full h-auto block"
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
