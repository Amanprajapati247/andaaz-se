import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  Flame,
  Loader2,
  PlayCircle,
  Sparkles,
  Upload,
} from 'lucide-react';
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
      setError(err instanceof Error ? err.message : 'Unable to check pan photo.');
    } finally {
      setLoading(false);
    }
  };

  const verdictLabel = (verdict: PanCheckResponse['verdict']) => {
    switch (verdict) {
      case 'READY_FOR_NEXT_STEP':
        return { text: 'Ready for Next Step', badge: 'bg-cardamom/15 text-cardamom' };
      case 'ALMOST_READY':
        return { text: 'Almost There', badge: 'bg-ghee/25 text-amber-900' };
      case 'OVERCOOKED_RISK':
        return { text: 'Lower Heat Now', badge: 'bg-red-100 text-red-800' };
      default:
        return { text: 'Keep Cooking', badge: 'bg-stone-100 text-stone-700' };
    }
  };

  return (
    <div className="space-y-6">
      {/* Checkpoint Picker + Focused Visual Guide */}
      <section className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-ink">
              How Your Pan Should Look
            </h2>
            <p className="text-sm text-stone-500">
              Compare your cooking stage visually before adding the next ingredient.
            </p>
          </div>
          {checkpoints.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {checkpoints.map((cp, idx) => (
                <button
                  key={cp.checkpoint_id}
                  type="button"
                  onClick={() => {
                    setSelectedCpId(cp.checkpoint_id);
                    setResult(null);
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition border ${
                    activeCp.checkpoint_id === cp.checkpoint_id
                      ? 'bg-ink text-cream border-ink'
                      : 'bg-cream text-stone-700 border-stone-200 hover:border-saffron'
                  }`}
                >
                  Checkpoint {idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Focused Checkpoint Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left 7 cols: Clean Start vs Target Photos */}
          <div className="lg:col-span-7 grid grid-cols-2 gap-3">
            <div className="rounded-2xl overflow-hidden border border-stone-200 bg-stone-50">
              <img
                src={resolveMediaUrl(activeCp.before_frame_url)}
                alt="Stage start"
                className="w-full aspect-video object-cover"
              />
              <div className="px-3 py-2 text-xs font-medium text-stone-600 bg-white border-t border-stone-100">
                When you start
              </div>
            </div>

            <div className="rounded-2xl overflow-hidden border-2 border-cardamom/60 bg-stone-50 relative">
              <img
                src={resolveMediaUrl(activeCp.target_frame_url)}
                alt="Target look"
                className="w-full aspect-video object-cover"
              />
              <button
                type="button"
                onClick={() => onSeekVideo(activeCp.target_sec)}
                className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/70 hover:bg-terracotta text-white text-[11px] font-medium backdrop-blur-sm transition"
              >
                <PlayCircle className="w-3 h-3" />
                {formatShortTime(activeCp.target_sec)}
              </button>
              <div className="px-3 py-2 text-xs font-semibold text-cardamom bg-emerald-50/70 border-t border-cardamom/20 flex items-center justify-between">
                <span>Ready look</span>
                <span
                  className="w-3.5 h-3.5 rounded-full border border-black/15"
                  style={{ backgroundColor: activeCp.target_hex }}
                  title="Target color"
                />
              </div>
            </div>
          </div>

          {/* Right 5 cols: Concise Checklist */}
          <div className="lg:col-span-5 space-y-4">
            <div>
              <div className="text-xs font-semibold text-cardamom uppercase tracking-wider">
                Step {activeCp.step_number} Goal
              </div>
              <h3 className="font-display text-xl font-bold text-ink mt-0.5">
                {activeCp.title}
              </h3>
              <p className="text-sm italic text-stone-500 mt-1">“{activeCp.dadi_quote}”</p>
            </div>

            <ul className="space-y-2">
              {activeCp.visual_markers.slice(0, 3).map((m, idx) => (
                <li key={idx} className="flex items-start gap-2 text-sm text-stone-700">
                  <CheckCircle2 className="w-4 h-4 text-cardamom shrink-0 mt-0.5" />
                  <span>{m}</span>
                </li>
              ))}
            </ul>

            <div className="rounded-2xl bg-amber-50/80 border border-amber-200/70 px-3.5 py-2.5 text-xs text-amber-950">
              <strong className="font-semibold">Tip:</strong> {activeCp.common_beginner_mistake}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive "Check My Pan" Verifier */}
      <section className="rounded-3xl bg-charcoal text-cream p-5 sm:p-6 shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-ghee">
              <Camera className="w-4 h-4" />
              Live Pan Check
            </div>
            <h3 className="font-display text-xl font-bold">
              Not sure if your pan is ready? Check it right now.
            </h3>
            <p className="text-sm text-stone-300">
              Snap or upload your pan photo, or preview 3 live cooking stages below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-saffron hover:bg-terracotta text-white text-sm font-semibold transition">
              <Upload className="w-4 h-4" />
              Upload Pan Photo
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) runPanCheck({ file: f });
                }}
              />
            </label>

            <button
              type="button"
              disabled={loading}
              onClick={() => runPanCheck({ presetStage: 'early' })}
              className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium transition disabled:opacity-50"
            >
              Try: Too Early
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runPanCheck({ presetStage: 'almost' })}
              className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium transition disabled:opacity-50"
            >
              Try: Almost Ready
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => runPanCheck({ presetStage: 'target' })}
              className="px-3.5 py-2 rounded-full bg-cardamom hover:bg-emerald-700 text-xs font-semibold transition inline-flex items-center gap-1 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Try: Dadi Target
            </button>
          </div>
        </div>

        {loading && (
          <div className="mt-4 flex items-center gap-2 text-sm text-amber-200">
            <Loader2 className="w-4 h-4 animate-spin" />
            Comparing color & sheen against Dadi’s target frame...
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-2xl bg-red-900/50 border border-red-500/40 p-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {result && (
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5 bg-white text-ink rounded-2xl p-4 sm:p-5 items-center">
            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-semibold px-3 py-1 rounded-full ${
                    verdictLabel(result.verdict).badge
                  }`}
                >
                  {verdictLabel(result.verdict).text}
                </span>
                <span className="text-sm font-bold text-ink">
                  {result.readiness_score}% Match
                </span>
              </div>

              {/* Clean progress gauge */}
              <div className="h-2.5 rounded-full bg-stone-200 overflow-hidden">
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

              <h4 className="font-display text-lg font-bold flex items-center gap-2">
                {result.verdict === 'READY_FOR_NEXT_STEP' ? (
                  <CheckCircle2 className="w-5 h-5 text-cardamom shrink-0" />
                ) : (
                  <Flame className="w-5 h-5 text-saffron shrink-0" />
                )}
                {result.headline}
              </h4>

              <p className="text-sm text-stone-600 leading-relaxed">{result.coaching_tip}</p>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl overflow-hidden border border-stone-200">
                <img
                  src={resolveMediaUrl(result.comparison_overlay_url)}
                  alt="Side by side pan comparison"
                  className="w-full h-auto block"
                />
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-stone-500">
                <Eye className="w-3.5 h-3.5 text-saffron" />
                Visual side-by-side comparison with Dadi’s target frame
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
