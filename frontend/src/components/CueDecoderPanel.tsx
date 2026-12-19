import React, { useState } from 'react';
import { PlayCircle } from 'lucide-react';
import type { AndaazCue } from '../types/recipe';
import { resolveMediaUrl } from '../api/client';
import { formatShortTime } from '../utils/format';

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

  return (
    <section className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl font-bold text-ink">Cue Spotlight</h2>
        <div className="flex flex-wrap gap-1.5">
          {cues.map((cue) => {
            const isSelected = cue.cue_id === selectedCue.cue_id;
            return (
              <button
                key={cue.cue_id}
                type="button"
                onClick={() => onJumpToCue(cue)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition border ${
                  isSelected
                    ? 'bg-ink text-cream border-ink'
                    : 'bg-cream text-stone-700 border-stone-200 hover:border-saffron'
                }`}
              >
                “{cue.spoken_phrase}”
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center pt-2 border-t border-stone-100">
        <div className="lg:col-span-6 space-y-2.5">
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
              {formatShortTime(selectedCue.gesture_peak_sec)}
            </button>
          </div>

          <div className="flex items-center gap-1.5 bg-parchment/60 p-1 rounded-xl">
            {[
              { id: 'before' as FrameView, label: 'Before' },
              { id: 'peak' as FrameView, label: 'Hand Moment' },
              { id: 'annotated' as FrameView, label: 'Motion Focus' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFrameView(tab.id)}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition ${
                  frameView === tab.id ? 'bg-white text-ink shadow-sm' : 'text-stone-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          <div>
            <div className="text-xs text-stone-400">She says</div>
            <div className="font-display text-2xl font-bold text-ink mt-0.5">
              “{selectedCue.spoken_phrase}”
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-parchment/70 border border-amber-200/70">
            <div className="text-xs font-semibold text-terracotta">Exact amount</div>
            <div className="text-lg font-bold text-ink mt-0.5">
              {selectedCue.decoded_measurement}
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs text-stone-500">
            <span className="font-semibold text-cardamom">
              {Math.round(selectedCue.confidence * 100)}% match
            </span>
            <span>•</span>
            <span>{selectedCue.cv_signals.pour_duration_sec.toFixed(1)}s gesture</span>
          </div>
        </div>
      </div>
    </section>
  );
};
