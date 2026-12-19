import React, { useEffect, useState } from 'react';
import {
  Check,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Flame,
  ListChecks,
  Mic,
  MicOff,
  Pause,
  Play,
  PlayCircle,
  RotateCcw,
  Send,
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
  const [showAllSteps, setShowAllSteps] = useState(false);
  const [targetServings, setTargetServings] = useState(recipe.servings);
  const [checkedIngredients, setCheckedIngredients] = useState<Record<number, boolean>>({});
  const [timerSec, setTimerSec] = useState<number>(
    Math.round((recipe.steps[0]?.duration_min ?? 3) * 60)
  );
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerDone, setTimerDone] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [chatHistory, setChatHistory] = useState<
    Array<{ role: 'user' | 'coach'; text: string; jumpSec?: number | null }>
  >([
    {
      role: 'coach',
      text: `Ready to cook ${recipe.title}. Ask anything while you cook.`,
    },
  ]);

  const playChime = () => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
    } catch {
      // ignore audio context blocks
    }
  };

  useEffect(() => {
    setActiveStep(1);
    setTargetServings(recipe.servings);
    setCheckedIngredients({});
    setTimerRunning(false);
    setTimerDone(false);
    setTimerSec(Math.round((recipe.steps[0]?.duration_min ?? 3) * 60));
  }, [recipe.recipe_id, recipe.steps, recipe.servings]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setTimerDone(true);
          playChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const scaleFactor = targetServings / Math.max(1, recipe.servings);
  const scaleMeasure = (text: string): string => {
    if (Math.abs(scaleFactor - 1) < 0.01) return text;
    const scaled = text.replace(/(\d+(?:\.\d+)?)\s*\/\s*(\d+)|\b\d+(?:\.\d+)?\b/g, (m, num, den) => {
      if (num && den) {
        const val = (Number(num) / Number(den)) * scaleFactor;
        return Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, '');
      }
      const val = Number(m) * scaleFactor;
      return val >= 10 ? String(Math.round(val)) : val.toFixed(1).replace(/\.0$/, '');
    });
    return scaled
      .replace(/\b1\s+cups\b/gi, '1 cup')
      .replace(/\b1\s+servings\b/gi, '1 serving');
  };

  const currentStep =
    recipe.steps.find((s) => s.step_number === activeStep) ?? recipe.steps[0] ?? null;

  const selectStep = (stepNumber: number) => {
    setActiveStep(stepNumber);
    const st = recipe.steps.find((s) => s.step_number === stepNumber);
    if (st) {
      setTimerRunning(false);
      setTimerDone(false);
      setTimerSec(Math.max(30, Math.round(st.duration_min * 60)));
    }
  };

  const handleCopyMarkdown = () => {
    const lines = [
      `# ${recipe.title}`,
      '',
      '## Ingredients',
      ...recipe.ingredients.map((i) => `- ${i.name}: ${i.exact_metric}`),
      '',
      '## Steps',
      ...recipe.steps.map((s) => `${s.step_number}. ${s.title}: ${s.instruction}`),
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
        const utter = new SpeechSynthesisUtterance(resp.answer.replace(/\*\*/g, ''));
        utter.lang = 'en-IN';
        utter.rate = 1.02;
        window.speechSynthesis.speak(utter);
      }
    } catch (err) {
      setChatHistory((prev) => [
        ...prev,
        { role: 'coach', text: err instanceof Error ? err.message : 'Unable to answer.' },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const startVoiceListen = () => {
    const SpeechRec =
      (
        window as unknown as {
          SpeechRecognition?: new () => unknown;
          webkitSpeechRecognition?: new () => unknown;
        }
      ).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;

    if (!SpeechRec) return;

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
    'Can I add milk now?',
    'How much cardamom?',
    'What flame?',
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-7 space-y-5">
        {currentStep && (
          <div className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                {recipe.steps.map((s) => (
                  <button
                    key={s.step_number}
                    type="button"
                    onClick={() => selectStep(s.step_number)}
                    className={`h-8 px-3 rounded-full text-xs font-semibold transition ${
                      s.step_number === activeStep
                        ? 'bg-terracotta text-white'
                        : 'bg-parchment/70 text-stone-600 hover:bg-parchment'
                    }`}
                  >
                    Step {s.step_number}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowAllSteps((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-ink"
              >
                <ListChecks className="w-4 h-4 text-saffron" />
                {showAllSteps ? 'Focus' : 'All Steps'}
              </button>
            </div>

            {!showAllSteps ? (
              <>
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-terracotta">
                      <Flame className="w-3.5 h-3.5" />
                      {currentStep.heat_level}
                    </span>
                    <button
                      type="button"
                      onClick={() => onJumpToSec(currentStep.start_sec)}
                      className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-0.5 rounded-full bg-cream text-stone-700 border border-stone-200"
                    >
                      <PlayCircle className="w-3.5 h-3.5 text-saffron" />
                      {formatShortTime(currentStep.start_sec)}
                    </button>
                  </div>

                  <h2 className="font-display text-2xl font-bold text-ink">
                    {currentStep.step_number}. {currentStep.title}
                  </h2>

                  <p className="text-sm sm:text-base text-stone-700 leading-relaxed">
                    {currentStep.instruction}
                  </p>
                </div>

                <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 bg-charcoal text-cream px-3.5 py-1.5 rounded-full">
                    <Clock className="w-4 h-4 text-ghee" />
                    <span className="font-mono font-bold text-sm w-12">
                      {formatShortTime(timerSec)}
                    </span>
                    {timerDone && (
                      <span className="text-[11px] font-semibold text-ghee animate-pulse">
                        Done!
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setTimerDone(false);
                        setTimerRunning((r) => !r);
                      }}
                      className="w-7 h-7 rounded-full bg-saffron hover:bg-terracotta text-white flex items-center justify-center"
                      aria-label={timerRunning ? 'Pause' : 'Start'}
                    >
                      {timerRunning ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5 ml-0.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTimerRunning(false);
                        setTimerDone(false);
                        setTimerSec(Math.max(30, Math.round(currentStep.duration_min * 60)));
                      }}
                      className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-cream flex items-center justify-center"
                      aria-label="Reset"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={activeStep <= 1}
                      onClick={() => selectStep(activeStep - 1)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-stone-200 text-xs font-semibold text-stone-700 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-4 h-4" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={activeStep >= recipe.steps.length}
                      onClick={() => selectStep(activeStep + 1)}
                      className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full bg-ink hover:bg-terracotta text-cream text-xs font-semibold disabled:opacity-40"
                    >
                      Next <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-2">
                {recipe.steps.map((st) => (
                  <div
                    key={st.step_number}
                    onClick={() => {
                      selectStep(st.step_number);
                      setShowAllSteps(false);
                    }}
                    className={`p-3 rounded-2xl border cursor-pointer transition ${
                      st.step_number === activeStep
                        ? 'bg-parchment/70 border-saffron'
                        : 'bg-cream/50 border-stone-200'
                    }`}
                  >
                    <div className="font-display font-bold text-sm text-ink">
                      {st.step_number}. {st.title}
                    </div>
                    <p className="text-xs text-stone-600 mt-0.5">{st.instruction}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-5">
          <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
            <h3 className="font-display text-lg font-bold text-ink">Ingredients</h3>
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center gap-1.5 bg-cream border border-stone-200 rounded-full px-2.5 py-1 text-xs">
                <button
                  type="button"
                  onClick={() => setTargetServings((s) => Math.max(1, s - 1))}
                  className="w-5 h-5 rounded-full hover:bg-parchment font-bold text-ink"
                  aria-label="Decrease servings"
                >
                  −
                </button>
                <span className="font-medium text-ink min-w-[68px] text-center">
                  {targetServings} {targetServings === 1 ? 'serving' : 'servings'}
                </span>
                <button
                  type="button"
                  onClick={() => setTargetServings((s) => Math.min(24, s + 1))}
                  className="w-5 h-5 rounded-full hover:bg-parchment font-bold text-ink"
                  aria-label="Increase servings"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1 rounded-full bg-parchment text-ink"
              >
                {copiedMd ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-cardamom" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="divide-y divide-stone-100">
            {recipe.ingredients.map((ing, idx) => {
              const checked = !!checkedIngredients[idx];
              return (
                <label
                  key={`${ing.name}-${idx}`}
                  className="py-2 flex items-center justify-between gap-3 cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCheckedIngredients((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      className="w-4 h-4 rounded accent-terracotta"
                    />
                    <span className={`text-sm font-medium ${checked ? 'line-through text-stone-400' : 'text-ink'}`}>
                      {ing.name}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs sm:text-sm font-semibold text-terracotta">
                    {scaleMeasure(ing.exact_metric)}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/80 shadow-sm flex flex-col max-h-[540px]">
        <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ChefHat className="w-4 h-4 text-terracotta" />
            <h3 className="font-display font-bold text-base text-ink">Kitchen Copilot</h3>
          </div>
          <button
            type="button"
            onClick={() => setSpeakReplies((v) => !v)}
            className={`text-xs px-2.5 py-1 rounded-full flex items-center gap-1 ${
              speakReplies ? 'bg-cardamom/15 text-cardamom font-semibold' : 'bg-stone-100 text-stone-500'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            {speakReplies ? 'Voice' : 'Muted'}
          </button>
        </div>

        <div className="p-4 flex-1 overflow-y-auto space-y-2.5 bg-cream/35">
          {chatHistory.map((msg, i) => (
            <div
              key={i}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-terracotta text-white rounded-br-sm'
                    : 'bg-white border border-stone-200/80 text-ink rounded-bl-sm'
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
                    className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-terracotta hover:underline"
                  >
                    Watch @ {formatShortTime(msg.jumpSec)} →
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="p-3 border-t border-stone-100 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {quickQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => submitQuestion(q)}
                className="text-xs px-2.5 py-1 rounded-full bg-cream hover:bg-parchment text-stone-700 border border-stone-200/80"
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
            className="flex items-center gap-1.5"
          >
            <button
              type="button"
              onClick={startVoiceListen}
              className={`p-2 rounded-full border ${
                listening ? 'bg-red-500 text-white border-red-500' : 'bg-cream text-ink border-stone-200'
              }`}
              aria-label="Voice"
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question..."
              className="flex-1 rounded-full border border-stone-200 bg-cream/40 px-3.5 py-1.5 text-sm focus:outline-none"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="p-2 rounded-full bg-ink hover:bg-terracotta text-cream disabled:opacity-40"
              aria-label="Send"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
