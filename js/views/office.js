// Licensing office: exam/counter check-in (1:1), registry management and the audit trail.
import { h, mount, card, btn, field, toast, verdict, pageHead, fmtDate, fmtTime, money, statusPill, statusOf, todayIso, addDays } from "../ui.js";
import { db, resetAll } from "../store.js";
import { verifyHolder } from "../components/verify.js";
import { licensees, typeOf, saveLicensee, audit } from "../services.js";
import { pickLicense } from "./holder.js";
import { tile } from "./enforce.js";

export function officeMenu() {
  mount(pageHead("Licensing office", "Counters, exams and administration", "#/"),
    h("div", { class: "tiles" },
      tile("#/office/checkin", "☑", "Exam & counter check-in", "Confirm the person at the exam or counter is the applicant (1:1)"),
      tile("#/office/registry", "▤", "Registry", "License holders, statuses and violations"),
      tile("#/office/audit", "≡", "Audit trail", "Every verification and decision, time-stamped")));
}

const PURPOSES = ["Written exam", "Practical driving test", "Medical exam", "Driving school session", "Counter transaction", "License card release"];

export async function checkinView() {
  const stage = h("div", { class: "stage" });
  mount(pageHead("Exam & counter check-in", "Stops proxy exam-takers and impostors", "#/office"), stage);
  const purpose = h("select", {}, PURPOSES.map(p => h("option", {}, p)));
  stage.append(card(h("h2", {}, "Check in a person"), field("Purpose", purpose),
    await pickLicense(async rec => {
      const p = purpose.value;
      const r = await verifyHolder(stage, rec, { title: `${p} check-in`, note: `Confirming identity of ${rec.firstName} ${rec.lastName}`, actor: "Licensing office", action: `${p} check-in` });
      if (!r) return checkinView();
      stage.replaceChildren(card(
        r.liveness === false ? verdict("fail", "Liveness check failed", r.reason)
          : r.ok ? verdict("pass", `Identity confirmed — proceed to ${p.toLowerCase()}`, `Match confidence ${r.confidence}%`)
            : verdict("fail", "Not the registered person", `Match confidence ${r.confidence}%. Possible proxy or impostor.`),
        r.photo ? h("div", { class: "faces" },
          h("figure", {}, h("img", { src: r.photo, alt: "Person now" }), h("figcaption", {}, "Now")),
          h("div", { class: `match-badge ${r.ok ? "ok" : "bad"}` }, `${r.confidence}%`, h("small", {}, r.ok ? "match" : "no match")),
          h("figure", {}, h("img", { src: rec.photo, alt: "Enrolled" }), h("figcaption", {}, "Enrolled at KYC"))) : null,
        h("div", { class: "actions" }, btn("Next person", checkinView))));
    }, { cta: "Check in" })));
}

