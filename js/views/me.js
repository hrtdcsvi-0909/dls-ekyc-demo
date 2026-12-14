// Applicant / licence holder portal: face sign-in, progress through the licensing stages,
// knowledge tests, exam booking, applications (provisional, full, upgrade, restoration),
// renewal and replacement with step-up face checks, violations and records.
import { h, mount, card, btn, field, toast, verdict, checkRow, pageHead, fmtDate, money, statusOf, statusPill, todayIso } from "../ui.js";
import { CONFIG } from "../config.js";
import { verifyHolder } from "../components/verify.js";
import { licenseCard, downloadCard } from "../components/license.js";
import { knowledgeTest } from "../components/knowledge.js";
import { pickLicence } from "../components/pick.js";
import { licenceQrPayload } from "../sign.js";
import {
  licensee, vc, saveLicensee, violationsFor, settleViolation, audit, openApplications, applicationsFor, requirements, createApplication,
  testOptions, bookingsFor, createBooking, earliestExamDate, renewalChecks, renewalExpiry, holdsClass, isBlocked, STAGE_NAME, APP_NAME, countryOf, RECOGNITION,
} from "../services.js";

let session = null;
const SESSION_MS = 15 * 60 * 1000;
let stage;

export async function meView() {
  if (session && Date.now() - session.at < SESSION_MS) return dashboard();
  session = null;
  signIn();
}

async function signIn() {
  stage = h("div", { class: "stage" });
  mount(pageHead("My licence", "Sign in with your face — no password", "#/"), stage);
  stage.append(card(h("h2", {}, "Sign in"),
    h("p", { class: "muted" }, "Enter your licence or file number, then look at the camera. Your face is compared with the face enrolled at your application."),
    await pickLicence(async rec => {
      const r = await verifyHolder(stage, rec, { title: "Face sign-in", note: `Signing in as ${rec.firstName} ${rec.lastName}`, actor: "Licence holder", action: "Face sign-in" });
      if (!r) return signIn();
      if (!r.ok) return fail(r, signIn);
      session = { licenceNo: rec.licenceNo, at: Date.now() };
      toast(`Welcome, ${rec.firstName}! Face matched (${r.confidence}%).`, "good");
      dashboard();
    })));
}

function fail(r, retry) {
  stage.replaceChildren(card(
    r.liveness === false ? verdict("fail", "Liveness check failed", r.reason) : verdict("fail", "Face does not match the file holder", `Match confidence ${r.confidence}%. Access denied.`),
    h("div", { class: "actions" }, btn("Try again", retry))));
}

async function stepUp(rec, action) {
  const r = await verifyHolder(stage, rec, { title: "Confirm it's you", note: `${action} requires a fresh face check.`, actor: "Licence holder", action });
  if (!r) { dashboard(); return false; }
  if (!r.ok) { fail(r, dashboard); return false; }
  session.at = Date.now();
  return true;
}

function confirmBox(title, lines, extra = null, cta = "Continue") {
  return new Promise(res => stage.replaceChildren(card(h("h2", {}, title), ...lines.map(l => h("p", {}, l)), extra,
    h("div", { class: "actions" }, btn("Cancel", () => { res(false); dashboard(); }, "ghost"), btn(cta, () => res(true))))));
}

const actionRow = (icon, title, sub, fn) => h("button", { class: "action-row", type: "button", onclick: fn },
  h("span", { class: "ar-icon" }, icon), h("span", { class: "ar-text" }, h("b", {}, title), h("small", {}, sub)), h("span", { class: "chev" }, "›"));

