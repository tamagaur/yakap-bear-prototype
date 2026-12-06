"use client";

import { createContext, useContext } from "react";
import type { AuthUserDTO } from "@/lib/contracts/auth";
import type { PatientDTO } from "@/lib/contracts/patients";

export interface FamilyContextValue {
  user: AuthUserDTO;
  patients: PatientDTO[];
  patient: PatientDTO;
  setPatientId: (id: string) => void;
  openAlerts: number;
  refreshPatients: () => Promise<unknown>;
}

const FamilyContext = createContext<FamilyContextValue | null>(null);

export function FamilyProvider({ value, children }: { value: FamilyContextValue; children: React.ReactNode }) {
  return <FamilyContext.Provider value={value}>{children}</FamilyContext.Provider>;
}

export function useFamilyContext(): FamilyContextValue {
  const ctx = useContext(FamilyContext);
  if (!ctx) throw new Error("useFamilyContext must be used inside FamilyShell");
  return ctx;
}
