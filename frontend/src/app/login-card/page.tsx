"use client";

import React from "react";
import { useRouter } from "next/navigation";
import AuthPage from "@/components/auth/AuthPage";
import { UserProfile } from "@/types";

export default function LoginCardRoute() {
  const router = useRouter();

  function handleSuccess(user: UserProfile, requiresVerification: boolean) {
    if (requiresVerification) {
      router.push("/?screen=verification");
    } else {
      router.push("/");
    }
  }

  return <AuthPage onSuccess={handleSuccess} />;
}
