import { FamilyShell } from "@/components/family/family-shell";

export default function FamilyLayout({ children }: { children: React.ReactNode }) {
  return <FamilyShell>{children}</FamilyShell>;
}
