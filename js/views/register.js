// Applicant: license registration with KYC. The selfie template captured here is enrolled
// and reused for every later biometric check.
import { h, mount, card, btn, field, steps, sms, toast, checkRow, verdict, pageHead, ageOn, fmtDate, todayIso } from "../ui.js";
import { CONFIG } from "../config.js";
import { faceCapture, idCapture, scanQr } from "../components/capture.js";
import { licenseCard, licensePng } from "../components/license.js";
import { distance, confidence } from "../face.js";
import { licenseQrPayload } from "../sign.js";
import { typeOf, idTypeOf, licensees, idKey, maskId, newLicenseNo, addYears, search1toN, saveLicensee, parseIdQr, compareIdData, audit } from "../services.js";

const LABELS = ["Consent", "Details", "Mobile", "Selfie", "ID", "Review", "Result"];
let S;

export function registerView() {
  S = { step: 0, details: {}, otp: null, mobileVerified: false, selfie: null, id: null };
  render();
}

function frameView(...body) {
  const stage = h("div", { class: "stage" });
  mount(pageHead("Apply for a license", "Identity verification (eKYC)", "#/"), steps(LABELS, S.step), stage);
  stage.append(...body);
  return stage;
}

function go(step) { S.step = step; render(); }

function render() {
  [consent, details, mobile, selfie, idDoc, review, result][S.step]();
}

// 1. Consent ---------------------------------------------------------------
function consent() {
  const cb = h("input", { type: "checkbox", id: "agree" });
  const next = btn("Continue", () => go(1), "primary", { disabled: true });
  cb.addEventListener("change", () => { next.disabled = !cb.checked; });
  frameView(card(
    h("h2", {}, "Before you start"),
    h("p", {}, `To issue a driver's license, the ${CONFIG.authorityName} needs to confirm that you are a real person, that your identity is genuine, and that you meet the eligibility rules.`),
    h("ul", { class: "list" },
      h("li", {}, h("b", {}, "We collect: "), "your personal details, mobile number, a live selfie and a photo of one government ID."),
      h("li", {}, h("b", {}, "Your face template "), "from the selfie is enrolled with your license and used later to confirm it's you: renewals, exams, roadside checks and other services."),
      h("li", {}, h("b", {}, "In this demo, "), "everything stays on this device. Nothing is uploaded, and you can erase it at any time from Licensing Office › Registry.")),
    h("label", { class: "check-agree" }, cb, h("span", {}, "I agree to the collection and processing of my personal and biometric data for identity verification and licensing.")),
    h("div", { class: "actions" }, next)));
}

