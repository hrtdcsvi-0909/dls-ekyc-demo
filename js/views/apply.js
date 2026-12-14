// 1. New applications (and 11. foreign licence recognition): electronic application + identity verification (eKYC).
// The live selfie captured here is enrolled and reused for every later biometric check.
import { h, mount, card, btn, field, steps, sms, toast, checkRow, verdict, pageHead, ageOn, fmtDate, todayIso } from "../ui.js";
import { CONFIG } from "../config.js";
import { faceCapture, idCapture, scanQr } from "../components/capture.js";
import { distance, confidence } from "../face.js";
import {
  vc, idTypeOf, countryOf, licensees, idKey, maskId, newLicenceNo, search1toN, saveLicensee, parseIdQr, compareIdData,
  createApplication, requirements, audit, RECOGNITION, APP_NAME,
} from "../services.js";

const LABELS = ["Consent", "Details", "Mobile", "Selfie", "ID", "Review", "Done"];
let S;

export function applyView() {
  S = { step: 0, details: { route: "NEW", cls: "B" }, otp: null, selfie: null, id: null, foreign: null };
  render();
}

function frameView(...body) {
  const stage = h("div", { class: "stage" });
  mount(pageHead("New application", "Electronic application and identity verification", "#/"), steps(LABELS, S.step), stage);
  stage.append(...body);
  return stage;
}
const go = step => { S.step = step; render(); };
const render = () => [consent, details, mobile, selfie, idDoc, review, done][S.step]();

// 1. Consent -------------------------------------------------------------
function consent() {
  const cb = h("input", { type: "checkbox", id: "agree" });
  const next = btn("Continue", () => go(1), "primary", { disabled: true });
  cb.addEventListener("change", () => { next.disabled = !cb.checked; });
  frameView(card(
    h("h2", {}, "Before you start"),
    h("p", {}, `To process a driver licence application, the ${CONFIG.authorityName} must confirm that you are a real person, that your identity is genuine, and that you meet the eligibility rules.`),
    h("ul", { class: "list" },
      h("li", {}, h("b", {}, "We collect: "), "your personal details, mobile number, a live selfie and a photo of one government ID (and your foreign licence, if you have one)."),
      h("li", {}, h("b", {}, "Your face template "), "is enrolled with your file and used to confirm it's you at every later step: knowledge test, driving examination, medical check, issuance, renewal, roadside checks."),
      h("li", {}, h("b", {}, "In this demo, "), "everything stays on this device. Nothing is uploaded.")),
    h("label", { class: "check-agree" }, cb, h("span", {}, "I agree to the collection and processing of my personal and biometric data for identity verification and licensing.")),
    h("div", { class: "actions" }, next)));
}

