'use client';

export type SplitMode = 'SINGLE' | 'COMBINATION';
export type PlanHorizon = 'DAY' | 'WEEK' | 'MONTH';

export interface DietMealItem {
  id: string;
  time: string; // e.g. "09:00 AM"
  meal: string;
  qty: string;
  macros: string;
  assignedBy: 'OWNER' | 'MEMBER';
}

export interface TimedReminderItem {
  id: string;
  time24: string; // HH:mm e.g. "05:00"
  label: string;
  message: string; // Starts with "Hey Hero, "
  category: 'WAKE' | 'PRE_WORKOUT' | 'DIET' | 'WATER' | 'CUSTOM';
  enabled: boolean;
  editedBy: 'OWNER' | 'SYSTEM';
}

export interface WorkoutPlannerState {
  splitMode: SplitMode;
  horizon: PlanHorizon;
  daySchedule: Record<string, string>; // Mon..Sun -> muscle key
  bodyType: 'Ectomorph (Lean)' | 'Mesomorph (Athletic)' | 'Endomorph (Fat Loss)';
  bodyFatPercent: string;
}

export const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export const SINGLE_MUSCLE_OPTIONS = [
  'Chest',
  'Back',
  'Shoulders',
  'Arms',
  'Legs',
  'Core & Abs',
  'Rest & Recovery',
] as const;

export const COMBINATION_MUSCLE_OPTIONS = [
  'Chest + Triceps',
  'Back + Biceps',
  'Legs + Shoulders',
  'Upper Body + Core',
  'Core & Stomach',
  'Full Body',
  'Rest & Recovery',
] as const;

export const DEFAULT_SINGLE_SCHEDULE: Record<string, string> = {
  Mon: 'Chest',
  Tue: 'Back',
  Wed: 'Shoulders',
  Thu: 'Arms',
  Fri: 'Legs',
  Sat: 'Core & Abs',
  Sun: 'Rest & Recovery',
};

export const DEFAULT_COMBO_SCHEDULE: Record<string, string> = {
  Mon: 'Chest + Triceps',
  Tue: 'Back + Biceps',
  Wed: 'Core & Stomach',
  Thu: 'Legs + Shoulders',
  Fri: 'Upper Body + Core',
  Sat: 'Full Body',
  Sun: 'Rest & Recovery',
};

export const DEFAULT_DIET_PLAN: DietMealItem[] = [
  {
    id: 'd-0530',
    time: '05:30 AM',
    meal: '1 Banana + Warm Water (Pre-Workout)',
    qty: '1 medium banana + 1 glass',
    macros: '105 kcal',
    assignedBy: 'OWNER',
  },
  {
    id: 'd-0900',
    time: '09:00 AM',
    meal: '4 Eggs / 100g Paneer + Oats (Breakfast)',
    qty: '1 bowl + protein',
    macros: '480 kcal · 32g P',
    assignedBy: 'OWNER',
  },
  {
    id: 'd-1100',
    time: '11:00 AM',
    meal: 'Sprouts / Apple + 6 Soaked Almonds',
    qty: '1 small bowl',
    macros: '170 kcal · 9g P',
    assignedBy: 'OWNER',
  },
  {
    id: 'd-1330',
    time: '01:30 PM',
    meal: 'Steamed Rice / 2 Chapati + Chicken / Dal + Curd',
    qty: 'Full plate',
    macros: '620 kcal · 40g P',
    assignedBy: 'OWNER',
  },
  {
    id: 'd-1630',
    time: '04:30 PM',
    meal: 'Roasted Chana / Boiled Corn + Black Coffee',
    qty: '1 handful',
    macros: '180 kcal · 10g P',
    assignedBy: 'OWNER',
  },
  {
    id: 'd-2000',
    time: '08:00 PM',
    meal: 'Grilled Chicken / Paneer + Millets + Greens',
    qty: '1 bowl',
    macros: '510 kcal · 42g P',
    assignedBy: 'OWNER',
  },
];

export const DEFAULT_REMINDERS: TimedReminderItem[] = [
  {
    id: 'r-0500',
    time24: '05:00',
    label: 'Morning Wake-Up Alarm',
    message: "Hey Hero, time to wake up! Let's start the day strong and get ready for the gym.",
    category: 'WAKE',
    enabled: true,
    editedBy: 'SYSTEM',
  },
  {
    id: 'r-0530',
    time24: '05:30',
    label: 'Pre-Workout Fuel',
    message: "Hey Hero, it's gym time dude! Eat a banana or light snack before you hit TFC I GYM.",
    category: 'PRE_WORKOUT',
    enabled: true,
    editedBy: 'OWNER',
  },
  {
    id: 'r-0900',
    time24: '09:00',
    label: 'Breakfast Reminder',
    message: 'Hey Hero, breakfast time! Follow your body-type diet plan for clean morning protein.',
    category: 'DIET',
    enabled: true,
    editedBy: 'OWNER',
  },
  {
    id: 'r-1100',
    time24: '11:00',
    label: 'Mid-Morning Snack',
    message: 'Hey Hero, mid-morning fuel! Have your sprouts, fruit, or soaked almonds on time.',
    category: 'DIET',
    enabled: true,
    editedBy: 'OWNER',
  },
  {
    id: 'r-1330',
    time24: '13:30',
    label: 'Lunch Reminder',
    message: 'Hey Hero, lunch time! Balance your rice/chapati with protein, veggies, and curd.',
    category: 'DIET',
    enabled: true,
    editedBy: 'OWNER',
  },
  {
    id: 'r-2000',
    time24: '20:00',
    label: 'Dinner Reminder',
    message: 'Hey Hero, dinner time! Keep it protein-rich and light for overnight muscle recovery.',
    category: 'DIET',
    enabled: true,
    editedBy: 'OWNER',
  },
];

