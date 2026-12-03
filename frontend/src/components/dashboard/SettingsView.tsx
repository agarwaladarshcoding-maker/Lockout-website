"use client";

import React, { FormEvent, useState } from "react";
import { AlertCircle, Check, CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { UserProfile } from "@/types";
import { api } from "@/lib/api";
import CodeforcesLogo from "../common/CodeforcesLogo";

interface SettingsViewProps {
  profile: UserProfile;
  onUpdateProfile: (updated: UserProfile) => void;
}

/**
 * SettingsView Component
 * Manages user profile attributes and verified Codeforces linkage
 * with clean, generous padding and warm peach palette.
 */
export default function SettingsView({
  profile,
  onUpdateProfile,
}: SettingsViewProps) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [username] = useState(profile.username);
  const [email, setEmail] = useState(profile.email);
  const [saved, setSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setIsSaving(true);
    setErrorMsg(null);

    try {
      const res = await api.updateProfile(fullName.trim(), email.trim());
      setIsSaving(false);
      setSaved(true);
      onUpdateProfile({
        ...profile,
        fullName: res.user?.full_name || fullName.trim(),
        email: res.user?.email || email.trim(),
      });
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setIsSaving(false);
      const msg = err instanceof Error ? err.message : "Failed to update profile";
      setErrorMsg(msg);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      {/* Profile Settings Card */}
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-orange-200/70 bg-white shadow-xs overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-orange-100 p-6 sm:p-8 bg-orange-50/40">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Profile Settings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage your personal credentials and linked Codeforces profile
            </p>
          </div>

          <div className="flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs text-emerald-700 font-medium">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            <span>Verified</span>
          </div>
        </div>

        {/* Profile Card Banner */}
        <div className="p-6 sm:p-8 border-b border-orange-100 flex items-center gap-4">
          <div className="flex h-16 w-16 flex-none items-center justify-center rounded-2xl bg-gradient-to-tr from-orange-500 via-rose-500 to-indigo-600 text-2xl font-black text-white shadow-md shadow-orange-500/20">
            {(fullName || username || "U").charAt(0).toUpperCase()}
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {fullName || username || "Competitor"}
            </h3>
            <p className="text-xs font-mono text-slate-500 mt-0.5">@{username || "username"}</p>
          </div>
        </div>

        {/* Form Inputs Grid */}
        <div className="p-6 sm:p-8 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="settings-fullname" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Full Name
              </label>
              <input
                id="settings-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              />
            </div>

            <div>
              <label htmlFor="settings-username" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Username
              </label>
              <input
                id="settings-username"
                type="text"
                readOnly
                disabled
                value={username}
                className="w-full rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5 text-sm text-slate-500 font-mono cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label htmlFor="settings-email" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
              Email Address
            </label>
            <input
              id="settings-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
            />
          </div>

          {/* Connected Codeforces Handle */}
          <div>
            <label htmlFor="settings-cf" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
              Linked Codeforces Handle
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 flex items-center gap-1.5">
                <CodeforcesLogo size="sm" />
              </span>
              <input
                id="settings-cf"
                type="text"
                readOnly
                value={profile.codeforcesHandle}
                className="w-full rounded-xl border border-orange-200/80 bg-orange-50/40 pl-11 pr-32 py-2.5 text-sm font-mono text-slate-700 select-all"
              />
              <div className="absolute right-3 flex items-center gap-2">
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  Linked
                </span>
                <a
                  href={`https://codeforces.com/profile/${profile.codeforcesHandle}`}
                  target="_blank"
                  rel="noreferrer"
                  title="View profile on Codeforces"
                  className="text-slate-400 hover:text-slate-800 transition"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="mx-6 sm:mx-8 mb-4 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-none" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Save Bar */}
        <div className="p-6 sm:p-8 bg-orange-50/30 flex items-center justify-end border-t border-orange-100">
          <button
            type="submit"
            disabled={isSaving}
            className={`flex items-center gap-2 rounded-xl py-2.5 px-6 text-sm font-semibold text-white shadow-md transition-all duration-200 cursor-pointer disabled:opacity-50 ${
              saved
                ? "bg-emerald-600 shadow-emerald-600/20"
                : "bg-orange-600 hover:bg-orange-700 shadow-orange-600/20 active:scale-95"
            }`}
          >
            {saved ? (
              <>
                <Check className="h-4 w-4" />
                <span>Changes Saved ✓</span>
              </>
            ) : isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <span>Save Changes</span>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
