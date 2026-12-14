// Home, scope coverage and "how it works".
import { h, mount, card, pageHead, fmtDate, todayIso, clockOffset } from "../ui.js";
import { CONFIG } from "../config.js";
import { licensees } from "../services.js";
import { tile } from "./enforce.js";

export async function homeView() {
  const n = (await licensees()).length;
  const off = clockOffset();
  mount(
    h("section", { class: "hero" },
      h("p", { class: "eyebrow" }, `${CONFIG.authorityName} · Prototype`),
      h("h1", {}, CONFIG.appName),
      h("p", {}, "One verified identity from application to full licence. The face enrolled at the application confirms who you are at every later step."),
      h("div", { class: "hero-stat" }, h("b", {}, String(n)), h("span", {}, `licence file${n === 1 ? "" : "s"} on this device`)),
      off ? h("div", { class: "hero-stat clock" }, h("span", {}, `Demo date ${fmtDate(todayIso())} (+${off} days)`)) : null),
    h("h2", { class: "section" }, "Choose a role"),
    h("div", { class: "tiles" },
      tile("#/apply", "＋", "New application", "Applicant · new driver or foreign licence holder · eKYC identity verification"),
      tile("#/me", "☺", "My licence", "Applicant & holder · face sign-in, tests, exam booking, renewal, upgrade, replacement"),
      tile("#/office", "☑", "Licensing office", "Staff · approvals & issuance, examinations, medical, suspensions, staff, audit"),
      tile("#/enforce", "▣", "Roadside enforcement", "Officers · licence authenticity, status, class, driver match (1:1) and identification (1:N)")),
    h("div", { class: "tiles" }, tile("#/scope", "☰", "Scope coverage", "Where each of the 12 licensing functions is demonstrated"), tile("#/about", "?", "How this prototype works", "What is real on-device and what is simulated")),
    card(h("p", { class: "small" }, h("b", {}, "Privacy: "), "this prototype runs entirely in your browser. Photos, face templates and records stay on this device and are never uploaded.")));
}

const SCOPE = [
  ["New applications", "Electronic application and identity verification.", "New application: consent, details, mobile OTP, live selfie with liveness, ID capture and QR data check, selfie-to-ID face match, 1:N duplicate search, face enrolment.", "#/apply"],
  ["Learner permits", "Eligibility checks, knowledge test records and approval.", "Age check per class at application; face-verified online knowledge test recorded with score; approval by an issuing officer in Approvals & issuance.", "#/me"],
  ["Driving examinations", "Examiner authorisation, scheduling and results.", "Examiners enrolled with authorised classes; candidates book a slot (learner period enforced) and an authorised examiner is assigned; examiner signs in by face, checks the candidate in by face, records results.", "#/office/exams"],
  ["Provisional licences", "Verification of learner period and examination requirements.", "Application checks the learner period, a passed practical exam for the class and minimum age; issued by an authorised officer.", "#/office/approvals"],
  ["Full licences", "Verification of eligibility and authorised issuance.", "Checks the provisional period, age, status and unsettled violations; issued only by an issuing officer signed in by face.", "#/office/approvals"],
  ["Licence renewals", "Renewal processing and applicable compliance checks.", "Compliance checks (status, violations, medical where required, renewal window), face step-up, new expiry and card.", "#/me"],
  ["Licence upgrades", "Processing of additional vehicle classes.", "Add class C or D: base class, age, medical certificate, knowledge test and practical exam for the class, then authorised approval.", "#/me"],
  ["Replacement licences", "Lost, damaged and replacement licence processing.", "Reason (lost/stolen/damaged), face step-up, new card number; old card's QR flagged as replaced at the roadside.", "#/me"],
  ["Medical certification", "Recording and verification of medical certificates where required.", "Medical registrar records certificates after a face check of the patient; validity is checked automatically for heavy classes and older drivers.", "#/office/medical"],
  ["Suspensions and cancellations", "Recording and enforcement of changes in licence status.", "Compliance officer records suspension (with period) or cancellation with legal reference; enforced in roadside checks and all services.", "#/office/status"],
  ["Foreign licences", "Administration of applicable foreign licence recognition requirements.", "Foreign licence route: country rules (exchange, knowledge test, or full tests), foreign licence photo matched to the applicant, expiry and age checks, authorised issuance.", "#/apply"],
  ["Licence restoration", "Processing of restoration following lawful clearance.", "Holder applies (face-verified); checks suspension served or clearance reference for cancellations and settled violations; compliance officer restores.", "#/office/approvals"],
];