// 2. Details + eligibility -------------------------------------------------
function details() {
  const d = S.details;
  const inp = (name, attrs = {}) => h("input", { name, value: d[name] || "", ...attrs });
  const sel = (name, opts) => h("select", { name }, opts.map(o => h("option", { value: o.code, selected: d[name] === o.code }, o.name)));
  const form = h("form", { class: "form", novalidate: true },
    field("License applied for", sel("type", CONFIG.licenseTypes)),
    h("div", { class: "grid2" },
      field("First name", inp("firstName", { autocomplete: "given-name", required: true })),
      field("Middle name", inp("middleName", { autocomplete: "additional-name" }))),
    field("Last name", inp("lastName", { autocomplete: "family-name", required: true })),
    h("div", { class: "grid2" },
      field("Date of birth", inp("dob", { type: "date", max: todayIso(), required: true })),
      field("Sex", sel("sex", [{ code: "F", name: "Female" }, { code: "M", name: "Male" }]))),
    field("Mobile number", inp("mobile", { type: "tel", inputmode: "tel", placeholder: "09XX XXX XXXX", autocomplete: "tel" })),
    field("Address", inp("address", { autocomplete: "street-address", placeholder: "House no., street, city" })),
    field("Identity document", sel("idType", CONFIG.idTypes)),
    field("ID number", inp("idNumber", { required: true })),
    h("div", { class: "form-errors", role: "alert" }),
    h("div", { class: "actions" }, btn("Back", () => go(0), "ghost"), h("button", { class: "btn btn-primary", type: "submit" }, "Continue")));

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    for (const k of Object.keys(f)) f[k] = String(f[k]).trim();
    S.details = f;
    const errs = [];
    if (!f.firstName || !f.lastName) errs.push("Enter your first and last name.");
    if (!f.dob) errs.push("Enter your date of birth.");
    if (!/^(\+?63|0)9\d{9}$/.test(f.mobile.replace(/[\s-]/g, ""))) errs.push("Enter a valid mobile number, e.g. 0917 123 4567.");
    if (!f.idNumber) errs.push("Enter your ID number.");
    const t = typeOf(f.type);
    if (f.dob) {
      const age = ageOn(f.dob);
      if (age < t.minAge) errs.push(`Not eligible: applicants for a ${t.name} must be at least ${t.minAge} years old (you are ${age}).`);
    }
    if (!errs.length) {
      const key = await idKey(f.idType, f.idNumber);
      const dup = (await licensees()).find(r => r.idKey === key);
      if (dup) errs.push(`This ID is already linked to license ${dup.licenseNo}. One person may hold only one license.`);
    }
    const box = form.querySelector(".form-errors");
    box.replaceChildren(...errs.map(m => h("p", {}, m)));
    if (errs.length) {
      if (errs.some(m => m.startsWith("Not eligible") || m.startsWith("This ID"))) await audit("Applicant", "Eligibility check", "REJECTED", { detail: errs.join(" ") });
      return;
    }
    S.mobileVerified = false;
    go(2);
  });
  frameView(card(h("h2", {}, "Applicant details"), h("p", { class: "muted" }, "Eligibility rules are checked as you go."), form));
}

// 3. Mobile OTP ------------------------------------------------------------
function mobile() {
  const code = h("input", { class: "otp", inputmode: "numeric", autocomplete: "one-time-code", maxlength: CONFIG.otp.length, placeholder: "••••••", "aria-label": "Verification code" });
  const info = h("p", { class: "muted" });
  const send = () => {
    S.otp = { code: String(Math.floor(Math.random() * 10 ** CONFIG.otp.length)).padStart(CONFIG.otp.length, "0"), at: Date.now(), tries: 0 };
    info.textContent = `We sent a ${CONFIG.otp.length}-digit code to ${S.details.mobile}.`;
    setTimeout(() => sms(S.otp.code), 900);
  };
  const verify = async () => {
    const o = S.otp;
    if (!o) return;
    if (Date.now() - o.at > CONFIG.otp.expirySec * 1000) { toast("Code expired. We sent a new one.", "warn"); send(); return; }
    if (code.value.trim() !== o.code) {
      o.tries++;
      if (o.tries >= CONFIG.otp.maxAttempts) { toast("Too many wrong codes. We sent a new one.", "warn"); await audit("Applicant", "Mobile OTP", "FAILED", {}); send(); }
      else toast("That code is incorrect.", "bad");
      return;
    }
    S.mobileVerified = true;
    await audit("Applicant", "Mobile OTP", "VERIFIED", { detail: S.details.mobile });
    go(3);
  };
  frameView(card(h("h2", {}, "Verify your mobile number"), info, code,
    h("div", { class: "actions" }, btn("Resend code", send, "ghost"), btn("Verify", verify))));
  code.addEventListener("keydown", e => { if (e.key === "Enter") verify(); });
  send();
}

// 4. Selfie with liveness ---------------------------------------------------
async function selfie() {
  const stage = frameView();
  const r = await faceCapture(stage, {
    challenges: CONFIG.liveness.registrationChallenges,
    title: "Take a live selfie",
    note: "You'll be asked to do two quick actions to prove you're a live person. Remove sunglasses, hats or masks.",
  });
  if (!r) return go(2);
  if (r.failed) {
    await audit("Applicant", "Selfie liveness", "FAILED", { detail: r.reason });
    stage.replaceChildren(card(verdict("fail", "Liveness check failed", r.reason),
      h("div", { class: "actions" }, btn("Try again", () => go(3)))));
    return;
  }
  S.selfie = r;
  await audit("Applicant", "Selfie liveness", "PASSED", { detail: r.challenges.join(", ") });
  go(4);
}