// 2. Application details -----------------------------------------------------
function details() {
  const d = S.details;
  const inp = (name, attrs = {}) => h("input", { name, value: d[name] || "", ...attrs });
  const sel = (name, opts) => h("select", { name }, opts.map(o => h("option", { value: o.code, selected: d[name] === o.code }, o.name)));
  const radio = (value, title, sub) => h("label", { class: "route" }, h("input", { type: "radio", name: "route", value, checked: d.route === value }),
    h("span", {}, h("b", {}, title), h("small", {}, sub)));
  const learnerClasses = CONFIG.vehicleClasses.filter(c => !c.requires);
  const foreignBox = h("div", { class: "subform" },
    field("Country that issued your licence", sel("country", CONFIG.foreignCountries)),
    h("div", { class: "grid2" }, field("Foreign licence number", inp("foreignNo")), field("Expiry date", inp("foreignExpiry", { type: "date" }))),
    h("div", { class: "field" }, h("span", { class: "field-label" }, "Classes held on the foreign licence"),
      h("div", { class: "chk-row" }, CONFIG.vehicleClasses.map(c => h("label", { class: "chk" }, h("input", { type: "checkbox", name: "fclass", value: c.code, checked: (d.fclasses || ["B"]).includes(c.code) }), `${c.code} · ${c.name}`)))));
  const newBox = h("div", { class: "subform" }, field("Learner permit class", sel("cls", learnerClasses.map(c => ({ code: c.code, name: `${c.code} · ${c.name} (from age ${c.learnerMinAge})` })))));
  const form = h("form", { class: "form", novalidate: true },
    h("div", { class: "routes" },
      radio("NEW", "New driver", "Apply for a learner permit"),
      radio("FOREIGN", "I hold a foreign licence", "Apply for recognition / exchange")),
    newBox, foreignBox,
    h("h3", {}, "Personal details"),
    h("div", { class: "grid2" }, field("First name", inp("firstName", { autocomplete: "given-name" })), field("Middle name", inp("middleName", { autocomplete: "additional-name" }))),
    field("Last name", inp("lastName", { autocomplete: "family-name" })),
    h("div", { class: "grid2" }, field("Date of birth", inp("dob", { type: "date", max: todayIso() })), field("Sex", sel("sex", [{ code: "F", name: "Female" }, { code: "M", name: "Male" }]))),
    field("Mobile number", inp("mobile", { type: "tel", inputmode: "tel", placeholder: "e.g. 0917 123 4567", autocomplete: "tel" })),
    field("Address", inp("address", { autocomplete: "street-address" })),
    field("Identity document", sel("idType", CONFIG.idTypes)),
    field("ID number", inp("idNumber")),
    h("div", { class: "form-errors", role: "alert" }),
    h("div", { class: "actions" }, btn("Back", () => go(0), "ghost"), h("button", { class: "btn btn-primary", type: "submit" }, "Continue")));
  const sync = () => { const r = form.querySelector("input[name=route]:checked").value; newBox.hidden = r !== "NEW"; foreignBox.hidden = r !== "FOREIGN"; };
  form.addEventListener("change", sync); sync();

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const f = {};
    for (const [k, v] of fd.entries()) if (k !== "fclass") f[k] = String(v).trim();
    f.fclasses = fd.getAll("fclass");
    S.details = f;
    const errs = [];
    if (!f.firstName || !f.lastName) errs.push("Enter your first and last name.");
    if (!f.dob) errs.push("Enter your date of birth.");
    if (!/^\+?\d[\d\s-]{6,}$/.test(f.mobile)) errs.push("Enter a valid mobile number.");
    if (!f.idNumber) errs.push("Enter your ID number.");
    if (f.route === "NEW" && f.dob) {
      const c = vc(f.cls), a = ageOn(f.dob);
      if (a < c.learnerMinAge) errs.push(`Not eligible: a class ${c.code} learner permit requires age ${c.learnerMinAge} (you are ${a}).`);
    }
    if (f.route === "FOREIGN") {
      if (!f.foreignNo) errs.push("Enter your foreign licence number.");
      if (!f.fclasses.length) errs.push("Select at least one class held on your foreign licence.");
      if (!f.foreignExpiry) errs.push("Enter your foreign licence expiry date.");
      else if (f.foreignExpiry < todayIso()) errs.push("Not eligible: an expired foreign licence cannot be recognised.");
      if (f.dob) for (const code of f.fclasses) { const a = ageOn(f.dob); if (a < vc(code).minAge) errs.push(`Not eligible for class ${code}: minimum age ${vc(code).minAge} (you are ${a}).`); }
    }
    if (!errs.length) {
      const key = await idKey(f.idType, f.idNumber);
      const dup = (await licensees()).find(r => r.idKey === key);
      if (dup) errs.push(`This ID is already linked to licence file ${dup.licenceNo}. One person may hold only one licence.`);
    }
    form.querySelector(".form-errors").replaceChildren(...errs.map(m => h("p", {}, m)));
    if (errs.length) {
      if (errs.some(m => m.startsWith("Not eligible") || m.startsWith("This ID"))) await audit("Applicant", "Eligibility check", "REJECTED", { detail: errs.join(" ") });
      return;
    }
    go(2);
  });
  frameView(card(h("h2", {}, "Application"), h("p", { class: "muted" }, "Eligibility rules are checked as you go."), form));
}

// 3. Mobile OTP ----------------------------------------------------------------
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
    if (Date.now() - o.at > CONFIG.otp.expirySec * 1000) { toast("Code expired. We sent a new one.", "warn"); send(); return; }
    if (code.value.trim() !== o.code) {
      o.tries++;
      if (o.tries >= CONFIG.otp.maxAttempts) { toast("Too many wrong codes. We sent a new one.", "warn"); await audit("Applicant", "Mobile OTP", "FAILED", {}); send(); }
      else toast("That code is incorrect.", "bad");
      return;
    }
    await audit("Applicant", "Mobile OTP", "VERIFIED", { detail: S.details.mobile });
    go(3);
  };
  frameView(card(h("h2", {}, "Verify your mobile number"), info, code,
    h("div", { class: "actions" }, btn("Resend code", send, "ghost"), btn("Verify", verify))));
  code.addEventListener("keydown", e => { if (e.key === "Enter") verify(); });
  send();
}

