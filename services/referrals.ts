import type { Referral } from '@/types/models';
import { createId } from '@/utils/ids';

export type ReferralResult = { outcome: 'no_backend' };

/**
 * The Yakap server has no referral codes; clinics are connected through clinician consent
 * instead. In the offline demo, a typed code is therefore never reported as linked.
 */
export async function verifyReferralCode(_code: string): Promise<ReferralResult> {
  return { outcome: 'no_backend' };
}

export function createDemoReferral(): Referral {
  return {
    id: createId(),
    code: 'DEMO-0000',
    status: 'demo',
    clinicName: 'Sample Clinic (demo)',
    clinicianName: 'Sample clinician',
    linkedAt: new Date().toISOString(),
  };
}
