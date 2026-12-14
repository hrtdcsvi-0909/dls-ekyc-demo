// License holder: face sign-in and step-up face checks for sensitive services.
import { h, mount, card, btn, field, toast, verdict, pageHead, fmtDate, money, statusOf, statusPill, todayIso } from "../ui.js";
import { CONFIG } from "../config.js";
import { verifyHolder } from "../components/verify.js";
import { licenseCard, licensePng } from "../components/license.js";
import { licenseQrPayload } from "../sign.js";
import { licensee, licensees, typeOf, addYears, saveLicensee, violationsFor, settleViolation, audit } from "../services.js";

let session = null;
const SESSION_MS = 10 * 60 * 1000;

export async function holderView() {
  if (session && Date.now() - session.at < SESSION_MS) return dashboard();
  session = null;
  signIn();
}

export async function pickLicense(onPick, { label = "License number", cta = "Continue" } = {}) {
  const input = h("input", { name: "lic", placeholder: "e.g. DL26-123456", autocapitalize: "characters", autocomplete: "off" });
  const err = h("p", { class: "bad small", role: "alert" });
  const list = await licensees();
  const go = async no => {
    const rec = await licensee(no);
    if (!rec) { err.textContent = "No license with that number is registered on this device."; return; }
    onPick(rec);
  };
  const form = h("form", { class: "form", onsubmit: e => { e.preventDefault(); go(input.value); } },
    field(label, input), err, h("div", { class: "actions" }, h("button", { class: "btn btn-primary", type: "submit" }, cta)));
  const quick = list.length ? h("div", { class: "quick" }, h("p", { class: "muted small" }, "Demo shortcut — licenses issued on this device:"),
    h("div", { class: "quick-list" }, list.slice(0, 8).map(r => h("button", { class: "quick-item", type: "button", onclick: () => go(r.licenseNo) },
      h("img", { src: r.photo, alt: "" }), h("span", {}, h("b", {}, `${r.firstName} ${r.lastName}`), h("small", {}, r.licenseNo))))))
    : h("p", { class: "muted small" }, "No licenses issued on this device yet. ", h("a", { href: "#/register" }, "Apply for one first."));
  return h("div", {}, form, quick);
}

async function signIn() {
  const stage = h("div", { class: "stage" });
  mount(pageHead("Online services", "Sign in with your face — no password", "#/"), stage);
  stage.append(card(h("h2", {}, "Sign in"), h("p", { class: "muted" }, "Enter your license number, then look at the camera. We compare your face with the face enrolled when your license was issued."),
    await pickLicense(async rec => {
      const r = await verifyHolder(stage, rec, { title: "Face sign-in", note: `Signing in as ${rec.firstName} ${rec.lastName}`, actor: "License holder", action: "Face sign-in" });
      if (!r) return signIn();
      if (!r.ok) return failCard(stage, r, signIn);
      session = { rec, at: Date.now() };
      toast(`Welcome, ${rec.firstName}! Face matched (${r.confidence}%).`, "good");
      dashboard();
    })));
}

function failCard(stage, r, retry) {
  stage.replaceChildren(card(
    r.liveness === false ? verdict("fail", "Liveness check failed", r.reason)
      : verdict("fail", "Face does not match the license holder", `Match confidence ${r.confidence}%. Access denied.`),
    h("div", { class: "actions" }, btn("Try again", retry))));
}

async function stepUp(stage, action) {
  const r = await verifyHolder(stage, session.rec, { title: "Confirm it's you", note: `${action} requires a fresh face check.`, actor: "License holder", action });
  if (!r) { dashboard(); return false; }
  if (!r.ok) { failCard(stage, r, dashboard); return false; }
  session.at = Date.now();
  return true;
}

