// Staff authorisation: officers and examiners sign in with their own enrolled face,
// and every protected action checks that the signed-in officer holds the required role (and class).
import { h, card, btn, verdict, toast } from "../ui.js";
import { CONFIG } from "../config.js";
import { faceCapture } from "./capture.js";
import { staffList, isAuthorised, audit, match1to1 } from "../services.js";

const SESSION_MS = 15 * 60 * 1000;
let session = null;

export const roleName = code => (CONFIG.staffRoles.find(r => r.code === code) || {}).name || code;
export function currentStaff() {
  if (session && Date.now() - session.at < SESSION_MS) return session.staff;
  session = null;
  return null;
}
export function signOutStaff() { session = null; }

export function staffBar(onChange) {
  const s = currentStaff();
  return h("div", { class: "staff-bar" },
    s ? [h("img", { src: s.photo, alt: "" }), h("span", {}, h("b", {}, s.name), h("small", {}, s.roles.map(roleName).join(" · "))),
      btn("Sign out", () => { signOutStaff(); onChange && onChange(); }, "ghost small")]
      : [h("span", { class: "muted small" }, "No officer signed in. Protected actions ask for an authorised officer's face.")]);
}

/**
 * Ensure an officer holding `role` (and, for examiners, authorised for `cls`) is signed in.
 * Shows a picker + face check in `stage` when needed. Resolves the staff record, or null if cancelled.
 */
export async function requireStaff(stage, { role, cls = null, purpose }) {
  const cur = currentStaff();
  if (isAuthorised(cur, role, cls)) return cur;
  const eligible = (await staffList()).filter(s => isAuthorised(s, role, cls));
  const need = `${roleName(role)}${cls && role === "EXAMINER" ? ` authorised for class ${cls}` : ""}`;
  return new Promise(resolve => {
    stage.replaceChildren(card(
      h("h2", {}, "Authorised officer required"),
      h("p", {}, `${purpose} must be done by a ${need.toLowerCase()}.`),
      cur ? h("p", { class: "bad small" }, `${cur.name} is signed in but is not authorised for this.`) : null,
      eligible.length ? h("div", { class: "quick-list" }, eligible.map(s => h("button", { class: "quick-item", type: "button", onclick: () => signIn(s) },
        h("img", { src: s.photo, alt: "" }), h("span", {}, h("b", {}, s.name), h("small", {}, `${s.staffNo} · ${s.roles.map(roleName).join(", ")}${s.classes.length ? ` · classes ${s.classes.join(", ")}` : ""}`)))))
        : h("p", { class: "bad" }, "No staff member holds this authorisation yet. ", h("a", { href: "#/office/staff" }, "Add one under Staff & authorisations.")),
      h("div", { class: "actions" }, btn("Cancel", () => resolve(null), "ghost"))));

    async function signIn(s) {
      const cap = await faceCapture(stage, { challenges: CONFIG.liveness.authChallenges, title: "Officer face sign-in", note: `Signing in as ${s.name}` });
      if (!cap) return resolve(null);
      if (cap.failed) {
        await audit(s.name, "Officer sign-in", "LIVENESS FAILED", { detail: cap.reason });
        stage.replaceChildren(card(verdict("fail", "Liveness check failed", cap.reason), h("div", { class: "actions" }, btn("Back", () => resolve(null), "ghost"))));
        return;
      }
      const m = match1to1(s, cap.template);
      await audit(s.name, "Officer sign-in", m.match ? "MATCH" : "NO MATCH", { score: m.confidence, mode: "1:1", detail: purpose });
      if (!m.match) {
        stage.replaceChildren(card(verdict("fail", "Face does not match this officer", `Match confidence ${m.confidence}%. Not authorised.`), h("div", { class: "actions" }, btn("Back", () => resolve(null), "ghost"))));
        return;
      }
      session = { staff: s, at: Date.now() };
      toast(`Signed in as ${s.name} (${m.confidence}%).`, "good");
      resolve(s);
    }
  });
}
