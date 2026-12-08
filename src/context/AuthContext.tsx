import React, { createContext, useCallback, useContext, useState } from 'react';
import type {
  ApiSuccessEnvelope,
  AuthTokenPayload,
  ProblemDetails,
  UserProfile,
} from '../types/api.ts';

export class ApiClientError extends Error {
  public readonly problem: ProblemDetails;
  constructor(problem: ProblemDetails) {
    super(problem.detail);
    this.problem = problem;
  }
}

interface AuthContextValue {
  user: UserProfile | null;
  accessToken: string | null;
  refreshToken: string | null;
  previousRefreshToken: string | null;
  sessionId: string | null;
  isBusy: boolean;
  lastAuthError: ProblemDetails | null;
  clearError: () => void;
  apiRequest: <T>(
    path: string,
    options?: {
      method?: string;
      body?: unknown;
      authenticated?: boolean;
      overrideToken?: string | null;
      headers?: Record<string, string>;
    },
  ) => Promise<{ data: T; status: number; requestId: string | null; raw: unknown }>;
  register: (input: {
    email: string;
    username: string;
    displayName: string;
    password: string;
  }) => Promise<AuthTokenPayload>;
  login: (input: { email: string; password: string }) => Promise<AuthTokenPayload>;
  changePassword: (input: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<AuthTokenPayload>;
  bootstrapAdmin: () => Promise<UserProfile>;
  rotateSessionTokens: () => Promise<AuthTokenPayload>;
  simulateReplayAttack: () => Promise<ProblemDetails>;
  logout: () => Promise<void>;
  logoutAllDevices: () => Promise<{ revokedCount: number; tokenVersion: number }>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Tokens remain strictly in React memory (never localStorage or sessionStorage)
  const [user, setUser] = useState<UserProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [previousRefreshToken, setPreviousRefreshToken] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [lastAuthError, setLastAuthError] = useState<ProblemDetails | null>(null);

  const clearError = useCallback(() => setLastAuthError(null), []);

  const applyAuthPayload = useCallback(
    (payload: AuthTokenPayload, priorRefresh?: string | null) => {
      setUser(payload.user);
      setAccessToken(payload.tokens.accessToken);
      if (priorRefresh !== undefined) {
        setPreviousRefreshToken(priorRefresh);
      }
      setRefreshToken(payload.tokens.refreshToken);
      setSessionId(payload.sessionId);
      setLastAuthError(null);
    },
    [],
  );

  const clearAuthState = useCallback(() => {
    setUser(null);
    setAccessToken(null);
    setRefreshToken(null);
    setPreviousRefreshToken(null);
    setSessionId(null);
  }, []);

  const apiRequest = useCallback(
    async <T,>(
      path: string,
      options?: {
        method?: string;
        body?: unknown;
        authenticated?: boolean;
        overrideToken?: string | null;
        headers?: Record<string, string>;
      },
    ): Promise<{ data: T; status: number; requestId: string | null; raw: unknown }> => {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        ...(options?.headers ?? {}),
      };
      if (options?.body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }

      const tokenToUse =
        options?.overrideToken !== undefined
          ? options.overrideToken
          : options?.authenticated !== false
            ? accessToken
            : null;

      if (tokenToUse) {
        headers.Authorization = `Bearer ${tokenToUse}`;
      }

      const response = await fetch(path, {
        method: options?.method ?? 'GET',
        headers,
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      });

      const requestId = response.headers.get('x-request-id');
      const json = (await response.json().catch(() => null)) as unknown;

      if (!response.ok) {
        const problem: ProblemDetails =
          json && typeof json === 'object' && 'code' in json
            ? (json as ProblemDetails)
            : {
                type: 'about:blank',
                title: response.statusText || 'Request Failed',
                status: response.status,
                code: 'HTTP_ERROR',
                detail: 'Request failed.',
                instance: path,
                requestId: requestId ?? 'req-unknown',
                timestamp: new Date().toISOString(),
              };
        throw new ApiClientError(problem);
      }

      const envelope = json as ApiSuccessEnvelope<T>;
      return {
        data: envelope.data,
        status: response.status,
        requestId: requestId ?? envelope.meta?.requestId ?? null,
        raw: json,
      };
    },
    [accessToken],
  );

