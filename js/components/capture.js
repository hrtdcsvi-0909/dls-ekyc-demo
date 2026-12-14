// Camera components: live face capture with active liveness, ID document capture, QR scanning.
import { h, btn } from "../ui.js";
import { startCamera, stopCamera, frame, imageFileToCanvas } from "../camera.js";
import { loadCoreModels, analyzeFrame, liveTemplate, signals, brightness, averageTemplate, cropFace, documentPortrait, distance } from "../face.js";
import { CONFIG } from "../config.js";

const sleep = ms => new Promise(r => setTimeout(r, ms));
const testMode = () => window.__DLS_TEST__ || {};

const CHALLENGES = {
  blink: { label: "Blink your eyes", icon: "◉" },
  left: { label: "Turn your head to your left", icon: "←" },
  right: { label: "Turn your head to your right", icon: "→" },
  smile: { label: "Relax your face, then smile", icon: "☺" },
};

function pick(n) {
  const pool = Object.keys(CHALLENGES).sort(() => Math.random() - 0.5);
  const out = [];
  for (const c of pool) {
    if (out.length >= n) break;
    if ((c === "left" && out.includes("right")) || (c === "right" && out.includes("left"))) continue;
    out.push(c);
  }
  return out;
}

/**
 * Live face capture with active liveness.
 * Resolves {template, photo, challenges, continuity} or {failed:true, reason} or null (cancelled).
 */
