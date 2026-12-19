import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Pause, Play, Sparkles } from 'lucide-react';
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

  const handleSeek = (sec: number, cue?: AndaazCue, autoPlay = true) => {
    if (videoRef.current) {
      videoRef.current.currentTime = Math.max(0, Math.min(sec, recipe.duration_sec));
      if (autoPlay) {
        videoRef.current.play().catch(() => {});
      }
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left 7 cols: Video + Timeline */}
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
            <div className="absolute top-3 right-3 w-44 sm:w-52 rounded-2xl overflow-hidden border-2 border-white/80 shadow-2xl bg-charcoal">
              <img
                src={resolveMediaUrl(activeCue.keyframe_annotated_url)}
                alt={activeCue.spoken_phrase}
                className="w-full h-auto block"
              />
              <div className="px-2.5 py-1 text-[11px] text-amber-100 bg-charcoal flex items-center justify-between">
                <span className="truncate">“{activeCue.spoken_phrase}”</span>
                <span className="font-mono text-ghee ml-1">
                  {formatShortTime(activeCue.gesture_peak_sec)}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="p-4 space-y-3 bg-white">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={togglePlay}
                className="w-8 h-8 rounded-full bg-ink text-cream flex items-center justify-center hover:bg-terracotta transition"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>
              <span className="text-xs font-mono text-stone-600">
                <strong className="text-ink">{formatShortTime(currentTime)}</strong> /{' '}
                {formatShortTime(recipe.duration_sec)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowMotionFocus((v) => !v)}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition ${
                showMotionFocus
                  ? 'bg-saffron text-white border-saffron'
                  : 'bg-cream text-ink border-stone-200 hover:border-saffron'
              }`}
            >
              {showMotionFocus ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              {showMotionFocus ? 'Hand Focus On' : 'Hand Focus'}
            </button>
          </div>

          <div
            className="relative h-2 bg-stone-200 rounded-full cursor-pointer"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              handleSeek(ratio * recipe.duration_sec, undefined, false);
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
                  title={cue.spoken_phrase}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    handleSeek(cue.gesture_peak_sec, cue, true);
                  }}
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full transition ${
                    isSelected
                      ? 'w-3.5 h-3.5 bg-terracotta ring-4 ring-saffron/30 z-20'
                      : 'w-2.5 h-2.5 bg-white border-2 border-saffron hover:scale-125 z-10'
                  }`}
                  style={{ left: `${peakPct}%` }}
                />
              );
            })}
          </div>

          {activeCue && (
            <div className="rounded-2xl bg-parchment/60 border border-amber-200/70 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="truncate">
                <span className="text-stone-500">“{activeCue.spoken_phrase}”</span>
                <span className="mx-1.5 text-saffron font-bold">→</span>
                <strong className="text-ink">{activeCue.decoded_measurement}</strong>
              </div>
              <span className="shrink-0 font-semibold text-cardamom">
                {Math.round(activeCue.confidence * 100)}% match
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Right 5 cols: Clean Clickable Moments */}
      <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/80 shadow-sm flex flex-col max-h-[455px]">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <h3 className="font-display font-bold text-base text-ink">Spoken Cues</h3>
          <span className="text-xs text-stone-400">Tap to jump</span>
        </div>

        <div className="p-3.5 overflow-y-auto space-y-2.5 flex-1">
          {recipe.transcript_segments.map((seg) => {
            const isCurrent = currentTime >= seg.start_sec && currentTime <= seg.end_sec;
            const linkedCues = recipe.andaaz_cues.filter((c) => seg.cue_ids.includes(c.cue_id));

            return (
              <div
                key={seg.segment_id}
                onClick={() => handleSeek(seg.start_sec, linkedCues[0])}
                className={`p-3 rounded-2xl border cursor-pointer transition ${
                  isCurrent
                    ? 'bg-amber-50/90 border-saffron'
                    : 'bg-cream/40 border-stone-200/70 hover:bg-parchment/50'
                }`}
              >
                <div className="text-[11px] font-mono text-stone-400 mb-1">
                  {formatShortTime(seg.start_sec)}
                </div>

                <p className="text-sm text-ink leading-snug">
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
                  <div className="mt-2 flex flex-wrap gap-1.5">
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
                            ? 'bg-terracotta text-white'
                            : 'bg-white text-terracotta border border-saffron/40 hover:bg-saffron/10'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        <span className="truncate max-w-[210px]">{cue.decoded_measurement}</span>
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
