import React from 'react';
import { Activity, ArrowRight, Crosshair, PlayCircle, Sparkles } from 'lucide-react';
import type { AndaazCue } from '../types/recipe';
import { resolveMediaUrl } from '../api/client';
import { cueTypeBadge, formatTimestamp, gestureLabel } from '../utils/format';

interface CueDecoderPanelProps {
  cues: AndaazCue[];
  activeCueId: string | null;
  onJumpToCue: (cue: AndaazCue) => void;
}

export const CueDecoderPanel: React.FC<CueDecoderPanelProps> = ({
  cues,
  activeCueId,
  onJumpToCue,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-2xl font-bold text-ink">
            “Andaaz” Gesture & Cue Decoder
          </h2>
          <p className="text-sm text-stone-600 mt-0.5">
            Every vague phrase aligned to the exact video frame where Dadi’s hands or pan actually
            act — calibrated via OpenCV motion flux, pour duration, and HSV sheen shifts.
          </p>
        </div>
        <span className="text-xs font-mono px-3 py-1 rounded-full bg-parchment border border-stone-300/70 text-stone-700 self-start sm:self-auto">
          {cues.length} decoded cues
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {cues.map((cue) => {
          const badge = cueTypeBadge(cue.cue_type);
          const selected = activeCueId === cue.cue_id;
          return (
            <div
              key={cue.cue_id}
              className={`rounded-2xl border bg-white p-4 shadow-sm transition ${
                selected
                  ? 'border-saffron ring-2 ring-saffron/20'
                  : 'border-stone-200 hover:border-stone-300'
              }`}
            >
              {/* Header row */}
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${badge.classes}`}
                    >
                      {badge.label}
                    </span>
                    <span className="text-xs font-mono text-stone-500">
                      {gestureLabel(cue.gesture_classification)}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-ink">
                    “{cue.spoken_phrase}”
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={() => onJumpToCue(cue)}
                  className="shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-ink text-cream hover:bg-terracotta transition"
                >
                  <PlayCircle className="w-3.5 h-3.5" />
                  {formatTimestamp(cue.gesture_peak_sec)}
                </button>
              </div>

              {/* Decoded Measurement Banner */}
              <div className="mt-3 p-3 rounded-xl bg-gradient-to-r from-parchment to-amber-50/70 border border-amber-200/80 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-terracotta font-semibold">
                    Decoded Beginner Spec
                  </div>
                  <div className="text-base font-bold text-ink mt-0.5">
                    {cue.decoded_measurement}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] font-mono text-stone-500">Confidence</div>
                  <div className="text-sm font-mono font-bold text-cardamom">
                    {Math.round(cue.confidence * 100)}%
                  </div>
                </div>
              </div>

              {/* Speech vs Gesture Timing Alignment Bar */}
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-mono text-stone-600 bg-stone-50 px-3 py-2 rounded-xl border border-stone-200/70">
                <span>Speech: {formatTimestamp(cue.speech_start_sec)}</span>
                <ArrowRight className="w-3.5 h-3.5 text-saffron" />
                <span className="font-semibold text-ink">
                  Gesture Peak: {formatTimestamp(cue.gesture_peak_sec)}
                </span>
                <span className="ml-auto px-2 py-0.5 rounded bg-saffron/15 text-terracotta font-semibold">
                  Offset {cue.alignment_offset_sec >= 0 ? '+' : ''}
                  {cue.alignment_offset_sec.toFixed(2)}s
                </span>
              </div>

              {/* 3-Frame Visual Evidence Strip */}
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
                  <img
                    src={resolveMediaUrl(cue.keyframe_before_url)}
                    alt="Before cue"
                    className="w-full aspect-video object-cover"
                  />
                  <div className="px-2 py-1 text-[10px] font-mono text-stone-600 bg-white border-t border-stone-200">
                    Before ({cue.cv_signals.hex_before})
                  </div>
                </div>
                <div className="rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
                  <img
                    src={resolveMediaUrl(cue.keyframe_peak_url)}
                    alt="Gesture peak"
                    className="w-full aspect-video object-cover"
                  />
                  <div className="px-2 py-1 text-[10px] font-mono text-stone-600 bg-white border-t border-stone-200">
                    Peak @ {formatTimestamp(cue.gesture_peak_sec)}
                  </div>
                </div>
                <div className="rounded-xl overflow-hidden border border-saffron/60 bg-charcoal">
                  <img
                    src={resolveMediaUrl(cue.keyframe_annotated_url)}
                    alt="CV annotated"
                    className="w-full aspect-video object-cover"
                  />
                  <div className="px-2 py-1 text-[10px] font-mono text-amber-200 bg-charcoal border-t border-stone-700 flex items-center gap-1">
                    <Crosshair className="w-3 h-3 text-saffron" />
                    CV ROI Mask
                  </div>
                </div>
              </div>

              {/* Quantitative CV Signals + Strands Reasoning */}
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                <div className="rounded-lg bg-stone-50 p-2 border border-stone-200/70">
                  <div className="text-[10px] font-mono text-stone-500">Motion Peak</div>
                  <div className="text-xs font-mono font-bold text-ink">
                    {cue.cv_signals.motion_flux_peak.toFixed(1)}%
                  </div>
                </div>
                <div className="rounded-lg bg-stone-50 p-2 border border-stone-200/70">
                  <div className="text-[10px] font-mono text-stone-500">Pour Span</div>
                  <div className="text-xs font-mono font-bold text-ink">
                    {cue.cv_signals.pour_duration_sec.toFixed(1)}s
                  </div>
                </div>
                <div className="rounded-lg bg-stone-50 p-2 border border-stone-200/70">
                  <div className="text-[10px] font-mono text-stone-500">Gloss Shift</div>
                  <div className="text-xs font-mono font-bold text-ink">
                    {cue.cv_signals.gloss_index_before.toFixed(0)} →{' '}
                    {cue.cv_signals.gloss_index_target.toFixed(0)}
                  </div>
                </div>
                <div className="rounded-lg bg-stone-50 p-2 border border-stone-200/70 flex flex-col items-center justify-center">
                  <div className="text-[10px] font-mono text-stone-500">Swatch</div>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span
                      className="w-3.5 h-3.5 rounded border border-stone-300"
                      style={{ backgroundColor: cue.cv_signals.hex_before }}
                    />
                    <span className="text-[10px] text-stone-400">→</span>
                    <span
                      className="w-3.5 h-3.5 rounded border border-stone-300"
                      style={{ backgroundColor: cue.cv_signals.hex_target }}
                    />
                  </div>
                </div>
              </div>

              <p className="mt-2.5 text-xs text-stone-600 leading-relaxed flex items-start gap-1.5">
                <Activity className="w-3.5 h-3.5 text-saffron shrink-0 mt-0.5" />
                <span>{cue.reasoning}</span>
              </p>

              <div className="mt-2 text-[11px] font-mono text-stone-400 truncate flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-500" />
                {cue.s3_keyframe_uri}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