export function faceCapture(container, { challenges = 1, title = "Face check", note = "" } = {}) {
  return new Promise(resolve => {
    const video = h("video", { class: "cam mirror", playsinline: true, muted: true, autoplay: true });
    const msg = h("div", { class: "cam-msg" }, "Starting camera…");
    const chipBox = h("div", { class: "chips" });
    const timer = h("div", { class: "cam-timer" });
    const wrap = h("div", { class: "cam-wrap face" }, video,
      h("div", { class: "oval", "aria-hidden": "true" }), timer, msg);
    const cancelBtn = btn("Cancel", () => finish(null), "ghost");
    const retryBox = h("div", { class: "retry" });
    const root = h("div", { class: "capture" },
      h("h2", { class: "cap-title" }, title),
      note ? h("p", { class: "cap-note" }, note) : null,
      wrap, chipBox, retryBox, h("div", { class: "cap-actions" }, cancelBtn));
    container.replaceChildren(root);

    let running = true, attempts = 0;
    const finish = val => { running = false; stopCamera(); resolve(val); };
    const say = (t, kind = "") => { msg.textContent = t; msg.className = `cam-msg ${kind}`; };

    async function attempt() {
      attempts++;
      retryBox.replaceChildren();
      const list = pick(challenges);
      chipBox.replaceChildren(...list.map(c => h("span", { class: "chip", "data-c": c }, CHALLENGES[c].icon, " ", CHALLENGES[c].label)));
      let phase = "position", idx = 0, steady = 0, ears = [], yaws = [], baseEar = 0.3, baseYaw = 0;
      let closed = false, neutral = false, tStart = 0, lostSince = 0, preTemplate = null;

      while (running) {
        let res;
        try { res = await analyzeFrame(video); } catch { await sleep(100); continue; }
        if (!running) return;
        const vw = video.videoWidth, vh = video.videoHeight;

        if (res.length !== 1) {
          if (phase === "position") { steady = 0; ears = []; yaws = []; }
          if (!lostSince) lostSince = performance.now();
          say(res.length ? "Only one face should be in view" : "Look at the camera — no face detected", "warn");
        } else {
          lostSince = 0;
          const s = signals(res[0]);
          const ratio = s.box.width / vw, cx = (s.box.x + s.box.width / 2) / vw, cy = (s.box.y + s.box.height / 2) / vh;

          if (phase === "position") {
            const light = brightness(video, s.box);
            if (ratio < 0.2) { steady = 0; say("Move a little closer", "warn"); }
            else if (ratio > 0.75) { steady = 0; say("Move back a little", "warn"); }
            else if (Math.abs(cx - 0.5) > 0.2 || Math.abs(cy - 0.5) > 0.25) { steady = 0; say("Center your face in the oval", "warn"); }
            else if (light < 50) { steady = 0; say("Too dark — find better lighting", "warn"); }
            else {
              steady++; ears.push(s.ear); yaws.push(s.yaw);
              say("Hold still…");
              if (steady >= 6) {
                ears.sort((a, b) => a - b);
                baseEar = ears[Math.floor(ears.length / 2)];
                baseYaw = yaws.reduce((a, b) => a + b, 0) / yaws.length;
                const c = frame(video, 960);
                preTemplate = await liveTemplate(c);
                phase = "challenge"; idx = 0; tStart = performance.now(); closed = false;
              }
            }
          } else if (phase === "challenge") {
            const c = list[idx];
            say(CHALLENGES[c].label, "go");
            chipBox.querySelectorAll(".chip").forEach((el, i) => el.classList.toggle("active", i === idx));
            let done = !!testMode().autoLiveness;
            if (c === "blink") {
              if (s.ear < Math.min(0.22, baseEar * 0.72)) closed = true;
              else if (closed && s.ear > baseEar * 0.85) done = true;
            } else if (c === "left") done = done || s.yaw - baseYaw > 0.2;
            else if (c === "right") done = done || s.yaw - baseYaw < -0.2;
            else if (c === "smile") {
              // Must go from a neutral face to a smile, so a still photo of a smiling face cannot pass.
              if (s.happy < 0.4) neutral = true;
              else if (neutral && s.happy > 0.8) done = true;
            }
            if (done) {
              chipBox.querySelectorAll(".chip")[idx].classList.add("done");
              idx++; closed = false; neutral = false; tStart = performance.now();
              if (idx >= list.length) { phase = "still"; timer.textContent = ""; }
            }
          } else if (phase === "still") {
            if (Math.abs(s.yaw - baseYaw) < 0.12 && s.ear > baseEar * 0.75) {
              say("Capturing…", "go");
              const temps = [];
              let photo = null;
              for (let k = 0; k < 3 && running; k++) {
                const c = frame(video, 960);
                const t = await liveTemplate(c);
                if (t) { temps.push(t.descriptor); if (!photo) photo = cropFace(c, t.detection.box); }
                await sleep(120);
              }
              if (!running) return;
              if (!temps.length) { say("Couldn't capture — look straight at the camera", "warn"); continue; }
              const template = averageTemplate(temps);
              const continuity = preTemplate ? distance(preTemplate.descriptor, template) : 0;
              if (continuity > 0.55) { failAttempt("The face changed during the check. Keep the same person in view."); return; }
              finish({ template, photo, challenges: list, continuity });
              return;
            } else say("Now look straight at the camera");
          }
        }

        if (phase === "challenge") {
          const left = CONFIG.liveness.challengeTimeoutMs - (performance.now() - tStart);
          timer.textContent = `${Math.max(0, Math.ceil(left / 1000))}s`;
          if (left <= 0) { failAttempt("Liveness check not completed in time."); return; }
        }
        await sleep(40);
      }
    }

    function failAttempt(reason) {
      timer.textContent = "";
      if (attempts >= CONFIG.liveness.maxAttempts) { finish({ failed: true, reason: `${reason} Maximum attempts reached.` }); return; }
      say(reason, "bad");
      retryBox.replaceChildren(h("p", {}, reason), btn("Try again", () => attempt()));
    }

    (async () => {
      try {
        say("Loading face models…");
        await Promise.all([loadCoreModels(), startCamera(video, "user")]);
        attempt();
      } catch (e) {
        say(e.message || "Camera unavailable", "bad");
        retryBox.replaceChildren(h("p", {}, e.message || "Camera unavailable"));
      }
    })();
  });
}

function decodeQr(canvas) {
  if (!window.jsQR) return null;
  const tryAt = scale => {
    const c = document.createElement("canvas");
    c.width = Math.round(canvas.width * scale); c.height = Math.round(canvas.height * scale);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, c.width, c.height);
    const img = ctx.getImageData(0, 0, c.width, c.height);
    return window.jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
  };
  for (const s of [1, 0.6, 1.5]) {
    if (canvas.width * s > 2400) continue;
    const r = tryAt(s);
    if (r && r.data) return r.data;
  }
  return null;
}

/**
 * Capture an ID card photo (camera or upload), find the portrait and (optionally) the QR code.
 * Resolves {canvas, image, portrait:{template, photo}, qrText} or null (cancelled).
 */
