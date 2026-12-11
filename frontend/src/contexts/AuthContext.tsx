import { createContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { authApi, userApi } from '../api/services';
import { storage } from '../utils/storage';
import type { User } from '../types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (
    name: string,
    email: string,
    password: string,
    role: 'user' | 'admin',
    dateOfBirth: string,
    communityName?: string,
    communityCode?: string
  ) => Promise<User>;
  updateName: (name: string) => void;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [restoring, setRestoring] = useState(true);

  const [restoreError, setRestoreError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const saved = storage.getToken();
    if (!saved || window.location.pathname.replace(/\/$/, '') === '/login') {
      storage.clearAll();
      setRestoring(false);
      return;
    }
    userApi.profile().then(({ data }) => {
      const profile = data.data.user;
      if (!profile?.id || !['user', 'admin'].includes(profile.role)) throw new Error('Invalid session');
      if (active && storage.getToken() === saved) {
        setUser(profile);
        setToken(saved);
      }
    }).catch(error => {
      if (!active || storage.getToken() !== saved) return;
      if (error.response?.status === 401) storage.clearAll();
      else setRestoreError(true);
    }).finally(() => { if (active) setRestoring(false); });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    const expire = () => {
      setUser(null);
      setToken(null);
      setRestoreError(false);
    };
    window.addEventListener('urbanbuddy:session-expired', expire);
    return () => window.removeEventListener('urbanbuddy:session-expired', expire);
  }, []);

  const login = async (email: string, password: string) => {
    setLoading(true);
    try {
      const response = await authApi.login({ email, password });
      storage.setToken(response.data.token);
      storage.setUser(response.data.user);
      setToken(response.data.token);
      setUser(response.data.user);
      return response.data.user as User;
    } finally {
      setLoading(false);
    }
  };

  const register = async (
    name: string,
    email: string,
    password: string,
    role: 'user' | 'admin',
    dateOfBirth: string,
    communityName?: string,
    communityCode?: string
  ) => {
    setLoading(true);
    try {
      const response = await authApi.register({
        name,
        email,
        password,
        role,
        dateOfBirth,
        communityName,
        communityCode,
      });
      storage.setToken(response.data.token);
      storage.setUser(response.data.user);
      setToken(response.data.token);
      setUser(response.data.user);
      return response.data.user as User;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    storage.clearAll();
  };

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      isAuthenticated: Boolean(user && token),
      login,
      register,
      updateName: (name: string) => setUser(current => current && current.id === user?.id ? { ...current, name } : current),
      logout,
    }),
    [user, token, loading]
  );

  if (restoreError) return (
    <div role="alert">Could not check your session.{' '}
      <button type="button" onClick={() => {
        setRestoreError(false);
        setRestoring(true);
        setAttempt(value => value + 1);
      }}>Retry</button>
    </div>
  );
  if (restoring) return <p role="status">Checking session…</p>;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
