import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ApiClientError, useAuth } from '../context/AuthContext.tsx';
import type { AuditLogItem, ProblemDetails, SessionView } from '../types/api.ts';

function decodeJwtPayload(token: string | null): Record<string, unknown> | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64);
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function AuthSecurityView() {
  const {
    user,
    accessToken,
    previousRefreshToken,
    sessionId,
    isBusy,
    lastAuthError,
    clearError,
    register,
    login,
    changePassword,
    bootstrapAdmin,
    rotateSessionTokens,
    simulateReplayAttack,
    logout,
    logoutAllDevices,
    apiRequest,
  } = useAuth();

  const [authTab, setAuthTab] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loadingSecurityData, setLoadingSecurityData] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [replayProblem, setReplayProblem] = useState<ProblemDetails | null>(null);

  const decodedClaims = useMemo(() => decodeJwtPayload(accessToken), [accessToken]);

  const loadSecurityTables = useCallback(async () => {
    if (!accessToken) {
      setSessions([]);
      setAuditLogs([]);
      return;
    }
    setLoadingSecurityData(true);
    try {
      const [sessRes, logRes] = await Promise.all([
        apiRequest<SessionView[]>('/api/v1/auth/sessions'),
        apiRequest<AuditLogItem[]>('/api/v1/auth/audit-logs'),
      ]);
      setSessions(sessRes.data);
      setAuditLogs(logRes.data);
    } catch {
      // Errors surfaced via AuthContext state
    } finally {
      setLoadingSecurityData(false);
    }
  }, [accessToken, apiRequest]);

  useEffect(() => {
    void loadSecurityTables();
  }, [loadSecurityTables, sessionId]);

  const handleNativeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionNotice(null);
    setReplayProblem(null);
    clearError();
    try {
      if (authTab === 'register') {
        await register({ email, username, displayName, password });
        setActionNotice('Account registered with Scrypt hash and new refresh token family.');
      } else {
        await login({ email, password });
        setActionNotice('Authenticated via constant-time Scrypt verification.');
      }
      setPassword('');
    } catch {
      // Displayed in lastAuthError banner
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionNotice(null);
    clearError();
    try {
      const res = await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setActionNotice(
        `Password updated. tokenVersion bumped to v${res.user.tokenVersion} and all prior sessions revoked.`,
      );
      await loadSecurityTables();
    } catch {
      // Displayed in lastAuthError banner
    }
  };

  const handleBootstrapAdmin = async () => {
    setActionNotice(null);
    clearError();
    try {
      const promoted = await bootstrapAdmin();
      setActionNotice(
        `Initial workspace ADMIN role claimed for u/${promoted.username}. One-time bootstrap is now locked.`,
      );
      await loadSecurityTables();
    } catch {
      // Displayed in lastAuthError banner
    }
  };

  const handleRotate = async () => {
    setActionNotice(null);
    setReplayProblem(null);
    try {
      const rotated = await rotateSessionTokens();
      setActionNotice(
        `Refresh token rotated cleanly. New session ID: ${rotated.sessionId.slice(0, 8)}...`,
      );
      await loadSecurityTables();
    } catch {
      // Displayed in lastAuthError banner
    }
  };

  const handleReplaySimulation = async () => {
    setActionNotice(null);
    try {
      const problem = await simulateReplayAttack();
      setReplayProblem(problem);
    } catch (err) {
      if (err instanceof Error) {
        setActionNotice(err.message);
      }
    }
  };

  const handleRevokeSession = async (targetSessionId: string) => {
    setActionNotice(null);
    try {
      await apiRequest(`/api/v1/auth/sessions/${targetSessionId}`, {
        method: 'DELETE',
      });
      setActionNotice(`Revoked session ${targetSessionId.slice(0, 8)}.`);
      await loadSecurityTables();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionNotice(`${err.problem.code}: ${err.problem.detail}`);
      }
    }
  };

  const handleRevokeAll = async () => {
    const result = await logoutAllDevices();
    setActionNotice(
      `Revoked ${result.revokedCount} session(s) and bumped tokenVersion to v${result.tokenVersion}.`,
    );
  };

  return (
    <div className="space-y-8">
      {lastAuthError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
              <span>
                HTTP {lastAuthError.status} · {lastAuthError.code}
              </span>
            </div>
            <span className="font-mono text-xs text-red-700">
              {lastAuthError.requestId}
            </span>
          </div>
          <p className="mt-1.5 text-red-800">{lastAuthError.detail}</p>
          {lastAuthError.errors && lastAuthError.errors.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-xs text-red-800 space-y-0.5">
              {lastAuthError.errors.map((item, idx) => (
                <li key={idx}>
                  <span className="font-mono">{item.field}</span>: {item.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {replayProblem && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" />
            <span>Reuse Detection Triggered ({replayProblem.code})</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-amber-900">
            Replaying the previously rotated refresh token triggered immediate family-wide
            revocation on the server. Your local session was cleared and a{' '}
            <span className="font-mono">TOKEN_REUSE_DETECTED</span> audit event was recorded.
            Sign back in to inspect the audit trail.
          </p>
        </div>
      )}

      {actionNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          {actionNotice}
        </div>
      )}

      {!user ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Custom Auth Form */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Custom Authentication
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Zero third-party auth — pure NestJS Scrypt + JWT session families.
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    clearError();
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    authTab === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Register
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    clearError();
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    authTab === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
              </div>
            </div>

            <form onSubmit={handleNativeSubmit} className="mt-5 space-y-4">
              <label className="block text-xs font-medium text-slate-700">
                Email Address
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="engineer@company.com"
                  className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </label>

              {authTab === 'register' && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Username
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={24}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="staff_dev"
                      className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
                    />
                  </label>
                  <label className="block text-xs font-medium text-slate-700">
                    Display Name
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
                    />
                  </label>
                </div>
              )}

              <label className="block text-xs font-medium text-slate-700">
                Password
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    authTab === 'register'
                      ? 'Min 10 chars, upper, lower, number (no username/email)'
                      : 'Enter your password'
                  }
                  className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </label>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full rounded-lg bg-orange-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-orange-700 transition-colors disabled:opacity-50"
              >
                {isBusy
                  ? 'Processing...'
                  : authTab === 'register'
                    ? 'Create Account & Issue Token Family'
                    : 'Sign In'}
              </button>
            </form>
          </div>

          {/* Custom Auth Architecture Summary */}
          <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Custom Auth Module Architecture
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Implemented under <span className="font-mono">src/backend/modules/auth</span>{' '}
                with zero third-party auth SDKs and strict hexagonal port boundaries.
              </p>
            </div>

            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-3 first:pt-0">
                <dt className="font-semibold text-slate-900">
                  Versioned Scrypt &amp; Anti-Enumeration
                </dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Explicit cost parameters (<span className="font-mono">N=16384, r=8, p=1</span>),
                  16-byte random salt, <span className="font-mono">timingSafeEqual</span>, and
                  constant-time dummy work when an email does not exist.
                </dd>
              </div>
              <div className="py-3">
                <dt className="font-semibold text-slate-900">
                  Sliding-Window Rate Limiter &amp; Brute-Force Lockout
                </dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Per-IP sliding window (<span className="font-mono">HTTP 429 + Retry-After</span>)
                  paired with <span className="font-mono">UserAggregate</span> 5-strike lockout
                  (<span className="font-mono">HTTP 423 AUTH_ACCOUNT_LOCKED</span>).
                </dd>
              </div>
              <div className="py-3">
                <dt className="font-semibold text-slate-900">
                  Token Versioning &amp; Refresh Reuse Detection
                </dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Access tokens carry <span className="font-mono">tv</span> (tokenVersion) +{' '}
                  <span className="font-mono">sid</span> for instant revocation on password change or
                  logout-all. Replaying a rotated refresh token revokes its entire family.
                </dd>
              </div>
              <div className="py-3 last:pb-0">
                <dt className="font-semibold text-slate-900">
                  Contextual PasswordPolicy &amp; Hierarchical RBAC
                </dt>
                <dd className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  Blocks common weak passwords and passwords containing username/email local-parts.
                  Enforces <span className="font-mono">USER / MODERATOR / ADMIN</span> via{' '}
                  <span className="font-mono">RolesGuard</span>.
                </dd>
              </div>
            </dl>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Authenticated Principal & Token Rotation Controls */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {user.displayName}{' '}
                    <span className="font-mono text-sm font-normal text-slate-500">
                      u/{user.username}
                    </span>
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {user.email} · Role: {user.role} · Token Version:{' '}
                    <span className="font-mono tabular-nums">v{user.tokenVersion}</span> ·
                    Karma: <span className="font-mono tabular-nums">{user.karma}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {user.role !== 'ADMIN' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleBootstrapAdmin}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-orange-600" />
                      Claim Initial Admin
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={logout}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleRevokeAll}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap shrink-0"
                  >
                    Revoke All Devices
                  </button>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Refresh Token Rotation &amp; Reuse Detection Demo
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Step 1 rotates your refresh token in PostgreSQL and keeps a copy of the retired
                  token in memory. Step 2 intentionally replays that retired token to verify
                  automatic family-wide revocation.
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleRotate}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    1. Rotate Refresh Token
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || !previousRefreshToken}
                    onClick={handleReplaySimulation}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap shrink-0 disabled:opacity-40"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    2. Replay Retired Token
                  </button>
                </div>
              </div>

              {/* Password Rotation Form */}
              <form
                onSubmit={handlePasswordChange}
                className="border-t border-slate-100 pt-5 space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Lock className="h-3.5 w-3.5 text-slate-500" />
                  <span>Rotate Password (Bumps tokenVersion &amp; Revokes Prior Devices)</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    minLength={10}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New strong password"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors disabled:opacity-50"
                >
                  Update Password &amp; Rotate Session
                </button>
              </form>
            </div>

            {/* Decoded Access Token Claims */}
            <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <KeyRound className="h-4 w-4 text-slate-500" />
                <span>In-Memory JWT Access Claims</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Notice <span className="font-mono">tv</span> (tokenVersion) and{' '}
                <span className="font-mono">sid</span> (sessionId) verified on every request.
              </p>
              <pre className="mt-3 max-h-72 overflow-auto rounded-lg bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-100">
                {JSON.stringify(decodedClaims, null, 2)}
              </pre>
            </div>
          </div>

          {/* Active & Historical Sessions Table */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Tracked Device Sessions &amp; Rotation Chain
                </h3>
                <p className="text-xs text-slate-500">
                  Live output from <span className="font-mono">GET /api/v1/auth/sessions</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadSecurityTables()}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Refresh
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="px-5 py-3 font-medium">Session ID</th>
                    <th className="px-4 py-3 font-medium">Family ID</th>
                    <th className="px-4 py-3 font-medium">State</th>
                    <th className="px-4 py-3 font-medium">Client IP</th>
                    <th className="px-4 py-3 font-medium">Created</th>
                    <th className="px-5 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingSecurityData && sessions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-6 text-center text-slate-500">
                        Loading session history...
                      </td>
                    </tr>
                  ) : sessions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-6 text-center text-slate-500">
                        No sessions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    sessions.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 font-mono text-slate-800">
                          {s.id.slice(0, 12)}
                          {s.isCurrent ? ' (current)' : ''}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-500">
                          {s.familyId.slice(0, 8)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              s.isRevoked
                                ? 'font-medium text-red-700'
                                : 'font-medium text-emerald-700'
                            }
                          >
                            {s.isRevoked
                              ? `Revoked (${s.revokedReason || 'MANUAL'})`
                              : 'Active'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">{s.ipAddress}</td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-500">
                          {new Date(s.createdAt).toLocaleTimeString()}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {!s.isRevoked ? (
                            <button
                              type="button"
                              onClick={() => handleRevokeSession(s.id)}
                              className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-medium"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Revoke
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Security Audit Logs Table */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Auth Security Audit Trail
              </h3>
              <p className="text-xs text-slate-500">
                Live output from <span className="font-mono">GET /api/v1/auth/audit-logs</span>
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="px-5 py-3 font-medium">Event</th>
                    <th className="px-4 py-3 font-medium">IP Address</th>
                    <th className="px-4 py-3 font-medium">Metadata</th>
                    <th className="px-5 py-3 font-medium text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono font-medium text-slate-900">
                        {log.eventType}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {log.ipAddress}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-500 max-w-md truncate">
                        {JSON.stringify(log.metadata)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-500">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