export const WATER_REMINDER_DEFAULT = {
  enabled: true,
  intervalHours: 2,
  message: 'Hey Hero, time to drink a glass of water! Stay hydrated for better strength and recovery.',
};

const DIET_KEY = 'tfci_diet_plan_v2';
const REMINDERS_KEY = 'tfci_reminders_v2';
const WATER_REMINDER_KEY = 'tfci_water_reminder_v2';
const WORKOUT_PLANNER_KEY = 'tfci_workout_planner_v2';

export function formatTime24To12(time24: string): string {
  const [hStr = '00', mStr = '00'] = time24.split(':');
  let h = Number(hStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${String(h).padStart(2, '0')}:${mStr} ${suffix}`;
}

export function ensureHeroPrefix(msg: string): string {
  const trimmed = msg.trim();
  if (!trimmed) return 'Hey Hero, stay on track!';
  if (/^hey\s+hero\b/i.test(trimmed)) return trimmed;
  return `Hey Hero, ${trimmed}`;
}

export function loadDietPlan(): DietMealItem[] {
  if (typeof window === 'undefined') return DEFAULT_DIET_PLAN;
  try {
    const raw = window.localStorage.getItem(DIET_KEY);
    if (!raw) return DEFAULT_DIET_PLAN;
    const parsed = JSON.parse(raw) as DietMealItem[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_DIET_PLAN;
  } catch {
    return DEFAULT_DIET_PLAN;
  }
}

export function saveDietPlan(items: DietMealItem[]): void {
  try {
    window.localStorage.setItem(DIET_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

export function loadReminders(): TimedReminderItem[] {
  if (typeof window === 'undefined') return DEFAULT_REMINDERS;
  try {
    const raw = window.localStorage.getItem(REMINDERS_KEY);
    if (!raw) return DEFAULT_REMINDERS;
    const parsed = JSON.parse(raw) as TimedReminderItem[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_REMINDERS;
  } catch {
    return DEFAULT_REMINDERS;
  }
}

export function saveReminders(items: TimedReminderItem[]): void {
  try {
    window.localStorage.setItem(REMINDERS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

export function loadWaterReminder(): typeof WATER_REMINDER_DEFAULT {
  if (typeof window === 'undefined') return WATER_REMINDER_DEFAULT;
  try {
    const raw = window.localStorage.getItem(WATER_REMINDER_KEY);
    if (!raw) return WATER_REMINDER_DEFAULT;
    const parsed = JSON.parse(raw) as Partial<typeof WATER_REMINDER_DEFAULT>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      intervalHours: 2,
      message: ensureHeroPrefix(parsed.message ?? WATER_REMINDER_DEFAULT.message),
    };
  } catch {
    return WATER_REMINDER_DEFAULT;
  }
}

export function saveWaterReminder(state: typeof WATER_REMINDER_DEFAULT): void {
  try {
    window.localStorage.setItem(WATER_REMINDER_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function loadWorkoutPlanner(): WorkoutPlannerState {
  const fallback: WorkoutPlannerState = {
    splitMode: 'COMBINATION',
    horizon: 'WEEK',
    daySchedule: { ...DEFAULT_COMBO_SCHEDULE },
    bodyType: 'Mesomorph (Athletic)',
    bodyFatPercent: '18',
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(WORKOUT_PLANNER_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<WorkoutPlannerState>;
    const splitMode: SplitMode = parsed.splitMode === 'SINGLE' ? 'SINGLE' : 'COMBINATION';
    const horizon: PlanHorizon =
      parsed.horizon === 'DAY' || parsed.horizon === 'MONTH' ? parsed.horizon : 'WEEK';
    return {
      splitMode,
      horizon,
      daySchedule:
        parsed.daySchedule && typeof parsed.daySchedule === 'object'
          ? parsed.daySchedule
          : splitMode === 'SINGLE'
            ? { ...DEFAULT_SINGLE_SCHEDULE }
            : { ...DEFAULT_COMBO_SCHEDULE },
      bodyType: parsed.bodyType ?? fallback.bodyType,
      bodyFatPercent: parsed.bodyFatPercent ?? fallback.bodyFatPercent,
    };
  } catch {
    return fallback;
  }
}

export function saveWorkoutPlanner(state: WorkoutPlannerState): void {
  try {
    window.localStorage.setItem(WORKOUT_PLANNER_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function triggerLocalNotification(title: string, body: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    new Notification(title, {
      body: ensureHeroPrefix(body),
      icon: '/images/app-logo.png',
    });
    return true;
  } catch {
    return false;
  }
}
