'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Apple,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Flame,
  HeartPulse,
  Instagram,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { getDictionary } from '@gym/localization';
import { useAuthSession } from '../components/AuthSessionProvider';
import { PwaInstallBanner } from '../components/PwaInstallBanner';
import { resolveWorkspaceRouteForRoles } from '../lib/unified-auth';

export default function PublicHomepage() {
  const router = useRouter();
  const { session, apiBaseUrl, establishSession } = useAuthSession();
  const workspaceRoute = session.accessToken ? resolveWorkspaceRouteForRoles(session.roles) : null;
  const t = getDictionary('en').unifiedPwa;
  const isTe = false;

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

  // Inline Login form state (Phone/Number + Password right on homepage)
  const [gymSlug, setGymSlug] = useState(process.env.NEXT_PUBLIC_DEFAULT_GYM_SLUG ?? 'tfci-gym');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleInlineLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          gymSlug: gymSlug.trim() || 'tfci-gym',
          identifier: identifier.trim(),
          password,
        }),
      });
      setPassword('');
      const json = (await res.json()) as {
        data?: { accessToken?: string; authLevel?: string };
        message?: string;
      };
      if (!res.ok || !json.data?.accessToken) {
        setLoginError(json.message ?? `Login failed (${res.status}). Use full login for OTP/MFA.`);
        return;
      }
      if (json.data.authLevel && json.data.authLevel !== 'FULL') {
        router.push('/login');
        return;
      }
      const next = await establishSession(json.data.accessToken);
      router.push(resolveWorkspaceRouteForRoles(next.roles) ?? '/app');
    } catch {
      setPassword('');
      setLoginError('Unable to reach server. Please check connection or try the Login page.');
    } finally {
      setSubmitting(false);
    }
  }

  const highlights = [
    { value: '15+', label: isTe ? 'సంవత్సరాల అనుభవం' : 'Years Coaching Experience' },
    { value: '100%', label: isTe ? 'బాడీ బట్టి డైట్ ప్లాన్' : 'Body-Type Custom Diet' },
    { value: '2', label: isTe ? 'ట్రైనింగ్ మోడ్‌లు' : 'Strength & Recovery Modes' },
    { value: 'PWA', label: isTe ? 'డైరెక్ట్ మొబైల్ యాప్' : 'Direct Home-Screen App' },
  ];

  const programs = [
    {
      icon: <Flame className="h-5 w-5 text-[var(--brand-primary)]" />,
      title: isTe ? 'స్ట్రెంగ్త్ & మజిల్ బిల్డింగ్' : 'Strength & Hypertrophy',
      desc: t.strengthModeBody,
    },
    {
      icon: <Apple className="h-5 w-5 text-[var(--brand-primary)]" />,
      title: isTe ? 'ప్రొఫెషనల్ డైట్ కోచింగ్' : 'Body-Type Diet Nutrition',
      desc: isTe
        ? 'మీ బాడీ టైప్, బరువు మరియు గోల్ బట్టి ఇండియన్ ఫుడ్‌తో ప్రాక్టికల్ డైట్ ప్లాన్.'
        : 'Customized Indian nutrition plans tailored to your body type, metabolism, and daily routine — fat loss or muscle gain.',
    },
    {
      icon: <HeartPulse className="h-5 w-5 text-[var(--brand-primary)]" />,
      title: isTe ? 'ఫ్యాట్ లాస్ & రికవరీ' : 'Fat Loss & Recovery',
      desc: t.recoveryModeBody,
    },
  ];

  return (
    <div className="min-h-screen overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-md flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/images/app-logo.png"
              alt="TFC I Gym Dumbbell Logo"
              className="h-9 w-9 rounded-xl border border-[var(--brand-primary)]/40 object-cover shadow-md shadow-yellow-500/20"
            />
            <div>
              <span className="block text-base font-extrabold leading-none tracking-tight">
                TFC <span className="text-[var(--brand-primary)]">I</span> GYM
              </span>
              <span className="block text-[10px] font-medium text-[var(--text-secondary)]">
                Twenty First Century Indian Gym
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <PwaInstallBanner compact />
            {workspaceRoute ? (
              <Link
                href={workspaceRoute}
                className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-extrabold text-black"
              >
                Open App
              </Link>
            ) : (
              <Link
                href="/login"
                className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-extrabold text-black shadow-md shadow-yellow-500/20"
              >
                Login
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-md space-y-5 px-4 py-4 pb-16">
        {/* Direct PWA Install Banner */}
        <PwaInstallBanner />

        {/* HERO + INLINE LOGIN SECTION (Phone-First Single Column) */}
        <section className="relative overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <img
            src="/images/gym-hero-floor.jpg"
            alt="TFC I Gym Floor"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25"
          />
          <div className="relative flex flex-col gap-5 bg-gradient-to-b from-black/80 via-black/75 to-black/85 p-5">
            {/* Gym Story */}
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brand-primary)]/50 bg-[var(--brand-primary)]/15 px-3 py-1 text-[11px] font-bold text-[var(--brand-primary)]">
                <Sparkles className="h-3.5 w-3.5" />
                {isTe
                  ? 'హెడ్ కోచ్ షాహిర్ · 15+ సంవత్సరాల అనుభవం'
                  : 'Led by Coach Shahir · 15+ Years Experience'}
              </span>

              <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-white">
                {isTe ? (
                  <>
                    మీ శరీరాన్ని మార్చుకోండి —{' '}
                    <span className="text-[var(--brand-primary)]">TFC I GYM</span> తో
                  </>
                ) : (
                  <>
                    Build Real Strength at{' '}
                    <span className="text-[var(--brand-primary)]">TFC I GYM</span>
                  </>
                )}
              </h1>

              <p className="text-xs leading-relaxed text-neutral-300">
                {isTe
                  ? '15+ సంవత్సరాల అనుభవం ఉన్న కోచ్ షాహిర్ అన్నయ్య ఆధ్వర్యంలో స్ట్రెంగ్త్ ట్రైనింగ్, ఫ్యాట్ లాస్ మరియు మీ బాడీ బట్టి ప్రొఫెషనల్ డైట్ ప్లాన్స్ — అన్నీ ఒకే స్మార్ట్ జిమ్ యాప్‌లో.'
                  : 'Serious strength training, fat-loss transformations, and personalized Indian diet coaching based on your exact body type — guided by Head Coach Shahir with 15+ years on the gym floor.'}
              </p>

              <div className="grid grid-cols-2 gap-2 pt-1">
                {highlights.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-white/10 bg-white/5 p-2.5 backdrop-blur-sm"
                  >
                    <p className="text-lg font-extrabold text-[var(--brand-primary)]">{item.value}</p>
                    <p className="text-[10px] text-neutral-300">{item.label}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* INLINE LOGIN BOX (Number + Password + Sign Up / Register below) */}
            <div>
              <div className="rounded-2xl border border-[var(--brand-primary)]/40 bg-[var(--bg-surface)]/95 p-5 shadow-2xl shadow-black/60 backdrop-blur-md">
                {workspaceRoute ? (
                  <div className="space-y-4 text-center">
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)]">
                      <CheckCircle2 className="h-6 w-6" />
                    </span>
                    <div>
                      <h2 className="text-lg font-extrabold">
                        {isTe ? 'మీరు లాగిన్ అయి ఉన్నారు' : 'You are Signed In'}
                      </h2>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        {isTe
                          ? 'మీ వర్క్‌అవుట్, అటెండెన్స్ & మెంబర్‌షిప్ డ్యాష్‌బోర్డ్‌కు వెళ్లండి.'
                          : 'Continue directly to your TFC I Gym workspace.'}
                      </p>
                    </div>
                    <Link
                      href={workspaceRoute}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 py-3 text-xs font-extrabold text-black"
                    >
                      <span>{isTe ? 'యాప్ డ్యాష్‌బోర్డ్ ఓపెన్ చేయండి' : 'Open My Workspace'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <h2 className="text-lg font-extrabold tracking-tight">
                        {isTe ? 'మెంబర్ & స్టాఫ్ లాగిన్' : 'Member & Staff Login'}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {isTe
                          ? 'మీ మొబైల్ నంబర్ / లాగిన్ ఐడి మరియు పాస్‌వర్డ్ ఎంటర్ చేయండి.'
                          : 'Sign in directly with your number or login ID and password.'}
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

                    <form onSubmit={(e) => void handleInlineLogin(e)} className="space-y-3 text-xs">
                      <div>
                        <label
                          htmlFor="home-login-identifier"
                          className="mb-1 block font-semibold text-[var(--text-secondary)]"
                        >
                          {isTe ? 'మొబైల్ నంబర్ / లాగిన్ ఐడి' : 'Mobile Number / Login ID'}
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
                            placeholder="+91 98765 43210 or Login ID"
                            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] py-2.5 pl-9 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--brand-primary)]"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="home-login-password"
                          className="mb-1 block font-semibold text-[var(--text-secondary)]"
                        >
                          {isTe ? 'పాస్‌వర్డ్' : 'Password'}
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

                      <input type="hidden" name="gymSlug" value={gymSlug} onChange={(e) => setGymSlug(e.target.value)} />

                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full rounded-xl bg-[var(--brand-primary)] py-2.5 text-xs font-extrabold text-black shadow-lg shadow-yellow-500/20 transition hover:brightness-110 disabled:opacity-60"
                      >
                        {submitting
                          ? isTe
                            ? 'లాగిన్ అవుతోంది...'
                            : 'Signing in...'
                          : isTe
                            ? 'లాగిన్ చేయండి'
                            : 'Sign In'}
                      </button>
                    </form>

                    {/* Sign Up / Register RIGHT BELOW Number & Password boxes */}
                    <div className="space-y-2 border-t border-[var(--border-default)] pt-3">
                      <Link
                        href="/register"
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--brand-primary)]/50 bg-[var(--brand-primary)]/10 py-2.5 text-xs font-extrabold text-[var(--brand-primary)] transition hover:bg-[var(--brand-primary)]/20"
                      >
                        <UserPlus className="h-4 w-4" />
                        <span>{isTe ? 'కొత్తగా చేరండి — సైన్ అప్ / రిజిస్టర్' : 'Sign Up / Register'}</span>
                      </Link>
                      <p className="text-center text-[11px] text-[var(--text-secondary)]">
                        {isTe ? 'OTP లేదా MFA లాగిన్ కావాలా?' : 'Need Phone OTP or Staff MFA?'}{' '}
                        <Link href="/login" className="font-semibold text-[var(--brand-primary)] underline">
                          {isTe ? 'లాగిన్ పేజ్ తెరవండి' : 'Open Login Page'}
                        </Link>
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* COACH SHAHIR SPOTLIGHT SECTION — Auto-Sliding Real Photos */}
        <section className="overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div className="flex flex-col">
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
              {/* Gradient scrim for crisp overlaid text */}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-transparent" />

              {/* Top-left Experience Badge */}
              <div className="absolute left-3 top-3 rounded-full border border-[var(--brand-primary)]/60 bg-black/80 px-3 py-1 backdrop-blur">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--brand-primary)]">
                  15+ Years Exp at Professional Training
                </p>
              </div>

              {/* Bottom Overlay: Name + Title directly ON the photo */}
              <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-2">
                <div>
                  <p className="text-3xl font-extrabold leading-none tracking-tight text-white drop-shadow">
                    SHAHIR
                  </p>
                  <p className="mt-1 text-xs font-bold text-[var(--brand-primary)]">
                    Head Gym Trainer · Body-Type Diet Coach
                  </p>
                </div>

                {/* Slide indicator dots */}
                <div className="flex items-center gap-1.5 pb-1">
                  {coachSlides.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      aria-label={`Show coach photo ${idx + 1}`}
                      onClick={() => setCoachSlideIdx(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === coachSlideIdx
                          ? 'w-5 bg-[var(--brand-primary)]'
                          : 'w-2 bg-white/50'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-3 p-5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-primary)]/15 px-3 py-1 text-[11px] font-bold text-[var(--brand-primary)]">
                <Trophy className="h-3.5 w-3.5" />
                <span>{isTe ? 'మీ హెడ్ కోచ్ & మెంటర్' : 'Meet Your Head Coach'}</span>
              </div>

              <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">
                Shahir <span className="text-[var(--brand-primary)]">— Senior Gym Trainer &amp; Diet Coach</span>
              </h2>

              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {isTe
                  ? 'షాహిర్ అన్నయ్యకు జిమ్ మరియు ఫిట్‌నెస్ రంగంలో 15+ సంవత్సరాలకు పైగా ప్రత్యక్ష అనుభవం ఉంది. బిగినర్స్ నుండి అడ్వాన్స్‌డ్ లిఫ్టర్స్ వరకు ప్రతి ఒక్కరి బాడీ టైప్, వయస్సు మరియు లైఫ్‌స్టైల్‌ను అర్థం చేసుకుని పర్సనల్ వర్క్‌అవుట్ మరియు ప్రొఫెషనల్ డైట్ ప్లాన్స్ ఇస్తారు.'
                  : 'With over 15+ years of hands-on gym floor experience, Coach Shahir personally guides members from day-one beginners to serious lifters. Every training plan and diet chart is built around your exact body type, daily schedule, and Indian food preferences — focused on safe, lasting transformations.'}
              </p>

              <div className="grid gap-3 pt-1 sm:grid-cols-2">
                {[
                  isTe ? '15+ సంవత్సరాల ప్రాక్టికల్ ట్రైనింగ్' : '15+ Years Hands-On Training',
                  isTe ? 'బాడీ టైప్ బట్టి ప్రొఫెషనల్ డైట్ ప్లాన్' : 'Custom Diet Based on Body Type',
                  isTe ? 'ఫ్యాట్ లాస్ & మజిల్ గెయిన్ గైడెన్స్' : 'Fat Loss & Lean Muscle Coaching',
                  isTe ? 'సరైన ఫామ్, పోశ్చర్ & ఇంజరీ ప్రివెన్షన్' : 'Form, Posture & Safe Progression',
                ].map((point) => (
                  <div key={point} className="flex items-center gap-2 text-xs font-semibold">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
                    <span>{point}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* PERSONALIZED NUTRITION & GALLERY */}
        <section className="flex flex-col gap-4">
          <div className="overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
            <img
              src="/images/diet-nutrition.jpg"
              alt="Personalized Indian fitness nutrition meal bowl"
              className="h-56 w-full object-cover"
            />
            <div className="space-y-2 p-5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--brand-primary)]">
                <Apple className="h-4 w-4" />
                <span>
                  {isTe ? 'బాడీ బట్టి ప్రొఫెషనల్ డైట్ ప్లాన్స్' : 'Professional Diet Plans for Your Body'}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {isTe
                  ? 'ఎక్స్‌పెన్సివ్ సప్లిమెంట్స్ లేదా కష్టమైన ఫుడ్స్ లేకుండా — మీ ఇంట్లో దొరికే హెల్తీ ఇండియన్ ఫుడ్‌తో ప్రోటీన్, కార్బ్స్ మరియు ఫ్యాట్స్ బ్యాలెన్స్ చేసి పర్సనల్ డైట్ షెడ్యూల్ అందిస్తాము.'
                  : 'Practical, affordable Indian meal planning tailored to your body type — balanced protein, carbs, and recovery nutrition without crash diets or unrealistic routines.'}
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
            <img
              src="/images/hero-athlete.jpg"
              alt="Athletic strength training at TFC I Gym"
              className="h-56 w-full object-cover"
            />
            <div className="space-y-2 p-5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--brand-primary)]">
                <Award className="h-4 w-4" />
                <span>
                  {isTe ? 'డిసిప్లిన్డ్ ట్రైనింగ్ వాతావరణం' : 'Serious Equipment & Smart Tracking'}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {isTe
                  ? 'QR అటెండెన్స్, డిజిటల్ మెంబర్‌షిప్ కార్డ్, వర్క్‌అవుట్ లైబ్రరీ మరియు ట్రైనర్ ఫాలో-అప్ అన్నీ ఒకే TFC I మొబైల్ యాప్‌లో అందుబాటులో ఉంటాయి.'
                  : 'Modern strength equipment paired with QR check-in attendance, digital membership cards, workout tracking, and direct trainer progress follow-up inside one installable app.'}
              </p>
            </div>
          </div>
        </section>

        {/* PROGRAMS GRID */}
        <section className="flex flex-col gap-3">
          {programs.map((prog) => (
            <div
              key={prog.title}
              className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-primary)]/15">
                {prog.icon}
              </span>
              <h3 className="mt-3 text-base font-extrabold">{prog.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {prog.desc}
              </p>
            </div>
          ))}
        </section>

        {/* FOOTER */}
        <footer className="space-y-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 text-xs text-[var(--text-secondary)]">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
              <ShieldCheck className="h-4 w-4 text-[var(--brand-primary)]" />
              TFC I GYM — Twenty First Century Indian Gym
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                Open Daily · Morning &amp; Evening Batches
              </span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                Coach Shahir (15+ yrs)
              </span>
            </div>
          </div>

          {/* Contact Us */}
          <div className="space-y-2.5 border-t border-[var(--border-default)] pt-3">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-primary)]">
              Contact Us
            </p>
            <div className="space-y-2">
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
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <a
                href="https://wa.me/919581215147"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25"
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp</span>
              </a>
              <a
                href="https://instagram.com/tfcigym_official"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-pink-500/50 bg-pink-500/15 px-3 py-2 text-xs font-bold text-pink-300 transition hover:bg-pink-500/25"
              >
                <Instagram className="h-4 w-4" />
                <span>Instagram</span>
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
      </main>
    </div>
  );
}
