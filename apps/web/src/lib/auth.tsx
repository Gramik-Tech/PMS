import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, setTokens } from './api';

type User = {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
  permissions: string[];
  employee?: { id: string } | null;
};

const ELEVATED_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'IT_MANAGER',
  'PROJECT_MANAGER',
  'TEAM_LEADER',
];

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (key: string) => boolean;
  isElevated: boolean;
  isEmployeeOnly: boolean;
  isProjectManager: boolean;
  primaryRole: string;
  homePath: string;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<User>('/auth/me')
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  async function login(email: string, password: string) {
    const data = await api<{
      accessToken: string;
      refreshToken: string;
      user: { id: string; email: string; fullName: string; roles: string[] };
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setTokens({ accessToken: data.accessToken, refreshToken: data.refreshToken });
    const me = await api<User>('/auth/me');
    setUser(me);
  }

  async function logout() {
    const raw = localStorage.getItem('pms_tokens');
    const refreshToken = raw ? JSON.parse(raw).refreshToken : undefined;
    try {
      await api('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      /* ignore */
    }
    setTokens(null);
    setUser(null);
  }

  function hasPermission(key: string) {
    return Boolean(user?.permissions?.includes(key));
  }

  const isElevated = Boolean(user?.roles.some((r) => ELEVATED_ROLES.includes(r)));
  const isEmployeeOnly = Boolean(user && !isElevated);
  const isProjectManager = Boolean(
    user?.roles.includes('PROJECT_MANAGER') &&
      !user?.roles.some((r) => ['SUPER_ADMIN', 'ADMIN', 'IT_MANAGER'].includes(r)),
  );
  const primaryRole = user?.roles?.[0] || 'GUEST';
  const homePath = isEmployeeOnly ? '/tasks' : isProjectManager ? '/projects' : '/home';

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        hasPermission,
        isElevated,
        isEmployeeOnly,
        isProjectManager,
        primaryRole,
        homePath,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth requires AuthProvider');
  return ctx;
}
