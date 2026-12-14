// Domain logic: licence records, applications and their requirements, tests, bookings,
// medical certificates, status changes, staff authorisations and biometric matching.
import { db, audit } from "./store.js";
import { CONFIG } from "./config.js";
import { distance, confidence } from "./face.js";
import { todayIso, addDays, addMonths, addYears, daysBetween, ageOn, fmtDate, money } from "./ui.js";

const R = CONFIG.rules;
export const vc = code => CONFIG.vehicleClasses.find(c => c.code === code);
export const idTypeOf = code => CONFIG.idTypes.find(t => t.code === code);
export const countryOf = code => CONFIG.foreignCountries.find(c => c.code === code);
export const STAGE_NAME = { APPLICANT: "Applicant", LEARNER: "Learner permit", PROVISIONAL: "Provisional licence", FULL: "Full licence" };
export const APP_NAME = {
  LEARNER: "Learner permit", PROVISIONAL: "Provisional licence", FULL: "Full licence", UPGRADE: "Licence upgrade",
  FOREIGN: "Foreign licence recognition", RESTORATION: "Licence restoration",
};
export const RECOGNITION = { EXCHANGE: "Exchange without tests", KNOWLEDGE: "Knowledge test required", FULL_TEST: "Knowledge and practical tests required" };

// ---------- records ----------
export const licensees = async () => (await db.all("licensees")).sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));
export const licensee = no => db.get("licensees", String(no || "").trim().toUpperCase());
export async function saveLicensee(rec) { await db.put("licensees", rec); return rec; }

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
export const idKey = (idType, idNumber) => sha256(`${idType}|${String(idNumber).replace(/[\s-]/g, "").toUpperCase()}`);
export const maskId = n => { const s = String(n).replace(/\s/g, ""); return s.length <= 4 ? s : "•".repeat(Math.min(8, s.length - 4)) + s.slice(-4); };