// 5. ID capture, QR, face match --------------------------------------------
async function idDoc() {
  const stage = frameView();
  const idType = idTypeOf(S.details.idType);
  const r = await idCapture(stage, { idType });
  if (!r) return go(3);
  let qrText = r.qrText;
  if (idType.hasQr && !qrText) {
    const choice = await new Promise(res => stage.replaceChildren(card(
      h("h2", {}, "Scan the QR code on your ID"),
      h("p", {}, `We couldn't read the QR code from the photo. Scanning it lets us cross-check the data printed on your ${idType.name}.`),
      h("div", { class: "actions" }, btn("Skip", () => res(false), "ghost"), btn("Scan QR code", () => res(true))))));
    if (choice) qrText = await scanQr(stage, { title: "Scan the ID's QR code", note: "Hold the QR code steady inside the square." });
  }
  const d = distance(S.selfie.template, r.portrait.template);
  S.id = { ...r, qrText, qr: parseIdQr(qrText), distance: d, confidence: confidence(d, CONFIG.thresholds.idMatch), match: d < CONFIG.thresholds.idMatch };
  await audit("Applicant", "ID capture & face match", S.id.match ? "MATCH" : "NO MATCH", { score: S.id.confidence, mode: "Selfie vs ID" });
  go(5);
}

// 6. Review and submit -------------------------------------------------------
function review() {
  const d = S.details, t = typeOf(d.type), idt = idTypeOf(d.idType);
  const row = (k, v) => h("div", { class: "kv" }, h("span", {}, k), h("b", {}, v));
  frameView(card(
    h("h2", {}, "Review your application"),
    h("div", { class: "faces" },
      h("figure", {}, h("img", { src: S.selfie.photo, alt: "Live selfie" }), h("figcaption", {}, "Live selfie")),
      h("div", { class: `match-badge ${S.id.match ? "ok" : "bad"}` }, `${S.id.confidence}%`, h("small", {}, S.id.match ? "match" : "no match")),
      h("figure", {}, h("img", { src: S.id.portrait.photo, alt: "Photo on ID" }), h("figcaption", {}, "Photo on ID"))),
    row("License", t.name), row("Name", `${d.firstName} ${d.middleName ? d.middleName + " " : ""}${d.lastName}`),
    row("Date of birth", fmtDate(d.dob)), row("Sex", d.sex === "F" ? "Female" : "Male"),
    row("Mobile", `${d.mobile} ✓`), row("Identity document", `${idt.name} · ${maskId(d.idNumber)}`),
    S.id.qrText ? row("ID QR code", S.id.qr && S.id.qr.recognized ? "Read" : "Read (format not recognized)") : null,
    h("img", { class: "id-thumb", src: S.id.image, alt: "Captured ID" }),
    h("div", { class: "actions" },
      btn("Retake ID", () => go(4), "ghost"), btn("Retake selfie", () => go(3), "ghost"),
      btn("Submit application", submit))));
}

