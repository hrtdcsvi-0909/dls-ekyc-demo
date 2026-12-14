// Enforcer: license authenticity + 1:1 driver match, and 1:N driver identification.
import { h, mount, card, btn, field, toast, checkRow, verdict, pageHead, fmtDate, statusOf, statusPill, money } from "../ui.js";
import { CONFIG } from "../config.js";
import { scanQr } from "../components/capture.js";
import { verifyHolder, identifyPerson } from "../components/verify.js";
import { verifyLicenseQr, forgedPayload, licenseQrPayload } from "../sign.js";
import { licensee, licensees, typeOf, violationsFor, recordViolation, audit } from "../services.js";
import { pickLicense } from "./holder.js";

export function enforceMenu() {
  mount(pageHead("Roadside checks", "For traffic enforcers", "#/"),
    h("div", { class: "tiles" },
      tile("#/enforce/verify", "▣", "Verify a license", "Is the license genuine and valid? Is the driver its holder? (1:1)"),
      tile("#/enforce/identify", "◎", "Identify a driver", "No license, or doubtful details? Search all license holders by face (1:N)")));
}

export const tile = (href, icon, title, sub) => h("a", { class: "tile", href }, h("span", { class: "tile-icon" }, icon), h("b", {}, title), h("small", {}, sub));

// ---- Verify a license -------------------------------------------------------
export async function verifyView() {
  const stage = h("div", { class: "stage" });
  mount(pageHead("Verify a license", "Authenticity check + driver match", "#/enforce"), stage);
  const all = await licensees();
  const replaced = all.find(r => r.serial > 1);
  stage.append(
    card(h("h2", {}, "Scan the license"), h("p", { class: "muted" }, "Scan the QR code on the driver's license card (printed or on screen). The signature, record and status are checked."),
      h("div", { class: "actions" }, btn("Scan license QR", async () => {
        const t = await scanQr(stage, { title: "Scan license QR", note: "Point at the QR code on the license card." });
        if (t === null) return verifyView();
        authenticity(stage, { qrText: t });
      }))),
    card(h("h2", {}, "Or enter the license number"), await pickLicense(rec => authenticity(stage, { licenseNo: rec.licenseNo }), { cta: "Check license" })),
    card(h("h2", {}, "Demo samples"), h("p", { class: "muted small" }, "Try how the system reacts to problem licenses."),
      h("div", { class: "actions wrap" },
        btn("Fake (forged) license", () => authenticity(stage, { qrText: forgedPayload(all[0]), sample: "Forged QR" }), "secondary"),
        replaced ? btn("Old card that was replaced", async () => authenticity(stage, { qrText: await licenseQrPayload(replaced, replaced.serial - 1), sample: "Superseded card" }), "secondary") : null)));
}