// ---------------------------------------------------------------------------------
async function dashboard() {
  const rec = await licensee(session.licenceNo);
  const apps = await openApplications(rec.licenceNo);
  const opts = await testOptions(rec);
  const vio = await violationsFor(rec.licenceNo);
  const open = vio.filter(v => v.status === "UNSETTLED");
  stage = h("div", { class: "stage" });
  mount(pageHead(`Hi, ${rec.firstName}`, `${STAGE_NAME[rec.stage]} · file ${rec.licenceNo}`, "#/"), stage);

  if (isBlocked(rec)) {
    stage.append(card(verdict("fail", rec.status === "SUSPENDED" ? `Licence suspended until ${fmtDate(rec.suspendedUntil)}` : "Licence cancelled",
      "You may not drive. " + (apps.some(a => a.type === "RESTORATION") ? "Your restoration application is in progress." : "You can apply for restoration once the lawful requirements are met."))));
  }
  if (rec.stage !== "APPLICANT") {
    const qr = await licenceQrPayload(rec);
    stage.append(card(licenseCard(rec, qr), conditions(rec), h("div", { class: "actions" }, btn("Download card", () => downloadCard(rec, qr), "secondary"))));
  } else {
    stage.append(card(h("h2", {}, "No licence issued yet"), h("p", { class: "muted" }, "Your identity is verified and your application is in progress. Complete the steps below.")));
  }
  stage.append(progress(rec));

  for (const a of apps) stage.append(await appCard(rec, a, opts));

  const svc = [];
  const hasOpen = t => apps.some(a => a.type === t);
  if (rec.stage === "LEARNER" && !hasOpen("PROVISIONAL")) svc.push(actionRow("P", "Apply for a provisional licence", "Checks learner period and examination", () => applyFor(rec, "PROVISIONAL", { cls: rec.classes[0].code })));
  if (rec.stage === "PROVISIONAL" && !hasOpen("FULL")) svc.push(actionRow("F", "Apply for a full licence", "Checks provisional period and eligibility", () => applyFor(rec, "FULL", {})));
  if (rec.stage === "FULL" && !hasOpen("UPGRADE") && CONFIG.vehicleClasses.some(c => !holdsClass(rec, c.code))) svc.push(actionRow("+", "Add a vehicle class (upgrade)", "Knowledge test, examination and medical where required", () => upgrade(rec)));
  if (rec.stage !== "APPLICANT") {
    svc.push(actionRow("⟳", "Renew", `Valid until ${fmtDate(rec.expiry)}`, () => renew(rec)));
    svc.push(actionRow("▭", "Replace a lost, stolen or damaged card", `Current card: no. ${rec.serial}`, () => replace(rec)));
  }
  if (isBlocked(rec) && !hasOpen("RESTORATION")) svc.push(actionRow("↺", "Apply for licence restoration", "After the suspension is served or lawful clearance", () => restoration(rec)));
  svc.push(actionRow("!", "Violations", open.length ? `${open.length} unsettled` : "No unsettled violations", () => violations(rec)));
  svc.push(actionRow("≡", "My records", "Tests, examinations, medical certificates, status history", () => records(rec)));
  stage.append(card(h("h2", {}, "Services"), ...svc), h("div", { class: "actions" }, btn("Sign out", () => { session = null; location.hash = "#/"; }, "ghost")));
}

function conditions(rec) {
  if (rec.stage === "LEARNER") return h("p", { class: "cond" }, "Learner conditions (illustrative): drive only with a full-licence holder beside you and display L plates.");
  if (rec.stage === "PROVISIONAL") return h("p", { class: "cond" }, "Provisional conditions (illustrative): display P plates; zero blood-alcohol limit.");
  return null;
}

