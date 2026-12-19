import React, { useEffect, useState } from 'react';
import {
  Check,
  ChefHat,
  Clock,
  Copy,
  Flame,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { AskCoachResponse, RecipeDetail } from '../types/recipe';
import { askCoach } from '../api/client';
import { formatShortTime } from '../utils/format';

interface CookAlongPanelProps {
  recipe: RecipeDetail;
  currentVideoSec: number;
  onJumpToSec: (sec: number) => void;
}

export const CookAlongPanel: React.FC<CookAlongPanelProps> = ({
  recipe,
  currentVideoSec,
  onJumpToSec,
}) => {
  const [activeStep, setActiveStep] = useState(1);
  const [timerSec, setTimerSec] = useState<number>(
    Math.round((recipe.steps[0]?.duration_min ?? 3) * 60)
  );
  const [timerRunning, setTimerRunning] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);

  // Voice & Chat Copilot state
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [chatHistory, setChatHistory] = useState<
    Array<{ role: 'user' | 'coach'; text: string; jumpSec?: number | null }>
  >([
    {
      role: 'coach',
      text: `Namaste! I’ve decoded ${recipe.narrator}’s ${recipe.title} into exact metrics and visual checkpoints. Ask me anything hands-free while you cook!`,
    },
  ]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const selectStep = (stepNumber: number) => {
    setActiveStep(stepNumber);
    const st = recipe.steps.find((s) => s.step_number === stepNumber);
    if (st) {
      setTimerRunning(false);
      setTimerSec(Math.max(30, Math.round(st.duration_min * 60)));
      onJumpToSec(st.start_sec);
    }
  };

  const handleCopyMarkdown = () => {
    const lines = [
      `# ${recipe.title}`,
      `> ${recipe.subtitle}`,
      `- **Source:** ${recipe.narrator} (${recipe.language_mix})`,
      `- **Servings:** ${recipe.servings} | **Total Time:** ${recipe.total_time_min} min`,
      '',
      '## Exact Decoded Ingredients',
      ...recipe.ingredients.map(
        (i) =>
          `- **${i.name}**: ${i.exact_metric} (${i.imperial_or_spoon}) — *Dadi said: "${i.dadi_phrase}"*`
      ),
      '',
      '## Step-by-Step Guide',
      ...recipe.steps.map(
        (s) =>
          `${s.step_number}. **${s.title}** (${s.duration_min} min · ${s.heat_level} heat): ${s.instruction} *(Tip: ${s.pro_tip})*`
      ),
    ];
    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2000);
    });
  };

  const submitQuestion = async (qText?: string) => {
    const trimmed = (qText ?? question).trim();
    if (!trimmed || asking) return;
    setQuestion('');
    setAsking(true);
    setChatHistory((prev) => [...prev, { role: 'user', text: trimmed }]);

    try {
      const resp: AskCoachResponse = await askCoach({
        recipeId: recipe.recipe_id,
        question: trimmed,
        currentVideoSec,
        activeStep,
      });
      setChatHistory((prev) => [
        ...prev,
        { role: 'coach', text: resp.answer, jumpSec: resp.jump_to_sec },
      ]);
      if (speakReplies && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(resp.answer);
        utter.lang = 'en-IN';
        utter.rate = 1.02;
        window.speechSynthesis.speak(utter);
      }
    } catch (err) {
      setChatHistory((prev) => [
        ...prev,
        {
          role: 'coach',
          text:
            err instanceof Error
              ? `Coach unavailable: ${err.message}`
              : 'Coach encountered an error.',
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const startVoiceListen = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setChatHistory((prev) => [
        ...prev,
        {
          role: 'coach',
          text: 'Browser Web Speech mic is unavailable here — type your question below or try the quick prompts!',
        },
      ]);
      return;
    }

    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    rec.lang = 'en-IN';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript;
      if (text) submitQuestion(text);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const quickQuestions = [
    'Can I add the milk now?',
    'How much cardamom is thoda sa?',
    'What heat should I keep?',
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left 7 cols: Ingredients + Beginner Steps with Live Timer */}
      <div className="lg:col-span-7 space-y-5">
        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-ink">
                Exact Decoded Ingredients
              </h2>
              <p className="text-xs text-stone-500">
                Every vague Hindi measure translated into exact grams & spoons ({recipe.servings}{' '}
                servings)
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-parchment hover:bg-saffron/15 text-ink border border-stone-300/70 transition"
            >
              {copiedMd ? (
                <>
                  <Check className="w-3.5 h-3.5 text-cardamom" /> Copied Recipe!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Export Markdown
                </>
              )}
            </button>
          </div>

          <div className="divide-y divide-stone-100">
            {recipe.ingredients.map((ing, idx) => (
              <div
                key={`${ing.name}-${idx}`}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold text-sm text-ink">{ing.name}</div>
                  <div className="text-xs text-stone-500 italic">
                    Dadi said: “{ing.dadi_phrase}”
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-mono font-bold text-terracotta">
                    {ing.exact_metric}
                  </div>
                  <div className="text-[11px] font-mono text-stone-500">
                    {ing.imperial_or_spoon} · {Math.round(ing.confidence * 100)}% conf
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Step-by-Step Cook-Along */}
        <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-ink">
                Interactive Cook-Along Steps
              </h2>
              <p className="text-xs text-stone-500">
                Click any step to jump to the video moment & load its step timer.
              </p>
            </div>

            {/* Live Step Timer Pill */}
            <div className="flex items-center gap-2 bg-charcoal text-cream px-3 py-2 rounded-xl">
              <Clock className="w-4 h-4 text-ghee" />
              <span className="font-mono font-bold text-base w-14">
                {formatShortTime(timerSec)}
              </span>
              <button
                type="button"
                onClick={() => setTimerRunning((r) => !r)}
                className="p-1 rounded bg-saffron hover:bg-terracotta text-white transition"
                title={timerRunning ? 'Pause timer' : 'Start timer'}
              >
                {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  const st = recipe.steps.find((s) => s.step_number === activeStep);
                  setTimerRunning(false);
                  setTimerSec(Math.max(30, Math.round((st?.duration_min ?? 3) * 60)));
                }}
                className="p-1 rounded bg-white/10 hover:bg-white/20 text-cream transition"
                title="Reset step timer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {recipe.steps.map((st) => {
              const isSelected = activeStep === st.step_number;
              return (
                <div
                  key={st.step_number}
                  onClick={() => selectStep(st.step_number)}
                  className={`p-4 rounded-xl border cursor-pointer transition ${
                    isSelected
                      ? 'bg-parchment/70 border-saffron shadow-sm'
                      : 'bg-stone-50/60 border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-6 h-6 rounded-full text-xs font-mono font-bold flex items-center justify-center ${
                          isSelected ? 'bg-terracotta text-white' : 'bg-stone-200 text-ink'
                        }`}
                      >
                        {st.step_number}
                      </span>
                      <h3 className="font-display font-bold text-base text-ink">{st.title}</h3>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-mono">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-stone-200 text-stone-700">
                        <Flame className="w-3 h-3 text-saffron" />
                        {st.heat_level}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-stone-200 text-stone-700">
                        ~{st.duration_min} min
                      </span>
                    </div>
                  </div>
                  <p className="text-sm text-stone-700 leading-relaxed mt-1">{st.instruction}</p>
                  <p className="text-xs text-cardamom font-medium mt-2 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    Pro tip: {st.pro_tip}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right 5 cols: Hands-Free Strands FirstTimerCoachAgent */}
      <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200 shadow-sm flex flex-col max-h-[680px]">
        <div className="px-4 py-3 border-b border-stone-200 bg-charcoal text-cream rounded-t-2xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ChefHat className="w-5 h-5 text-ghee" />
            <div>
              <h3 className="font-display font-bold text-base">
                Voice Kitchen Copilot
              </h3>
              <p className="text-[11px] font-mono text-stone-300">
                Powered by AWS Strands FirstTimerCoachAgent
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSpeakReplies((v) => !v)}
            className={`text-xs px-2.5 py-1 rounded-full flex items-center gap-1 transition ${
              speakReplies ? 'bg-cardamom text-white' : 'bg-white/10 text-stone-300'
            }`}
            title="Toggle spoken TTS replies"
          >
            <Volume2 className="w-3.5 h-3.5" />
            {speakReplies ? 'Voice ON' : 'Muted'}
          </button>
        </div>

        <div className="p-4 flex-1 overflow-y-auto space-y-3 bg-cream/40">
          {chatHistory.map((msg, i) => (
            <div
              key={i}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-terracotta text-white rounded-br-sm'
                    : 'bg-white border border-stone-200 text-ink rounded-bl-sm shadow-sm'
                }`}
              >
                <p>
                  {msg.text.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
                    part.startsWith('**') && part.endsWith('**') ? (
                      <strong key={idx} className="font-semibold">
                        {part.slice(2, -2)}
                      </strong>
                    ) : (
                      <React.Fragment key={idx}>{part}</React.Fragment>
                    )
                  )}
                </p>
                {msg.jumpSec !== undefined && msg.jumpSec !== null && (
                  <button
                    type="button"
                    onClick={() => onJumpToSec(msg.jumpSec!)}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-mono font-semibold text-terracotta hover:underline"
                  >
                    Jump to video @ {formatShortTime(msg.jumpSec)} →
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="p-3 border-t border-stone-200 bg-white rounded-b-2xl space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {quickQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => submitQuestion(q)}
                className="text-[11px] px-2.5 py-1 rounded-full bg-parchment hover:bg-saffron/15 text-ink border border-stone-200 transition"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitQuestion();
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              onClick={startVoiceListen}
              className={`p-2.5 rounded-xl border transition ${
                listening
                  ? 'bg-red-500 text-white border-red-500 animate-pulse'
                  : 'bg-parchment text-ink border-stone-300 hover:bg-saffron/15'
              }`}
              title="Ask using voice microphone"
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask Dadi's copilot (e.g., Is the ghee ready?)"
              className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-saffron/40"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="px-3.5 py-2 rounded-xl bg-ink hover:bg-terracotta text-cream text-sm font-semibold transition disabled:opacity-40 inline-flex items-center gap-1"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
