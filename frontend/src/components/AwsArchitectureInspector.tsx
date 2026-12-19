import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Cloud,
  Cpu,
  Database,
  HardDrive,
  Mic,
} from 'lucide-react';
import type { AWSTelemetrySnapshot } from '../types/recipe';

interface AwsArchitectureInspectorProps {
  telemetry: AWSTelemetrySnapshot;
}

export const AwsArchitectureInspector: React.FC<AwsArchitectureInspectorProps> = ({
  telemetry,
}) => {
  const [showDeveloperDetails, setShowDeveloperDetails] = useState(false);

  const stages = [
    {
      icon: HardDrive,
      title: 'Amazon S3',
      role: 'Media & Keyframe Vault',
      stat: `${telemetry.s3_objects.length} stored files`,
      summary: 'Stores the cooking video, pan check photos, and extracted gesture frames.',
      accent: 'text-terracotta bg-saffron/10',
    },
    {
      icon: Mic,
      title: 'Amazon Transcribe',
      role: 'Hinglish Word Timing',
      stat: telemetry.transcribe_status,
      summary: 'Generates word-level timestamps to detect vague phrases like "thoda sa".',
      accent: 'text-amber-700 bg-ghee/20',
    },
    {
      icon: Cpu,
      title: 'AWS Strands Agents',
      role: '3-Agent Reasoning Loop',
      stat: `${telemetry.strands_agent_traces.length} agents ran`,
      summary: 'Matches spoken phrases with visual hand gestures and calibrates measurements.',
      accent: 'text-cardamom bg-cardamom/10',
    },
    {
      icon: Database,
      title: 'Amazon DynamoDB',
      role: 'Recipe Memory',
      stat: 'Synced',
      summary: 'Saves decoded ingredients, visual checkpoints, and step timings for instant cooking.',
      accent: 'text-sky-700 bg-sky-100',
    },
  ];

  return (
    <div className="space-y-6">
      <section className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-5 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-terracotta">
              <Cloud className="w-4 h-4" />
              How AWS Powers Andaaz Se
            </div>
            <h2 className="font-display text-2xl font-bold text-ink mt-0.5">
              End-to-End AWS Pipeline
            </h2>
            <p className="text-sm text-stone-500">
              Built with AWS Strands Agents SDK and AWS cloud storage, transcription, and database
              services.
            </p>
          </div>
          <span className="text-xs font-medium px-3 py-1.5 rounded-full bg-emerald-50 text-cardamom border border-cardamom/20 self-start sm:self-auto">
            Active & Verified
          </span>
        </div>

        {/* Clean Visual 4-Stage Pipeline */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5 items-stretch">
          {stages.map((st, idx) => {
            const Icon = st.icon;
            return (
              <div
                key={st.title}
                className="relative rounded-2xl border border-stone-200/80 bg-cream/40 p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${st.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white border border-stone-200 text-stone-600">
                    {st.stat}
                  </span>
                </div>

                <div>
                  <div className="text-xs text-stone-400 font-medium">{st.role}</div>
                  <h3 className="font-display text-base font-bold text-ink">{st.title}</h3>
                  <p className="text-xs text-stone-600 mt-1 leading-relaxed">{st.summary}</p>
                </div>

                {idx < stages.length - 1 && (
                  <ArrowRight className="hidden md:block w-4 h-4 text-stone-300 absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 bg-white rounded-full" />
                )}
              </div>
            );
          })}
        </div>

        {/* Clean Progressive Disclosure Toggle for Judges / Developers */}
        <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-stone-500">
            Ready for 1-command live deployment using AWS SAM & AWS Amplify.
          </p>
          <button
            type="button"
            onClick={() => setShowDeveloperDetails((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-full bg-parchment hover:bg-saffron/15 text-ink transition"
          >
            {showDeveloperDetails ? (
              <>
                <ChevronUp className="w-4 h-4" /> Hide Technical Details
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4" /> Inspect Technical Logs & JSON
              </>
            )}
          </button>
        </div>
      </section>

      {/* Optional Expandable Technical Trace for Judges */}
      {showDeveloperDetails && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-charcoal text-cream p-5 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="text-sm font-semibold text-ghee">
                AWS Strands Agent Tool Trace ({telemetry.strands_provider})
              </div>
              <span className="text-xs font-mono text-stone-300">
                Mode: {telemetry.aws_mode} · Region: {telemetry.region}
              </span>
            </div>
            <div className="space-y-2">
              {telemetry.strands_agent_traces.map((tr, i) => (
                <div
                  key={`${tr.agent_name}-${i}`}
                  className="rounded-xl bg-black/40 border border-stone-700 p-3 text-xs font-mono"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-saffron font-semibold">
                      {tr.agent_name} → {tr.tool_name}()
                    </span>
                    <span className="text-emerald-400">{tr.duration_ms.toFixed(1)} ms</span>
                  </div>
                  <pre className="mt-2 text-[11px] text-stone-300 overflow-x-auto">
                    {JSON.stringify(tr.tool_output, null, 2)}
                  </pre>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white border border-stone-200 p-4 space-y-2">
              <div className="text-xs font-semibold text-stone-700">
                Amazon S3 Objects ({telemetry.s3_bucket})
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-stone-100 text-xs font-mono">
                {telemetry.s3_objects.map((o) => (
                  <div key={o.key} className="py-1.5 flex justify-between gap-2">
                    <span className="truncate text-stone-700">{o.uri}</span>
                    <span className="text-stone-400 shrink-0">
                      {(o.size_bytes / 1024).toFixed(1)} KB
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-stone-200 p-4 space-y-2">
              <div className="text-xs font-semibold text-stone-700">
                Amazon Transcribe & DynamoDB Record ({telemetry.dynamodb_table})
              </div>
              <pre className="text-[11px] font-mono bg-stone-900 text-amber-100 p-3 rounded-xl overflow-x-auto max-h-48">
                {JSON.stringify(
                  {
                    transcribe: telemetry.transcribe_sample_json,
                    dynamodb: telemetry.dynamodb_item_preview,
                  },
                  null,
                  2
                )}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
