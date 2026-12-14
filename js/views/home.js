// Home and About pages.
import { h, mount, card, pageHead } from "../ui.js";
import { CONFIG } from "../config.js";
import { licensees } from "../services.js";
import { tile } from "./enforce.js";

export async function homeView() {
  const n = (await licensees()).length;
  mount(
    h("section", { class: "hero" },
      h("p", { class: "eyebrow" }, `${CONFIG.authorityName} · Demo`),
      h("h1", {}, CONFIG.appName),
      h("p", {}, "Register with eKYC once. Your verified face then confirms who you are — for renewals, exams, roadside checks and more."),
      h("div", { class: "hero-stat" }, h("b", {}, String(n)), h("span", {}, `license holder${n === 1 ? "" : "s"} enrolled on this device`))),
    h("h2", { class: "section" }, "Choose a role"),
    h("div", { class: "tiles" },
      tile("#/register", "＋", "Apply for a license", "Applicant · eKYC registration with liveness, ID check and face enrolment"),
      tile("#/services", "☺", "Online services", "License holder · face sign-in, renewal, card replacement, violations"),
      tile("#/enforce", "▣", "Roadside checks", "Enforcer · license authenticity, driver match (1:1), driver identification (1:N)"),
      tile("#/office", "☑", "Licensing office", "Staff · exam check-in, registry, audit trail")),
    card(h("p", { class: "small" }, h("b", {}, "Privacy: "), "this demo runs entirely in your browser. Photos, face templates and records stay on this device and are never uploaded. ",
      h("a", { href: "#/about" }, "How it works and what's simulated"))));
}

export function aboutView() {
  const story = (who, items) => h("div", { class: "stories" }, h("h3", {}, who), h("ul", { class: "list" }, items.map(i => h("li", {}, i))));
  mount(pageHead("How this demo works", `${CONFIG.appName} · powered by ${CONFIG.poweredBy}`, "#/"),
    card(h("h2", {}, "One face, enrolled once"),
      h("p", {}, "During registration, the applicant's live selfie is checked for liveness, matched against the photo on their ID, and searched against every existing license holder so no one gets two licenses. That selfie becomes the enrolled face template stored with the license."),
      h("p", {}, "Every later check uses that same template: 1:1 verification when someone claims to be a license holder (sign-in, renewals, exams, roadside checks), and 1:N identification when the person's identity is unknown (a driver with no license).")),
    card(h("h2", {}, "User stories covered"),
      story("Applicant", [
        "Apply for a license online and verify my identity with my phone, without queuing for identity checks.",
        "Be told immediately if I'm not eligible (minimum age for the license type) or already hold a license.",
        "Give informed consent before my personal and biometric data is processed."]),
      story("Licensing authority", [
        "Confirm each applicant is a real, live person, not a photo or a replay (liveness).",
        "Confirm the applicant is the owner of the ID presented (selfie-to-ID face match, PhilSys QR data check).",
        "Enforce one person, one license with a 1:N face search at registration.",
        "Keep a time-stamped audit trail of every verification and decision."]),
      story("License holder", [
        "Sign in to online services with my face instead of a password.",
        "Renew my license, replace a lost card, or settle a violation after a quick face check, so no one else can do it for me."]),
      story("Traffic enforcer", [
        "Scan a license and know instantly if it is genuine, current and valid (signature, card and status checks).",
        "Confirm the driver is the license holder (1:1), to catch borrowed or stolen licenses.",
        "Identify a driver who has no license or gives false details (1:N), and record the violation against the right person."]),
      story("Licensing office staff", [
        "Check in exam-takers and counter clients by face, to stop proxies.",
        "Suspend, revoke or review licenses and see every face check in the audit trail."])),
    card(h("h2", {}, "Real in this demo vs. production"),
      h("div", { class: "kv-table" },
        h("div", {}, h("b", {}, "Real, on-device"), h("span", {}, "Camera capture, face detection, active liveness challenges, face templates, 1:1 and 1:N matching, PhilSys QR reading, license QR digital signatures, eligibility rules, audit trail.")),
        h("div", {}, h("b", {}, "Simulated"), h("span", {}, "SMS delivery of the OTP (shown on screen), PhilSys eVerify and back-office document checks, payments, and a shared central registry (data stays on this device).")),
        h("div", {}, h("b", {}, "In production"), h("span", {}, `${CONFIG.poweredBy} APIs provide passive liveness, ID OCR, face matching and PhilSys verification, with templates stored in the authority's secure central database.`)))),
    card(h("h2", {}, "Tips for the best results"),
      h("ul", { class: "list" },
        h("li", {}, "Use good, even lighting on your face; avoid strong backlight."),
        h("li", {}, "Remove sunglasses, hats and masks for face checks."),
        h("li", {}, "For the ID photo, lay the card flat, fill the frame and avoid glare."),
        h("li", {}, "Register and verify on the same device and browser — the demo registry is stored locally."))));
}
