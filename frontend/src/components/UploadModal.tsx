import React, { useRef, useState } from 'react';
import { Film, Loader2, Mic, Radio, ShieldCheck, Square, Upload, Video, X } from 'lucide-react';
import type { RecipeDetail } from '../types/recipe';
import { uploadAndAnalyzeWithProgress } from '../api/client';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (recipe: RecipeDetail) => void;
}

const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const ALLOWED_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v']);

export const UploadModal: React.FC<UploadModalProps> = ({ open, onClose, onCreated }) => {
  const [title, setTitle] = useState('');
  const [narrator, setNarrator] = useState('Dadi');
  const [servings, setServings] = useState(4);
  const [transcriptText, setTranscriptText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [liveCaption, setLiveCaption] = useState('');
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState<string | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  if (!open) return null;

  const validateAndSetFile = (chosen: File | null) => {
    setError(null);
    if (!chosen) {
      setFile(null);
      return;
    }
    const dotIdx = chosen.name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? chosen.name.slice(dotIdx).toLowerCase() : '';
    if (!ALLOWED_EXTS.has(ext)) {
      setError('Unsupported format. Please select an MP4, WebM, or MOV video.');
      return;
    }
    if (chosen.size > MAX_VIDEO_BYTES) {
      setError('Video exceeds the 50 MB limit. Please upload a shorter clip.');
      return;
    }
    setFile(chosen);
    setRecordedPreviewUrl(null);
  };

  const startRecording = async () => {
    setError(null);
    setLiveCaption('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
      }
      chunksRef.current = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        const recordedFile = new File([blob], 'live-kitchen-recording.webm', {
          type: 'video/webm',
        });
        setFile(recordedFile);
        setRecordedPreviewUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecRef.current = rec;
      rec.start();
      setRecording(true);

      const SpeechRec =
        (
          window as unknown as {
            SpeechRecognition?: new () => unknown;
            webkitSpeechRecognition?: new () => unknown;
          }
        ).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => unknown })
          .webkitSpeechRecognition;
      if (SpeechRec) {
        const sr = new SpeechRec() as {
          lang: string;
          continuous: boolean;
          interimResults: boolean;
          onresult: (e: {
            results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }>;
          }) => void;
          onerror: () => void;
          start: () => void;
          stop: () => void;
        };
        sr.lang = 'en-IN';
        sr.continuous = true;
        sr.interimResults = true;
        sr.onresult = (e) => {
          const finals: string[] = [];
          let interim = '';
          for (let i = 0; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) finals.push(r[0].transcript);
            else interim += r[0].transcript;
          }
          const combined = [...finals, interim].join(' ').trim();
          setLiveCaption(combined);
          if (finals.length > 0) {
            setTranscriptText(finals.join('. ').trim());
          }
        };
        sr.onerror = () => {};
        sr.start();
        speechRecRef.current = sr;
      }
    } catch {
      setError('Camera or microphone unavailable — choose an MP4/WebM video file instead.');
    }
  };

  const stopRecording = () => {
    mediaRecRef.current?.stop();
    try {
      speechRecRef.current?.stop();
    } catch {
      // ignore if speech stopped already
    }
    if (liveCaption && !transcriptText.trim()) {
      setTranscriptText(liveCaption);
    }
    setRecording(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose a video file or record a kitchen clip first.');
      return;
    }
    setLoading(true);
    setProgressPct(5);
    setProgressLabel('Starting...');
    setError(null);
    try {
      const detail = await uploadAndAnalyzeWithProgress(
        {
          file,
          title: title.trim() || file.name.replace(/\.[^.]+$/, ''),
          narrator: narrator.trim() || 'Dadi',
          servings,
          transcriptText: transcriptText.trim(),
        },
        (lbl, pct) => {
          setProgressLabel(lbl);
          setProgressPct(pct);
        }
      );
      onCreated(detail);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-cream rounded-3xl border border-stone-300 shadow-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-4 bg-charcoal text-cream flex items-center justify-between rounded-t-3xl">
          <div className="flex items-center gap-2">
            <Film className="w-5 h-5 text-saffron" />
            <h3 className="font-display font-bold text-lg">
              Record or Upload a Cooking Video
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-stone-600 mb-1">
                Recipe Name
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Dadi's Gajar ka Halwa"
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Servings</label>
              <input
                type="number"
                min={1}
                max={20}
                value={servings}
                onChange={(e) => setServings(Number(e.target.value) || 4)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">
              Who is cooking?
            </label>
            <input
              type="text"
              value={narrator}
              onChange={(e) => setNarrator(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="border-2 border-dashed border-stone-300 hover:border-saffron bg-white rounded-2xl p-4 cursor-pointer flex flex-col items-center justify-center text-center gap-2 transition">
              <Upload className="w-6 h-6 text-saffron" />
              <div className="text-sm font-semibold text-ink">
                {file ? file.name : 'Choose MP4 / WebM / MOV'}
              </div>
              <div className="text-xs text-stone-500">
                Max 50 MB · Audio auto-transcribed
              </div>
              <input
                type="file"
                accept=".mp4,.webm,.mov,.m4v,video/*"
                className="hidden"
                onChange={(e) => validateAndSetFile(e.target.files?.[0] ?? null)}
              />
            </label>

            <div className="border border-stone-300 bg-white rounded-2xl p-4 flex flex-col items-center justify-center text-center gap-2">
              {!recording ? (
                <>
                  <Video className="w-6 h-6 text-cardamom" />
                  <button
                    type="button"
                    onClick={startRecording}
                    className="px-4 py-1.5 rounded-full bg-cardamom text-white text-xs font-semibold hover:bg-emerald-700 transition inline-flex items-center gap-1.5"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Record Live Video
                  </button>
                  <div className="text-[11px] text-stone-500">
                    Captures video + spoken words
                  </div>
                </>
              ) : (
                <>
                  <video
                    ref={liveVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full rounded-xl aspect-video bg-black"
                  />
                  {liveCaption && (
                    <div className="w-full text-left text-[11px] bg-parchment px-2.5 py-1.5 rounded-lg text-ink flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5 text-terracotta shrink-0" />
                      <span className="truncate">{liveCaption}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="px-4 py-1.5 rounded-full bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Square className="w-3 h-3" /> Stop Recording
                  </button>
                </>
              )}
              {recordedPreviewUrl && !recording && (
                <video
                  src={recordedPreviewUrl}
                  controls
                  className="w-full rounded-xl aspect-video bg-black mt-1"
                />
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">
              Commentary (Optional)
            </label>
            <textarea
              rows={2}
              value={transcriptText}
              onChange={(e) => setTranscriptText(e.target.value)}
              placeholder="Leave blank to auto-transcribe audio..."
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-stone-500">
            <ShieldCheck className="w-3.5 h-3.5 text-cardamom shrink-0" />
            <span>Private to your session. Uploaded clips automatically expire after 7 days.</span>
          </div>

          {loading && (
            <div className="rounded-2xl bg-white border border-stone-200 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-ink">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-saffron" />
                  {progressLabel}
                </span>
                <span className="font-mono text-terracotta">{progressPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-stone-200 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-saffron to-cardamom transition-all duration-300"
                  style={{ width: `${Math.max(5, progressPct)}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="px-4 py-2 rounded-full border border-stone-300 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !file}
              className="px-5 py-2 rounded-full bg-terracotta hover:bg-saffron text-white text-sm font-semibold transition inline-flex items-center gap-2 disabled:opacity-50"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Decoding...' : 'Decode Recipe'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
