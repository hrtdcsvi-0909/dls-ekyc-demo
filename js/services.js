// Domain logic: licenses, biometric matching, violations.
import { db, audit } from "./store.js";
import { CONFIG } from "./config.js";
import { distance, confidence } from "./face.js";
import { todayIso } from "./ui.js";

export const typeOf = code => CONFIG.licenseTypes.find(t => t.code === code);
export const idTypeOf = code => CONFIG.idTypes.find(t => t.code === code);
export const licensees = async () => (await db.all("licensees")).sort((a, b) => b.enrolledAt.localeCompare(a.enrolledAt));
export const licensee = no => db.get("licensees", String(no || "").trim().toUpperCase());

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export const idKey = (idType, idNumber) => sha256(`${idType}|${String(idNumber).replace(/[\s-]/g, "").toUpperCase()}`);
export const maskId = n => { const s = String(n).replace(/\s/g, ""); return s.length <= 4 ? s : "•".repeat(Math.min(8, s.length - 4)) + s.slice(-4); };

export async function newLicenseNo() {
  const yy = String(new Date().getFullYear()).slice(2);
  for (;;) {
    const no = `${CONFIG.licensePrefix}${yy}-${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
    if (!(await licensee(no))) return no;
  }
}

export function addYears(iso, years) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d.toISOString().slice(0, 10);
}

/** 1:1 comparison of a live template against a license holder's enrolled template. */
export function match1to1(rec, template, thr = CONFIG.thresholds.verify) {
  const d = distance(Float32Array.from(rec.template), template);
  return { distance: d, match: d < thr, confidence: confidence(d, thr) };
}

/** 1:N search of a live template across all enrolled license holders. */
export async function search1toN(template, thr = CONFIG.thresholds.identify, exclude = null) {
  const t0 = performance.now();
  const all = (await db.all("licensees")).filter(r => r.licenseNo !== exclude);
  const ranked = all.map(r => {
    const d = distance(Float32Array.from(r.template), template);
    return { rec: r, distance: d, confidence: confidence(d, thr), match: d < thr };
  }).sort((a, b) => a.distance - b.distance);
  return { searched: all.length, ms: Math.round(performance.now() - t0), best: ranked[0] || null, hits: ranked.filter(r => r.match) };
}

export async function saveLicensee(rec) { await db.put("licensees", rec); return rec; }

export async function violationsFor(licenseNo) {
  return (await db.all("violations")).filter(v => v.licenseNo === licenseNo).sort((a, b) => b.ts.localeCompare(a.ts));
}

export async function recordViolation({ licenseNo = null, code, photo = null, channel = "Roadside" }) {
  const vt = CONFIG.violationTypes.find(v => v.code === code);
  const v = { id: crypto.randomUUID(), ts: new Date().toISOString(), licenseNo, code, name: vt.name, fine: vt.fine, status: "UNSETTLED", photo, channel };
  await db.put("violations", v);
  await audit("Enforcer", "Record violation", "RECORDED", { licenseNo: licenseNo || "Unlicensed driver", detail: vt.name });
  return v;
}

export async function settleViolation(v) {
  v.status = "SETTLED"; v.settledAt = new Date().toISOString();
  await db.put("violations", v);
  await audit("License holder", "Settle violation", "SETTLED", { licenseNo: v.licenseNo, detail: v.name });
}

// --- PhilSys QR (best-effort parse of the JSON payload printed on PhilSys IDs) ---
export function parseIdQr(text) {
  if (!text) return null;
  let obj = null;
  try { obj = JSON.parse(text); } catch { /* not JSON */ }
  if (!obj || typeof obj !== "object") return { recognized: false, raw: text };
  const src = obj.subject && typeof obj.subject === "object" ? obj.subject : obj;
  const pick = (...keys) => {
    for (const k of Object.keys(src)) if (keys.includes(k.toLowerCase())) return String(src[k]).trim();
    return "";
  };
  const dobRaw = pick("dob", "dateofbirth", "birthdate", "date_of_birth");
  let dob = "";
  if (dobRaw) { const d = new Date(dobRaw); if (!isNaN(d)) dob = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  return {
    recognized: true, raw: text,
    lastName: pick("lname", "lastname", "last_name"), firstName: pick("fname", "firstname", "first_name"),
    middleName: pick("mname", "middlename", "middle_name"), dob, pcn: pick("pcn", "idnumber", "id_number"),
  };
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
