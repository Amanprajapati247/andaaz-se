import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Play, Pause, Sparkles, Clock, Volume2 } from 'lucide-react';
import type { AndaazCue, RecipeDetail } from '../types/recipe';
import { resolveMediaUrl } from '../api/client';
import { cueTypeBadge, formatTimestamp, gestureLabel } from '../utils/format';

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
  const [showCvOverlay, setShowCvOverlay] = useState(false);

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
    if (cue) {
      onSelectCue(cue);
    }
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const progressPct =
    recipe.duration_sec > 0 ? Math.min(100, (currentTime / recipe.duration_sec) * 100) : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left 7 cols: Video Player + Synchronized Cue Timeline */}
      <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200/90 shadow-sm overflow-hidden flex flex-col">
        <div className="px-4 py-3 bg-charcoal text-cream flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-saffron animate-pulse" />
            <span className="text-xs font-mono uppercase tracking-wider text-amber-200/90 truncate">
              Audio-Visual Alignment Studio
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowCvOverlay((v) => !v)}
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full transition ${
              showCvOverlay
                ? 'bg-saffron text-white'
                : 'bg-white/10 text-amber-100 hover:bg-white/20'
            }`}
          >
            {showCvOverlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {showCvOverlay ? 'CV ROI Overlay ON' : 'Inspect CV ROI'}
          </button>
        </div>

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
          {showCvOverlay && activeCue && (
            <div className="absolute top-3 right-3 w-56 sm:w-64 rounded-xl overflow-hidden border-2 border-saffron shadow-xl bg-charcoal/95">
              <div className="px-2.5 py-1 text-[11px] font-mono text-amber-200 flex items-center justify-between bg-black/60">
                <span>CV PEAK @ {formatTimestamp(activeCue.gesture_peak_sec)}</span>
                <span className="text-saffron">
                  {activeCue.alignment_offset_sec >= 0 ? '+' : ''}
                  {activeCue.alignment_offset_sec.toFixed(1)}s
                </span>
              </div>
              <img
                src={resolveMediaUrl(activeCue.keyframe_annotated_url)}
                alt={activeCue.spoken_phrase}
                className="w-full h-auto block"
              />
            </div>
          )}
        </div>

        {/* Synchronized Cue Timeline Scrubber */}
        <div className="p-4 bg-parchment/50 border-t border-stone-200 space-y-3">
          <div className="flex items-center justify-between text-xs text-stone-600">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={togglePlay}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-ink text-cream font-medium hover:bg-terracotta transition"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>
              <span className="font-mono font-semibold text-ink">
                {formatTimestamp(currentTime)}
              </span>
              <span className="text-stone-400">/</span>
              <span className="font-mono text-stone-500">
                {formatTimestamp(recipe.duration_sec)}
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full border-2 border-terracotta bg-white inline-block" />
                Spoken cue
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rotate-45 bg-saffron inline-block" />
                CV gesture peak
              </span>
            </div>
          </div>

          {/* Interactive Timeline Bar */}
          <div
            className="relative h-10 bg-stone-200/80 rounded-xl cursor-pointer overflow-visible border border-stone-300/70"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              handleSeek(ratio * recipe.duration_sec);
            }}
          >
            {/* Playback progress fill */}
            <div
              className="absolute inset-y-0 left-0 bg-saffron/20 rounded-l-xl pointer-events-none"
              style={{ width: `${progressPct}%` }}
            />
            <div
              className="absolute inset-y-0 w-0.5 bg-terracotta pointer-events-none z-20"
              style={{ left: `${progressPct}%` }}
            />

            {/* Alignment bridges + pins */}
            {recipe.andaaz_cues.map((cue) => {
              const speechPct = (cue.speech_start_sec / Math.max(1, recipe.duration_sec)) * 100;
              const peakPct = (cue.gesture_peak_sec / Math.max(1, recipe.duration_sec)) * 100;
              const leftPct = Math.min(speechPct, peakPct);
              const spanPct = Math.max(1.2, Math.abs(peakPct - speechPct));
              const isSelected = activeCue?.cue_id === cue.cue_id;

              return (
                <React.Fragment key={cue.cue_id}>
                  <div
                    className={`absolute top-1/2 -translate-y-1/2 h-1.5 rounded-full pointer-events-none ${
                      isSelected ? 'bg-saffron' : 'bg-amber-500/60'
                    }`}
                    style={{ left: `${leftPct}%`, width: `${spanPct}%` }}
                  />
                  {/* Speech start ring */}
                  <button
                    type="button"
                    title={`Spoken: "${cue.spoken_phrase}" @ ${formatTimestamp(cue.speech_start_sec)}`}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      handleSeek(cue.speech_start_sec, cue);
                    }}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-terracotta bg-white z-10 hover:scale-125 transition"
                    style={{ left: `${speechPct}%` }}
                  />
                  {/* Gesture peak diamond */}
                  <button
                    type="button"
                    title={`CV Peak: ${gestureLabel(cue.gesture_classification)} @ ${formatTimestamp(
                      cue.gesture_peak_sec
                    )} (${cue.decoded_measurement})`}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      handleSeek(cue.gesture_peak_sec, cue);
                    }}
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rotate-45 z-20 transition hover:scale-125 ${
                      isSelected
                        ? 'bg-terracotta ring-2 ring-white shadow'
                        : 'bg-saffron border border-white'
                    }`}
                    style={{ left: `${peakPct}%` }}
                  />
                </React.Fragment>
              );
            })}
          </div>

          {/* Active Cue Quick Banner */}
          {activeCue && (
            <div className="rounded-xl bg-white border border-stone-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                      cueTypeBadge(activeCue.cue_type).classes
                    }`}
                  >
                    {cueTypeBadge(activeCue.cue_type).label}
                  </span>
                  <span className="text-xs font-mono text-stone-500">
                    Speech {formatTimestamp(activeCue.speech_start_sec)} → Gesture{' '}
                    {formatTimestamp(activeCue.gesture_peak_sec)} (
                    {activeCue.alignment_offset_sec >= 0 ? '+' : ''}
                    {activeCue.alignment_offset_sec.toFixed(1)}s)
                  </span>
                </div>
                <p className="text-sm font-semibold text-ink">
                  “{activeCue.spoken_phrase}” →{' '}
                  <span className="text-terracotta">{activeCue.decoded_measurement}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSeek(activeCue.gesture_peak_sec, activeCue)}
                className="shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-saffron/10 text-terracotta hover:bg-saffron/20 transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Jump to Gesture Peak
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right 5 cols: Hinglish Live Transcript with Clickable Andaaz Cue Pills */}
      <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200/90 shadow-sm flex flex-col max-h-[540px]">
        <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-saffron" />
            <h3 className="font-display font-bold text-base text-ink">
              Amazon Transcribe Hinglish Feed
            </h3>
          </div>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-parchment text-stone-700">
            {recipe.language_mix}
          </span>
        </div>

        <div className="p-3 overflow-y-auto space-y-2.5 flex-1">
          {recipe.transcript_segments.map((seg) => {
            const isCurrent = currentTime >= seg.start_sec && currentTime <= seg.end_sec;
            const linkedCues = recipe.andaaz_cues.filter((c) => seg.cue_ids.includes(c.cue_id));

            return (
              <div
                key={seg.segment_id}
                onClick={() => handleSeek(seg.start_sec, linkedCues[0])}
                className={`p-3 rounded-xl border cursor-pointer transition ${
                  isCurrent
                    ? 'bg-saffron/10 border-saffron shadow-sm'
                    : seg.has_andaaz_cue
                    ? 'bg-parchment/45 border-amber-200/80 hover:border-saffron/60'
                    : 'bg-white border-stone-200/80 hover:border-stone-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-stone-500">
                    <Clock className="w-3 h-3" />
                    {formatTimestamp(seg.start_sec)} – {formatTimestamp(seg.end_sec)}
                  </span>
                  <span className="text-[11px] font-medium text-stone-500">{seg.speaker}</span>
                </div>

                <p className="text-sm leading-relaxed text-ink">
                  {seg.words.length > 0
                    ? seg.words.map((w, idx) => (
                        <span
                          key={`${seg.segment_id}-w-${idx}`}
                          className={
                            w.is_vague_cue
                              ? 'bg-ghee/35 text-amber-950 font-semibold px-1 py-0.5 rounded mx-0.5 underline decoration-saffron decoration-wavy underline-offset-2'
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
                        className={`text-[11px] font-medium px-2 py-1 rounded-lg border transition flex items-center gap-1 ${
                          activeCue?.cue_id === cue.cue_id
                            ? 'bg-terracotta text-white border-terracotta'
                            : 'bg-white text-terracotta border-saffron/40 hover:bg-saffron/10'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        {cue.decoded_measurement}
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
