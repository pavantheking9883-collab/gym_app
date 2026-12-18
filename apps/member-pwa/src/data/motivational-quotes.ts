import type { Locale } from '@gym/types';

export interface DailyMotivationQuote {
  id: number;
  en: { line1: string; line2: string; tagline: string };
  te: { line1: string; line2: string; tagline: string };
}

/**
 * 52 curated workout motivation quotes — rotates automatically every day of the year.
 */
export const WORKOUT_MOTIVATION_QUOTES: readonly DailyMotivationQuote[] = [
  {
    id: 1,
    en: { line1: 'Stronger', line2: 'Than Yesterday', tagline: 'Train. Track. Achieve.' },
    te: { line1: 'నిన్నటి కంటే', line2: 'మరింత బలంగా', tagline: 'శిక్షణ. ట్రాక్. విజయం.' },
  },
  {
    id: 2,
    en: { line1: 'Discipline', line2: 'Builds Champions', tagline: 'Show up. Lift heavy. Repeat.' },
    te: { line1: 'క్రమశిక్షణే', line2: 'విజేతలను తయారు చేస్తుంది', tagline: 'రండి. శ్రమించండి. గెలవండి.' },
  },
  {
    id: 3,
    en: { line1: 'No Shortcuts', line2: 'Only Sweat', tagline: 'Earn every single rep.' },
    te: { line1: 'షార్ట్‌కట్లు లేవు', line2: 'శ్రమ మాత్రమే', tagline: 'ప్రతి రెప్‌ను గెలుచుకోండి.' },
  },
  {
    id: 4,
    en: { line1: 'Outwork', line2: 'Your Excuses', tagline: 'Consistency beats intensity.' },
    te: { line1: 'సాకులను', line2: 'దాటి శ్రమించు', tagline: 'నిరంతర ప్రయత్నమే బలం.' },
  },
  {
    id: 5,
    en: { line1: 'Built With', line2: 'Iron & Grit', tagline: 'One more set. Every day.' },
    te: { line1: 'ఇనుము & పట్టుదలతో', line2: 'నిర్మించిన బలం', tagline: 'రోజూ మరో అదనపు సెట్.' },
  },
  {
    id: 6,
    en: { line1: 'Push Past', line2: 'Your Limits', tagline: 'Growth starts at failure.' },
    te: { line1: 'మీ పరిధులను', line2: 'దాటి ముందుకు సాగండి', tagline: 'కష్టంలోనే ఎదుగుదల.' },
  },
  {
    id: 7,
    en: { line1: 'Earn Your', line2: 'Body Daily', tagline: 'Rent is due every morning.' },
    te: { line1: 'మీ ఆరోగ్యాన్ని', line2: 'రోజూ సాధించుకోండి', tagline: 'ప్రతి ఉదయం కొత్త అవకాశం.' },
  },
  {
    id: 8,
    en: { line1: 'Pain Today', line2: 'Power Tomorrow', tagline: 'Stay locked in.' },
    te: { line1: 'నేటి శ్రమ', line2: 'రేపటి శక్తి', tagline: 'లక్ష్యంపై దృష్టి పెట్టండి.' },
  },
  {
    id: 9,
    en: { line1: 'Focus On', line2: 'Every Rep', tagline: 'Form creates force.' },
    te: { line1: 'ప్రతి రెప్‌పై', line2: 'పూర్తి ధ్యాస', tagline: 'సరైన ఫామ్ అసలైన బలం.' },
  },
  {
    id: 10,
    en: { line1: 'Make Yourself', line2: 'Unstoppable', tagline: 'Train hard. Recover smart.' },
    te: { line1: 'మిమ్మల్ని మీరు', line2: 'అజేయంగా మార్చుకోండి', tagline: 'కఠిన శిక్షణ. సరైన విశ్రాంతి.' },
  },
  {
    id: 11,
    en: { line1: 'Rise Early', line2: 'Lift Heavy', tagline: 'Win the morning first.' },
    te: { line1: 'త్వరగా లేవండి', line2: 'బరువులు ఎత్తండి', tagline: 'ఉదయాన్ని గెలవండి.' },
  },
  {
    id: 12,
    en: { line1: 'Progress', line2: 'Not Perfection', tagline: '1% better every session.' },
    te: { line1: 'పరిపూర్ణత కాదు', line2: 'నిరంతర పురోగతి', tagline: 'ప్రతి సెషన్‌లో 1% మెరుగు.' },
  },
  {
    id: 13,
    en: { line1: 'Your Only', line2: 'Rival Is You', tagline: 'Beat last week’s numbers.' },
    te: { line1: 'మీ పోటీ', line2: 'మీతోనే', tagline: 'గత వారం రికార్డును దాటండి.' },
  },
  {
    id: 14,
    en: { line1: 'Stay Hungry', line2: 'Stay Humble', tagline: 'Respect the iron.' },
    te: { line1: 'ఆకలితో ఉండండి', line2: 'వినయంతో సాధించండి', tagline: 'శిక్షణను గౌరవించండి.' },
  },
  {
    id: 15,
    en: { line1: 'Strength Is', line2: 'A Daily Choice', tagline: 'Choose effort over comfort.' },
    te: { line1: 'బలం అనేది', line2: 'రోజువారీ నిర్ణయం', tagline: 'సుఖం కంటే శ్రమను ఎంచుకోండి.' },
  },
  {
    id: 16,
    en: { line1: 'Never Miss', line2: 'A Monday', tagline: 'Set the tone for the week.' },
    te: { line1: 'సోమవారం', line2: 'ఎప్పుడూ మిస్ అవ్వకండి', tagline: 'వారానికి బలమైన ఆరంభం.' },
  },
  {
    id: 17,
    en: { line1: 'Sweat Now', line2: 'Shine Later', tagline: 'Trust the process.' },
    te: { line1: 'ఇప్పుడు చెమట చిందించండి', line2: 'తర్వాత వెలిగిపోండి', tagline: 'ప్రక్రియను నమ్మండి.' },
  },
  {
    id: 18,
    en: { line1: 'Heavy Weights', line2: 'Clear Mind', tagline: 'Leave stress on the rack.' },
    te: { line1: 'బరువైన వ్యాయామం', line2: 'ప్రశాంతమైన మనస్సు', tagline: 'ఒత్తిడిని జిమ్‌లో వదిలేయండి.' },
  },
  {
    id: 19,
    en: { line1: 'Commit To', line2: 'The Grind', tagline: 'Results follow routine.' },
    te: { line1: 'నిరంతర శ్రమకు', line2: 'కట్టుబడి ఉండండి', tagline: 'అలవాటే ఫలితాలను ఇస్తుంది.' },
  },
  {
    id: 20,
    en: { line1: 'Fuel Right', line2: 'Train Fierce', tagline: 'Nutrition powers performance.' },
    te: { line1: 'సరైన ఆహారం', line2: 'తీవ్రమైన శిక్షణ', tagline: 'పోషణే మీ శక్తి.' },
  },
  {
    id: 21,
    en: { line1: 'One More', line2: 'Clean Rep', tagline: 'That is where strength lives.' },
    te: { line1: 'మరో ఒక్క', line2: 'సరైన రెప్', tagline: 'అక్కడే అసలైన బలం పుడుతుంది.' },
  },
  {
    id: 22,
    en: { line1: 'Fall Seven', line2: 'Rise Eight', tagline: 'Resilience beats talent.' },
    te: { line1: 'ఏడుసార్లు పడినా', line2: 'ఎనిమిదోసారి లేవండి', tagline: 'పట్టుదలే ప్రతిభను గెలుస్తుంది.' },
  },
  {
    id: 23,
    en: { line1: 'Be Stronger', line2: 'Than Excuses', tagline: 'Just start the warm-up.' },
    te: { line1: 'సాకుల కంటే', line2: 'బలంగా ఉండండి', tagline: 'వార్మ్-అప్ ప్రారంభించండి.' },
  },
  {
    id: 24,
    en: { line1: 'Train With', line2: 'Pure Purpose', tagline: 'Every drop of sweat counts.' },
    te: { line1: 'స్పష్టమైన లక్ష్యంతో', line2: 'శిక్షణ పొందండి', tagline: 'ప్రతి చెమట బొట్టు విలువైనదే.' },
  },
  {
    id: 25,
    en: { line1: 'Master The', line2: 'Basics First', tagline: 'Squat. Press. Pull. Repeat.' },
    te: { line1: 'ముందుగా మౌలిక', line2: 'వ్యాయామాలు నేర్చుకోండి', tagline: 'స్క్వాట్. ప్రెస్. పుల్.' },
  },
  {
    id: 26,
    en: { line1: 'Energy Flows', line2: 'Where Focus Goes', tagline: 'Lock onto your goal.' },
    te: { line1: 'ధ్యాస ఉన్న చోటే', line2: 'శక్తి ప్రవహిస్తుంది', tagline: 'మీ లక్ష్యంపై దృష్టి నిలపండి.' },
  },
  {
    id: 27,
    en: { line1: 'Own Your', line2: 'Morning Hour', tagline: 'Nobody can take it from you.' },
    te: { line1: 'మీ ఉదయపు గంటను', line2: 'సొంతం చేసుకోండి', tagline: 'అదే మీ రోజంతా నడిపిస్తుంది.' },
  },
  {
    id: 28,
    en: { line1: 'Quiet Work', line2: 'Loud Results', tagline: 'Let your physique speak.' },
    te: { line1: 'నిశ్శబ్ద శ్రమ', line2: 'గొప్ప ఫలితాలు', tagline: 'మీ ఫలితాలే మాట్లాడతాయి.' },
  },
  {
    id: 29,
    en: { line1: 'Stay Ready', line2: 'Never Quit', tagline: 'Champions never coast.' },
    te: { line1: 'ఎల్లప్పుడూ సిద్ధంగా', line2: 'అస్సలు ఆగకండి', tagline: 'విజేతలు ఎప్పుడూ విశ్రమించరు.' },
  },
  {
    id: 30,
    en: { line1: 'Build A', line2: 'Stronger Core', tagline: 'Power starts from the center.' },
    te: { line1: 'బలమైన కోర్', line2: 'నిర్మించుకోండి', tagline: 'శక్తి మధ్య నుంచే మొదలవుతుంది.' },
  },
  {
    id: 31,
    en: { line1: 'Respect', line2: 'Recovery Too', tagline: 'Muscles grow when you sleep.' },
    te: { line1: 'విశ్రాంతిని కూడా', line2: 'గౌరవించండి', tagline: 'నిద్రలోనే కండరాలు పెరుగుతాయి.' },
  },
  {
    id: 32,
    en: { line1: 'Harder Days', line2: 'Build Armor', tagline: 'Keep showing up.' },
    te: { line1: 'కఠినమైన రోజులే', line2: 'మిమ్మల్ని దృఢపరుస్తాయి', tagline: 'నిరంతరం కొనసాగండి.' },
  },
  {
    id: 33,
    en: { line1: 'Chase Strength', line2: 'Not Comfort', tagline: 'Greatness is earned.' },
    te: { line1: 'బలాన్ని వెంబడించండి', line2: 'సుఖాన్ని కాదు', tagline: 'గొప్పతనం శ్రమతో వస్తుంది.' },
  },
  {
    id: 34,
    en: { line1: 'Zero Doubt', line2: 'Full Effort', tagline: 'Leave nothing in the tank.' },
    te: { line1: 'సందేహం వద్దు', line2: 'పూర్తి ప్రయత్నం', tagline: 'మీ శక్తంతా ఇవ్వండి.' },
  },
  {
    id: 35,
    en: { line1: 'Today’s Set', line2: 'Shapes Tomorrow', tagline: 'Keep stacking bricks.' },
    te: { line1: 'నేటి సెట్', line2: 'రేపటి రూపాన్ని ఇస్తుంది', tagline: 'రోజూ అడుగు వేయండి.' },
  },
  {
    id: 36,
    en: { line1: 'Lift Heavy', line2: 'Stay Mobile', tagline: 'Strength meets longevity.' },
    te: { line1: 'బరువు ఎత్తండి', line2: 'ఫ్లెక్సిబుల్‌గా ఉండండి', tagline: 'బలం & దీర్ఘాయువు.' },
  },
  {
    id: 37,
    en: { line1: 'Believe In', line2: 'Your Hustle', tagline: 'Every session adds up.' },
    te: { line1: 'మీ కష్టాన్ని', line2: 'మీరు నమ్మండి', tagline: 'ప్రతి సెషన్ లెక్కలోకి వస్తుంది.' },
  },
  {
    id: 38,
    en: { line1: 'Breathe Deep', line2: 'Pull Strong', tagline: 'Control the tempo.' },
    te: { line1: 'లోతుగా శ్వాసించండి', line2: 'బలంగా లాగండి', tagline: 'వేగాన్ని నియంత్రించండి.' },
  },
  {
    id: 39,
    en: { line1: 'Consistency', line2: 'Is Superpower', tagline: 'Show up even on tired days.' },
    te: { line1: 'నిరంతరత్వమే', line2: 'మీ మహాశక్తి', tagline: 'అలసిన రోజుల్లోనూ ఆగకండి.' },
  },
  {
    id: 40,
    en: { line1: 'Train Like', line2: 'An Athlete', tagline: 'Move with intent.' },
    te: { line1: 'క్రీడాకారుడిలా', line2: 'శిక్షణ పొందండి', tagline: 'లక్ష్యంతో కదలండి.' },
  },
  {
    id: 41,
    en: {
      line1: 'Make Every',
      line2: 'Minute Count',
      tagline: '45 focused minutes beats 2 distracted hours.',
    },
    te: { line1: 'ప్రతి నిమిషాన్ని', line2: 'విలువైనదిగా మార్చండి', tagline: 'ధ్యాసతో చేసిన శిక్షణే శ్రేష్ఠం.' },
  },
  {
    id: 42,
    en: { line1: 'Stay Sharp', line2: 'Stay Driven', tagline: 'Never settle for average.' },
    te: { line1: 'చురుకుగా ఉండండి', line2: 'లక్ష్యంతో సాగండి', tagline: 'సాధారణంతో సరిపెట్టుకోకండి.' },
  },
  {
    id: 43,
    en: { line1: 'Iron Never', line2: 'Lies To You', tagline: 'You get what you work for.' },
    te: { line1: 'ఇనుము ఎప్పుడూ', line2: 'అబద్ధం చెప్పదు', tagline: 'మీ శ్రమకు తగిన ఫలితం వస్తుంది.' },
  },
  {
    id: 44,
    en: { line1: 'Guard Your', line2: 'Daily Routine', tagline: 'Habits decide your future.' },
    te: { line1: 'మీ రోజువారీ', line2: 'దినచర్యను కాపాడుకోండి', tagline: 'అలవాట్లే భవిష్యత్తును నిర్ణయిస్తాయి.' },
  },
  {
    id: 45,
    en: { line1: 'Finish What', line2: 'You Started', tagline: 'Last rep is the best rep.' },
    te: { line1: 'మొదలుపెట్టిన పనిని', line2: 'పూర్తి చేయండి', tagline: 'చివరి రెప్ అత్యుత్తమం.' },
  },
  {
    id: 46,
    en: { line1: 'Strong Mind', line2: 'Strong Body', tagline: 'Conquer hesitation first.' },
    te: { line1: 'దృఢమైన మనస్సు', line2: 'దృఢమైన శరీరం', tagline: 'ముందుగా సంకోచాన్ని జయించండి.' },
  },
  {
    id: 47,
    en: {
      line1: 'Keep Raising',
      line2: 'Your Standard',
      tagline: 'Yesterday’s max is tomorrow’s warm-up.',
    },
    te: { line1: 'మీ ప్రమాణాన్ని', line2: 'పెంచుకుంటూ వెళ్లండి', tagline: 'నిన్నటి గరిష్ఠం రేపటి వార్మ్-అప్.' },
  },
  {
    id: 48,
    en: { line1: 'Work In', line2: 'Total Silence', tagline: 'Shock them with consistency.' },
    te: { line1: 'పూర్తి ఏకాగ్రతతో', line2: 'శ్రమించండి', tagline: 'నిలకడతో అందరినీ ఆశ్చర్యపరచండి.' },
  },
  {
    id: 49,
    en: { line1: 'Every Drop', line2: 'Pays Off', tagline: 'Stay locked on the goal.' },
    te: { line1: 'ప్రతి శ్రమ బొట్టు', line2: 'ఫలితాన్ని ఇస్తుంది', tagline: 'లక్ష్యంపై స్థిరంగా ఉండండి.' },
  },
  {
    id: 50,
    en: { line1: 'Be Proud', line2: 'Never Satisfied', tagline: 'Keep evolving at TFC I.' },
    te: { line1: 'గర్వపడండి కానీ', line2: 'ఇక్కడే ఆగిపోకండి', tagline: 'TFC I తో ఎదగండి.' },
  },
  {
    id: 51,
    en: {
      line1: 'Power Through',
      line2: 'The Burn',
      tagline: 'That is where transformation begins.',
    },
    te: { line1: 'కష్టాన్ని దాటి', line2: 'ముందుకు సాగండి', tagline: 'అక్కడే మార్పు మొదలవుతుంది.' },
  },
  {
    id: 52,
    en: { line1: 'Heart, Grit', line2: 'And Victory', tagline: 'Twenty First Century Indian Gym.' },
    te: { line1: 'గుండె ధైర్యం', line2: 'మరియు విజయం', tagline: 'ట్వంటీ ఫస్ట్ సెంచరీ ఇండియన్ జిమ్.' },
  },
];

/**
 * Deterministically picks today's quote index so the quote rotates every calendar day.
 */
export function getDailyQuoteIndex(date: Date = new Date()): number {
  const startOfYear = new Date(date.getFullYear(), 0, 0);
  const diffMs = date.getTime() - startOfYear.getTime();
  const dayOfYear = Math.floor(diffMs / 86_400_000);
  return dayOfYear % WORKOUT_MOTIVATION_QUOTES.length;
}

export function getQuoteAtOffset(locale: Locale, offset = 0, date: Date = new Date()) {
  const idx = (getDailyQuoteIndex(date) + offset) % WORKOUT_MOTIVATION_QUOTES.length;
  const item = WORKOUT_MOTIVATION_QUOTES[idx] ?? {
    id: 1,
    en: { line1: 'Stronger', line2: 'Than Yesterday', tagline: 'Train. Track. Achieve.' },
    te: { line1: 'నిన్నటి కంటే', line2: 'మరింత బలంగా', tagline: 'శిక్షణ. ట్రాక్. విజయం.' },
  };
  return {
    id: item.id,
    total: WORKOUT_MOTIVATION_QUOTES.length,
    ...item[locale],
  };
}
