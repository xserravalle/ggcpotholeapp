import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { AuthUser, AuthContextType } from '../types/auth';
import { getOfficerById, AGENCY_LABELS } from '../data/officersData';

const STORAGE_KEY = 'ggc-auth-user';
const MAX_ADMIN_FAILED_ATTEMPTS = 5;
const ADMIN_LOCKOUT_MS = 30_000;

const DEFAULT_GUEST: AuthUser = {
  role: 'guest'
};

function sanitizeStoredAuthUser(raw: unknown): AuthUser | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  const role = candidate.role;

  if (role === 'guest') {
    return DEFAULT_GUEST;
  }

  if (role === 'admin') {
    const displayName =
      typeof candidate.displayName === 'string' && candidate.displayName.trim()
        ? candidate.displayName.trim().slice(0, 80)
        : 'GGC Transportation Staff';
    const agency =
      typeof candidate.agency === 'string' && candidate.agency.trim()
        ? candidate.agency.trim().slice(0, 120)
        : 'Gwinnett County Municipal Public Works';
    return { role: 'admin', displayName, agency };
  }

  if (role === 'officer') {
    if (typeof candidate.officerId !== 'string' || !candidate.officerId.trim()) return null;
    const cleanOfficerId = candidate.officerId.trim().slice(0, 80);
    const officer = getOfficerById(cleanOfficerId);
    if (officer) {
      return {
        id: officer.id,
        role: 'officer',
        officerId: officer.id,
        agencyId: officer.agencyId,
        displayName: officer.name,
        agency: `${officer.title} — ${officer.agencyId}`,
      };
    }
    const agencyId =
      typeof candidate.agencyId === 'string' ? candidate.agencyId.trim() : '';
    const displayName =
      typeof candidate.displayName === 'string' ? candidate.displayName.trim().slice(0, 80) : '';
    if (!displayName || !Object.prototype.hasOwnProperty.call(AGENCY_LABELS, agencyId)) {
      return null;
    }
    return {
      id: typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id.trim().slice(0, 80) : cleanOfficerId,
      role: 'officer',
      officerId: cleanOfficerId,
      agencyId,
      displayName,
      agency:
        typeof candidate.agency === 'string' && candidate.agency.trim()
          ? candidate.agency.trim().slice(0, 120)
          : AGENCY_LABELS[agencyId],
    };
  }

  if (role === 'user') {
    if (typeof candidate.email !== 'string') return null;
    const cleanEmail = candidate.email.trim().slice(0, 120);
    if (!cleanEmail) return null;
    const displayName =
      typeof candidate.displayName === 'string' && candidate.displayName.trim()
        ? candidate.displayName.trim().slice(0, 80)
        : cleanEmail.split('@')[0] || 'Commuter';
    return {
      role: 'user',
      email: cleanEmail,
      displayName,
    };
  }

  return null;
}

const defaultContext: AuthContextType = {
  user: DEFAULT_GUEST,
  isAdmin: false,
  isOfficer: false,
  isLoggedIn: false,
  loginAsAdmin: () => ({ success: false, error: 'AuthProvider not initialized' }),
  loginAsUser: () => {},
  loginAsOfficer: () => ({ success: false, error: 'AuthProvider not initialized' }),
  logout: () => {},
  isAuthModalOpen: false,
  openAuthModal: () => {},
  closeAuthModal: () => {}
};

const AuthContext = createContext<AuthContextType>(defaultContext);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        const validated = sanitizeStoredAuthUser(parsed);
        if (validated) {
          return validated;
        }
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) {
      console.warn('Failed to parse stored auth user', e);
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage cleanup error
      }
    }
    return DEFAULT_GUEST;
  });

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const failedAdminAttemptsRef = useRef(0);
  const adminLockoutUntilRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      if (user.role === 'guest') {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
      }
    } catch (e) {
      console.warn('Failed to persist auth user', e);
    }
  }, [user]);

  const loginAsAdmin = (passcode: string): { success: boolean; error?: string } => {
    const now = Date.now();
    if (adminLockoutUntilRef.current && now < adminLockoutUntilRef.current) {
      const remainingSeconds = Math.ceil((adminLockoutUntilRef.current - now) / 1000);
      return {
        success: false,
        error: `Too many failed attempts. Please wait ${remainingSeconds}s before trying again.`
      };
    }

    if (adminLockoutUntilRef.current && now >= adminLockoutUntilRef.current) {
      adminLockoutUntilRef.current = null;
      failedAdminAttemptsRef.current = 0;
    }

    const normalized = passcode.trim().toLowerCase();
    const validCodes = ['admin', 'staff', 'ggc-staff', 'ggc2026', 'potholeadmin'];
    
    if (validCodes.includes(normalized)) {
      failedAdminAttemptsRef.current = 0;
      adminLockoutUntilRef.current = null;
      const adminUser: AuthUser = {
        role: 'admin',
        displayName: 'GGC Transportation Staff',
        agency: 'Gwinnett County Municipal Public Works'
      };
      setUser(adminUser);
      setIsAuthModalOpen(false);
      return { success: true };
    }

    failedAdminAttemptsRef.current += 1;
    if (failedAdminAttemptsRef.current >= MAX_ADMIN_FAILED_ATTEMPTS) {
      adminLockoutUntilRef.current = now + ADMIN_LOCKOUT_MS;
      return {
        success: false,
        error: `Too many failed attempts. Please wait ${Math.ceil(ADMIN_LOCKOUT_MS / 1000)}s before trying again.`
      };
    }

    return { 
      success: false, 
      error: 'Invalid staff passcode.' 
    };
  };

  const loginAsUser = (email: string, displayName?: string) => {
    const cleanEmail = email.trim().slice(0, 120);
    if (!cleanEmail) return;
    const cleanName = displayName?.trim().slice(0, 80);
    const commuterUser: AuthUser = {
      role: 'user',
      email: cleanEmail,
      displayName: cleanName || cleanEmail.split('@')[0] || 'Commuter'
    };
    setUser(commuterUser);
    setIsAuthModalOpen(false);
  };

  const loginAsOfficer = (officerId: string): { success: boolean; error?: string } => {
    const officer = getOfficerById(officerId);
    if (!officer) {
      return { success: false, error: 'Demo officer not found.' };
    }
    const officerUser: AuthUser = {
      id: officer.id,
      role: 'officer',
      officerId: officer.id,
      agencyId: officer.agencyId,
      displayName: officer.name,
      agency: `${officer.title} — ${officer.agencyId}`,
    };
    setUser(officerUser);
    setIsAuthModalOpen(false);
    return { success: true };
  };

  const logout = () => {
    setUser(DEFAULT_GUEST);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      console.warn('Failed to clear stored auth user', e);
    }
  };

  const openAuthModal = () => setIsAuthModalOpen(true);
  const closeAuthModal = () => setIsAuthModalOpen(false);

  const isAdmin = user.role === 'admin';
  const isOfficer = user.role === 'officer';
  const isLoggedIn = user.role !== 'guest';

  return (
    <AuthContext.Provider
      value={{
        user,
        isAdmin,
        isOfficer,
        isLoggedIn,
        loginAsAdmin,
        loginAsUser,
        loginAsOfficer,
        logout,
        isAuthModalOpen,
        openAuthModal,
        closeAuthModal
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  return useContext(AuthContext);
};
