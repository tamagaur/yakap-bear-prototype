"use client";

import { HeartHandshake, Home, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useState } from "react";
import { DemoBar } from "@/components/shared/demo-bar";
import { Logo } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Notice } from "@/components/ui/notice";
import { Tabs } from "@/components/ui/tabs";
import { apiFetch, errorMessage } from "@/lib/api-client";
import { DEMO_PASSWORD } from "@/lib/contracts/demo";

function FamilyAuthForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const destination = () => {
    const next = params.get("next");
    return next && next.startsWith("/family") && next !== "/family/login" ? next : "/family";
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") {
        await apiFetch("/api/auth/login", { json: { email, password, area: "family" } });
      } else {
        await apiFetch("/api/auth/signup", { json: { name, email, password } });
      }
      router.replace(destination());
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const quickDemo = async (demoEmail: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/auth/login", { json: { email: demoEmail, password: DEMO_PASSWORD, area: "family" } });
      router.replace(destination());
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Tabs
        label="Family sign in or create account"
        idPrefix="family-auth"
        value={mode}
        onChange={(m) => {
          setMode(m);
          setError(null);
        }}
        tabs={[
          { id: "login", label: "Sign in" },
          { id: "signup", label: "Create account" },
        ]}
      />

      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <Notice tone="error">{error}</Notice>}
        {mode === "signup" && (
          <Field label="Your full name" htmlFor="family-name" required>
            <Input
              id="family-name"
              placeholder="e.g., Marco Santos"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </Field>
        )}
        <Field label="Email" htmlFor="family-email" required>
          <Input
            id="family-email"
            type="email"
            autoComplete="username"
            placeholder="ana@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>
        <Field
          label="Password"
          htmlFor="family-password"
          hint={mode === "signup" ? "Use at least 8 characters" : undefined}
          required
        >
          <Input
            id="family-password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <Button
          type="submit"
          size="lg"
          variant="teal"
          className="w-full"
          loading={busy}
          icon={mode === "login" ? <LogIn className="size-4" aria-hidden /> : <UserPlus className="size-4" aria-hidden />}
          disabled={!email || !password || (mode === "signup" && name.trim().length < 2)}
        >
          {mode === "login" ? "Sign in to Family app" : "Create family account"}
        </Button>
      </form>

      <div className="rounded-2xl bg-cream-100 p-4 text-sm">
        <p className="font-bold text-cocoa-800">1-click demo caregiver</p>
        <p className="mt-0.5 text-xs text-cocoa-600">Sign straight in as Ana Santos to manage Lola Rosa&apos;s Yakap Bear.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" loading={busy} onClick={() => quickDemo("family@yakap.demo")}>
            Ana Santos · daughter of Lola Rosa
          </Button>
        </div>
        <p className="mt-2 text-xs text-cocoa-500">Demo password: {DEMO_PASSWORD}</p>
      </div>
    </div>
  );
}

export default function FamilyLoginPage() {
  return (
    <div className="min-h-dvh">
      <DemoBar />
      <div className="mx-auto grid min-h-[calc(100dvh-28px)] max-w-5xl items-center gap-10 px-4 py-10 md:grid-cols-2">
        <div className="hidden md:block">
          <Logo subtitle="Family companion app" />
          <h1 className="mt-8 text-4xl font-black leading-tight text-cocoa-900">
            Your voice on their bear, peace of mind at home.
          </h1>
          <p className="mt-4 text-lg font-semibold text-cocoa-700">
            Record warm dose reminders, see missed-dose alerts and simulated SMS texts, pause for travel, and manage
            clinician consent in one place.
          </p>
          <div className="mt-6 space-y-3 text-sm font-semibold text-cocoa-600">
            <p className="flex items-start gap-2">
              <HeartHandshake className="mt-0.5 size-4 shrink-0 text-teal" aria-hidden />
              The bear plays your voice over Wi-Fi, logs each paw hold, and alerts caregivers only if a dose is missed.
            </p>
            <p className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-taken" aria-hidden />
              No clinician sees anything unless you sign written consent — and you can revoke access in one tap.
            </p>
          </div>
          <div className="mt-7">
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-bold text-cocoa-700 hover:text-cocoa">
              <Home className="size-4" aria-hidden /> Back to Yakap Launcher
            </Link>
          </div>
        </div>

        <div className="rounded-3xl bg-white p-6 shadow-lift ring-1 ring-cocoa-200 sm:p-8">
          <div className="mb-4 flex items-center justify-between md:hidden">
            <Logo subtitle="Family app" />
            <Link href="/" className="text-xs font-bold text-muted hover:text-cocoa">
              Launcher
            </Link>
          </div>
          <h2 className="text-2xl font-black text-cocoa">Family app sign-in</h2>
          <p className="mb-5 mt-1 text-sm text-cocoa-600">Caregiver portal · demo environment</p>
          <Suspense>
            <FamilyAuthForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
