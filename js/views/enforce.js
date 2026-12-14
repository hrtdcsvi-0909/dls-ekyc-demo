// Roadside enforcement: licence authenticity, status and vehicle-class checks, 1:1 driver match,
// 1:N driver identification, and recording violations.
import { h, mount, card, btn, field, toast, checkRow, verdict, pageHead, fmtDate, statusOf, statusPill, money } from "../ui.js";
import { CONFIG } from "../config.js";
import { scanQr } from "../components/capture.js";
import { verifyHolder, identifyPerson } from "../components/verify.js";
import { pickLicence } from "../components/pick.js";
import { verifyLicenceQr, forgedPayload, licenceQrPayload } from "../sign.js";
import { licensee, licensees, vc, violationsFor, recordViolation, audit, STAGE_NAME, classCodes, holdsClass } from "../services.js";

export const tile = (href, icon, title, sub) => h("a", { class: "tile", href }, h("span", { class: "tile-icon" }, icon), h("b", {}, title), h("small", {}, sub));

export function enforceMenu() {
  mount(pageHead("Roadside enforcement", "For traffic officers", "#/"),
    h("div", { class: "tiles" },
      tile("#/enforce/verify", "▣", "Verify a licence", "Genuine? Current card? Valid status? Covers this vehicle? Is the driver the holder? (1:1)"),
      tile("#/enforce/identify", "◎", "Identify a driver", "No licence, or doubtful details? Search all licence holders by face (1:N)")));
}

const CONDITIONS = {
  LEARNER: "Learner permit: must be accompanied by a full-licence holder and display L plates (illustrative).",
  PROVISIONAL: "Provisional licence: P plates and zero blood-alcohol limit (illustrative).",
};

export async function verifyView() {
  const stage = h("div", { class: "stage" });
  mount(pageHead("Verify a licence", "Authenticity, status, vehicle class and driver match", "#/enforce"), stage);
  const all = (await licensees()).filter(r => r.stage !== "APPLICANT");
  const replaced = all.find(r => r.serial > 1);
  stage.append(
    card(h("h2", {}, "Scan the licence"), h("p", { class: "muted" }, "Scan the QR code on the licence or permit (printed or on screen)."),
      h("div", { class: "actions" }, btn("Scan licence QR", async () => {
        const t = await scanQr(stage, { title: "Scan licence QR", note: "Point at the QR code on the card." });
        if (t === null) return verifyView();
        authenticity(stage, { qrText: t });
      }))),
    card(h("h2", {}, "Or enter the licence number"), await pickLicence(rec => authenticity(stage, { licenceNo: rec.licenceNo }), { cta: "Check licence", filter: r => r.stage !== "APPLICANT" })),
    card(h("h2", {}, "Demo samples"), h("p", { class: "muted small" }, "See how the system reacts to problem licences."),
      h("div", { class: "actions wrap" },
        btn("Fake (forged) licence", () => authenticity(stage, { qrText: forgedPayload(all[0]), sample: "Forged QR" }), "secondary"),
        replaced ? btn("Old card that was replaced", async () => authenticity(stage, { qrText: await licenceQrPayload(replaced, replaced.serial - 1), sample: "Superseded card" }), "secondary") : null)));
}

