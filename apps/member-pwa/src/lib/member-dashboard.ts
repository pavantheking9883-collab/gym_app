import type { SafeMemberProfileDto } from '@gym/types';
import { type ClassifiedProfileError, classifyMemberProfileApiError } from './member-profile';

export interface MemberDashboardSummary {
  fullName: string;
  memberCode: string;
  accountStatus: SafeMemberProfileDto['status'];
  membershipStatus: null;
}

export function extractMemberDashboardSummary(
  profile: SafeMemberProfileDto,
): MemberDashboardSummary {
  return {
    fullName: profile.fullName,
    memberCode: profile.memberCode,
    accountStatus: profile.status,
    membershipStatus: null,
  };
}

export type DashboardProfileLoadOutcome =
  | { status: 'loaded'; profile: SafeMemberProfileDto }
  | { status: 'empty'; error: ClassifiedProfileError }
  | { status: 'unauthorized'; error: ClassifiedProfileError }
  | { status: 'error'; error: ClassifiedProfileError };

export function createDeduplicatedProfileFetcher(fetcher: () => Promise<SafeMemberProfileDto>) {
  let inFlight: Promise<DashboardProfileLoadOutcome> | null = null;
  let latestSeq = 0;

  return {
    nextSeq(): number {
      latestSeq += 1;
      return latestSeq;
    },
    isLatest(seq: number): boolean {
      return seq === latestSeq;
    },
    fetchOnce(): Promise<DashboardProfileLoadOutcome> {
      if (inFlight) return inFlight;

      inFlight = (async (): Promise<DashboardProfileLoadOutcome> => {
        try {
          const profile = await fetcher();
          return { status: 'loaded', profile };
        } catch (err: unknown) {
          const classified = classifyMemberProfileApiError(err);
          if (classified.kind === 'unauthorized') {
            return { status: 'unauthorized', error: classified };
          }
          if (classified.kind === 'empty') {
            return { status: 'empty', error: classified };
          }
          return { status: 'error', error: classified };
        } finally {
          inFlight = null;
        }
      })();

      return inFlight;
    },
  };
}
