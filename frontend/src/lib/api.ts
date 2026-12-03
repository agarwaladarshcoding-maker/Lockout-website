import { ApiUser, IncomingChallengeData, MatchHistoryItem } from "@/types";

/**
 * API client for Lockout Backend
 * Automatically handles CORS credentials (cookies), Bearer fallback for strict
 * third-party cookie browsers, and baseURL configuration.
 */

const RAW_API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
export const API_BASE = RAW_API_URL.replace(/\/+$/, "");
const TOKEN_STORAGE_KEY = "lockout_session_token";

function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function setStoredToken(token?: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction errors
  }
}

export function getWebSocketURL(matchId: number): string {
  let base: string;
  if (process.env.NEXT_PUBLIC_WS_URL) {
    base = `${process.env.NEXT_PUBLIC_WS_URL.replace(/\/+$/, "")}/ws/matches/${matchId}`;
  } else {
    const wsProto = API_BASE.startsWith("https://") ? "wss://" : "ws://";
    const host = API_BASE.replace(/^https?:\/\//, "");
    base = `${wsProto}${host}/ws/matches/${matchId}`;
  }
  const token = getStoredToken();
  return token ? `${base}?token=${encodeURIComponent(token)}` : base;
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}${endpoint}`;
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });

  if (response.status === 204) {
    return null as unknown as T;
  }

  const rawText = await response.text().catch(() => "");
  let data: Record<string, unknown> | null = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const errorMsg =
      (typeof data?.error === "string" && data.error) ||
      (typeof data?.message === "string" && data.message) ||
      (rawText.trim() ? rawText.trim() : `Request failed with status ${response.status}`);
    throw new Error(errorMsg);
  }

  return data as unknown as T;
}

export const api = {
  // Backend Health / Cold-Start Probe
  checkHealth: async (timeoutMs = 6000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${API_BASE}/api/health`, {
        method: "GET",
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`Health check returned ${response.status}`);
      }
      return (await response.json()) as { status: string; message?: string; db?: string; redis?: string };
    } finally {
      clearTimeout(timer);
    }
  },

  // Authentication
  signUp: async (username: string, fullName: string, email: string, password: string) => {
    const res = await request<{ user: ApiUser; token?: string }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ username, full_name: fullName, email, password }),
    });
    if (res.token) setStoredToken(res.token);
    return res;
  },

  signIn: async (email: string, password: string, rememberMe = true) => {
    const res = await request<{ user: ApiUser; token?: string }>("/api/auth/signin", {
      method: "POST",
      body: JSON.stringify({ email, password, remember_me: rememberMe }),
    });
    if (res.token) setStoredToken(res.token);
    return res;
  },

  getMe: () =>
    request<{ user: ApiUser; active_match_id?: number }>("/api/auth/me", {
      method: "GET",
    }),

  logout: async () => {
    try {
      return await request<{ message: string }>("/api/auth/logout", {
        method: "POST",
      });
    } finally {
      setStoredToken(null);
    }
  },

  // Codeforces Onboarding Verification
  startCFVerification: (handle: string) =>
    request<{ message: string; problem: string; expires_in_seconds: number }>(
      "/api/onboarding/codeforces/start",
      {
        method: "POST",
        body: JSON.stringify({ codeforces_handle: handle }),
      }
    ),

  verifyCF: () =>
    request<{ message: string; user: ApiUser }>("/api/onboarding/codeforces/verify", {
      method: "POST",
    }),

  directLinkCF: (handle: string) =>
    request<{ message: string; user: ApiUser }>("/api/onboarding/codeforces/direct-link", {
      method: "POST",
      body: JSON.stringify({ codeforces_handle: handle }),
    }),

  updateProfile: (fullName: string, email: string) =>
    request<{ message: string; user: ApiUser }>("/api/auth/profile", {
      method: "PUT",
      body: JSON.stringify({ full_name: fullName, email }),
    }),

  // 1v1 Challenges
  createChallenge: (params: {
    opponent_identifier: "username" | "cf_handle" | "email";
    opponent_info: string;
    start_score: number;
    match_duration: number;
    num_problems: number;
    tiebreaker: boolean;
  }) =>
    request<{ challenge_id: string; message: string; expires_at: number; expires_in_seconds: number }>(
      "/api/challenges",
      {
        method: "POST",
        body: JSON.stringify(params),
      }
    ),

  cancelChallenge: (challengeId: string) =>
    request<{ message: string }>(`/api/challenges/cancel?id=${encodeURIComponent(challengeId)}`, {
      method: "POST",
    }),

  getPendingChallenge: () =>
    request<IncomingChallengeData | null>("/api/challenges/pending", {
      method: "GET",
    }),

  declineChallenge: () =>
    request<{ message: string }>("/api/challenges/decline", {
      method: "POST",
    }),

  acceptChallenge: () =>
    request<{ message: string; match_id: number }>("/api/challenges/accept", {
      method: "POST",
    }),

  getChallengeStatus: (challengeId: string) =>
    request<{
      challenge_id: string;
      status: "pending" | "accepted" | "declined";
      match_id?: number;
      expires_at: number;
    }>(`/api/challenges/status?id=${encodeURIComponent(challengeId)}`, {
      method: "GET",
    }),

  // Match History
  getMatchHistory: () =>
    request<{ matches: MatchHistoryItem[] }>("/api/matches/history", {
      method: "GET",
    }),
};
