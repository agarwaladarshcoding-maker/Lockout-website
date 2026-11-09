"use client";

import React, { useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import Header from "./Header";
import ChallengeBuilder from "./ChallengeBuilder";
import HistoryView from "./HistoryView";
import NotificationsView from "./NotificationsView";
import SettingsView from "./SettingsView";
import SignOutModal from "./SignOutModal";
import { DashboardView, UserProfile } from "@/types";
import { api } from "@/lib/api";
import { Clock, Swords, Trophy, X } from "lucide-react";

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
  const [incomingChallenge, setIncomingChallenge] = useState<any | null>(null);
  const [isAccepting, setIsAccepting] = useState(false);

  // Poll for incoming challenges every 3 seconds
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const challenge = await api.getPendingChallenge();
        if (challenge && challenge.status === "pending") {
          setIncomingChallenge(challenge);
        } else {
          setIncomingChallenge(null);
        }
      } catch {
        // Ignore network glitches
      }
    }, 3000);

    return () => clearInterval(interval);
  }, []);

  async function handleAccept() {
    setIsAccepting(true);
    try {
      const res = await api.acceptChallenge();
      setIsAccepting(false);
      setIncomingChallenge(null);
      if (res?.match_id) {
        onEnterMatch?.(res.match_id);
      }
    } catch (err: any) {
      setIsAccepting(false);
      alert(err.message || "Failed to accept challenge");
    }
  }

  async function handleDecline() {
    try {
      await api.declineChallenge();
      setIncomingChallenge(null);
    } catch (err: any) {
      alert(err.message || "Failed to decline challenge");
    }
  }

  return (
    <div className="min-h-screen w-full bg-slate-50 text-slate-900 transition-colors duration-200 dark:bg-[#0d0f15] dark:text-[#f8fafc] flex">
      {/* 1. Sidebar (Persistent on Desktop, Slide-Over Drawer on Mobile) */}
      <Sidebar
        activeView={activeView}
        profile={profile}
        unreadCount={2}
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
          unreadNotificationsCount={2}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onSelectView={setActiveView}
        />

        {/* Incoming Challenge Alert Banner */}
        {incomingChallenge && (
          <div className="mx-4 sm:mx-6 lg:mx-8 mt-4 p-4 rounded-2xl bg-indigo-600 text-white shadow-xl shadow-indigo-600/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fade-in z-20">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-white/10 flex items-center justify-center flex-none">
                <Swords className="h-5 w-5 text-white" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">
                  Incoming Match Challenge!
                </span>
                <p className="text-sm font-bold">
                  @{incomingChallenge.challenger_username} challenged you to a {incomingChallenge.match_duration}-minute match ({incomingChallenge.start_score}+ rating).
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center">
              <button
                onClick={handleDecline}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs transition"
              >
                Decline
              </button>
              <button
                onClick={handleAccept}
                disabled={isAccepting}
                className="px-5 py-2 rounded-xl bg-white text-indigo-600 hover:bg-indigo-50 font-bold text-xs transition shadow-md disabled:opacity-50"
              >
                {isAccepting ? "Starting..." : "Accept Challenge"}
              </button>
            </div>
          </div>
        )}

        {/* Dynamic View Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto animate-fade-in">
          {activeView === "challenge" && (
            <ChallengeBuilder profile={profile} onEnterMatch={onEnterMatch} />
          )}
          {activeView === "history" && <HistoryView />}
          {activeView === "notifications" && <NotificationsView />}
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
