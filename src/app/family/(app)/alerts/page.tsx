"use client";

import clsx from "clsx";
import { Bell, Check, CheckCircle2, MessageSquareText, Smartphone } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { useFamilyContext } from "@/components/family/family-context";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/spinner";
import { Pill } from "@/components/ui/status-pill";
import { apiFetch, errorMessage, fetcher } from "@/lib/api-client";
import type { AlertListDTO, SmsDTO } from "@/lib/contracts/alerts";
import { formatDateTime } from "@/lib/time";

export default function FamilyAlertsPage() {
  const { patient } = useFamilyContext();
  const { data: alertData, mutate: mutateAlerts } = useSWR<AlertListDTO>(
    `/api/patients/${patient.id}/alerts`,
    fetcher,
    { refreshInterval: 8_000 },
  );
  const { data: smsData, mutate: mutateSms } = useSWR<{ messages: SmsDTO[] }>(
    `/api/patients/${patient.id}/sms`,
    fetcher,
    { refreshInterval: 8_000 },
  );

  const [ackBusyId, setAckBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ack = async (alertId: string) => {
    setAckBusyId(alertId);
    setError(null);
    try {
      await apiFetch(`/api/alerts/${alertId}/ack`, { method: "POST" });
      await Promise.all([mutateAlerts(), mutateSms()]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setAckBusyId(null);
    }
  };

  const alerts = alertData?.alerts ?? [];
  const messages = smsData?.messages ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-black text-cocoa sm:text-3xl">Alerts &amp; simulated SMS inbox</h1>
        <p className="mt-1 text-sm text-muted">
          When {patient.nickname} misses a dose window or the bear&apos;s battery drops to 20% or below, Yakap creates an
          alert and sends simulated caregiver SMS messages.
        </p>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        {/* Caregiver alerts */}
        <Card>
          <CardHeader
            icon={<Bell className="size-4" aria-hidden />}
            title="Caregiver alerts"
            description={
              alertData
                ? alertData.unacknowledged === 0
                  ? "All caught up — no unacknowledged alerts."
                  : `${alertData.unacknowledged} unacknowledged alert${alertData.unacknowledged === 1 ? "" : "s"}`
                : undefined
            }
          />
          <div className="space-y-3 p-5">
            {!alertData ? (
              <>
                <Skeleton className="h-24 rounded-xl" />
                <Skeleton className="h-24 rounded-xl" />
              </>
            ) : alerts.length === 0 ? (
              <div className="rounded-soft border border-line bg-cream/60 p-5 text-center text-sm text-muted">
                <CheckCircle2 className="mx-auto mb-2 size-6 text-taken" aria-hidden />
                No alerts recorded yet. Trigger “Past window” or “Low battery” in the Bear view to see live alerts
                appear here.
              </div>
            ) : (
              alerts.map((a) => {
                const open = !a.acknowledgedAt && !a.resolvedAt;
                return (
                  <div
                    key={a.id}
                    className={clsx(
                      "rounded-soft border p-4",
                      open ? "border-missed/40 bg-missed-soft/30" : "border-line bg-paper",
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black text-cocoa">{a.title}</span>
                          {a.resolvedAt ? (
                            <Pill tone="taken" compact>
                              Resolved
                            </Pill>
                          ) : a.acknowledgedAt ? (
                            <Pill tone="online" compact>
                              Acknowledged
                            </Pill>
                          ) : (
                            <Pill tone="missed" compact>
                              Needs attention
                            </Pill>
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-cocoa-700">{a.message}</p>
                        <p className="mt-1.5 text-[11px] font-semibold text-muted">
                          {formatDateTime(a.createdAt)} · {a.smsCount} simulated SMS sent
                          {a.acknowledgedByName ? ` · Seen by ${a.acknowledgedByName}` : ""}
                          {a.resolution ? ` · ${a.resolution}` : ""}
                        </p>
                      </div>

                      {!a.acknowledgedAt && (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={ackBusyId === a.id}
                          icon={<Check className="size-3.5" aria-hidden />}
                          onClick={() => ack(a.id)}
                        >
                          Acknowledge
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>

        {/* Simulated SMS phone frame */}
        <Card className="overflow-hidden">
          <CardHeader
            icon={<Smartphone className="size-4" aria-hidden />}
            title="Simulated SMS phone"
            description="No real telecom charges or real SMS — rendered live for demo review."
          />
          <div className="p-5">
            <div className="mx-auto max-w-sm rounded-[34px] border-[6px] border-cocoa-900 bg-cream-100 p-4 shadow-phone">
              <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-cocoa-300" aria-hidden />
              <div className="flex items-center justify-between border-b border-line pb-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-black text-cocoa">
                  <MessageSquareText className="size-3.5 text-teal" aria-hidden /> Yakap SMS Alert
                </span>
                <span className="rounded-full bg-butter px-2 py-0.5 text-[10px] font-extrabold text-cocoa">
                  Simulated
                </span>
              </div>

              <div className="mt-3 max-h-[420px] space-y-3 overflow-y-auto pr-1">
                {!smsData ? (
                  <Skeleton className="h-24 rounded-2xl" />
                ) : messages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-muted">No simulated SMS messages yet.</p>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className="space-y-1">
                      <p className="text-[10px] font-bold text-muted">
                        To {m.toName} ({m.toPhone}) · {formatDateTime(m.sentAt)}
                      </p>
                      <div className="rounded-2xl rounded-tl-sm bg-white p-3 text-xs leading-relaxed font-semibold text-cocoa shadow-card ring-1 ring-line/60">
                        {m.body}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
