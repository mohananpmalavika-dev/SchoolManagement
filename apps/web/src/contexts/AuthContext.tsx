'use client';
import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { api, apiClient } from '@/lib/api-client';
import { clearSession, homeForRole, usesCookieAuth, writeSessionItem, removeSessionItem } from '@/lib/session';
import { disableBackgroundPush, syncBackgroundPush } from '@/lib/push-notifications';
import { setQueueIdentity } from '@/lib/offline-queue';
import { registerServiceWorker } from '@/lib/pwa';
export interface User { id: string; email: string; firstName: string; lastName: string; role: string; tenantId: string }
interface AuthState { user: User | null; isLoading: boolean; isAuthenticated: boolean; login: (email: string, password: string) => Promise<string | null>; verifyMfa: (session: string, code: string) => Promise<void>; logout: () => Promise<void>; refreshUser: () => Promise<void> }
const AuthContext = createContext<AuthState | undefined>(undefined);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setLoading] = useState(true);
  const router = useRouter();
  const refreshUser = async () => {
    try {
      const { data } = await apiClient.get<User>('/auth/me');
      setUser(data);
      setQueueIdentity(data);
      writeSessionItem('user', JSON.stringify(data));
    } catch {
      setUser(null);
      clearSession();
    }
  };
  useEffect(() => {
    void registerServiceWorker();
    refreshUser().catch(() => { clearSession(); setUser(null); }).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!user) return;
    const sync = () => { void syncBackgroundPush().catch(() => undefined); };
    sync();
    window.addEventListener('online', sync);
    const changed = (event: MessageEvent) => { if (event.data?.type === 'PUSH_SUBSCRIPTION_CHANGED') sync(); };
    navigator.serviceWorker?.addEventListener('message', changed);
    return () => {
      window.removeEventListener('online', sync);
      navigator.serviceWorker?.removeEventListener('message', changed);
    };
  }, [user?.id, user?.tenantId]);
  const finishLogin = (response: { accessToken?: string; refreshToken?: string; user: User }) => {
    if (!response.user?.role) throw new Error('Invalid sign-in response. Please try again.');
    if (usesCookieAuth()) {
      removeSessionItem('accessToken');
      removeSessionItem('refreshToken');
    } else {
      if (response.accessToken) writeSessionItem('accessToken', response.accessToken);
      if (response.refreshToken) writeSessionItem('refreshToken', response.refreshToken);
    }
    writeSessionItem('user', JSON.stringify(response.user));
    setQueueIdentity(response.user);
    setUser(response.user); router.replace(homeForRole(response.user.role));
  };
  const login = async (email: string, password: string) => {
    const response = await api.login(email.trim(), password);
    if (response.requiresMfa) return response.mfaSessionToken as string;
    finishLogin(response);
    return null;
  };
  const verifyMfa = async (mfaSessionToken: string, code: string) => {
    finishLogin((await apiClient.post('/auth/mfa/verify-login', { mfaSessionToken, code: code.trim() })).data);
  };
  const logout = async () => {
    await disableBackgroundPush().catch(() => undefined);
    try { await api.logout(); } finally { clearSession(); setUser(null); router.replace('/login'); }
  };
  return <AuthContext.Provider value={{ user, isLoading, isAuthenticated: !!user, login, verifyMfa, logout, refreshUser }}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is required');
  return value;
}
