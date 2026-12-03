"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  Loader2,
  Swords,
  Trophy,
  X,
} from "lucide-react";
import { getWebSocketURL } from "@/lib/api";
import { UserProfile } from "@/types";

interface MatchRoomProps {
  matchId: number;
  profile: UserProfile;
  onExit: () => void;
}

interface MatchProblem {
  id: string;
  name: string;
  rating: number;
  points: number;
  claimed_by: string | null;
  claimed_at: string | null;
}

interface MatchState {
  type: string;
  match_id: number;
  status: "in_progress" | "completed" | "draw";
  ends_at: number;
  time_remaining_seconds: number;
  problems: MatchProblem[];
  scores: Record<string, number>;
  players: Record<string, { status: string }>;
  winner?: string | null;
}

function createClaimPayload(problemId: string) {
  const now = Date.now();
  return JSON.stringify({
    type: "CLAIM_SUBMISSION",
    problem_id: problemId,
    submission_id: now,
    submission_time: Math.floor(now / 1000),
  });
}

function getCodeforcesProblemUrl(problemId: string): string {
  const match = /^(\d+)([A-Za-z0-9]+)$/.exec(problemId.trim());
  if (!match) {
    return "https://codeforces.com/problemset";
  }
  return `https://codeforces.com/problemset/problem/${match[1]}/${match[2]}`;
}

