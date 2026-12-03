"use client";

import React from "react";
import {
  Bell,
  History,
  LogOut,
  Settings,
  Swords,
  X,
} from "lucide-react";
import { DashboardView, UserProfile } from "@/types";
import CodeforcesLogo from "../common/CodeforcesLogo";

interface SidebarProps {
  activeView: DashboardView;
  profile: UserProfile;
  unreadCount?: number;
  mobileOpen: boolean;
  onSelectView: (view: DashboardView) => void;
  onCloseMobile: () => void;
  onRequestSignOut: () => void;
}

interface NavItem {
  id: DashboardView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: "challenge", label: "1v1 Challenge", icon: Swords },
  { id: "history", label: "Match History", icon: History },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "settings", label: "Settings", icon: Settings },
];

/**
 * Sidebar Component
 * Persistent desktop navigation and responsive mobile drawer
 * styled with the warm peach theme and crisp white cards.
 */
export default function Sidebar({
  activeView,
  profile,
  unreadCount = 0,
  mobileOpen,
  onSelectView,
  onCloseMobile,
  onRequestSignOut,
}: SidebarProps) {
  function handleNavClick(view: DashboardView) {
    onSelectView(view);
    onCloseMobile();
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-6">
      {/* Top: Brand Header */}
      <div>
        <div className="flex items-center justify-between pb-6 mb-3 border-b border-orange-100">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-orange-500 via-rose-500 to-indigo-600 text-white shadow-md shadow-orange-500/20">
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="16 18 22 12 16 6" />
                <polyline points="8 6 2 12 8 18" />
                <line x1="12" y1="2" x2="12" y2="22" strokeDasharray="2 3" opacity={0.6} />
              </svg>
            </div>
            <div>
              <span className="text-lg font-black uppercase tracking-wider text-slate-900 block leading-tight">
                Lockout
              </span>
              <span className="block text-[10px] font-bold uppercase tracking-widest text-orange-600">
                1v1 CP Battles
              </span>
            </div>
          </div>

          {/* Close button for mobile drawer */}
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation drawer"
            className="flex lg:hidden h-9 w-9 items-center justify-center rounded-xl border border-orange-200/80 bg-white text-slate-600 hover:text-slate-900 transition cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Navigation Links */}
        <div className="mt-5">
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Workspace
          </p>

          <nav className="space-y-2" aria-label="Main Navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`group flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold transition-all duration-150 cursor-pointer ${
                    isActive
                      ? "bg-orange-50 text-orange-800 border border-orange-200/90 shadow-xs"
                      : "text-slate-600 hover:bg-orange-50/50 hover:text-slate-900"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon
                      className={`h-4.5 w-4.5 transition-colors ${
                        isActive
                          ? "text-orange-600"
                          : "text-slate-400 group-hover:text-slate-600"
                      }`}
                    />
                    <span>{item.label}</span>
                  </div>

                  {item.id === "notifications" && unreadCount > 0 && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-orange-600 text-[10px] font-bold text-white shadow-xs">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom: User Card & Sign Out */}
      <div className="mt-auto pt-5 border-t border-orange-100">
        <div className="flex items-center justify-between rounded-2xl border border-orange-200/70 bg-white/90 p-3.5 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-gradient-to-tr from-orange-500 to-indigo-600 text-xs font-bold text-white shadow-xs">
              {(profile.fullName || profile.username || "U").charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <strong className="block truncate text-xs font-bold text-slate-800">
                {profile.fullName || profile.username}
              </strong>
              <span className="flex items-center gap-1 font-mono text-[11px] text-slate-500 truncate mt-0.5">
                <CodeforcesLogo size="sm" />
                <span>{profile.codeforcesHandle ? `@${profile.codeforcesHandle}` : `@${profile.username}`}</span>
              </span>
            </div>
          </div>

          {/* Sign Out Button */}
          <button
            type="button"
            onClick={onRequestSignOut}
            title="Sign out of account"
            aria-label="Sign out of Lockout"
            className="flex h-8 w-8 flex-none items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* 1. Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex w-64 xl:w-72 flex-col fixed inset-y-0 left-0 z-30 border-r border-orange-200/60 bg-white/80 backdrop-blur-md transition-colors duration-200">
        {sidebarContent}
      </aside>

      {/* 2. Mobile Responsive Slide-Over Drawer */}
      <div
        className={`fixed inset-0 z-50 lg:hidden transition-all duration-300 ${
          mobileOpen ? "visible" : "invisible pointer-events-none"
        }`}
        aria-modal="true"
        role="dialog"
      >
        {/* Backdrop overlay */}
        <div
          onClick={onCloseMobile}
          className={`absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity duration-300 ${
            mobileOpen ? "opacity-100" : "opacity-0"
          }`}
          aria-hidden="true"
        />

        {/* Drawer panel */}
        <div
          className={`absolute inset-y-0 left-0 w-[280px] max-w-[85vw] bg-white border-r border-orange-200 shadow-2xl transition-transform duration-300 ease-out ${
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          {sidebarContent}
        </div>
      </div>
    </>
  );
}
