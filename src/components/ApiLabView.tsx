import React, { useState } from 'react';
import { Play } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface EndpointPreset {
  id: string;
  label: string;
  category: 'Auth & Security' | 'Central Error Handling' | 'OCC & Compression' | 'Reddit Domain';
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  sendAuth: boolean;
  ifMatch?: string;
  noCompression?: boolean;
  body?: string;
}

const PRESETS: EndpointPreset[] = [
  {
    id: 'occ-post-etag',
    label: 'GET Single Post + ETag & Vary Headers',
    category: 'OCC & Compression',
    method: 'GET',
    path: '/api/v1/posts/33333333-3333-4333-8333-333333333301',
    sendAuth: true,
  },
  {
    id: 'occ-stale-post-patch',
    label: '409 OCC Conflict (Stale If-Match on Post)',
    category: 'OCC & Compression',
    method: 'PATCH',
    path: '/api/v1/posts/33333333-3333-4333-8333-333333333301',
    sendAuth: true,
    ifMatch: '"v999"',
    body: JSON.stringify(
      {
        title: 'Concurrent edit with stale version precondition',
        expectedVersion: 999,
      },
      null,
      2,
    ),
  },
  {
    id: 'occ-community-patch',
    label: 'PATCH Community Metadata (If-Match OCC)',
    category: 'OCC & Compression',
    method: 'PATCH',
    path: '/api/v1/communities/nestjs',
    sendAuth: true,
    ifMatch: '"v1"',
    body: JSON.stringify(
      {
        description:
          'NestJS modular monoliths, hexagonal DDD architecture, and database OCC patterns.',
        expectedVersion: 1,
      },
      null,
      2,
    ),
  },
  {
    id: 'compression-blueprint',
    label: 'GET Compressed Blueprint (Brotli/Gzip + Vary)',
    category: 'OCC & Compression',
    method: 'GET',
    path: '/api/v1/architecture/blueprint',
    sendAuth: false,
  },
  {
    id: 'err-validation',
    label: '400 Validation Error (Invalid Email & Short Fields)',
    category: 'Central Error Handling',
    method: 'POST',
    path: '/api/v1/auth/register',
    sendAuth: false,
    body: JSON.stringify(
      {
        email: 'not-an-email',
        username: 'a',
        displayName: 'X',
        password: 'weak',
      },
      null,
      2,
    ),
  },
  {
    id: 'err-password-policy',
    label: '422 Domain Rule (Password Contains Username)',
    category: 'Central Error Handling',
    method: 'POST',
    path: '/api/v1/auth/register',
    sendAuth: false,
    body: JSON.stringify(
      {
        email: 'policy.check@example.com',
        username: 'architect99',
        displayName: 'Policy Test',
        password: 'MyArchitect99Password!',
      },
      null,
      2,
    ),
  },
  {
    id: 'err-invalid-creds',
    label: '401 Invalid Credentials (Constant-Time Defense)',
    category: 'Central Error Handling',
    method: 'POST',
    path: '/api/v1/auth/login',
    sendAuth: false,
    body: JSON.stringify(
      {
        email: 'unknown.user@example.com',
        password: 'WrongPassword123',
      },
      null,
      2,
    ),
  },
  {
    id: 'err-missing-token',
    label: '401 Missing Bearer Token on Protected Route',
    category: 'Central Error Handling',
    method: 'GET',
    path: '/api/v1/auth/me',
    sendAuth: false,
  },
  {
    id: 'err-rbac',
    label: '403 Insufficient RBAC Role (Admin-Only Route)',
    category: 'Central Error Handling',
    method: 'PATCH',
    path: '/api/v1/auth/users/11111111-1111-4111-8111-111111111102/role',
    sendAuth: true,
    body: JSON.stringify({ role: 'ADMIN' }, null, 2),
  },
  {
    id: 'err-not-found',
    label: '404 Domain Not Found (Unknown Community)',
    category: 'Central Error Handling',
    method: 'GET',
    path: '/api/v1/communities/nonexistent_sub',
    sendAuth: false,
  },
  {
    id: 'auth-me',
    label: 'GET Current Principal (/auth/me + ETag)',
    category: 'Auth & Security',
    method: 'GET',
    path: '/api/v1/auth/me',
    sendAuth: true,
  },
  {
    id: 'auth-sessions',
    label: 'GET Device Sessions (/auth/sessions)',
    category: 'Auth & Security',
    method: 'GET',
    path: '/api/v1/auth/sessions',
    sendAuth: true,
  },
  {
    id: 'reddit-feed',
    label: 'GET Hot Posts Feed (/posts?sort=hot)',
    category: 'Reddit Domain',
    method: 'GET',
    path: '/api/v1/posts?sort=hot&limit=10',
    sendAuth: true,
  },
  {
    id: 'reddit-communities',
    label: 'GET Communities Catalog (/communities)',
    category: 'Reddit Domain',
    method: 'GET',
    path: '/api/v1/communities',
    sendAuth: true,
  },
];