async function authenticity(stage, { qrText = null, licenseNo = null, sample = null }) {
  const rows = [];
  let rec = null, state = "pass", title = "Genuine and valid license";
  const fail = (t) => { if (state === "pass") { state = "fail"; title = t; } };
  if (qrText !== null) {
    const v = await verifyLicenseQr(qrText);
    if (!v.format) {
      rows.push(["fail", "Not a license QR code", "The scanned code was not issued by this licensing system."]);
      fail("Not a valid license");
    } else {
      rows.push(v.signatureValid ? ["pass", "Digital signature valid", "The QR was issued by the licensing authority and has not been altered."]
        : ["fail", "Digital signature invalid", "The QR code is forged or its data was altered."]);
      if (!v.signatureValid) fail("Fake or altered license");
      rec = await licensee(v.licenseNo);
      if (rec && v.signatureValid && v.serial !== rec.serial) {
        rows.push(["fail", "Replaced card", `This is card no. ${v.serial}; the current card is no. ${rec.serial}. The old card is no longer valid.`]);
        fail("Card is no longer valid (replaced)");
      } else if (rec && v.signatureValid) rows.push(["pass", "Current card", `Card no. ${rec.serial}`]);
    }
    licenseNo = rec ? rec.licenseNo : null;
  } else {
    rec = await licensee(licenseNo);
    rows.push(["info", "Entered manually", "No card scanned, so the QR signature was not checked."]);
  }
  if (rec) {
    rows.push(["pass", "License record found", `${rec.licenseNo} · ${typeOf(rec.type).name}`]);
    const st = statusOf(rec);
    if (st === "VALID") rows.push(["pass", "Status: valid", `Valid until ${fmtDate(rec.expiry)}`]);
    else { rows.push(["fail", `Status: ${st.toLowerCase()}`, st === "EXPIRED" ? `Expired on ${fmtDate(rec.expiry)}` : "The holder may not drive."]); fail(`Genuine license, but ${st.toLowerCase()}`); }
  } else if (state === "pass") { rows.push(["fail", "No license record", "No matching license in the registry."]); fail("License not found"); }

  await audit("Enforcer", "License authenticity check", state === "pass" ? "GENUINE & VALID" : title.toUpperCase(), { licenseNo: licenseNo || "", detail: sample || (qrText !== null ? "QR scanned" : "Manual entry") });
  const vio = rec ? (await violationsFor(rec.licenseNo)).filter(v => v.status === "UNSETTLED") : [];
  stage.replaceChildren(card(
    verdict(state, title, sample ? `Demo sample: ${sample}` : null),
    rec ? holderBox(rec, vio) : null,
    h("div", { class: "checks" }, rows.map(r => checkRow(...r))),
    h("div", { class: "actions wrap" },
      btn("New check", verifyView, "ghost"),
      btn("Record violation", () => violationForm(stage, rec ? rec.licenseNo : null, null), "secondary"),
      rec ? btn("Check the driver's face", () => driverMatch(stage, rec)) : null)));
}

export function holderBox(rec, openVio = []) {
  return h("div", { class: "holder" },
    h("img", { src: rec.photo, alt: "Enrolled photo" }),
    h("div", {}, h("b", {}, `${rec.firstName} ${rec.middleName ? rec.middleName + " " : ""}${rec.lastName}`),
      h("small", {}, `${rec.licenseNo} · ${typeOf(rec.type).name}`),
      h("small", {}, "Status: ", statusPill(rec)),
      openVio.length ? h("small", { class: "bad" }, `${openVio.length} unsettled violation${openVio.length > 1 ? "s" : ""}`) : null));
}

async function driverMatch(stage, rec) {
  const r = await verifyHolder(stage, rec, { title: "Check the driver's face", note: `Compared with the face enrolled for ${rec.licenseNo}`, actor: "Enforcer", action: "Roadside driver match (1:1)" });
  if (!r) return authenticity(stage, { licenseNo: rec.licenseNo });
  stage.replaceChildren(card(
    r.liveness === false ? verdict("fail", "Liveness check failed", r.reason)
      : r.ok ? verdict("pass", "Driver is the license holder", `Match confidence ${r.confidence}%`)
        : verdict("fail", "Driver is NOT the license holder", `Match confidence ${r.confidence}%. Possible borrowed, rented or stolen license.`),
    r.photo ? h("div", { class: "faces" },
      h("figure", {}, h("img", { src: r.photo, alt: "Driver now" }), h("figcaption", {}, "Driver now")),
      h("div", { class: `match-badge ${r.ok ? "ok" : "bad"}` }, `${r.confidence}%`, h("small", {}, r.ok ? "match" : "no match")),
      h("figure", {}, h("img", { src: rec.photo, alt: "Enrolled" }), h("figcaption", {}, "Enrolled at KYC"))) : null,
    h("div", { class: "actions wrap" }, btn("New check", verifyView, "ghost"),
      btn("Record violation", () => violationForm(stage, r.ok ? rec.licenseNo : null, r.ok ? null : r.photo, r.ok ? null : `Presented license ${rec.licenseNo} of another person`), "secondary"))));
}