export default function MatchRoom({ matchId, profile, onExit }: MatchRoomProps) {
  const [matchState, setMatchState] = useState<MatchState | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<"connecting" | "connected" | "disconnected" | "displaced">("connecting");
  const [displacedMessage, setDisplacedMessage] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(900);
  const [claimingProblemId, setClaimingProblemId] = useState<string | null>(null);

  const socketRef = useRef<WebSocket | null>(null);
  const matchStatusRef = useRef<string>("in_progress");

  useEffect(() => {
    if (matchState?.status) {
      matchStatusRef.current = matchState.status;
    }
  }, [matchState?.status]);

  // 1. Establish WebSocket Connection with newline-delimited frame parsing and auto-reconnect
  useEffect(() => {
    let isMounted = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectAttempts = 0;

    function connect() {
      if (!isMounted) return;
      setConnectionStatus("connecting");

      const wsUrl = getWebSocketURL(matchId);
      const ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onopen = () => {
        if (!isMounted) return;
        reconnectAttempts = 0;
        setConnectionStatus("connected");
      };

      ws.onmessage = (event) => {
        const chunks = String(event.data).split("\n").filter(Boolean);
        for (const chunk of chunks) {
          try {
            const data = JSON.parse(chunk);

            if (data.type === "DISPLACED") {
              setConnectionStatus("displaced");
              setDisplacedMessage(data.message || "Match opened on another device.");
              ws.close();
              return;
            }

            if (data.type === "CLAIM_REJECTED") {
              setClaimingProblemId(null);
              setClaimError(data.message || "No Accepted submission found on Codeforces yet.");
              continue;
            }

            if (data.type === "MATCH_STATE") {
              setMatchState(data);
              if (typeof data.time_remaining_seconds === "number") {
                setSecondsRemaining(data.time_remaining_seconds);
              }
            }

            if (data.type === "PROBLEM_SOLVED") {
              setClaimingProblemId(null);
              setClaimError(null);
              setMatchState((prev) => {
                if (!prev) return null;
                const updatedProblems = prev.problems.map((p) =>
                  p.id === data.problem_id
                    ? { ...p, claimed_by: data.solved_by, claimed_at: data.claimed_time }
                    : p
                );
                return {
                  ...prev,
                  problems: updatedProblems,
                  scores: {
                    ...prev.scores,
                    [data.solved_by]: data.total_score,
                  },
                };
              });
            }

            if (data.type === "MATCH_FINISHED") {
              setClaimingProblemId(null);
              setMatchState((prev) =>
                prev
                  ? {
                      ...prev,
                      status: data.status,
                      winner: data.winner,
                      scores: data.scores || prev.scores,
                      time_remaining_seconds: 0,
                    }
                  : null
              );
              setSecondsRemaining(0);
            }
          } catch (err) {
            console.error("Failed to parse WebSocket message:", err);
          }
        }
      };

      ws.onerror = () => {
        if (!isMounted) return;
        setConnectionStatus((prev) => (prev === "displaced" ? "displaced" : "disconnected"));
      };

      ws.onclose = () => {
        if (!isMounted) return;
        setConnectionStatus((prev) => {
          if (prev === "displaced") return "displaced";
          if (matchStatusRef.current === "in_progress" && reconnectAttempts < 5) {
            const delay = Math.min(8000, 1000 * Math.pow(2, reconnectAttempts));
            reconnectAttempts++;
            reconnectTimer = setTimeout(connect, delay);
          }
          return "disconnected";
        });
      };
    }

    connect();

    return () => {
      isMounted = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socketRef.current?.close();
    };
  }, [matchId]);

  // 2. 1-second countdown timer synchronized with match
  useEffect(() => {
    if (matchState?.status !== "in_progress") return;

    const interval = setInterval(() => {
      setSecondsRemaining((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(interval);
  }, [matchState?.status]);

  // 3. Claim submission handler (verified on backend against Codeforces API)
  function handleClaimSubmission(problemId: string) {
    if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) return;

    setClaimError(null);
    setClaimingProblemId(problemId);
    socketRef.current.send(createClaimPayload(problemId));

    setTimeout(() => {
      setClaimingProblemId((curr) => (curr === problemId ? null : curr));
    }, 6000);
  }

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = String(secondsRemaining % 60).padStart(2, "0");
  const isFinished = matchState?.status === "completed" || matchState?.status === "draw";

  if (connectionStatus === "displaced") {
    return (
      <main className="min-h-screen flex items-center justify-center p-6 bg-[radial-gradient(circle_at_50%_18%,_#fed7aa_0%,_#ffedd5_35%,_#fff7ed_70%,_#fef4ea_100%)] text-slate-900">
        <div className="max-w-md w-full p-8 rounded-3xl border border-orange-200/80 bg-white text-center shadow-lg">
          <AlertCircle className="h-12 w-12 text-amber-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-slate-900">Session Moved</h2>
          <p className="mt-2 text-sm text-slate-600">
            {displacedMessage || "You opened this match from another device."}
          </p>
          <button
            onClick={onExit}
            className="mt-6 px-6 py-2.5 rounded-xl bg-orange-600 text-white font-semibold text-sm hover:bg-orange-700 shadow-md transition cursor-pointer"
          >
            Return to Dashboard
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_50%_18%,_#fed7aa_0%,_#ffedd5_35%,_#fff7ed_70%,_#fef4ea_100%)] text-slate-900 flex flex-col">
      {/* Top Bar: Match Header & Clock */}
      <header className="border-b border-orange-200/60 bg-white/75 backdrop-blur-md px-6 sm:px-8 py-4 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-4">
          <button
            onClick={onExit}
            aria-label="Exit match room"
            className="p-2 rounded-xl border border-orange-200/80 bg-white hover:bg-orange-50 text-slate-700 transition cursor-pointer shadow-2xs"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-orange-600 block leading-tight">
              1v1 Lockout Duel
            </span>
            <h1 className="text-lg font-black text-slate-900">Match #{matchId}</h1>
          </div>
        </div>

        {/* Countdown Timer */}
        <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-orange-200/80 shadow-2xs">
          <Clock className={`h-4 w-4 ${secondsRemaining < 120 ? "text-rose-500 animate-pulse" : "text-orange-600"}`} />
          <span className="font-mono text-base font-bold text-slate-900">
            {minutes}:{seconds}
          </span>
        </div>

        {/* Status Indicator */}
        <div className="flex items-center gap-2">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              connectionStatus === "connected" ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
            }`}
          />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 hidden sm:inline">
            {connectionStatus}
          </span>
        </div>
      </header>

      {/* Main Content: Scoreboard + Problems Grid */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-6 sm:p-8 md:p-10 space-y-8">
        {/* Live Scoreboard */}
        {matchState && (
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
            {Object.entries(matchState.scores).map(([username, score]) => {
              const isMe = username.toLowerCase() === profile.username.toLowerCase();
              const isWinner = matchState.winner === username;

              return (
                <div
                  key={username}
                  className={`p-6 sm:p-7 rounded-3xl border transition-all ${
                    isWinner
                      ? "border-amber-400 bg-amber-50/90 shadow-md"
                      : isMe
                        ? "border-orange-300 bg-white shadow-xs"
                        : "border-orange-200/70 bg-white shadow-xs"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                        {isMe ? "You" : "Opponent"}
                      </span>
                      <h3 className="text-xl font-black text-slate-900 flex items-center gap-2 mt-0.5">
                        @{username}
                        {isWinner && <Trophy className="h-5 w-5 text-amber-500" />}
                      </h3>
                    </div>
                    <div className="text-3xl sm:text-5xl font-black font-mono text-orange-600">
                      {score}
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* Claim Verification Error Banner */}
        {claimError && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-3 animate-fade-in"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 text-rose-600 flex-none" />
              <span>{claimError}</span>
            </div>
            <button
              type="button"
              onClick={() => setClaimError(null)}
              aria-label="Dismiss alert"
              className="p-1 rounded-lg hover:bg-rose-100 text-rose-600 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Winner / Draw Banner if Finished */}
        {isFinished && (
          <div className="p-7 rounded-3xl bg-white border border-amber-300 text-center shadow-md animate-fade-in">
            <Trophy className="h-10 w-10 text-amber-500 mx-auto mb-2" />
            <h2 className="text-2xl font-black text-slate-900">
              {matchState.winner
                ? `@${matchState.winner} Wins the Match!`
                : "Match Ended in a Draw!"}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Final score confirmed on Codeforces.
            </p>
            <button
              type="button"
              onClick={onExit}
              className="mt-5 px-6 py-2.5 rounded-xl bg-orange-600 text-white font-semibold text-sm hover:bg-orange-700 shadow-md transition cursor-pointer"
            >
              Return to Dashboard
            </button>
          </div>
        )}

        {/* Problems List */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Swords className="h-5 w-5 text-orange-600" />
              <span>Match Problems ({matchState?.problems.length || 0})</span>
            </h2>
            <span className="text-xs text-slate-500">
              Solve on Codeforces, then click Claim Solve to verify AC.
            </span>
          </div>

          <div className="grid gap-4">
            {matchState?.problems.map((prob) => {
              const isClaimed = prob.claimed_by !== null;
              const claimedByMe = prob.claimed_by?.toLowerCase() === profile.username.toLowerCase();
              const cfUrl = getCodeforcesProblemUrl(prob.id);

              return (
                <div
                  key={prob.id}
                  className={`p-5 sm:p-6 rounded-3xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isClaimed
                      ? claimedByMe
                        ? "border-emerald-300 bg-emerald-50/50"
                        : "border-slate-200 bg-slate-50/70 opacity-80"
                      : "border-orange-200/70 bg-white hover:border-orange-300 shadow-xs"
                  }`}
                >
                  {/* Problem Details */}
                  <div className="flex items-center gap-4">
                    <div className="h-12 w-12 rounded-2xl bg-orange-50 border border-orange-200/80 flex flex-col items-center justify-center flex-none">
                      <span className="text-xs font-black font-mono text-orange-700">
                        {prob.id}
                      </span>
                      <span className="text-[10px] text-slate-500 font-bold">{prob.rating}</span>
                    </div>

                    <div>
                      <a
                        href={cfUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-base font-bold text-slate-900 hover:text-orange-600 transition inline-flex items-center gap-1.5"
                      >
                        <span>{prob.name}</span>
                        <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                      </a>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs font-mono font-bold text-orange-600">
                          +{prob.points} PTS
                        </span>
                        {isClaimed && (
                          <span className="text-xs text-slate-500 font-medium">
                            · Solved by <strong className="text-slate-900">@{prob.claimed_by}</strong> at {prob.claimed_at}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Action / Claim Button */}
                  <div className="flex items-center gap-3 self-end sm:self-center">
                    {isClaimed ? (
                      <span
                        className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 ${
                          claimedByMe
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{claimedByMe ? "Claimed by You" : "Locked"}</span>
                      </span>
                    ) : (
                      <button
                        onClick={() => handleClaimSubmission(prob.id)}
                        disabled={matchState.status !== "in_progress" || claimingProblemId === prob.id}
                        className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs transition shadow-md shadow-orange-600/20 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        {claimingProblemId === prob.id ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Verifying AC...</span>
                          </>
                        ) : (
                          <>
                            <Flame className="h-3.5 w-3.5" />
                            <span>Claim Solve</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