export function ApiLabView() {
  const { accessToken } = useAuth();
  const [selectedId, setSelectedId] = useState<string>(PRESETS[0].id);
  const [method, setMethod] = useState<'GET' | 'POST' | 'PATCH' | 'DELETE'>(PRESETS[0].method);
  const [path, setPath] = useState<string>(PRESETS[0].path);
  const [sendAuth, setSendAuth] = useState<boolean>(PRESETS[0].sendAuth);
  const [ifMatch, setIfMatch] = useState<string>(PRESETS[0].ifMatch ?? '');
  const [noCompression, setNoCompression] = useState<boolean>(PRESETS[0].noCompression ?? false);
  const [bodyText, setBodyText] = useState<string>(PRESETS[0].body ?? '');

  const [isRunning, setIsRunning] = useState(false);
  const [responseMeta, setResponseMeta] = useState<{
    status: number;
    contentType: string;
    requestId: string;
    etag: string | null;
    vary: string | null;
    contentEncoding: string | null;
    durationMs: number;
  } | null>(null);
  const [responseBody, setResponseBody] = useState<string>('');

  const applyPreset = (preset: EndpointPreset) => {
    setSelectedId(preset.id);
    setMethod(preset.method);
    setPath(preset.path);
    setSendAuth(preset.sendAuth);
    setIfMatch(preset.ifMatch ?? '');
    setNoCompression(preset.noCompression ?? false);
    setBodyText(preset.body ?? '');
  };

  const handleExecute = async () => {
    setIsRunning(true);
    const started = performance.now();
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
      };
      if (sendAuth && accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      if (ifMatch.trim()) {
        headers['If-Match'] = ifMatch.trim();
      }
      if (noCompression) {
        headers['x-no-compression'] = '1';
      }
      if (method !== 'GET' && method !== 'DELETE' && bodyText.trim()) {
        headers['Content-Type'] = 'application/json';
      }

      const res = await fetch(path, {
        method,
        headers,
        body:
          method !== 'GET' && method !== 'DELETE' && bodyText.trim()
            ? bodyText
            : undefined,
      });

      const elapsed = Math.round(performance.now() - started);
      const rawText = await res.text();
      let formatted = rawText;
      try {
        formatted = JSON.stringify(JSON.parse(rawText), null, 2);
      } catch {
        // Leave plain text if non-JSON
      }

      setResponseMeta({
        status: res.status,
        contentType: res.headers.get('content-type') || 'application/json',
        requestId: res.headers.get('x-request-id') || '—',
        etag: res.headers.get('etag'),
        vary: res.headers.get('vary'),
        contentEncoding: res.headers.get('content-encoding'),
        durationMs: elapsed,
      });
      setResponseBody(formatted);
    } catch (err) {
      setResponseMeta({
        status: 0,
        contentType: 'text/plain',
        requestId: 'client-error',
        etag: null,
        vary: null,
        contentEncoding: null,
        durationMs: Math.round(performance.now() - started),
      });
      setResponseBody(err instanceof Error ? err.message : 'Network error');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Preset List */}
      <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="px-2 text-sm font-semibold text-slate-900">
          Executable Scenarios
        </h2>
        <p className="mt-0.5 px-2 text-xs text-slate-500">
          Test live NestJS endpoints, Database OCC preconditions, compression headers, and RFC 7807 errors.
        </p>

        <div className="mt-4 space-y-4">
          {(
            [
              'OCC & Compression',
              'Central Error Handling',
              'Auth & Security',
              'Reddit Domain',
            ] as const
          ).map((group) => (
            <div key={group}>
              <p className="px-2 text-xs font-semibold text-slate-400">{group}</p>
              <div className="mt-1.5 space-y-1">
                {PRESETS.filter((p) => p.category === group).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`w-full rounded-lg px-2.5 py-2 text-left transition-colors ${
                      selectedId === preset.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span
                        className={
                          selectedId === preset.id
                            ? 'text-orange-400 font-semibold'
                            : 'text-orange-600 font-semibold'
                        }
                      >
                        {preset.method}
                      </span>
                      <span className="truncate opacity-80">{preset.path}</span>
                    </div>
                    <p className="mt-0.5 text-xs font-medium truncate">
                      {preset.label}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Request Builder + Live Response Inspector */}
      <div className="lg:col-span-8 space-y-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <select
              value={method}
              onChange={(e) =>
                setMethod(e.target.value as 'GET' | 'POST' | 'PATCH' | 'DELETE')
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-orange-500 focus:outline-none"
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PATCH">PATCH</option>
              <option value="DELETE">DELETE</option>
            </select>

            <input
              type="text"
              value={path}
              onChange={(e) => setPath(e.target.value)}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
            />

            <button
              type="button"
              disabled={isRunning}
              onClick={handleExecute}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {isRunning ? 'Sending...' : 'Send Request'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs text-slate-600">
            <div className="flex flex-col gap-2">
              <label className="inline-flex items-center gap-2 select-none">
                <input
                  type="checkbox"
                  checked={sendAuth}
                  onChange={(e) => setSendAuth(e.target.checked)}
                  className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                <span>
                  Attach Bearer Token{' '}
                  {!accessToken ? '(sign in first)' : '(active in memory)'}
                </span>
              </label>

              <label className="inline-flex items-center gap-2 select-none">
                <input
                  type="checkbox"
                  checked={noCompression}
                  onChange={(e) => setNoCompression(e.target.checked)}
                  className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                />
                <span>Send x-no-compression: 1 (bypass Brotli/Gzip)</span>
              </label>
            </div>

            <label className="block text-xs font-medium text-slate-700">
              If-Match Header (Optional OCC Precondition)
              <input
                type="text"
                value={ifMatch}
                onChange={(e) => setIfMatch(e.target.value)}
                placeholder='e.g. "v1" or W/"v1"'
                className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
              />
            </label>
          </div>

          {method !== 'GET' && method !== 'DELETE' && (
            <label className="block text-xs font-medium text-slate-700">
              JSON Request Payload
              <textarea
                rows={7}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-slate-950 p-3.5 font-mono text-xs text-slate-100 focus:border-orange-500 focus:outline-none"
              />
            </label>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-slate-900">Response</span>
              {responseMeta && (
                <>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      responseMeta.status >= 200 && responseMeta.status < 300
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    HTTP {responseMeta.status}
                  </span>
                  <span className="text-slate-300">/</span>
                  <span className="font-mono text-slate-500">
                    {responseMeta.contentType.split(';')[0]}
                  </span>
                  {responseMeta.etag && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-slate-700">
                        ETag: {responseMeta.etag}
                      </span>
                    </>
                  )}
                  {responseMeta.vary && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-slate-500">
                        Vary: {responseMeta.vary}
                      </span>
                    </>
                  )}
                  {responseMeta.contentEncoding && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-emerald-700">
                        Encoding: {responseMeta.contentEncoding}
                      </span>
                    </>
                  )}
                </>
              )}
            </div>
            {responseMeta && (
              <div className="flex items-center gap-3 font-mono text-slate-500 tabular-nums">
                <span>X-Request-Id: {responseMeta.requestId}</span>
                <span>·</span>
                <span>{responseMeta.durationMs} ms</span>
              </div>
            )}
          </div>

          <pre className="min-h-64 max-h-[420px] overflow-auto bg-slate-950 p-5 font-mono text-xs leading-relaxed text-slate-100">
            {responseBody ||
              'Select a scenario on the left and click "Send Request" to inspect the live response envelope, ETag/Vary headers, or RFC 7807 Problem Details.'}
          </pre>
        </div>
      </div>
    </div>
  );
}
