// Digital signature for license QR codes (ECDSA P-256 via WebCrypto).
// The demo "authority" key is generated once per device and kept in local storage.
import { db } from "./store.js";

const ALG = { name: "ECDSA", namedCurve: "P-256" };
const SIG = { name: "ECDSA", hash: "SHA-256" };
let keysP = null;

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
};

async function keys() {
  if (keysP) return keysP;
  keysP = (async () => {
    const saved = await db.get("meta", "signingKey");
    if (saved) {
      return {
        privateKey: await crypto.subtle.importKey("jwk", saved.priv, ALG, false, ["sign"]),
        publicKey: await crypto.subtle.importKey("jwk", saved.pub, ALG, false, ["verify"]),
      };
    }
    const kp = await crypto.subtle.generateKey(ALG, true, ["sign", "verify"]);
    const priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const pub = await crypto.subtle.exportKey("jwk", kp.publicKey);
    await db.put("meta", { key: "signingKey", priv, pub });
    return kp;
  })();
  return keysP;
}

const body = (licenceNo, serial, expiry) => `DLS1|${licenceNo}|${serial}|${expiry}`;

export async function licenceQrPayload(rec, serial = rec.serial) {
  const { privateKey } = await keys();
  const b = body(rec.licenceNo, serial, rec.expiry);
  const sig = await crypto.subtle.sign(SIG, privateKey, new TextEncoder().encode(b));
  return `${b}|${b64u(sig)}`;
}

// Returns {format:boolean, signatureValid:boolean, licenceNo, serial, expiry}
export async function verifyLicenceQr(text) {
  const parts = String(text || "").trim().split("|");
  if (parts.length !== 5 || parts[0] !== "DLS1") return { format: false, signatureValid: false };
  const [, licenceNo, serial, expiry, sig] = parts;
  let ok = false;
  try {
    const { publicKey } = await keys();
    ok = await crypto.subtle.verify(SIG, publicKey, unb64u(sig), new TextEncoder().encode(body(licenceNo, serial, expiry)));
  } catch { ok = false; }
  return { format: true, signatureValid: ok, licenceNo, serial: Number(serial), expiry };
}

// A forged QR for demonstrating fake-license detection.
export function forgedPayload(rec) {
  const fakeExpiry = "2035-12-31";
  return `DLS1|${rec ? rec.licenceNo : "DL26-123456"}|${rec ? rec.serial : 1}|${fakeExpiry}|${b64u(crypto.getRandomValues(new Uint8Array(64)))}`;
}
