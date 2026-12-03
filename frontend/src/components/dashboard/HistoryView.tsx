"use client";

import React, { useEffect, useState } from "react";
import { Download, History, Loader2, Search } from "lucide-react";
import { MatchHistoryItem } from "@/types";
import { api } from "@/lib/api";
import CodeforcesLogo from "../common/CodeforcesLogo";

/**
 * HistoryView Component
 * Displays competitor match records with responsive desktop table and
 * mobile card layout, rating indicators, and CSV export with clean empty state.
 */
export default function HistoryView() {
  const [searchTerm, setSearchTerm] = useState("");
  const [matches, setMatches] = useState<MatchHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    api
      .getMatchHistory()
      .then((res) => {
        if (mounted && res?.matches) {
          setMatches(res.matches);
        }
      })
      .catch((err) => {
        console.error("Failed to fetch match history:", err);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const filtered = matches.filter(
    (m) =>
      m.opponent.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.format.toLowerCase().includes(searchTerm.toLowerCase())
  );

  function exportCSV() {
    if (matches.length === 0) return;
    const csvContent =
      "data:text/csv;charset=utf-8," +
      ["Opponent,Format,Result,Rating Change,Date"]
        .concat(matches.map((m) => `${m.opponent},"${m.format}",${m.result},${m.ratingChange},"${m.date}"`))
        .join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "lockout_match_history.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {loading ? (
        <div className="rounded-3xl border border-orange-200/70 bg-white p-16 text-center shadow-xs flex flex-col items-center justify-center">
          <Loader2 className="h-8 w-8 text-orange-600 animate-spin mb-3" />
          <p className="text-xs font-semibold text-slate-600">Loading match records...</p>
        </div>
      ) : matches.length === 0 ? (
        <div className="rounded-3xl border border-orange-200/70 bg-white p-12 sm:p-16 text-center shadow-xs flex flex-col items-center justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-50 border border-orange-200/80 text-orange-600 mb-4 shadow-xs">
            <History className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            No Match History Yet
          </h2>
          <p className="text-sm text-slate-500 mt-1.5 max-w-md text-center leading-relaxed">
            You haven&apos;t participated in any 1v1 lockout matches yet. Create a challenge in the arena to face other competitors and record your match statistics.
          </p>
        </div>
      ) : (
        <>
          {/* Controls Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-orange-200/70 bg-white p-4 shadow-xs">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by opponent or format..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-4 py-2 text-xs text-slate-900 transition focus:bg-white focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
              />
            </div>

            <button
              type="button"
              onClick={exportCSV}
              className="flex items-center justify-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-100 transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>

          {/* Table Container */}
          <div className="rounded-3xl border border-orange-200/70 bg-white shadow-xs overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-orange-100 bg-orange-50/40 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  <th className="py-3.5 px-6">Opponent</th>
                  <th className="py-3.5 px-6">Format</th>
                  <th className="py-3.5 px-6">Result</th>
                  <th className="py-3.5 px-6">Rating</th>
                  <th className="py-3.5 px-6 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-orange-100 font-medium">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-orange-50/30 transition">
                    <td className="py-4 px-6 font-mono font-semibold text-slate-900 flex items-center gap-1.5">
                      <CodeforcesLogo size="sm" />
                      <span>@{item.opponent}</span>
                    </td>
                    <td className="py-4 px-6 text-slate-600">{item.format}</td>
                    <td className="py-4 px-6">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          item.result === "Won"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : item.result === "Lost"
                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                              : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                      >
                        {item.result}
                      </span>
                    </td>
                    <td className="py-4 px-6 font-mono font-bold text-slate-800">
                      {item.ratingChange}
                    </td>
                    <td className="py-4 px-6 text-right text-slate-400 font-mono">
                      {item.date}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
