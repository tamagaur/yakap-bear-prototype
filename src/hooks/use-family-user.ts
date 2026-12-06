"use client";

import useSWR from "swr";
import { fetcher } from "@/lib/api-client";
import type { MeResponse } from "@/lib/contracts/auth";
import type { PatientDTO } from "@/lib/contracts/patients";

/** Signed-in family user, or null. */
export function useFamilyUser() {
  const { data, error, isLoading, mutate } = useSWR<MeResponse>("/api/auth/me?area=family", fetcher, {
    revalidateOnFocus: true,
  });
  return { user: data?.user ?? null, loaded: !!data, error, isLoading, mutate };
}

/** Patients linked to the signed-in family member. */
export function useFamilyPatients(enabled = true) {
  const { data, error, isLoading, mutate } = useSWR<{ patients: PatientDTO[] }>(
    enabled ? "/api/patients" : null,
    fetcher,
    { refreshInterval: 10_000, revalidateOnFocus: true },
  );
  return {
    patients: data?.patients ?? [],
    loaded: !!data,
    error,
    isLoading,
    mutate,
  };
}