async function authenticity(stage, { qrText = null, licenceNo = null, sample = null }) {
  const rows = [];
  let rec = null, state = "pass", title = "Genuine and valid";
  const fail = t => { if (state === "pass") { state = "fail"; title = t; } };
  if (qrText !== null) {
    const v = await verifyLicenceQr(qrText);
    if (!v.format) { rows.push(["fail", "Not a licence QR code", "The code was not issued by this licensing system."]); fail("Not a valid licence"); }
    else {
      rows.push(v.signatureValid ? ["pass", "Digital signature valid", "Issued by the licensing authority and not altered."] : ["fail", "Digital signature invalid", "The QR code is forged or its data was altered."]);
      if (!v.signatureValid) fail("Fake or altered licence");
      rec = await licensee(v.licenceNo);
      if (rec && v.signatureValid && v.serial !== rec.serial) { rows.push(["fail", "Replaced card", `This is card no. ${v.serial}; the current card is no. ${rec.serial}.`]); fail("Card no longer valid (replaced)"); }
      else if (rec && v.signatureValid) rows.push(["pass", "Current card", `Card no. ${rec.serial}`]);
    }
  } else {
    rec = await licensee(licenceNo);
    rows.push(["info", "Entered manually", "No card scanned, so the QR signature was not checked."]);
  }
  if (rec) {
    rows.push(["pass", "Licence record found", `${rec.licenceNo} · ${STAGE_NAME[rec.stage]} · classes ${classCodes(rec).join(", ") || "none"}`]);
    const st = statusOf(rec);
    if (st === "VALID") rows.push(["pass", "Status: valid", `Valid until ${fmtDate(rec.expiry)}`]);
    else {
      const det = st === "EXPIRED" ? `Expired on ${fmtDate(rec.expiry)}` : st === "SUSPENDED" ? `Suspended until ${fmtDate(rec.suspendedUntil)}` : st === "CANCELLED" ? "Cancelled" : "No licence issued";
      rows.push(["fail", `Status: ${st === "PENDING" ? "no licence issued" : st.toLowerCase()}`, det]);
      fail(st === "PENDING" ? "No licence issued" : `Licence ${st.toLowerCase()} — not permitted to drive`);
    }
    if (CONDITIONS[rec.stage]) rows.push(["warn", "Conditions apply", CONDITIONS[rec.stage]]);
  } else if (state === "pass") { rows.push(["fail", "No licence record", "No matching licence in the registry."]); fail("Licence not found"); }

  await audit("Enforcer", "Licence authenticity check", state === "pass" ? "GENUINE & VALID" : title.toUpperCase(), { licenceNo: rec ? rec.licenceNo : "", detail: sample || (qrText !== null ? "QR scanned" : "Manual entry") });
  const vio = rec ? (await violationsFor(rec.licenceNo)).filter(v => v.status === "UNSETTLED") : [];
  const clsSel = h("select", {}, CONFIG.vehicleClasses.map(c => h("option", { value: c.code, selected: rec && holdsClass(rec, c.code) && c.code === classCodes(rec)[0] }, `${c.code} · ${c.name}`)));
  const clsOut = h("div", {});
  const showCls = () => {
    if (!rec) return;
    const ok = holdsClass(rec, clsSel.value);
    clsOut.replaceChildren(checkRow(ok ? "pass" : "fail", ok ? `Covers class ${clsSel.value}` : `Does NOT cover class ${clsSel.value}`, ok ? vc(clsSel.value).name : `Holds ${classCodes(rec).join(", ") || "no classes"}`));
  };
  clsSel.addEventListener("change", showCls); showCls();
  stage.replaceChildren(card(
    verdict(state, title, sample ? `Demo sample: ${sample}` : null),
    rec ? holderBox(rec, vio) : null,
    h("div", { class: "checks" }, rows.map(r => checkRow(...r))),
    rec ? h("div", { class: "cls-check" }, field("Vehicle being driven", clsSel), clsOut) : null,
    h("div", { class: "actions wrap" },
      btn("New check", verifyView, "ghost"),
      btn("Record violation", () => violationForm(stage, rec ? rec.licenceNo : null, null, null, state === "pass" ? (rec && !holdsClass(rec, clsSel.value) ? "CLASS" : "SPEED") : "NOLIC"), "secondary"),
      rec ? btn("Check the driver's face", () => driverMatch(stage, rec)) : null)));
}

export function holderBox(rec, openVio = []) {
  return h("div", { class: "holder" },
    h("img", { src: rec.photo, alt: "Enrolled photo" }),
    h("div", {}, h("b", {}, `${rec.firstName} ${rec.middleName ? rec.middleName + " " : ""}${rec.lastName}`),
      h("small", {}, `${rec.licenceNo} · ${STAGE_NAME[rec.stage]} · classes ${classCodes(rec).join(", ") || "none"}`),
      h("small", {}, "Status: ", statusPill(rec)),
      openVio.length ? h("small", { class: "bad" }, `${openVio.length} unsettled violation${openVio.length > 1 ? "s" : ""}`) : null));
}

async function driverMatch(stage, rec) {
  const r = await verifyHolder(stage, rec, { title: "Check the driver's face", note: `Compared with the face enrolled for ${rec.licenceNo}`, actor: "Enforcer", action: "Roadside driver match (1:1)" });
  if (!r) return authenticity(stage, { licenceNo: rec.licenceNo });
  stage.replaceChildren(card(
    r.liveness === false ? verdict("fail", "Liveness check failed", r.reason)
      : r.ok ? verdict("pass", "Driver is the licence holder", `Match confidence ${r.confidence}%`)
        : verdict("fail", "Driver is NOT the licence holder", `Match confidence ${r.confidence}%. Possible borrowed, rented or stolen licence.`),
    r.photo ? h("div", { class: "faces" },
      h("figure", {}, h("img", { src: r.photo, alt: "Driver now" }), h("figcaption", {}, "Driver now")),
      h("div", { class: `match-badge ${r.ok ? "ok" : "bad"}` }, `${r.confidence}%`, h("small", {}, r.ok ? "match" : "no match")),
      h("figure", {}, h("img", { src: rec.photo, alt: "Enrolled" }), h("figcaption", {}, "Enrolled at application"))) : null,
    h("div", { class: "actions wrap" }, btn("New check", verifyView, "ghost"),
      btn("Record violation", () => violationForm(stage, r.ok ? rec.licenceNo : null, r.ok ? null : r.photo, r.ok ? null : `Presented licence ${rec.licenceNo} of another person`, r.ok ? "SPEED" : "NOLIC"), "secondary"))));
}

