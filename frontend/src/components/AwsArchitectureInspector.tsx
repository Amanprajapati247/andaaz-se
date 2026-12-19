import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Cpu, Database, HardDrive, Mic } from 'lucide-react';
import type { AWSTelemetrySnapshot } from '../types/recipe';

interface AwsArchitectureInspectorProps {
  telemetry: AWSTelemetrySnapshot;
}

export const AwsArchitectureInspector: React.FC<AwsArchitectureInspectorProps> = ({
  telemetry,
}) => {
  const [showLogs, setShowLogs] = useState(false);

  const services = [
    {
      icon: HardDrive,
      name: 'Amazon S3',
      detail: `${telemetry.s3_objects.length} media files`,
      accent: 'text-terracotta bg-saffron/10',
    },
    {
      icon: Mic,
      name: 'Amazon Transcribe',
      detail: telemetry.transcribe_status,
      accent: 'text-amber-700 bg-ghee/20',
    },
    {
      icon: Cpu,
      name: 'AWS Strands Agents',
      detail: `${telemetry.strands_agent_traces.length} agents`,
      accent: 'text-cardamom bg-cardamom/10',
    },
    {
      icon: Database,
      name: 'Amazon DynamoDB',
      detail: 'Synced',
      accent: 'text-sky-700 bg-sky-100',
    },
  ];

  return (
    <div className="space-y-4">
      <section className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-display text-xl font-bold text-ink">AWS Architecture</h2>
          <button
            type="button"
            onClick={() => setShowLogs((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full bg-parchment hover:bg-saffron/15 text-ink transition"
          >
            {showLogs ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" /> Hide Logs
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" /> Developer Logs
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {services.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.name}
                className="rounded-2xl border border-stone-200/80 bg-cream/40 p-4 space-y-2.5"
              >
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${s.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-display font-bold text-sm text-ink">{s.name}</div>
                  <div className="text-xs text-stone-500 mt-0.5">{s.detail}</div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {showLogs && (
        <div className="rounded-3xl bg-charcoal text-cream p-5 space-y-3 text-xs font-mono">
          <div className="flex items-center justify-between text-amber-200">
            <span>{telemetry.strands_provider}</span>
            <span>{telemetry.region}</span>
          </div>
          {telemetry.strands_agent_traces.map((tr, i) => (
            <div key={i} className="rounded-xl bg-black/40 border border-stone-700 p-3">
              <div className="flex justify-between text-saffron">
                <span>
                  {tr.agent_name} · {tr.tool_name}
                </span>
                <span className="text-emerald-400">{tr.duration_ms.toFixed(0)}ms</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
