// Licensing office: approvals & authorised issuance, driving examinations (examiner authorisation, scheduling, results),
// medical certificates, suspensions & cancellations, staff authorisations, registry, audit trail and the demo clock.
import { h, mount, card, btn, field, toast, verdict, checkRow, pageHead, fmtDate, fmtTime, money, statusPill, todayIso, realTodayIso, clockOffset, setClockOffset, addDays, daysBetween } from "../ui.js";
import { CONFIG } from "../config.js";
import { db, resetAll } from "../store.js";
import { faceCapture } from "../components/capture.js";
import { verifyHolder } from "../components/verify.js";
import { requireStaff, staffBar, roleName } from "../components/staff.js";
import { pickLicence } from "../components/pick.js";
import { licenseCard } from "../components/license.js";
import { licenceQrPayload } from "../sign.js";
import {
  licensees, licensee, applications, requirements, approve, reject, approverRole, APP_NAME, STAGE_NAME, bookings, recordTest, staffList,
  search1toN, audit, recordMedical, changeStatus, createApplication, isBlocked, countryOf, RECOGNITION, classCodes,
} from "../services.js";
import { tile } from "./enforce.js";

const route = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
const head = (title, sub, back = "#/office") => [pageHead(title, sub, back), staffBar(() => route())];

// ---------- menu & demo clock ----------
export async function officeMenu() {
  const apps = (await applications()).filter(a => a.status === "IN_PROGRESS");
  const bks = (await bookings()).filter(b => b.status === "BOOKED");
  mount(...head("Licensing office", "Processing, authorisation and compliance", "#/"),
    clockCard(),
    h("div", { class: "tiles" },
      tile("#/office/approvals", "✔", "Approvals & issuance", `${apps.length} application${apps.length === 1 ? "" : "s"} in progress · authorised officers only`),
      tile("#/office/exams", "◷", "Driving examinations", `${bks.length} booked · examiner authorisation, scheduling, results`),
      tile("#/office/medical", "✚", "Medical certificates", "Record and verify certificates"),
      tile("#/office/status", "⦸", "Suspensions & cancellations", "Record changes in licence status"),
      tile("#/office/staff", "☺", "Staff & authorisations", "Examiners (by vehicle class), issuing officers, medical registrars, compliance officers (suspensions, cancellations, restorations)"),
      tile("#/office/registry", "▤", "Registry", "All licence files and violations"),
      tile("#/office/audit", "≡", "Audit trail", "Every check and decision, time-stamped")));
}

export function clockCard() {
  const off = clockOffset();
  const set = d => { setClockOffset(d); toast(d ? `Demo date is now ${fmtDate(todayIso())}.` : "Demo clock reset to today.", "good"); route(); };
  return card(h("div", { class: "row-between" }, h("div", {}, h("h2", {}, "Demo clock"),
    h("p", { class: "muted small" }, off ? `Demo date ${fmtDate(todayIso())} (+${off} days from the real date ${fmtDate(realTodayIso())})` : `Demo date = today (${fmtDate(todayIso())})`)),
    off ? h("span", { class: "pill pill-expired" }, `+${off} days`) : null),
    h("p", { class: "muted small" }, "Move time forward to show learner-period, provisional-period, suspension and expiry rules."),
    h("div", { class: "actions wrap" }, btn("+30 days", () => set(off + 30), "secondary small"), btn("+90 days", () => set(off + 90), "secondary small"),
      btn("+1 year", () => set(off + 365), "secondary small"), off ? btn("Reset", () => set(0), "ghost small") : null));
}

