import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import type { ArchitectureBlueprint } from '../types/api.ts';

export function ArchitectureView() {
  const { apiRequest } = useAuth();
  const [blueprint, setBlueprint] = useState<ArchitectureBlueprint | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest<ArchitectureBlueprint>('/api/v1/architecture/blueprint', {
      authenticated: false,
    })
      .then((res) => {
        if (active) setBlueprint(res.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiRequest]);

  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white"
          />
        ))}
      </div>
    );
  }

  if (!blueprint) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Unable to load architecture blueprint.
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Summary Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-slate-900">
          {blueprint.architectureStyle}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {blueprint.framework} · API Prefix:{' '}
          <span className="font-mono text-slate-900">{blueprint.apiPrefix}</span>
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 md:grid-cols-3 text-xs">
          <div>
            <p className="font-semibold text-slate-900">Central Exception Filter</p>
            <p className="mt-1 font-mono text-slate-500 break-all">
              {blueprint.centralErrorHandling.filter}
            </p>
            <p className="mt-1 text-slate-600">
              {blueprint.centralErrorHandling.standard}
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900">PostgreSQL Error Translator</p>
            <p className="mt-1 font-mono text-slate-500 break-all">
              {blueprint.centralErrorHandling.pgTranslator}
            </p>
            <p className="mt-1 text-slate-600">
              Maps SQLSTATE 23505 / 23503 / 22P02 cleanly without leaking schema names.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900">DTO Validation Pipe</p>
            <p className="mt-1 font-mono text-slate-500 break-all">
              {blueprint.centralErrorHandling.validationPipe}
            </p>
            <p className="mt-1 text-slate-600">
              Converts Zod schemas into structured field-level error arrays.
            </p>
          </div>
        </div>
      </div>

      {/* Platform Capabilities: Compression & Database OCC */}
      {blueprint.platformCapabilities && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="text-sm font-semibold text-slate-900">
            Transport Compression &amp; Database Optimistic Concurrency Control
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-6 border-t border-slate-100 pt-4 md:grid-cols-2 text-xs">
            <div className="space-y-1.5">
              <p className="font-semibold text-slate-900">HTTP Response Compression</p>
              <p className="font-mono text-slate-500 break-all">
                {blueprint.platformCapabilities.responseCompression.middleware}
              </p>
              <p className="text-slate-600">
                Negotiated encodings:{' '}
                <span className="font-mono text-slate-900">
                  {blueprint.platformCapabilities.responseCompression.encodings.join(' · ')}
                </span>
              </p>
              <p className="text-slate-600">
                Minimum threshold:{' '}
                <span className="font-mono tabular-nums text-slate-900">
                  {blueprint.platformCapabilities.responseCompression.thresholdBytes} bytes
                </span>{' '}
                · Headers:{' '}
                <span className="font-mono text-slate-700">
                  {blueprint.platformCapabilities.responseCompression.headers.join(', ')}
                </span>
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-slate-900">Database Optimistic Concurrency (OCC)</p>
              <p className="font-mono text-slate-500 break-all">
                {blueprint.platformCapabilities.optimisticConcurrency.utility}
              </p>
              <p className="text-slate-600">
                Protected tables:{' '}
                <span className="font-mono text-slate-900">
                  {blueprint.platformCapabilities.optimisticConcurrency.protectedTables.join(', ')}
                </span>
              </p>
              <p className="font-mono text-[11px] text-slate-700">
                {blueprint.platformCapabilities.optimisticConcurrency.mechanism}
              </p>
              <p className="text-slate-600">
                Preconditions:{' '}
                <span className="font-mono text-slate-900">
                  {blueprint.platformCapabilities.optimisticConcurrency.httpHeaders.join(' · ')}
                </span>{' '}
                →{' '}
                <span className="font-mono text-orange-700">
                  {blueprint.platformCapabilities.optimisticConcurrency.conflictStatus}
                </span>
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Bounded Context Modules */}
      <div className="space-y-6">
        {blueprint.boundedContexts.map((ctx) => (
          <section
            key={ctx.name}
            className="rounded-xl border border-slate-200 bg-white overflow-hidden"
          >
            <div className="border-b border-slate-200 px-6 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h3 className="text-base font-semibold text-slate-900">{ctx.name}</h3>
                <span className="font-mono text-xs text-slate-500">
                  {ctx.path} · {ctx.layers.join(' / ')}
                </span>
              </div>
              <ul className="mt-3 space-y-1 text-xs text-slate-600 list-disc pl-4">
                {ctx.responsibilities.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="px-6 py-2.5 font-medium w-24">Method</th>
                    <th className="px-4 py-2.5 font-medium">Route</th>
                    <th className="px-4 py-2.5 font-medium w-32">Guard</th>
                    <th className="px-6 py-2.5 font-medium">Responsibility</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ctx.endpoints.map((ep) => (
                    <tr key={`${ep.method}-${ep.path}`} className="hover:bg-slate-50/70">
                      <td className="px-6 py-2.5 font-mono font-semibold text-orange-700">
                        {ep.method}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-900">
                        {ep.path}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{ep.auth}</td>
                      <td className="px-6 py-2.5 text-slate-600">{ep.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>

      {/* Deterministic Error Code Catalog */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h3 className="text-sm font-semibold text-slate-900">
          Deterministic Domain Error Codes
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Every exception thrown across domain, application, or repository adapters maps to one
          of these stable error codes in <span className="font-mono">ErrorCode</span>.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3 font-mono text-xs text-slate-700">
          {blueprint.centralErrorHandling.errorCodes.map((code) => (
            <div key={code} className="border-b border-slate-100 py-1.5">
              {code}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