// 4. Selfie with liveness ---------------------------------------------------------
async function selfie() {
  const stage = frameView();
  const r = await faceCapture(stage, {
    challenges: CONFIG.liveness.registrationChallenges, title: "Take a live selfie",
    note: "You'll be asked to do two quick actions to prove you're a live person. Remove sunglasses, hats or masks.",
  });
  if (!r) return go(2);
  if (r.failed) {
    await audit("Applicant", "Selfie liveness", "FAILED", { detail: r.reason });
    stage.replaceChildren(card(verdict("fail", "Liveness check failed", r.reason), h("div", { class: "actions" }, btn("Try again", () => go(3)))));
    return;
  }
  S.selfie = r;
  await audit("Applicant", "Selfie liveness", "PASSED", { detail: r.challenges.join(", ") });
  go(4);
}

// 5. ID capture (+ foreign licence) ---------------------------------------------------
async function idDoc() {
  const stage = frameView();
  const idType = idTypeOf(S.details.idType);
  const r = await idCapture(stage, { idType });
  if (!r) return go(3);
  let qrText = r.qrText;
  if (idType.hasQr && !qrText) {
    const choice = await new Promise(res => stage.replaceChildren(card(
      h("h2", {}, "Scan the QR code on your ID"),
      h("p", {}, `We couldn't read the QR code from the photo. Scanning it lets us cross-check the data on your ${idType.name}.`),
      h("div", { class: "actions" }, btn("Skip", () => res(false), "ghost"), btn("Scan QR code", () => res(true))))));
    if (choice) qrText = await scanQr(stage, { title: "Scan the ID's QR code", note: "Hold the QR code steady inside the square." });
  }
  const d = distance(S.selfie.template, r.portrait.template);
  S.id = { ...r, qrText, qr: parseIdQr(qrText), distance: d, confidence: confidence(d, CONFIG.thresholds.idMatch), match: d < CONFIG.thresholds.idMatch };
  await audit("Applicant", "ID capture & face match", S.id.match ? "MATCH" : "NO MATCH", { score: S.id.confidence, mode: "Selfie vs ID" });

  if (S.details.route === "FOREIGN") {
    const fr = await idCapture(stage, { idType: { name: "foreign driver licence" } });
    if (!fr) return go(4);
    const fd = distance(S.selfie.template, fr.portrait.template);
    S.foreign = { photo: fr.portrait.photo, image: fr.image, distance: fd, confidence: confidence(fd, CONFIG.thresholds.idMatch), match: fd < CONFIG.thresholds.idMatch };
    await audit("Applicant", "Foreign licence capture & face match", S.foreign.match ? "MATCH" : "NO MATCH", { score: S.foreign.confidence, mode: "Selfie vs foreign licence" });
  }
  go(5);
}

// 6. Review & submit ---------------------------------------------------------------------
function review() {
  const d = S.details, idt = idTypeOf(d.idType);
  const row = (k, v) => h("div", { class: "kv" }, h("span", {}, k), h("b", {}, v));
  const faces = (img, label, m) => h("div", { class: "faces" },
    h("figure", {}, h("img", { src: S.selfie.photo, alt: "Live selfie" }), h("figcaption", {}, "Live selfie")),
    h("div", { class: `match-badge ${m.match ? "ok" : "bad"}` }, `${m.confidence}%`, h("small", {}, m.match ? "match" : "no match")),
    h("figure", {}, h("img", { src: img, alt: label }), h("figcaption", {}, label)));
  frameView(card(
    h("h2", {}, "Review your application"),
    faces(S.id.portrait.photo, "Photo on ID", S.id),
    S.foreign ? faces(S.foreign.photo, "Foreign licence", S.foreign) : null,
    row("Applying for", d.route === "NEW" ? `Learner permit · class ${d.cls}` : `Recognition of ${countryOf(d.country).name} licence · classes ${d.fclasses.join(", ")}`),
    d.route === "FOREIGN" ? row("Recognition rule", RECOGNITION[countryOf(d.country).recognition]) : null,
    row("Name", `${d.firstName} ${d.middleName ? d.middleName + " " : ""}${d.lastName}`),
    row("Date of birth", fmtDate(d.dob)), row("Mobile", `${d.mobile} ✓`),
    row("Identity document", `${idt.name} · ${maskId(d.idNumber)}`),
    S.id.qrText ? row("ID QR code", S.id.qr && S.id.qr.recognized ? "Read" : "Read (format not recognised)") : null,
    h("div", { class: "actions" }, btn("Retake ID", () => go(4), "ghost"), btn("Retake selfie", () => go(3), "ghost"), btn("Submit application", submit))));
}

