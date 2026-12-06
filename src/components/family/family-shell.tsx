"use client";

import clsx from "clsx";
import {
  BatteryLow,
  Bell,
  History,
  Home,
  LogOut,
  Mic,
  Plus,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import useSWR from "swr";
import { FamilyProvider } from "@/components/family/family-context";
import { DemoBar } from "@/components/shared/demo-bar";
import { BearMark, Logo } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { Notice } from "@/components/ui/notice";
import { SkeletonPage } from "@/components/ui/spinner";
import { Pill } from "@/components/ui/status-pill";
import { useFamilyPatients, useFamilyUser } from "@/hooks/use-family-user";
import { apiFetch, errorMessage, fetcher } from "@/lib/api-client";
import type { AlertListDTO } from "@/lib/contracts/alerts";
import type { PatientDTO } from "@/lib/contracts/patients";

const NAV = [
  { href: "/family", label: "Today & Voice", short: "Today", icon: Mic, exact: true },
  { href: "/family/history", label: "Dose history", short: "History", icon: History, exact: false },
  { href: "/family/alerts", label: "Alerts & SMS", short: "Alerts", icon: Bell, exact: false },
  { href: "/family/settings", label: "Consent & Plan", short: "Settings", icon: ShieldCheck, exact: false },
];

const ACTIVE_PATIENT_KEY = "yakap.family.patient";

function FirstPatientSetup({ onCreated }: { onCreated: (id: string) => Promise<void> }) {
  const [fullName, setFullName] = useState("");
  const [nickname, setNickname] = useState("");
  const [relationship, setRelationship] = useState("Daughter");
  const [birthYear, setBirthYear] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const parsedYear = birthYear.trim() ? Number(birthYear.trim()) : null;
      const res = await apiFetch<{ patient: PatientDTO }>("/api/patients", {
        json: {
          fullName: fullName.trim(),
          nickname: nickname.trim(),
          birthYear: Number.isFinite(parsedYear) ? parsedYear : null,
          relationship: relationship.trim(),
          contacts: [],
        },
      });
      await onCreated(res.patient.id);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Card className="mx-auto max-w-lg p-6">
      <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-teal">
        <Sparkles className="size-4" aria-hidden /> First-time setup
      </div>
      <h1 className="mt-2 font-display text-2xl font-black text-cocoa">Set up your loved one&apos;s bear</h1>
      <p className="mt-1 text-sm text-muted">
        Every new family profile automatically pairs a virtual Yakap Bear with a 6-month included Family Plan.
      </p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Loved one's full name" htmlFor="setup-full-name" required>
          <Input
            id="setup-full-name"
            placeholder="e.g., Rosario Santos"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="What should the bear call them?" htmlFor="setup-nickname" required>
            <Input
              id="setup-nickname"
              placeholder="e.g., Lola Rosa"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              required
            />
          </Field>
          <Field label="Your relationship" htmlFor="setup-rel" required>
            <Input
              id="setup-rel"
              placeholder="e.g., Daughter"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              required
            />
          </Field>
        </div>
        <Field label="Birth year (optional)" htmlFor="setup-year" hint="Adults only (1900–2010)">
          <Input
            id="setup-year"
            type="number"
            min={1900}
            max={2010}
            placeholder="1952"
            value={birthYear}
            onChange={(e) => setBirthYear(e.target.value)}
          />
        </Field>
        <Button type="submit" variant="teal" loading={busy} icon={<Plus className="size-4" aria-hidden />} className="w-full">
          Create profile &amp; pair bear
        </Button>
      </form>
    </Card>
  );
}