function progress(rec) {
  const t = rec.tests || [];
  const steps = rec.origin === "FOREIGN"
    ? [["Identity verified", true], ["Foreign licence recognised", rec.stage === "FULL"], ["Full licence", rec.stage === "FULL"]]
    : [["Identity verified", true], ["Knowledge test", t.some(x => x.kind === "KNOWLEDGE" && x.result === "PASS")], ["Learner permit", ["LEARNER", "PROVISIONAL", "FULL"].includes(rec.stage)],
      ["Driving exam", t.some(x => x.kind === "PRACTICAL" && x.result === "PASS")], ["Provisional", ["PROVISIONAL", "FULL"].includes(rec.stage)], ["Full licence", rec.stage === "FULL"]];
  const cur = steps.findIndex(s => !s[1]);
  return card(h("h2", {}, "Your progress"), h("ol", { class: "timeline" }, steps.map(([label, ok], i) => h("li", { class: ok ? "done" : i === cur ? "active" : "" }, h("span", { class: "dot" }, ok ? "✓" : ""), h("span", {}, label)))));
}

async function appCard(rec, a, opts) {
  const reqs = await requirements(a, rec);
  const ok = reqs.filter(r => r.ok).length;
  const rows = [];
  for (const r of reqs) {
    let act = null;
    if (!r.ok && r.action === "KNOWLEDGE") { const k = opts.knowledge.find(x => x.app.id === a.id); if (k) act = btn("Take knowledge test", () => takeTest(rec, k.cls), "primary small"); }
    if (!r.ok && r.action === "BOOK") {
      const p = opts.practical.find(x => x.app.id === a.id);
      if (p && p.booking) act = h("span", { class: "booked" }, `Booked ${fmtDate(p.booking.date)} ${p.booking.slot} · ${p.booking.centre} · examiner ${p.booking.examinerName}`);
      else if (p) act = btn("Book examination", () => book(rec, a, p.cls), "primary small");
    }
    if (!r.ok && r.action === "MEDICAL") act = h("span", { class: "hint" }, "Your medical certificate is recorded by an accredited practitioner or the licensing office (Licensing office › Medical certificates).");
    if (!r.ok && r.action === "WAIT") act = h("span", { class: "hint" }, "Demo tip: move the demo clock forward under Licensing office.");
    if (!r.ok && r.action === "VIOLATIONS") act = btn("Settle violations", () => violations(rec), "secondary small");
    rows.push(h("div", { class: "req" }, checkRow(r.ok ? "pass" : "wait", r.title, r.detail), act ? h("div", { class: "req-act" }, act) : null));
  }
  const ready = ok === reqs.length;
  const extra = a.type === "FOREIGN" ? h("p", { class: "muted small" }, `${countryOf(a.country).name}: ${RECOGNITION[countryOf(a.country).recognition]} · classes ${a.classes.join(", ")}`) : null;
  return card(h("div", { class: "row-between" }, h("h2", {}, `${APP_NAME[a.type]}${a.cls ? ` · class ${a.cls}` : ""}`), h("span", { class: `pill ${ready ? "pill-valid" : "pill-expired"}` }, ready ? "Ready" : `${ok}/${reqs.length}`)),
    h("p", { class: "muted small" }, `Applied ${fmtDate(a.createdOn)}`), extra, ...rows,
    h("p", { class: ready ? "good-note" : "muted small" }, ready ? "All requirements met — awaiting approval and issuance by an authorised officer (Licensing office › Approvals & issuance)." : "Complete the remaining requirements above."));
}

async function takeTest(rec, cls) {
  await knowledgeTest(stage, rec, cls);
  dashboard();
}

async function book(rec, app, cls) {
  const min = earliestExamDate(rec, app);
  const date = h("input", { type: "date", min, value: min });
  const slot = h("select", {}, CONFIG.examSlots.map(s => h("option", {}, s)));
  const centre = h("select", {}, CONFIG.testCentres.map(s => h("option", {}, s)));
  const err = h("p", { class: "bad small", role: "alert" });
  stage.replaceChildren(card(h("h2", {}, `Book a driving examination · class ${cls}`),
    h("p", { class: "muted small" }, app.type === "PROVISIONAL" ? `Earliest date ${fmtDate(min)} (end of the ${CONFIG.rules.learnerPeriodDays}-day learner period). An examiner authorised for class ${cls} is assigned automatically.` : `An examiner authorised for class ${cls} is assigned automatically.`),
    field("Date", date), field("Time", slot), field("Test centre", centre), err,
    h("div", { class: "actions" }, btn("Cancel", dashboard, "ghost"), btn("Confirm booking", async () => {
      if (!date.value || date.value < min) { err.textContent = `Choose a date on or after ${fmtDate(min)}.`; return; }
      try { const b = await createBooking(rec, app, cls, date.value, slot.value, centre.value); toast(`Booked with examiner ${b.examinerName}.`, "good"); dashboard(); }
      catch (e) { err.textContent = e.message; }
    }))));
}