export function idCapture(container, { idType }) {
  return new Promise(resolve => {
    const video = h("video", { class: "cam", playsinline: true, muted: true, autoplay: true });
    const msg = h("div", { class: "cam-msg" }, "Starting camera…");
    const wrap = h("div", { class: "cam-wrap doc" }, video, h("div", { class: "doc-frame", "aria-hidden": "true" }), msg);
    const status = h("div", { class: "doc-status" });
    const file = h("input", { type: "file", accept: "image/*", class: "visually-hidden", id: "idfile" });
    const capBtn = btn("Capture ID", async () => process(frame(video, 1600)));
    const root = h("div", { class: "capture" },
      h("h2", { class: "cap-title" }, `Capture your ${idType.name}`),
      h("p", { class: "cap-note" }, "Place the front of the ID inside the frame. Avoid glare and keep all four corners visible."),
      wrap, status,
      h("div", { class: "cap-actions" }, capBtn,
        h("label", { class: "btn btn-secondary", for: "idfile" }, "Upload a photo"), file,
        btn("Cancel", () => done(null), "ghost")));
    container.replaceChildren(root);
    file.addEventListener("change", async () => { if (file.files[0]) process(await imageFileToCanvas(file.files[0])); });

    const done = v => { stopCamera(); resolve(v); };

    async function process(canvas) {
      stopCamera();
      capBtn.disabled = true;
      const preview = h("img", { class: "doc-preview", src: canvas.toDataURL("image/jpeg", 0.85), alt: "Captured ID" });
      wrap.replaceChildren(preview);
      status.replaceChildren(h("div", { class: "spinner-row" }, h("span", { class: "spinner" }), "Reading the ID…"));
      try {
        await loadCoreModels();
        const p = await documentPortrait(canvas);
        const qrText = idType.hasQr ? decodeQr(canvas) : null;
        if (!p) {
          status.replaceChildren(h("p", { class: "bad" }, "We couldn't find the photo on the ID. Retake it with better lighting and no glare."),
            btn("Retake", () => { capBtn.disabled = false; restart(); }, "secondary"));
          return;
        }
        done({ canvas, image: canvas.toDataURL("image/jpeg", 0.8), portrait: { template: p.descriptor, photo: cropFace(canvas, p.detection.box) }, qrText });
      } catch (e) {
        status.replaceChildren(h("p", { class: "bad" }, e.message || "Could not process the image."),
          btn("Retake", () => { capBtn.disabled = false; restart(); }, "secondary"));
      }
    }

    async function restart() {
      wrap.replaceChildren(video, h("div", { class: "doc-frame" }), msg);
      status.replaceChildren();
      try { await startCamera(video, "environment"); msg.textContent = "Fit the ID inside the frame"; }
      catch (e) { msg.textContent = e.message; msg.className = "cam-msg bad"; }
    }
    restart();
  });
}

/** Live QR scanner (rear camera) with an image-upload fallback. Resolves the QR text or null. */
export function scanQr(container, { title = "Scan QR code", note = "" } = {}) {
  return new Promise(resolve => {
    const video = h("video", { class: "cam", playsinline: true, muted: true, autoplay: true });
    const msg = h("div", { class: "cam-msg" }, "Starting camera…");
    const file = h("input", { type: "file", accept: "image/*", class: "visually-hidden", id: "qrfile" });
    const root = h("div", { class: "capture" },
      h("h2", { class: "cap-title" }, title),
      note ? h("p", { class: "cap-note" }, note) : null,
      h("div", { class: "cam-wrap qr" }, video, h("div", { class: "qr-frame", "aria-hidden": "true" }), msg),
      h("div", { class: "cap-actions" },
        h("label", { class: "btn btn-secondary", for: "qrfile" }, "Upload a photo"), file,
        btn("Cancel", () => done(null), "ghost")));
    container.replaceChildren(root);
    let running = true;
    const done = v => { running = false; stopCamera(); resolve(v); };
    file.addEventListener("change", async () => {
      if (!file.files[0]) return;
      const t = decodeQr(await imageFileToCanvas(file.files[0], 2000));
      if (t) done(t); else { msg.textContent = "No QR code found in that photo"; msg.className = "cam-msg bad"; }
    });
    (async () => {
      try {
        await startCamera(video, "environment");
        msg.textContent = "Point the camera at the QR code";
        while (running) {
          const c = frame(video, 900);
          const ctx = c.getContext("2d", { willReadFrequently: true });
          const img = ctx.getImageData(0, 0, c.width, c.height);
          const r = window.jsQR && window.jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
          if (r && r.data) { done(r.data); return; }
          await sleep(150);
        }
      } catch (e) { msg.textContent = e.message; msg.className = "cam-msg bad"; }
    })();
  });
}
