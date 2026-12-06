"use client";

import clsx from "clsx";
import { Edit3, History } from "lucide-react";
import { type FormEvent, useState } from "react";
import useSWR from "swr";
import { useFamilyContext } from "@/components/family/family-context";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/form";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/spinner";
import { Pill, StatusPill } from "@/components/ui/status-pill";
import { apiFetch, errorMessage, fetcher } from "@/lib/api-client";
import type { DoseStatusT } from "@/lib/contracts/common";
import type { DoseEventDTO, DoseHistoryDTO } from "@/lib/contracts/doses";
import { STATUS_META } from "@/lib/status";
import { formatDate, formatDuration, formatTime } from "@/lib/time";

const FILTERS: { id: "ALL" | DoseStatusT; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "MISSED", label: "Missed" },
  { id: "LATE", label: "Late" },
  { id: "TAKEN", label: "Taken" },
  { id: "AWAY", label: "Away" },
];

export default function FamilyHistoryPage() {
  const { patient } = useFamilyContext();
  const [filter, setFilter] = useState<"ALL" | DoseStatusT>("ALL");
  const query = filter === "ALL" ? "" : `?status=${filter}`;
  const { data, error, mutate } = useSWR<DoseHistoryDTO>(
    `/api/patients/${patient.id}/doses${query}`,
    fetcher,
  );

  // Correction dialog state
  const [editing, setEditing] = useState<DoseEventDTO | null>(null);
  const [toStatus, setToStatus] = useState<"TAKEN" | "LATE" | "MISSED">("TAKEN");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const openEdit = (d: DoseEventDTO) => {
    setEditing(d);
    setToStatus(d.status === "MISSED" ? "TAKEN" : d.status === "TAKEN" ? "MISSED" : "TAKEN");
    setReason("");
    setFormError(null);
  };

  const submitCorrection = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setFormError(null);
    try {
      await apiFetch(`/api/doses/${editing.id}/correct`, {
        json: {
          toStatus,
          takenAt: toStatus === "MISSED" ? null : editing.takenAt ?? editing.scheduledFor,
          reason: reason.trim(),
        },
      });
      setEditing(null);
      setSuccessMsg("Log updated. Original entry kept in audit trail and any open missed-dose alert was resolved.");
      await mutate();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const doses = data?.doses ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-black text-cocoa sm:text-3xl">Dose history &amp; corrections</h1>
        <p className="mt-1 text-sm text-muted">
          Last 30 days of self-reported medication logs for {patient.nickname}. Original entries are always preserved when
          a caregiver corrects a mistake.
        </p>
      </div>

      {successMsg && <Notice tone="success">{successMsg}</Notice>}
      {error && <Notice tone="error">{errorMessage(error)}</Notice>}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter doses by status">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={clsx(
              "rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-colors",
              filter === f.id ? "bg-cocoa text-paper" : "border border-line bg-white text-cocoa-700 hover:bg-cream",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <Card>
        <CardHeader
          icon={<History className="size-4" aria-hidden />}
          title="30-day log"
          description={data ? `${formatDate(data.from)} – ${formatDate(data.to)}` : undefined}
        />
        <div className="divide-y divide-line p-5">
          {!data ? (
            <div className="space-y-3">
              <Skeleton className="h-16 rounded-xl" />
              <Skeleton className="h-16 rounded-xl" />
              <Skeleton className="h-16 rounded-xl" />
            </div>
          ) : doses.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">No doses match this filter in the last 30 days.</p>
          ) : (
            doses.map((d) => (
              <div key={d.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5 first:pt-0 last:pb-0">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-black text-cocoa">{d.label}</span>
                    <StatusPill status={d.status} compact />
                    {d.corrected && (
                      <Pill tone="warning" compact>
                        Corrected
                      </Pill>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-muted tabular">
                    {formatDate(d.scheduledFor)} · {formatTime(d.scheduledFor)}
                    {d.takenAt ? ` · Logged ${formatTime(d.takenAt)}` : ""}
                    {d.holdMs ? ` (${formatDuration(d.holdMs)} paw hold)` : ""}
                  </p>
                  {d.corrections.length > 0 && (
                    <div className="mt-1.5 rounded-xl bg-cream/80 px-3 py-2 text-xs text-cocoa-700">
                      {d.corrections.map((c) => (
                        <p key={c.id}>
                          <strong className="font-bold">{c.correctedByName}</strong> changed{" "}
                          {STATUS_META[c.fromStatus].short} → {STATUS_META[c.toStatus].short}: “{c.reason}”
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                {d.status !== "UPCOMING" && d.status !== "AWAY" && (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Edit3 className="size-3.5" aria-hidden />}
                    onClick={() => openEdit(d)}
                  >
                    Correct
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </Card>

      <Dialog
        open={!!editing}
        onClose={() => setEditing(null)}
        busy={busy}
        title="Correct dose record"
        description={
          editing
            ? `${editing.label} on ${formatDate(editing.scheduledFor)} (${formatTime(editing.scheduledFor)}). Current status: ${STATUS_META[editing.status].label}.`
            : undefined
        }
      >
        <form onSubmit={submitCorrection} className="space-y-4">
          {formError && <Notice tone="error">{formError}</Notice>}
          <Field label="Actual outcome" htmlFor="corr-status" required>
            <Select
              id="corr-status"
              value={toStatus}
              onChange={(e) => setToStatus(e.target.value as "TAKEN" | "LATE" | "MISSED")}
            >
              <option value="TAKEN">Taken (on time)</option>
              <option value="LATE">Late</option>
              <option value="MISSED">Missed</option>
            </Select>
          </Field>
          <Field
            label="Reason for correction"
            htmlFor="corr-reason"
            hint="Required (at least 5 characters) — visible to caregivers and consented clinicians."
            required
          >
            <Textarea
              id="corr-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Lola took her pills with dinner before holding the bear paw."
              required
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditing(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" variant="teal" loading={busy} disabled={reason.trim().length < 5}>
              Save correction
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