export async function newLicenceNo() {
  const yy = String(new Date().getFullYear()).slice(2);
  for (;;) {
    const no = `${CONFIG.licencePrefix}${yy}-${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
    if (!(await licensee(no))) return no;
  }
}

export const classCodes = rec => (rec.classes || []).map(c => c.code);
export const holdsClass = (rec, code) => (rec.classes || []).some(c => c.code === code);
export const age = rec => ageOn(rec.dob);
export const isBlocked = rec => rec.status === "SUSPENDED" || rec.status === "CANCELLED";
export const credentialValid = rec => !isBlocked(rec) && rec.stage !== "APPLICANT" && rec.expiry >= todayIso();

export function medicalNeeded(rec, code) { return !!(vc(code) && vc(code).medical) || age(rec) >= R.medicalRequiredFromAge; }
export function validMedical(rec, code) {
  return (rec.medical || []).filter(m => m.outcome !== "UNFIT" && m.expiry >= todayIso() && m.classes.includes(code))
    .sort((a, b) => b.expiry.localeCompare(a.expiry))[0] || null;
}
export function passedTest(rec, kind, code, since = "0000-00-00") {
  return (rec.tests || []).filter(t => t.kind === kind && t.cls === code && t.result === "PASS" && t.date >= since)
    .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}

// ---------- biometrics ----------
export function match1to1(rec, template, thr = CONFIG.thresholds.verify) {
  const d = distance(Float32Array.from(rec.template), template);
  return { distance: d, match: d < thr, confidence: confidence(d, thr) };
}
export async function search1toN(template, thr = CONFIG.thresholds.identify, store = "licensees") {
  const t0 = performance.now();
  const all = await db.all(store);
  const ranked = all.map(r => {
    const d = distance(Float32Array.from(r.template), template);
    return { rec: r, distance: d, confidence: confidence(d, thr), match: d < thr };
  }).sort((a, b) => a.distance - b.distance);
  return { searched: all.length, ms: Math.round(performance.now() - t0), best: ranked[0] || null, hits: ranked.filter(r => r.match) };
}

// ---------- applications ----------
export const applications = async () => (await db.all("applications")).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const applicationsFor = async no => (await applications()).filter(a => a.licenceNo === no);
export const openApplications = async no => (await applicationsFor(no)).filter(a => a.status === "IN_PROGRESS");

export async function createApplication(rec, type, extra = {}) {
  const app = { id: crypto.randomUUID(), type, licenceNo: rec.licenceNo, status: "IN_PROGRESS", createdOn: todayIso(), createdAt: new Date().toISOString(), ...extra };
  await db.put("applications", app);
  await audit("Applicant", `${APP_NAME[type]} application`, "SUBMITTED", { licenceNo: rec.licenceNo, detail: app.cls ? `Class ${app.cls}` : (app.classes || []).join(", ") });
  return app;
}

const req = (ok, title, detail, action = null) => ({ ok, title, detail, action });

function statusReq(rec) {
  return req(!isBlocked(rec), "Licence not suspended or cancelled", isBlocked(rec) ? `Status: ${rec.status.toLowerCase()}` : "No active suspension or cancellation");
}
function medicalReq(rec, code) {
  if (!medicalNeeded(rec, code)) return null;
  const m = validMedical(rec, code);
  const why = vc(code).medical ? `required for class ${code}` : `required from age ${R.medicalRequiredFromAge}`;
  return req(!!m, "Valid medical certificate", m ? `Certificate ${m.certNo}, valid until ${fmtDate(m.expiry)} (${why})` : `Not on record (${why}). Visit an accredited practitioner.`, m ? null : "MEDICAL");
}
function violationsReq(unsettled) {
  return req(unsettled.length === 0, "No unsettled violations", unsettled.length ? `${unsettled.length} unsettled (${money(unsettled.reduce((s, v) => s + v.fine, 0))})` : "All clear", unsettled.length ? "VIOLATIONS" : null);
}

/** Live requirement checklist for an application. */
export async function requirements(app, rec) {
  const today = todayIso();
  const unsettled = (await violationsFor(rec.licenceNo)).filter(v => v.status === "UNSETTLED");
  const out = [];
  const push = r => r && out.push(r);
  if (app.type === "LEARNER") {
    const c = vc(app.cls);
    push(req(true, "Identity verified (eKYC)", "Live selfie, ID face match and duplicate check passed"));
    push(req(age(rec) >= c.learnerMinAge, `Minimum age ${c.learnerMinAge} for a class ${c.code} learner permit`, `Applicant is ${age(rec)}`));
    push(statusReq(rec));
    push(medicalReq(rec, app.cls));
    const kt = passedTest(rec, "KNOWLEDGE", app.cls, app.createdOn);
    push(req(!!kt, `Knowledge test passed (class ${app.cls})`, kt ? `Scored ${kt.score}% on ${fmtDate(kt.date)}` : `Pass mark ${R.knowledgePassMark}%`, kt ? null : "KNOWLEDGE"));
  } else if (app.type === "PROVISIONAL") {
    const lc = (rec.classes || []).find(x => x.code === app.cls && x.stage === "LEARNER");
    push(req(!!lc && rec.expiry >= today, `Valid learner permit for class ${app.cls}`, lc ? `Valid until ${fmtDate(rec.expiry)}` : "No learner permit for this class"));
    const done = rec.learnerSince ? daysBetween(rec.learnerSince, today) : 0;
    push(req(done >= R.learnerPeriodDays, `Learner period of ${R.learnerPeriodDays} days completed`, `${Math.min(done, R.learnerPeriodDays)} of ${R.learnerPeriodDays} days${done < R.learnerPeriodDays ? ` · eligible from ${fmtDate(addDays(rec.learnerSince, R.learnerPeriodDays))}` : ""}`, done < R.learnerPeriodDays ? "WAIT" : null));
    const pt = passedTest(rec, "PRACTICAL", app.cls, rec.learnerSince || "0000");
    push(req(!!pt, `Practical driving examination passed (class ${app.cls})`, pt ? `Passed on ${fmtDate(pt.date)} · examiner ${pt.examinerName}` : "Book a driving examination", pt ? null : "BOOK"));
    push(req(age(rec) >= vc(app.cls).minAge, `Minimum age ${vc(app.cls).minAge}`, `Applicant is ${age(rec)}`));
    push(statusReq(rec));
  } else if (app.type === "FULL") {
    push(req(rec.stage === "PROVISIONAL" && rec.expiry >= today, "Valid provisional licence", rec.stage === "PROVISIONAL" ? `Valid until ${fmtDate(rec.expiry)}` : "No provisional licence"));
    const done = rec.provisionalSince ? daysBetween(rec.provisionalSince, today) : 0;
    push(req(done >= R.provisionalPeriodDays, `Provisional period of ${R.provisionalPeriodDays} days completed`, `${Math.min(done, R.provisionalPeriodDays)} of ${R.provisionalPeriodDays} days${done < R.provisionalPeriodDays && rec.provisionalSince ? ` · eligible from ${fmtDate(addDays(rec.provisionalSince, R.provisionalPeriodDays))}` : ""}`, done < R.provisionalPeriodDays ? "WAIT" : null));
    const minAge = Math.max(...classCodes(rec).map(c => vc(c).minAge), 0);
    push(req(age(rec) >= minAge, `Minimum age ${minAge}`, `Holder is ${age(rec)}`));
    push(statusReq(rec));
    push(violationsReq(unsettled));
  } else if (app.type === "UPGRADE") {
    const c = vc(app.cls);
    push(req(rec.stage === "FULL" && credentialValid(rec), "Holds a valid full licence", `${STAGE_NAME[rec.stage]} · classes ${classCodes(rec).join(", ") || "none"}`));
    if (c.requires) push(req(holdsClass(rec, c.requires), `Holds class ${c.requires}`, `Class ${c.code} builds on class ${c.requires}`));
    push(req(!holdsClass(rec, c.code), `Class ${c.code} not already held`, ""));
    push(req(age(rec) >= c.minAge, `Minimum age ${c.minAge} for class ${c.code}`, `Holder is ${age(rec)}`));
    push(medicalReq(rec, c.code));
    const kt = passedTest(rec, "KNOWLEDGE", c.code, app.createdOn);
    push(req(!!kt, `Knowledge test passed (class ${c.code})`, kt ? `Scored ${kt.score}%` : `Pass mark ${R.knowledgePassMark}%`, kt ? null : "KNOWLEDGE"));
    const pt = passedTest(rec, "PRACTICAL", c.code, app.createdOn);
    push(req(!!pt, `Practical driving examination passed (class ${c.code})`, pt ? `Passed on ${fmtDate(pt.date)}` : "Book a driving examination", pt ? null : "BOOK"));
    push(statusReq(rec));
    push(violationsReq(unsettled));
  } else if (app.type === "FOREIGN") {
    const f = rec.foreign || {}, ctry = countryOf(f.country) || {};
    push(req(true, "Identity verified (eKYC)", "Live selfie, ID face match and duplicate check passed"));
    push(req(!!f.match, "Foreign licence belongs to the applicant", f.confidence !== undefined ? `Selfie vs foreign licence photo: ${f.confidence}%` : ""));
    push(req(f.expiry >= today, "Foreign licence is current", `Expires ${fmtDate(f.expiry)}`));
    push(req(true, `Recognition: ${ctry.name}`, RECOGNITION[ctry.recognition]));
    const main = app.classes[0];
    if (ctry.recognition !== "EXCHANGE") {
      const kt = passedTest(rec, "KNOWLEDGE", main, app.createdOn);
      push(req(!!kt, `Knowledge test passed (class ${main})`, kt ? `Scored ${kt.score}%` : `Pass mark ${R.knowledgePassMark}%`, kt ? null : "KNOWLEDGE"));
    }
    if (ctry.recognition === "FULL_TEST") {
      const pt = passedTest(rec, "PRACTICAL", main, app.createdOn);
      push(req(!!pt, `Practical driving examination passed (class ${main})`, pt ? `Passed on ${fmtDate(pt.date)}` : "Book a driving examination", pt ? null : "BOOK"));
    }
    for (const code of app.classes) {
      push(req(age(rec) >= vc(code).minAge, `Minimum age ${vc(code).minAge} for class ${code}`, `Applicant is ${age(rec)}`));
      push(medicalReq(rec, code));
    }
  } else if (app.type === "RESTORATION") {
    push(req(isBlocked(rec), "Licence is suspended or cancelled", `Status: ${rec.status.toLowerCase()}`));
    if (rec.status === "SUSPENDED") {
      const ok = !!rec.suspendedUntil && today >= rec.suspendedUntil;
      push(req(ok, "Suspension period served", `Suspended until ${fmtDate(rec.suspendedUntil)}`, ok ? null : "WAIT"));
    }
    if (rec.status === "CANCELLED") push(req(true, "Lawful clearance", "Clearance reference (e.g. court order or authority decision) is recorded by the compliance officer at approval"));
    push(violationsReq(unsettled));
    push(req(true, "Holder identity confirmed by face", "Face check at the time of application"));
  }
  return out;
}

export const approverRole = type => type === "RESTORATION" ? "STATUS" : "ISSUING";

/** Apply an approved application to the licence record. */
export async function approve(app, rec, staff, extra = {}) {
  const today = todayIso();
  const was = rec.stage;
  if (app.type === "LEARNER") {
    Object.assign(rec, { stage: "LEARNER", classes: [{ code: app.cls, stage: "LEARNER", since: today }], learnerSince: today, issued: today, expiry: addMonths(today, R.learnerValidityMonths) });
  } else if (app.type === "PROVISIONAL") {
    Object.assign(rec, { stage: "PROVISIONAL", classes: rec.classes.map(c => ({ ...c, stage: "PROVISIONAL", since: today })), provisionalSince: today, issued: today, expiry: addYears(today, R.provisionalValidityYears) });
  } else if (app.type === "FULL") {
    Object.assign(rec, { stage: "FULL", classes: rec.classes.map(c => ({ ...c, stage: "FULL", since: today })), fullSince: today, issued: today, expiry: addYears(today, R.fullValidityYears) });
  } else if (app.type === "UPGRADE") {
    rec.classes = [...rec.classes, { code: app.cls, stage: "FULL", since: today }];
    rec.issued = today;
  } else if (app.type === "FOREIGN") {
    Object.assign(rec, { stage: "FULL", classes: app.classes.map(code => ({ code, stage: "FULL", since: today })), fullSince: today, issued: today, expiry: addYears(today, R.fullValidityYears) });
  } else if (app.type === "RESTORATION") {
    rec.statusHistory = [...(rec.statusHistory || []), { date: today, action: "RESTORED", reason: "Restoration following lawful clearance", ref: extra.clearanceRef || "", officer: staff.name, from: rec.status }];
    rec.status = "VALID"; rec.suspendedUntil = null;
  }
  if (app.type !== "RESTORATION") rec.serial = (rec.serial || 0) + 1;
  await saveLicensee(rec);
  Object.assign(app, { status: "APPROVED", decidedOn: today, decidedAt: new Date().toISOString(), officer: staff.name, officerId: staff.id, ...extra });
  await db.put("applications", app);
  await audit(staff.name, `${APP_NAME[app.type]} approved`, "APPROVED", {
    licenceNo: rec.licenceNo, detail: app.type === "RESTORATION" ? (extra.clearanceRef ? `Clearance ${extra.clearanceRef}` : "Suspension period served") : `${STAGE_NAME[was] || was} → ${STAGE_NAME[rec.stage]} · classes ${classCodes(rec).join(", ")}`,
  });
  return rec;
}

export async function reject(app, staff, reason) {
  Object.assign(app, { status: "REJECTED", decidedOn: todayIso(), decidedAt: new Date().toISOString(), officer: staff.name, reason });
  await db.put("applications", app);
  await audit(staff.name, `${APP_NAME[app.type]} rejected`, "REJECTED", { licenceNo: app.licenceNo, detail: reason });
}

// ---------- renewal & replacement ----------
export async function renewalChecks(rec) {
  const unsettled = (await violationsFor(rec.licenceNo)).filter(v => v.status === "UNSETTLED");
  const out = [statusReq(rec), violationsReq(unsettled)];
  for (const c of classCodes(rec)) { const m = medicalReq(rec, c); if (m) out.push(m); }
  const days = daysBetween(todayIso(), rec.expiry);
  out.push(req(true, "Renewal window", days > R.renewalWindowDays ? `Renewal normally opens ${R.renewalWindowDays} days before expiry (${days} days left); early renewal is allowed in the demo` : days >= 0 ? `Expires in ${days} days` : `Expired ${-days} days ago`));
  return out;
}
export function renewalExpiry(rec) {
  const from = rec.expiry > todayIso() ? rec.expiry : todayIso();
  if (rec.stage === "LEARNER") return addMonths(from, R.learnerValidityMonths);
  if (rec.stage === "PROVISIONAL") return addYears(from, R.provisionalValidityYears);
  return addYears(from, R.fullValidityYears);
}

// ---------- tests & bookings ----------
export async function recordTest(rec, test) {
  const t = { id: crypto.randomUUID(), date: todayIso(), ...test };
  rec.tests = [...(rec.tests || []), t];
  await saveLicensee(rec);
  return t;
}

export const bookings = async () => (await db.all("bookings")).sort((a, b) => (a.date + a.slot).localeCompare(b.date + b.slot));
export const bookingsFor = async no => (await bookings()).filter(b => b.licenceNo === no);

/** Classes this holder may currently take a knowledge test or practical exam for, with the application behind each. */
export async function testOptions(rec) {
  const apps = await openApplications(rec.licenceNo);
  const booked = (await bookingsFor(rec.licenceNo)).filter(b => b.status === "BOOKED");
  const knowledge = [], practical = [];
  for (const a of apps) {
    const recog = a.type === "FOREIGN" ? countryOf(rec.foreign.country).recognition : null;
    const kcls = a.type === "FOREIGN" ? a.classes[0] : a.cls;
    const needK = a.type === "LEARNER" || a.type === "UPGRADE" || (a.type === "FOREIGN" && recog !== "EXCHANGE");
    if (needK && !passedTest(rec, "KNOWLEDGE", kcls, a.createdOn)) knowledge.push({ app: a, cls: kcls });
    let pc = null;
    if (a.type === "PROVISIONAL") pc = a.cls;
    if (a.type === "UPGRADE" && passedTest(rec, "KNOWLEDGE", a.cls, a.createdOn)) pc = a.cls;
    if (a.type === "FOREIGN" && recog === "FULL_TEST" && passedTest(rec, "KNOWLEDGE", kcls, a.createdOn)) pc = kcls;
    if (pc && !passedTest(rec, "PRACTICAL", pc, a.type === "PROVISIONAL" ? rec.learnerSince : a.createdOn)) {
      practical.push({ app: a, cls: pc, booking: booked.find(b => b.cls === pc) || null });
    }
  }
  return { knowledge, practical };
}

/** Earliest date the practical exam may be taken. */
export function earliestExamDate(rec, app) {
  const tomorrow = addDays(todayIso(), 1);
  if (app.type === "PROVISIONAL" && rec.learnerSince) {
    const d = addDays(rec.learnerSince, R.learnerPeriodDays);
    return d > tomorrow ? d : tomorrow;
  }
  return tomorrow;
}

export async function staffList() { return (await db.all("staff")).sort((a, b) => a.name.localeCompare(b.name)); }
export const isAuthorised = (staff, role, cls = null) => !!staff && staff.active !== false && staff.roles.includes(role) && (!cls || role !== "EXAMINER" || staff.classes.includes(cls));

export async function assignExaminer(cls, date) {
  const examiners = (await staffList()).filter(s => isAuthorised(s, "EXAMINER", cls));
  if (!examiners.length) return null;
  const load = await bookings();
  const n = s => load.filter(x => x.examinerId === s.id && x.date === date && x.status === "BOOKED").length;
  return examiners.sort((a, b) => n(a) - n(b))[0];
}

export async function createBooking(rec, app, cls, date, slot, centre) {
  const ex = await assignExaminer(cls, date);
  if (!ex) throw new Error(`No examiner is authorised for class ${cls} yet. Add one under Licensing office › Staff & authorisations.`);
  const b = { id: crypto.randomUUID(), licenceNo: rec.licenceNo, name: `${rec.firstName} ${rec.lastName}`, appId: app.id, cls, date, slot, centre, examinerId: ex.id, examinerName: ex.name, status: "BOOKED", createdAt: new Date().toISOString() };
  await db.put("bookings", b);
  await audit("Applicant", "Driving examination booked", "BOOKED", { licenceNo: rec.licenceNo, detail: `Class ${cls} · ${date} ${slot} · ${centre} · examiner ${ex.name}` });
  return b;
}

// ---------- medical ----------
export async function recordMedical(rec, m, staff) {
  const cert = { id: crypto.randomUUID(), recordedOn: todayIso(), recordedBy: staff.name, expiry: addYears(m.date, R.medicalValidityYears), ...m };
  rec.medical = [...(rec.medical || []), cert];
  await saveLicensee(rec);
  await audit(staff.name, "Medical certificate recorded", m.outcome.replace(/_/g, " "), { licenceNo: rec.licenceNo, detail: `${m.certNo} · ${m.clinic} · classes ${m.classes.join(", ")} · valid until ${cert.expiry}` });
  return cert;
}

// ---------- status changes ----------
export async function changeStatus(rec, action, { reason, ref, days }, staff) {
  const today = todayIso();
  const entry = { date: today, action, reason, ref, officer: staff.name, from: rec.status };
  if (action === "SUSPENDED") { rec.status = "SUSPENDED"; rec.suspendedUntil = addDays(today, Number(days)); entry.until = rec.suspendedUntil; }
  if (action === "CANCELLED") { rec.status = "CANCELLED"; rec.suspendedUntil = null; }
  rec.statusHistory = [...(rec.statusHistory || []), entry];
  await saveLicensee(rec);
  await audit(staff.name, action === "SUSPENDED" ? "Licence suspended" : "Licence cancelled", action, { licenceNo: rec.licenceNo, detail: `${reason} · ref ${ref}${entry.until ? ` · until ${entry.until}` : ""}` });
}

// ---------- violations ----------
export async function violationsFor(licenceNo) {
  return (await db.all("violations")).filter(v => v.licenceNo === licenceNo).sort((a, b) => b.ts.localeCompare(a.ts));
}
export async function recordViolation({ licenceNo = null, code, photo = null, channel = "Roadside" }) {
  const vt = CONFIG.violationTypes.find(v => v.code === code);
  const v = { id: crypto.randomUUID(), ts: new Date().toISOString(), date: todayIso(), licenceNo, code, name: vt.name, fine: vt.fine, status: "UNSETTLED", photo, channel };
  await db.put("violations", v);
  await audit("Enforcer", "Record violation", "RECORDED", { licenceNo: licenceNo || "Unlicensed driver", detail: vt.name });
  return v;
}
export async function settleViolation(v) {
  v.status = "SETTLED"; v.settledAt = new Date().toISOString();
  await db.put("violations", v);
  await audit("Licence holder", "Settle violation", "SETTLED", { licenceNo: v.licenceNo, detail: v.name });
}

// ---------- ID QR (best-effort parse of a JSON payload printed on national ID cards) ----------
export function parseIdQr(text) {
  if (!text) return null;
  let obj = null;
  try { obj = JSON.parse(text); } catch { /* not JSON */ }
  if (!obj || typeof obj !== "object") return { recognized: false, raw: text };
  const src = obj.subject && typeof obj.subject === "object" ? obj.subject : obj;
  const pick = (...keys) => { for (const k of Object.keys(src)) if (keys.includes(k.toLowerCase())) return String(src[k]).trim(); return ""; };
  const dobRaw = pick("dob", "dateofbirth", "birthdate", "date_of_birth");
  let dob = "";
  if (dobRaw) { const d = new Date(dobRaw); if (!isNaN(d)) dob = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  return { recognized: true, raw: text, lastName: pick("lname", "lastname", "last_name", "surname"), firstName: pick("fname", "firstname", "first_name", "givenname"),
    middleName: pick("mname", "middlename", "middle_name"), dob, pcn: pick("pcn", "idnumber", "id_number", "nin") };
}
const norm = s => String(s || "").toUpperCase().replace(/[^A-Z]/g, "");
export function compareIdData(details, qr) {
  const out = [];
  if (qr.lastName) out.push({ field: "Last name", ok: norm(qr.lastName) === norm(details.lastName) });
  if (qr.firstName) out.push({ field: "First name", ok: norm(qr.firstName).startsWith(norm(details.firstName)) || norm(details.firstName).startsWith(norm(qr.firstName)) });
  if (qr.dob) out.push({ field: "Date of birth", ok: qr.dob === details.dob });
  if (qr.pcn) out.push({ field: "ID number", ok: qr.pcn.replace(/\D/g, "") === String(details.idNumber).replace(/\D/g, "") });
  return out;
}

export { audit, todayIso };
