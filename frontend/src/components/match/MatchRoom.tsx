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

export default function MatchRoom({ matchId, profile, onExit }: MatchRoomProps) {
  const [matchState, setMatchState] = useState<MatchState | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<"connecting" | "connected" | "disconnected" | "displaced">("connecting");
  const [displacedMessage, setDisplacedMessage] = useState<string | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(900);
  const [claimingProblemId, setClaimingProblemId] = useState<string | null>(null);

  const socketRef = useRef<WebSocket | null>(null);

  // 1. Establish WebSocket Connection
  useEffect(() => {
    const wsUrl = getWebSocketURL(matchId);
    const ws = new WebSocket(wsUrl);
    socketRef.current = ws;

    ws.onopen = () => {
      setConnectionStatus("connected");
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === "DISPLACED") {
          setConnectionStatus("displaced");
          setDisplacedMessage(data.message || "Match opened on another device.");
          ws.close();
          return;
        }

        if (data.type === "MATCH_STATE") {
          setMatchState(data);
          if (typeof data.time_remaining_seconds === "number") {
            setSecondsRemaining(data.time_remaining_seconds);
          }
        }

        if (data.type === "PROBLEM_SOLVED") {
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
          setMatchState((prev) => (prev ? { ...prev, status: data.status, winner: data.winner } : null));
        }
      } catch (err) {
        console.error("Failed to parse WebSocket message:", err);
      }
    };

    ws.onerror = (err) => {
      console.error("WebSocket error:", err);
      setConnectionStatus("disconnected");
    };

    ws.onclose = () => {
      setConnectionStatus((prev) => (prev === "displaced" ? "displaced" : "disconnected"));
    };

    return () => {
      ws.close();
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

  // 3. Claim submission handler
  function handleClaimSubmission(problemId: string) {
    if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) return;

    setClaimingProblemId(problemId);

    // Send claim payload over WebSocket
    socketRef.current.send(
      JSON.stringify({
        type: "CLAIM_SUBMISSION",
        problem_id: problemId,
        submission_id: Date.now(),
        submission_time: Math.floor(Date.now() / 1000),
      })
    );

    setTimeout(() => {
      setClaimingProblemId(null);
    }, 800);
  }

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = String(secondsRemaining % 60).padStart(2, "0");

  if (connectionStatus === "displaced") {
    return (
      <main className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-[#0a0c10]">
        <div className="max-w-md w-full p-8 rounded-2xl border border-amber-500/20 bg-amber-500/10 text-center">
          <AlertCircle className="h-12 w-12 text-amber-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Session Moved</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {displacedMessage || "You opened this match from another device."}
          </p>
          <button
            onClick={onExit}
            className="mt-6 px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700 transition"
          >
            Return to Dashboard
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0a0c10] text-slate-900 dark:text-white flex flex-col">
      {/* Top Bar: Match Header & Clock */}
      <header className="border-b border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-[#12151e]/80 backdrop-blur-md px-6 py-4 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-4">
          <button
            onClick={onExit}
            className="p-2 rounded-xl border border-slate-200 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.05] transition"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Live Lockout 1v1
            </span>
            <h1 className="text-lg font-bold">Match #{matchId}</h1>
          </div>
        </div>

        {/* Countdown Timer */}
        <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#191d2b] border border-slate-200 dark:border-white/[0.08]">
          <Clock className={`h-4 w-4 ${secondsRemaining < 120 ? "text-rose-500 animate-pulse" : "text-emerald-500"}`} />
          <span className="font-mono text-base font-bold">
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
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {connectionStatus}
          </span>
        </div>
      </header>

      {/* Main Content: Scoreboard + Problems Grid */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 md:p-8 space-y-8">
        {/* Live Scoreboard */}
        {matchState && (
          <section className="grid grid-cols-2 gap-4">
            {Object.entries(matchState.scores).map(([username, score]) => {
              const isMe = username.toLowerCase() === profile.username.toLowerCase();
              const isWinner = matchState.winner === username;

              return (
                <div
                  key={username}
                  className={`p-6 rounded-2xl border transition-all ${
                    isWinner
                      ? "border-amber-500/50 bg-amber-500/10 shadow-lg shadow-amber-500/10"
                      : isMe
                        ? "border-indigo-500/40 bg-indigo-500/5"
                        : "border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151e]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-bold text-slate-500">
                        {isMe ? "YOU" : "OPPONENT"}
                      </span>
                      <h3 className="text-xl font-extrabold flex items-center gap-2">
                        @{username}
                        {isWinner && <Trophy className="h-5 w-5 text-amber-500" />}
                      </h3>
                    </div>
                    <div className="text-3xl sm:text-4xl font-black font-mono text-indigo-600 dark:text-indigo-400">
                      {score}
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* Winner Banner if Finished */}
        {matchState?.status === "completed" && (
          <div className="p-6 rounded-2xl bg-gradient-to-r from-amber-500/20 via-indigo-500/20 to-purple-500/20 border border-amber-500/30 text-center animate-fade-in">
            <Trophy className="h-10 w-10 text-amber-500 mx-auto mb-2" />
            <h2 className="text-2xl font-black">
              {matchState.winner
                ? `@${matchState.winner} Wins the Match!`
                : "Match Ended in a Draw!"}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Final score confirmed on Codeforces.
            </p>
          </div>
        )}

        {/* Problems List */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Swords className="h-5 w-5 text-indigo-600" />
              <span>Match Problems ({matchState?.problems.length || 0})</span>
            </h2>
            <span className="text-xs text-slate-500">
              First player to solve claims the points.
            </span>
          </div>

          <div className="grid gap-3">
            {matchState?.problems.map((prob) => {
              const isClaimed = prob.claimed_by !== null;
              const claimedByMe = prob.claimed_by?.toLowerCase() === profile.username.toLowerCase();
              const cfUrl = `https://codeforces.com/problemset/problem/${prob.id.slice(0, -1)}/${prob.id.slice(-1)}`;

              return (
                <div
                  key={prob.id}
                  className={`p-4 sm:p-5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isClaimed
                      ? claimedByMe
                        ? "border-emerald-500/40 bg-emerald-500/5 dark:bg-emerald-950/10"
                        : "border-slate-200 dark:border-white/[0.05] bg-slate-100/50 dark:bg-white/[0.02] opacity-80"
                      : "border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151e] hover:border-indigo-500/40"
                  }`}
                >
                  {/* Problem Details */}
                  <div className="flex items-center gap-4">
                    <div className="h-12 w-12 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-500/20 flex flex-col items-center justify-center flex-none">
                      <span className="text-xs font-black font-mono text-indigo-600 dark:text-indigo-400">
                        {prob.id}
                      </span>
                      <span className="text-[10px] text-slate-500 font-bold">{prob.rating}</span>
                    </div>

                    <div>
                      <a
                        href={cfUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-base font-bold hover:text-indigo-600 dark:hover:text-indigo-400 transition inline-flex items-center gap-1.5"
                      >
                        <span>{prob.name}</span>
                        <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                      </a>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          +{prob.points} PTS
                        </span>
                        {isClaimed && (
                          <span className="text-xs text-slate-500 font-medium">
                            · Solved by <strong className="text-slate-900 dark:text-white">@{prob.claimed_by}</strong> at {prob.claimed_at}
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
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                            : "bg-slate-200 dark:bg-white/[0.08] text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{claimedByMe ? "Claimed by You" : "Locked"}</span>
                      </span>
                    ) : (
                      <button
                        onClick={() => handleClaimSubmission(prob.id)}
                        disabled={matchState.status !== "in_progress" || claimingProblemId === prob.id}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs transition shadow-md shadow-indigo-600/20 flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        {claimingProblemId === prob.id ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Claiming...</span>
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

