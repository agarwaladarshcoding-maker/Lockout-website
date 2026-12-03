"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Server } from "lucide-react";
import { api } from "@/lib/api";

interface BackendWakeupGateProps {
  children: React.ReactNode;
}

/**
 * BackendWakeupGate
 * Checks `/api/health` on startup before rendering auth/dashboard flows.
 * If the Go backend on Render is cold-starting from sleep, displays an informative
 * loading screen explaining Render's wake-up window and auto-retries until live.
 */
export default function BackendWakeupGate({ children }: BackendWakeupGateProps) {
  const [backendReady, setBackendReady] = useState(false);
  const [showWakeupScreen, setShowWakeupScreen] = useState(false);
  const [attempt, setAttempt] = useState(1);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [lastStatus, setLastStatus] = useState<string>("Checking Render backend status...");

  const probeHealth = useCallback(async (currentAttempt: number) => {
    try {
      const res = await api.checkHealth(6000);
      if (res?.status === "ok") {
        setBackendReady(true);
        return true;
      }
      setLastStatus("Backend responded, waiting for database & Redis...");
    } catch {
      setLastStatus(
        currentAttempt <= 1
          ? "Render server is waking up from sleep..."
          : `Still waking up on Render (attempt ${currentAttempt})...`
      );
    }
    return false;
  }, []);

  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let currentAttempt = 1;

    // Only show the full Render wake-up UI if health check takes > 450ms
    const revealTimer = setTimeout(() => {
      if (active) setShowWakeupScreen(true);
    }, 450);

    const elapsedInterval = setInterval(() => {
      if (active) setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    async function runLoop() {
      if (!active) return;
      const ok = await probeHealth(currentAttempt);
      if (!active || ok) return;

      setShowWakeupScreen(true);
      currentAttempt += 1;
      setAttempt(currentAttempt);
      retryTimer = setTimeout(runLoop, 3000);
    }

    runLoop();

    return () => {
      active = false;
      clearTimeout(revealTimer);
      clearInterval(elapsedInterval);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [probeHealth]);

  if (backendReady) {
    return <>{children}</>;
  }

  if (!showWakeupScreen) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[radial-gradient(circle_at_50%_18%,_#fed7aa_0%,_#ffedd5_35%,_#fff7ed_70%,_#fef4ea_100%)]">
        <div className="h-8 w-8 rounded-full border-2 border-orange-500/30 border-t-orange-500 animate-spin" />
      </div>
    );
  }

  return (
    <main className="min-h-screen w-full flex items-center justify-center p-6 bg-[radial-gradient(circle_at_50%_18%,_#fed7aa_0%,_#ffedd5_35%,_#fff7ed_70%,_#fef4ea_100%)] text-slate-900">
      <div className="max-w-md w-full rounded-3xl border border-orange-200/80 bg-white p-8 shadow-xl shadow-orange-900/5 text-center space-y-5 animate-fade-in">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-orange-500 via-rose-500 to-indigo-600 text-white shadow-md shadow-orange-500/25">
          <Server className="h-7 w-7 animate-pulse" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 border border-orange-200 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-orange-700">
            <span className="h-2 w-2 rounded-full bg-orange-500 animate-ping" />
            Render Cloud Wake-Up
          </span>
          <h1 className="text-xl font-black text-slate-900">
            Starting Lockout Backend...
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Our Go API, PostgreSQL, and Redis services are hosted on{" "}
            <strong className="text-slate-800">Render</strong>. Free-tier instances sleep after
            inactivity and usually take <strong className="text-slate-800">30–50 seconds</strong> to
            switch back on.
          </p>
        </div>

        <div className="rounded-2xl border border-orange-100 bg-orange-50/50 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Status</span>
            <span className="font-semibold text-orange-700">{lastStatus}</span>
          </div>
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-slate-500">Elapsed</span>
            <span className="font-bold text-slate-800">{elapsedSeconds}s</span>
          </div>
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-slate-500">Attempt</span>
            <span className="font-bold text-slate-800">#{attempt}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const next = attempt + 1;
            setAttempt(next);
            void probeHealth(next);
          }}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 hover:bg-orange-700 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-orange-600/20 transition cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Check Backend Now</span>
        </button>
      </div>
    </main>
  );
}
