"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import AuthPage from "@/components/auth/AuthPage";
import CodeforcesVerification from "@/components/verification/CodeforcesVerification";
import Dashboard from "@/components/dashboard/Dashboard";
import MatchRoom from "@/components/match/MatchRoom";
import { AuthMode, DashboardView, UserProfile } from "@/types";
import { api } from "@/lib/api";

function LockoutAppController() {
  const searchParams = useSearchParams();
  const screenParam = searchParams.get("screen");
  const viewParam = searchParams.get("view");
  const phaseParam = searchParams.get("phase");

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
          }
        }
      })
      .catch(() => {
        // Not logged in -> default to auth screen
      });
  }, []);

  function handleAuthSuccess(user: UserProfile, requiresVerification: boolean) {
    setProfile(user);
    if (requiresVerification) {
      setScreen("verification");
    } else {
      setScreen("dashboard");
    }
  }

  function handleVerificationComplete(handle: string) {
    setProfile((prev) => ({ ...prev, codeforcesHandle: handle }));
    setScreen("dashboard");
  }

  function handleLogout() {
    api.logout().catch(() => {});
    setScreen("auth");
    setActiveMatchId(null);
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
        defaultHandle={profile.codeforcesHandle}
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
        <div className="min-h-screen w-full flex items-center justify-center bg-[#0a0c10]">
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 rounded-full border-2 border-indigo-500/30 border-t-indigo-500 animate-spin" />
            <span className="text-xs font-mono text-slate-400">Loading Lockout...</span>
          </div>
        </div>
      }
    >
      <LockoutAppController />
    </Suspense>
  );
}