async function submit() {
  const stage = frameView();
  const list = h("div", { class: "checks" });
  stage.append(card(h("h2", {}, "Verifying your identity"), list));
  const d = S.details, t = typeOf(d.type), idt = idTypeOf(d.idType);
  const results = [];
  const add = async (state, title, detail) => { results.push({ state, title, detail }); list.append(checkRow(state, title, detail)); await new Promise(r => setTimeout(r, 450)); };

  await add("pass", "Mobile number verified", "One-time password confirmed");
  await add("pass", "Liveness confirmed", `Completed: ${S.selfie.challenges.map(c => ({ blink: "blink", left: "turn left", right: "turn right", smile: "smile" }[c])).join(", ")}`);
  await add(S.id.match ? "pass" : "fail", "Selfie matches the photo on the ID", `Match confidence ${S.id.confidence}%`);
  if (idt.hasQr && S.id.qr && S.id.qr.recognized) {
    const cmp = compareIdData(d, S.id.qr);
    const bad = cmp.filter(c => !c.ok).map(c => c.field);
    await add(bad.length ? "fail" : "pass", "ID data matches the application", bad.length ? `Mismatch: ${bad.join(", ")}` : `Checked: ${cmp.map(c => c.field.toLowerCase()).join(", ")}`);
    await add("info", "PhilSys verification", "In production, the PhilSys ID is verified in real time through PhilSys eVerify.");
  } else if (idt.hasQr) {
    await add("warn", "ID QR code not read", "In production, the PhilSys ID is verified in real time through PhilSys eVerify.");
  } else {
    await add("info", "Document authenticity", `In production, a ${idt.name} goes through back-office verification. Simulated as passed in this demo.`);
  }
  const age = ageOn(d.dob);
  await add(age >= t.minAge ? "pass" : "fail", "Eligibility rules met", `Age ${age} · minimum ${t.minAge} for a ${t.name}`);
  const dup = await search1toN(S.selfie.template, CONFIG.thresholds.duplicate);
  await add(dup.hits.length ? "fail" : "pass", "One person, one license (1:N face search)",
    dup.hits.length ? `Face matches existing license ${dup.hits[0].rec.licenseNo} (${dup.hits[0].rec.firstName} ${dup.hits[0].rec.lastName}), ${dup.hits[0].confidence}% confidence`
      : `No duplicate among ${dup.searched} enrolled license holder${dup.searched === 1 ? "" : "s"}`);

  const failed = results.filter(r => r.state === "fail");
  if (failed.length) {
    await audit("Applicant", "KYC registration", "REJECTED", { detail: failed.map(f => f.title).join("; ") });
    stage.append(card(verdict("fail", "Application not approved", failed.map(f => f.title).join(" · ")),
      h("div", { class: "actions" }, btn("Retake selfie", () => go(3), "ghost"), btn("Retake ID", () => go(4), "ghost"), btn("Start over", () => registerView()))));
    return;
  }

  const today = todayIso();
  const rec = {
    licenseNo: await newLicenseNo(), firstName: d.firstName, middleName: d.middleName, lastName: d.lastName,
    dob: d.dob, sex: d.sex, mobile: d.mobile, address: d.address, type: d.type,
    idType: d.idType, idMasked: maskId(d.idNumber), idKey: await idKey(d.idType, d.idNumber),
    issued: today, expiry: addYears(today, t.validityYears), serial: 1, status: "VALID",
    photo: S.selfie.photo, template: Array.from(S.selfie.template), enrolledAt: new Date().toISOString(), lastVerified: null,
  };
  await saveLicensee(rec);
  await audit("Applicant", "KYC registration", "APPROVED", { licenseNo: rec.licenseNo, detail: `${t.name} issued; face template enrolled` });
  S.rec = rec;
  setTimeout(() => go(6), 600);
}

// 7. Result -------------------------------------------------------------------
async function result() {
  const rec = S.rec;
  const qr = await licenseQrPayload(rec);
  const dl = btn("Download license", async () => {
    const a = h("a", { href: await licensePng(rec, qr), download: `${rec.licenseNo}.png` });
    document.body.append(a); a.click(); a.remove();
  }, "secondary");
  frameView(
    card(verdict("pass", "Identity verified — license issued", `License no. ${rec.licenseNo}`),
      licenseCard(rec, qr),
      h("p", { class: "muted small" }, "Your face template is now enrolled with this license. It will be used to confirm it's you for renewals, exams, roadside checks and other services — no passwords needed."),
      h("div", { class: "actions" }, dl, h("a", { class: "btn btn-primary", href: "#/services" }, "Try online services"))));
}
