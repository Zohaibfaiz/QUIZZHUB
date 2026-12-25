import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchCurrentUser, loginRequest, logoutRequest, studentSignupRequest } from '../api/auth';
import { ACCESS_TOKEN_KEY } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(ACCESS_TOKEN_KEY));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(ACCESS_TOKEN_KEY)));
  const [sessionNotice, setSessionNotice] = useState('');

  const clearAuthState = useCallback(() => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    setToken(null);
    setUser(null);
  }, []);

  // Re-verify persisted JWT against backend on mount
  useEffect(() => {
    let active = true;
    const verifySession = async () => {
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const profile = await fetchCurrentUser();
        if (active) {
          setUser(profile);
        }
      } catch {
        if (active) {
          clearAuthState();
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    verifySession();
    return () => {
      active = false;
    };
  }, [token, clearAuthState]);

  // Listen for 401 session expiration events from Axios interceptor
  useEffect(() => {
    const handleExpired = (event) => {
      clearAuthState();
      setSessionNotice(event.detail || 'Your session has expired. Please sign in again.');
    };
    window.addEventListener('quizzhub:session-expired', handleExpired);
    return () => window.removeEventListener('quizzhub:session-expired', handleExpired);
  }, [clearAuthState]);

  const login = async ({ email, password, expectedRole }) => {
    setSessionNotice('');
    const data = await loginRequest({ email, password, expectedRole });
    localStorage.setItem(ACCESS_TOKEN_KEY, data.access_token);
    setToken(data.access_token);
    setUser(data.user);
    return data.user;
  };

  const registerStudent = async (payload) => {
    setSessionNotice('');
    const data = await studentSignupRequest(payload);
    localStorage.setItem(ACCESS_TOKEN_KEY, data.access_token);
    setToken(data.access_token);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    try {
      if (token) {
        await logoutRequest();
      }
    } catch {
      // Ignore network/401 errors during logout; always clear client session cleanly
    } finally {
      clearAuthState();
    }
  };

  const clearSessionNotice = () => setSessionNotice('');

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(token && user),
        sessionNotice,
        clearSessionNotice,
        login,
        registerStudent,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
