"use client";

import React, { FormEvent, useEffect, useState } from "react";
import { Center } from "@astryxdesign/core/Center";
import { VStack, HStack } from "@astryxdesign/core/Layout";
import { Card } from "@astryxdesign/core/Card";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Badge } from "@astryxdesign/core/Badge";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldCheck,
  Code2,
} from "lucide-react";
import CodeforcesLogo from "../common/CodeforcesLogo";
import { VerificationPhase } from "@/types";
import { api } from "@/lib/api";

interface CodeforcesVerificationProps {
  initialPhase?: VerificationPhase;
  defaultHandle?: string;
  onBack: () => void;
  onComplete: (handle: string) => void;
}

const PROBLEM_1A_URL = "https://codeforces.com/problemset/problem/1/A";

const LockoutEmblem = () => (
  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-tr from-orange-500 via-rose-500 to-indigo-600 shadow-md shadow-orange-500/20 text-white">
    <svg
      className="h-6 w-6"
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
);

/**
 * CodeforcesVerification Component
 * Multi-stage verification allowing CP athletes to link their profile
 * Redesigned using Astryx Design System with warm peach palette and clear elevated card.
 */
export default function CodeforcesVerification({
  initialPhase = "handle",
  defaultHandle = "",
  onBack,
  onComplete,
}: CodeforcesVerificationProps) {
  const [phase, setPhase] = useState<VerificationPhase>(initialPhase);
  const [handle, setHandle] = useState(defaultHandle || "");
  const [secondsLeft, setSecondsLeft] = useState(300); // 5 minutes
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Countdown timer for challenge phase
  useEffect(() => {
    if (phase !== "challenge" || secondsLeft <= 0) return;

    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => window.clearInterval(interval);
  }, [phase, secondsLeft]);

  async function submitHandle() {
    if (!handle.trim()) return;
    setErrorMsg(null);
    setIsVerifying(true);
    try {
      const res = await api.startCFVerification(handle.trim());
      setIsVerifying(false);
      setSecondsLeft(res.expires_in_seconds || 300);
      setPhase("challenge");
    } catch (err: unknown) {
      setIsVerifying(false);
      const msg = err instanceof Error ? err.message : "Failed to start verification.";
      setErrorMsg(msg);
    }
  }

  function handleHandleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    submitHandle();
  }

  async function handleCheckSubmission() {
    setIsVerifying(true);
    setErrorMsg(null);
    try {
      await api.verifyCF();
      setIsVerifying(false);
      setPhase("success");
    } catch (err: unknown) {
      setIsVerifying(false);
      const msg =
        err instanceof Error
          ? err.message
          : "Verification check failed. Please submit a compilation error to 1A and try again.";
      setErrorMsg(msg);
    }
  }

  async function handleDirectLink() {
    if (!handle.trim()) return;
    setIsVerifying(true);
    setErrorMsg(null);
    try {
      await api.directLinkCF(handle.trim());
      setIsVerifying(false);
      setPhase("success");
    } catch (err: unknown) {
      setIsVerifying(false);
      const msg = err instanceof Error ? err.message : "Failed to link handle.";
      setErrorMsg(msg);
    }
  }

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, "0");
  const isEnding = secondsLeft < 60;

  return (
    <Center
      axis="both"
      padding={4}
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(circle at 50% 18%, #fed7aa 0%, #ffedd5 35%, #fff7ed 70%, #fef4ea 100%)",
      }}
    >
      <VStack
        gap={4}
        hAlign="center"
        style={{
          width: "100%",
          maxWidth: 480,
        }}
      >
        {/* Brand Header */}
        <VStack gap={2} hAlign="center">
          <LockoutEmblem />
          <Heading level={2} justify="center">
            Lockout
          </Heading>
          <Text type="body" color="secondary" size="sm" justify="center">
            1v1 Competitive Programming Battles
          </Text>
        </VStack>

        {/* Elevated Astryx Card */}
        <Card padding={6} width="100%" elevation="med">
          <VStack gap={4} hAlign="stretch">
            {/* Card Header Status Row */}
            <HStack
              hAlign="between"
              vAlign="center"
              style={{
                width: "100%",
                borderBottom: "1px solid #f1f5f9",
                paddingBottom: 16,
              }}
            >
              <HStack gap={2} vAlign="center">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-orange-600 border border-orange-200/80">
                  <Code2 className="h-4 w-4" />
                </div>
                <Text type="label" weight="bold" color="primary">
                  LOCKOUT VERIFICATION
                </Text>
              </HStack>

              <Badge
                variant="neutral"
                label={
                  phase === "handle"
                    ? "Step 1 of 2"
                    : phase === "success"
                      ? "Completed"
                      : "Step 2 of 2"
                }
              />
            </HStack>

            {/* STAGE 1: Handle Input */}
            {phase === "handle" && (
              <VStack gap={4} hAlign="stretch">
                <VStack gap={2} hAlign="center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50/80 border border-amber-200/60 shadow-sm mx-auto">
                    <CodeforcesLogo size="lg" />
                  </div>

                  <Text
                    type="label"
                    weight="bold"
                    style={{
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: "#ea580c",
                    }}
                  >
                    Identity Linking
                  </Text>

                  <Heading level={3} justify="center">
                    Connect Codeforces
                  </Heading>

                  <Text
                    type="body"
                    color="secondary"
                    size="sm"
                    justify="center"
                    style={{ textAlign: "center", maxWidth: 380 }}
                  >
                    Connect your competitive programming profile so Lockout can verify your rating
                    and automatically register your 1v1 match submissions.
                  </Text>
                </VStack>

                <form onSubmit={handleHandleSubmit} className="w-full">
                  <VStack gap={3} hAlign="stretch">
                    <TextInput
                      label="Codeforces Handle"
                      type="text"
                      placeholder="tourist"
                      value={handle}
                      onChange={(val) => {
                        setHandle(val.replace(/^@+/, "").trim());
                        if (errorMsg) setErrorMsg(null);
                      }}
                      onEnter={() => submitHandle()}
                      size="lg"
                      isRequired
                      description="Enter your public Codeforces handle (without @)"
                      status={
                        errorMsg
                          ? { type: "error", message: errorMsg }
                          : undefined
                      }
                      statusVariant="detached"
                    />

                    <div style={{ marginTop: 8 }}>
                      <Button
                        label="Continue to Verification"
                        variant="primary"
                        size="lg"
                        width="100%"
                        isLoading={isVerifying}
                        type="submit"
                        icon={<ArrowRight className="h-4 w-4" />}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleDirectLink}
                      disabled={isVerifying || !handle.trim()}
                      className="w-full text-center py-2 text-xs font-semibold text-orange-700 hover:text-orange-800 bg-orange-50 hover:bg-orange-100 rounded-xl transition cursor-pointer disabled:opacity-50"
                    >
                      Instant Link (Fast Setup)
                    </button>
                  </VStack>
                </form>

                <Center>
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 transition cursor-pointer pt-1"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Back to sign in</span>
                  </button>
                </Center>
              </VStack>
            )}

            {/* STAGE 2: Problem Submission Challenge */}
            {(phase === "challenge" || phase === "checking") && (
              <VStack gap={4} hAlign="stretch">
                <HStack hAlign="between" vAlign="center">
                  <VStack gap={0.5}>
                    <Text
                      type="label"
                      weight="bold"
                      style={{
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: "#ea580c",
                      }}
                    >
                      Proof of Ownership
                    </Text>
                    <Heading level={3}>
                      Prove{" "}
                      <span className="font-mono text-orange-600 font-bold">
                        @{handle}
                      </span>{" "}
                      is yours
                    </Heading>
                  </VStack>

                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-mono font-bold shadow-xs ${
                      isEnding
                        ? "bg-rose-50 border-rose-200 text-rose-600 animate-pulse"
                        : "bg-orange-50 border-orange-200 text-orange-700"
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      {minutes}:{seconds}
                    </span>
                  </div>
                </HStack>

                <Banner
                  status="info"
                  title="Action Required"
                  description={
                    <span>
                      Submit <strong>any code that produces a Compilation Error</strong> to the Codeforces problem below within the timer window. Then return here and click <strong>&quot;Verify Submission&quot;</strong>.
                    </span>
                  }
                />

                {/* Target Problem Card */}
                <a
                  href={PROBLEM_1A_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="group block rounded-xl border border-slate-200 bg-white p-4 transition-all duration-200 hover:border-orange-300 hover:shadow-md hover:bg-orange-50/20 cursor-pointer"
                >
                  <HStack hAlign="between" vAlign="center">
                    <HStack gap={3} vAlign="center">
                      <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-orange-50 border border-orange-200/70 flex-none group-hover:scale-105 transition-transform">
                        <CodeforcesLogo size="md" />
                      </div>
                      <VStack gap={0.5}>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Target Codeforces Problem
                        </span>
                        <strong className="text-sm font-bold text-slate-900 group-hover:text-orange-600 transition">
                          1A — Theatre Square
                        </strong>
                        <span className="text-[11px] text-slate-500 font-mono">
                          Difficulty: 1000 · Math
                        </span>
                      </VStack>
                    </HStack>

                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 group-hover:bg-orange-500 group-hover:text-white transition">
                      <ExternalLink className="h-4 w-4" />
                    </div>
                  </HStack>
                </a>

                {errorMsg && (
                  <Banner
                    status="error"
                    title="Verification Notice"
                    description={errorMsg}
                    isDismissable
                    onDismiss={() => setErrorMsg(null)}
                  />
                )}

                <HStack gap={3} hAlign="between" vAlign="center">
                  <div style={{ flex: 1 }}>
                    <Button
                      label={
                        isVerifying
                          ? "Checking Codeforces API..."
                          : "I've Submitted — Verify Now"
                      }
                      variant="primary"
                      size="lg"
                      width="100%"
                      isLoading={isVerifying}
                      onClick={handleCheckSubmission}
                      icon={<ShieldCheck className="h-4 w-4" />}
                    />
                  </div>
                  <Button
                    label="Change Handle"
                    variant="secondary"
                    size="lg"
                    isDisabled={isVerifying}
                    onClick={() => {
                      setErrorMsg(null);
                      setPhase("handle");
                    }}
                  />
                </HStack>

                <button
                  type="button"
                  onClick={handleDirectLink}
                  disabled={isVerifying}
                  className="w-full text-center py-2 text-xs font-semibold text-orange-700 hover:text-orange-800 bg-orange-50 hover:bg-orange-100 rounded-xl transition cursor-pointer disabled:opacity-50"
                >
                  Skip Check &amp; Verify Directly
                </button>

                <Text type="supporting" color="secondary" size="xsm" justify="center">
                  Lockout verifies the latest public submission timestamp under @{handle}.
                </Text>
              </VStack>
            )}

            {/* STAGE 3: Success Confirmation */}
            {phase === "success" && (
              <VStack gap={4} hAlign="stretch">
                <VStack gap={2} hAlign="center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 shadow-sm mx-auto">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>

                  <Text
                    type="label"
                    weight="bold"
                    style={{
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: "#16a34a",
                    }}
                  >
                    Verification Successful
                  </Text>

                  <Heading level={2} justify="center">
                    You&apos;re All Set!
                  </Heading>

                  <Text
                    type="body"
                    color="secondary"
                    size="sm"
                    justify="center"
                    style={{ textAlign: "center" }}
                  >
                    <strong className="font-mono text-slate-900">@{handle}</strong> is officially verified and linked to your Lockout account.
                  </Text>
                </VStack>

                <Banner
                  status="success"
                  title="Profile Linked"
                  description="Your Codeforces statistics and 1v1 match results will now track automatically."
                />

                <Button
                  label="Enter Lockout Arena"
                  variant="primary"
                  size="lg"
                  width="100%"
                  onClick={() => onComplete(handle)}
                  icon={<ArrowRight className="h-4 w-4" />}
                />
              </VStack>
            )}
          </VStack>
        </Card>
      </VStack>
    </Center>
  );
}