async function submit() {
  const stage = frameView();
  const list = h("div", { class: "checks" });
  stage.append(card(h("h2", {}, "Verifying your identity"), list));
  const d = S.details, idt = idTypeOf(d.idType);
  const results = [];
  const add = async (state, title, detail) => { results.push({ state, title }); list.append(checkRow(state, title, detail)); await new Promise(r => setTimeout(r, 380)); };

  await add("pass", "Mobile number verified", "One-time password confirmed");
  await add("pass", "Liveness confirmed", `Completed: ${S.selfie.challenges.map(c => ({ left: "turn left", right: "turn right", smile: "smile" }[c])).join(", ")}`);
  await add(S.id.match ? "pass" : "fail", "Selfie matches the photo on the ID", `Match confidence ${S.id.confidence}%`);
  if (idt.hasQr && S.id.qr && S.id.qr.recognized) {
    const cmp = compareIdData(d, S.id.qr), bad = cmp.filter(c => !c.ok).map(c => c.field);
    await add(bad.length ? "fail" : "pass", "ID data matches the application", bad.length ? `Mismatch: ${bad.join(", ")}` : `Checked: ${cmp.map(c => c.field.toLowerCase()).join(", ")}`);
  }
  await add("info", "Document authenticity", idt.hasQr ? `In production, the ID is verified in real time with ${CONFIG.nationalIdCheck}.` : `In production, a ${idt.name} goes through document verification. Simulated as passed in this demo.`);
  if (S.foreign) {
    await add(S.foreign.match ? "pass" : "fail", "Foreign licence belongs to the applicant", `Selfie vs foreign licence photo: ${S.foreign.confidence}%`);
    await add("info", `Recognition: ${countryOf(d.country).name}`, RECOGNITION[countryOf(d.country).recognition]);
  }
  const a = ageOn(d.dob);
  const minAge = d.route === "NEW" ? vc(d.cls).learnerMinAge : Math.max(...d.fclasses.map(c => vc(c).minAge));
  await add(a >= minAge ? "pass" : "fail", "Age eligibility", `Age ${a} · minimum ${minAge}`);
  const dup = await search1toN(S.selfie.template, CONFIG.thresholds.duplicate);
  await add(dup.hits.length ? "fail" : "pass", "One person, one licence (1:N face search)",
    dup.hits.length ? `Face matches existing file ${dup.hits[0].rec.licenceNo} (${dup.hits[0].rec.firstName} ${dup.hits[0].rec.lastName}), ${dup.hits[0].confidence}%` : `No duplicate among ${dup.searched} enrolled person${dup.searched === 1 ? "" : "s"}`);

  const failed = results.filter(r => r.state === "fail");
  if (failed.length) {
    await audit("Applicant", "New application", "REJECTED", { detail: failed.map(f => f.title).join("; ") });
    stage.append(card(verdict("fail", "Application not accepted", failed.map(f => f.title).join(" · ")),
      h("div", { class: "actions" }, btn("Retake selfie", () => go(3), "ghost"), btn("Retake ID", () => go(4), "ghost"), btn("Start over", applyView))));
    return;
  }
  const rec = {
    licenceNo: await newLicenceNo(), firstName: d.firstName, middleName: d.middleName, lastName: d.lastName, dob: d.dob, sex: d.sex,
    mobile: d.mobile, address: d.address, idType: d.idType, idMasked: maskId(d.idNumber), idKey: await idKey(d.idType, d.idNumber),
    stage: "APPLICANT", status: "VALID", classes: [], serial: 0, issued: null, expiry: null,
    photo: S.selfie.photo, template: Array.from(S.selfie.template), enrolledAt: new Date().toISOString(), enrolledOn: todayIso(), lastVerified: null,
    tests: [], medical: [], statusHistory: [], origin: d.route,
    foreign: S.foreign ? { country: d.country, licenceNo: d.foreignNo, classes: d.fclasses, expiry: d.foreignExpiry, photo: S.foreign.photo, match: S.foreign.match, confidence: S.foreign.confidence } : null,
  };
  await saveLicensee(rec);
  await audit("Applicant", "Identity verification (eKYC)", "VERIFIED", { licenceNo: rec.licenceNo, detail: "Face template enrolled" });
  S.app = d.route === "NEW" ? await createApplication(rec, "LEARNER", { cls: d.cls }) : await createApplication(rec, "FOREIGN", { classes: d.fclasses, country: d.country });
  S.rec = rec;
  setTimeout(() => go(6), 500);
}

// 7. Done ---------------------------------------------------------------------------------
async function done() {
  const reqs = await requirements(S.app, S.rec);
  frameView(card(
    verdict("pass", "Identity verified — application received", `${APP_NAME[S.app.type]} · file no. ${S.rec.licenceNo}`),
    h("p", {}, "Use your file number and your face to sign in to ", h("b", {}, "My licence"), ". Next steps:"),
    h("div", { class: "checks" }, reqs.map(r => checkRow(r.ok ? "pass" : "wait", r.title, r.detail))),
    h("div", { class: "actions" }, h("a", { class: "btn btn-primary", href: "#/me" }, "Go to My licence"))));
}
