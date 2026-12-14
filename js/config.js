// Demo configuration. All rules below are illustrative: edit them to match a client's legislation.
export const CONFIG = {
  appName: "Driver Licensing System",
  authorityName: "Driver Licensing Authority",
  poweredBy: "SVI eKYC",
  currency: "$",

  // Vehicle classes. learnerMinAge: minimum age for a learner permit; minAge: for a provisional/full licence.
  // requires: class that must already be held (full) before upgrading; medical: certificate always required.
  vehicleClasses: [
    { code: "A", name: "Motorcycle", learnerMinAge: 16, minAge: 17, medical: false },
    { code: "B", name: "Light vehicle (car)", learnerMinAge: 16, minAge: 17, medical: false },
    { code: "C", name: "Heavy goods vehicle", learnerMinAge: 20, minAge: 21, medical: true, requires: "B" },
    { code: "D", name: "Passenger bus", learnerMinAge: 20, minAge: 21, medical: true, requires: "B" },
  ],

  rules: {
    learnerValidityMonths: 12,       // learner permit validity
    learnerPeriodDays: 90,           // minimum time on a learner permit before the practical examination
    provisionalValidityYears: 2,
    provisionalPeriodDays: 365,      // minimum time on a provisional licence before a full licence
    fullValidityYears: 5,
    knowledgePassMark: 80,           // percent
    knowledgeQuestions: 5,
    medicalRequiredFromAge: 65,      // medical certificate required for all classes from this age
    medicalValidityYears: 2,
    renewalWindowDays: 180,          // renewal opens this many days before expiry (demo still allows early renewal)
  },

  // Identity documents accepted for eKYC (photo IDs).
  idTypes: [
    { code: "NATID", name: "National ID card", hasQr: true },
    { code: "PASSPORT", name: "Passport" },
    { code: "VOTER", name: "Voter ID card" },
    { code: "SOCSEC", name: "Social security ID" },
  ],
  nationalIdCheck: "the national ID registry",   // shown as "verified in production with ..."

  // Foreign licence recognition (illustrative).
  // EXCHANGE: converted without tests. KNOWLEDGE: knowledge test required. FULL_TEST: knowledge + practical required.
  foreignCountries: [
    { code: "AU", name: "Australia", recognition: "EXCHANGE" },
    { code: "NZ", name: "New Zealand", recognition: "EXCHANGE" },
    { code: "GB", name: "United Kingdom", recognition: "EXCHANGE" },
    { code: "CA", name: "Canada", recognition: "KNOWLEDGE" },
    { code: "US", name: "United States", recognition: "KNOWLEDGE" },
    { code: "PH", name: "Philippines", recognition: "KNOWLEDGE" },
    { code: "OTHER", name: "Other country", recognition: "FULL_TEST" },
  ],
  foreignVisitorDays: 90,  // visitors may drive on a valid foreign licence for this long after arrival

  testCentres: ["Central Licensing Centre", "North Testing Station", "South Testing Station"],
  examSlots: ["08:30", "10:30", "13:30", "15:30"],

  staffRoles: [
    { code: "EXAMINER", name: "Driving examiner" },
    { code: "ISSUING", name: "Issuing officer" },
    { code: "MEDICAL", name: "Medical registrar" },
    { code: "STATUS", name: "Compliance officer" },
  ],

  // Face-match decision thresholds (distance between face templates; lower = stricter).
  thresholds: { verify: 0.5, idMatch: 0.55, duplicate: 0.45, identify: 0.48 },

  liveness: { registrationChallenges: 2, authChallenges: 1, challengeTimeoutMs: 9000, maxAttempts: 3 },

  otp: { length: 6, expirySec: 180, maxAttempts: 3 },

  violationTypes: [
    { code: "NOLIC", name: "Driving without a valid licence", fine: 300 },
    { code: "CLASS", name: "Driving a vehicle class not covered by the licence", fine: 250 },
    { code: "LCOND", name: "Breach of learner or provisional conditions", fine: 150 },
    { code: "SPEED", name: "Speeding", fine: 150 },
    { code: "SEAT", name: "No seatbelt", fine: 100 },
    { code: "PHONE", name: "Using a mobile phone while driving", fine: 400 },
  ],

  licencePrefix: "DL",
};

// Small question bank for the knowledge test (general road safety, illustrative).
export const QUESTIONS = [
  { q: "What should you do at a red octagonal STOP sign?", a: ["Come to a complete stop, then proceed when safe", "Slow down and continue if the road looks clear", "Sound your horn and continue", "Stop only if other vehicles are present"], c: 0 },
  { q: "Pedestrians are waiting at a marked crossing. You should:", a: ["Stop and let them cross", "Speed up to pass before they step out", "Flash your lights so they wait", "Continue; they must wait for a gap"], c: 0 },
  { q: "When is it safe to overtake?", a: ["Only when you can see the road ahead is clear and overtaking is permitted", "Whenever the vehicle ahead is slower than the limit", "On a bend if you sound your horn", "Near the top of a hill"], c: 0 },
  { q: "A flashing amber traffic light means:", a: ["Proceed with caution and give way to pedestrians and traffic", "Stop and wait for green", "The light is faulty; ignore it", "Speed up before it turns red"], c: 0 },
  { q: "What is the main reason for keeping a safe following distance?", a: ["To have enough time to stop if the vehicle ahead brakes", "To save fuel", "To let other drivers overtake", "To see the road signs better"], c: 0 },
  { q: "An emergency vehicle with sirens is approaching from behind. You should:", a: ["Move aside safely and let it pass", "Speed up to stay ahead of it", "Stop immediately in your lane", "Ignore it unless it flashes its lights at you"], c: 0 },
  { q: "Before changing lanes you must:", a: ["Check mirrors and blind spots, then signal", "Signal and move at the same moment", "Sound your horn", "Brake firmly"], c: 0 },
  { q: "Driving after drinking alcohol:", a: ["Impairs reaction time and judgement, and may be illegal", "Is safe if you drive slowly", "Is fine on short trips", "Improves concentration"], c: 0 },
  { q: "At an intersection with no signs or signals, you should generally:", a: ["Slow down, look, and give way as the road rules require", "Proceed at the same speed", "Always go first if you arrive first by a few seconds", "Use your horn to claim right of way"], c: 0 },
  { q: "Using a hand-held mobile phone while driving:", a: ["Is dangerous and usually prohibited", "Is fine at low speed", "Is allowed when stopped at a green light", "Is allowed on quiet roads"], c: 0 },
];
