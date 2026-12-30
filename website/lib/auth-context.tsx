"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { User, UserRole, SetupStatusResponse } from "@/types/auth";
import { mustChangePin as readMustChangePin } from "@/lib/pin-change";
import {
  getAuthMe,
  getSetupStatus,
  staffLogin,
  staffLogout,
  bootstrapAdmin,
  getSecuritySettings,
  getAuthToken,
  setAuthToken,
  fetchFromApi,
} from "@/lib/api";


interface AuthContextType {
  user: User | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isAdministration: boolean;
  isCashier: boolean; // Alias for isAdministration for backwards compatibility
  isViewer: boolean;
  canCollectPayment: boolean;
  canManageStudents: boolean;
  canGenerateFees: boolean;
  canSendWhatsApp: boolean;
  canManageSettings: boolean;
  canManageUsers: boolean;
  canManageBackups: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  login: (username: string, pin: string, totpCode?: string, schoolCode?: string) => Promise<void>;
  mustChangePin: boolean;
  clearMustChangePin: () => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  bootstrap: (data: { name: string; username: string; pin: string; confirm_pin: string }) => Promise<void>;
}


const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isInitialized, setIsInitialized] = useState<boolean>(false);
  const [mustChangePin, setMustChangePin] = useState<boolean>(false);
  const lastActivityRef = useRef<number>(Date.now());
  const timeoutMinsRef = useRef<number>(15);

  const refreshUser = useCallback(async () => {
    try {
      setIsLoading(true);
      const statusRes = await getSetupStatus();
      setIsInitialized(statusRes.is_initialized);

      if (!statusRes.is_initialized) {
        setAuthToken(null);
        setUser(null);
        return;
      }

      const token = getAuthToken();
      if (!token) {
        setUser(null);
        return;
      }

      try {
        const me = await getAuthMe();
        setUser(me);
        setMustChangePin(readMustChangePin(me));

        // Load security timeout
        try {
          const sec = await getSecuritySettings();
          if (sec.inactivity_timeout_minutes !== undefined) {
            timeoutMinsRef.current = sec.inactivity_timeout_minutes;
          }
        } catch {
          // Fallback default
        }
      } catch {
        setAuthToken(null);
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Inactivity auto-logout timer
  useEffect(() => {
    const updateActivity = () => {
      lastActivityRef.current = Date.now();
    };

    window.addEventListener("mousemove", updateActivity);
    window.addEventListener("keydown", updateActivity);
    window.addEventListener("click", updateActivity);
    window.addEventListener("scroll", updateActivity);

    const interval = setInterval(() => {
      if (!user) return;
      const timeoutMins = timeoutMinsRef.current;
      if (timeoutMins <= 0) return; // 0 means Never expire

      const idleDurationMs = Date.now() - lastActivityRef.current;
      const maxIdleMs = timeoutMins * 60 * 1000;

      if (idleDurationMs >= maxIdleMs) {
        // Session expired
        staffLogout().then(() => {
          setUser(null);
          window.location.reload();
        });
      }
    }, 30000); // check every 30 seconds

    return () => {
      window.removeEventListener("mousemove", updateActivity);
      window.removeEventListener("keydown", updateActivity);
      window.removeEventListener("click", updateActivity);
      window.removeEventListener("scroll", updateActivity);
      clearInterval(interval);
    };
  }, [user]);

  const login = async (username: string, pin: string, totpCode?: string, schoolCode?: string) => {
    const res = await staffLogin({
      username,
      pin,
      ...(totpCode ? { totp_code: totpCode } : {}),
      // Only sent when the server asked for it (ambiguous username).
      ...(schoolCode ? { school_code: schoolCode, school_slug: schoolCode } : {}),
    });
    setUser(res.user);
    setMustChangePin(readMustChangePin(res));
    lastActivityRef.current = Date.now();
    // Run any due automatic backup/background jobs for this school.
    // Fire-and-forget: login must never wait on or fail because of it.
    fetchFromApi("/backup-schedule/run-due", { method: "POST" })
      .catch(() => {});
  };

  const logout = async () => {
    await staffLogout();
    setUser(null);
    setMustChangePin(false);
  };

  const clearMustChangePin = useCallback(() => setMustChangePin(false), []);

  const bootstrap = async (data: { name: string; username: string; pin: string; confirm_pin: string }) => {
    const res = await bootstrapAdmin(data);
    setIsInitialized(true);
    if (res.access_token) {
      setAuthToken(res.access_token);
      try {
        const me = await getAuthMe();
        setUser(me);
        setMustChangePin(readMustChangePin(me));
      } catch {
        setUser(res.user || null);
      }
    }
    lastActivityRef.current = Date.now();
  };


  const role = user?.role || null;
  const isAuthenticated = !!user;

  const isAdmin = role === "Admin" || role === "Administrator";
  const isSuperAdmin = !!user?.is_super_admin;
  const isAdministration = role === "Administration" || role === "Cashier" || isAdmin;
  const isCashier = isAdministration;
  const isViewer = role === "Viewer";

  const canCollectPayment = isAdmin || isAdministration;
  const canManageStudents = isAdmin || isAdministration;
  const canGenerateFees = isAdmin || isAdministration;
  const canSendWhatsApp = isAdmin || isAdministration;
  const canManageSettings = isAdmin || isAdministration;
  const canManageUsers = isAdmin;
  const canManageBackups = isAdmin;


  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        isAuthenticated,
        isAdmin,
        isSuperAdmin,
        isAdministration,
        isCashier,
        isViewer,
        canCollectPayment,
        canManageStudents,
        canGenerateFees,
        canSendWhatsApp,
        canManageSettings,
        canManageUsers,
        canManageBackups,
        isLoading,
        isInitialized,
        login,
        mustChangePin,
        clearMustChangePin,
        logout,
        refreshUser,
        bootstrap,
      }}
    >
      {children}
    </AuthContext.Provider>
  );

}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
