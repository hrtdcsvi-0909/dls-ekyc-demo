// Pick a licence file by number (with a demo shortcut list of files on this device).
import { h, field, statusPill } from "../ui.js";
import { licensee, licensees, STAGE_NAME } from "../services.js";

export async function pickLicence(onPick, { label = "Licence / file number", cta = "Continue", filter = null } = {}) {
  const input = h("input", { name: "lic", placeholder: "e.g. DL26-123456", autocapitalize: "characters", autocomplete: "off" });
  const err = h("p", { class: "bad small", role: "alert" });
  let list = await licensees();
  if (filter) list = list.filter(filter);
  const go = async no => {
    const rec = await licensee(no);
    if (!rec) { err.textContent = "No licence file with that number is registered on this device."; return; }
    onPick(rec);
  };
  const form = h("form", { class: "form", onsubmit: e => { e.preventDefault(); go(input.value); } },
    field(label, input), err, h("div", { class: "actions" }, h("button", { class: "btn btn-primary", type: "submit" }, cta)));
  const quick = list.length ? h("div", { class: "quick" }, h("p", { class: "muted small" }, "Demo shortcut — files on this device:"),
    h("div", { class: "quick-list" }, list.slice(0, 10).map(r => h("button", { class: "quick-item", type: "button", onclick: () => go(r.licenceNo) },
      h("img", { src: r.photo, alt: "" }),
      h("span", {}, h("b", {}, `${r.firstName} ${r.lastName}`), h("small", {}, `${r.licenceNo} · ${STAGE_NAME[r.stage]}${r.classes.length ? ` · ${r.classes.map(c => c.code).join(", ")}` : ""}`)),
      statusPill(r)))))
    : h("p", { class: "muted small" }, "No files on this device yet. ", h("a", { href: "#/apply" }, "Start a new application first."));
  return h("div", {}, form, quick);
}
