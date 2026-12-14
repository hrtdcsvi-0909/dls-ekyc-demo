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

const body = (licenseNo, serial, expiry) => `DLS1|${licenseNo}|${serial}|${expiry}`;

export async function licenseQrPayload(rec, serial = rec.serial) {
  const { privateKey } = await keys();
  const b = body(rec.licenseNo, serial, rec.expiry);
  const sig = await crypto.subtle.sign(SIG, privateKey, new TextEncoder().encode(b));
  return `${b}|${b64u(sig)}`;
}

// Returns {format:boolean, signatureValid:boolean, licenseNo, serial, expiry}
export async function verifyLicenseQr(text) {
  const parts = String(text || "").trim().split("|");
  if (parts.length !== 5 || parts[0] !== "DLS1") return { format: false, signatureValid: false };
  const [, licenseNo, serial, expiry, sig] = parts;
  let ok = false;
  try {
    const { publicKey } = await keys();
    ok = await crypto.subtle.verify(SIG, publicKey, unb64u(sig), new TextEncoder().encode(body(licenseNo, serial, expiry)));
  } catch { ok = false; }
  return { format: true, signatureValid: ok, licenseNo, serial: Number(serial), expiry };
}

// A forged QR for demonstrating fake-license detection.
export function forgedPayload(rec) {
  const fakeExpiry = "2035-12-31";
  return `DLS1|${rec ? rec.licenseNo : "DL26-123456"}|${rec ? rec.serial : 1}|${fakeExpiry}|${b64u(crypto.getRandomValues(new Uint8Array(64)))}`;
}
