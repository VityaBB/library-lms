import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { login as loginRequest, logout as logoutRequest } from '../api/auth.api';
import { refreshAccessToken, setAccessToken, setAuthExpiredHandler } from '../api/http';
import { getMe } from '../api/users.api';
import type { LoginInput, User } from '../types/api';
import { AuthContext, type AuthContextValue, type AuthStatus } from './authContext';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  useEffect(() => {
    setAuthExpiredHandler(() => {
      setAccessToken(null);
      setUser(null);
      setStatus('guest');
    });

    let cancelled = false;

    const bootstrap = async () => {
      const token = await refreshAccessToken();
      if (cancelled) {
        return;
      }

      if (!token) {
        setAccessToken(null);
        setUser(null);
        setStatus('guest');
        return;
      }

      try {
        const current = await getMe();
        if (cancelled) {
          return;
        }
        setUser(current);
        setStatus('authenticated');
      } catch {
        if (cancelled) {
          return;
        }
        setAccessToken(null);
        setUser(null);
        setStatus('guest');
      }
    };

    void bootstrap();

    return () => {
      cancelled = true;
      setAuthExpiredHandler(null);
    };
  }, []);

  const login = useCallback(async (input: LoginInput): Promise<User> => {
    const data = await loginRequest(input);
    setAccessToken(data.accessToken);
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await logoutRequest();
    } catch {
      // Сессия на клиенте очищается в любом случае.
    } finally {
      setAccessToken(null);
      setUser(null);
      setStatus('guest');
    }
  }, []);

  const updateUser = useCallback((updated: User) => {
    setUser(updated);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, status, login, logout, updateUser }),
    [user, status, login, logout, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
