"use client";

import React, { useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import Header from "./Header";
import ChallengeBuilder from "./ChallengeBuilder";
import HistoryView from "./HistoryView";
import NotificationsView from "./NotificationsView";
import SettingsView from "./SettingsView";
import SignOutModal from "./SignOutModal";
import { DashboardView, IncomingChallengeData, UserProfile } from "@/types";
import { api } from "@/lib/api";
import { AlertCircle, Swords, X } from "lucide-react";

interface DashboardProps {
  initialProfile: UserProfile;
  initialView?: DashboardView;
  onLogout: () => void;
  onEnterMatch?: (matchId: number) => void;
}

export default function Dashboard({
  initialProfile,
  initialView = "challenge",
  onLogout,
  onEnterMatch,
}: DashboardProps) {
  const [activeView, setActiveView] = useState<DashboardView>(initialView);
  const [profile, setProfile] = useState<UserProfile>(initialProfile);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSignOutModalOpen, setIsSignOutModalOpen] = useState(false);
  const [incomingChallenge, setIncomingChallenge] = useState<IncomingChallengeData | null>(null);
  const [isAccepting, setIsAccepting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Poll for incoming challenges immediately on mount and every 3 seconds
  useEffect(() => {
    let active = true;

    async function checkIncoming() {
      try {
        const challenge = await api.getPendingChallenge();
        if (!active) return;
        if (challenge && challenge.status === "pending") {
          setIncomingChallenge(challenge);
        } else {
          setIncomingChallenge(null);
        }
      } catch {
        // Ignore transient network glitches
      }
    }

    checkIncoming();
    const interval = setInterval(checkIncoming, 3000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  async function handleAccept() {
    setIsAccepting(true);
    setActionError(null);
    try {
      const res = await api.acceptChallenge();
      setIsAccepting(false);
      setIncomingChallenge(null);
      if (res?.match_id) {
        onEnterMatch?.(res.match_id);
      }
    } catch (err: unknown) {
      setIsAccepting(false);
      const msg = err instanceof Error ? err.message : "Failed to accept challenge";
      setActionError(msg);
    }
  }

  async function handleDecline() {
    setActionError(null);
    try {
      await api.declineChallenge();
      setIncomingChallenge(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to decline challenge";
      setActionError(msg);
    }
  }

  const unreadCount = incomingChallenge ? 1 : 0;

  return (
    <div className="min-h-screen w-full bg-[radial-gradient(circle_at_50%_18%,_#fed7aa_0%,_#ffedd5_35%,_#fff7ed_70%,_#fef4ea_100%)] text-slate-900 flex">
      {/* 1. Sidebar (Persistent on Desktop, Slide-Over Drawer on Mobile) */}
      <Sidebar
        activeView={activeView}
        profile={profile}
        unreadCount={unreadCount}
        mobileOpen={mobileMenuOpen}
        onSelectView={setActiveView}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onRequestSignOut={() => setIsSignOutModalOpen(true)}
      />

      {/* 2. Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64 xl:pl-72">
        {/* Header Bar */}
        <Header
          activeView={activeView}
          profile={profile}
          unreadNotificationsCount={unreadCount}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onSelectView={setActiveView}
        />

        {/* Inline Action Error Banner */}
        {actionError && (
          <div
            role="alert"
            className="mx-6 sm:mx-8 lg:mx-10 mt-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-3 animate-fade-in"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 text-rose-600 flex-none" />
              <span>{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="p-1 rounded-lg hover:bg-rose-100 text-rose-600 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Incoming Challenge Alert Banner */}
        {incomingChallenge && (
          <div className="mx-6 sm:mx-8 lg:mx-10 mt-6 p-5 rounded-2xl bg-gradient-to-r from-orange-600 via-rose-600 to-indigo-600 text-white shadow-xl shadow-orange-600/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fade-in z-20">
            <div className="flex items-center gap-3.5">
              <div className="h-11 w-11 rounded-2xl bg-white/20 flex items-center justify-center flex-none backdrop-blur-xs">
                <Swords className="h-5 w-5 text-white" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-orange-200 block">
                  Incoming Match Challenge
                </span>
                <p className="text-sm font-bold mt-0.5">
                  @{incomingChallenge.challenger_username} challenged you to a {incomingChallenge.match_duration}-minute match ({incomingChallenge.start_score}+ rating).
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 self-end sm:self-center">
              <button
                onClick={handleDecline}
                disabled={isAccepting}
                className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-semibold text-xs transition cursor-pointer disabled:opacity-50"
              >
                Decline
              </button>
              <button
                onClick={handleAccept}
                disabled={isAccepting}
                className="px-5 py-2 rounded-xl bg-white text-orange-600 hover:bg-orange-50 font-bold text-xs transition shadow-md disabled:opacity-50 cursor-pointer"
              >
                {isAccepting ? "Starting..." : "Accept Challenge"}
              </button>
            </div>
          </div>
        )}

        {/* Dynamic View Body */}
        <main className="flex-1 p-6 sm:p-8 lg:p-10 max-w-7xl w-full mx-auto animate-fade-in">
          {activeView === "challenge" && (
            <ChallengeBuilder profile={profile} onEnterMatch={onEnterMatch} />
          )}
          {activeView === "history" && <HistoryView />}
          {activeView === "notifications" && (
            <NotificationsView
              incomingChallenge={incomingChallenge}
              isAccepting={isAccepting}
              onAcceptChallenge={handleAccept}
              onDeclineChallenge={handleDecline}
            />
          )}
          {activeView === "settings" && (
            <SettingsView profile={profile} onUpdateProfile={setProfile} />
          )}
        </main>
      </div>

      {/* 3. Accessible Sign Out Confirmation Pop-up */}
      <SignOutModal
        isOpen={isSignOutModalOpen}
        onClose={() => setIsSignOutModalOpen(false)}
        onConfirm={onLogout}
        userHandle={profile.codeforcesHandle}
      />
    </div>
  );
}
