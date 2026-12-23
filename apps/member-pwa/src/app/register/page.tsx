'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Dumbbell } from 'lucide-react';
import { SurfaceCard } from '@gym/ui';
import { useAuthSession } from '../../components/AuthSessionProvider';

function toE164India(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  return raw.trim().startsWith('+') ? raw.trim() : `+${digits}`;
}

export default function MemberRegisterPage() {
  const { apiBaseUrl } = useAuthSession();
  const gymSlug = process.env.NEXT_PUBLIC_DEFAULT_GYM_SLUG ?? 'tfci-gym';

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [sameWhatsapp, setSameWhatsapp] = useState(true);
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [target, setTarget] = useState('Fat Loss');
  const [employment, setEmployment] = useState('');

  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const normalizedPhone = toE164India(phone);
    const normalizedWhatsapp = sameWhatsapp ? normalizedPhone : toE164India(whatsapp);
    const detailsNote = [
      `WhatsApp: ${normalizedWhatsapp}`,
      `Height: ${heightCm.trim()} cm`,
      `Weight: ${weightKg.trim()} kg`,
      `Target: ${target}`,
      `Employment: ${employment.trim()}`,
    ]
      .join(' | ')
      .slice(0, 500);

    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/register-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          gymSlug,
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          phone: normalizedPhone,
          notes: detailsNote,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        setError(json.message ?? `Registration failed (${res.status}). Please check your details.`);
        return;
      }
      setSubmittedEmail(email.trim().toLowerCase());
    } catch {
      setError('Unable to reach server. Please check your internet and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto max-w-md space-y-4 px-4 py-6">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] transition hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </Link>
        </div>

        <SurfaceCard
          title="Join TFC I GYM"
          subtitle="Fill in your details — Admin reviews your request & sends your Login ID after payment approval."
        >
          {submittedEmail ? (
            <div className="space-y-3 text-center text-xs">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                <CheckCircle2 className="h-7 w-7" />
              </span>
              <h2 className="text-base font-extrabold text-emerald-300">
                Registration Submitted Successfully!
              </h2>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                Your details have been sent to Coach Shahir / Admin for review. We will send updates
                to <span className="font-bold text-[var(--text-primary)]">{submittedEmail}</span>{' '}
                from{' '}
                <span className="font-bold text-[var(--brand-primary)]">
                  twentyfirstcenturyindiangym@gmail.com
                </span>
                .
              </p>
              <p className="rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--brand-primary)]/10 p-3 text-[11px] text-[var(--text-primary)]">
                Once your payment is approved by Admin, you will receive your{' '}
                <strong>Login ID</strong> and a secure link to set your password. You can change
                your password anytime from your <strong>Profile</strong>.
              </p>
              <Link
                href="/login"
                className="inline-flex w-full items-center justify-center rounded-xl bg-[var(--brand-primary)] py-2.5 text-xs font-extrabold text-black"
              >
                Go to Login
              </Link>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
              {error ? (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300"
                >
                  {error}
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="register-full-name"
                  className="mb-1 block font-semibold text-[var(--text-secondary)]"
                >
                  Full Name
                </label>
                <input
                  id="register-full-name"
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                />
              </div>

              <div>
                <label
                  htmlFor="register-phone"
                  className="mb-1 block font-semibold text-[var(--text-secondary)]"
                >
                  Mobile Number
                </label>
                <input
                  id="register-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                />
              </div>

              <div className="space-y-1.5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={sameWhatsapp}
                    onChange={(e) => setSameWhatsapp(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#facc15]"
                  />
                  <span>WhatsApp number same as Mobile number</span>
                </label>
                {!sameWhatsapp ? (
                  <div>
                    <label
                      htmlFor="register-whatsapp"
                      className="mb-1 block font-semibold text-[var(--text-secondary)]"
                    >
                      WhatsApp Number
                    </label>
                    <input
                      id="register-whatsapp"
                      name="whatsapp"
                      type="tel"
                      autoComplete="tel"
                      required
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      placeholder="10-digit WhatsApp number"
                      className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                    />
                  </div>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="register-email"
                  className="mb-1 block font-semibold text-[var(--text-secondary)]"
                >
                  Email Address
                </label>
                <input
                  id="register-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="register-height"
                    className="mb-1 block font-semibold text-[var(--text-secondary)]"
                  >
                    Height (cm)
                  </label>
                  <input
                    id="register-height"
                    name="heightCm"
                    type="number"
                    min={100}
                    max={250}
                    required
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    placeholder="e.g. 172"
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                  />
                </div>
                <div>
                  <label
                    htmlFor="register-weight"
                    className="mb-1 block font-semibold text-[var(--text-secondary)]"
                  >
                    Weight (kg)
                  </label>
                  <input
                    id="register-weight"
                    name="weightKg"
                    type="number"
                    min={30}
                    max={250}
                    required
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    placeholder="e.g. 74"
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="register-target"
                  className="mb-1 block font-semibold text-[var(--text-secondary)]"
                >
                  Fitness Target
                </label>
                <select
                  id="register-target"
                  name="target"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                >
                  <option value="Fat Loss">Fat Loss</option>
                  <option value="Lean Muscle Gain">Lean Muscle Gain</option>
                  <option value="Strength & Power">Strength &amp; Power</option>
                  <option value="Six-Pack & Core">Six-Pack &amp; Core</option>
                  <option value="General Fitness">General Fitness</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="register-employment"
                  className="mb-1 block font-semibold text-[var(--text-secondary)]"
                >
                  Employment / Occupation
                </label>
                <input
                  id="register-employment"
                  name="employment"
                  type="text"
                  required
                  value={employment}
                  onChange={(e) => setEmployment(e.target.value)}
                  placeholder="e.g. Student, Software, Business, Govt Job"
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 py-2"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] py-2.5 font-extrabold text-black transition hover:brightness-110 disabled:opacity-75"
              >
                {submitting ? (
                  <>
                    <Dumbbell className="h-4 w-4 animate-spin" />
                    <span>Submitting...</span>
                  </>
                ) : (
                  'Submit Registration'
                )}
              </button>

              <p className="pt-1 text-center text-xs text-[var(--text-secondary)]">
                Already a member?{' '}
                <Link href="/login" className="font-bold text-[var(--brand-primary)] underline">
                  Login
                </Link>
              </p>
            </form>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
