import type { Locale } from '@gym/types';
import type { PortraitExerciseDetail } from '@gym/ui';

export interface MemberCopy {
  brandAccent: string;
  brandSub: string;
  heroLine1: string;
  heroLine2: string;
  heroSub: string;
  heroCta: string;
  quickActions: string;
  seeAll: string;
  viewAll: string;
  qaWorkouts: string;
  qaProgress: string;
  qaNutrition: string;
  qaBook: string;
  todaysWorkout: string;
  membershipTitle: string;
  qrCheckIn: string;
  qrModalTitle: string;
  qrModalHint: string;
  yourProgress: string;
  thisWeek: string;
  workoutsLabel: string;
  caloriesLabel: string;
  streakLabel: string;
  waterSleepTitle: string;
  waterLabel: string;
  sleepLabel: string;
  upcomingSession: string;
  confirm: string;
  confirmed: string;
  announcementsTitle: string;
  strengthMode: string;
  recoveryMode: string;
  programsTitle: string;
  exerciseLibraryTitle: string;
  nutritionTitle: string;
  macrosTitle: string;
  assignedPlanTitle: string;
  dailyMealsTitle: string;
  logFoodCta: string;
  dietMarketplaceTitle: string;
  trackersTitle: string;
  trackersSubtitle: string;
  profileTitle: string;
  paymentHistoryTitle: string;
  personalInfoTitle: string;
  goalsTitle: string;
  preferencesTitle: string;
  securityPreviewTitle: string;
}

const COPY: Record<Locale, MemberCopy> = {
  en: {
    brandAccent: 'TFC I',
    brandSub: 'TWENTY FIRST CENTURY INDIAN GYM',
    heroLine1: 'Stronger',
    heroLine2: 'Than Yesterday',
    heroSub: 'Train. Track. Achieve.',
    heroCta: 'Start Workout',
    quickActions: 'Quick Actions',
    seeAll: 'See All',
    viewAll: 'View All',
    qaWorkouts: 'My Workouts',
    qaProgress: 'Track Progress',
    qaNutrition: 'Nutrition',
    qaBook: 'Book Session',
    todaysWorkout: "Today's Workout",
    membershipTitle: 'Membership Pass',
    qrCheckIn: 'QR Check-In',
    qrModalTitle: 'Gym Entry QR Pass',
    qrModalHint: 'Present this dynamic member pass at the front desk scanner (M3 live QR binding).',
    yourProgress: 'Your Progress',
    thisWeek: 'This Week',
    workoutsLabel: 'Workouts',
    caloriesLabel: 'Calories',
    streakLabel: '12-Day Streak',
    waterSleepTitle: 'Hydration & Recovery',
    waterLabel: 'Water',
    sleepLabel: 'Sleep',
    upcomingSession: 'Upcoming Session',
    confirm: 'Confirm',
    confirmed: 'Confirmed',
    announcementsTitle: 'Announcements & Reminders',
    strengthMode: 'Strength Mode',
    recoveryMode: 'Recovery Mode',
    programsTitle: 'Workout Programs',
    exerciseLibraryTitle: 'Exercise Library',
    nutritionTitle: 'Nutrition & Diet',
    macrosTitle: 'Daily Macro Targets',
    assignedPlanTitle: 'Trainer-Assigned Diet Plan',
    dailyMealsTitle: 'Today’s Meals',
    logFoodCta: '+ Log Meal',
    dietMarketplaceTitle: 'Diet Plans Marketplace',
    trackersTitle: '16 Health & Fitness Trackers',
    trackersSubtitle: 'Tap + to log daily progress against your targets.',
    profileTitle: 'Member Profile',
    paymentHistoryTitle: 'Payment History (Ordinary Receipts)',
    personalInfoTitle: 'Personal Information',
    goalsTitle: 'Fitness Goals',
    preferencesTitle: 'Preferences & Theme',
    securityPreviewTitle: 'M2-B5 RBAC & Session Security Preview',
  },
  te: {
    brandAccent: 'TFC I',
    brandSub: 'ట్వంటీ ఫస్ట్ సెంచరీ ఇండియన్ జిమ్',
    heroLine1: 'నిన్నటి కంటే',
    heroLine2: 'మరింత బలంగా',
    heroSub: 'శిక్షణ. ట్రాక్. విజయం.',
    heroCta: 'వర్కౌట్ ప్రారంభించు',
    quickActions: 'త్వరిత చర్యలు',
    seeAll: 'అన్నీ చూడు',
    viewAll: 'అన్నీ చూడు',
    qaWorkouts: 'నా వర్కౌట్లు',
    qaProgress: 'ప్రోగ్రెస్ ట్రాక్',
    qaNutrition: 'పోషకాహారం',
    qaBook: 'సెషన్ బుక్',
    todaysWorkout: 'నేటి వర్కౌట్',
    membershipTitle: 'మెంబర్‌షిప్ పాస్',
    qrCheckIn: 'QR చెక్-ఇన్',
    qrModalTitle: 'జిమ్ ఎంట్రీ QR పాస్',
    qrModalHint: 'ఫ్రంట్ డెస్క్ స్కానర్ వద్ద ఈ మెంబర్ పాస్ చూపించండి.',
    yourProgress: 'మీ పురోగతి',
    thisWeek: 'ఈ వారం',
    workoutsLabel: 'వర్కౌట్లు',
    caloriesLabel: 'కేలరీలు',
    streakLabel: '12-రోజుల స్ట్రీక్',
    waterSleepTitle: 'నీరు & నిద్ర',
    waterLabel: 'నీరు',
    sleepLabel: 'నిద్ర',
    upcomingSession: 'రాబోయే సెషన్',
    confirm: 'నిర్ధారించు',
    confirmed: 'నిర్ధారించబడింది',
    announcementsTitle: 'ప్రకటనలు & రిమైండర్లు',
    strengthMode: 'స్ట్రెంత్ మోడ్',
    recoveryMode: 'రికవరీ మోడ్',
    programsTitle: 'వర్కౌట్ ప్రోగ్రామ్‌లు',
    exerciseLibraryTitle: 'వ్యాయామాల లైబ్రరీ',
    nutritionTitle: 'పోషకాహారం & డైట్',
    macrosTitle: 'రోజువారీ మాక్రో లక్ష్యాలు',
    assignedPlanTitle: 'ట్రైనర్ కేటాయించిన డైట్ ప్లాన్',
    dailyMealsTitle: 'నేటి భోజనాలు',
    logFoodCta: '+ భోజనం నమోదు',
    dietMarketplaceTitle: 'డైట్ ప్లాన్స్ మార్కెట్‌ప్లేస్',
    trackersTitle: '16 ఆరోగ్య & ఫిట్‌నెస్ ట్రాకర్లు',
    trackersSubtitle: 'రోజువారీ పురోగతి నమోదు చేయడానికి + నొక్కండి.',
    profileTitle: 'సభ్యుని ప్రొఫైల్',
    paymentHistoryTitle: 'చెల్లింపు చరిత్ర (రసీదులు)',
    personalInfoTitle: 'వ్యక్తిగత వివరాలు',
    goalsTitle: 'ఫిట్‌నెస్ లక్ష్యాలు',
    preferencesTitle: 'ప్రాధాన్యతలు & థీమ్',
    securityPreviewTitle: 'M2-B5 RBAC & సెషన్ సెక్యూరిటీ ప్రివ్యూ',
  },
};

