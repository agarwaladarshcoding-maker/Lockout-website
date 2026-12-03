"use client";

import React from "react";
import { Check, Inbox, Swords } from "lucide-react";
import { IncomingChallengeData } from "@/types";

interface NotificationsViewProps {
  incomingChallenge?: IncomingChallengeData | null;
  isAccepting?: boolean;
  onAcceptChallenge?: () => void;
  onDeclineChallenge?: () => void;
}

/**
 * NotificationsView Component
 * Displays live incoming 1v1 duel challenges synced with Dashboard polling.
 */
export default function NotificationsView({
  incomingChallenge = null,
  isAccepting = false,
  onAcceptChallenge,
  onDeclineChallenge,
}: NotificationsViewProps) {
  const unreadCount = incomingChallenge ? 1 : 0;

  return (
    <div className="max-w-3xl space-y-6">
      {/* Header card */}
      <div className="flex items-center justify-between rounded-2xl border border-orange-200/70 bg-white p-6 shadow-xs">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {unreadCount > 0 ? `${unreadCount} Active Challenge` : "Notifications"}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Incoming match invites and real-time duel alerts
          </p>
        </div>
      </div>

      {/* Notifications List / Clean Empty State */}
      <div className="rounded-2xl border border-orange-200/70 bg-white shadow-xs overflow-hidden">
        {!incomingChallenge ? (
          <div className="p-12 text-center flex flex-col items-center justify-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 border border-orange-200/80 text-orange-500 mb-3 shadow-xs">
              <Inbox className="h-7 w-7" />
            </div>
            <h3 className="text-base font-bold text-slate-800">
              No active notifications
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm text-center leading-relaxed">
              When an opponent challenges you to a 1v1 lockout match, it will appear right here so you can accept or decline.
            </p>
          </div>
        ) : (
          <article className="relative p-6 bg-orange-50/40">
            <span
              className="absolute left-0 top-1/2 -translate-y-1/2 h-8 w-1 rounded-r-full bg-orange-600"
              aria-hidden="true"
            />

            <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 flex-none items-center justify-center rounded-xl border bg-orange-50 border-orange-200 text-orange-600">
                <Swords className="h-4.5 w-4.5" />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm font-semibold text-slate-900">
                    1v1 Challenge from @{incomingChallenge.challenger_username}
                  </strong>
                  <span className="font-mono text-[11px] text-orange-600 font-semibold flex-none">
                    Pending
                  </span>
                </div>

                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  {incomingChallenge.num_problems} problems starting at{" "}
                  <strong className="font-mono">{incomingChallenge.start_score}</strong> rating ·{" "}
                  {incomingChallenge.match_duration} minutes ·{" "}
                  {incomingChallenge.tiebreaker ? "Sudden Death Tiebreaker" : "Draw Allowed"}.
                </p>

                <div className="mt-3 flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isAccepting}
                    onClick={onAcceptChallenge}
                    className="flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-orange-600/20 hover:bg-orange-700 transition cursor-pointer disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{isAccepting ? "Starting..." : "Accept Match"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isAccepting}
                    onClick={onDeclineChallenge}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition cursor-pointer disabled:opacity-50"
                  >
                    Decline
                  </button>
                </div>
              </div>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