async function dashboard() {
  const rec = session.rec = await licensee(session.rec.licenseNo);
  const qr = await licenseQrPayload(rec);
  const vio = await violationsFor(rec.licenseNo);
  const open = vio.filter(v => v.status === "UNSETTLED");
  const stage = h("div", { class: "stage" });
  mount(pageHead(`Hi, ${rec.firstName}`, "Your license and services", "#/"), stage);
  const action = (icon, title, sub, fn) => h("button", { class: "action-row", type: "button", onclick: fn },
    h("span", { class: "ar-icon" }, icon), h("span", { class: "ar-text" }, h("b", {}, title), h("small", {}, sub)), h("span", { class: "chev" }, "›"));
  stage.append(
    card(licenseCard(rec, qr), h("div", { class: "actions" }, btn("Download card", async () => {
      const a = h("a", { href: await licensePng(rec, qr), download: `${rec.licenseNo}.png` }); document.body.append(a); a.click(); a.remove();
    }, "secondary"))),
    card(h("h2", {}, "Services"),
      action("⟳", "Renew license", `Valid until ${fmtDate(rec.expiry)}`, () => renew(stage)),
      action("▭", "Replace a lost or damaged card", `Current card: no. ${rec.serial}`, () => replace(stage)),
      action("!", "Violations", open.length ? `${open.length} unsettled` : "No unsettled violations", () => violations(stage)),
      h("p", { class: "muted small" }, "Each service asks for a quick face check (step-up authentication) against your enrolled face.")),
    h("div", { class: "actions" }, btn("Sign out", () => { session = null; location.hash = "#/"; }, "ghost")));
}

async function renew(stage) {
  const rec = session.rec, t = typeOf(rec.type), st = statusOf(rec);
  if (st === "SUSPENDED" || st === "REVOKED") {
    stage.replaceChildren(card(verdict("fail", "Renewal not allowed", `This license is ${st.toLowerCase()}. Contact the licensing office.`), h("div", { class: "actions" }, btn("Back", dashboard))));
    return;
  }
  const from = rec.expiry > todayIso() ? rec.expiry : todayIso();
  const newExp = addYears(from, t.validityYears);
  const ok = await confirm(stage, "Renew license", [`New validity: until ${fmtDate(newExp)}`, `A new card (no. ${rec.serial + 1}) replaces the current one.`]);
  if (!ok || !(await stepUp(stage, "License renewal"))) return;
  rec.expiry = newExp; rec.serial += 1;
  await saveLicensee(rec);
  await audit("License holder", "License renewal", "COMPLETED", { licenseNo: rec.licenseNo, detail: `Valid until ${newExp}` });
  toast("License renewed.", "good");
  dashboard();
}

async function replace(stage) {
  const rec = session.rec;
  const reason = h("select", {}, ["Lost", "Stolen", "Damaged"].map(r => h("option", {}, r)));
  const ok = await confirm(stage, "Replace card", [`Card no. ${rec.serial} will stop being valid. Its QR code will be flagged if anyone scans it.`], field("Reason", reason));
  if (!ok || !(await stepUp(stage, "Card replacement"))) return;
  rec.serial += 1;
  await saveLicensee(rec);
  await audit("License holder", "Card replacement", "COMPLETED", { licenseNo: rec.licenseNo, detail: `${reason.value}; new card no. ${rec.serial}` });
  toast(`New card issued (no. ${rec.serial}).`, "good");
  dashboard();
}

async function violations(stage) {
  const list = await violationsFor(session.rec.licenseNo);
  stage.replaceChildren(card(h("h2", {}, "Violations"),
    list.length ? h("div", { class: "vio-list" }, list.map(v => h("div", { class: "vio" },
      h("div", {}, h("b", {}, v.name), h("small", {}, `${fmtDate(v.ts.slice(0, 10))} · ${v.channel} · ${money(v.fine)}`)),
      v.status === "SETTLED" ? h("span", { class: "pill pill-valid" }, "Settled")
        : btn("Settle", async () => {
          if (!(await confirm(stage, "Settle violation", [`${v.name}`, `Amount: ${money(v.fine)} (simulated payment)`]))) return;
          if (!(await stepUp(stage, "Violation settlement"))) return;
          await settleViolation(v); toast("Violation settled.", "good"); violations(stage);
        }, "secondary"))))
      : h("p", { class: "muted" }, "No violations recorded against this license."),
    h("div", { class: "actions" }, btn("Back", dashboard, "ghost"))));
}

function confirm(stage, title, lines, extra = null) {
  return new Promise(res => stage.replaceChildren(card(h("h2", {}, title), ...lines.map(l => h("p", {}, l)), extra,
    h("div", { class: "actions" }, btn("Cancel", () => { res(false); dashboard(); }, "ghost"), btn("Continue", () => res(true))))));
}
