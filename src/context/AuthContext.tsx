import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { apiFetch, registerApiAuthHandlers } from '../lib/api.ts';
import { RoleCode } from '../shared/rbac.ts';

export interface AuthSessionUser {
  uid: string;
  email: string;
  fullName: string;
  profileId: number;
  actualRole: RoleCode;
  effectiveRole: RoleCode;
  effectiveRoleNameAr: string;
  permissions: string[];
  isPreviewing: boolean;
}

interface AuthContextValue {
  firebaseUser: User | null;
  sessionUser: AuthSessionUser | null;
  loading: boolean;
  error: string | null;
  previewRole: RoleCode | null;
  setPreviewRole: (role: RoleCode | null) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/unauthorized-domain':
      return `النطاق الحالي (${host}) غير مضاف إلى النطاقات المصرح بها في Firebase Authentication (Authorized domains). أضفه في إعدادات Firebase أو استخدم رابط النشر المباشر من AI Studio.`;
    case 'auth/popup-blocked':
      return 'حظر المتصفح النافذة المنبثقة. اسمح للنوافذ المنبثقة أو استخدم خيار «الدخول بإعادة التوجيه» بالأسفل.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
    case 'auth/operation-not-allowed':
      return 'تسجيل الدخول عبر Google غير مفعّل في مشروع Firebase.';
    case 'auth/network-request-failed':
      return 'تعذر الاتصال بخدمة المصادقة. تحقق من اتصال الإنترنت.';
    default:
      return code
        ? `تعذر تسجيل الدخول عبر Google (${code}).`
        : 'تعذر تسجيل الدخول عبر Google. يرجى المحاولة مرة أخرى.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [sessionUser, setSessionUser] = useState<AuthSessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewRole, setPreviewRoleState] = useState<RoleCode | null>(null);

  const getToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const getPreview = useCallback(() => previewRole, [previewRole]);

  useEffect(() => {
    registerApiAuthHandlers(getToken, getPreview);
  }, [getToken, getPreview]);

  const refreshSession = useCallback(async () => {
    if (!auth.currentUser) {
      setSessionUser(null);
      setLoading(false);
      return;
    }
    try {
      setError(null);
      const data = await apiFetch<{ user: AuthSessionUser }>('/api/me');
      setSessionUser(data.user);
    } catch (err) {
      console.error('Session sync failed:', err);
      setError(err instanceof Error ? err.message : 'تعذر مزامنة الجلسة');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      console.error('Redirect auth result failed:', err);
      setError(formatFirebaseAuthError(err));
    });

    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (user) {
        setLoading(true);
        refreshSession();
      } else {
        setSessionUser(null);
        setPreviewRoleState(null);
        setLoading(false);
      }
    });
    return () => unsub();
  }, [refreshSession]);

  const setPreviewRole = useCallback((role: RoleCode | null) => {
    setPreviewRoleState(role);
  }, []);

  useEffect(() => {
    if (firebaseUser) {
      refreshSession();
    }
  }, [previewRole, firebaseUser, refreshSession]);

  const signInWithGoogle = async () => {
    try {
      setError(null);
      setLoading(true);
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      console.error('Google Sign-In failed:', err);
      setError(formatFirebaseAuthError(err));
      setLoading(false);
    }
  };

  const signInWithGoogleRedirect = async () => {
    try {
      setError(null);
      setLoading(true);
      await signInWithRedirect(auth, googleAuthProvider);
    } catch (err) {
      console.error('Google Redirect Sign-In failed:', err);
      setError(formatFirebaseAuthError(err));
      setLoading(false);
    }
  };

  const logout = async () => {
    setPreviewRoleState(null);
    await signOut(auth);
  };

  const hasPermission = useCallback(
    (perm: string) => Boolean(sessionUser?.permissions.includes(perm)),
    [sessionUser]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        sessionUser,
        loading,
        error,
        previewRole,
        setPreviewRole,
        signInWithGoogle,
        signInWithGoogleRedirect,
        logout,
        refreshSession,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