// ---------- approvals & issuance ----------
export async function approvalsView() {
  const stage = h("div", { class: "stage" });
  mount(...head("Approvals & issuance", "Applications are approved only by an authorised officer"), stage);
  const all = await applications();
  const apps = all.filter(a => a.status === "IN_PROGRESS");
  const rows = [];
  for (const a of apps) {
    const rec = await licensee(a.licenceNo);
    if (!rec) continue;
    const reqs = await requirements(a, rec), ok = reqs.filter(r => r.ok).length;
    rows.push(h("button", { class: "quick-item", type: "button", onclick: () => detail(stage, a, rec) },
      h("img", { src: rec.photo, alt: "" }),
      h("span", {}, h("b", {}, `${APP_NAME[a.type]}${a.cls ? ` · class ${a.cls}` : a.classes ? ` · ${a.classes.join(", ")}` : ""}`), h("small", {}, `${rec.firstName} ${rec.lastName} · ${rec.licenceNo} · applied ${fmtDate(a.createdOn)}`)),
      h("span", { class: `pill ${ok === reqs.length ? "pill-valid" : "pill-expired"}` }, ok === reqs.length ? "Ready" : `${ok}/${reqs.length}`)));
  }
  const done = all.filter(a => a.status !== "IN_PROGRESS").sort((a, b) => (b.decidedAt || "").localeCompare(a.decidedAt || "")).slice(0, 8);
  stage.append(card(h("h2", {}, "In progress"), rows.length ? h("div", { class: "quick-list" }, rows) : h("p", { class: "muted" }, "No applications in progress.")),
    card(h("h2", {}, "Recent decisions"), done.length ? h("div", { class: "rec-list" }, done.map(a => h("div", { class: "rec" },
      h("b", {}, `${APP_NAME[a.type]} · ${a.licenceNo}`), h("small", {}, `${a.status.toLowerCase()} ${fmtDate(a.decidedOn)} by ${a.officer}${a.reason ? ` · ${a.reason}` : ""}${a.clearanceRef ? ` · clearance ${a.clearanceRef}` : ""}`)))) : h("p", { class: "muted small" }, "None yet.")));
}

async function detail(stage, a, rec) {
  const reqs = await requirements(a, rec);
  const ready = reqs.every(r => r.ok);
  const role = approverRole(a.type);
  const clearance = a.type === "RESTORATION" && rec.status === "CANCELLED" ? h("input", { placeholder: "e.g. Court order 2026-0142" }) : null;
  const reason = h("input", { placeholder: "Reason for rejection" });
  stage.replaceChildren(card(
    h("div", { class: "holder" }, h("img", { src: rec.photo, alt: "" }), h("div", {}, h("b", {}, `${rec.firstName} ${rec.lastName}`),
      h("small", {}, `${rec.licenceNo} · ${STAGE_NAME[rec.stage]}${rec.classes.length ? ` · classes ${classCodes(rec).join(", ")}` : ""}`), h("small", {}, "Status: ", statusPill(rec)))),
    h("h2", {}, `${APP_NAME[a.type]}${a.cls ? ` · class ${a.cls}` : ""}`),
    a.type === "FOREIGN" ? h("p", { class: "muted small" }, `${countryOf(a.country).name} licence ${rec.foreign.licenceNo} · ${RECOGNITION[countryOf(a.country).recognition]} · classes ${a.classes.join(", ")}`) : null,
    h("div", { class: "checks" }, reqs.map(r => checkRow(r.ok ? "pass" : "fail", r.title, r.detail))),
    clearance ? field("Lawful clearance reference (required)", clearance) : null,
    ready ? h("p", { class: "good-note" }, `All requirements met. Approval requires a ${roleName(role).toLowerCase()} signed in by face.`) : verdict("warn", "Not ready for approval", "Requirements above are not all met."),
    h("details", {}, h("summary", {}, "Reject application"), field("Reason", reason), btn("Reject", async () => {
      if (!reason.value.trim()) { toast("Enter a reason.", "warn"); return; }
      const s = await requireStaff(stage, { role, purpose: "Rejecting an application" });
      if (!s) return approvalsView();
      await reject(a, s, reason.value.trim()); toast("Application rejected.", "good"); approvalsView();
    }, "danger small")),
    h("div", { class: "actions" }, btn("Back", approvalsView, "ghost"), btn("Approve and issue", async () => {
      if (clearance && !clearance.value.trim()) { toast("Enter the clearance reference.", "warn"); return; }
      const ref = clearance ? clearance.value.trim() : "";
      const s = await requireStaff(stage, { role, purpose: `Approving a ${APP_NAME[a.type].toLowerCase()}` });
      if (!s) return detail(stage, a, rec);
      const fresh = await licensee(rec.licenceNo);
      if (!(await requirements(a, fresh)).every(r => r.ok)) { toast("Requirements are no longer met.", "bad"); return detail(stage, a, fresh); }
      const out = await approve(a, fresh, s, ref ? { clearanceRef: ref } : {});
      const qr = await licenceQrPayload(out);
      stage.replaceChildren(card(verdict("pass", a.type === "RESTORATION" ? "Licence restored" : `${APP_NAME[a.type]} approved and issued`, `Authorised by ${s.name} · ${fmtDate(todayIso())}`),
        licenseCard(out, qr), h("div", { class: "actions" }, btn("Back to approvals", approvalsView))));
    }, "primary", { disabled: !ready }))));
}

