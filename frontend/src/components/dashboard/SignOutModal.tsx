"use client";

import React, { useEffect } from "react";
import { AlertTriangle, LogOut, X } from "lucide-react";

interface SignOutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  userHandle?: string;
}

/**
 * SignOutModal Component
 * Accessible, clean confirmation dialog before ending active Lockout session.
 */
export default function SignOutModal({
  isOpen,
  onClose,
  onConfirm,
  userHandle = "competitor",
}: SignOutModalProps) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "hidden";
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sign-out-title"
      aria-describedby="sign-out-desc"
    >
      {/* Backdrop overlay with blur */}
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog Box */}
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-orange-200/80 bg-white p-6 sm:p-7 shadow-2xl transition-all animate-scale-up">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-orange-50 hover:text-slate-700 transition cursor-pointer"
        >
          <X className="h-4.5 w-4.5" />
        </button>

        {/* Header Icon & Title */}
        <div className="flex items-center gap-3.5 mb-4">
          <div className="flex h-12 w-12 flex-none items-center justify-center rounded-2xl bg-rose-50 border border-rose-200/70 text-rose-600">
            <LogOut className="h-6 w-6" />
          </div>
          <div>
            <h3
              id="sign-out-title"
              className="text-lg font-bold text-slate-900"
            >
              Sign out of Lockout?
            </h3>
            <p className="text-xs text-slate-500 font-mono mt-0.5">@{userHandle}</p>
          </div>
        </div>

        {/* Warning Banner */}
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 mb-4">
          <p className="text-xs font-semibold text-rose-800 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 flex-none" />
            <span>Are you sure you want to end your active session?</span>
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 mt-6">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-md shadow-rose-600/25 hover:bg-rose-500 active:scale-[0.99] transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Yes, Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
