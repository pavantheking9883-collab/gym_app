import type { Locale } from '@gym/types';

export interface MemberCopy {
  brandAccent: string;
  brandSub: string;
  heroCta: string;
  quickActions: string;
  seeAll: string;
  qaWorkouts: string;
  qaProgress: string;
  qaNutrition: string;
  qaProfile: string;
  todaysWorkout: string;
  membershipTitle: string;
  qrCheckIn: string;
  yourProgress: string;
  upcomingSession: string;
  announcementsTitle: string;
  strengthMode: string;
  recoveryMode: string;
  programsTitle: string;
  nutritionTitle: string;
  trackersTitle: string;
  profileTitle: string;
  paymentHistoryTitle: string;
  personalInfoTitle: string;
  preferencesTitle: string;
  securityPreviewTitle: string;
  notYetAvailable: string;
  backToHome: string;
  accountStatusLabel: string;
  membershipStatusLabel: string;
  memberCodeLabel: string;
  branchLabel: string;
  profileLoading: string;
  profileEmptyTitle: string;
  profileEmptyDesc: string;
  completeRegistrationLink: string;
  profileNetworkError: string;
  profileServerError: string;
  profileRetryBtn: string;
  profileEditTitle: string;
  profileFullNameLabel: string;
  profileDobLabel: string;
  profileGenderLabel: string;
  profileHeightCmLabel: string;
  profileEmergencyNameLabel: string;
  profileEmergencyPhoneLabel: string;
  profileSaveBtn: string;
  profileSavingBtn: string;
  profileResetBtn: string;
  profileSaveSuccess: string;
  profileOnboardingConsentNotice: string;
  profileValidationMessages: {
    invalidFullName: string;
    invalidDob: string;
    underageDob: string;
    invalidGender: string;
    invalidHeightCm: string;
    invalidEmergencyName: string;
    invalidEmergencyPhone: string;
    noChanges: string;
  };
  dashboardProfileTitle: string;
  dashboardMemberNameLabel: string;
  dashboardEditProfileLink: string;
  dashboardNutritionTitle: string;
  dashboardTrackersTitle: string;
  membershipUnavailableDesc: string;
  receiptsUnavailableDesc: string;
  attendanceUnavailableDesc: string;
  qrUnavailableDesc: string;
  workoutUnavailableDesc: string;
  nutritionUnavailableDesc: string;
  trackersUnavailableDesc: string;
  announcementsUnavailableDesc: string;
  sessionUnavailableDesc: string;
}

