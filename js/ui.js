// Small DOM helpers shared by all views.
import { CONFIG } from "./config.js";

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);

export function mount(...nodes) {
  const main = $("#main");
  main.replaceChildren(...nodes);
  window.scrollTo(0, 0);
  return main;
}

export function toast(msg, kind = "info", ms = 3500) {
  const t = h("div", { class: `toast toast-${kind}`, role: "status" }, msg);
  $("#toasts").append(t);
  setTimeout(() => t.classList.add("show"), 10);
  setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 300); }, ms);
}

export function sms(code) {
  const t = h("div", { class: "sms", role: "status" },
    h("div", { class: "sms-head" }, h("span", {}, "Messages · now"), h("span", { class: "sms-demo" }, "Demo SMS")),
    h("div", { class: "sms-body" }, `${CONFIG.authorityName}: your verification code is `, h("b", {}, code), ". It expires in 3 minutes."));
  $("#toasts").append(t);
  setTimeout(() => t.classList.add("show"), 10);
  setTimeout(() => { t.classList.remove("show"); setTimeout(() => t.remove(), 300); }, 12000);
}

export function steps(labels, active) {
  return h("ol", { class: "stepper", "aria-label": "Progress" },
    labels.map((l, i) => h("li", { class: i < active ? "done" : i === active ? "active" : "" },
      h("span", { class: "dot" }, i < active ? "✓" : String(i + 1)), h("span", { class: "lbl" }, l))));
}

export function card(...kids) { return h("section", { class: "card" }, ...kids); }

export function btn(label, onclick, kind = "primary", attrs = {}) {
  return h("button", { class: `btn btn-${kind}`, type: "button", onclick, ...attrs }, label);
}

export function field(label, input, hint) {
  return h("label", { class: "field" }, h("span", { class: "field-label" }, label), input, hint ? h("span", { class: "hint" }, hint) : null);
}

export function checkRow(state, title, detail) {
  const icon = { pass: "✓", fail: "✕", warn: "!", info: "i", wait: "" }[state];
  return h("div", { class: `check check-${state}` },
    h("span", { class: "check-icon" }, icon),
    h("div", {}, h("div", { class: "check-title" }, title), detail ? h("div", { class: "check-detail" }, detail) : null));
}

export function verdict(state, title, detail) {
  return h("div", { class: `verdict verdict-${state}` },
    h("div", { class: "verdict-icon" }, state === "pass" ? "✓" : state === "fail" ? "✕" : "!"),
    h("div", {}, h("div", { class: "verdict-title" }, title), detail ? h("div", { class: "verdict-detail" }, detail) : null));
}

export function pageHead(title, sub, back = "#/") {
  return h("div", { class: "page-head" },
    h("a", { class: "back", href: back, "aria-label": "Back" }, "‹"),
    h("div", {}, h("h1", {}, title), sub ? h("p", { class: "sub" }, sub) : null));
}

export const fmtDate = iso => {
  if (!iso) return "—";
  const dateOnly = iso.length === 10;
  return new Date(dateOnly ? iso + "T00:00:00Z" : iso).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric", ...(dateOnly ? { timeZone: "UTC" } : {}) });
};
export const fmtTime = iso => new Date(iso).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const money = n => `${CONFIG.currency} ${Number(n).toLocaleString("en-PH")}`;
// Calendar dates are "YYYY-MM-DD" strings in the user's local calendar.
export const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function ageOn(dobIso, onIso = todayIso()) {
  const [by, bm, bd] = dobIso.split("-").map(Number), [ty, tm, td] = onIso.split("-").map(Number);
  let a = ty - by;
  if (tm < bm || (tm === bm && td < bd)) a--;
  return a;
}

export function statusOf(rec) {
  if (rec.status !== "VALID") return rec.status;
  return rec.expiry < todayIso() ? "EXPIRED" : "VALID";
}

export function statusPill(rec) {
  const s = statusOf(rec);
  return h("span", { class: `pill pill-${s.toLowerCase()}` }, s.charAt(0) + s.slice(1).toLowerCase());
}