// ---------- driving examinations ----------
const CRITERIA = ["Observation and mirrors", "Vehicle control", "Road positioning", "Signalling", "Speed management", "Junctions and turns"];

export async function examsView() {
  const stage = h("div", { class: "stage wide" });
  mount(...head("Driving examinations", "Examiner authorisation, scheduling and results"), stage);
  const bks = await bookings();
  const examiners = (await staffList()).filter(s => s.roles.includes("EXAMINER"));
  const today = todayIso();
  const booked = bks.filter(b => b.status === "BOOKED"), done = bks.filter(b => b.status !== "BOOKED").reverse();
  stage.append(
    card(h("h2", {}, "Examiner authorisations"), examiners.length ? h("div", { class: "rec-list" }, examiners.map(s => h("div", { class: "rec" }, h("b", {}, s.name), h("small", {}, `${s.staffNo} · authorised for class${s.classes.length > 1 ? "es" : ""} ${s.classes.join(", ") || "none"}`))))
      : h("p", { class: "muted" }, "No examiners yet. ", h("a", { href: "#/office/staff" }, "Add one under Staff & authorisations."))),
    card(h("h2", {}, "Schedule"), booked.length ? h("div", { class: "rec-list" }, booked.map(b => h("div", { class: "rec row-between" },
      h("span", {}, h("b", {}, `${fmtDate(b.date)} ${b.slot} · class ${b.cls}`), h("small", {}, `${b.name} (${b.licenceNo}) · ${b.centre} · examiner ${b.examinerName}`)),
      btn(b.date > today ? "Conduct (future)" : "Conduct exam", () => conduct(stage, b), b.date > today ? "secondary small" : "primary small"))))
      : h("p", { class: "muted" }, "No examinations booked. Candidates book from My licence.")),
    card(h("h2", {}, "Results"), done.length ? h("div", { class: "rec-list" }, done.slice(0, 12).map(b => h("div", { class: "rec" },
      h("b", {}, `${b.name} · class ${b.cls} · ${b.result === "PASS" ? "Passed" : b.result === "FAIL" ? "Not passed" : b.status.toLowerCase()}`), h("small", {}, `${fmtDate(b.date)} ${b.slot} · ${b.centre} · examiner ${b.examinerName}${b.faults !== undefined ? ` · ${b.faults} minor, ${b.serious} serious` : ""}`))))
      : h("p", { class: "muted small" }, "No results yet.")));
}