  const register = useCallback(
    async (input: {
      email: string;
      username: string;
      displayName: string;
      password: string;
    }) => {
      setIsBusy(true);
      setLastAuthError(null);
      try {
        const res = await apiRequest<AuthTokenPayload>('/api/v1/auth/register', {
          method: 'POST',
          body: input,
          authenticated: false,
        });
        applyAuthPayload(res.data, null);
        return res.data;
      } catch (err) {
        if (err instanceof ApiClientError) {
          setLastAuthError(err.problem);
        }
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [apiRequest, applyAuthPayload],
  );

  const login = useCallback(
    async (input: { email: string; password: string }) => {
      setIsBusy(true);
      setLastAuthError(null);
      try {
        const res = await apiRequest<AuthTokenPayload>('/api/v1/auth/login', {
          method: 'POST',
          body: input,
          authenticated: false,
        });
        applyAuthPayload(res.data, null);
        return res.data;
      } catch (err) {
        if (err instanceof ApiClientError) {
          setLastAuthError(err.problem);
        }
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [apiRequest, applyAuthPayload],
  );

  const changePassword = useCallback(
    async (input: { currentPassword: string; newPassword: string }) => {
      setIsBusy(true);
      setLastAuthError(null);
      try {
        const res = await apiRequest<AuthTokenPayload>('/api/v1/auth/password/change', {
          method: 'POST',
          body: input,
        });
        applyAuthPayload(res.data, null);
        return res.data;
      } catch (err) {
        if (err instanceof ApiClientError) {
          setLastAuthError(err.problem);
        }
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [apiRequest, applyAuthPayload],
  );

  const bootstrapAdmin = useCallback(async () => {
    setIsBusy(true);
    setLastAuthError(null);
    try {
      const res = await apiRequest<UserProfile>('/api/v1/auth/bootstrap-admin', {
        method: 'POST',
      });
      setUser(res.data);
      return res.data;
    } catch (err) {
      if (err instanceof ApiClientError) {
        setLastAuthError(err.problem);
      }
      throw err;
    } finally {
      setIsBusy(false);
    }
  }, [apiRequest]);

  const rotateSessionTokens = useCallback(async () => {
    if (!refreshToken) {
      throw new Error('No active refresh token available.');
    }
    setIsBusy(true);
    setLastAuthError(null);
    try {
      const oldRefresh = refreshToken;
      const res = await apiRequest<AuthTokenPayload>('/api/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: oldRefresh },
        authenticated: false,
      });
      applyAuthPayload(res.data, oldRefresh);
      return res.data;
    } catch (err) {
      if (err instanceof ApiClientError) {
        setLastAuthError(err.problem);
      }
      throw err;
    } finally {
      setIsBusy(false);
    }
  }, [apiRequest, applyAuthPayload, refreshToken]);

  const simulateReplayAttack = useCallback(async (): Promise<ProblemDetails> => {
    if (!previousRefreshToken) {
      throw new Error(
        'Rotate your refresh token at least once before simulating a replay attack.',
      );
    }
    setIsBusy(true);
    try {
      await apiRequest<AuthTokenPayload>('/api/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: previousRefreshToken },
        authenticated: false,
      });
      throw new Error('Expected reuse detection to reject replayed token.');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setLastAuthError(err.problem);
        clearAuthState();
        return err.problem;
      }
      throw err;
    } finally {
      setIsBusy(false);
    }
  }, [apiRequest, clearAuthState, previousRefreshToken]);

  const logout = useCallback(async () => {
    setIsBusy(true);
    try {
      if (accessToken) {
        await apiRequest('/api/v1/auth/logout', { method: 'POST' }).catch(() => null);
      }
    } finally {
      clearAuthState();
      setIsBusy(false);
    }
  }, [accessToken, apiRequest, clearAuthState]);

  const logoutAllDevices = useCallback(async () => {
    setIsBusy(true);
    try {
      const res = await apiRequest<{ revokedCount: number; tokenVersion: number }>(
        '/api/v1/auth/logout-all',
        {
          method: 'POST',
        },
      );
      clearAuthState();
      return res.data;
    } finally {
      setIsBusy(false);
    }
  }, [apiRequest, clearAuthState]);

  const refreshProfile = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await apiRequest<UserProfile>('/api/v1/auth/me');
      setUser(res.data);
    } catch {
      clearAuthState();
    }
  }, [accessToken, apiRequest, clearAuthState]);

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        refreshToken,
        previousRefreshToken,
        sessionId,
        isBusy,
        lastAuthError,
        clearError,
        apiRequest,
        register,
        login,
        changePassword,
        bootstrapAdmin,
        rotateSessionTokens,
        simulateReplayAttack,
        logout,
        logoutAllDevices,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
