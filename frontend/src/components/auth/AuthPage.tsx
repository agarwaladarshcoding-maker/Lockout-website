"use client";

import React, { FormEvent, useState } from "react";
import { Center } from "@astryxdesign/core/Center";
import { VStack, HStack } from "@astryxdesign/core/Layout";
import { Card } from "@astryxdesign/core/Card";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Button } from "@astryxdesign/core/Button";
import { Link } from "@astryxdesign/core/Link";
import { Banner } from "@astryxdesign/core/Banner";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@astryxdesign/core/SegmentedControl";
import { AuthMode, UserProfile } from "@/types";
import { api } from "@/lib/api";

interface AuthPageProps {
  initialMode?: AuthMode;
  onSuccess: (profile: UserProfile, requiresVerification: boolean) => void;
}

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
 * Clean, modern authentication page featuring a warm peach background,
 * Astryx Design System Login Card, and focused Sign In & Sign Up flows.
 */
export default function AuthPage({
  initialMode = "signin",
  onSuccess,
}: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);

  // Form states
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // State management
  const [isLoading, setIsLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [wasSubmitted, setWasSubmitted] = useState(false);

  // Field validation errors
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [fullNameError, setFullNameError] = useState<string | null>(null);

  function validateEmail(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) {
      return "Email address is required.";
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmed)) {
      return "Please enter a valid email address (e.g. coder@lockout.com).";
    }
    return null;
  }

  function validatePassword(value: string): string | null {
    if (!value) {
      return "Password is required.";
    }
    if (value.length < 8) {
      return "Password must be at least 8 characters long.";
    }
    if (mode === "signup") {
      const hasLetter = /[a-zA-Z]/.test(value);
      const hasNumber = /[0-9]/.test(value);
      if (!hasLetter || !hasNumber) {
        return "Password must contain at least one letter and one number.";
      }
    }
    return null;
  }

  function validateUsername(value: string): string | null {
    if (mode !== "signup") return null;
    const trimmed = value.trim();
    if (!trimmed) {
      return "Username is required.";
    }
    if (trimmed.length < 3) {
      return "Username must be at least 3 characters.";
    }
    if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
      return "Username can only contain letters, numbers, and underscores.";
    }
    return null;
  }

  function validateFullName(value: string): string | null {
    if (mode !== "signup") return null;
    if (!value.trim()) {
      return "Full name is required.";
    }
    return null;
  }

  function handleEmailChange(val: string) {
    setEmail(val);
    if (wasSubmitted) {
      setEmailError(validateEmail(val));
    }
  }

  function handlePasswordChange(val: string) {
    setPassword(val);
    if (wasSubmitted) {
      setPasswordError(validatePassword(val));
    }
  }

  function handleUsernameChange(val: string) {
    setUsername(val);
    if (wasSubmitted) {
      setUsernameError(validateUsername(val));
    }
  }

  function handleFullNameChange(val: string) {
    setFullName(val);
    if (wasSubmitted) {
      setFullNameError(validateFullName(val));
    }
  }

  function switchMode(newMode: AuthMode) {
    setMode(newMode);
    setEmailError(null);
    setPasswordError(null);
    setUsernameError(null);
    setFullNameError(null);
    setServerError(null);
    setWasSubmitted(false);
  }

  // Handle Sign In Submit
  async function handleSignInSubmit(e?: FormEvent) {
    if (e) e.preventDefault();
    setWasSubmitted(true);
    setServerError(null);

    const emailErr = validateEmail(email);
    const passErr = validatePassword(password);
    setEmailError(emailErr);
    setPasswordError(passErr);

    if (emailErr || passErr) return;

    setIsLoading(true);
    try {
      const res = await api.signIn(email.trim(), password, rememberMe);
      setIsLoading(false);
      const u = res.user;
      const userProfile: UserProfile = {
        username: u.username,
        fullName: u.full_name || u.username,
        email: u.email,
        codeforcesHandle: u.codeforces_handle || "",
      };
      const needsVerification =
        !u.codeforces_handle || u.onboarding_step === "LINK_CODEFORCES";
      onSuccess(userProfile, needsVerification);
    } catch (err: unknown) {
      setIsLoading(false);
      const message = err instanceof Error ? err.message : "Invalid email or password. Please try again.";
      setServerError(message);
    }
  }

  // Handle Sign Up Submit
  async function handleSignUpSubmit(e?: FormEvent) {
    if (e) e.preventDefault();
    setWasSubmitted(true);
    setServerError(null);

    const emailErr = validateEmail(email);
    const passErr = validatePassword(password);
    const userErr = validateUsername(username);
    const nameErr = validateFullName(fullName);

    setEmailError(emailErr);
    setPasswordError(passErr);
    setUsernameError(userErr);
    setFullNameError(nameErr);

    if (emailErr || passErr || userErr || nameErr) return;

    setIsLoading(true);
    try {
      const res = await api.signUp(
        username.trim(),
        fullName.trim(),
        email.trim(),
        password
      );
      setIsLoading(false);
      const u = res.user;
      const userProfile: UserProfile = {
        username: u.username,
        fullName: u.full_name || fullName.trim(),
        email: u.email,
        codeforcesHandle: u.codeforces_handle || "",
      };
      onSuccess(userProfile, true);
    } catch (err: unknown) {
      setIsLoading(false);
      const message =
        err instanceof Error
          ? err.message
          : "Registration failed. An account with this email may already exist.";
      setServerError(message);
    }
  }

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
          maxWidth: 420,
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

        {/* Elevated Astryx Login Card */}
        <Card padding={6} width="100%" elevation="med">
          <VStack gap={4} hAlign="stretch">
            {/* Mode Switcher */}
            <SegmentedControl
              label="Authentication Mode"
              value={mode}
              onChange={(val) => switchMode(val as AuthMode)}
              layout="fill"
            >
              <SegmentedControlItem value="signin" label="Sign In" />
              <SegmentedControlItem value="signup" label="Sign Up" />
            </SegmentedControl>

            {/* Error Notification Banner */}
            {serverError && (
              <Banner
                status="error"
                title="Authentication Notice"
                description={serverError}
                isDismissable
                onDismiss={() => setServerError(null)}
              />
            )}

            {/* SIGN IN FORM */}
            {mode === "signin" && (
              <VStack gap={3} hAlign="stretch">
                <TextInput
                  label="Email Address"
                  type="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={handleEmailChange}
                  onEnter={handleSignInSubmit}
                  size="lg"
                  isRequired
                  autoComplete="email"
                  status={
                    emailError
                      ? { type: "error", message: emailError }
                      : undefined
                  }
                  statusVariant="detached"
                />

                <TextInput
                  label="Password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={password}
                  onChange={handlePasswordChange}
                  onEnter={handleSignInSubmit}
                  size="lg"
                  isRequired
                  autoComplete="current-password"
                  status={
                    passwordError
                      ? { type: "error", message: passwordError }
                      : undefined
                  }
                  statusVariant="detached"
                />

                <HStack hAlign="between" vAlign="center">
                  <HStack gap={2} vAlign="center">
                    <input
                      type="checkbox"
                      id="remember-me-checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                    <label
                      htmlFor="remember-me-checkbox"
                      className="text-xs text-slate-500 cursor-pointer select-none"
                    >
                      Remember me
                    </label>
                  </HStack>
                  <Button
                    label={showPassword ? "Hide password" : "Show password"}
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowPassword((prev) => !prev)}
                  />
                </HStack>

                <Button
                  label="Sign In"
                  variant="primary"
                  size="lg"
                  isLoading={isLoading}
                  onClick={() => handleSignInSubmit()}
                />

                <VStack hAlign="center">
                  <Text type="supporting" color="secondary">
                    Don&apos;t have an account?{" "}
                    <Link
                      href="#"
                      type="supporting"
                      onClick={(e) => {
                        e.preventDefault();
                        switchMode("signup");
                      }}
                    >
                      Sign up
                    </Link>
                  </Text>
                </VStack>
              </VStack>
            )}

            {/* SIGN UP FORM */}
            {mode === "signup" && (
              <VStack gap={3} hAlign="stretch">
                <TextInput
                  label="Username"
                  type="text"
                  placeholder="e.g. tourist_fan"
                  value={username}
                  onChange={handleUsernameChange}
                  onEnter={handleSignUpSubmit}
                  size="lg"
                  isRequired
                  autoComplete="username"
                  status={
                    usernameError
                      ? { type: "error", message: usernameError }
                      : undefined
                  }
                  statusVariant="detached"
                />

                <TextInput
                  label="Full Name"
                  type="text"
                  placeholder="e.g. Gennady Korotkevich"
                  value={fullName}
                  onChange={handleFullNameChange}
                  onEnter={handleSignUpSubmit}
                  size="lg"
                  isRequired
                  autoComplete="name"
                  status={
                    fullNameError
                      ? { type: "error", message: fullNameError }
                      : undefined
                  }
                  statusVariant="detached"
                />

                <TextInput
                  label="Email Address"
                  type="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={handleEmailChange}
                  onEnter={handleSignUpSubmit}
                  size="lg"
                  isRequired
                  autoComplete="email"
                  status={
                    emailError
                      ? { type: "error", message: emailError }
                      : undefined
                  }
                  statusVariant="detached"
                />

                <TextInput
                  label="Password"
                  type={showPassword ? "text" : "password"}
                  placeholder="At least 8 chars (letters & numbers)"
                  value={password}
                  onChange={handlePasswordChange}
                  onEnter={handleSignUpSubmit}
                  size="lg"
                  isRequired
                  autoComplete="new-password"
                  status={
                    passwordError
                      ? { type: "error", message: passwordError }
                      : undefined
                  }
                  statusVariant="detached"
                />

                <HStack hAlign="end">
                  <Button
                    label={showPassword ? "Hide password" : "Show password"}
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowPassword((prev) => !prev)}
                  />
                </HStack>

                <Button
                  label="Create Account"
                  variant="primary"
                  size="lg"
                  isLoading={isLoading}
                  onClick={() => handleSignUpSubmit()}
                />

                <VStack hAlign="center">
                  <Text type="supporting" color="secondary">
                    Already have an account?{" "}
                    <Link
                      href="#"
                      type="supporting"
                      onClick={(e) => {
                        e.preventDefault();
                        switchMode("signin");
                      }}
                    >
                      Sign in
                    </Link>
                  </Text>
                </VStack>
              </VStack>
            )}
          </VStack>
        </Card>

        {/* Legal Terms & Fair Play Rules */}
        <VStack hAlign="center" width="100%">
          <Text type="supporting" color="secondary" justify="center">
            By clicking continue, you agree to our{" "}
            <Link href="#" type="supporting">
              Terms of Service
            </Link>{" "}
            and{" "}
            <Link href="#" type="supporting">
              Fair Play Rules
            </Link>
            .
          </Text>
        </VStack>
      </VStack>
    </Center>
  );
}
