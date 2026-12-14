// Demo configuration. Edit these values to tailor the demo to a client's rules.
export const CONFIG = {
  appName: "Driver's License System",
  authorityName: "Driver's Licensing Authority",   // shown on licenses and headers
  poweredBy: "SVI eKYC",
  currency: "PHP",

  // Eligibility rules applied at registration (governance).
  licenseTypes: [
    { code: "SP", name: "Student Permit", minAge: 16, validityYears: 1 },
    { code: "NP", name: "Non-Professional License", minAge: 17, validityYears: 5 },
    { code: "PR", name: "Professional License", minAge: 18, validityYears: 5 },
  ],

  // Identity documents accepted for KYC.
  idTypes: [
    { code: "PHILSYS", name: "PhilSys National ID", hasQr: true },
    { code: "PASSPORT", name: "Passport" },
    { code: "UMID", name: "UMID" },
    { code: "SSS", name: "SSS ID" },
    { code: "PRC", name: "PRC ID" },
    { code: "POSTAL", name: "Postal ID" },
  ],

  // Face-match decision thresholds (Euclidean distance between face templates; lower = stricter).
  thresholds: {
    verify: 0.5,      // 1:1 live face vs enrolled template
    idMatch: 0.55,    // live selfie vs portrait printed on the ID
    duplicate: 0.45,  // 1:N search at registration (one person, one license)
    identify: 0.48,   // 1:N search by enforcers
  },

  liveness: {
    registrationChallenges: 2,   // random actions asked during KYC selfie
    authChallenges: 1,           // random actions asked for later checks
    challengeTimeoutMs: 9000,
    maxAttempts: 3,
  },

  otp: { length: 6, expirySec: 180, maxAttempts: 3 },

  // Illustrative violation list and fines for the demo.
  violationTypes: [
    { code: "NOLIC", name: "Driving without a valid license", fine: 3000 },
    { code: "RECK", name: "Reckless driving", fine: 2000 },
    { code: "SPEED", name: "Over speeding", fine: 1500 },
    { code: "SEAT", name: "No seatbelt", fine: 1000 },
    { code: "SIGN", name: "Disregarding traffic signs", fine: 1000 },
    { code: "PHONE", name: "Using a mobile phone while driving", fine: 5000 },
  ],

  licensePrefix: "DL",
};
