"use client";

import clsx from "clsx";
import {
  AlertTriangle,
  Check,
  Clock,
  Mic,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { useFamilyContext } from "@/components/family/family-context";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/form";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/spinner";
import { Pill, StatusPill } from "@/components/ui/status-pill";
import { apiFetch, errorMessage, fetcher } from "@/lib/api-client";
import type { TodayDTO } from "@/lib/contracts/doses";
import { LATE_OPTIONS, type ScheduleDTO, WINDOW_OPTIONS } from "@/lib/contracts/schedules";
import {
  VOICE_MAX_BYTES,
  VOICE_MAX_SECONDS,
  VOICE_MIME_TYPES,
  type VoiceMessageDTO,
  baseMimeType,
} from "@/lib/contracts/voice";
import { formatDuration, formatTime, formatTimeOfDay, greetingFor } from "@/lib/time";

function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/ogg",
    "audio/mp4",
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m));
}

function fileExtensionForMime(mime: string): string {
  const b = baseMimeType(mime);
  if (b === "audio/ogg") return "ogg";
  if (b === "audio/mp4" || b === "audio/x-m4a") return "m4a";
  if (b === "audio/mpeg") return "mp3";
  if (b === "audio/wav" || b === "audio/x-wav") return "wav";
  if (b === "audio/aac") return "aac";
  return "webm";
}

