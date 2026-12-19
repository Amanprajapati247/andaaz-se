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
  const [showAllSteps, setShowAllSteps] = useState(false);
  const [checkedIngredients, setCheckedIngredients] = useState<Record<number, boolean>>({});
  const [timerSec, setTimerSec] = useState<number>(
    Math.round((recipe.steps[0]?.duration_min ?? 3) * 60)
  );
  const [timerRunning, setTimerRunning] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);

  // Voice & Chat Copilot
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(true);
  const [chatHistory, setChatHistory] = useState<
    Array<{ role: 'user' | 'coach'; text: string; jumpSec?: number | null }>
  >([
    {
      role: 'coach',
      text: `Ready to cook ${recipe.title}? Tap any step or ask me a question hands-free while your hands are busy!`,
    },
  ]);

  useEffect(() => {
    setActiveStep(1);
    setCheckedIngredients({});
    setTimerRunning(false);
    setTimerSec(Math.round((recipe.steps[0]?.duration_min ?? 3) * 60));
  }, [recipe.recipe_id, recipe.steps]);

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

  const currentStep =
    recipe.steps.find((s) => s.step_number === activeStep) ?? recipe.steps[0] ?? null;

  const selectStep = (stepNumber: number) => {
    setActiveStep(stepNumber);
    const st = recipe.steps.find((s) => s.step_number === stepNumber);
    if (st) {
      setTimerRunning(false);
      setTimerSec(Math.max(30, Math.round(st.duration_min * 60)));
    }
  };

  const handleCopyMarkdown = () => {
    const lines = [
      `# ${recipe.title}`,
      `${recipe.subtitle}`,
      '',
      '## Ingredients',
      ...recipe.ingredients.map(
        (i) => `- **${i.name}**: ${i.exact_metric} ("${i.dadi_phrase}")`
      ),
      '',
      '## Steps',
      ...recipe.steps.map(
        (s) => `${s.step_number}. **${s.title}** (${s.duration_min} min · ${s.heat_level}): ${s.instruction}`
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
        const utter = new SpeechSynthesisUtterance(resp.answer.replace(/\*\*/g, ''));
        utter.lang = 'en-IN';
        utter.rate = 1.02;
        window.speechSynthesis.speak(utter);
      }
    } catch (err) {
      setChatHistory((prev) => [
        ...prev,
        {
          role: 'coach',
          text: err instanceof Error ? err.message : 'Unable to answer right now.',
        },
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

    if (!SpeechRec) {
      setChatHistory((prev) => [
        ...prev,
        {
          role: 'coach',
          text: 'Voice mic is unavailable in this browser — type below or tap a quick question!',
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
    'What flame should I keep?',
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 cols: Interactive Stepper + Prep Checklist */}
      <div className="lg:col-span-7 space-y-5">
        {/* Interactive Focused Stepper Card */}
        {currentStep && (
          <div className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-5 sm:p-6 space-y-5">
            {/* Step Progress Dots & Toggle */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                {recipe.steps.map((s) => (
                  <button
                    key={s.step_number}
                    type="button"
                    onClick={() => selectStep(s.step_number)}
                    className={`h-8 px-3 rounded-full text-xs font-semibold transition ${
                      s.step_number === activeStep
                        ? 'bg-terracotta text-white shadow-sm'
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
                className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-ink"
              >
                <ListChecks className="w-4 h-4 text-saffron" />
                {showAllSteps ? 'Focus Current Step' : 'View All Steps'}
              </button>
            </div>

            {!showAllSteps ? (
              <>
                {/* Current Step Focus */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-terracotta border border-amber-200/80">
                      <Flame className="w-3.5 h-3.5" />
                      {currentStep.heat_level} Heat
                    </span>
                    <button
                      type="button"
                      onClick={() => onJumpToSec(currentStep.start_sec)}
                      className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-cream text-stone-700 border border-stone-200 hover:border-saffron transition"
                    >
                      <PlayCircle className="w-3.5 h-3.5 text-saffron" />
                      Watch Clip ({formatShortTime(currentStep.start_sec)})
                    </button>
                  </div>

                  <h2 className="font-display text-2xl font-bold text-ink">
                    {currentStep.step_number}. {currentStep.title}
                  </h2>

                  <p className="text-base text-stone-700 leading-relaxed">
                    {currentStep.instruction}
                  </p>

                  <div className="rounded-2xl bg-emerald-50/70 border border-cardamom/20 px-4 py-3 text-sm text-cardamom flex items-start gap-2">
                    <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{currentStep.pro_tip}</span>
                  </div>
                </div>

                {/* Interactive Timer + Prev/Next Controls */}
                <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 bg-charcoal text-cream px-4 py-2 rounded-full">
                    <Clock className="w-4 h-4 text-ghee" />
                    <span className="font-mono font-bold text-base w-14">
                      {formatShortTime(timerSec)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTimerRunning((r) => !r)}
                      className="w-7 h-7 rounded-full bg-saffron hover:bg-terracotta text-white flex items-center justify-center transition"
                      aria-label={timerRunning ? 'Pause timer' : 'Start timer'}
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
                        setTimerSec(Math.max(30, Math.round(currentStep.duration_min * 60)));
                      }}
                      className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-cream flex items-center justify-center transition"
                      aria-label="Reset timer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={activeStep <= 1}
                      onClick={() => selectStep(activeStep - 1)}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-parchment/60 disabled:opacity-40 transition"
                    >
                      <ChevronLeft className="w-4 h-4" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={activeStep >= recipe.steps.length}
                      onClick={() => selectStep(activeStep + 1)}
                      className="inline-flex items-center gap-1 px-4 py-2 rounded-full bg-ink hover:bg-terracotta text-cream text-xs font-semibold disabled:opacity-40 transition"
                    >
                      Next Step <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-2.5">
                {recipe.steps.map((st) => (
                  <div
                    key={st.step_number}
                    onClick={() => {
                      selectStep(st.step_number);
                      setShowAllSteps(false);
                    }}
                    className={`p-3.5 rounded-2xl border cursor-pointer transition ${
                      st.step_number === activeStep
                        ? 'bg-parchment/70 border-saffron'
                        : 'bg-cream/50 border-stone-200 hover:border-stone-300'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                      <span>Step {st.step_number} · {st.heat_level}</span>
                      <span>{st.duration_min} min</span>
                    </div>
                    <div className="font-display font-bold text-base text-ink mt-0.5">
                      {st.title}
                    </div>
                    <p className="text-sm text-stone-600 mt-1">{st.instruction}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Interactive Prep Checklist */}
        <div className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-display text-lg font-bold text-ink">
                Ingredients ({recipe.servings} servings)
              </h3>
              <p className="text-xs text-stone-500">Check off items as you prep them</p>
            </div>
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-parchment hover:bg-saffron/15 text-ink transition"
            >
              {copiedMd ? (
                <>
                  <Check className="w-3.5 h-3.5 text-cardamom" /> Copied!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy Recipe
                </>
              )}
            </button>
          </div>

          <div className="divide-y divide-stone-100">
            {recipe.ingredients.map((ing, idx) => {
              const checked = !!checkedIngredients[idx];
              return (
                <label
                  key={`${ing.name}-${idx}`}
                  className="py-2.5 flex items-center justify-between gap-3 cursor-pointer select-none"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCheckedIngredients((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      className="w-4 h-4 rounded accent-terracotta"
                    />
                    <div className={checked ? 'line-through text-stone-400' : ''}>
                      <div className="text-sm font-medium text-ink">{ing.name}</div>
                      <div className="text-xs text-stone-400">“{ing.dadi_phrase}”</div>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-terracotta">
                    {ing.exact_metric}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right 5 cols: Friendly Kitchen Copilot */}
      <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/80 shadow-sm flex flex-col max-h-[600px]">
        <div className="px-5 py-4 border-b border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-saffron/15 text-terracotta flex items-center justify-center">
              <ChefHat className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base text-ink">
                Kitchen Copilot
              </h3>
              <p className="text-xs text-stone-500">Ask hands-free while cooking</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSpeakReplies((v) => !v)}
            className={`text-xs px-3 py-1.5 rounded-full flex items-center gap-1 transition ${
              speakReplies
                ? 'bg-cardamom/15 text-cardamom font-semibold'
                : 'bg-stone-100 text-stone-500'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            {speakReplies ? 'Voice On' : 'Muted'}
          </button>
        </div>

        <div className="p-4 flex-1 overflow-y-auto space-y-3 bg-cream/35">
          {chatHistory.map((msg, i) => (
            <div
              key={i}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-terracotta text-white rounded-br-sm'
                    : 'bg-white border border-stone-200/80 text-ink rounded-bl-sm shadow-sm'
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
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-terracotta hover:underline"
                  >
                    Watch moment @ {formatShortTime(msg.jumpSec)} →
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="p-3.5 border-t border-stone-100 bg-white rounded-b-3xl space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {quickQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => submitQuestion(q)}
                className="text-xs px-3 py-1 rounded-full bg-cream hover:bg-parchment text-stone-700 border border-stone-200/80 transition"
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
              className={`p-2.5 rounded-full border transition ${
                listening
                  ? 'bg-red-500 text-white border-red-500 animate-pulse'
                  : 'bg-cream text-ink border-stone-200 hover:bg-parchment'
              }`}
              title="Ask with voice"
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything (e.g., Is it ready for milk?)"
              className="flex-1 rounded-full border border-stone-200 bg-cream/40 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-saffron/30"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="p-2.5 rounded-full bg-ink hover:bg-terracotta text-cream transition disabled:opacity-40"
              aria-label="Send question"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
