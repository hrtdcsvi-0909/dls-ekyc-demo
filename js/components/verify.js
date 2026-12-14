// Reusable biometric checks built on the enrolled face template.
import { faceCapture } from "./capture.js";
import { match1to1, search1toN, audit, saveLicensee } from "../services.js";
import { CONFIG } from "../config.js";

/** 1:1 verification of the person in front of the camera against a license holder. */
export async function verifyHolder(container, rec, { title, note, actor, action }) {
  const cap = await faceCapture(container, { challenges: CONFIG.liveness.authChallenges, title, note });
  if (!cap) return null;
  if (cap.failed) {
    await audit(actor, action, "LIVENESS FAILED", { licenseNo: rec.licenseNo, detail: cap.reason });
    return { ok: false, liveness: false, reason: cap.reason };
  }
  const m = match1to1(rec, cap.template);
  await audit(actor, action, m.match ? "MATCH" : "NO MATCH", { licenseNo: rec.licenseNo, score: m.confidence, mode: "1:1" });
  if (m.match) { rec.lastVerified = new Date().toISOString(); await saveLicensee(rec); }
  return { ok: m.match, liveness: true, ...m, photo: cap.photo, challenges: cap.challenges };
}

/** 1:N identification of the person in front of the camera among all license holders. */
export async function identifyPerson(container, { title, note, actor, action }) {
  const cap = await faceCapture(container, { challenges: CONFIG.liveness.authChallenges, title, note });
  if (!cap) return null;
  if (cap.failed) {
    await audit(actor, action, "LIVENESS FAILED", { detail: cap.reason });
    return { liveness: false, reason: cap.reason };
  }
  const r = await search1toN(cap.template);
  await audit(actor, action, r.hits.length ? "IDENTIFIED" : "NO MATCH", {
    licenseNo: r.hits.length ? r.best.rec.licenseNo : "", score: r.best ? r.best.confidence : 0, mode: "1:N", detail: `Searched ${r.searched} enrolled faces`,
  });
  return { liveness: true, photo: cap.photo, ...r };
}