async function applyFor(rec, type, extra) {
  const ok = await confirmBox(`Apply for: ${APP_NAME[type]}`, ["Your eligibility is checked against the licensing rules. Requirements still to meet will be listed on your dashboard."], null, "Submit application");
  if (!ok) return;
  await createApplication(rec, type, extra);
  toast("Application submitted.", "good");
  dashboard();
}

async function upgrade(rec) {
  const avail = CONFIG.vehicleClasses.filter(c => !holdsClass(rec, c.code));
  const sel = h("select", {}, avail.map(c => h("option", { value: c.code }, `${c.code} · ${c.name}${c.medical ? " · medical required" : ""}${c.requires ? ` · requires ${c.requires}` : ""}`)));
  const ok = await confirmBox("Add a vehicle class", ["Requirements: minimum age, base class, medical certificate where required, knowledge test and practical examination for the new class."], field("Class to add", sel), "Submit application");
  if (!ok) return;
  await createApplication(rec, "UPGRADE", { cls: sel.value });
  toast("Upgrade application submitted.", "good");
  dashboard();
}

async function renew(rec) {
  const checks = await renewalChecks(rec);
  const blocked = checks.filter(c => !c.ok);
  const newExp = renewalExpiry(rec);
  stage.replaceChildren(card(h("h2", {}, "Renew"), h("p", { class: "muted small" }, "Compliance checks"),
    h("div", { class: "checks" }, checks.map(c => checkRow(c.ok ? "pass" : "fail", c.title, c.detail))),
    blocked.length ? verdict("fail", "Renewal not possible yet", "Resolve the items above first.") : h("p", {}, `New validity: until ${fmtDate(newExp)}. A new card (no. ${rec.serial + 1}) replaces the current one.`),
    h("div", { class: "actions" }, btn("Back", dashboard, "ghost"), blocked.length ? null : btn("Renew now", async () => {
      if (!(await stepUp(rec, "Licence renewal"))) return;
      rec.expiry = newExp; rec.serial += 1; rec.issued = todayIso();
      await saveLicensee(rec);
      await audit("Licence holder", "Licence renewal", "COMPLETED", { licenceNo: rec.licenceNo, detail: `Valid until ${newExp}` });
      toast("Renewed.", "good"); dashboard();
    }))));
}

async function replace(rec) {
  const reason = h("select", {}, ["Lost", "Stolen", "Damaged"].map(r => h("option", {}, r)));
  const ok = await confirmBox("Replace card", [`Card no. ${rec.serial} will stop being valid; its QR code is flagged as replaced if scanned.`], field("Reason", reason));
  if (!ok || !(await stepUp(rec, "Card replacement"))) return;
  rec.serial += 1;
  await saveLicensee(rec);
  await audit("Licence holder", "Card replacement", "COMPLETED", { licenceNo: rec.licenceNo, detail: `${reason.value}; new card no. ${rec.serial}` });
  toast(`Replacement card issued (no. ${rec.serial}).`, "good");
  dashboard();
}

async function restoration(rec) {
  const ok = await confirmBox("Apply for licence restoration", [rec.status === "SUSPENDED" ? `Your suspension ends on ${fmtDate(rec.suspendedUntil)}.` : "A cancelled licence is restored only after lawful clearance (for example a court order or authority decision), recorded by a compliance officer."], null, "Apply");
  if (!ok || !(await stepUp(rec, "Restoration application"))) return;
  await createApplication(rec, "RESTORATION", {});
  toast("Restoration application submitted.", "good");
  dashboard();
}

