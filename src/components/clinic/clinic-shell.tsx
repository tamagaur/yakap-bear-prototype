"use client";

import clsx from "clsx";
import { ArrowLeftRight, BadgePercent, LayoutDashboard, LogOut, Menu, ScrollText, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { useSWRConfig } from "swr";
import { DemoBar } from "@/components/shared/demo-bar";
import { Logo } from "@/components/shared/logo";
import { SkeletonPage } from "@/components/ui/spinner";
import { useClinicUser } from "@/hooks/use-clinic-user";
import { useSimClock } from "@/hooks/use-sim-clock";
import { apiFetch } from "@/lib/api-client";
import { DEMO_PASSWORD } from "@/lib/contracts/demo";

const NAV: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
  clinicianOnly?: boolean;
  exact: boolean;
}[] = [
  { href: "/clinic", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/clinic/patients", label: "Patients", icon: Users, clinicianOnly: true, exact: false },
  { href: "/clinic/audit", label: "Audit log", icon: ScrollText, adminOnly: true, exact: false },
  { href: "/clinic/plan", label: "Clinic plan", icon: BadgePercent, exact: false },
];

/** Clinic dashboard shell (task D7): sidebar, header, role-aware navigation. */
export function ClinicShell({ children }: { children: ReactNode }) {
  const { user, loaded, error } = useClinicUser();
  const { demoMode } = useSimClock(30_000);
  const { mutate } = useSWRConfig();
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);

  // The session cookie no longer maps to a user (e.g. expired or removed):
  // clear it first so the login page doesn't bounce straight back here.
  useEffect(() => {
    if (!loaded || user) return;
    apiFetch("/api/auth/logout?area=clinic", { method: "POST" })
      .catch(() => undefined)
      .finally(() => router.replace(pathname === "/clinic" ? "/clinic/login" : `/clinic/login?next=${encodeURIComponent(pathname)}`));
  }, [loaded, user, router, pathname]);

  const logout = async () => {
    await apiFetch("/api/auth/logout?area=clinic", { method: "POST" }).catch(() => undefined);
    router.replace("/clinic/login");
  };

  const isAdmin = user?.role === "CLINIC_ADMIN";
  const nav = NAV.filter((n) => (!n.adminOnly || isAdmin) && (!n.clinicianOnly || !isAdmin));

  const switchDemoRole = async () => {
    if (switchingRole) return;
    setSwitchingRole(true);
    try {
      const targetEmail = isAdmin ? "doctor@yakap.demo" : "admin@yakap.demo";
      await apiFetch("/api/auth/login", {
        json: { email: targetEmail, password: DEMO_PASSWORD, area: "clinic" },
      });
      await mutate(() => true, undefined, { revalidate: true });
      if ((isAdmin && pathname.startsWith("/clinic/audit")) || (!isAdmin && pathname.startsWith("/clinic/patients"))) {
        router.replace("/clinic");
      }
      setMenuOpen(false);
    } finally {
      setSwitchingRole(false);
    }
  };

  const sidebar = (
    <nav className="flex h-full flex-col gap-1 p-4" aria-label="Clinic">
      <div className="mb-6 px-2">
        <Logo href="/clinic" subtitle="Clinic dashboard" tone="light" />
      </div>
      {nav.map((n) => {
        const active = n.exact ? pathname === n.href : pathname === n.href || pathname.startsWith(`${n.href}/`);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            onClick={() => setMenuOpen(false)}
            className={clsx(
              "group/nav flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-bold transition-[background-color,color,box-shadow] duration-200 ease-out",
              active ? "bg-cream-50 text-cocoa-900 shadow-card" : "text-cocoa-200 hover:bg-cocoa-800 hover:text-cream-50",
            )}
          >
            <n.icon className="size-4.5" aria-hidden />
            {n.label}
          </Link>
        );
      })}
      <div className="mt-auto rounded-2xl bg-cocoa-800 p-3">
        {user && (
          <>
            <p className="truncate text-sm font-extrabold text-cream-50">{user.name}</p>
            <p className="truncate text-xs font-semibold text-cocoa-300">
              {user.title ?? (isAdmin ? "Clinic administrator" : "Clinician")} · {user.clinicName}
            </p>
          </>
        )}
        {demoMode && user && (
          <button
            type="button"
            onClick={switchDemoRole}
            disabled={switchingRole}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-cocoa-600/80 bg-cocoa-700/60 px-2.5 py-2 text-xs font-bold text-cream-100 transition-colors hover:bg-cocoa-700 disabled:opacity-50"
          >
            <ArrowLeftRight className="size-3.5 shrink-0" aria-hidden />
            {switchingRole
              ? "Switching…"
              : isAdmin
                ? "Switch to Dr. Reyes"
                : "Switch to Admin (Carla)"}
          </button>
        )}
        <button
          type="button"
          onClick={logout}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-cocoa-900 py-2 text-sm font-bold text-cream-100 transition-colors duration-200 hover:bg-cocoa-950 active:scale-[0.98]"
        >
          <LogOut className="size-4" aria-hidden /> Sign out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-dvh bg-cream">
      <DemoBar />
      <div className="flex min-h-[calc(100dvh-28px)]">
        <aside className="no-print hidden w-64 shrink-0 bg-cocoa-900 lg:block">
          <div className="sticky top-0 h-[calc(100dvh-28px)]">{sidebar}</div>
        </aside>
        {menuOpen && (
          <div className="no-print fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-cocoa-950/40"
              aria-label="Close menu"
              onClick={() => setMenuOpen(false)}
            />
            <aside className="absolute inset-y-0 left-0 w-72 bg-cocoa-900 shadow-lift">{sidebar}</aside>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="no-print flex items-center justify-between border-b border-cocoa-100 bg-white/70 px-4 py-3 backdrop-blur lg:hidden">
            <Logo href="/clinic" subtitle="Clinic" />
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="grid size-10 place-items-center rounded-xl ring-1 ring-cocoa-200"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
          {/* Full width beside the sidebar: no centered column, no dead space. Grids inside adapt. */}
          <main className="w-full px-4 py-6 sm:px-6 lg:px-10 lg:py-9">

            {error ? (
              <div className="py-20 text-center text-sm font-semibold text-missed-ink">
                Can&apos;t reach the Yakap API. Is the Rust server running?
              </div>
            ) : !user ? (
              <SkeletonPage label="Checking your session…" />
            ) : (
              children
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

export function PageHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-black tracking-tight text-cocoa-900 sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 text-sm font-semibold text-cocoa-600">{description}</p>}
      </div>
      {action}
    </div>
  );
}
