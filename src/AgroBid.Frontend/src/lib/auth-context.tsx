"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  agrobidApi,
  AuthResponse,
  getStoredAccessToken,
  setStoredAccessToken,
  UserProfile,
  WalletBalance,
} from "./api";

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  hydrated: boolean;
  wallet: WalletBalance;
  setSessionFromAuth: (auth: AuthResponse) => void;
  refreshWallet: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const USER_STORAGE_KEY = "agrobid_next_user";

const DEFAULT_WALLET: WalletBalance = {
  ownerId: "",
  availableBalance: 0,
  lockedBalance: 0,
};

export function getRoleHomePath(role?: string | null): string {
  switch (role) {
    case "Admin":
      return "/admin";
    case "Farmer":
      return "/farmer";
    case "Logistics":
      return "/logistics";
    case "Buyer":
    default:
      return "/";
  }
}

export function getRoleLabel(role?: string | null): string {
  switch (role) {
    case "Admin":
      return "Quản trị viên";
    case "Farmer":
      return "Nhà vườn / HTX";
    case "Buyer":
      return "Thương lái";
    case "Logistics":
      return "Đơn vị vận chuyển";
    default:
      return "Khách";
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [wallet, setWallet] = useState<WalletBalance>(DEFAULT_WALLET);

  const logout = useCallback(() => {
    setUser(null);
    setToken(null);
    setWallet(DEFAULT_WALLET);
    setStoredAccessToken(null);
    if (typeof window !== "undefined") {
      localStorage.removeItem(USER_STORAGE_KEY);
    }
  }, []);

  const setSessionFromAuth = useCallback((auth: AuthResponse) => {
    const profile: UserProfile = {
      id: auth.id,
      fullName: auth.fullName,
      phoneNumber: auth.phoneNumber,
      email: auth.email,
      role: auth.role,
      reputationScore: auth.reputationScore,
    };
    setUser(profile);
    setToken(auth.accessToken);
    setStoredAccessToken(auth.accessToken);
    if (typeof window !== "undefined") {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(profile));
    }
  }, []);

  const refreshWallet = useCallback(async () => {
    if (!user?.id || (user.role !== "Buyer" && user.role !== "Farmer")) {
      setWallet(DEFAULT_WALLET);
      return;
    }
    try {
      const w = await agrobidApi.getWallet(user.id);
      setWallet(w);
    } catch {
      // Ignore transient network errors
    }
  }, [user?.id, user?.role]);

  // Restore session & verify JWT with backend on mount
  useEffect(() => {
    let active = true;
    const savedToken = getStoredAccessToken();
    const savedUserRaw =
      typeof window !== "undefined" ? localStorage.getItem(USER_STORAGE_KEY) : null;

    if (!savedToken) {
      setHydrated(true);
      return;
    }

    setToken(savedToken);
    if (savedUserRaw) {
      try {
        setUser(JSON.parse(savedUserRaw));
      } catch {
        // Invalid JSON
      }
    }

    agrobidApi
      .getMe()
      .then((freshUser) => {
        if (!active) return;
        setUser(freshUser);
        if (typeof window !== "undefined") {
          localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(freshUser));
        }
      })
      .catch(() => {
        if (!active) return;
        logout();
      })
      .finally(() => {
        if (active) setHydrated(true);
      });

    return () => {
      active = false;
    };
  }, [logout]);

  useEffect(() => {
    if (hydrated) {
      refreshWallet();
    }
  }, [hydrated, refreshWallet]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        hydrated,
        wallet,
        setSessionFromAuth,
        refreshWallet,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
