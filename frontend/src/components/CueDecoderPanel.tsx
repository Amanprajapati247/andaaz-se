import React, { useState } from 'react';
import { ArrowRight, PlayCircle, Sparkles } from 'lucide-react';
import type { AndaazCue } from '../types/recipe';
import { resolveMediaUrl } from '../api/client';
import { formatShortTime, gestureLabel } from '../utils/format';

interface CueDecoderPanelProps {
  cues: AndaazCue[];
  activeCueId: string | null;
  onJumpToCue: (cue: AndaazCue) => void;
}

type FrameView = 'peak' | 'before' | 'annotated';

export const CueDecoderPanel: React.FC<CueDecoderPanelProps> = ({
  cues,
  activeCueId,
  onJumpToCue,
}) => {
  const [frameView, setFrameView] = useState<FrameView>('peak');

  const selectedCue = cues.find((c) => c.cue_id === activeCueId) ?? cues[0] ?? null;
  if (!selectedCue) return null;

  const currentImageUrl =
    frameView === 'before'
      ? selectedCue.keyframe_before_url
      : frameView === 'annotated'
      ? selectedCue.keyframe_annotated_url
      : selectedCue.keyframe_peak_url;

  const offsetText =
    Math.abs(selectedCue.alignment_offset_sec) < 0.15
      ? 'Happens right as she speaks'
      : selectedCue.alignment_offset_sec > 0
      ? `Hand acts ${selectedCue.alignment_offset_sec.toFixed(1)}s after speaking`
      : `Hand acts ${Math.abs(selectedCue.alignment_offset_sec).toFixed(1)}s before speaking`;

  return (
    <section className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-5 sm:p-6 space-y-5">
      {/* Header + Interactive Cue Selector Strip */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-ink">
              Cue Spotlight
            </h2>
            <p className="text-sm text-stone-500">
              Select any spoken phrase to see the exact hand moment and measurement.
            </p>
          </div>
          <span className="text-xs font-medium px-3 py-1 rounded-full bg-parchment text-stone-700 self-start sm:self-auto">
            {cues.length} decoded moments
          </span>
        </div>

        {/* Horizontal Pill Selector */}
        <div className="flex flex-wrap gap-2">
          {cues.map((cue) => {
            const isSelected = cue.cue_id === selectedCue.cue_id;
            return (
              <button
                key={cue.cue_id}
                type="button"
                onClick={() => onJumpToCue(cue)}
                className={`px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium transition border ${
                  isSelected
                    ? 'bg-ink text-cream border-ink shadow-sm'
                    : 'bg-cream/60 text-stone-700 border-stone-200 hover:border-saffron hover:text-ink'
                }`}
              >
                “{cue.spoken_phrase}”
              </button>
            );
          })}
        </div>
      </div>

      {/* Focused Single-Card Spotlight */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center pt-2 border-t border-stone-100">
        {/* Left: Interactive Visual Frame Switcher */}
        <div className="lg:col-span-6 space-y-3">
          <div className="relative rounded-2xl overflow-hidden border border-stone-200 bg-stone-100 aspect-video">
            <img
              src={resolveMediaUrl(currentImageUrl)}
              alt={selectedCue.spoken_phrase}
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={() => onJumpToCue(selectedCue)}
              className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/75 hover:bg-terracotta text-white text-xs font-medium backdrop-blur-sm transition"
            >
              <PlayCircle className="w-3.5 h-3.5" />
              Play @ {formatShortTime(selectedCue.gesture_peak_sec)}
            </button>
          </div>

          <div className="flex items-center gap-2 bg-parchment/70 p-1 rounded-xl border border-stone-200/70">
            {[
              { id: 'before' as FrameView, label: 'Before' },
              { id: 'peak' as FrameView, label: 'Exact Gesture' },
              { id: 'annotated' as FrameView, label: 'AI Motion View' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFrameView(tab.id)}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition ${
                  frameView === tab.id
                    ? 'bg-white text-ink shadow-sm'
                    : 'text-stone-600 hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Clean Human-Friendly Translation */}
        <div className="lg:col-span-6 space-y-4">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-saffron/10 text-terracotta">
            <Sparkles className="w-3.5 h-3.5" />
            {gestureLabel(selectedCue.gesture_classification)}
          </div>

          <div className="space-y-1">
            <div className="text-xs uppercase tracking-wider text-stone-400 font-semibold">
              What she says
            </div>
            <div className="font-display text-2xl font-bold text-ink">
              “{selectedCue.spoken_phrase}”
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-gradient-to-br from-parchment to-amber-50/70 border border-amber-200/80 space-y-1">
            <div className="text-xs font-semibold text-terracotta">What you actually do</div>
            <div className="text-lg sm:text-xl font-bold text-ink">
              {selectedCue.decoded_measurement}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-cream/80 border border-stone-200/80 p-3">
              <div className="text-[11px] text-stone-500">Confidence</div>
              <div className="text-base font-bold text-cardamom mt-0.5">
                {Math.round(selectedCue.confidence * 100)}%
              </div>
            </div>
            <div className="rounded-xl bg-cream/80 border border-stone-200/80 p-3">
              <div className="text-[11px] text-stone-500">Action Length</div>
              <div className="text-base font-bold text-ink mt-0.5">
                {selectedCue.cv_signals.pour_duration_sec.toFixed(1)}s
              </div>
            </div>
            <div className="rounded-xl bg-cream/80 border border-stone-200/80 p-3">
              <div className="text-[11px] text-stone-500">Pan Color</div>
              <div className="flex items-center justify-center gap-1.5 mt-1">
                <span
                  className="w-4 h-4 rounded-full border border-black/15"
                  style={{ backgroundColor: selectedCue.cv_signals.hex_before }}
                />
                <ArrowRight className="w-3 h-3 text-stone-400" />
                <span
                  className="w-4 h-4 rounded-full border border-black/15"
                  style={{ backgroundColor: selectedCue.cv_signals.hex_target }}
                />
              </div>
            </div>
          </div>

          <p className="text-xs text-stone-500 flex items-center justify-between pt-1">
            <span>{offsetText}</span>
            <span className="font-mono">
              {formatShortTime(selectedCue.speech_start_sec)} →{' '}
              {formatShortTime(selectedCue.gesture_peak_sec)}
            </span>
          </p>
        </div>
      </div>
    </section>
  );
};
