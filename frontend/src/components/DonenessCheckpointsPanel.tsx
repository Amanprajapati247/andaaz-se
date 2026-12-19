import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  Flame,
  Loader2,
  Upload,
  Wand2,
} from 'lucide-react';
import type { DonenessCheckpoint, PanCheckResponse } from '../types/recipe';
import { checkMyPan, resolveMediaUrl } from '../api/client';
import { formatTimestamp } from '../utils/format';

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

  const runPanCheck = async (opts: {
    file?: File;
    presetStage?: 'early' | 'almost' | 'target';
  }) => {
    if (!activeCp) return;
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
      setError(err instanceof Error ? err.message : 'Failed to analyze pan photo.');
    } finally {
      setLoading(false);
    }
  };

  const verdictStyle = (verdict: PanCheckResponse['verdict']) => {
    switch (verdict) {
      case 'READY_FOR_NEXT_STEP':
        return 'bg-cardamom/15 text-cardamom border-cardamom/40';
      case 'ALMOST_READY':
        return 'bg-ghee/25 text-amber-900 border-ghee/50';
      case 'OVERCOOKED_RISK':
        return 'bg-red-100 text-red-800 border-red-300';
      default:
        return 'bg-stone-100 text-stone-800 border-stone-300';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-2xl font-bold text-ink">
            Visual Doneness Checkpoints & “Check My Pan”
          </h2>
          <p className="text-sm text-stone-600 mt-0.5">
            First-timers fail when they add milk too early or miss ghee separation. Compare your
            live pan against Dadi’s target frame using our Strands{' '}
            <code className="font-mono text-xs bg-parchment px-1.5 py-0.5 rounded">
              VisualDonenessAgent
            </code>
            .
          </p>
        </div>
      </div>

      {/* Checkpoint Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {checkpoints.map((cp) => {
          const isSelected = activeCp?.checkpoint_id === cp.checkpoint_id;
          return (
            <div
              key={cp.checkpoint_id}
              onClick={() => {
                setSelectedCpId(cp.checkpoint_id);
                setResult(null);
              }}
              className={`rounded-2xl border bg-white p-4 cursor-pointer transition shadow-sm ${
                isSelected
                  ? 'border-cardamom ring-2 ring-cardamom/20'
                  : 'border-stone-200 hover:border-stone-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-wider text-cardamom font-semibold">
                    Step {cp.step_number} Checkpoint
                  </span>
                  <h3 className="font-display text-lg font-bold text-ink">{cp.title}</h3>
                  <p className="text-xs italic text-stone-600 mt-0.5">“{cp.dadi_quote}”</p>
                </div>
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onSeekVideo(cp.target_sec);
                  }}
                  className="shrink-0 text-xs font-mono px-2.5 py-1 rounded-lg bg-parchment hover:bg-saffron/20 text-ink transition"
                >
                  @ {formatTimestamp(cp.target_sec)}
                </button>
              </div>

              {/* Before vs Target Side-by-Side */}
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl overflow-hidden border border-stone-200">
                  <img
                    src={resolveMediaUrl(cp.before_frame_url)}
                    alt="Before checkpoint"
                    className="w-full aspect-video object-cover"
                  />
                  <div className="px-2.5 py-1.5 bg-stone-50 text-[11px] font-mono text-stone-600 border-t border-stone-200">
                    Stage Start
                  </div>
                </div>
                <div className="rounded-xl overflow-hidden border border-cardamom/60">
                  <img
                    src={resolveMediaUrl(cp.target_frame_url)}
                    alt="Target look"
                    className="w-full aspect-video object-cover"
                  />
                  <div className="px-2.5 py-1.5 bg-cardamom/10 text-[11px] font-mono text-cardamom font-semibold border-t border-cardamom/30 flex items-center justify-between">
                    <span>Target Look</span>
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="w-3 h-3 rounded-full border border-black/20"
                        style={{ backgroundColor: cp.target_hex }}
                      />
                      Gloss {cp.target_gloss_index.toFixed(0)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sensory Cues */}
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                {Object.entries(cp.sensory_cues).map(([k, v]) => (
                  <div
                    key={k}
                    className="rounded-xl bg-parchment/50 px-2.5 py-2 border border-stone-200/70"
                  >
                    <div className="text-[10px] font-mono uppercase text-stone-500">{k}</div>
                    <div className="text-ink font-medium mt-0.5">{v}</div>
                  </div>
                ))}
              </div>

              <div className="mt-3 rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-2 text-xs text-amber-950 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-saffron shrink-0 mt-0.5" />
                <span>
                  <strong>Avoid beginner mistake:</strong> {cp.common_beginner_mistake}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live "Check My Pan" Verifier Box */}
      {activeCp && (
        <div className="rounded-2xl bg-charcoal text-cream p-5 shadow-md border border-stone-700">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-ghee">
                <Camera className="w-4 h-4" />
                Live Kitchen Verifier · {activeCp.title}
              </div>
              <h3 className="font-display text-xl font-bold">
                Is your pan ready for the next step?
              </h3>
              <p className="text-sm text-stone-300 max-w-2xl">
                Upload a photo of your pan right now — or test with 3 calibration pan stages —
                to compare your pan’s HSV hue and ghee-sheen gloss against Dadi’s target frame.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-saffron hover:bg-terracotta text-white text-sm font-semibold transition">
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
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium transition disabled:opacity-50"
              >
                Test: Too Early
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => runPanCheck({ presetStage: 'almost' })}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium transition disabled:opacity-50"
              >
                Test: Almost Ready
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => runPanCheck({ presetStage: 'target' })}
                className="px-3 py-2 rounded-xl bg-cardamom hover:bg-emerald-700 text-xs font-semibold transition inline-flex items-center gap-1 disabled:opacity-50"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Test: Dadi Target
              </button>
            </div>
          </div>

          {loading && (
            <div className="mt-4 flex items-center gap-2 text-sm text-amber-200">
              <Loader2 className="w-4 h-4 animate-spin" />
              Running OpenCV HSV/Gloss comparison + Strands VisualDonenessAgent...
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-xl bg-red-900/50 border border-red-500/50 p-3 text-sm text-red-200">
              {error}
            </div>
          )}

          {result && (
            <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-4 bg-white text-ink rounded-2xl p-4">
              <div className="lg:col-span-6 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className={`text-xs font-mono font-bold px-2.5 py-1 rounded-full border ${verdictStyle(
                      result.verdict
                    )}`}
                  >
                    {result.verdict.replace(/_/g, ' ')}
                  </span>
                  <span className="font-mono text-sm font-bold text-ink">
                    Readiness: {result.readiness_score}%
                  </span>
                </div>

                <h4 className="font-display text-lg font-bold flex items-center gap-2">
                  {result.verdict === 'READY_FOR_NEXT_STEP' ? (
                    <CheckCircle2 className="w-5 h-5 text-cardamom shrink-0" />
                  ) : (
                    <Flame className="w-5 h-5 text-saffron shrink-0" />
                  )}
                  {result.headline}
                </h4>

                <p className="text-sm text-stone-700 leading-relaxed">{result.coaching_tip}</p>

                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="rounded-xl bg-parchment/70 p-2 border border-stone-200">
                    <div className="text-[10px] font-mono text-stone-500">Color Delta</div>
                    <div className="text-sm font-mono font-bold">
                      Δ{result.color_distance_delta.toFixed(1)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-parchment/70 p-2 border border-stone-200">
                    <div className="text-[10px] font-mono text-stone-500">Your Gloss</div>
                    <div className="text-sm font-mono font-bold">
                      {result.user_gloss_index.toFixed(1)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-parchment/70 p-2 border border-stone-200">
                    <div className="text-[10px] font-mono text-stone-500">Target Gloss</div>
                    <div className="text-sm font-mono font-bold text-cardamom">
                      {result.target_gloss_index.toFixed(1)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="rounded-xl overflow-hidden border border-stone-200 bg-charcoal">
                  <img
                    src={resolveMediaUrl(result.comparison_overlay_url)}
                    alt="Pan comparison"
                    className="w-full h-auto block"
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-stone-500">
                  <span className="inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5 text-saffron" />
                    Side-by-side OpenCV comparison generated by Strands VisualDonenessAgent
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
