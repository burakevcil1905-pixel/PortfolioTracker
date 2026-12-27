import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { AuthProviders, AuthSession, SecurityAuditLog, UserPublic } from '../types';
import { api, registerAuthHandlers, setAuthRuntimeTokens } from '../services/api';
import { tokenStorage } from '../services/storage';
import { realtimeClient } from '../services/realtime';

interface AuthContextValue {
  user: UserPublic | null;
  accessToken: string | null;
  auditLogs: SecurityAuditLog[];
  initializing: boolean;
  providers: AuthProviders;
  login: (email: string, password: string) => Promise<void>;
  register: (input: { name: string; email: string; password: string; seedDemoPortfolio: boolean }) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  applySession: (session: AuthSession) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [initializing, setInitializing] = useState(true);
  const [providers, setProviders] = useState<AuthProviders>({
    google: false,
    googleWebFlow: false,
    apple: false,
    appleWebFlow: false,
  });

  const clearLocalSession = useCallback(async () => {
    realtimeClient.stop();
    setAuthRuntimeTokens(null, null);
    setAccessToken(null);
    setUser(null);
    setAuditLogs([]);
    await tokenStorage.clearTokens();
  }, []);

  const applySession = useCallback(async (session: AuthSession) => {
    setAuthRuntimeTokens(session.accessToken, session.refreshToken);
    await tokenStorage.setTokens(session.accessToken, session.refreshToken);
    setAccessToken(session.accessToken);
    setUser(session.user);
    realtimeClient.start(session.accessToken);
  }, []);

  useEffect(() => {
    registerAuthHandlers({
      onInvalidated: () => {
        void clearLocalSession();
      },
      onRefreshed: (newToken) => {
        setAccessToken(newToken);
        realtimeClient.updateToken(newToken);
      },
    });
  }, [clearLocalSession]);

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      try {
        api
          .getAuthProviders()
          .then((p) => {
            if (mounted) setProviders(p);
          })
          .catch(() => {});

        // Check Web OAuth callback tokens delivered safely via URL fragment (#)
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hash) {
          const hashParams = new URLSearchParams(window.location.hash.slice(1));
          const oauthAccess = hashParams.get('oauth_access');
          const oauthRefresh = hashParams.get('oauth_refresh');
          if (oauthAccess && oauthRefresh) {
            // Immediately scrub tokens from browser URL/history
            window.history.replaceState(null, '', window.location.pathname);
            setAuthRuntimeTokens(oauthAccess, oauthRefresh);
            await tokenStorage.setTokens(oauthAccess, oauthRefresh);
          }
        }

        const stored = await tokenStorage.getTokens();
        if (stored.accessToken || stored.refreshToken) {
          setAuthRuntimeTokens(stored.accessToken, stored.refreshToken);
          const me = await api.getMe();
          if (mounted) {
            const latest = await tokenStorage.getTokens();
            setUser(me.user);
            setAuditLogs(me.auditLogs || []);
            setAccessToken(latest.accessToken);
            if (latest.accessToken) realtimeClient.start(latest.accessToken);
          }
        }
      } catch {
        if (mounted) await clearLocalSession();
      } finally {
        if (mounted) setInitializing(false);
      }
    }

    void bootstrap();
    return () => {
      mounted = false;
    };
  }, [clearLocalSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const session = await api.login({ email, password });
      await applySession(session);
      api
        .getMe()
        .then((m) => setAuditLogs(m.auditLogs || []))
        .catch(() => {});
    },
    [applySession]
  );

  const register = useCallback(
    async (input: { name: string; email: string; password: string; seedDemoPortfolio: boolean }) => {
      const session = await api.register(input);
      await applySession(session);
      api
        .getMe()
        .then((m) => setAuditLogs(m.auditLogs || []))
        .catch(() => {});
    },
    [applySession]
  );

  const logout = useCallback(async () => {
    const stored = await tokenStorage.getTokens();
    await api.logout(stored.refreshToken).catch(() => {});
    await clearLocalSession();
  }, [clearLocalSession]);

  const logoutAll = useCallback(async () => {
    await api.logoutAll().catch(() => {});
    await clearLocalSession();
  }, [clearLocalSession]);

  const refreshProfile = useCallback(async () => {
    try {
      const me = await api.getMe();
      setUser(me.user);
      setAuditLogs(me.auditLogs || []);
    } catch {
      // handled by silent refresh
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        auditLogs,
        initializing,
        providers,
        login,
        register,
        logout,
        logoutAll,
        refreshProfile,
        applySession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