export default function FamilyTodayPage() {
  const { user, patient } = useFamilyContext();
  const { data: today, mutate: mutateToday } = useSWR<TodayDTO>(
    `/api/patients/${patient.id}/today`,
    fetcher,
    { refreshInterval: 8_000, revalidateOnFocus: true },
  );
  const { data: voiceRes, mutate: mutateVoices } = useSWR<{ voices: VoiceMessageDTO[] }>(
    `/api/patients/${patient.id}/voice`,
    fetcher,
  );
  const { data: schedRes, mutate: mutateSchedules } = useSWR<{ schedules: ScheduleDTO[] }>(
    `/api/patients/${patient.id}/schedules`,
    fetcher,
  );

  const voices = voiceRes?.voices ?? [];
  const schedules = schedRes?.schedules ?? [];

  // Voice recording & upload state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [draftBlob, setDraftBlob] = useState<{ blob: Blob; durationSec: number; url: string; fileName: string } | null>(
    null,
  );
  const [voiceTitle, setVoiceTitle] = useState("");
  const [voiceScheduleId, setVoiceScheduleId] = useState<string>("");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceSuccess, setVoiceSuccess] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);

  // Audio playback state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [deletingVoiceId, setDeletingVoiceId] = useState<string | null>(null);

  // Add/Edit schedule modal
  const [scheduleModal, setScheduleModal] = useState<"closed" | "add">("closed");
  const [schLabel, setSchLabel] = useState("");
  const [schTime, setSchTime] = useState("12:00");
  const [schWindow, setSchWindow] = useState<number>(30);
  const [schLate, setSchLate] = useState<number>(60);
  const [schPill, setSchPill] = useState("");
  const [schBusy, setSchBusy] = useState(false);
  const [schError, setSchError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      audioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (draftBlob) URL.revokeObjectURL(draftBlob.url);
    };
  }, [draftBlob]);

  const stopTracks = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const startRecording = async () => {
    setVoiceError(null);
    setVoiceSuccess(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("Your browser doesn't support live microphone recording. Upload an audio file below instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickRecorderMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      startTimeRef.current = Date.now();
      setRecordSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stopTracks();
        setRecording(false);
        const rawMime = recorder.mimeType || mimeType || "audio/webm";
        const cleanMime = baseMimeType(rawMime);
        const finalMime = (VOICE_MIME_TYPES as readonly string[]).includes(cleanMime) ? cleanMime : "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        const elapsed = Math.min(VOICE_MAX_SECONDS, Math.max(0.5, (Date.now() - startTimeRef.current) / 1000));
        if (blob.size === 0) {
          setVoiceError("No audio was captured. Please check your microphone and try again.");
          return;
        }
        const url = URL.createObjectURL(blob);
        setDraftBlob({
          blob,
          durationSec: Number(elapsed.toFixed(1)),
          url,
          fileName: `yakap-reminder.${fileExtensionForMime(finalMime)}`,
        });
        if (!voiceTitle.trim()) {
          setVoiceTitle(`${patient.nickname}'s gentle reminder`);
        }
      };

      recorder.start(250);
      setRecording(true);
      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - startTimeRef.current) / 1000);
        setRecordSeconds(secs);
        if (secs >= VOICE_MAX_SECONDS && recorder.state === "recording") {
          recorder.stop();
        }
      }, 250);
    } catch (err) {
      stopTracks();
      setRecording(false);
      setVoiceError(`Could not access microphone: ${errorMessage(err)}. You can still upload an audio file below.`);
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    }
  };

  const onFilePick = (file: File | undefined) => {
    setVoiceError(null);
    setVoiceSuccess(null);
    if (!file) return;
    const clean = baseMimeType(file.type || "");
    if (!(VOICE_MIME_TYPES as readonly string[]).includes(clean)) {
      setVoiceError(`Unsupported audio format "${clean || file.name}". Try MP3, WAV, M4A, OGG, or WebM.`);
      return;
    }
    if (file.size > VOICE_MAX_BYTES) {
      setVoiceError("Audio file is larger than 2 MB. Keep reminders under 30 seconds.");
      return;
    }
    const cleanBlob = new Blob([file], { type: clean });
    const url = URL.createObjectURL(cleanBlob);
    setDraftBlob({ blob: cleanBlob, durationSec: 0, url, fileName: file.name });
    if (!voiceTitle.trim()) {
      setVoiceTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 60));
    }
  };

  const uploadVoice = async (e: FormEvent) => {
    e.preventDefault();
    if (!draftBlob) return;
    if (draftBlob.blob.size > VOICE_MAX_BYTES) {
      setVoiceError("Recording is over the 2 MB limit. Please record a shorter message.");
      return;
    }
    setUploadBusy(true);
    setVoiceError(null);
    setVoiceSuccess(null);
    try {
      const fd = new FormData();
      fd.append("file", draftBlob.blob, draftBlob.fileName);
      fd.append("title", voiceTitle.trim() || `${patient.nickname}'s reminder`);
      if (draftBlob.durationSec > 0) fd.append("durationSec", String(draftBlob.durationSec));
      if (voiceScheduleId) fd.append("scheduleId", voiceScheduleId);

      await apiFetch(`/api/patients/${patient.id}/voice`, { method: "POST", body: fd });
      setDraftBlob(null);
      setVoiceTitle("");
      setVoiceScheduleId("");
      setVoiceSuccess("Voice reminder saved! Open the Bear view to hear it play on the next reminder.");
      await Promise.all([mutateVoices(), mutateSchedules()]);
    } catch (err) {
      setVoiceError(errorMessage(err));
    } finally {
      setUploadBusy(false);
    }
  };

  const togglePlay = (voice: VoiceMessageDTO) => {
    if (playingId === voice.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    audioRef.current?.pause();
    const audio = new Audio(voice.audioUrl);
    audioRef.current = audio;
    setPlayingId(voice.id);
    audio.onended = () => setPlayingId(null);
    audio.onerror = () => {
      setPlayingId(null);
      setVoiceError("Could not play this recording in the browser.");
    };
    audio.play().catch(() => {
      setPlayingId(null);
    });
  };

  const assignVoiceToSchedule = async (voiceId: string, scheduleId: string) => {
    if (!scheduleId) return;
    setAssigningId(voiceId);
    setVoiceError(null);
    try {
      const fd = new FormData();
      fd.append("scheduleId", scheduleId);
      await apiFetch(`/api/voice/${voiceId}`, { method: "PATCH", body: fd });
      await Promise.all([mutateVoices(), mutateSchedules()]);
    } catch (err) {
      setVoiceError(errorMessage(err));
    } finally {
      setAssigningId(null);
    }
  };

  const deleteVoice = async (voiceId: string) => {
    setDeletingVoiceId(voiceId);
    setVoiceError(null);
    try {
      if (playingId === voiceId) {
        audioRef.current?.pause();
        setPlayingId(null);
      }
      await apiFetch(`/api/voice/${voiceId}`, { method: "DELETE" });
      await Promise.all([mutateVoices(), mutateSchedules()]);
    } catch (err) {
      setVoiceError(errorMessage(err));
    } finally {
      setDeletingVoiceId(null);
    }
  };

  const createSchedule = async (e: FormEvent) => {
    e.preventDefault();
    setSchBusy(true);
    setSchError(null);
    try {
      await apiFetch(`/api/patients/${patient.id}/schedules`, {
        json: {
          label: schLabel.trim(),
          timeOfDay: schTime,
          windowMinutes: schWindow,
          lateMinutes: schLate,
          pillNote: schPill.trim() || null,
        },
      });
      setScheduleModal("closed");
      setSchLabel("");
      setSchPill("");
      await Promise.all([mutateSchedules(), mutateToday()]);
    } catch (err) {
      setSchError(errorMessage(err));
    } finally {
      setSchBusy(false);
    }
  };

  const deleteSchedule = async (scheduleId: string) => {
    try {
      await apiFetch(`/api/schedules/${scheduleId}`, { method: "DELETE" });
      await Promise.all([mutateSchedules(), mutateToday()]);
    } catch (err) {
      setVoiceError(errorMessage(err));
    }
  };

  const firstName = user.name.split(" ")[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wider text-muted">
            {today ? `${greetingFor(today.now)} · Manila time ${formatTime(today.now)}` : "Today"}
          </p>
          <h1 className="mt-1 font-display text-2xl font-black text-cocoa sm:text-3xl">
            Hi {firstName}, here&apos;s {patient.nickname}&apos;s day
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/bear"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-white px-3.5 text-sm font-bold text-cocoa hover:bg-cream"
          >
            <Volume2 className="size-4 text-teal" aria-hidden /> Test on Bear
          </Link>
        </div>
      </div>

      {today?.awayNow && (
        <Notice tone="warning" title="Away mode is active">
          Reminders and missed-dose alerts are paused today so travel or hospital stays don&apos;t count as missed doses.{" "}
          <Link href="/family/settings" className="font-extrabold underline">
            Manage in Consent &amp; Plan
          </Link>
        </Notice>
      )}

      {today && today.openAlerts > 0 && (
        <Notice tone="error" title={`${today.openAlerts} open alert${today.openAlerts === 1 ? "" : "s"} need attention`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Check missed-dose or low-battery alerts and review the simulated SMS sent to caregivers.</span>
            <Link href="/family/alerts" className="font-extrabold underline">
              Open Alerts &amp; SMS →
            </Link>
          </div>
        </Notice>
      )}

      {/* Today's dose timeline */}
      <Card>
        <CardHeader
          icon={<Clock className="size-4" aria-hidden />}
          title="Today's medication doses"
          description="Live status synced from the bear's paw holds."
          action={
            <Link href="/family/history" className="text-xs font-extrabold text-teal hover:underline">
              Full history &amp; corrections →
            </Link>
          }
        />
        <div className="p-5">
          {!today ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Skeleton className="h-24 rounded-xl" />
              <Skeleton className="h-24 rounded-xl" />
            </div>
          ) : today.doses.length === 0 ? (
            <p className="text-sm text-muted">No dose times scheduled yet. Add one below.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {today.doses.map((d) => (
                <div
                  key={d.id}
                  className={clsx(
                    "flex flex-col justify-between gap-3 rounded-soft border p-4",
                    d.status === "MISSED"
                      ? "border-missed/40 bg-missed-soft/30"
                      : d.status === "REMINDED"
                        ? "border-upcoming/40 bg-upcoming-soft/35"
                        : "border-line bg-paper",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-black text-cocoa">{d.label}</p>
                      <p className="text-xs font-bold text-muted tabular">
                        Scheduled {formatTime(d.scheduledFor)}
                        {d.pillNote ? ` · ${d.pillNote}` : ""}
                      </p>
                    </div>
                    <StatusPill status={d.status} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-cocoa-700">
                    <span>
                      {d.takenAt
                        ? `Taken at ${formatTime(d.takenAt)}${d.holdMs ? ` (${formatDuration(d.holdMs)} hold)` : ""}`
                        : d.status === "REMINDED"
                          ? "Bear is currently reminding"
                          : d.status === "MISSED"
                            ? "Window closed with no paw hold"
                            : d.status === "AWAY"
                              ? "Excluded (Away mode)"
                              : "Waiting for scheduled time"}
                    </span>
                    {d.corrected && (
                      <Pill tone="warning" compact>
                        Edited
                      </Pill>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* Voice reminders: recorder + library */}
      <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
        <Card>
          <CardHeader
            icon={<Mic className="size-4" aria-hidden />}
            title="Record a warm voice reminder"
            description={`Record up to ${VOICE_MAX_SECONDS} seconds in your own voice, or upload an audio clip for ${patient.nickname}'s bear.`}
          />
          <div className="space-y-4 p-5">
            {voiceError && <Notice tone="error">{voiceError}</Notice>}
            {voiceSuccess && <Notice tone="success">{voiceSuccess}</Notice>}

            <div className="rounded-soft border border-line bg-cream/70 p-4 text-center">
              {!recording ? (
                <div className="space-y-3">
                  <Button
                    type="button"
                    variant="teal"
                    size="lg"
                    icon={<Mic className="size-5" aria-hidden />}
                    onClick={startRecording}
                    className="w-full sm:w-auto"
                  >
                    {draftBlob ? "Record a new clip" : "Start recording"}
                  </Button>
                  <div className="flex items-center justify-center gap-2 text-xs text-muted">
                    <span>or</span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold text-teal hover:underline">
                      <Upload className="size-3.5" aria-hidden />
                      <span>Upload audio file</span>
                      <input
                        type="file"
                        accept="audio/*"
                        className="sr-only"
                        onChange={(e) => onFilePick(e.target.files?.[0])}
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 rounded-full bg-missed-soft px-3 py-1 text-xs font-extrabold text-missed-ink">
                    <span className="size-2 animate-ping rounded-full bg-missed" aria-hidden />
                    Recording… {recordSeconds}s / {VOICE_MAX_SECONDS}s
                  </div>
                  <div>
                    <Button
                      type="button"
                      variant="danger"
                      size="lg"
                      icon={<Square className="size-4 fill-current" aria-hidden />}
                      onClick={stopRecording}
                    >
                      Stop &amp; preview
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {draftBlob && (
              <form onSubmit={uploadVoice} className="space-y-3 rounded-soft border border-teal/30 bg-white p-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-teal">Preview &amp; save</p>
                <audio controls src={draftBlob.url} className="w-full" />
                <Field label="Reminder title" htmlFor="voice-title" required>
                  <Input
                    id="voice-title"
                    value={voiceTitle}
                    maxLength={60}
                    onChange={(e) => setVoiceTitle(e.target.value)}
                    placeholder="e.g., Lola, it's Ana — time for evening pills"
                    required
                  />
                </Field>
                <Field label="Play at which dose time?" htmlFor="voice-schedule">
                  <Select
                    id="voice-schedule"
                    value={voiceScheduleId}
                    onChange={(e) => setVoiceScheduleId(e.target.value)}
                  >
                    <option value="">Keep in library (assign later)</option>
                    {schedules.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} · {formatTimeOfDay(s.timeOfDay)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    variant="teal"
                    loading={uploadBusy}
                    icon={<Check className="size-4" aria-hidden />}
                  >
                    Save voice reminder
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={uploadBusy}
                    onClick={() => setDraftBlob(null)}
                  >
                    Discard
                  </Button>
                </div>
              </form>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            icon={<Volume2 className="size-4" aria-hidden />}
            title="Saved voice messages"
            description="Only the bear and signed-in family members can play these recordings."
          />
          <div className="space-y-3 p-5">
            {!voiceRes ? (
              <Skeleton className="h-28 rounded-xl" />
            ) : voices.length === 0 ? (
              <p className="text-sm text-muted">No voice reminders yet. Record one on the left!</p>
            ) : (
              voices.map((v) => (
                <div key={v.id} className="rounded-soft border border-line bg-paper p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-black text-cocoa">{v.title}</p>
                        {v.isSample && (
                          <Pill tone="neutral" compact>
                            Sample chime
                          </Pill>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {v.recordedByName ? `Recorded by ${v.recordedByName}` : "Built-in chime"}
                        {v.durationSec ? ` · ${v.durationSec.toFixed(1)}s` : ""}
                      </p>
                      {v.assignedTo.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {v.assignedTo.map((a) => (
                            <Pill key={a.scheduleId} tone="online" compact>
                              Plays at {a.label} ({formatTimeOfDay(a.timeOfDay)})
                            </Pill>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => togglePlay(v)}
                        aria-label={playingId === v.id ? `Stop ${v.title}` : `Play ${v.title}`}
                        className="grid size-9 place-items-center rounded-xl border border-line bg-white text-cocoa hover:bg-cream"
                      >
                        {playingId === v.id ? (
                          <Pause className="size-4 text-teal" aria-hidden />
                        ) : (
                          <Play className="size-4" aria-hidden />
                        )}
                      </button>
                      {voices.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteVoice(v.id)}
                          disabled={deletingVoiceId === v.id}
                          aria-label={`Delete ${v.title}`}
                          className="grid size-9 place-items-center rounded-xl border border-line bg-white text-missed-ink hover:bg-missed-soft/40 disabled:opacity-50"
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      )}
                    </div>
                  </div>
                  {schedules.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line/70 pt-2.5">
                      <span className="text-xs font-bold text-muted">Assign to dose:</span>
                      <Select
                        aria-label={`Assign ${v.title} to dose schedule`}
                        defaultValue=""
                        disabled={assigningId === v.id}
                        onChange={(e) => {
                          if (e.target.value) {
                            assignVoiceToSchedule(v.id, e.target.value);
                            e.target.value = "";
                          }
                        }}
                        className="min-h-8 w-auto py-1 text-xs font-bold"
                      >
                        <option value="">Choose dose time…</option>
                        {schedules.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label} ({formatTimeOfDay(s.timeOfDay)})
                          </option>
                        ))}
                      </Select>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Daily schedules */}
      <Card>
        <CardHeader
          icon={<AlertTriangle className="size-4" aria-hidden />}
          title="Daily dose schedule"
          description="Set reminder times, on-time windows, and late grace periods."
          action={
            <Button
              size="sm"
              variant="secondary"
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => setScheduleModal("add")}
            >
              Add dose time
            </Button>
          }
        />
        <div className="grid gap-3 p-5 sm:grid-cols-2">
          {schedules.map((s) => (
            <div key={s.id} className="flex items-start justify-between gap-3 rounded-soft border border-line bg-paper p-4">
              <div>
                <p className="text-base font-black text-cocoa">
                  {s.label} · <span className="text-teal tabular">{formatTimeOfDay(s.timeOfDay)}</span>
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  On-time: +{s.windowMinutes}m · Late grace: +{s.lateMinutes}m
                  {s.pillNote ? ` · ${s.pillNote}` : ""}
                </p>
                <p className="mt-1.5 text-xs font-semibold text-cocoa-700">
                  Voice: {s.voiceTitle ?? "Latest message / chime"}
                </p>
              </div>
              {schedules.length > 1 && (
                <button
                  type="button"
                  onClick={() => deleteSchedule(s.id)}
                  aria-label={`Remove ${s.label}`}
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-missed-soft/40 hover:text-missed-ink"
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Dialog
        open={scheduleModal === "add"}
        onClose={() => setScheduleModal("closed")}
        busy={schBusy}
        title="Add daily dose time"
        description={`Create a new recurring reminder for ${patient.nickname}'s Yakap Bear.`}
      >
        <form onSubmit={createSchedule} className="space-y-4">
          {schError && <Notice tone="error">{schError}</Notice>}
          <Field label="Dose name" htmlFor="sch-label" required>
            <Input
              id="sch-label"
              placeholder="e.g., Midday"
              value={schLabel}
              onChange={(e) => setSchLabel(e.target.value)}
              required
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Time (24h)" htmlFor="sch-time" required>
              <Input
                id="sch-time"
                type="time"
                value={schTime}
                onChange={(e) => setSchTime(e.target.value)}
                required
              />
            </Field>
            <Field label="On-time window" htmlFor="sch-win">
              <Select id="sch-win" value={schWindow} onChange={(e) => setSchWindow(Number(e.target.value))}>
                {WINDOW_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Late grace" htmlFor="sch-late">
              <Select id="sch-late" value={schLate} onChange={(e) => setSchLate(Number(e.target.value))}>
                {LATE_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Reminder note (optional)" htmlFor="sch-pill" hint="Never names medications publicly unless you want it">
            <Input
              id="sch-pill"
              maxLength={60}
              placeholder="e.g., after lunch with water"
              value={schPill}
              onChange={(e) => setSchPill(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setScheduleModal("closed")} disabled={schBusy}>
              Cancel
            </Button>
            <Button type="submit" variant="teal" loading={schBusy}>
              Save dose time
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
