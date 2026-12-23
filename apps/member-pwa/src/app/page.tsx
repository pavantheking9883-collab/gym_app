'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Apple,
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  Clock,
  Dumbbell,
  Flame,
  HeartPulse,
  Instagram,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { getDictionary } from '@gym/localization';
import { useAuthSession } from '../components/AuthSessionProvider';
import { PwaInstallBanner } from '../components/PwaInstallBanner';
import { resolveWorkspaceRouteForRoles } from '../lib/unified-auth';

function stripPlaceholder(text: string): string {
  return text.replace(/^\[PLACEHOLDER\]\s*/i, '').trim();
}

export default function PublicHomepage() {
  const router = useRouter();
  const { session, apiBaseUrl, establishSession } = useAuthSession();
  const workspaceRoute = session.accessToken ? resolveWorkspaceRouteForRoles(session.roles) : null;
  const t = getDictionary('en').unifiedPwa;

  // Coach Shahir real photo slider (auto-slides every 3.5s)
  const coachSlides = [
    { src: '/images/coach-shahir-1.jpg', alt: 'Coach Shahir — Head Gym Trainer' },
    { src: '/images/coach-shahir-2.jpg', alt: 'Coach Shahir — Professional Strength & Physique' },
  ];
  const [coachSlideIdx, setCoachSlideIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCoachSlideIdx((prev) => (prev + 1) % coachSlides.length);
    }, 3500);
    return () => window.clearInterval(id);
  }, [coachSlides.length]);

  // Inline Login form state (Mobile Number / Login ID + Password)
  const [gymSlug] = useState(process.env.NEXT_PUBLIC_DEFAULT_GYM_SLUG ?? 'tfci-gym');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [confirmDeviceReplace, setConfirmDeviceReplace] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submitInlineLogin(forceLogoutPrevious: boolean) {
    setLoginError(null);
    setSubmitting(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'include',
        signal: controller.signal,
        body: JSON.stringify({
          gymSlug: gymSlug.trim() || 'tfci-gym',
          identifier: identifier.trim(),
          password,
          ...(forceLogoutPrevious ? { forceLogoutPrevious: true } : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { accessToken?: string; authLevel?: string };
        errorCode?: string;
        message?: string;
      };
      if (res.status === 409 && json.errorCode === 'ACTIVE_SESSION_EXISTS') {
        setConfirmDeviceReplace(true);
        return;
      }
      setConfirmDeviceReplace(false);
      setPassword('');
      if (!res.ok || !json.data?.accessToken) {
        setLoginError(json.message ?? `Login failed (${res.status}).`);
        return;
      }
      if (json.data.authLevel && json.data.authLevel !== 'FULL') {
        try {
          window.sessionStorage.setItem(
            'tfci_pending_mfa',
            JSON.stringify({
              accessToken: json.data.accessToken,
              authLevel: json.data.authLevel,
            }),
          );
        } catch {
          // Ignore storage restrictions; /login will still allow manual sign-in.
        }
        router.push('/login?mfa=1');
        return;
      }
      const next = await establishSession(json.data.accessToken);
      router.replace(resolveWorkspaceRouteForRoles(next.roles) ?? '/app');
    } catch (err) {
      setConfirmDeviceReplace(false);
      if (err instanceof DOMException && err.name === 'AbortError') {
        setLoginError('Server is taking too long to respond. Please tap Sign In again.');
      } else {
        setLoginError(
          err instanceof Error
            ? err.message
            : 'Unable to reach server. Please check your connection and try again.',
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      setSubmitting(false);
    }
  }

  function handleInlineLogin(e: React.FormEvent) {
    e.preventDefault();
    void submitInlineLogin(false);
  }

  const programs = [
    {
      icon: <Flame className="h-5 w-5 text-[var(--brand-primary)]" />,
      image: '/images/gym-hero-floor.jpg',
      title: 'Strength: Single & Combination Splits',
      desc: `${stripPlaceholder(t.strengthModeBody)} Train smarter with Single-Muscle Variation (1 muscle per day for deep volume & recovery) or Combination Variation (2 paired muscles per day like Chest + Triceps, Back + Biceps, Legs + Shoulders). Plan by day, week, or month — and swap any day anytime in the app.`,
      points: [
        'Single-Muscle Variation: Chest, Back, Shoulders, Arms, Legs, Core',
        'Combination Variation: Chest+Triceps, Back+Biceps, Legs+Shoulders',
        'Flexible Day / Week / Month scheduling inside the app',
        'Strict form correction, progressive overload & streak tracking',
      ],
    },
    {
      icon: <HeartPulse className="h-5 w-5 text-[var(--brand-primary)]" />,
      image: '/images/hero-athlete.jpg',
      title: 'Core & Stomach (By Body Type & Fat %)',
      desc: `${stripPlaceholder(t.recoveryModeBody)} Your core and belly-fat workouts are built around your exact body type and current body fat percentage — combining resistance core work, posture stability, and targeted conditioning for real definition.`,
      points: [
        'Core plan adapted to Ectomorph, Mesomorph, or Endomorph body types',
        'Body-fat-percentage-based intensity & cardio balance',
        'Safe lower-back support, pelvic control & oblique sculpting',
        'Track visible waist & muscle-mass progress month by month',
      ],
    },
    {
      icon: <Apple className="h-5 w-5 text-[var(--brand-primary)]" />,
      image: '/images/diet-nutrition.jpg',
      title: 'Body-to-Body Personalized Diet & Reminders',
      desc: 'Diet changes from person to person and body to body — based on your metabolism, weight, fat percentage, and daily work routine. Your coach/owner can assign your timed meal plan, or you can customize and edit it yourself right in the app.',
      points: [
        'Custom Indian meals (veg & non-veg) tailored to your body type',
        'Editable by both Owner/Coach and Member with exact meal times',
        'Timed "Hey Hero" reminders: 5:00 AM wake-up, 5:30 AM pre-workout, 9 AM & 11 AM meals',
        'Every 2-hour hydration reminder to keep you energized & recovering',
      ],
    },
  ];

  return (
    <div className="min-h-screen overflow-x-hidden bg-black text-[var(--text-primary)]">
      {/* Compact Single-Row Sticky Header with Full Form */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-md items-center justify-between gap-2 px-4">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            <img
              src="/images/app-logo.png"
              alt="TFC I GYM Logo"
              className="h-9 w-9 shrink-0 rounded-lg bg-black object-contain"
            />
            <div className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-extrabold tracking-tight text-white">
                TFC <span className="text-[var(--brand-primary)]">I</span> GYM
              </span>
              <span className="block truncate text-[9px] font-medium tracking-wide text-neutral-400">
                Twenty First Century Indian Gym
              </span>
            </div>
          </Link>

          <Link
            href={workspaceRoute ?? '/login'}
            className="shrink-0 rounded-lg bg-[var(--brand-primary)] px-3.5 py-1.5 text-xs font-extrabold text-black transition hover:brightness-110"
          >
            {workspaceRoute ? 'Open App' : 'Login'}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-md">
        {/* FULL-SCREEN MOBILE HERO — Clean visible Six-Pack Image + Compact Headline & CTA */}
        <section className="relative flex min-h-[calc(100svh-3.5rem)] flex-col justify-end overflow-hidden bg-black">
          <img
            src="/images/hero-sixpack.jpg"
            alt="TFC I GYM — Want to build a body like this?"
            className="absolute inset-0 h-full w-full object-cover object-top"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent" />

          <div className="relative z-10 space-y-3 px-5 pb-9 text-center">
            <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-white drop-shadow-md">
              Want to Build a{' '}
              <span className="text-[var(--brand-primary)]">Body Like This?</span>
            </h1>

            <div>
              <a
                href="#start"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--brand-primary)] px-7 py-2.5 text-xs font-extrabold text-black shadow-lg shadow-yellow-500/25 transition hover:brightness-110"
              >
                <span>Get Started</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </section>

        {/* BELOW-THE-FOLD SCROLL CONTENT */}
        <div id="start" className="space-y-5 bg-[var(--bg-canvas)] px-4 py-6 pb-14">
          {/* Quick Stats */}
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
              <p className="text-xl font-extrabold text-[var(--brand-primary)]">15+</p>
              <p className="text-[10px] text-[var(--text-secondary)]">Years Exp</p>
            </div>
            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
              <p className="text-xl font-extrabold text-[var(--brand-primary)]">100%</p>
              <p className="text-[10px] text-[var(--text-secondary)]">Custom Diet</p>
            </div>
            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
              <p className="text-xl font-extrabold text-[var(--brand-primary)]">1-on-1</p>
              <p className="text-[10px] text-[var(--text-secondary)]">Floor Focus</p>
            </div>
          </div>

          <p className="px-1 text-center text-xs leading-relaxed text-[var(--text-secondary)]">
            Train harder, eat smarter for your body type, and transform with{' '}
            <span className="font-bold text-[var(--text-primary)]">Coach Shahir</span> (15+ years
            experience in professional training &amp; Indian diet coaching).
          </p>

          {/* INLINE LOGIN BOX (Number + Password + Sign Up / Register below) */}
          <section className="rounded-3xl border border-[var(--brand-primary)]/40 bg-[var(--bg-surface)] p-5 shadow-xl shadow-black/40">
            {workspaceRoute ? (
              <div className="space-y-3 text-center">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
                  <CheckCircle2 className="h-6 w-6" />
                </span>
                <h2 className="text-lg font-extrabold">Welcome Back!</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Open your workouts, attendance &amp; membership dashboard.
                </p>
                <Link
                  href={workspaceRoute}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] py-3 text-xs font-extrabold text-black"
                >
                  <span>Open My Workspace</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-extrabold tracking-tight">Member &amp; Staff Login</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Enter your mobile number or login ID and password to continue.
                  </p>
                </div>

                {loginError ? (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-300"
                  >
                    {loginError}
                  </div>
                ) : null}

                {confirmDeviceReplace ? (
                  <div
                    role="alertdialog"
                    aria-label="Active session on another device"
                    className="space-y-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3.5 text-xs"
                  >
                    <p className="font-extrabold text-amber-300">
                      Already Logged In on Another Device
                    </p>
                    <p className="leading-relaxed text-amber-100/90">
                      This account is currently logged in on another device. If you continue here,
                      the previous device will be automatically logged out.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          setConfirmDeviceReplace(false);
                          setPassword('');
                        }}
                        className="rounded-xl border border-white/20 bg-black/40 py-2 font-bold text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void submitInlineLogin(true)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-primary)] py-2 font-extrabold text-black disabled:opacity-75"
                      >
                        {submitting ? (
                          <Dumbbell className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          'OK, Continue'
                        )}
                      </button>
                    </div>
                  </div>
                ) : null}

                <form onSubmit={(e) => handleInlineLogin(e)} className="space-y-3 text-xs">
                  <div>
                    <label
                      htmlFor="home-login-identifier"
                      className="mb-1 block font-semibold text-[var(--text-secondary)]"
                    >
                      Mobile Number / Login ID
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
                      <input
                        id="home-login-identifier"
                        name="identifier"
                        type="text"
                        autoComplete="username"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="Mobile number, email, or Login ID"
                        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] py-2.5 pl-9 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="home-login-password"
                      className="mb-1 block font-semibold text-[var(--text-secondary)]"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
                      <input
                        id="home-login-password"
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] py-2.5 pl-9 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] py-2.5 text-xs font-extrabold text-black shadow-lg shadow-yellow-500/20 transition hover:brightness-110 disabled:opacity-75"
                  >
                    {submitting ? (
                      <>
                        <Dumbbell className="h-4 w-4 animate-spin" />
                        <span>Signing in...</span>
                      </>
                    ) : (
                      'Sign In'
                    )}
                  </button>
                </form>

                <div className="space-y-2 border-t border-[var(--border-default)] pt-3">
                  <Link
                    href="/register"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--brand-primary)]/50 bg-[var(--brand-primary)]/10 py-2.5 text-xs font-extrabold text-[var(--brand-primary)] transition hover:bg-[var(--brand-primary)]/20"
                  >
                    <UserPlus className="h-4 w-4" />
                    <span>Sign Up / Register</span>
                  </Link>
                </div>
              </div>
            )}
          </section>

          {/* COACH SHAHIR SPOTLIGHT — Auto-Sliding Real Photos */}
          <section className="overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
            <div className="relative h-96 overflow-hidden bg-black">
              {coachSlides.map((slide, idx) => (
                <img
                  key={slide.src}
                  src={slide.src}
                  alt={slide.alt}
                  className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-700 ${
                    idx === coachSlideIdx ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              ))}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-transparent" />

              <div className="absolute left-3 top-3 rounded-full border border-[var(--brand-primary)]/60 bg-black/80 px-3 py-1 backdrop-blur">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--brand-primary)]">
                  15+ Years Exp at Professional Training
                </p>
              </div>

              <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-2">
                <div>
                  <p className="text-3xl font-extrabold leading-none tracking-tight text-white drop-shadow">
                    SHAHIR
                  </p>
                  <p className="mt-1 text-xs font-bold text-[var(--brand-primary)]">
                    Head Gym Trainer · Body-Type Diet Coach
                  </p>
                </div>

                <div className="flex items-center gap-1.5 pb-1">
                  {coachSlides.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      aria-label={`Show coach photo ${idx + 1}`}
                      onClick={() => setCoachSlideIdx(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === coachSlideIdx ? 'w-5 bg-[var(--brand-primary)]' : 'w-2 bg-white/50'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-3 p-5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-primary)]/15 px-3 py-1 text-[11px] font-bold text-[var(--brand-primary)]">
                <Trophy className="h-3.5 w-3.5" />
                <span>Meet Your Head Coach</span>
              </div>

              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                With over 15+ years of real gym floor experience, Coach Shahir personally trains
                beginners through advanced lifters. Every workout split and Indian diet plan is
                built around your exact body type, daily routine, and transformation goal — safely
                and sustainably.
              </p>

              <div className="grid gap-2 pt-1">
                {[
                  '15+ Years Hands-On Gym Training',
                  'Professional Diet Plan Based on Your Body Type',
                  'Fat Loss, Lean Muscle & Strength Transformations',
                  'Strict Form, Posture & Injury-Safe Progression',
                ].map((point) => (
                  <div key={point} className="flex items-center gap-2 text-xs font-semibold">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
                    <span>{point}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* NUTRITION & TRAINING MATTER */}
          <section className="overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
            <img
              src="/images/diet-nutrition.jpg"
              alt="Personalized Indian fitness meal prep"
              className="h-52 w-full object-cover"
            />
            <div className="space-y-2 p-5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--brand-primary)]">
                <Apple className="h-4 w-4" />
                <span>Real Indian Nutrition — Built for Your Body</span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Diet changes from person to person and body to body. We calculate your meal plan
                using your body type, body fat percentage, weight, and daily schedule — balancing
                home-cooked Indian protein, clean carbs, healthy fats, and hydration. Both Coach /
                Owner and Member can add or edit timed meals anytime inside the app.
              </p>
            </div>
          </section>

          {/* PROGRAMS WITH PHOTOS & RICH MATTER */}
          <section className="space-y-3">
            <h2 className="px-1 text-sm font-extrabold uppercase tracking-wider text-[var(--brand-primary)]">
              Training Programs
            </h2>
            {programs.map((prog) => (
              <div
                key={prog.title}
                className="overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]"
              >
                <img
                  src={prog.image}
                  alt={prog.title}
                  className="h-36 w-full object-cover"
                />
                <div className="space-y-2 p-4">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)]/15">
                      {prog.icon}
                    </span>
                    <h3 className="text-sm font-extrabold">{prog.title}</h3>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {prog.desc}
                  </p>
                  <ul className="space-y-1 pt-0.5 text-[11px] text-[var(--text-primary)]">
                    {prog.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--brand-primary)]" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </section>

          {/* WHY TFC I GYM */}
          <section className="space-y-2.5 rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--brand-primary)]">
              <Award className="h-4 w-4" />
              <span>Why Train at TFC I GYM?</span>
            </div>
            <ul className="space-y-2 text-xs text-[var(--text-secondary)]">
              <li>• Dedicated morning &amp; evening batches with real floor supervision.</li>
              <li>• Digital membership card, QR attendance check-in &amp; renewal tracking.</li>
              <li>• Body-type diet adjustments as your physique progresses month by month.</li>
              <li>• Friendly, focused community where discipline beats excuses.</li>
            </ul>
          </section>

          {/* SINGLE COMPACT INSTALL APP CARD (No duplicate banners, no "PWA" mention) */}
          <PwaInstallBanner />

          {/* FOOTER WITH WHATSAPP COACH CHAT + INSTAGRAM */}
          <footer className="space-y-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 text-xs text-[var(--text-secondary)]">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
                <ShieldCheck className="h-4 w-4 text-[var(--brand-primary)]" />
                TFC I GYM — Twenty First Century Indian Gym
              </span>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  Open Daily · Morning &amp; Evening
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  Coach Shahir (15+ yrs)
                </span>
              </div>
            </div>

            {/* Direct Coach WhatsApp CTA */}
            <div className="space-y-2.5 border-t border-[var(--border-default)] pt-3">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-primary)]">
                Contact Us
              </p>

              <a
                href="https://wa.me/919581215147?text=Hi%20Coach%20Shahir%2C%20I%20want%20to%20join%20TFC%20I%20GYM!"
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 py-3 text-xs font-extrabold text-emerald-300 transition hover:bg-emerald-500/25"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Chat with the Coach Right Now</span>
              </a>

              <div className="space-y-1.5 pt-1">
                <a
                  href="https://instagram.com/tfcigym_official"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-pink-500/50 bg-pink-500/15 px-4 py-2.5 text-xs font-extrabold text-pink-300 transition hover:bg-pink-500/25"
                >
                  <Instagram className="h-4 w-4" />
                  <span>Instagram — @tfcigym_official</span>
                </a>
                <p className="text-center text-[11px] text-[var(--text-secondary)]">
                  Click to see the Instagram profile for transformations, workouts &amp; gym updates.
                </p>
              </div>

              <div className="space-y-1.5 pt-1">
                <a
                  href="mailto:twentyfirstcenturyindiangym@gmail.com"
                  className="flex items-center gap-2 break-all text-xs text-[var(--text-primary)] transition hover:text-[var(--brand-primary)]"
                >
                  <Mail className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
                  <span>twentyfirstcenturyindiangym@gmail.com</span>
                </a>
                <a
                  href="tel:+919581215147"
                  className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] transition hover:text-[var(--brand-primary)]"
                >
                  <Phone className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
                  <span>+91 95812 15147</span>
                </a>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--border-default)] pt-3">
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-xl border border-[var(--brand-primary)]/60 bg-[var(--brand-primary)]/10 px-4 py-2.5 text-xs font-extrabold text-[var(--brand-primary)] transition hover:bg-[var(--brand-primary)]/20"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center justify-center rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-xs font-extrabold text-black shadow-lg shadow-yellow-500/20 transition hover:brightness-110"
              >
                Register
              </Link>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