const COPY: Record<Locale, MemberCopy> = {
  en: {
    brandAccent: 'TFC I',
    brandSub: 'TWENTY FIRST CENTURY INDIAN GYM',
    heroCta: 'View Workouts',
    quickActions: 'Quick Actions',
    seeAll: 'Open',
    qaWorkouts: 'Workouts',
    qaProgress: 'Trackers',
    qaNutrition: 'Nutrition',
    qaProfile: 'Profile',
    todaysWorkout: "Today's Workout",
    membershipTitle: 'Membership Status & Expiry',
    qrCheckIn: 'QR Check-In',
    yourProgress: 'Attendance & Activity Summary',
    upcomingSession: 'Trainer Session',
    announcementsTitle: 'Announcements & Reminders',
    strengthMode: 'Strength Mode',
    recoveryMode: 'Recovery Mode',
    programsTitle: 'Workout Programs',
    nutritionTitle: 'Nutrition & Diet',
    trackersTitle: 'Health & Fitness Trackers',
    profileTitle: 'Member Profile',
    paymentHistoryTitle: 'Payment & Receipt History',
    personalInfoTitle: 'Account & Profile Information',
    preferencesTitle: 'Preferences & Theme',
    securityPreviewTitle: 'M2-B5 RBAC & Session Security Preview',
    notYetAvailable: 'Not yet available',
    backToHome: 'Back to Home',
    accountStatusLabel: 'Account Status',
    membershipStatusLabel: 'Membership Status',
    memberCodeLabel: 'Member Code',
    branchLabel: 'Branch ID',
    profileLoading: 'Loading member profile...',
    profileEmptyTitle: 'No Member Profile Found',
    profileEmptyDesc:
      'Your account does not have an onboarded member profile yet. Complete member onboarding via registration to create your profile.',
    completeRegistrationLink: 'Go to Member Registration',
    profileNetworkError: 'Network error while reaching the profile service. Please try again.',
    profileServerError: 'Unable to load or save your profile right now.',
    profileRetryBtn: 'Retry',
    profileEditTitle: 'Edit Personal Details',
    profileFullNameLabel: 'Full Name',
    profileDobLabel: 'Date of Birth (18+)',
    profileGenderLabel: 'Gender (Optional)',
    profileHeightCmLabel: 'Height in cm (50–260, Optional)',
    profileEmergencyNameLabel: 'Emergency Contact Name (Optional)',
    profileEmergencyPhoneLabel: 'Emergency Contact Phone (+91..., Optional)',
    profileSaveBtn: 'Save Changes',
    profileSavingBtn: 'Saving...',
    profileResetBtn: 'Reset',
    profileSaveSuccess: 'Profile updated successfully.',
    profileOnboardingConsentNotice:
      'Your account is in ONBOARDING status. Mandatory M2-C2 consents remain required before full member activation.',
    profileValidationMessages: {
      invalidFullName: 'Full name must be between 2 and 150 characters.',
      invalidDob: 'Please enter a valid date of birth (YYYY-MM-DD).',
      underageDob: 'Member profile is restricted to adults aged 18 and above.',
      invalidGender: 'Gender must be between 1 and 24 characters.',
      invalidHeightCm: 'Height must be a number between 50 and 260 cm.',
      invalidEmergencyName: 'Emergency contact name must be between 2 and 150 characters.',
      invalidEmergencyPhone: 'Emergency contact phone must be in strict E.164 format (+91...).',
      noChanges: 'Make at least one change before saving.',
    },
    dashboardProfileTitle: 'Member Identity & Account',
    dashboardMemberNameLabel: 'Member Name',
    dashboardEditProfileLink: 'Manage Profile',
    dashboardNutritionTitle: 'Nutrition Summary',
    dashboardTrackersTitle: 'Weight, Water & Sleep Trackers',
    membershipUnavailableDesc:
      'Membership status and expiry are not yet available until the backend membership API is integrated.',
    receiptsUnavailableDesc:
      'Payment and receipt history are not yet available until the backend billing API is integrated.',
    attendanceUnavailableDesc:
      'Attendance history and progress summaries are not yet available until the backend attendance API is integrated.',
    qrUnavailableDesc:
      'QR check-in and check-out are not yet available. No simulated check-in is performed.',
    workoutUnavailableDesc:
      'Workout plans and exercise history are not yet available until the backend workout API is integrated.',
    nutritionUnavailableDesc:
      'Diet plans, meal logs, and macro summaries are not yet available until the backend nutrition API is integrated.',
    trackersUnavailableDesc:
      'Water, sleep, body weight, measurements, and fitness trackers are not yet available until the backend tracker API is integrated.',
    announcementsUnavailableDesc:
      'Gym announcements and reminders are not yet available until the backend notifications API is integrated.',
    sessionUnavailableDesc:
      'Trainer session scheduling is not yet available until the backend scheduling API is integrated.',
  },
  te: {
    brandAccent: 'TFC I',
    brandSub: 'ట్వంటీ ఫస్ట్ సెంచరీ ఇండియన్ జిమ్',
    heroCta: 'వర్కౌట్లు చూడండి',
    quickActions: 'త్వరిత చర్యలు',
    seeAll: 'తెరవండి',
    qaWorkouts: 'వర్కౌట్లు',
    qaProgress: 'ట్రాకర్లు',
    qaNutrition: 'పోషకాహారం',
    qaProfile: 'ప్రొఫైల్',
    todaysWorkout: 'నేటి వర్కౌట్',
    membershipTitle: 'మెంబర్‌షిప్ స్థితి & గడువు',
    qrCheckIn: 'QR చెక్-ఇన్',
    yourProgress: 'హాజరు & కార్యాచరణ సారాంశం',
    upcomingSession: 'ట్రైనర్ సెషన్',
    announcementsTitle: 'ప్రకటనలు & రిమైండర్లు',
    strengthMode: 'స్ట్రెంత్ మోడ్',
    recoveryMode: 'రికవరీ మోడ్',
    programsTitle: 'వర్కౌట్ ప్రోగ్రామ్‌లు',
    nutritionTitle: 'పోషకాహారం & డైట్',
    trackersTitle: 'ఆరోగ్య & ఫిట్‌నెస్ ట్రాకర్లు',
    profileTitle: 'సభ్యుని ప్రొఫైల్',
    paymentHistoryTitle: 'చెల్లింపు & రసీదుల చరిత్ర',
    personalInfoTitle: 'ఖాతా & ప్రొఫైల్ వివరాలు',
    preferencesTitle: 'ప్రాధాన్యతలు & థీమ్',
    securityPreviewTitle: 'M2-B5 RBAC & సెషన్ సెక్యూరిటీ ప్రివ్యూ',
    notYetAvailable: 'ఇంకా అందుబాటులో లేదు',
    backToHome: 'హోమ్‌కు తిరిగి వెళ్ళండి',
    accountStatusLabel: 'ఖాతా స్థితి',
    membershipStatusLabel: 'మెంబర్‌షిప్ స్థితి',
    memberCodeLabel: 'మెంబర్ కోడ్',
    branchLabel: 'శాఖ ID',
    profileLoading: 'సభ్యుని ప్రొఫైల్ లోడ్ అవుతోంది...',
    profileEmptyTitle: 'సభ్యుని ప్రొఫైల్ కనుగొనబడలేదు',
    profileEmptyDesc:
      'మీ ఖాతాకు ఇంకా ఆన్‌బోర్డ్ చేసిన సభ్యుని ప్రొఫైల్ లేదు. ప్రొఫైల్ సృష్టించడానికి నమోదు పేజీలో ఆన్‌బోర్డింగ్ పూర్తి చేయండి.',
    completeRegistrationLink: 'సభ్యుల నమోదుకు వెళ్ళండి',
    profileNetworkError: 'ప్రొఫైల్ సేవను చేరుకోవడంలో నెట్‌వర్క్ లోపం. దయచేసి మళ్లీ ప్రయత్నించండి.',
    profileServerError: 'ప్రస్తుతం మీ ప్రొఫైల్‌ను లోడ్ లేదా సేవ్ చేయలేకపోయాము.',
    profileRetryBtn: 'మళ్లీ ప్రయత్నించండి',
    profileEditTitle: 'వ్యక్తిగత వివరాలను సవరించండి',
    profileFullNameLabel: 'పూర్తి పేరు',
    profileDobLabel: 'పుట్టిన తేదీ (18+)',
    profileGenderLabel: 'లింగం (ఐచ్ఛికం)',
    profileHeightCmLabel: 'ఎత్తు సెం.మీ లో (50–260, ఐచ్ఛికం)',
    profileEmergencyNameLabel: 'అత్యవసర సంప్రదింపు పేరు (ఐచ్ఛికం)',
    profileEmergencyPhoneLabel: 'అత్యవసర సంప్రదింపు ఫోన్ (+91..., ఐచ్ఛికం)',
    profileSaveBtn: 'మార్పులను సేవ్ చేయండి',
    profileSavingBtn: 'సేవ్ అవుతోంది...',
    profileResetBtn: 'రీసెట్',
    profileSaveSuccess: 'ప్రొఫైల్ విజయవంతంగా నవీకరించబడింది.',
    profileOnboardingConsentNotice:
      'మీ ఖాతా ONBOARDING స్థితిలో ఉంది. పూర్తి యాక్టివేషన్‌కు ముందు M2-C2 తప్పనిసరి సమ్మతి అవసరం.',
    profileValidationMessages: {
      invalidFullName: 'పూర్తి పేరు 2 నుండి 150 అక్షరాల మధ్య ఉండాలి.',
      invalidDob: 'దయచేసి సరైన పుట్టిన తేదీని నమోదు చేయండి (YYYY-MM-DD).',
      underageDob: 'సభ్యత్వ ప్రొఫైల్ 18 సంవత్సరాలు మరియు అంతకంటే ఎక్కువ వయస్సు ఉన్నవారికే పరిమితం.',
      invalidGender: 'లింగం 1 నుండి 24 అక్షరాల మధ్య ఉండాలి.',
      invalidHeightCm: 'ఎత్తు 50 నుండి 260 సెం.మీ మధ్య సంఖ్యగా ఉండాలి.',
      invalidEmergencyName: 'అత్యవసర సంప్రదింపు పేరు 2 నుండి 150 అక్షరాల మధ్య ఉండాలి.',
      invalidEmergencyPhone: 'అత్యవసర సంప్రదింపు ఫోన్ సరైన E.164 ఫార్మాట్‌లో (+91...) ఉండాలి.',
      noChanges: 'సేవ్ చేయడానికి ముందు కనీసం ఒక మార్పు చేయండి.',
    },
    dashboardProfileTitle: 'సభ్యుని గుర్తింపు & ఖాతా',
    dashboardMemberNameLabel: 'సభ్యుని పేరు',
    dashboardEditProfileLink: 'ప్రొఫైల్ నిర్వహించండి',
    dashboardNutritionTitle: 'పోషకాహార సారాంశం',
    dashboardTrackersTitle: 'బరువు, నీరు & నిద్ర ట్రాకర్లు',
    membershipUnavailableDesc:
      'బ్యాకెండ్ మెంబర్‌షిప్ API అందుబాటులోకి వచ్చే వరకు మెంబర్‌షిప్ స్థితి మరియు గడువు అందుబాటులో లేవు.',
    receiptsUnavailableDesc:
      'బ్యాకెండ్ బిల్లింగ్ API అందుబాటులోకి వచ్చే వరకు చెల్లింపు మరియు రసీదుల చరిత్ర అందుబాటులో లేవు.',
    attendanceUnavailableDesc: 'బ్యాకెండ్ హాజరు API అందుబాటులోకి వచ్చే వరకు హాజరు సారాంశం అందుబాటులో లేదు.',
    qrUnavailableDesc: 'QR చెక్-ఇన్ మరియు చెక్-అవుట్ ఇంకా అందుబాటులో లేవు.',
    workoutUnavailableDesc:
      'బ్యాకెండ్ వర్కౌట్ API అందుబాటులోకి వచ్చే వరకు వర్కౌట్ ప్రణాళికలు మరియు చరిత్ర అందుబాటులో లేవు.',
    nutritionUnavailableDesc:
      'బ్యాకెండ్ పోషకాహార API అందుబాటులోకి వచ్చే వరకు ఆహార ప్రణాళికలు మరియు కేలరీల వివరాలు అందుబాటులో లేవు.',
    trackersUnavailableDesc:
      'బ్యాకెండ్ ట్రాకర్ API అందుబాటులోకి వచ్చే వరకు నీరు, నిద్ర, బరువు మరియు కొలతల ట్రాకర్లు అందుబాటులో లేవు.',
    announcementsUnavailableDesc: 'బ్యాకెండ్ నోటిఫికేషన్ API అందుబాటులోకి వచ్చే వరకు ప్రకటనలు అందుబాటులో లేవు.',
    sessionUnavailableDesc: 'బ్యాకెండ్ షెడ్యూలింగ్ API అందుబాటులోకి వచ్చే వరకు ట్రైనర్ సెషన్ వివరాలు అందుబాటులో లేవు.',
  },
};

export function getMemberCopy(locale: Locale): MemberCopy {
  return COPY[locale];
}