export function scopeView() {
  mount(pageHead("Scope coverage", "The 12 licensing functions and where this prototype shows them", "#/"),
    h("div", { class: "scope" }, SCOPE.map(([fn, cap, how, link], i) => h("a", { class: "scope-row", href: link },
      h("span", { class: "scope-no" }, String(i + 1)),
      h("span", {}, h("b", {}, fn), h("small", { class: "cap" }, cap), h("small", {}, how)), h("span", { class: "chev" }, "›")))),
    card(h("h2", {}, "Suggested demo script"), h("ol", { class: "list" },
      h("li", {}, "Licensing office › Staff: enrol yourself with all roles."),
      h("li", {}, "New application: new driver, class B. Then My licence › take the knowledge test."),
      h("li", {}, "Licensing office › Approvals: approve the learner permit (officer face sign-in)."),
      h("li", {}, "Demo clock +90 days. My licence › apply for provisional › book the exam. Office › Examinations › conduct it."),
      h("li", {}, "Approve the provisional licence. Demo clock +1 year. Apply for and approve the full licence."),
      h("li", {}, "Upgrade to class C: record a medical certificate, take the class C test and exam, approve."),
      h("li", {}, "Renew and replace the card. Roadside: verify the licence, check class and driver match; identify by face."),
      h("li", {}, "Suspend the licence, see it fail at the roadside, then +90 days and restore it."),
      h("li", {}, "A second person: New application › foreign licence, to show recognition rules."))));
}

export function aboutView() {
  mount(pageHead("How this prototype works", `${CONFIG.appName} · powered by ${CONFIG.poweredBy}`, "#/"),
    card(h("h2", {}, "One face, enrolled once"),
      h("p", {}, "At the new application, the live selfie is checked for liveness (head turn and smile challenges), matched against the photo on the ID (and on a foreign licence), and searched against every existing file so no one gets two licences. That selfie becomes the enrolled face template."),
      h("p", {}, "Every later step uses that template: knowledge test and exam check-in, medical check-in, renewals, replacements, restoration, roadside driver match (1:1), and identification of unknown drivers (1:N). Staff also sign in by face, so each approval is tied to an authorised officer.")),
    card(h("h2", {}, "Real in this prototype vs. production"),
      h("div", { class: "kv-table" },
        h("div", {}, h("b", {}, "Real, on-device"), h("span", {}, "Camera capture, face detection, active liveness challenges, face templates, 1:1 and 1:N matching, ID QR reading, licence QR digital signatures, licensing rules and requirement checks, role-based staff authorisation, audit trail.")),
        h("div", {}, h("b", {}, "Simulated"), h("span", {}, "OTP delivery (shown on screen), national ID registry and document checks, payments, the central database (data stays on this device), and the passing of time (demo clock).")),
        h("div", {}, h("b", {}, "Illustrative"), h("span", {}, "Vehicle classes, ages, periods, medical rules, recognised countries, fines and exam marking. All are set in one configuration file to match the client's legislation.")),
        h("div", {}, h("b", {}, "In production"), h("span", {}, `${CONFIG.poweredBy} APIs provide passive liveness, ID OCR, face matching and national ID verification, with templates and records in the authority's secure central database.`)))),
    card(h("h2", {}, "Tips"),
      h("ul", { class: "list" },
        h("li", {}, "Use good, even lighting. Remove sunglasses, hats and masks for face checks."),
        h("li", {}, "For ID photos, lay the card flat, fill the frame and avoid glare."),
        h("li", {}, "Use the same device and browser throughout: the demo data is stored locally."),
        h("li", {}, "Start by enrolling yourself as staff with all roles (Licensing office › Staff)."))));
}