export async function identifyView() {
  const stage = h("div", { class: "stage" });
  mount(pageHead("Identify a driver", "1:N face search across all licence holders", "#/enforce"), stage);
  const n = (await licensees()).length;
  stage.append(card(h("h2", {}, "Search by face"),
    h("p", { class: "muted" }, `For drivers who cannot present a licence or give doubtful details. The driver's face is compared with all ${n} enrolled person${n === 1 ? "" : "s"}.`),
    h("div", { class: "actions" }, btn("Start face search", () => run(stage)))));
}

async function run(stage) {
  const r = await identifyPerson(stage, { title: "Capture the driver's face", note: "Ask the driver to look at the camera.", actor: "Enforcer", action: "Driver identification (1:N)" });
  if (!r) return identifyView();
  if (!r.liveness) { stage.replaceChildren(card(verdict("fail", "Liveness check failed", r.reason), h("div", { class: "actions" }, btn("Try again", () => run(stage))))); return; }
  const searched = `Searched ${r.searched} enrolled face${r.searched === 1 ? "" : "s"} in ${r.ms} ms`;
  if (r.hits.length) {
    const rec = r.best.rec;
    const vio = (await violationsFor(rec.licenceNo)).filter(v => v.status === "UNSETTLED");
    const st = statusOf(rec);
    stage.replaceChildren(card(
      verdict(st === "VALID" ? "pass" : "warn", st === "VALID" ? "Driver identified — valid licence" : `Driver identified — licence ${st === "PENDING" ? "not issued" : st.toLowerCase()}`, `${searched} · match confidence ${r.best.confidence}%`),
      h("div", { class: "faces" },
        h("figure", {}, h("img", { src: r.photo, alt: "Driver now" }), h("figcaption", {}, "Driver now")),
        h("div", { class: "match-badge ok" }, `${r.best.confidence}%`, h("small", {}, "match")),
        h("figure", {}, h("img", { src: rec.photo, alt: "Enrolled" }), h("figcaption", {}, "Enrolled at application"))),
      holderBox(rec, vio),
      h("div", { class: "actions wrap" }, btn("New search", () => run(stage), "ghost"),
        btn("Record violation", () => violationForm(stage, rec.licenceNo, null, null, st === "VALID" ? "SPEED" : "NOLIC"), "secondary"))));
  } else {
    stage.replaceChildren(card(
      verdict("warn", "No matching licence holder", `${searched}. The driver may be unlicensed.`),
      h("div", { class: "faces single" }, h("figure", {}, h("img", { src: r.photo, alt: "Driver" }), h("figcaption", {}, "Driver now"))),
      r.best ? h("p", { class: "muted small" }, `Closest candidate scored ${r.best.confidence}% — below the match threshold.`) : null,
      h("div", { class: "actions wrap" }, btn("New search", () => run(stage), "ghost"),
        btn("Record violation (unlicensed)", () => violationForm(stage, null, r.photo, "Unidentified driver", "NOLIC"), "secondary"))));
  }
}

function violationForm(stage, licenceNo, photo, note = null, preset = "NOLIC") {
  const sel = h("select", {}, CONFIG.violationTypes.map(v => h("option", { value: v.code, selected: v.code === preset }, `${v.name} — ${money(v.fine)}`)));
  stage.replaceChildren(card(h("h2", {}, "Record a violation"),
    h("p", {}, licenceNo ? `Against licence ${licenceNo}` : "Against an unlicensed or unidentified driver (face photo kept as evidence)"),
    note ? h("p", { class: "muted small" }, note) : null,
    photo ? h("img", { class: "evidence", src: photo, alt: "Driver photo" }) : null,
    field("Violation", sel),
    h("div", { class: "actions" }, btn("Cancel", () => { location.hash = "#/enforce"; }, "ghost"), btn("Save violation", async () => {
      await recordViolation({ licenceNo, code: sel.value, photo });
      stage.replaceChildren(card(verdict("pass", "Violation recorded", licenceNo ? `Linked to ${licenceNo}. The holder sees it in My licence.` : "Saved with the driver's photo."),
        h("div", { class: "actions" }, h("a", { class: "btn btn-primary", href: "#/enforce" }, "Done"))));
      toast("Violation recorded.", "good");
    }))));
}
