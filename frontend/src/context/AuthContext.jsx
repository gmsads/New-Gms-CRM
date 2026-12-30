import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getPosition } from '../services/geo';
import workforceEngineService from '../services/workforceEngine.service';
import { PASSWORD_CHANGE_EVENT } from '../utils/passwordGate';

const AuthContext = createContext();
const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const ROLES = {
  MD_CEO:             'MD_CEO',
  CEO:                'CEO',
  COO:                'COO',
  BRANCH_HEAD:        'BRANCH_HEAD',
  ADMIN:              'ADMIN',
  SALES_EXEC:         'SALES_EXEC',
  SALES_MANAGER:      'SALES_MANAGER',
  SR_SALES_EXEC:      'SR_SALES_EXEC',
  SR_SALES_MANAGER:   'SR_SALES_MANAGER',
  FIELD_EXEC:         'FIELD_EXEC',
  HR:                 'HR',
  DESIGNER:           'DESIGNER',
  OPERATION_EXEC:     'OPERATION_EXEC',
  OPERATION_MANAGER:  'OPERATION_MANAGER',
  PRODUCTION_EXEC:    'PRODUCTION_EXEC',
  PRODUCTION_MANAGER: 'PRODUCTION_MANAGER',
  AGENT:              'AGENT',
  VENDOR:             'VENDOR',
  IT:                 'IT',
  DIGITAL_MARKETING:  'DIGITAL_MARKETING',
  VIDEOGRAPHER:       'VIDEOGRAPHER',
  ACCOUNTS:           'ACCOUNTS',
};

