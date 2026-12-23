'use client';

export type ExpiryBucket = 'TODAY' | 'SOON' | 'ACTIVE';
export type GymBatch = 'Morning Batch' | 'Evening Batch';

export interface MemberRenewalPreview {
  id: string;
  memberCode: string;
  fullName: string;
  phone: string;
  batch: GymBatch;
  planName: string;
  amountRupees: number;
  daysUntilExpiry: number; // 0 = today, 1 = tomorrow, 2 = day after tomorrow
  expiryLabel: string;
}

export function formatOffsetDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getExpiryBucket(daysUntilExpiry: number): ExpiryBucket {
  if (daysUntilExpiry <= 0) return 'TODAY';
  if (daysUntilExpiry <= 2) return 'SOON';
  return 'ACTIVE';
}

export function getSampleMemberRenewals(): MemberRenewalPreview[] {
  return [
    {
      id: 'exp-1',
      memberCode: 'TFC-0012',
      fullName: 'Ramesh Kumar',
      phone: '+91 98480 11223',
      batch: 'Morning Batch',
      planName: 'Monthly Strength',
      amountRupees: 1500,
      daysUntilExpiry: 0,
      expiryLabel: `Today (${formatOffsetDate(0)})`,
    },
    {
      id: 'exp-2',
      memberCode: 'TFC-0027',
      fullName: 'Sai Kiran Reddy',
      phone: '+91 99123 44556',
      batch: 'Evening Batch',
      planName: 'Quarterly Transformation',
      amountRupees: 4000,
      daysUntilExpiry: 0,
      expiryLabel: `Today (${formatOffsetDate(0)})`,
    },
    {
      id: 'exp-3',
      memberCode: 'TFC-0034',
      fullName: 'Arjun Varma',
      phone: '+91 97011 88990',
      batch: 'Morning Batch',
      planName: 'Monthly Strength',
      amountRupees: 1500,
      daysUntilExpiry: 1,
      expiryLabel: `Tomorrow (${formatOffsetDate(1)})`,
    },
    {
      id: 'exp-4',
      memberCode: 'TFC-0041',
      fullName: 'Harsha Vardhan',
      phone: '+91 98661 33445',
      batch: 'Evening Batch',
      planName: 'Half-Yearly Pro',
      amountRupees: 7500,
      daysUntilExpiry: 1,
      expiryLabel: `Tomorrow (${formatOffsetDate(1)})`,
    },
    {
      id: 'exp-5',
      memberCode: 'TFC-0058',
      fullName: 'Karthik Rao',
      phone: '+91 90001 77889',
      batch: 'Morning Batch',
      planName: 'Monthly Strength',
      amountRupees: 1500,
      daysUntilExpiry: 2,
      expiryLabel: `Day After (${formatOffsetDate(2)})`,
    },
    {
      id: 'exp-6',
      memberCode: 'TFC-0001',
      fullName: 'Pavan',
      phone: '+91 89196 94962',
      batch: 'Morning Batch',
      planName: 'Quarterly Transformation',
      amountRupees: 4000,
      daysUntilExpiry: 85,
      expiryLabel: formatOffsetDate(85),
    },
  ];
}

const SENT_ALERTS_KEY = 'tfci_renewal_alerts_sent_v1';

export function loadSentRenewalAlerts(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SENT_ALERTS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function markRenewalAlertSent(memberId: string): Record<string, string> {
  const current = loadSentRenewalAlerts();
  const next = {
    ...current,
    [memberId]: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
  };
  try {
    window.localStorage.setItem(SENT_ALERTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
