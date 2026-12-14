// Face detection, liveness signals and face templates, all on-device (face-api / TensorFlow.js).
import * as faceapi from "../vendor/face-api.esm.js";

export { faceapi };
let coreLoaded = null;
let ssdLoaded = null;

export function loadCoreModels() {
  if (!coreLoaded) {
    coreLoaded = (async () => {
      await faceapi.tf.ready();
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri("models"),
        faceapi.nets.faceLandmark68Net.loadFromUri("models"),
        faceapi.nets.faceRecognitionNet.loadFromUri("models"),
        faceapi.nets.faceExpressionNet.loadFromUri("models"),
      ]);
    })();
  }
  return coreLoaded;
}

export function loadDocModel() {
  if (!ssdLoaded) ssdLoaded = faceapi.nets.ssdMobilenetv1.loadFromUri("models");
  return ssdLoaded;
}

const tinyOpts = (size = 320) => new faceapi.TinyFaceDetectorOptions({ inputSize: size, scoreThreshold: 0.45 });

// Fast per-frame analysis for live camera: faces + landmarks + expressions.
// Different input sizes suit different face sizes (very close-up faces need a smaller size).
let sizes = [320, 224, 416];
export async function analyzeFrame(input) {
  for (const size of sizes) {
    const res = await faceapi.detectAllFaces(input, tinyOpts(size)).withFaceLandmarks().withFaceExpressions();
    if (res.length) {
      if (size !== sizes[0]) sizes = [size, ...sizes.filter(s => s !== size)];
      return res;
    }
  }
  return [];
}

// Face template (128-d descriptor) from a still frame of a live face.
export async function liveTemplate(canvas) {
  for (const size of [416, 224, 608]) {
    const r = await faceapi.detectSingleFace(canvas, tinyOpts(size)).withFaceLandmarks().withFaceDescriptor();
    if (r) return r;
  }
  return null;
}

// Largest face in a document image (e.g. the portrait on an ID card).
export async function documentPortrait(canvas) {
  await loadDocModel();
  let res = await faceapi.detectAllFaces(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.3 }))
    .withFaceLandmarks().withFaceDescriptors();
  if (!res.length) res = await faceapi.detectAllFaces(canvas, tinyOpts(608)).withFaceLandmarks().withFaceDescriptors();
  if (!res.length) return null;
  res.sort((a, b) => b.detection.box.area - a.detection.box.area);
  return res[0];
}

export const distance = (a, b) => faceapi.euclideanDistance(a, b);

// Map a distance to an easy-to-read confidence (50% at the decision threshold).
export const confidence = (d, thr) => Math.round(100 / (1 + Math.exp((d - thr) * 12)));

export function averageTemplate(list) {
  const out = new Float32Array(128);
  for (const d of list) for (let i = 0; i < 128; i++) out[i] += d[i] / list.length;
  return out;
}

// --- liveness signals from 68-point landmarks ---
const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
function ear(p) { return (dist(p[1], p[5]) + dist(p[2], p[4])) / (2 * dist(p[0], p[3])); }

export function signals(res) {
  const p = res.landmarks.positions;
  const eyeL = p.slice(36, 42), eyeR = p.slice(42, 48);
  const e = (ear(eyeL) + ear(eyeR)) / 2;
  const l = p[36], r = p[45], nose = p[30];
  const mid = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 };
  const iod = dist(l, r);
  // Positive yaw = the person turned to THEIR left (nose moves to the camera image's right).
  const yaw = (nose.x - mid.x) / iod;
  return { ear: e, yaw, happy: res.expressions ? res.expressions.happy : 0, box: res.detection.box, score: res.detection.score };
}

// Average brightness (0-255) of a region of a video/canvas source.
const probe = document.createElement("canvas");
probe.width = probe.height = 24;
export function brightness(source, box) {
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, box.x, box.y, box.width, box.height, 0, 0, 24, 24);
  const d = ctx.getImageData(0, 0, 24, 24).data;
  let s = 0;
  for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return s / (d.length / 4);
}

// Portrait crop as a JPEG data URL.
export function cropFace(canvas, box, w = 240, h = 300) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const bw = box.width * 1.9, bh = bw * h / w;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#dfe6f2"; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(canvas, cx - bw / 2, cy - bh / 2 - box.height * 0.1, bw, bh, 0, 0, w, h);
  return c.toDataURL("image/jpeg", 0.85);
}
