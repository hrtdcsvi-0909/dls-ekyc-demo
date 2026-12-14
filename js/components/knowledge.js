// Knowledge (theory) test with face check-in, scored and recorded on the applicant's record.
import { h, card, btn, verdict, checkRow } from "../ui.js";
import { CONFIG, QUESTIONS } from "../config.js";
import { verifyHolder } from "./verify.js";
import { recordTest, audit, vc } from "../services.js";

const shuffle = a => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(p => p[1]);

/** Runs check-in + test in `stage`. Resolves the recorded test, or null if cancelled. */
export async function knowledgeTest(stage, rec, cls) {
  const chk = await verifyHolder(stage, rec, { title: "Knowledge test check-in", note: "Confirm it's you before the test starts (stops proxy test-takers).", actor: "Applicant", action: `Knowledge test check-in (class ${cls})` });
  if (!chk) return null;
  if (!chk.ok) {
    stage.replaceChildren(card(chk.liveness === false ? verdict("fail", "Liveness check failed", chk.reason) : verdict("fail", "Face does not match the applicant", `Match confidence ${chk.confidence}%. The test cannot start.`)));
    return null;
  }
  const qs = shuffle(QUESTIONS).slice(0, CONFIG.rules.knowledgeQuestions).map(q => {
    const order = shuffle(q.a.map((text, i) => ({ text, correct: i === q.c })));
    return { q: q.q, order };
  });
  return new Promise(resolve => {
    const form = h("form", { class: "quiz" }, qs.map((q, i) => h("fieldset", {},
      h("legend", {}, `${i + 1}. ${q.q}`),
      q.order.map((o, j) => h("label", { class: "opt" }, h("input", { type: "radio", name: `q${i}`, value: String(j), required: true }), h("span", {}, o.text))))),
      h("div", { class: "form-errors", role: "alert" }),
      h("div", { class: "actions" }, btn("Cancel", () => resolve(null), "ghost"), h("button", { class: "btn btn-primary", type: "submit" }, "Submit answers")));
    form.addEventListener("submit", async e => {
      e.preventDefault();
      const answers = qs.map((q, i) => { const v = form.querySelector(`input[name=q${i}]:checked`); return v ? q.order[Number(v.value)].correct : null; });
      if (answers.includes(null)) { form.querySelector(".form-errors").textContent = "Answer every question."; return; }
      const score = Math.round(100 * answers.filter(Boolean).length / qs.length);
      const result = score >= CONFIG.rules.knowledgePassMark ? "PASS" : "FAIL";
      const t = await recordTest(rec, { kind: "KNOWLEDGE", cls, score, result, centre: "Online, face-verified" });
      await audit("Applicant", `Knowledge test (class ${cls})`, result, { licenceNo: rec.licenceNo, score, detail: `${answers.filter(Boolean).length}/${qs.length} correct` });
      stage.replaceChildren(card(
        verdict(result === "PASS" ? "pass" : "fail", result === "PASS" ? "Knowledge test passed" : "Knowledge test not passed", `Score ${score}% · pass mark ${CONFIG.rules.knowledgePassMark}% · recorded on your file`),
        h("div", { class: "checks" }, qs.map((q, i) => checkRow(answers[i] ? "pass" : "fail", q.q, answers[i] ? "Correct" : `Correct answer: ${q.order.find(o => o.correct).text}`))),
        h("div", { class: "actions" }, btn("Continue", () => resolve(t)))));
    });
    stage.replaceChildren(card(h("h2", {}, `Knowledge test · class ${cls} (${vc(cls).name})`),
      h("p", { class: "muted small" }, `${qs.length} questions · pass mark ${CONFIG.rules.knowledgePassMark}% · illustrative road-safety questions`), form));
  });
}
