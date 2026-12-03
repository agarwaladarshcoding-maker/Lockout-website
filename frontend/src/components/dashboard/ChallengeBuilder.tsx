"use client";

import React, { FormEvent, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  Swords,
} from "lucide-react";
import { TiebreakerMode, UserProfile } from "@/types";
import { api } from "@/lib/api";

interface ChallengeBuilderProps {
  profile: UserProfile;
  onEnterMatch?: (matchId: number) => void;
}

const RATING_CHOICES = [800, 900, 1000, 1100, 1200, 1300, 1400, 1500, 1600, 1800, 2000];
const DURATION_PRESETS = [15, 30, 45, 60];

/**
 * ChallengeBuilder Component
 * Streamlined 1v1 challenge configuration allowing challenges exclusively by Lockout username.
 * Polished with clean whitespace, warm peach palette, and focused inputs.
 */
export default function ChallengeBuilder({ profile, onEnterMatch }: ChallengeBuilderProps) {
  const [opponent, setOpponent] = useState("");
  const [opponentError, setOpponentError] = useState<string | null>(null);
  const [rating, setRating] = useState(1200);
  const [questions, setQuestions] = useState(5);
  const [duration, setDuration] = useState(45);
  const [tiebreaker, setTiebreaker] = useState<TiebreakerMode>("draw");
  const [created, setCreated] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [waitingForOpponent, setWaitingForOpponent] = useState(false);
  const [challengeMsg, setChallengeMsg] = useState<string | null>(null);
  const [activeChallengeId, setActiveChallengeId] = useState<string | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const expiryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
      if (expiryTimerRef.current) clearTimeout(expiryTimerRef.current);
    };
  }, []);

  async function handleCancelChallenge() {
    if (activeChallengeId) {
      await api.cancelChallenge(activeChallengeId).catch(() => {});
    }
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
    if (expiryTimerRef.current) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
    setWaitingForOpponent(false);
    setCreated(false);
    setActiveChallengeId(null);
    setChallengeMsg("Challenge cancelled.");
    setTimeout(() => setChallengeMsg(null), 3000);
  }

  // Validate opponent username
  function validateOpponent(val: string): string | null {
    const clean = val.replace(/^@+/, "").trim();
    if (!clean) {
      return "Opponent username is required.";
    }
    if (clean.length < 3) {
      return "Username must be at least 3 characters.";
    }
    if (clean.toLowerCase() === profile.username.toLowerCase()) {
      return "You cannot challenge your own account.";
    }
    if (!/^[a-zA-Z0-9_]+$/.test(clean)) {
      return "Username can only contain letters, numbers, and underscores.";
    }
    return null;
  }

  function handleOpponentChange(e: React.ChangeEvent<HTMLInputElement>) {
    const clean = e.target.value.replace(/^@+/, "");
    setOpponent(clean);
    if (opponentError) {
      setOpponentError(validateOpponent(clean));
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const err = validateOpponent(opponent);
    if (err) {
      setOpponentError(err);
      return;
    }
    setOpponentError(null);
    setChallengeMsg(null);
    setIsSubmitting(true);

    try {
      const res = await api.createChallenge({
        opponent_identifier: "username",
        opponent_info: opponent.trim(),
        start_score: rating,
        match_duration: duration,
        num_problems: questions,
        tiebreaker: tiebreaker === "questions",
      });

      setIsSubmitting(false);
      setCreated(true);
      setWaitingForOpponent(true);
      setActiveChallengeId(res.challenge_id);
      setChallengeMsg("Challenge sent! Waiting for opponent to accept...");

      // Poll every 2 seconds to see if opponent accepted
      const challengeId = res.challenge_id;
      if (pollingRef.current) clearInterval(pollingRef.current);
      if (expiryTimerRef.current) clearTimeout(expiryTimerRef.current);

      pollingRef.current = setInterval(async () => {
        try {
          const status = await api.getChallengeStatus(challengeId);
          if (status.status === "accepted" && status.match_id) {
            if (pollingRef.current) clearInterval(pollingRef.current);
            if (expiryTimerRef.current) clearTimeout(expiryTimerRef.current);
            setWaitingForOpponent(false);
            onEnterMatch?.(status.match_id);
          } else if (status.status === "declined") {
            if (pollingRef.current) clearInterval(pollingRef.current);
            if (expiryTimerRef.current) clearTimeout(expiryTimerRef.current);
            setWaitingForOpponent(false);
            setCreated(false);
            setActiveChallengeId(null);
            setChallengeMsg("Opponent declined the challenge.");
            setTimeout(() => setChallengeMsg(null), 4000);
          }
        } catch {
          // Keep polling until TTL
        }
      }, 2000);

      // Cleanly expire after 5 minutes
      expiryTimerRef.current = setTimeout(() => {
        if (pollingRef.current) {
          clearInterval(pollingRef.current);
          pollingRef.current = null;
        }
        setWaitingForOpponent(false);
        setCreated(false);
        setActiveChallengeId(null);
        setChallengeMsg("Challenge expired after 5 minutes with no response.");
        setTimeout(() => setChallengeMsg(null), 4000);
      }, 300000);
    } catch (err: unknown) {
      setIsSubmitting(false);
      const message = err instanceof Error ? err.message : "Failed to create challenge.";
      setOpponentError(message);
    }
  }

  const safeQuestions = Math.max(1, Math.min(10, questions || 1));
  const problemList = Array.from({ length: safeQuestions }).map((_, index) => {
    const problemRating = rating + index * 100;
    const problemPoints = (index + 1) * 100;
    return { index: index + 1, rating: problemRating, points: problemPoints };
  });

  const formattedHours = String(Math.floor(duration / 60)).padStart(2, "0");
  const formattedMinutes = String(duration % 60).padStart(2, "0");

  const ratingRangeText =
    safeQuestions > 1
      ? `${rating} – ${rating + (safeQuestions - 1) * 100}`
      : `${rating}`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_380px] gap-8 items-start">
      {/* LEFT: Challenge Configuration Form */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-3xl border border-orange-200/70 bg-white shadow-xs overflow-hidden"
      >
        {/* Form Header */}
        <div className="border-b border-orange-100 p-6 sm:p-8 bg-orange-50/40">
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            <Swords className="h-6 w-6 text-orange-600" />
            <span>Create 1v1 Challenge</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Configure round specifications and challenge another competitor directly.
          </p>
        </div>

        {/* Status Notification if Waiting */}
        {challengeMsg && (
          <div className="mx-6 sm:mx-8 mt-6 p-4 rounded-2xl bg-orange-50 border border-orange-200 text-orange-800 text-xs font-semibold flex items-center justify-between gap-2 animate-fade-in">
            <div className="flex items-center gap-2">
              {waitingForOpponent && <span className="h-2 w-2 rounded-full bg-orange-600 animate-pulse" />}
              <span>{challengeMsg}</span>
            </div>
            {waitingForOpponent && (
              <button
                type="button"
                onClick={handleCancelChallenge}
                className="px-3 py-1 text-xs font-semibold text-rose-600 hover:text-rose-700 bg-white border border-rose-200 rounded-lg hover:bg-rose-50 transition cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        )}

        {/* SECTION 01: Opponent Selection */}
        <div className="p-6 sm:p-8 border-b border-orange-100">
          <div className="flex items-start gap-4">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-xl bg-orange-50 text-xs font-mono font-bold text-orange-700 border border-orange-200/90 shadow-2xs">
              01
            </span>
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-bold text-slate-900">
                Opponent
              </h3>

              <div className="mt-3">
                <label
                  htmlFor="opponent-username"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                >
                  Lockout Username
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 font-mono text-sm pointer-events-none">
                    @
                  </span>
                  <input
                    id="opponent-username"
                    type="text"
                    required
                    value={opponent}
                    onChange={handleOpponentChange}
                    onBlur={() => {
                      if (opponent.trim()) setOpponentError(validateOpponent(opponent));
                    }}
                    placeholder="Enter opponent's username"
                    autoComplete="off"
                    className={`w-full rounded-xl border pl-8 pr-4 py-2.5 text-sm font-mono text-slate-900 transition focus:outline-none ${
                      opponentError
                        ? "border-rose-500 bg-rose-50/40 text-rose-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
                        : "border-slate-300 bg-slate-50/50 placeholder-slate-400 focus:bg-white focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
                    }`}
                  />
                </div>

                {opponentError && (
                  <p
                    role="alert"
                    className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-rose-600 animate-fade-in"
                  >
                    <AlertCircle className="h-3.5 w-3.5 flex-none" />
                    <span>{opponentError}</span>
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 02: Problem Set */}
        <div className="p-6 sm:p-8 border-b border-orange-100">
          <div className="flex items-start gap-4">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-xl bg-orange-50 text-xs font-mono font-bold text-orange-700 border border-orange-200/90 shadow-2xs">
              02
            </span>
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-bold text-slate-900">
                Problem Set
              </h3>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="rating-select" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Starting Rating
                  </label>
                  <select
                    id="rating-select"
                    value={rating}
                    onChange={(e) => setRating(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 font-mono transition focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 cursor-pointer"
                  >
                    {RATING_CHOICES.map((val) => (
                      <option key={val} value={val}>
                        {val} {val >= 1600 ? "(Expert)" : val >= 1200 ? "(Specialist)" : "(Newbie)"}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="questions-count" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Number of Problems (1 - 10)
                  </label>
                  <input
                    id="questions-count"
                    type="number"
                    min={1}
                    max={10}
                    value={questions}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setQuestions(isNaN(val) ? 1 : Math.max(1, Math.min(10, val)));
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 font-mono transition focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                  />
                </div>
              </div>

              {/* Problem list preview pills */}
              <div className="mt-5 rounded-2xl border border-orange-100 bg-orange-50/40 p-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-2.5">
                  Board Rating Distribution
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {problemList.map((p) => (
                    <div
                      key={p.index}
                      className="rounded-xl bg-white border border-orange-200/80 p-2.5 text-center shadow-xs"
                    >
                      <span className="block text-[10px] text-orange-600 font-bold uppercase">
                        P{p.index} · {p.points}pts
                      </span>
                      <strong className="block text-xs font-mono text-slate-800 mt-0.5">
                        {p.rating}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 03: Challenge Timer */}
        <div className="p-6 sm:p-8 border-b border-orange-100">
          <div className="flex items-start gap-4">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-xl bg-orange-50 text-xs font-mono font-bold text-orange-700 border border-orange-200/90 shadow-2xs">
              03
            </span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">
                  Match Duration
                </h3>
                <span className="font-mono text-base font-black text-orange-700 bg-orange-50 border border-orange-200 px-3 py-1 rounded-xl">
                  {duration} min
                </span>
              </div>

              <div className="mt-5">
                <input
                  type="range"
                  min={5}
                  max={180}
                  step={5}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="w-full custom-range"
                />
                <div className="flex justify-between text-[11px] text-slate-500 font-mono mt-2">
                  <span>5m</span>
                  <span>45m</span>
                  <span>90m</span>
                  <span>180m</span>
                </div>
              </div>

              {/* Preset buttons */}
              <div className="mt-4 flex items-center gap-2 flex-wrap">
                {DURATION_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDuration(m)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-mono font-semibold transition cursor-pointer ${
                      duration === m
                        ? "bg-orange-600 text-white shadow-xs"
                        : "bg-slate-100 text-slate-700 hover:bg-orange-50 hover:text-orange-700"
                    }`}
                  >
                    {m} min
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 04: Tiebreaker */}
        <div className="p-6 sm:p-8 border-b border-orange-100">
          <div className="flex items-start gap-4">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-xl bg-orange-50 text-xs font-mono font-bold text-orange-700 border border-orange-200/90 shadow-2xs">
              04
            </span>
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-bold text-slate-900">
                Tiebreaker Policy
              </h3>

              <div className="mt-4 grid grid-cols-2 rounded-2xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setTiebreaker("draw")}
                  className={`rounded-xl py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                    tiebreaker === "draw"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Count as Draw
                </button>
                <button
                  type="button"
                  onClick={() => setTiebreaker("questions")}
                  className={`rounded-xl py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                    tiebreaker === "questions"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Sudden Death Extra
                </button>
              </div>

              {tiebreaker === "questions" && (
                <p className="mt-3 text-xs text-slate-600 bg-orange-50/70 border border-orange-200/70 rounded-xl px-3.5 py-2.5">
                  Tiebreaker preference saved: if scores finish equal, a sudden-death tiebreaker rule is flagged on the match.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Submit Bar */}
        <div className="p-6 sm:p-8 bg-orange-50/30 flex items-center justify-between flex-wrap gap-4">
          <div className="text-xs text-slate-600">
            <span>Challenger: </span>
            <strong className="text-slate-900 font-mono">@{profile.username}</strong>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className={`flex items-center justify-center gap-2 rounded-xl py-3 px-6 text-sm font-semibold text-white shadow-md transition-all duration-200 cursor-pointer ${
              created
                ? "bg-emerald-600 shadow-emerald-600/20"
                : "bg-orange-600 hover:bg-orange-700 shadow-orange-600/20 active:scale-95"
            }`}
          >
            {created ? (
              <>
                <Check className="h-4 w-4" />
                <span>Challenge Sent ✓</span>
              </>
            ) : isSubmitting ? (
              <>
                <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Dispatching...</span>
              </>
            ) : (
              <>
                <span>Launch Challenge</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </form>

      {/* RIGHT: Live Summary & Round Preview */}
      <aside className="space-y-6 lg:sticky lg:top-24">
        {/* Round Preview Card */}
        <div className="rounded-3xl border border-orange-200/80 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-widest text-orange-600 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              <span>Round Duration</span>
            </span>
            <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          </div>

          <div className="mt-3 font-mono text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
            {formattedHours}:{formattedMinutes}:00
          </div>

          <div className="mt-4 h-2 w-full rounded-full bg-orange-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-orange-500 to-rose-500 transition-all duration-300"
              style={{ width: `${Math.max(10, (duration / 180) * 100)}%` }}
            />
          </div>
        </div>

        {/* Challenge Summary Card */}
        <div className="rounded-3xl border border-orange-200/80 bg-white p-6 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 block mb-3">
            Summary Details
          </span>

          <dl className="divide-y divide-orange-100 text-xs">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-500">Challenger</dt>
              <dd className="font-mono font-semibold text-slate-900">
                @{profile.username}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-500">Opponent</dt>
              <dd className="font-mono font-semibold text-slate-900 truncate max-w-[150px]">
                {opponent ? `@${opponent}` : "No opponent chosen"}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-500">Total Problems</dt>
              <dd className="font-semibold text-slate-900">{safeQuestions} Problems</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-500">Rating Range</dt>
              <dd className="font-mono font-semibold text-orange-600">
                {ratingRangeText}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-500">Tiebreaker</dt>
              <dd className="font-semibold text-slate-700">
                {tiebreaker === "draw" ? "Draw Allowed" : "Sudden Death"}
              </dd>
            </div>
          </dl>
        </div>
      </aside>
    </div>
  );
}
