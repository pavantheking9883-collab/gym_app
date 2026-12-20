import { ApiClientError } from '@gym/api-client';
import type { MemberSelfProfileUpdatePayload, SafeMemberProfileDto } from '@gym/types';
import { isAdultDobKolkata } from './unified-auth';

export const PROTECTED_MEMBER_PROFILE_FIELDS = [
  'id',
  'gymId',
  'branchId',
  'userId',
  'memberCode',
  'status',
  'createdAt',
  'updatedAt',
] as const;

export interface MemberProfileFormValues {
  fullName: string;
  dob: string;
  gender: string;
  heightCm: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
}

export type ProfileValidationErrorKey =
  | 'invalidFullName'
  | 'invalidDob'
  | 'underageDob'
  | 'invalidGender'
  | 'invalidHeightCm'
  | 'invalidEmergencyName'
  | 'invalidEmergencyPhone'
  | 'noChanges';

export type ProfileBuildResult =
  | { ok: true; payload: MemberSelfProfileUpdatePayload }
  | { ok: false; errorKey: ProfileValidationErrorKey };

export type ClassifiedProfileError =
  | { kind: 'unauthorized'; message: string }
  | { kind: 'empty'; message: string }
  | { kind: 'forbidden'; message: string; errorCode?: string }
  | { kind: 'server_validation'; message: string; errorCode?: string }
  | { kind: 'server_error'; message: string; errorCode?: string }
  | { kind: 'network_error'; message: string };

const E164_PHONE_REGEX = /^\+[1-9]\d{7,14}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function toMemberProfileFormValues(profile: SafeMemberProfileDto): MemberProfileFormValues {
  return {
    fullName: profile.fullName,
    dob: profile.dob ?? '',
    gender: profile.gender ?? '',
    heightCm: profile.heightCm !== null ? String(profile.heightCm) : '',
    emergencyContactName: profile.emergencyContactName ?? '',
    emergencyContactPhone: profile.emergencyContactPhone ?? '',
  };
}

export function buildValidatedProfileUpdatePayload(
  current: SafeMemberProfileDto,
  form: MemberProfileFormValues,
): ProfileBuildResult {
  const payload: MemberSelfProfileUpdatePayload = {};

  const trimmedName = form.fullName.trim();
  if (trimmedName.length < 2 || trimmedName.length > 150) {
    return { ok: false, errorKey: 'invalidFullName' };
  }
  if (trimmedName !== current.fullName) {
    payload.fullName = trimmedName;
  }

  const trimmedDob = form.dob.trim();
  if (trimmedDob !== '' || current.dob !== null) {
    if (!ISO_DATE_REGEX.test(trimmedDob)) {
      return { ok: false, errorKey: 'invalidDob' };
    }
    if (!isAdultDobKolkata(trimmedDob)) {
      return { ok: false, errorKey: 'underageDob' };
    }
    if (trimmedDob !== current.dob) {
      payload.dob = trimmedDob;
    }
  }

  const trimmedGender = form.gender.trim();
  const nextGender = trimmedGender === '' ? null : trimmedGender;
  if (nextGender !== null && (nextGender.length < 1 || nextGender.length > 24)) {
    return { ok: false, errorKey: 'invalidGender' };
  }
  if (nextGender !== current.gender) {
    payload.gender = nextGender;
  }

  const trimmedHeight = form.heightCm.trim();
  let nextHeight: number | null = null;
  if (trimmedHeight !== '') {
    const parsed = Number(trimmedHeight);
    if (!Number.isFinite(parsed) || parsed < 50 || parsed > 260) {
      return { ok: false, errorKey: 'invalidHeightCm' };
    }
    nextHeight = Math.round(parsed * 100) / 100;
  }
  if (nextHeight !== current.heightCm) {
    payload.heightCm = nextHeight;
  }

  const trimmedEmgName = form.emergencyContactName.trim();
  const nextEmgName = trimmedEmgName === '' ? null : trimmedEmgName;
  if (nextEmgName !== null && (nextEmgName.length < 2 || nextEmgName.length > 150)) {
    return { ok: false, errorKey: 'invalidEmergencyName' };
  }
  if (nextEmgName !== current.emergencyContactName) {
    payload.emergencyContactName = nextEmgName;
  }

  const trimmedEmgPhone = form.emergencyContactPhone.trim();
  const nextEmgPhone = trimmedEmgPhone === '' ? null : trimmedEmgPhone;
  if (nextEmgPhone !== null && !E164_PHONE_REGEX.test(nextEmgPhone)) {
    return { ok: false, errorKey: 'invalidEmergencyPhone' };
  }
  if (nextEmgPhone !== current.emergencyContactPhone) {
    payload.emergencyContactPhone = nextEmgPhone;
  }

  if (Object.keys(payload).length === 0) {
    return { ok: false, errorKey: 'noChanges' };
  }

  return { ok: true, payload };
}

export function classifyMemberProfileApiError(err: unknown): ClassifiedProfileError {
  if (err instanceof ApiClientError) {
    if (err.statusCode === 401) {
      return { kind: 'unauthorized', message: err.message };
    }
    if (err.statusCode === 404 || err.errorCode === 'MEMBER_PROFILE_NOT_FOUND') {
      return { kind: 'empty', message: err.message };
    }
    if (err.statusCode === 403) {
      return { kind: 'forbidden', message: err.message, errorCode: err.errorCode };
    }
    if (err.statusCode === 400 || err.statusCode === 422) {
      return { kind: 'server_validation', message: err.message, errorCode: err.errorCode };
    }
    return { kind: 'server_error', message: err.message, errorCode: err.errorCode };
  }
  return {
    kind: 'network_error',
    message: err instanceof Error ? err.message : 'Network error',
  };
}
