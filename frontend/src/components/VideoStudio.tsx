import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Pause, Play, Sparkles, Volume2 } from 'lucide-react';
import type { AndaazCue, RecipeDetail } from '../types/recipe';
import { resolveMediaUrl } from '../api/client';
import { formatShortTime } from '../utils/format';

interface VideoStudioProps {
  recipe: RecipeDetail;
  activeCueId: string | null;
  seekRequest: { sec: number; seq: number } | null;
  onSelectCue: (cue: AndaazCue) => void;
  onTimeUpdate: (sec: number) => void;
}

export const VideoStudio: React.FC<VideoStudioProps> = ({
  recipe,
  activeCueId,
  seekRequest,
  onSelectCue,
  onTimeUpdate,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showMotionFocus, setShowMotionFocus] = useState(false);

  const activeCue =
    recipe.andaaz_cues.find((c) => c.cue_id === activeCueId) ?? recipe.andaaz_cues[0] ?? null;

  useEffect(() => {
    if (!seekRequest || !videoRef.current) return;
    videoRef.current.currentTime = Math.max(0, Math.min(seekRequest.sec, recipe.duration_sec));
    setCurrentTime(seekRequest.sec);
  }, [seekRequest, recipe.duration_sec]);

  const handleSeek = (sec: number, cue?: AndaazCue) => {
    if (videoRef.current) {
      videoRef.current.currentTime = Math.max(0, Math.min(sec, recipe.duration_sec));
    }
    setCurrentTime(sec);
    onTimeUpdate(sec);
    if (cue) onSelectCue(cue);
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  };

  const progressPct =
    recipe.duration_sec > 0 ? Math.min(100, (currentTime / recipe.duration_sec) * 100) : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 cols: Clean Cinema Video Player + Interactive Moment Scrubber */}
      <div className="lg:col-span-7 bg-white rounded-3xl border border-stone-200/80 shadow-sm overflow-hidden">
        <div className="relative bg-black aspect-video w-full">
          <video
            ref={videoRef}
            src={resolveMediaUrl(recipe.video_url)}
            controls
            playsInline
            className="w-full h-full object-contain"
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              onTimeUpdate(t);
            }}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
          />

          {showMotionFocus && activeCue && (
            <div className="absolute top-3 right-3 w-48 sm:w-56 rounded-2xl overflow-hidden border-2 border-white/80 shadow-2xl bg-charcoal">
              <img
                src={resolveMediaUrl(activeCue.keyframe_annotated_url)}
                alt={activeCue.spoken_phrase}
                className="w-full h-auto block"
              />
              <div className="px-2.5 py-1.5 text-[11px] text-amber-100 bg-charcoal flex items-center justify-between">
                <span className="truncate font-medium">“{activeCue.spoken_phrase}”</span>
                <span className="font-mono text-ghee shrink-0 ml-1">
                  {formatShortTime(activeCue.gesture_peak_sec)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Sleek Interactive Scrubber */}
        <div className="p-4 sm:p-5 space-y-3 bg-white">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={togglePlay}
                className="w-9 h-9 rounded-full bg-ink text-cream flex items-center justify-center hover:bg-terracotta transition"
                aria-label={isPlaying ? 'Pause video' : 'Play video'}
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <div className="text-xs font-mono text-stone-600">
                <span className="font-semibold text-ink">{formatShortTime(currentTime)}</span>
                {' / '}
                {formatShortTime(recipe.duration_sec)}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {activeCue && (
                <span className="hidden sm:inline text-xs text-stone-600 truncate max-w-[200px]">
                  <span className="text-stone-400 mr-1">Cue:</span>
                  <span className="font-semibold text-terracotta">
                    “{activeCue.spoken_phrase}”
                  </span>
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowMotionFocus((v) => !v)}
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition ${
                  showMotionFocus
                    ? 'bg-saffron text-white border-saffron shadow-sm'
                    : 'bg-cream text-ink border-stone-200 hover:border-saffron'
                }`}
              >
                {showMotionFocus ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                {showMotionFocus ? 'Hand Focus On' : 'Show Hand Focus'}
              </button>
            </div>
          </div>

          <div
            className="relative h-2.5 bg-stone-200 rounded-full cursor-pointer"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              handleSeek(ratio * recipe.duration_sec);
            }}
          >
            <div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-saffron to-terracotta rounded-full pointer-events-none"
              style={{ width: `${progressPct}%` }}
            />
            {recipe.andaaz_cues.map((cue) => {
              const peakPct = (cue.gesture_peak_sec / Math.max(1, recipe.duration_sec)) * 100;
              const isSelected = activeCue?.cue_id === cue.cue_id;
              return (
                <button
                  key={cue.cue_id}
                  type="button"
                  title={`${cue.spoken_phrase} → ${cue.decoded_measurement}`}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    handleSeek(cue.gesture_peak_sec, cue);
                  }}
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full transition ${
                    isSelected
                      ? 'w-4 h-4 bg-terracotta ring-4 ring-saffron/30 z-20'
                      : 'w-3 h-3 bg-white border-2 border-saffron hover:scale-125 z-10'
                  }`}
                  style={{ left: `${peakPct}%` }}
                />
              );
            })}
          </div>

          <p className="text-xs text-stone-500">
            Click any dot on the timeline or phrase on the right to jump straight to the hand gesture.
          </p>
        </div>
      </div>

      {/* Right 5 cols: Clean Interactive Hinglish Spoken Moments */}
      <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/80 shadow-sm flex flex-col max-h-[490px]">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-saffron" />
            <h3 className="font-display font-bold text-base text-ink">
              What {recipe.narrator.split('(')[0].trim()} Says
            </h3>
          </div>
          <span className="text-xs text-stone-400">Tap a phrase to jump</span>
        </div>

        <div className="p-3.5 overflow-y-auto space-y-2.5 flex-1">
          {recipe.transcript_segments.map((seg) => {
            const isCurrent = currentTime >= seg.start_sec && currentTime <= seg.end_sec;
            const linkedCues = recipe.andaaz_cues.filter((c) => seg.cue_ids.includes(c.cue_id));

            return (
              <div
                key={seg.segment_id}
                onClick={() => handleSeek(seg.start_sec, linkedCues[0])}
                className={`p-3.5 rounded-2xl border cursor-pointer transition ${
                  isCurrent
                    ? 'bg-amber-50/90 border-saffron shadow-sm'
                    : 'bg-cream/40 border-stone-200/70 hover:bg-parchment/50 hover:border-stone-300'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-stone-400 mb-1">
                  <span>{formatShortTime(seg.start_sec)}</span>
                  {isCurrent && (
                    <span className="text-terracotta font-semibold">Playing now</span>
                  )}
                </div>

                <p className="text-sm leading-relaxed text-ink">
                  {seg.words.length > 0
                    ? seg.words.map((w, idx) => (
                        <span
                          key={`${seg.segment_id}-w-${idx}`}
                          className={
                            w.is_vague_cue
                              ? 'bg-ghee/30 text-amber-950 font-semibold px-1 rounded mx-0.5'
                              : ''
                          }
                        >
                          {w.word}{' '}
                        </span>
                      ))
                    : seg.text}
                </p>

                {linkedCues.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {linkedCues.map((cue) => (
                      <button
                        key={cue.cue_id}
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          handleSeek(cue.gesture_peak_sec, cue);
                        }}
                        className={`text-xs font-medium px-2.5 py-1 rounded-full transition inline-flex items-center gap-1 ${
                          activeCue?.cue_id === cue.cue_id
                            ? 'bg-terracotta text-white shadow-sm'
                            : 'bg-white text-terracotta border border-saffron/40 hover:bg-saffron/10'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        <span className="truncate max-w-[230px]">{cue.decoded_measurement}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