export function getMemberCopy(locale: Locale): MemberCopy {
  return COPY[locale];
}

export interface ExerciseLibraryItem extends PortraitExerciseDetail {
  mode: 'STRENGTH' | 'RECOVERY';
  targetMuscle: string;
}

export const EXERCISE_LIBRARY: ExerciseLibraryItem[] = [
  {
    id: 'ex-incline-db-press',
    mode: 'STRENGTH',
    name: 'Incline Dumbbell Press',
    targetMuscle: 'Upper Chest · Shoulders',
    difficulty: 'Intermediate',
    durationLabel: '0:45 demo',
    sets: '4',
    reps: '8–10',
    restSeconds: 90,
    videoUrl: null,
    instructions: [
      'Set bench to 30° incline and plant feet firmly on the floor.',
      'Press dumbbells upward with wrists stacked directly over elbows.',
      'Lower slowly for 3 seconds until elbows reach chest line.',
    ],
    posture: 'Scapulae retracted and depressed; neutral lower back without excessive arch.',
    commonMistakes: ['Flaring elbows to 90°', 'Bouncing dumbbells at the bottom'],
    safetyNotes:
      'Use spotter or controlled eccentric on top set; stop if anterior shoulder pinches.',
  },
  {
    id: 'ex-goblet-squat',
    mode: 'STRENGTH',
    name: 'Dumbbell Goblet Squat',
    targetMuscle: 'Quads · Glutes · Core',
    difficulty: 'Beginner',
    durationLabel: '0:40 demo',
    sets: '4',
    reps: '12',
    restSeconds: 75,
    videoUrl: null,
    instructions: [
      'Hold dumbbell vertically against upper chest with elbows tucked.',
      'Sit hips down between knees while keeping chest tall.',
      'Drive through mid-foot to stand and lock hips.',
    ],
    posture: 'Torso upright, knees tracking over second/third toe.',
    commonMistakes: ['Heels lifting off floor', 'Knees caving inward'],
    safetyNotes: 'Keep core braced throughout descent.',
  },
  {
    id: 'ex-seated-row',
    mode: 'STRENGTH',
    name: 'Seated Cable Row',
    targetMuscle: 'Mid-Back · Lats',
    difficulty: 'Beginner',
    durationLabel: '0:35 demo',
    sets: '3',
    reps: '12',
    restSeconds: 60,
    videoUrl: null,
    instructions: [
      'Brace torso tall and pull handle toward lower ribs.',
      'Pause 1 second squeezing shoulder blades together.',
      'Extend arms under control without rounding spine.',
    ],
    posture: 'Neutral spine, shoulders down away from ears.',
    commonMistakes: ['Swinging torso backward', 'Shrugging traps'],
    safetyNotes: 'Avoid jerky momentum on heavy loads.',
  },
  {
    id: 'ex-thoracic-opener',
    mode: 'RECOVERY',
    name: 'Thoracic Open-Book Stretch',
    targetMuscle: 'Thoracic Spine · Chest',
    difficulty: 'All Levels',
    durationLabel: '0:50 demo',
    sets: '2',
    reps: '8 / side',
    restSeconds: 30,
    videoUrl: null,
    instructions: [
      'Lie on side with top knee bent at 90° on a foam roller.',
      'Rotate upper arm open toward the floor while exhaling.',
      'Hold 3 seconds at end range and return smoothly.',
    ],
    posture: 'Keep bent knee anchored so rotation comes from upper back.',
    commonMistakes: ['Lifting knee off roller', 'Forcing shoulder to floor'],
    safetyNotes: 'Move only within pain-free range of motion.',
  },
  {
    id: 'ex-hip-90-90',
    mode: 'RECOVERY',
    name: '90/90 Hip Mobility Flow',
    targetMuscle: 'Hips · Glutes',
    difficulty: 'All Levels',
    durationLabel: '0:55 demo',
    sets: '2',
    reps: '10 switches',
    restSeconds: 30,
    videoUrl: null,
    instructions: [
      'Sit with front and rear knees bent at 90° angles.',
      'Rotate knees smoothly to the opposite side keeping chest tall.',
    ],
    posture: 'Tall spine; use hands lightly behind hips if needed.',
    commonMistakes: ['Collapsing lower back', 'Rushing transitions'],
    safetyNotes: 'Keep slow nasal breathing throughout.',
  },
];

