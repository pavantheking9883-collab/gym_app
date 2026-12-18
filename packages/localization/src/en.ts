export const en = {
  common: {
    appName: 'IronPulse Gym Platform',
    loading: 'Loading...',
    retry: 'Try again',
    emptyTitle: 'Nothing here yet',
    emptyDescription: 'Content for this section will appear once configured.',
    errorTitle: 'Something went wrong',
    errorDescription: 'We could not load this section. Please try again.',
    offlineBanner: 'You are offline. Changes will sync when reconnected.',
    themeLight: 'Light',
    themeDark: 'Dark',
    languageLabel: 'Language',
  },
  memberNav: {
    home: 'Home',
    workout: 'Workout',
    nutrition: 'Nutrition',
    trackers: 'Trackers',
    profile: 'Profile',
  },
  trainerNav: {
    dashboard: 'Dashboard',
    members: 'My Members',
    workouts: 'Workouts',
    nutrition: 'Diet Plans',
    schedule: 'Schedule',
    messages: 'Messages',
  },
  adminNav: {
    overview: 'Overview',
    members: 'Members',
    trainers: 'Trainers',
    attendance: 'Attendance',
    billing: 'Billing',
    settings: 'Settings',
  },
  shell: {
    memberSubtitle: 'Member PWA Foundation (M1)',
    trainerSubtitle: 'Trainer Portal Foundation (M1)',
    adminSubtitle: 'Admin Dashboard Foundation (M1)',
    foundationNotice: 'Infrastructure & Design System shell ready. Business modules begin in M2+.',
  },
} as const;

export type Dictionary = {
  [K in keyof typeof en]: {
    [P in keyof (typeof en)[K]]: string;
  };
};
