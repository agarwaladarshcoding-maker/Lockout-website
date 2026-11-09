/**
 * API client for Lockout Backend
 * Automatically handles CORS credentials (cookies) and baseURL configuration.
 */

const RAW_API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
export const API_BASE = RAW_API_URL.replace(/\/+$/, "");

export function getWebSocketURL(matchId: number): string {
  if (process.env.NEXT_PUBLIC_WS_URL) {
    return `${process.env.NEXT_PUBLIC_WS_URL.replace(/\/+$/, "")}/ws/matches/${matchId}`;
  }
  // Infer WS protocol from HTTP URL
  const wsProto = API_BASE.startsWith("https://") ? "wss://" : "ws://";
  const host = API_BASE.replace(/^https?:\/\//, "");
  return `${wsProto}${host}/ws/matches/${matchId}`;
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}${endpoint}`;
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: "include", // CRITICAL for session_id cookies
  });

  if (response.status === 204) {
    return null as unknown as T;
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const errorMsg = data?.error || data?.message || `Request failed with status ${response.status}`;
    throw new Error(errorMsg);
  }

  return data as T;
}

export const api = {
  // Authentication
  signUp: (username: string, fullName: string, email: string, password: string) =>
    request<{ user: any }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ username, full_name: fullName, email, password }),
    }),

  signIn: (email: string, password: string) =>
    request<{ user: any }>("/api/auth/signin", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  getMe: () =>
    request<{ user: any }>("/api/auth/me", {
      method: "GET",
    }),

  logout: () =>
    request<{ message: string }>("/api/auth/logout", {
      method: "POST",
    }),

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
    request<{ message: string; user: any }>("/api/onboarding/codeforces/verify", {
      method: "POST",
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

  getPendingChallenge: () =>
    request<{
      challenge_id: string;
      challenger_id: number;
      challenger_username: string;
      opponent_id: number;
      opponent_username: string;
      start_score: number;
      match_duration: number;
      num_problems: number;
      tiebreaker: boolean;
      status: string;
      expires_at: number;
    } | null>("/api/challenges/pending", {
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
};