export async function registryView() {
  const stage = h("div", { class: "stage wide" });
  mount(pageHead("Registry", "License holders enrolled on this device", "#/office"), stage);
  const recs = await licensees();
  const vio = (await db.all("violations")).sort((a, b) => b.ts.localeCompare(a.ts));
  const rows = recs.map(rec => {
    const st = h("select", { "aria-label": `Status of ${rec.licenseNo}` }, ["VALID", "SUSPENDED", "REVOKED"].map(s => h("option", { value: s, selected: rec.status === s }, s[0] + s.slice(1).toLowerCase())));
    st.addEventListener("change", async () => {
      rec.status = st.value; await saveLicensee(rec);
      await audit("Licensing office", "Change license status", st.value, { licenseNo: rec.licenseNo });
      toast(`${rec.licenseNo} set to ${st.value.toLowerCase()}.`, "good"); registryView();
    });
    return h("div", { class: "reg-row" },
      h("img", { src: rec.photo, alt: "" }),
      h("div", { class: "reg-main" }, h("b", {}, `${rec.firstName} ${rec.lastName}`),
        h("small", {}, `${rec.licenseNo} · ${typeOf(rec.type).name} · card ${rec.serial}`),
        h("small", {}, "Valid until ", fmtDate(rec.expiry), " · ", statusPill(rec)),
        h("small", {}, rec.lastVerified ? `Last face check ${fmtTime(rec.lastVerified)}` : "No face checks since enrolment")),
      h("div", { class: "reg-act" }, st,
        btn("Make expired", async () => {
          const y = addDays(todayIso(), -1);
          rec.expiry = y; await saveLicensee(rec);
          await audit("Licensing office", "Set expiry (demo)", "EXPIRED", { licenseNo: rec.licenseNo });
          registryView();
        }, "ghost small"),
        btn("Delete", async () => {
          if (!window.confirm(`Delete ${rec.licenseNo} and its face template?`)) return;
          await db.del("licensees", rec.licenseNo);
          await audit("Licensing office", "Delete license holder", "DELETED", { licenseNo: rec.licenseNo });
          registryView();
        }, "ghost small danger")));
  });
  stage.append(
    card(h("h2", {}, `License holders (${recs.length})`),
      recs.length ? h("div", { class: "reg" }, rows) : h("p", { class: "muted" }, "None yet. ", h("a", { href: "#/register" }, "Register an applicant."))),
    card(h("h2", {}, `Violations (${vio.length})`),
      vio.length ? h("div", { class: "vio-list" }, vio.map(v => h("div", { class: "vio" },
        v.photo ? h("img", { src: v.photo, alt: "" }) : null,
        h("div", {}, h("b", {}, v.name), h("small", {}, `${v.licenseNo || "Unlicensed / unidentified"} · ${fmtTime(v.ts)} · ${money(v.fine)}`)),
        h("span", { class: `pill ${v.status === "SETTLED" ? "pill-valid" : "pill-suspended"}` }, v.status === "SETTLED" ? "Settled" : "Unsettled"))))
        : h("p", { class: "muted" }, "No violations recorded.")),
    card(h("h2", {}, "Demo data"), h("p", { class: "muted small" }, "All data lives only in this browser. Erasing removes every license holder, face template, violation and audit entry."),
      h("div", { class: "actions" }, btn("Erase all demo data", async () => {
        if (!window.confirm("Erase all demo data on this device?")) return;
        await resetAll(); toast("All demo data erased.", "good"); registryView();
      }, "danger"))));
}

export async function auditView() {
  const stage = h("div", { class: "stage wide" });
  mount(pageHead("Audit trail", "Every verification and decision, newest first", "#/office"), stage);
  const rows = (await db.all("audit")).sort((a, b) => b.id - a.id);
  const csv = () => {
    const cols = ["ts", "actor", "action", "result", "licenseNo", "mode", "score", "detail"];
    const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const text = [cols.join(","), ...rows.map(r => cols.map(c => esc(r[c])).join(","))].join("\n");
    const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/csv" })), download: "audit-trail.csv" });
    document.body.append(a); a.click(); a.remove();
  };
  const good = r => /^(PASSED|VERIFIED|APPROVED|MATCH|IDENTIFIED|GENUINE|COMPLETED|SETTLED|RECORDED|VALID)/.test(r);
  stage.append(card(
    h("div", { class: "row-between" }, h("h2", {}, `${rows.length} events`), rows.length ? btn("Export CSV", csv, "secondary") : null),
    rows.length ? h("div", { class: "audit" }, rows.map(r => h("div", { class: "audit-row" },
      h("span", { class: "a-time" }, fmtTime(r.ts)),
      h("span", { class: "a-main" }, h("b", {}, r.action), h("small", {}, [r.actor, r.licenseNo, r.mode, r.score !== undefined && r.score !== "" ? `${r.score}%` : null, r.detail].filter(Boolean).join(" · "))),
      h("span", { class: `pill ${good(r.result) ? "pill-valid" : "pill-suspended"}` }, r.result))))
      : h("p", { class: "muted" }, "No events yet.")));
}