async function conduct(stage, b) {
  if (b.date > todayIso()) {
    stage.replaceChildren(card(verdict("warn", `Scheduled for ${fmtDate(b.date)}`, "Examinations are conducted on the scheduled date."),
      h("div", { class: "actions" }, btn("Back", examsView, "ghost"), btn("Move demo clock to exam date", () => { setClockOffset(clockOffset() + daysBetween(todayIso(), b.date)); conduct(stage, b); }))));
    return;
  }
  const s = await requireStaff(stage, { role: "EXAMINER", cls: b.cls, purpose: `A class ${b.cls} driving examination` });
  if (!s) return examsView();
  const rec = await licensee(b.licenceNo);
  const chk = await verifyHolder(stage, rec, { title: "Candidate check-in", note: `Confirm the candidate is ${rec.firstName} ${rec.lastName}`, actor: s.name, action: `Exam check-in (class ${b.cls})` });
  if (!chk) return examsView();
  if (!chk.ok) {
    stage.replaceChildren(card(chk.liveness === false ? verdict("fail", "Liveness check failed", chk.reason) : verdict("fail", "Candidate is NOT the applicant", `Match confidence ${chk.confidence}%. Examination refused — possible proxy.`),
      h("div", { class: "actions" }, btn("Back", examsView))));
    return;
  }
  const sels = CRITERIA.map(c => h("select", { "aria-label": c }, ["No fault", "Minor fault", "Serious fault"].map(o => h("option", {}, o))));
  const notes = h("input", { placeholder: "Optional notes" });
  stage.replaceChildren(card(
    verdict("pass", "Candidate identity confirmed", `Match confidence ${chk.confidence}% · examiner ${s.name} (authorised for class ${b.cls})`),
    h("h2", {}, `Examination result · class ${b.cls}`),
    h("p", { class: "muted small" }, "Illustrative marking: fail on any serious fault or more than 3 minor faults."),
    ...CRITERIA.map((c, i) => field(c, sels[i])), field("Notes", notes),
    h("div", { class: "actions" }, btn("Cancel", examsView, "ghost"), btn("Record result", async () => {
      const minor = sels.filter(x => x.value === "Minor fault").length, serious = sels.filter(x => x.value === "Serious fault").length;
      const result = serious === 0 && minor <= 3 ? "PASS" : "FAIL";
      await recordTest(rec, { kind: "PRACTICAL", cls: b.cls, result, faults: minor, serious, examinerId: s.id, examinerName: s.name, centre: b.centre, notes: notes.value });
      Object.assign(b, { status: "COMPLETED", result, faults: minor, serious });
      await db.put("bookings", b);
      await audit(s.name, `Driving examination (class ${b.cls})`, result, { licenceNo: rec.licenceNo, detail: `${minor} minor, ${serious} serious · ${b.centre}` });
      stage.replaceChildren(card(verdict(result === "PASS" ? "pass" : "fail", result === "PASS" ? "Examination passed" : "Examination not passed", `${minor} minor, ${serious} serious faults · recorded by ${s.name}`),
        h("div", { class: "actions" }, btn("Back to examinations", examsView))));
    }))));
}

// ---------- medical certificates ----------
export async function medicalView() {
  const stage = h("div", { class: "stage" });
  mount(...head("Medical certificates", "Recording and verification"), stage);
  const recs = await licensees();
  const certs = recs.flatMap(r => (r.medical || []).map(m => ({ r, m }))).sort((a, b) => b.m.recordedOn.localeCompare(a.m.recordedOn));
  stage.append(
    card(h("h2", {}, "When a certificate is required"), h("p", { class: "small" }, `For classes ${CONFIG.vehicleClasses.filter(c => c.medical).map(c => c.code).join(", ")} and for all drivers aged ${CONFIG.rules.medicalRequiredFromAge}+ (illustrative). Certificates are valid for ${CONFIG.rules.medicalValidityYears} years.`),
      h("div", { class: "actions" }, btn("Record a certificate", () => record(stage)))),
    card(h("h2", {}, `Certificates on record (${certs.length})`), certs.length ? h("div", { class: "rec-list" }, certs.map(({ r, m }) => h("div", { class: "rec row-between" },
      h("span", {}, h("b", {}, `${m.certNo} · ${r.firstName} ${r.lastName}`), h("small", {}, `${m.clinic} · ${m.practitioner} (${m.regNo}) · ${m.outcome.replace(/_/g, " ").toLowerCase()} · classes ${m.classes.join(", ")}`)),
      h("span", { class: `pill ${m.outcome === "UNFIT" || m.expiry < todayIso() ? "pill-suspended" : "pill-valid"}` }, m.outcome === "UNFIT" ? "Unfit" : m.expiry < todayIso() ? "Expired" : `Valid to ${fmtDate(m.expiry)}`))))
      : h("p", { class: "muted small" }, "None yet.")));
}

