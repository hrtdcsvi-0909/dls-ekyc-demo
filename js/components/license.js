// Digital licence / learner permit card (on screen and as a downloadable PNG).
import qrcode from "../../vendor/qrcode.mjs";
import { h, fmtDate, statusPill } from "../ui.js";
import { CONFIG } from "../config.js";

export const CARD_TITLE = { LEARNER: "LEARNER PERMIT", PROVISIONAL: "PROVISIONAL LICENCE", FULL: "DRIVER LICENCE" };
const classesText = rec => (rec.classes || []).map(c => c.code).join(", ") || "—";
const nameText = rec => `${rec.lastName}, ${rec.firstName}${rec.middleName ? " " + rec.middleName[0] + "." : ""}`;

function qrMatrix(text) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  return q;
}

export function qrSvg(text, size = 120) {
  const q = qrMatrix(text);
  const n = q.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n + 4} ${n + 4}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#0b1733"/></svg>`;
  return h("div", { class: "qr", html: svg, role: "img", "aria-label": "Licence QR code" });
}

export function licenseCard(rec, qrText) {
  const row = (k, v) => h("div", { class: "lc-f" }, h("span", { class: "lc-k" }, k), h("span", { class: "lc-v" }, v));
  return h("div", { class: `license-card stage-${(rec.stage || "").toLowerCase()}` },
    h("div", { class: "lc-head" },
      h("div", {}, h("div", { class: "lc-title" }, CARD_TITLE[rec.stage] || "LICENCE"), h("div", { class: "lc-auth" }, CONFIG.authorityName)),
      h("span", { class: "lc-demo" }, rec.stage === "LEARNER" ? "L" : rec.stage === "PROVISIONAL" ? "P" : "DEMO")),
    h("div", { class: "lc-body" },
      h("img", { class: "lc-photo", src: rec.photo, alt: `Photo of ${rec.firstName} ${rec.lastName}` }),
      h("div", { class: "lc-fields" },
        row("Name", nameText(rec)),
        row("Licence no.", rec.licenceNo),
        row("Classes", classesText(rec)),
        row("Date of birth", fmtDate(rec.dob)),
        row("Valid until", fmtDate(rec.expiry))),
      qrText ? qrSvg(qrText, 96) : null),
    h("div", { class: "lc-foot" }, h("span", {}, `Card ${rec.serial} · Issued ${fmtDate(rec.issued)}`), statusPill(rec)));
}

function loadImg(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

export async function licensePng(rec, qrText) {
  const W = 1012, H = 638, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  const rr = (X, Y, w, hh, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + hh, r); x.arcTo(X + w, Y + hh, X, Y + hh, r); x.arcTo(X, Y + hh, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); };
  rr(0, 0, W, H, 36); x.save(); x.clip();
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#e3ecf9");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = rec.stage === "LEARNER" ? "#b26a00" : rec.stage === "PROVISIONAL" ? "#1f6f43" : "#002060"; x.fillRect(0, 0, W, 120);
  x.fillStyle = "#DA2420"; x.fillRect(0, 120, W, 8);
  x.fillStyle = "#fff"; x.font = "800 46px system-ui, sans-serif"; x.fillText(CARD_TITLE[rec.stage] || "LICENCE", 40, 64);
  x.font = "500 22px system-ui, sans-serif"; x.fillStyle = "#e4ebf7"; x.fillText(CONFIG.authorityName, 40, 98);
  x.font = "700 22px system-ui, sans-serif"; x.fillStyle = "#ffd5d3"; x.fillText("DEMO", W - 110, 64);
  const ph = await loadImg(rec.photo);
  rr(40, 160, 240, 300, 16); x.save(); x.clip(); x.drawImage(ph, 40, 160, 240, 300); x.restore();
  const field = (k, v, y) => { x.fillStyle = "#6b7a96"; x.font = "600 20px system-ui, sans-serif"; x.fillText(k.toUpperCase(), 320, y); x.fillStyle = "#0b1733"; x.font = "700 30px system-ui, sans-serif"; x.fillText(v, 320, y + 34); };
  field("Name", nameText(rec), 175);
  field("Licence no.", rec.licenceNo, 255);
  field("Classes", classesText(rec), 335);
  field("Date of birth", fmtDate(rec.dob), 415);
  field("Valid until", fmtDate(rec.expiry), 495);
  x.fillStyle = "#6b7a96"; x.font = "500 20px system-ui, sans-serif";
  x.fillText(`Card ${rec.serial} · Issued ${fmtDate(rec.issued)} · Powered by ${CONFIG.poweredBy}`, 40, H - 36);
  if (qrText) {
    const q = qrMatrix(qrText), n = q.getModuleCount(), size = 230, cell = Math.floor(size / (n + 4)), qx = W - 40 - cell * (n + 4), qy = 230;
    x.fillStyle = "#fff"; x.fillRect(qx, qy, cell * (n + 4), cell * (n + 4));
    x.fillStyle = "#0b1733";
    for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (q.isDark(r, col)) x.fillRect(qx + (col + 2) * cell, qy + (r + 2) * cell, cell, cell);
  }
  x.restore();
  return c.toDataURL("image/png");
}

export async function downloadCard(rec, qrText) {
  const a = h("a", { href: await licensePng(rec, qrText), download: `${rec.licenceNo}.png` });
  document.body.append(a); a.click(); a.remove();
}