export interface TrackerSeed {
  id: string;
  title: string;
  value: number;
  target: number;
  step: number;
  unit: string;
}

export const INITIAL_TRACKERS: TrackerSeed[] = [
  { id: 'water', title: 'Water Intake', value: 2.4, target: 3.5, step: 0.25, unit: 'L' },
  { id: 'sleep', title: 'Sleep Duration', value: 7.2, target: 8.0, step: 0.5, unit: 'hrs' },
  { id: 'weight', title: 'Body Weight', value: 74.5, target: 73.0, step: -0.2, unit: 'kg' },
  { id: 'body_fat', title: 'Body Fat', value: 16.4, target: 15.0, step: -0.2, unit: '%' },
  { id: 'calories', title: 'Calories', value: 1840, target: 2400, step: 150, unit: 'kcal' },
  { id: 'protein', title: 'Protein', value: 128, target: 160, step: 10, unit: 'g' },
  { id: 'carbs', title: 'Carbohydrates', value: 195, target: 250, step: 20, unit: 'g' },
  { id: 'fats', title: 'Healthy Fats', value: 54, target: 70, step: 5, unit: 'g' },
  { id: 'steps', title: 'Daily Steps', value: 7850, target: 10000, step: 500, unit: 'steps' },
  { id: 'active_min', title: 'Active Minutes', value: 48, target: 60, step: 10, unit: 'min' },
  { id: 'volume', title: 'Workout Volume', value: 6420, target: 8000, step: 400, unit: 'kg' },
  { id: 'rhr', title: 'Resting HR', value: 58, target: 56, step: -1, unit: 'bpm' },
  { id: 'chest', title: 'Chest', value: 102, target: 104, step: 0.5, unit: 'cm' },
  { id: 'waist', title: 'Waist', value: 81, target: 78, step: -0.5, unit: 'cm' },
  { id: 'arms', title: 'Arms', value: 37.5, target: 39, step: 0.2, unit: 'cm' },
  { id: 'energy', title: 'Energy & Mood', value: 8, target: 10, step: 1, unit: '/10' },
];