async function record(stage) {
  const s = await requireStaff(stage, { role: "MEDICAL", purpose: "Recording a medical certificate" });
  if (!s) return medicalView();
  stage.replaceChildren(card(h("h2", {}, "Whose certificate?"), await pickLicence(async rec => {
    const chk = await verifyHolder(stage, rec, { title: "Patient identity check", note: `Confirm the person examined is ${rec.firstName} ${rec.lastName}`, actor: s.name, action: "Medical check-in" });
    if (!chk) return medicalView();
    if (!chk.ok) { stage.replaceChildren(card(verdict("fail", "Not the file holder", `Match confidence ${chk.confidence}%. Certificate not recorded.`), h("div", { class: "actions" }, btn("Back", medicalView)))); return; }
    const certNo = `MC-${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
    const clinic = h("input", { value: "City Medical Clinic" }), pract = h("input", { value: "Dr. A. Reyes" }), reg = h("input", { value: "PRN-104882" });
    const date = h("input", { type: "date", value: todayIso(), max: todayIso() });
    const outcome = h("select", {}, [["FIT", "Fit to drive"], ["FIT_WITH_CONDITIONS", "Fit with conditions"], ["UNFIT", "Unfit to drive"]].map(([v, t]) => h("option", { value: v }, t)));
    const cond = h("input", { placeholder: "e.g. Corrective lenses required" });
    const boxes = CONFIG.vehicleClasses.map(c => h("label", { class: "chk" }, h("input", { type: "checkbox", value: c.code, checked: true }), `${c.code} · ${c.name}`));
    stage.replaceChildren(card(verdict("pass", "Patient identity confirmed", `Match confidence ${chk.confidence}%`), h("h2", {}, `Medical certificate ${certNo}`),
      field("Clinic", clinic), h("div", { class: "grid2" }, field("Practitioner", pract), field("Registration no.", reg)),
      h("div", { class: "grid2" }, field("Examination date", date), field("Outcome", outcome)), field("Conditions", cond),
      h("div", { class: "field" }, h("span", { class: "field-label" }, "Classes covered"), h("div", { class: "chk-row" }, boxes)),
      h("div", { class: "actions" }, btn("Cancel", medicalView, "ghost"), btn("Record certificate", async () => {
        const classes = boxes.map(b => b.querySelector("input")).filter(i => i.checked).map(i => i.value);
        const m = await recordMedical(rec, { certNo, clinic: clinic.value, practitioner: pract.value, regNo: reg.value, date: date.value, outcome: outcome.value, conditions: cond.value, classes }, s);
        stage.replaceChildren(card(verdict(m.outcome === "UNFIT" ? "warn" : "pass", `Certificate ${certNo} recorded`, `Valid until ${fmtDate(m.expiry)} · recorded by ${s.name}`), h("div", { class: "actions" }, btn("Done", medicalView))));
      }))));
  }, { cta: "Select" })));
}

// ---------- suspensions & cancellations ----------
const SUSPEND_REASONS = ["Excess demerit points", "Driving under the influence", "Court order", "Unpaid fines", "Medical unfitness"];
const CANCEL_REASONS = ["Court order — disqualification", "Licence obtained by fraud", "Permanent medical unfitness"];

export async function statusView() {
  const stage = h("div", { class: "stage" });
  mount(...head("Suspensions & cancellations", "Recording and enforcement of changes in licence status"), stage);
  const blocked = (await licensees()).filter(isBlocked);
  stage.append(card(h("h2", {}, "Change a licence status"), await pickLicence(rec => change(stage, rec), { cta: "Open file", filter: r => r.stage !== "APPLICANT" })),
    card(h("h2", {}, `Currently suspended or cancelled (${blocked.length})`), blocked.length ? h("div", { class: "rec-list" }, blocked.map(r => h("div", { class: "rec row-between" },
      h("span", {}, h("b", {}, `${r.firstName} ${r.lastName} · ${r.licenceNo}`), h("small", {}, r.status === "SUSPENDED" ? `Suspended until ${fmtDate(r.suspendedUntil)}` : "Cancelled")), statusPill(r))))
      : h("p", { class: "muted small" }, "None.")),
    h("p", { class: "muted small" }, "Enforcement: a suspended or cancelled licence fails every roadside check and blocks renewals and applications. Restoration is processed under Approvals & issuance after the holder applies."));
}

async function change(stage, rec) {
  const kind = h("select", {}, [["SUSPENDED", "Suspend"], ["CANCELLED", "Cancel"]].map(([v, t]) => h("option", { value: v }, t)));
  const reason = h("select", {});
  const days = h("input", { type: "number", min: 1, value: 90 });
  const ref = h("input", { placeholder: "e.g. Order 2026-0098" });
  const daysField = field("Suspension period (days)", days);
  const sync = () => { reason.replaceChildren(...(kind.value === "SUSPENDED" ? SUSPEND_REASONS : CANCEL_REASONS).map(r => h("option", {}, r))); daysField.hidden = kind.value !== "SUSPENDED"; };
  kind.addEventListener("change", sync); sync();
  stage.replaceChildren(card(
    h("div", { class: "holder" }, h("img", { src: rec.photo, alt: "" }), h("div", {}, h("b", {}, `${rec.firstName} ${rec.lastName}`), h("small", {}, `${rec.licenceNo} · ${STAGE_NAME[rec.stage]} · classes ${classCodes(rec).join(", ")}`), h("small", {}, "Status: ", statusPill(rec)))),
    isBlocked(rec) ? h("div", {}, verdict("warn", `Already ${rec.status.toLowerCase()}`, "Restore through Approvals & issuance once the holder applies."),
      h("div", { class: "actions" }, btn("Start restoration on the holder's behalf", async () => { await createApplication(rec, "RESTORATION", { by: "Office" }); toast("Restoration application created.", "good"); location.hash = "#/office/approvals"; }, "secondary")))
      : h("div", {}, field("Action", kind), field("Reason", reason), daysField, field("Legal reference", ref),
        h("div", { class: "actions" }, btn("Cancel", statusView, "ghost"), btn("Record status change", async () => {
          if (!ref.value.trim()) { toast("Enter the legal reference.", "warn"); return; }
          const s = await requireStaff(stage, { role: "STATUS", purpose: "Changing a licence status" });
          if (!s) return statusView();
          const fresh = await licensee(rec.licenceNo);
          await changeStatus(fresh, kind.value, { reason: reason.value, ref: ref.value.trim(), days: days.value }, s);
          stage.replaceChildren(card(verdict("warn", `Licence ${kind.value.toLowerCase()}`, `${reason.value} · ${ref.value}${kind.value === "SUSPENDED" ? ` · until ${fmtDate(addDays(todayIso(), Number(days.value)))}` : ""} · by ${s.name}`),
            h("p", { class: "small" }, "Enforced immediately: roadside checks now report the licence as not valid, and the holder's services are blocked."),
            h("div", { class: "actions" }, btn("Done", statusView))));
        }, "danger"))),
    (rec.statusHistory || []).length ? h("div", {}, h("h3", {}, "Status history"), h("div", { class: "rec-list" }, rec.statusHistory.slice().reverse().map(x => h("div", { class: "rec" }, h("b", {}, `${x.action.toLowerCase()} · ${fmtDate(x.date)}`), h("small", {}, `${x.reason}${x.ref ? ` · ${x.ref}` : ""}${x.until ? ` · until ${fmtDate(x.until)}` : ""} · ${x.officer}`))))) : null));
}

// ---------- staff & authorisations ----------
export async function staffView() {
  const stage = h("div", { class: "stage" });
  mount(...head("Staff & authorisations", "Officers sign in by face; each action checks their authorisation"), stage);
  const list = await staffList();
  const roleBoxes = s => CONFIG.staffRoles.map(r => h("label", { class: "chk" }, h("input", { type: "checkbox", value: r.code, checked: s ? s.roles.includes(r.code) : true }), r.name));
  const classBoxes = s => CONFIG.vehicleClasses.map(c => h("label", { class: "chk" }, h("input", { type: "checkbox", value: c.code, checked: s ? s.classes.includes(c.code) : true }), c.code));
  const vals = boxes => boxes.map(b => b.querySelector("input")).filter(i => i.checked).map(i => i.value);
  const rows = list.map(s => {
    const rb = roleBoxes(s), cb = classBoxes(s);
    const save = async () => { s.roles = vals(rb); s.classes = vals(cb); await db.put("staff", s); await audit("Administrator", "Change staff authorisation", "UPDATED", { detail: `${s.name}: ${s.roles.map(roleName).join(", ") || "no roles"} · classes ${s.classes.join(", ") || "none"}` }); toast(`${s.name} updated.`, "good"); };
    [...rb, ...cb].forEach(l => l.querySelector("input").addEventListener("change", save));
    return h("div", { class: "staff-row" }, h("img", { src: s.photo, alt: "" }),
      h("div", {}, h("b", {}, s.name), h("small", {}, s.staffNo), h("div", { class: "chk-row" }, rb), h("div", { class: "chk-row" }, h("span", { class: "muted small" }, "Examiner classes:"), cb)),
      btn("Remove", async () => { if (!window.confirm(`Remove ${s.name}?`)) return; await db.del("staff", s.id); await audit("Administrator", "Remove staff member", "REMOVED", { detail: s.name }); staffView(); }, "ghost small danger"));
  });
  const name = h("input", { placeholder: "Full name" });
  const rb = roleBoxes(null), cb = classBoxes(null);
  stage.append(
    card(h("h2", {}, `Staff (${list.length})`), list.length ? h("div", { class: "staff-list" }, rows) : h("p", { class: "muted" }, "No staff yet. For a quick demo, add yourself with all roles.")),
    card(h("h2", {}, "Add a staff member"), field("Name", name), h("div", { class: "field" }, h("span", { class: "field-label" }, "Roles"), h("div", { class: "chk-row" }, rb)),
      h("div", { class: "field" }, h("span", { class: "field-label" }, "Examiner authorised for classes"), h("div", { class: "chk-row" }, cb)),
      h("p", { class: "muted small" }, "The new staff member enrols their face with a liveness check. In production, staff enrolment is controlled by an administrator."),
      h("div", { class: "actions" }, btn("Enrol face and save", async () => {
        if (!name.value.trim()) { toast("Enter a name.", "warn"); return; }
        const roles = vals(rb), classes = vals(cb), nm = name.value.trim();
        const cap = await faceCapture(stage, { challenges: CONFIG.liveness.registrationChallenges, title: "Staff face enrolment", note: `Enrolling ${nm}` });
        if (!cap) return staffView();
        if (cap.failed) { stage.replaceChildren(card(verdict("fail", "Liveness check failed", cap.reason), h("div", { class: "actions" }, btn("Back", staffView)))); return; }
        const dup = await search1toN(cap.template, CONFIG.thresholds.duplicate, "staff");
        if (dup.hits.length) { stage.replaceChildren(card(verdict("fail", "Already enrolled as staff", `Face matches ${dup.hits[0].rec.name} (${dup.hits[0].confidence}%).`), h("div", { class: "actions" }, btn("Back", staffView)))); return; }
        const s = { id: crypto.randomUUID(), staffNo: `ST-${String(list.length + 1).padStart(3, "0")}`, name: nm, roles, classes, photo: cap.photo, template: Array.from(cap.template), createdAt: new Date().toISOString(), active: true };
        await db.put("staff", s);
        await audit("Administrator", "Enrol staff member", "ENROLLED", { detail: `${nm}: ${roles.map(roleName).join(", ")} · classes ${classes.join(", ")}` });
        toast(`${nm} enrolled.`, "good"); staffView();
      }))));
}

// ---------- registry ----------
export async function registryView() {
  const stage = h("div", { class: "stage wide" });
  mount(...head("Registry", "Licence files enrolled on this device"), stage);
  const recs = await licensees();
  const vio = (await db.all("violations")).sort((a, b) => b.ts.localeCompare(a.ts));
  stage.append(
    card(h("h2", {}, `Licence files (${recs.length})`), recs.length ? h("div", { class: "reg" }, recs.map(rec => h("div", { class: "reg-row" },
      h("img", { src: rec.photo, alt: "" }),
      h("div", { class: "reg-main" }, h("b", {}, `${rec.firstName} ${rec.lastName}`),
        h("small", {}, `${rec.licenceNo} · ${STAGE_NAME[rec.stage]}${rec.classes.length ? ` · classes ${classCodes(rec).join(", ")}` : ""}${rec.serial ? ` · card ${rec.serial}` : ""}`),
        h("small", {}, rec.expiry ? `Valid until ${fmtDate(rec.expiry)} · ` : "", statusPill(rec)),
        h("small", {}, `${(rec.tests || []).length} test records · ${(rec.medical || []).length} medical · ${rec.origin === "FOREIGN" ? `foreign licence (${countryOf(rec.foreign.country).name})` : "new driver"}`)),
      h("div", { class: "reg-act" }, btn("Delete", async () => {
        if (!window.confirm(`Delete ${rec.licenceNo} and its face template?`)) return;
        await db.del("licensees", rec.licenceNo);
        await audit("Licensing office", "Delete licence file", "DELETED", { licenceNo: rec.licenceNo });
        registryView();
      }, "ghost small danger"))))) : h("p", { class: "muted" }, "None yet. ", h("a", { href: "#/apply" }, "Start a new application."))),
    card(h("h2", {}, `Violations (${vio.length})`), vio.length ? h("div", { class: "vio-list" }, vio.map(v => h("div", { class: "vio" },
      v.photo ? h("img", { src: v.photo, alt: "" }) : null,
      h("div", {}, h("b", {}, v.name), h("small", {}, `${v.licenceNo || "Unlicensed / unidentified"} · ${fmtDate(v.date)} · ${money(v.fine)}`)),
      h("span", { class: `pill ${v.status === "SETTLED" ? "pill-valid" : "pill-suspended"}` }, v.status === "SETTLED" ? "Settled" : "Unsettled")))) : h("p", { class: "muted" }, "No violations recorded.")),
    card(h("h2", {}, "Demo data"), h("p", { class: "muted small" }, "All data lives only in this browser. Erasing removes every file, face template, application, booking, staff member, violation and audit entry, and resets the demo clock."),
      h("div", { class: "actions" }, btn("Erase all demo data", async () => {
        if (!window.confirm("Erase all demo data on this device?")) return;
        await resetAll(); setClockOffset(0); toast("All demo data erased.", "good"); registryView();
      }, "danger"))));
}

// ---------- audit ----------
export async function auditView() {
  const stage = h("div", { class: "stage wide" });
  mount(...head("Audit trail", "Every check and decision, newest first"), stage);
  const rows = (await db.all("audit")).sort((a, b) => b.id - a.id);
  const csv = () => {
    const cols = ["ts", "demoDate", "actor", "action", "result", "licenceNo", "mode", "score", "detail"];
    const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const text = [cols.join(","), ...rows.map(r => cols.map(c => esc(r[c])).join(","))].join("\n");
    const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/csv" })), download: "audit-trail.csv" });
    document.body.append(a); a.click(); a.remove();
  };
  const good = r => /^(PASS|VERIFIED|APPROVED|MATCH|IDENTIFIED|GENUINE|COMPLETED|SETTLED|RECORDED|VALID|SUBMITTED|BOOKED|ENROLLED|UPDATED|FIT)/.test(r);
  stage.append(card(
    h("div", { class: "row-between" }, h("h2", {}, `${rows.length} events`), rows.length ? btn("Export CSV", csv, "secondary") : null),
    rows.length ? h("div", { class: "audit" }, rows.map(r => h("div", { class: "audit-row" },
      h("span", { class: "a-time" }, `${fmtTime(r.ts)}${r.demoDate && r.demoDate !== realTodayIso() ? ` · demo date ${fmtDate(r.demoDate)}` : ""}`),
      h("span", { class: "a-main" }, h("b", {}, r.action), h("small", {}, [r.actor, r.licenceNo, r.mode, r.score !== undefined && r.score !== "" ? `${r.score}%` : null, r.detail].filter(Boolean).join(" · "))),
      h("span", { class: `pill ${good(r.result) ? "pill-valid" : "pill-suspended"}` }, r.result)))) : h("p", { class: "muted" }, "No events yet.")));
}