/** Mobile-first shell for the Family caregiver app. */
export function FamilyShell({ children }: { children: ReactNode }) {
  const { user, loaded: userLoaded, error: userError } = useFamilyUser();
  const { patients, loaded: patientsLoaded, error: patientsError, mutate: refreshPatients } = useFamilyPatients(!!user);
  const router = useRouter();
  const pathname = usePathname();
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return localStorage.getItem(ACTIVE_PATIENT_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!userLoaded || user) return;
    apiFetch("/api/auth/logout?area=family", { method: "POST" })
      .catch(() => undefined)
      .finally(() =>
        router.replace(pathname === "/family" ? "/family/login" : `/family/login?next=${encodeURIComponent(pathname)}`),
      );
  }, [userLoaded, user, router, pathname]);

  const activePatient =
    patients.find((p) => p.id === selectedId) ?? patients[0] ?? null;

  const setPatientId = (id: string) => {
    setSelectedId(id);
    try {
      localStorage.setItem(ACTIVE_PATIENT_KEY, id);
    } catch {
      // ignore storage failure
    }
  };

  const { data: alertList } = useSWR<AlertListDTO>(
    activePatient ? `/api/patients/${activePatient.id}/alerts` : null,
    fetcher,
    { refreshInterval: 10_000, revalidateOnFocus: true },
  );
  const openAlerts = alertList?.unacknowledged ?? 0;

  const logout = async () => {
    await apiFetch("/api/auth/logout?area=family", { method: "POST" }).catch(() => undefined);
    router.replace("/family/login");
  };

  const device = activePatient?.device ?? null;

  return (
    <div className="min-h-dvh bg-cream pb-24 md:pb-8">
      <DemoBar />
      <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <Logo href="/family" subtitle="Family app" />
            <nav className="hidden items-center gap-1 md:flex" aria-label="Family">
              {NAV.map((n) => {
                const active = n.exact ? pathname === n.href : pathname === n.href || pathname.startsWith(`${n.href}/`);
                return (
                  <Link
                    key={n.href}
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className={clsx(
                      "inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold transition-colors",
                      active ? "bg-cocoa text-paper shadow-card" : "text-cocoa-700 hover:bg-cream hover:text-cocoa",
                    )}
                  >
                    <n.icon className="size-4" aria-hidden />
                    <span>{n.label}</span>
                    {n.href === "/family/alerts" && openAlerts > 0 && (
                      <span className="rounded-full bg-missed px-1.5 py-0.5 text-[11px] leading-none font-extrabold text-white tabular">
                        {openAlerts}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {patients.length > 1 && activePatient && (
              <Select
                aria-label="Choose loved one"
                value={activePatient.id}
                onChange={(e) => setPatientId(e.target.value)}
                className="min-h-9 w-auto py-1 text-sm font-bold"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nickname}
                  </option>
                ))}
              </Select>
            )}
            <Link
              href="/bear"
              className="hidden items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-bold text-cocoa hover:bg-cream sm:inline-flex"
            >
              <BearMark className="size-4" /> Bear view
            </Link>
            <Link
              href="/"
              className="inline-flex size-9 items-center justify-center rounded-xl border border-line bg-white text-cocoa-700 hover:bg-cream sm:w-auto sm:gap-1.5 sm:px-3"
              aria-label="Back to launcher"
            >
              <Home className="size-4" aria-hidden />
              <span className="hidden text-xs font-bold sm:inline">Launcher</span>
            </Link>
            <button
              type="button"
              onClick={logout}
              className="inline-flex size-9 items-center justify-center rounded-xl border border-line bg-white text-cocoa-700 hover:bg-cream sm:w-auto sm:gap-1.5 sm:px-3"
              aria-label="Sign out"
            >
              <LogOut className="size-4" aria-hidden />
              <span className="hidden text-xs font-bold sm:inline">Sign out</span>
            </button>
          </div>
        </div>

        {activePatient && (
          <div className="border-t border-line/70 bg-cream/70">
            <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-cocoa">{activePatient.fullName}</span>
                <span className="text-muted">
                  ({activePatient.nickname}
                  {activePatient.relationship ? ` · your ${activePatient.relationship.toLowerCase()}` : ""})
                </span>
                {activePatient.awayNow && (
                  <Pill tone="away" compact>
                    Away mode active
                  </Pill>
                )}
              </div>
              {device && (
                <div className="flex flex-wrap items-center gap-2">
                  <Pill
                    tone={device.online ? "online" : "offline"}
                    compact
                    icon={device.online ? <Wifi className="size-3" aria-hidden /> : <WifiOff className="size-3" aria-hidden />}
                  >
                    {device.id} · {device.online ? "Online" : "Offline"}
                  </Pill>
                  <Pill
                    tone={device.lowBattery ? "warning" : "neutral"}
                    compact
                    icon={device.lowBattery ? <BatteryLow className="size-3" aria-hidden /> : undefined}
                  >
                    Battery {device.batteryPct}%
                  </Pill>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {userError || patientsError ? (
          <div className="py-16 text-center text-sm font-semibold text-missed-ink">
            Can&apos;t reach the Yakap API. Is the Rust server running?
          </div>
        ) : !user || !patientsLoaded ? (
          <SkeletonPage label="Loading your family care circle…" />
        ) : !activePatient ? (
          <FirstPatientSetup
            onCreated={async (id) => {
              setPatientId(id);
              await refreshPatients();
            }}
          />
        ) : (
          <FamilyProvider
            value={{
              user,
              patients,
              patient: activePatient,
              setPatientId,
              openAlerts,
              refreshPatients,
            }}
          >
            {children}
          </FamilyProvider>
        )}
      </main>

      {/* Bottom mobile navigation */}
      <nav
        aria-label="Mobile family navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4">
          {NAV.map((n) => {
            const active = n.exact ? pathname === n.href : pathname === n.href || pathname.startsWith(`${n.href}/`);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-bold transition-colors",
                  active ? "text-teal" : "text-muted hover:text-cocoa",
                )}
              >
                <span className="relative">
                  <n.icon className="size-5" aria-hidden />
                  {n.href === "/family/alerts" && openAlerts > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 rounded-full bg-missed px-1.5 py-0.5 text-[10px] leading-none font-extrabold text-white tabular">
                      {openAlerts}
                    </span>
                  )}
                </span>
                <span>{n.short}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
