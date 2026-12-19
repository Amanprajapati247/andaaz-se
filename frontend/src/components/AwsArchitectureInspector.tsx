import React from 'react';
import { Cloud, Cpu, Database, FileCode2, HardDrive, Layers, Terminal } from 'lucide-react';
import type { AWSTelemetrySnapshot } from '../types/recipe';

interface AwsArchitectureInspectorProps {
  telemetry: AWSTelemetrySnapshot;
}

export const AwsArchitectureInspector: React.FC<AwsArchitectureInspectorProps> = ({
  telemetry,
}) => {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-ink">
          AWS Strands Agents & Infrastructure Inspector
        </h2>
        <p className="text-sm text-stone-600 mt-0.5">
          Live artifacts from <code className="font-mono text-xs bg-parchment px-1.5 py-0.5 rounded">boto3</code>{' '}
          SDK calls and the <code className="font-mono text-xs bg-parchment px-1.5 py-0.5 rounded">strands-agents</code>{' '}
          multi-agent orchestration loop — plus 1-click AWS SAM deployment manifest.
        </p>
      </div>

      {/* Top Service Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="flex items-center gap-2 text-xs font-mono text-stone-500">
            <Cloud className="w-4 h-4 text-saffron" />
            AWS Runtime Mode
          </div>
          <div className="font-mono font-bold text-base text-ink mt-1">
            {telemetry.aws_mode}
          </div>
          <div className="text-xs text-stone-500 mt-0.5">Region: {telemetry.region}</div>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="flex items-center gap-2 text-xs font-mono text-stone-500">
            <Cpu className="w-4 h-4 text-cardamom" />
            Strands SDK Provider
          </div>
          <div className="font-mono font-bold text-sm text-ink mt-1 truncate">
            {telemetry.strands_provider}
          </div>
          <div className="text-xs text-stone-500 mt-0.5">
            {telemetry.strands_agent_traces.length} @tool executions traced
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="flex items-center gap-2 text-xs font-mono text-stone-500">
            <HardDrive className="w-4 h-4 text-terracotta" />
            Amazon S3 Bucket
          </div>
          <div className="font-mono font-bold text-base text-ink mt-1">
            {telemetry.s3_bucket}
          </div>
          <div className="text-xs text-stone-500 mt-0.5">
            {telemetry.s3_objects.length} stored media/CV objects
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="flex items-center gap-2 text-xs font-mono text-stone-500">
            <Database className="w-4 h-4 text-amber-600" />
            DynamoDB + Transcribe
          </div>
          <div className="font-mono font-bold text-base text-ink mt-1">
            {telemetry.dynamodb_table}
          </div>
          <div className="text-xs text-stone-500 mt-0.5 truncate">
            Job: {telemetry.transcribe_job_name}
          </div>
        </div>
      </div>

      {/* Strands Multi-Agent Tool Call Trace */}
      <div className="rounded-2xl bg-charcoal text-cream p-5 border border-stone-700">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-ghee" />
            <h3 className="font-display text-lg font-bold">
              AWS Strands Multi-Agent Tool Execution Trace
            </h3>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-mono">
            {Object.entries(telemetry.pipeline_timing_ms).map(([k, v]) => (
              <span key={k} className="px-2 py-0.5 rounded bg-white/10 text-amber-200">
                {k}: {v.toFixed(0)}ms
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
          {telemetry.strands_agent_traces.map((tr, idx) => (
            <div
              key={`${tr.agent_name}-${tr.tool_name}-${idx}`}
              className="rounded-xl bg-black/40 border border-stone-700 p-3 font-mono text-xs"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-saffron/20 text-saffron font-semibold">
                    {tr.agent_name}
                  </span>
                  <span className="text-amber-200">→ @tool {tr.tool_name}()</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-emerald-400">{tr.status.toUpperCase()}</span>
                  <span className="text-stone-400">{tr.duration_ms.toFixed(1)} ms</span>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] text-stone-300">
                <pre className="bg-black/50 p-2 rounded-lg overflow-x-auto">
                  IN: {JSON.stringify(tr.tool_input, null, 2)}
                </pre>
                <pre className="bg-black/50 p-2 rounded-lg overflow-x-auto">
                  OUT: {JSON.stringify(tr.tool_output, null, 2)}
                </pre>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* S3 Objects + Transcribe JSON + DynamoDB Item */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-white border border-stone-200 p-4 space-y-3">
          <div className="flex items-center gap-2 font-display font-bold text-base text-ink">
            <HardDrive className="w-4 h-4 text-saffron" />
            Amazon S3 Bucket Inventory ({telemetry.s3_bucket})
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-stone-100 text-xs font-mono">
            {telemetry.s3_objects.map((obj) => (
              <div key={obj.key} className="py-2 flex items-center justify-between gap-2">
                <span className="truncate text-ink">{obj.uri}</span>
                <span className="shrink-0 text-stone-500">
                  {(obj.size_bytes / 1024).toFixed(1)} KB
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-stone-200 p-4 space-y-3">
          <div className="flex items-center gap-2 font-display font-bold text-base text-ink">
            <FileCode2 className="w-4 h-4 text-cardamom" />
            Amazon Transcribe Output & DynamoDB Record
          </div>
          <div className="space-y-2">
            <div className="text-xs font-mono text-stone-500">
              Amazon Transcribe JSON (word-level items snippet)
            </div>
            <pre className="text-[11px] font-mono bg-stone-900 text-amber-100 p-3 rounded-xl overflow-x-auto max-h-36">
              {JSON.stringify(telemetry.transcribe_sample_json, null, 2)}
            </pre>
            <div className="text-xs font-mono text-stone-500 pt-1">
              DynamoDB Item ({telemetry.dynamodb_table})
            </div>
            <pre className="text-[11px] font-mono bg-stone-900 text-emerald-100 p-3 rounded-xl overflow-x-auto max-h-36">
              {JSON.stringify(telemetry.dynamodb_item_preview, null, 2)}
            </pre>
          </div>
        </div>
      </div>

      {/* SAM Deployment Info */}
      <div className="rounded-2xl bg-parchment border border-amber-300/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Terminal className="w-5 h-5 text-terracotta shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-bold text-ink">Ready for Live AWS Cloud Deployment</div>
            <div className="text-stone-700 text-xs mt-0.5">
              Same codebase deploys to AWS Lambda + HTTP API + S3 + DynamoDB + Bedrock + Amplify via{' '}
              <code className="font-mono bg-white px-1.5 py-0.5 rounded">infra/template.yaml</code>{' '}
              and <code className="font-mono bg-white px-1.5 py-0.5 rounded">amplify.yml</code>.
            </div>
          </div>
        </div>
        <code className="text-xs font-mono bg-charcoal text-amber-200 px-3 py-2 rounded-xl shrink-0">
          sam build -t infra/template.yaml && sam deploy --guided
        </code>
      </div>
    </div>
  );
};
