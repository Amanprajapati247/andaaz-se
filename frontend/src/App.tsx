import React, { useEffect, useState } from 'react';
import {
  Camera,
  ChefHat,
  Clock,
  Cloud,
  Flame,
  Loader2,
  Plus,
  Users,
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
      {/* Clean Minimal Top Bar */}
      <header className="sticky top-0 z-30 bg-cream/90 backdrop-blur-md border-b border-stone-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-terracotta to-saffron text-white flex items-center justify-center shadow-sm shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="font-display text-xl font-bold tracking-tight text-ink">
                Andaaz Se
              </span>
              <p className="text-xs text-stone-500 hidden sm:block truncate">
                Dadi’s kitchen wisdom, decoded for your pan
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('aws')}
              className={`hidden sm:inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full border transition ${
                activeTab === 'aws'
                  ? 'bg-ink text-cream border-ink'
                  : 'bg-white text-stone-600 border-stone-200 hover:border-saffron'
              }`}
            >
              <Cloud className="w-3.5 h-3.5 text-saffron" />
              Powered by AWS
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-ink hover:bg-terracotta text-cream text-xs sm:text-sm font-semibold transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Upload Video
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-6">
        {/* Clean Recipe Switcher Pills */}
        <section className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={switchingSample !== null}
              onClick={() => handleLoadSample('dadi-gajar-halwa')}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition border ${
                activeRecipe?.recipe_id === 'dadi-gajar-halwa'
                  ? 'bg-terracotta text-white border-terracotta shadow-sm'
                  : 'bg-white text-ink border-stone-200 hover:border-saffron'
              }`}
            >
              {switchingSample === 'dadi-gajar-halwa' ? 'Loading...' : "Dadi's Gajar ka Halwa"}
            </button>

            <button
              type="button"
              disabled={switchingSample !== null}
              onClick={() => handleLoadSample('chacha-dal-tadka')}
              className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition border ${
                activeRecipe?.recipe_id === 'chacha-dal-tadka'
                  ? 'bg-terracotta text-white border-terracotta shadow-sm'
                  : 'bg-white text-ink border-stone-200 hover:border-saffron'
              }`}
            >
              {switchingSample === 'chacha-dal-tadka' ? 'Loading...' : "Chacha's Dal Tadka"}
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
                  className={`px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition border ${
                    activeRecipe?.recipe_id === r.recipe_id
                      ? 'bg-terracotta text-white border-terracotta shadow-sm'
                      : 'bg-white text-ink border-stone-200 hover:border-saffron'
                  }`}
                >
                  {r.title}
                </button>
              ))}
          </div>

          {switchingSample && (
            <div className="flex items-center gap-2 text-xs font-medium text-terracotta">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Preparing recipe...
            </div>
          )}
        </section>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-sm text-red-800">
            {error}
          </div>
        )}

        {loading && !activeRecipe ? (
          <div className="bg-white rounded-3xl border border-stone-200 p-12 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="w-8 h-8 text-saffron animate-spin" />
            <div className="font-display text-xl font-bold text-ink">
              Loading Dadi’s Kitchen...
            </div>
            <p className="text-sm text-stone-500 max-w-md">
              Preparing interactive video cues and visual checkpoints.
            </p>
          </div>
        ) : (
          activeRecipe && (
            <>
              {/* Clean Editorial Recipe Banner */}
              <section className="rounded-3xl bg-white border border-stone-200/80 shadow-sm p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-3 flex-wrap text-xs text-stone-500">
                    <span className="font-semibold text-terracotta">{activeRecipe.narrator}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> {activeRecipe.servings} servings
                    </span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> ~{activeRecipe.total_time_min} min
                    </span>
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                    {activeRecipe.title}
                  </h1>
                  <p className="text-sm text-stone-600 max-w-2xl">{activeRecipe.subtitle}</p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('cook')}
                    className="px-5 py-2.5 rounded-full bg-terracotta hover:bg-saffron text-white text-sm font-semibold transition shadow-sm"
                  >
                    Start Cooking
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('doneness')}
                    className="px-4 py-2.5 rounded-full bg-parchment hover:bg-amber-100 text-ink text-sm font-semibold transition"
                  >
                    Check My Pan
                  </button>
                </div>
              </section>

              {/* Clean Segmented Navigation */}
              <nav className="inline-flex flex-wrap items-center gap-1.5 bg-white/90 p-1.5 rounded-2xl border border-stone-200/80 shadow-sm">
                {[
                  { id: 'decoder' as TabId, label: 'Watch & Decode', icon: Video },
                  { id: 'doneness' as TabId, label: 'Check My Pan', icon: Camera },
                  { id: 'cook' as TabId, label: 'Cook Mode', icon: Utensils },
                  { id: 'aws' as TabId, label: 'AWS Pipeline', icon: Cloud },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition ${
                        active
                          ? 'bg-ink text-cream shadow-sm'
                          : 'text-stone-600 hover:text-ink hover:bg-cream'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-ghee' : 'text-saffron'}`} />
                      {tab.label}
                    </button>
                  );
                })}
              </nav>

              {/* Active Workspace */}
              {activeTab === 'decoder' && (
                <div className="space-y-6">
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

      <footer className="border-t border-stone-200/80 bg-white/60 mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-stone-500">
          <div className="flex items-center gap-2">
            <ChefHat className="w-4 h-4 text-terracotta" />
            <span>
              <strong>Andaaz Se</strong> — Every family recipe, decoded with precision
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('aws')}
            className="text-stone-500 hover:text-terracotta transition"
          >
            Powered by AWS Strands Agents, S3, Transcribe & DynamoDB
          </button>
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
