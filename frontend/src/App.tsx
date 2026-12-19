import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Flame,
  Loader2,
  Plus,
  Share2,
  Trash2,
  Users,
  Utensils,
  Video,
  X,
} from 'lucide-react';
import type { AndaazCue, RecipeDetail, RecipeSummary } from './types/recipe';
import { analyzeSampleRecipe, deleteRecipe, getRecipe, listRecipes } from './api/client';
import { VideoStudio } from './components/VideoStudio';
import { CueDecoderPanel } from './components/CueDecoderPanel';
import { DonenessCheckpointsPanel } from './components/DonenessCheckpointsPanel';
import { CookAlongPanel } from './components/CookAlongPanel';
import { AwsArchitectureInspector } from './components/AwsArchitectureInspector';
import { UploadModal } from './components/UploadModal';

type TabId = 'decoder' | 'doneness' | 'cook';

function readRecipeParamFromUrl(): string | null {
  try {
    const sp = new URLSearchParams(window.location.search);
    return sp.get('recipe');
  } catch {
    return null;
  }
}

function syncRecipeParamToUrl(recipeId: string) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('recipe', recipeId);
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore URL errors
  }
}

export function App() {
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [activeRecipe, setActiveRecipe] = useState<RecipeDetail | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('decoder');
  const [activeCueId, setActiveCueId] = useState<string | null>(null);
  const [seekRequest, setSeekRequest] = useState<{ sec: number; seq: number } | null>(null);
  const [currentVideoSec, setCurrentVideoSec] = useState(0);
  const [loading, setLoading] = useState(true);
  const [switchingSample, setSwitchingSample] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [awsModalOpen, setAwsModalOpen] = useState(false);

  const loadRecipeDetail = async (id: string) => {
    const detail = await getRecipe(id);
    setActiveRecipe(detail);
    setActiveCueId(detail.andaaz_cues[0]?.cue_id ?? null);
    setCurrentVideoSec(0);
    syncRecipeParamToUrl(detail.recipe_id);
  };

  const refreshLibraryAndSelect = async (preferredId?: string) => {
    const list = await listRecipes();
    setRecipes(list);
    const urlId = readRecipeParamFromUrl();
    const targetId = preferredId || urlId || list[0]?.recipe_id || 'dadi-gajar-halwa';
    try {
      await loadRecipeDetail(targetId);
    } catch {
      await loadRecipeDetail('dadi-gajar-halwa');
    }
  };

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await refreshLibraryAndSelect();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to connect to server.');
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
      syncRecipeParamToUrl(detail.recipe_id);
      const list = await listRecipes();
      setRecipes(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load recipe.');
    } finally {
      setSwitchingSample(null);
    }
  };

  const handleDeleteActive = async () => {
    if (!activeRecipe || activeRecipe.is_sample || deletingId) return;
    setDeletingId(activeRecipe.recipe_id);
    setError(null);
    try {
      await deleteRecipe(activeRecipe.recipe_id);
      await refreshLibraryAndSelect('dadi-gajar-halwa');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete recipe.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleShare = () => {
    if (!activeRecipe) return;
    const url = new URL(window.location.href);
    url.searchParams.set('recipe', activeRecipe.recipe_id);
    navigator.clipboard?.writeText(url.toString()).then(() => {
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    });
  };

  const triggerSeek = (sec: number, cue?: AndaazCue) => {
    setSeekRequest((prev) => ({ sec, seq: (prev?.seq ?? 0) + 1 }));
    if (cue) setActiveCueId(cue.cue_id);
    setActiveTab('decoder');
  };

  return (
    <div className="min-h-screen paper-grid flex flex-col">
      {/* Ultra-Clean Top Bar */}
      <header className="sticky top-0 z-30 bg-cream/90 backdrop-blur-md border-b border-stone-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-terracotta to-saffron text-white flex items-center justify-center shadow-sm">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <span className="font-display text-xl font-bold tracking-tight text-ink">
                Andaaz Se
              </span>
              <p className="text-[11px] text-stone-500 hidden sm:block leading-none">
                Dadi’s recipes, measured for beginners
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 space-y-5">
        {/* Dish Pills */}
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
            .filter((r) => !r.is_sample && r.recipe_id !== 'dadi-gajar-halwa' && r.recipe_id !== 'chacha-dal-tadka')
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

          {switchingSample && <Loader2 className="w-4 h-4 text-terracotta animate-spin ml-1" />}
        </div>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-800">
            {error}
          </div>
        )}

        {loading && !activeRecipe ? (
          <div className="bg-white rounded-3xl border border-stone-200 p-14 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-7 h-7 text-saffron animate-spin" />
            <div className="font-display text-lg font-bold text-ink">Loading recipe...</div>
          </div>
        ) : (
          activeRecipe && (
            <>
              {/* Clean Compact Recipe Header */}
              <section className="rounded-3xl bg-white border border-stone-200/80 shadow-sm p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                    {activeRecipe.title}
                  </h1>
                  <div className="flex items-center gap-3 text-xs text-stone-500">
                    <span className="font-semibold text-terracotta">{activeRecipe.narrator}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> {activeRecipe.servings} servings
                    </span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {activeRecipe.total_time_min} min
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={handleShare}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-cream hover:bg-parchment text-ink border border-stone-200 text-xs sm:text-sm font-semibold transition"
                    title="Copy shareable recipe link"
                  >
                    {copiedShare ? (
                      <>
                        <Check className="w-4 h-4 text-cardamom" /> Link Copied
                      </>
                    ) : (
                      <>
                        <Share2 className="w-4 h-4" /> Share
                      </>
                    )}
                  </button>

                  {!activeRecipe.is_sample && (
                    <button
                      type="button"
                      disabled={deletingId !== null}
                      onClick={handleDeleteActive}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs sm:text-sm font-semibold transition disabled:opacity-50"
                      title="Delete uploaded recipe"
                    >
                      <Trash2 className="w-4 h-4" />
                      {deletingId ? 'Deleting...' : 'Delete'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveTab('cook')}
                    className="px-5 py-2.5 rounded-full bg-terracotta hover:bg-saffron text-white text-sm font-semibold transition shadow-sm"
                  >
                    Start Cooking →
                  </button>
                </div>
              </section>

              {/* Guided 3-Step Tabs */}
              <nav className="inline-flex flex-wrap items-center gap-1.5 bg-white/90 p-1.5 rounded-2xl border border-stone-200/80 shadow-sm">
                {[
                  { id: 'decoder' as TabId, label: '1. Watch & Learn', icon: Video },
                  { id: 'doneness' as TabId, label: '2. Check My Pan', icon: Camera },
                  { id: 'cook' as TabId, label: '3. Cook Step-by-Step', icon: Utensils },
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
            </>
          )
        )}
      </main>

      {activeRecipe && (
        <footer className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-6 pt-2 flex justify-end">
          <button
            type="button"
            onClick={() => setAwsModalOpen(true)}
            className="text-[11px] text-stone-400 hover:text-stone-600 transition"
          >
            Built with AWS
          </button>
        </footer>
      )}

      {awsModalOpen && activeRecipe && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-cream rounded-3xl border border-stone-300 shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-5 relative">
            <button
              type="button"
              onClick={() => setAwsModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-stone-200 text-stone-600"
            >
              <X className="w-4 h-4" />
            </button>
            <AwsArchitectureInspector telemetry={activeRecipe.aws_telemetry} />
          </div>
        </div>
      )}

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onCreated={async (created) => {
          setActiveRecipe(created);
          setActiveCueId(created.andaaz_cues[0]?.cue_id ?? null);
          setActiveTab('decoder');
          syncRecipeParamToUrl(created.recipe_id);
          const list = await listRecipes();
          setRecipes(list);
        }}
      />
    </div>
  );
}

export default App;
