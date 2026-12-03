"use client";

import React from "react";
import { Bell, Menu } from "lucide-react";
import { DashboardView, UserProfile } from "@/types";
import CodeforcesLogo from "../common/CodeforcesLogo";

interface HeaderProps {
  activeView: DashboardView;
  profile: UserProfile;
  unreadNotificationsCount?: number;
  onOpenMobileMenu: () => void;
  onSelectView: (view: DashboardView) => void;
}

const VIEW_TITLES: Record<DashboardView, string> = {
  challenge: "1v1 Challenge Arena",
  history: "Match History",
  notifications: "Notifications",
  settings: "Profile Settings",
};

/**
 * Header Component
 * Clean top navigation bar aligned with the warm peach palette.
 */
export default function Header({
  activeView,
  profile,
  unreadNotificationsCount = 0,
  onOpenMobileMenu,
  onSelectView,
}: HeaderProps) {
  const title = VIEW_TITLES[activeView];

  return (
    <header className="sticky top-0 z-20 flex h-18 w-full items-center justify-between border-b border-orange-200/60 bg-white/70 px-5 sm:px-8 backdrop-blur-md transition-colors duration-200">
      {/* Left: Mobile Menu Trigger + View Title */}
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex lg:hidden h-10 w-10 items-center justify-center rounded-xl border border-orange-200/80 bg-white text-slate-700 hover:text-orange-600 hover:bg-orange-50/50 transition active:scale-95 cursor-pointer shadow-xs"
        >
          <Menu className="h-5 w-5" />
        </button>

        <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
          {title}
        </h1>
      </div>

      {/* Right: Status Pill & Actions */}
      <div className="flex items-center gap-3">
        {/* Codeforces Connected Pill */}
        <div className="hidden sm:flex items-center gap-2 rounded-full border border-orange-200/70 bg-white px-3.5 py-1.5 text-xs text-slate-700 shadow-xs">
          <CodeforcesLogo size="sm" />
          <span className="font-mono text-slate-800 text-xs font-semibold">
            {profile.codeforcesHandle ? `@${profile.codeforcesHandle}` : `@${profile.username}`}
          </span>
          <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)] animate-pulse" />
        </div>

        {/* Notifications Icon Button */}
        <button
          type="button"
          onClick={() => onSelectView("notifications")}
          aria-label={`Open notifications, ${unreadNotificationsCount} unread`}
          className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-orange-200/70 bg-white text-slate-700 shadow-xs transition hover:bg-orange-50 hover:text-orange-600 active:scale-95 cursor-pointer"
        >
          <Bell className="h-4.5 w-4.5" />
          {unreadNotificationsCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-orange-600 text-[9px] font-black text-white ring-2 ring-white">
              {unreadNotificationsCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