export const AuthProvider = ({ children }) => {
  const [user, setUser]       = useState(null);
  const [loading, setLoading] = useState(true); // checking localStorage on mount
  const [error, setError]     = useState(null);

  // ── Restore session from localStorage on mount ──────────────────
  useEffect(() => {
    const stored = localStorage.getItem('gms_user');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (['CEO', 'MD', 'MD_CEO'].includes(parsed.role)) parsed.role = 'ADMIN';
        setUser(parsed);
        // The saved copy may be stale: ask the server whether a password change is due
        // and whether the person was promoted, so the new screens open without signing in again.
        if (parsed.token) {
          fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${parsed.token}` } })
            .then((r) => (r.ok ? r.json() : null))
            .then((me) => {
              if (!me) return;
              const fresh = { mustChangePassword: Boolean(me.mustChangePassword), role: ['CEO', 'MD', 'MD_CEO'].includes(me.role) ? 'ADMIN' : me.role, position: me.position || '', department: me.department || '' };
              if (Object.keys(fresh).every((k) => (fresh[k] || '') === (parsed[k] || ''))) return;
              setUser((prev) => {
                if (!prev) return prev;
                const next = { ...prev, ...fresh };
                localStorage.setItem('gms_user', JSON.stringify(next));
                return next;
              });
            })
            .catch(() => {});
        }
      } catch {}
    }
    setLoading(false);
  }, []);

  // The server refused a call because the password is still temporary: show the set-password screen.
  useEffect(() => {
    const onRequired = () => setUser((prev) => {
      if (!prev || prev.mustChangePassword) return prev;
      const next = { ...prev, mustChangePassword: true };
      localStorage.setItem('gms_user', JSON.stringify(next));
      return next;
    });
    window.addEventListener(PASSWORD_CHANGE_EVENT, onRequired);
    return () => window.removeEventListener(PASSWORD_CHANGE_EVENT, onRequired);
  }, []);

  // Location/activity tracking runs only for a signed-in user who has set their own password
  // (the server refuses everything else until then).
  useEffect(() => {
    if (user && !user.mustChangePassword) {
      workforceEngineService.startTracking(user);
    } else {
      workforceEngineService.stopTracking();
    }
  }, [user]);

  // ── Login ────────────────────────────────────────────────────────
  const login = useCallback(async (loginId, password) => {
    setError(null);
    try {
      const res = await fetch(`${API}/auth/login`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ login: loginId, password }),
      });
      let data = {};
      const text = await res.text();
      if (text) {
        try {
          data = JSON.parse(text);
        } catch (e) {
          data = { message: text };
        }
      }
      if (!res.ok) throw new Error(data.message || 'Login failed.');

      if (['CEO', 'MD', 'MD_CEO'].includes(data.role)) data.role = 'ADMIN';

      localStorage.setItem('gms_user', JSON.stringify(data));
      setUser(data); // tracking starts from the [user] effect once the password is the user's own
      return { success: true, mustChangePassword: data.mustChangePassword, role: data.role };
    } catch (err) {
      setError(err.message);
      return { success: false, error: err.message };
    }
  }, []);

  // ── Logout ───────────────────────────────────────────────────────
  const logout = useCallback(() => {
    try {
      if (user && user.token) {
        // Record where and when the person logged out (attendance check-out and the workday).
        // Performance ignores logout; HR sees it. Location is best-effort and never blocks logout.
        const token = user.token;
        const send = (path, body) => fetch(`${API}${path}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body || {}),
          keepalive: true,
        }).catch(() => {});
        getPosition({ timeout: 4000, maximumAge: 60000 })
          .catch(() => null)
          .then((fix) => {
            send('/attendance/me/check-out', fix || {});
            send('/timeline/workday/logout', fix ? { latitude: fix.lat, longitude: fix.lng } : {});
          });
      }
    } catch (e) {}
    workforceEngineService.stopTracking();
    localStorage.removeItem('gms_user');
    setUser(null);
  }, [user]);

  // ── Change password (first-login or voluntary) ───────────────────
  const changePassword = useCallback(async (currentPassword, newPassword) => {
    setError(null);
    try {
      const res = await fetch(`${API}/auth/change-password`, {
        method:  'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${user?.token}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      let data = {};
      const text = await res.text();
      if (text) {
        try {
          data = JSON.parse(text);
        } catch (e) {
          data = { message: text };
        }
      }
      if (!res.ok) throw new Error(data.message || 'Failed to change password.');

      // Clear mustChangePassword flag locally; the server revokes older tokens on password change
      const updated = { ...user, mustChangePassword: false, ...(data.token ? { token: data.token } : {}) };
      localStorage.setItem('gms_user', JSON.stringify(updated));
      setUser(updated);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }, [user]);

  // ── Refresh profile from server ──────────────────────────────────
  const refreshProfile = useCallback(async () => {
    if (!user?.token) return;
    try {
      const res = await fetch(`${API}/auth/me`, {
        headers: { 'Authorization': `Bearer ${user.token}` },
      });
      if (res.ok) {
        let data = {};
        const text = await res.text();
        if (text) {
          try {
            data = JSON.parse(text);
          } catch (e) {
            data = { message: text };
          }
        }
        const updated = { ...user, ...data };
        if (['CEO', 'MD', 'MD_CEO'].includes(updated.role)) updated.role = 'ADMIN';
        localStorage.setItem('gms_user', JSON.stringify(updated));
        setUser(updated);
      }
    } catch {}
  }, [user]);

  // ── Convenience: authenticated fetch ────────────────────────────
  // Merge changed fields (e.g. a new profile photo) into the signed-in user.
  const updateUser = useCallback((patch) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      localStorage.setItem('gms_user', JSON.stringify(next));
      return next;
    });
  }, []);

  const authFetch = useCallback((url, options = {}) => {
    return fetch(`${API}${url}`, {
      ...options,
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${user?.token}`,
        ...(options.headers || {}),
      },
    });
  }, [user]);

  return (
    <AuthContext.Provider value={{
      user, loading, error,
      login, logout, changePassword, refreshProfile, authFetch, updateUser,
      ROLES,
      isAuthenticated: !!user,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
