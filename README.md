# Driver's License System — eKYC & Biometrics Demo (SVI)

A self-contained web app that prospects can use on their own phones to experience eKYC registration for a driver's license, followed by face-based verification, identification and authentication. It needs no backend and does not call the SVI API: everything runs in the browser.

**The key idea:** the live selfie captured during KYC registration is enrolled as the license holder's face template, and every later check uses that same template.

| Check | Type | Where in the app |
|---|---|---|
| Duplicate-license search at registration | 1:N | Apply for a license → Submit |
| Face sign-in to online services | 1:1 | Online services |
| Step-up for renewal, card replacement, violation settlement | 1:1 | Online services → each action |
| Driver matches the license presented | 1:1 | Roadside checks → Verify a license |
| Identify a driver with no license or false details | 1:N | Roadside checks → Identify a driver |
| Exam, medical, driving-school and counter check-in | 1:1 | Licensing office → Check-in |

## User stories covered

**Applicant**
- Apply online and verify my identity with my phone (consent → details → mobile OTP → live selfie with liveness → ID capture → review → decision → digital license).
- Be told immediately if I'm not eligible (minimum age per license type) or my ID is already linked to a license.

**Licensing authority**
- Confirm the applicant is a live person (random active challenges: blink, turn left/right, neutral-to-smile).
- Confirm the applicant owns the ID (selfie vs ID portrait face match; PhilSys QR data cross-check of name, date of birth and ID number).
- Enforce one person, one license (1:N face search of all enrolled holders).
- Keep a time-stamped audit trail of every check and decision (exportable as CSV).

**License holder**
- Sign in with my face instead of a password; renew, replace a lost card or settle a violation after a quick face check.

**Traffic enforcer**
- Scan a license QR and know if it is genuine (digital signature), current (not a replaced card) and valid (not expired, suspended or revoked).
- Confirm the driver is the license holder (1:1) to catch borrowed or stolen licenses.
- Identify a driver by face (1:N) and record the violation against the right license, or as an unlicensed driver with a photo.

**Licensing office staff**
- Check in exam-takers and counter clients by face to stop proxies; suspend/revoke licenses; review the audit trail.

## Real vs. simulated

- **Real, on-device:** camera capture, face detection, active liveness challenges, 128-d face templates, 1:1 and 1:N matching, PhilSys QR reading, ECDSA P-256 digital signatures on license QR codes, eligibility rules, audit trail.
- **Simulated:** SMS delivery of the OTP (shown on screen as a "Demo SMS"), PhilSys eVerify and back-office document checks, payments, and the central registry (data is stored in the browser's IndexedDB on that device only).
- **In production:** SVI eKYC APIs provide passive liveness, ID OCR, face matching and PhilSys verification, with templates in the authority's secure central database. Accuracy in this demo is lower than the SVI engine; it shows the experience, not the engine's performance.

## Privacy

No photos, face templates or personal data leave the device. Data persists in the browser until erased via **Licensing office → Registry → Erase all demo data** (or by clearing site data). Registration and later checks must be done on the same device and browser.

## Run locally

The app uses ES modules and the camera, so it must be served over HTTP(S), not opened as a file. `localhost` counts as secure:

```bash
cd dls-ekyc-demo   # this repository
python3 -m http.server 8080
# open http://localhost:8080
```

## Deploy

Any static host works; it **must be HTTPS** for the camera to work on phones.

- **GitHub Pages:** Settings › Pages › Deploy from a branch › `main` / `(root)`.
- **Netlify:** drag this folder onto app.netlify.com/drop.
- **Vercel:** `npx vercel deploy` in this folder (framework: Other, no build step).
- **GitHub Pages:** push the folder to a repo and enable Pages.
- **Your own server (Docker):** `docker build -t dls-demo . && docker run -p 8080:80 dls-demo`, then put it behind HTTPS.

Total size is about 15 MB (mostly face models in `models/`); browsers cache them after the first visit. Put a QR code of the deployed URL on a slide or table card so prospects can open it on their phones.

## Customize

Edit `js/config.js`:
- `authorityName`, `appName` — names shown in the app and on licenses.
- `licenseTypes` — names, minimum ages and validity years.
- `idTypes` — accepted IDs (`hasQr: true` enables QR reading).
- `thresholds` — face-match distances for 1:1, selfie-vs-ID, duplicate and identification searches (lower = stricter).
- `liveness` — number of challenges at registration and later checks, timeout, attempts.
- `violationTypes` — illustrative violations and fines.

Replace `assets/svi-logo.png` to change the logo.

## Browser support

Recent Chrome (Android/desktop), Safari (iOS 15+), Edge. Give camera permission when asked. Use good, even lighting.

## Third-party components

- [@vladmandic/face-api](https://github.com/vladmandic/face-api) (MIT) with TensorFlow.js (Apache-2.0) and pre-trained models
- [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0)
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT)