async function violations(rec) {
  const list = await violationsFor(rec.licenceNo);
  stage.replaceChildren(card(h("h2", {}, "Violations"),
    list.length ? h("div", { class: "vio-list" }, list.map(v => h("div", { class: "vio" },
      h("div", {}, h("b", {}, v.name), h("small", {}, `${fmtDate(v.date)} · ${v.channel} · ${money(v.fine)}`)),
      v.status === "SETTLED" ? h("span", { class: "pill pill-valid" }, "Settled") : btn("Settle", async () => {
        if (!(await confirmBox("Settle violation", [v.name, `Amount: ${money(v.fine)} (simulated payment)`]))) return;
        if (!(await stepUp(rec, "Violation settlement"))) return;
        await settleViolation(v); toast("Violation settled.", "good"); violations(rec);
      }, "secondary small")))) : h("p", { class: "muted" }, "No violations recorded."),
    h("div", { class: "actions" }, btn("Back", dashboard, "ghost"))));
}

async function records(rec) {
  const apps = await applicationsFor(rec.licenceNo);
  const bks = await bookingsFor(rec.licenceNo);
  const sec = (title, items, empty) => [h("h3", {}, title), items.length ? h("div", { class: "rec-list" }, items) : h("p", { class: "muted small" }, empty)];
  stage.replaceChildren(card(h("h2", {}, "My records"),
    ...sec("Tests and examinations", (rec.tests || []).slice().reverse().map(t => h("div", { class: "rec" },
      h("b", {}, `${t.kind === "KNOWLEDGE" ? "Knowledge test" : "Driving examination"} · class ${t.cls}`),
      h("small", {}, `${fmtDate(t.date)} · ${t.result === "PASS" ? "Passed" : "Not passed"}${t.score !== undefined ? ` · ${t.score}%` : ""}${t.examinerName ? ` · examiner ${t.examinerName}` : ""}${t.faults !== undefined ? ` · ${t.faults} faults` : ""}`))), "None yet."),
    ...sec("Examination bookings", bks.map(b => h("div", { class: "rec" }, h("b", {}, `Class ${b.cls} · ${fmtDate(b.date)} ${b.slot}`), h("small", {}, `${b.centre} · examiner ${b.examinerName} · ${b.status.toLowerCase()}`))), "None."),
    ...sec("Medical certificates", (rec.medical || []).map(m => h("div", { class: "rec" }, h("b", {}, `${m.certNo} · ${m.outcome.replace(/_/g, " ").toLowerCase()}`),
      h("small", {}, `${m.clinic} · ${m.practitioner} · classes ${m.classes.join(", ")} · valid until ${fmtDate(m.expiry)}${m.expiry < todayIso() ? " (expired)" : ""}`))), "None on record."),
    ...sec("Status history", (rec.statusHistory || []).slice().reverse().map(s => h("div", { class: "rec" }, h("b", {}, `${s.action.toLowerCase()} · ${fmtDate(s.date)}`), h("small", {}, `${s.reason}${s.ref ? ` · ref ${s.ref}` : ""}${s.until ? ` · until ${fmtDate(s.until)}` : ""} · ${s.officer}`))), "No changes."),
    ...sec("Applications", apps.map(a => h("div", { class: "rec" }, h("b", {}, `${APP_NAME[a.type]}${a.cls ? ` · class ${a.cls}` : ""}`),
      h("small", {}, `${fmtDate(a.createdOn)} · ${a.status.replace("_", " ").toLowerCase()}${a.officer ? ` · ${a.officer}` : ""}${a.reason ? ` · ${a.reason}` : ""}`))), "None."),
    h("div", { class: "actions" }, btn("Back", dashboard, "ghost"))));
}
