import React, { useEffect, useState } from 'react';
import {
  Camera,
  ChefHat,
  Cloud,
  Flame,
  Loader2,
  Plus,
  Sparkles,
  Utensils,
  Video,
} from 'lucide-react';
import type { AndaazCue, RecipeDetail, RecipeSummary } from './types/recipe';
import { analyzeSampleRecipe, getRecipe, listRecipes } from './api/client';
import { VideoStudio } from './components/VideoStudio';
import { CueDecoderPanel } from './components/CueDecoderPanel';
import { DonenessCheckpointsPanel } from './components/DonenessCheckpointsPanel';
import { CookAlongPanel } from './components/CookAlongPanel';
import { AwsArchitectureInspector } from './components/AwsArchitectureInspector';
import { UploadModal } from './components/UploadModal';

type TabId = 'decoder' | 'doneness' | 'cook' | 'aws';

export function App() {
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [activeRecipe, setActiveRecipe] = useState<RecipeDetail | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('decoder');
  const [activeCueId, setActiveCueId] = useState<string | null>(null);
  const [seekRequest, setSeekRequest] = useState<{ sec: number; seq: number } | null>(null);
  const [currentVideoSec, setCurrentVideoSec] = useState(0);
  const [loading, setLoading] = useState(true);
  const [switchingSample, setSwitchingSample] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const loadRecipeDetail = async (id: string) => {
    const detail = await getRecipe(id);
    setActiveRecipe(detail);
    setActiveCueId(detail.andaaz_cues[0]?.cue_id ?? null);
    setCurrentVideoSec(0);
  };

  const refreshLibraryAndSelect = async (preferredId?: string) => {
    const list = await listRecipes();
    setRecipes(list);
    const targetId = preferredId || list[0]?.recipe_id || 'dadi-gajar-halwa';
    await loadRecipeDetail(targetId);
  };

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await refreshLibraryAndSelect('dadi-gajar-halwa');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach Andaaz Se backend.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleLoadSample = async (sampleId: string) => {
    setSwitchingSample(sampleId);
    setError(null);
    try {
      const detail = await analyzeSampleRecipe(sampleId);
      setActiveRecipe(detail);
      setActiveCueId(detail.andaaz_cues[0]?.cue_id ?? null);
      const list = await listRecipes();
      setRecipes(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample recipe.');
    } finally {
      setSwitchingSample(null);
    }
  };

  const triggerSeek = (sec: number, cue?: AndaazCue) => {
    setSeekRequest((prev) => ({ sec, seq: (prev?.seq ?? 0) + 1 }));
    if (cue) setActiveCueId(cue.cue_id);
    setActiveTab('decoder');
  };

  return (
    <div className="min-h-screen paper-grid flex flex-col">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 bg-cream/90 backdrop-blur-md border-b border-stone-200/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-terracotta to-saffron text-white flex items-center justify-center shadow-sm">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-xl font-bold tracking-tight text-ink">
                  Andaaz Se
                </span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-parchment border border-amber-300/70 text-terracotta font-semibold">
                  AWS Winter Hacks
                </span>
              </div>
              <p className="text-xs text-stone-500">
                Lining up what Dadi says with what her hands actually do
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {activeRecipe && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-stone-700">
                <span className="w-2 h-2 rounded-full bg-cardamom" />
                {activeRecipe.aws_telemetry.aws_mode} · Strands SDK
              </span>
            )}
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ink hover:bg-terracotta text-cream text-sm font-semibold transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Decode Video / Record
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-6">
        {/* Recipe Switcher Bar */}
        <section className="flex flex-wrap items-center justify-between gap-3 bg-white/80 rounded-2xl border border-stone-200/90 p-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-mono uppercase tracking-wider text-stone-500 px-2">
              Winter Kitchens:
            </span>
            <button
              type="button"
              disabled={switchingSample !== null}
              onClick={() => handleLoadSample('dadi-gajar-halwa')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition border ${
                activeRecipe?.recipe_id === 'dadi-gajar-halwa'
                  ? 'bg-terracotta text-white border-terracotta shadow-sm'
                  : 'bg-parchment/70 text-ink border-stone-200 hover:border-saffron'
              }`}
            >
              {switchingSample === 'dadi-gajar-halwa' ? 'Decoding...' : "Dadi's Gajar ka Halwa"}
            </button>

            <button
              type="button"
              disabled={switchingSample !== null}
              onClick={() => handleLoadSample('chacha-dal-tadka')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition border ${
                activeRecipe?.recipe_id === 'chacha-dal-tadka'
                  ? 'bg-terracotta text-white border-terracotta shadow-sm'
                  : 'bg-parchment/70 text-ink border-stone-200 hover:border-saffron'
              }`}
            >
              {switchingSample === 'chacha-dal-tadka' ? 'Decoding...' : "Chacha's Dal Tadka"}
            </button>

            {recipes
              .filter(
                (r) => r.recipe_id !== 'dadi-gajar-halwa' && r.recipe_id !== 'chacha-dal-tadka'
              )
              .map((r) => (
                <button
                  key={r.recipe_id}
                  type="button"
                  onClick={() => loadRecipeDetail(r.recipe_id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition border ${
                    activeRecipe?.recipe_id === r.recipe_id
                      ? 'bg-terracotta text-white border-terracotta'
                      : 'bg-white text-ink border-stone-200 hover:border-saffron'
                  }`}
                >
                  {r.title}
                </button>
              ))}
          </div>

          {switchingSample && (
            <div className="flex items-center gap-2 text-xs font-mono text-terracotta pr-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Running S3 + OpenCV + Strands Pipeline...
            </div>
          )}
        </section>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-sm text-red-800">
            {error}
          </div>
        )}

        {loading && !activeRecipe ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="w-8 h-8 text-saffron animate-spin" />
            <div className="font-display text-xl font-bold text-ink">
              Warming up S3, Amazon Transcribe & AWS Strands Agents...
            </div>
            <p className="text-sm text-stone-500 max-w-md">
              Generating Dadi’s Gajar ka Halwa video sample and extracting OpenCV motion & sheen
              evidence.
            </p>
          </div>
        ) : (
          activeRecipe && (
            <>
              {/* Hero Summary Banner */}
              <section className="rounded-2xl bg-gradient-to-br from-charcoal via-charcoal to-stone-800 text-cream p-5 sm:p-6 shadow-md border border-stone-700">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap text-xs font-mono text-amber-300">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10">
                        <Sparkles className="w-3 h-3" /> {activeRecipe.narrator}
                      </span>
                      <span>·</span>
                      <span>{activeRecipe.servings} servings</span>
                      <span>·</span>
                      <span>~{activeRecipe.total_time_min} min</span>
                      <span>·</span>
                      <span className="text-stone-300 truncate max-w-xs">
                        {activeRecipe.source_s3_uri}
                      </span>
                    </div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                      {activeRecipe.title}
                    </h1>
                    <p className="text-sm text-stone-300 max-w-3xl">{activeRecipe.subtitle}</p>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 shrink-0">
                    <div className="rounded-xl bg-white/10 px-3.5 py-2.5 text-center border border-white/10">
                      <div className="text-xl font-mono font-bold text-ghee">
                        {activeRecipe.andaaz_cues.length}
                      </div>
                      <div className="text-[11px] text-stone-300">Andaaz Cues</div>
                    </div>
                    <div className="rounded-xl bg-white/10 px-3.5 py-2.5 text-center border border-white/10">
                      <div className="text-xl font-mono font-bold text-emerald-300">
                        {activeRecipe.doneness_checkpoints.length}
                      </div>
                      <div className="text-[11px] text-stone-300">Checkpoints</div>
                    </div>
                    <div className="rounded-xl bg-white/10 px-3.5 py-2.5 text-center border border-white/10">
                      <div className="text-xl font-mono font-bold text-amber-200">
                        {activeRecipe.aws_telemetry.strands_agent_traces.length}
                      </div>
                      <div className="text-[11px] text-stone-300">Strands Calls</div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Studio Navigation Tabs */}
              <nav className="grid grid-cols-2 lg:flex lg:flex-wrap items-center gap-2">
                {[
                  {
                    id: 'decoder' as TabId,
                    label: 'Video & Cue Decoder',
                    icon: Video,
                  },
                  {
                    id: 'doneness' as TabId,
                    label: 'Doneness & Check My Pan',
                    icon: Camera,
                  },
                  {
                    id: 'cook' as TabId,
                    label: 'Cook-Along & Copilot',
                    icon: Utensils,
                  },
                  {
                    id: 'aws' as TabId,
                    label: 'AWS Strands & Cloud',
                    icon: Cloud,
                  },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex items-center justify-center lg:justify-start gap-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition border ${
                        active
                          ? 'bg-ink text-cream border-ink shadow-sm'
                          : 'bg-white text-stone-700 border-stone-200 hover:border-saffron hover:text-ink'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-ghee' : 'text-saffron'}`} />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Active Workspace Panel */}
              {activeTab === 'decoder' && (
                <div className="space-y-8">
                  <VideoStudio
                    recipe={activeRecipe}
                    activeCueId={activeCueId}
                    seekRequest={seekRequest}
                    onSelectCue={(c) => setActiveCueId(c.cue_id)}
                    onTimeUpdate={(sec) => setCurrentVideoSec(sec)}
                  />
                  <CueDecoderPanel
                    cues={activeRecipe.andaaz_cues}
                    activeCueId={activeCueId}
                    onJumpToCue={(cue) => triggerSeek(cue.gesture_peak_sec, cue)}
                  />
                </div>
              )}

              {activeTab === 'doneness' && (
                <DonenessCheckpointsPanel
                  recipeId={activeRecipe.recipe_id}
                  checkpoints={activeRecipe.doneness_checkpoints}
                  onSeekVideo={(sec) => triggerSeek(sec)}
                />
              )}

              {activeTab === 'cook' && (
                <CookAlongPanel
                  recipe={activeRecipe}
                  currentVideoSec={currentVideoSec}
                  onJumpToSec={(sec) => triggerSeek(sec)}
                />
              )}

              {activeTab === 'aws' && (
                <AwsArchitectureInspector telemetry={activeRecipe.aws_telemetry} />
              )}
            </>
          )
        )}
      </main>

      <footer className="border-t border-stone-200 bg-white/70 mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-stone-500">
          <div className="flex items-center gap-2">
            <ChefHat className="w-4 h-4 text-terracotta" />
            <span>
              <strong>Andaaz Se</strong> — Built for WeMakeDevs × AWS Builder Center Winter Hacks
              (Dec 2026)
            </span>
          </div>
          <div className="font-mono text-[11px]">
            AWS Strands Agents · Amazon S3 · Amazon Transcribe · DynamoDB · SAM
          </div>
        </div>
      </footer>

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onCreated={async (created) => {
          setActiveRecipe(created);
          setActiveCueId(created.andaaz_cues[0]?.cue_id ?? null);
          setActiveTab('decoder');
          const list = await listRecipes();
          setRecipes(list);
        }}
      />
    </div>
  );
}

export default App;
