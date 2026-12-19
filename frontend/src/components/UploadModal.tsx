import React, { useRef, useState } from 'react';
import { Film, Loader2, Radio, Square, Upload, Video, X } from 'lucide-react';
import type { RecipeDetail } from '../types/recipe';
import { uploadAndAnalyzeRecipe } from '../api/client';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (recipe: RecipeDetail) => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({ open, onClose, onCreated }) => {
  const [title, setTitle] = useState('Homemade Masala Chai (Live Test)');
  const [narrator, setNarrator] = useState('Home Cook');
  const [servings, setServings] = useState(2);
  const [transcriptText, setTranscriptText] = useState(
    'Pehle ek katori paani aur thoda sa adrak daal kar ubal aane do. Ab ek chutki chai patti aur thoda sa elaichi daal kar halka sunhera aur gaadha ho jaye tab tak pakao.'
  );
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live webcam recorder
  const [recording, setRecording] = useState(false);
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState<string | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  if (!open) return null;

  const startRecording = async () => {
    setError(null);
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
    } catch {
      setError('Camera/microphone permission unavailable — upload any .mp4/.webm video below.');
    }
  };

  const stopRecording = () => {
    mediaRecRef.current?.stop();
    setRecording(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose a video file or record a quick kitchen clip first.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const detail = await uploadAndAnalyzeRecipe({
        file,
        title,
        narrator,
        servings,
        transcriptText,
      });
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
      <div className="bg-cream rounded-2xl border border-stone-300 shadow-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-4 bg-charcoal text-cream flex items-center justify-between rounded-t-2xl">
          <div className="flex items-center gap-2">
            <Film className="w-5 h-5 text-saffron" />
            <h3 className="font-display font-bold text-lg">
              Decode a Cooking Video with Andaaz Se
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
              <label className="block text-xs font-mono text-stone-600 mb-1">Recipe Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-mono text-stone-600 mb-1">Servings</label>
              <input
                type="number"
                min={1}
                max={20}
                value={servings}
                onChange={(e) => setServings(Number(e.target.value) || 2)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono text-stone-600 mb-1">
              Cook / Family Narrator
            </label>
            <input
              type="text"
              value={narrator}
              onChange={(e) => setNarrator(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          {/* File Upload OR Live Webcam */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="border-2 border-dashed border-stone-300 hover:border-saffron bg-white rounded-xl p-4 cursor-pointer flex flex-col items-center justify-center text-center gap-2 transition">
              <Upload className="w-6 h-6 text-saffron" />
              <div className="text-sm font-semibold text-ink">
                {file ? file.name : 'Choose MP4 / WebM Video'}
              </div>
              <div className="text-xs text-stone-500">
                Uploaded to S3 & scanned by OpenCV + Strands
              </div>
              <input
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0] ?? null;
                  setFile(chosen);
                  setRecordedPreviewUrl(null);
                }}
              />
            </label>

            <div className="border border-stone-300 bg-white rounded-xl p-4 flex flex-col items-center justify-center text-center gap-2">
              {!recording ? (
                <>
                  <Video className="w-6 h-6 text-cardamom" />
                  <button
                    type="button"
                    onClick={startRecording}
                    className="px-3 py-1.5 rounded-lg bg-cardamom text-white text-xs font-semibold hover:bg-emerald-700 transition inline-flex items-center gap-1.5"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Record Webcam Clip
                  </button>
                  <div className="text-[11px] text-stone-500">
                    Demo a pinch/pour gesture live
                  </div>
                </>
              ) : (
                <>
                  <video
                    ref={liveVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full rounded-lg aspect-video bg-black"
                  />
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Square className="w-3 h-3" /> Stop Recording
                  </button>
                </>
              )}
              {recordedPreviewUrl && !recording && (
                <video
                  src={recordedPreviewUrl}
                  controls
                  className="w-full rounded-lg aspect-video bg-black mt-1"
                />
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-mono text-stone-600 mb-1">
              Spoken Hinglish / English Commentary (for Amazon Transcribe Alignment)
            </label>
            <textarea
              rows={3}
              value={transcriptText}
              onChange={(e) => setTranscriptText(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            />
            <p className="text-[11px] text-stone-500 mt-1">
              Tip: Include phrases like “thoda sa”, “ek chutki”, “ek katori”, or “jab tak ghee na
              chhode” to watch the OpenCV cue aligner locate the exact gesture frames!
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-stone-300 text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !file}
              className="px-5 py-2 rounded-xl bg-terracotta hover:bg-saffron text-white text-sm font-semibold transition inline-flex items-center gap-2 disabled:opacity-50"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Analyzing Video with Strands...' : 'Upload to S3 & Decode'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