// ---- Identify a driver (1:N) -------------------------------------------------
export async function identifyView() {
  const stage = h("div", { class: "stage" });
  mount(pageHead("Identify a driver", "1:N face search across all license holders", "#/enforce"), stage);
  const n = (await licensees()).length;
  stage.append(card(h("h2", {}, "Search by face"),
    h("p", { class: "muted" }, `For drivers who cannot present a license or give doubtful details. The driver's face is compared with all ${n} enrolled license holder${n === 1 ? "" : "s"}.`),
    h("div", { class: "actions" }, btn("Start face search", () => run(stage)))));
}

async function run(stage) {
  const r = await identifyPerson(stage, { title: "Capture the driver's face", note: "Ask the driver to look at the camera.", actor: "Enforcer", action: "Driver identification (1:N)" });
  if (!r) return identifyView();
  if (!r.liveness) {
    stage.replaceChildren(card(verdict("fail", "Liveness check failed", r.reason), h("div", { class: "actions" }, btn("Try again", () => run(stage)))));
    return;
  }
  const searched = `Searched ${r.searched} enrolled face${r.searched === 1 ? "" : "s"} in ${r.ms} ms`;
  if (r.hits.length) {
    const rec = r.best.rec;
    const vio = (await violationsFor(rec.licenseNo)).filter(v => v.status === "UNSETTLED");
    stage.replaceChildren(card(
      verdict("pass", "Driver identified", `${searched} · match confidence ${r.best.confidence}%`),
      h("div", { class: "faces" },
        h("figure", {}, h("img", { src: r.photo, alt: "Driver now" }), h("figcaption", {}, "Driver now")),
        h("div", { class: "match-badge ok" }, `${r.best.confidence}%`, h("small", {}, "match")),
        h("figure", {}, h("img", { src: rec.photo, alt: "Enrolled" }), h("figcaption", {}, "Enrolled at KYC"))),
      holderBox(rec, vio),
      h("div", { class: "actions wrap" }, btn("New search", () => run(stage), "ghost"),
        btn("Record violation", () => violationForm(stage, rec.licenseNo, null), "secondary"))));
  } else {
    stage.replaceChildren(card(
      verdict("warn", "No matching license holder", `${searched}. The driver may be unlicensed.`),
      h("div", { class: "faces single" }, h("figure", {}, h("img", { src: r.photo, alt: "Driver" }), h("figcaption", {}, "Driver now"))),
      r.best ? h("p", { class: "muted small" }, `Closest candidate scored ${r.best.confidence}% — below the match threshold.`) : null,
      h("div", { class: "actions wrap" }, btn("New search", () => run(stage), "ghost"),
        btn("Record violation (unlicensed)", () => violationForm(stage, null, r.photo, "Unidentified driver"), "secondary"))));
  }
}

// ---- Record a violation ---------------------------------------------------------
function violationForm(stage, licenseNo, photo, note = null) {
  const sel = h("select", {}, CONFIG.violationTypes.map(v => h("option", { value: v.code, selected: !licenseNo && v.code === "NOLIC" }, `${v.name} — ${money(v.fine)}`)));
  stage.replaceChildren(card(h("h2", {}, "Record a violation"),
    h("p", {}, licenseNo ? `Against license ${licenseNo}` : "Against an unlicensed or unidentified driver (face photo kept as evidence)"),
    note ? h("p", { class: "muted small" }, note) : null,
    photo ? h("img", { class: "evidence", src: photo, alt: "Driver photo" }) : null,
    field("Violation", sel),
    h("div", { class: "actions" }, btn("Cancel", () => { location.hash = "#/enforce"; }, "ghost"), btn("Save violation", async () => {
      await recordViolation({ licenseNo, code: sel.value, photo });
      stage.replaceChildren(card(verdict("pass", "Violation recorded", licenseNo ? `Linked to ${licenseNo}. The holder sees it in Online services.` : "Saved with the driver's photo."),
        h("div", { class: "actions" }, h("a", { class: "btn btn-primary", href: "#/enforce" }, "Done"))));
      toast("Violation recorded.", "good");
    }))));
}
