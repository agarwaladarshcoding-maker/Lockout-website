"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import AuthPage from "@/components/auth/AuthPage";
import CodeforcesVerification from "@/components/verification/CodeforcesVerification";
import Dashboard from "@/components/dashboard/Dashboard";
import MatchRoom from "@/components/match/MatchRoom";
import BackendWakeupGate from "@/components/common/BackendWakeupGate";
import { DashboardView, UserProfile } from "@/types";
import { api } from "@/lib/api";

function LockoutAppController() {
  const searchParams = useSearchParams();
  const screenParam = searchParams.get("screen");
  const viewParam = searchParams.get("view");
  const phaseParam = searchParams.get("phase");
  const handleParam = searchParams.get("handle");

  type ScreenState = "auth" | "verification" | "dashboard";

  const initialScreen: ScreenState =
    screenParam === "dashboard"
      ? "dashboard"
      : screenParam === "verification"
        ? "verification"
        : "auth";

  const initialView: DashboardView =
    viewParam === "history" || viewParam === "notifications" || viewParam === "settings"
      ? viewParam
      : "challenge";

  const [screen, setScreen] = useState<ScreenState>(initialScreen);
  const [activeMatchId, setActiveMatchId] = useState<number | null>(null);
  const [profile, setProfile] = useState<UserProfile>({
    username: "coder",
    fullName: "Player",
    email: "player@lockout.com",
    codeforcesHandle: "",
  });

  // Check if user is already logged in on mount
  useEffect(() => {
    api.getMe()
      .then((res) => {
        if (res?.user) {
          const u = res.user;
          const userProfile: UserProfile = {
            username: u.username,
            fullName: u.full_name || u.username,
            email: u.email,
            codeforcesHandle: u.codeforces_handle || "",
          };
          setProfile(userProfile);
          if (!u.codeforces_handle || u.onboarding_step === "LINK_CODEFORCES") {
            setScreen("verification");
          } else {
            setScreen("dashboard");
            if (typeof res.active_match_id === "number" && res.active_match_id > 0) {
              setActiveMatchId(res.active_match_id);
            }
          }
        }
      })
      .catch(() => {
        // Not logged in -> default to auth screen
      });
  }, []);

  // Clean up ?screen= query parameters so the home page and dashboard URL stays clean as /
  useEffect(() => {
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("screen")) {
        url.searchParams.delete("screen");
        const newSearch = url.searchParams.toString();
        const cleanUrl = url.pathname + (newSearch ? `?${newSearch}` : "");
        window.history.replaceState({}, "", cleanUrl);
      }
    }
  }, [screen]);

  function handleAuthSuccess(user: UserProfile, requiresVerification: boolean) {
    setProfile(user);
    if (requiresVerification) {
      setScreen("verification");
    } else {
      setScreen("dashboard");
      if (typeof window !== "undefined") {
        window.history.replaceState({}, "", "/");
      }
    }
  }

  function handleVerificationComplete(handle: string) {
    setProfile((prev) => ({ ...prev, codeforcesHandle: handle }));
    setScreen("dashboard");
    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", "/");
    }
  }

  function handleLogout() {
    api.logout().catch(() => {});
    setScreen("auth");
    setActiveMatchId(null);
    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", "/");
    }
  }

  // If inside a live match, render the real-time match room
  if (activeMatchId) {
    return (
      <MatchRoom
        matchId={activeMatchId}
        profile={profile}
        onExit={() => setActiveMatchId(null)}
      />
    );
  }

  if (screen === "verification") {
    return (
      <CodeforcesVerification
        defaultHandle={handleParam || profile.codeforcesHandle}
        initialPhase={phaseParam === "challenge" || phaseParam === "success" ? phaseParam : "handle"}
        onBack={() => setScreen("auth")}
        onComplete={handleVerificationComplete}
      />
    );
  }

  if (screen === "dashboard") {
    return (
      <Dashboard
        initialProfile={profile}
        initialView={initialView}
        onLogout={handleLogout}
        onEnterMatch={(id) => setActiveMatchId(id)}
      />
    );
  }

  return (
    <AuthPage
      initialMode={screenParam === "signup" ? "signup" : "signin"}
      onSuccess={handleAuthSuccess}
    />
  );
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full flex items-center justify-center bg-[radial-gradient(circle_at_50%_18%,_#fed7aa_0%,_#ffedd5_35%,_#fff7ed_70%,_#fef4ea_100%)]">
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 rounded-full border-2 border-orange-500/30 border-t-orange-500 animate-spin" />
            <span className="text-xs font-mono text-slate-500">Loading Lockout...</span>
          </div>
        </div>
      }
    >
      <BackendWakeupGate>
        <LockoutAppController />
      </BackendWakeupGate>
    </Suspense>
  );
}
