# Driver Licensing System — eKYC & Biometrics Prototype (SVI)

A self-contained web prototype of a driver licensing system, built around one idea: **the face enrolled during the new application's identity verification (eKYC) is reused to confirm the person at every later step** — knowledge test, driving examination, medical check, issuance, renewal, replacement, restoration and roadside checks. Licensing staff also sign in by face, so every approval is tied to an authorised officer.

It runs entirely in the browser (no backend, no SVI API calls). Live demo: https://hrtdcsvi-0909.github.io/dls-ekyc-demo/

## Scope coverage

| No. | Licensing function | Required capability | Where in the prototype |
|---|---|---|---|
| 1 | New applications | Electronic application and identity verification | **New application**: consent, details, mobile OTP, live selfie with liveness (head turn / smile), ID capture with QR data check, selfie-to-ID face match, 1:N duplicate search, face enrolment |
| 2 | Learner permits | Eligibility checks, knowledge test records and approval | Age per class at application; face-verified online knowledge test recorded with score; approval by an issuing officer |
| 3 | Driving examinations | Examiner authorisation, scheduling and results | Examiners enrolled with authorised classes; booking with learner-period rule and automatic assignment of an authorised examiner; examiner face sign-in, candidate face check-in, result recording |
| 4 | Provisional licences | Verification of learner period and examination requirements | Requirement checks: valid learner permit, learner period, practical exam passed, age; authorised issuance |
| 5 | Full licences | Verification of eligibility and authorised issuance | Provisional period, age, status, unsettled violations; issued only by an issuing officer signed in by face |
| 6 | Licence renewals | Renewal processing and compliance checks | Status, violations, medical where required, renewal window; face step-up; new expiry and card |
| 7 | Licence upgrades | Processing of additional vehicle classes | Base class, age, medical certificate, knowledge test and exam for the new class; authorised approval |
| 8 | Replacement licences | Lost, damaged and replacement processing | Reason, face step-up, new card number; old card QR flagged as replaced at the roadside |
| 9 | Medical certification | Recording and verification where required | Medical registrar records certificates after a face check of the patient; validity checked automatically |
| 10 | Suspensions and cancellations | Recording and enforcement of status changes | Compliance officer records suspension/cancellation with legal reference; enforced at the roadside and in all services |
| 11 | Foreign licences | Recognition requirements | Country rules (exchange / knowledge test / full tests), foreign licence photo matched to the applicant, expiry and age checks, authorised issuance |
| 12 | Licence restoration | Restoration following lawful clearance | Holder applies (face-verified); suspension served or clearance reference recorded; violations settled; compliance officer restores |

## Biometric checks used

| Check | Type | Used for |
|---|---|---|
| Duplicate search at application | 1:N | One person, one licence |
| Selfie vs ID / foreign licence photo | 1:1 | The applicant owns the documents |
| Holder sign-in and step-up | 1:1 | My licence, renewal, replacement, restoration, violation settlement |
| Knowledge test, exam and medical check-in | 1:1 | Stops proxies |
| Officer sign-in | 1:1 | Examiner, issuing, medical and compliance authorisation |
| Roadside driver match | 1:1 | Borrowed, rented or stolen licences |
| Roadside driver identification | 1:N | Drivers with no licence or false details |

Liveness uses random active challenges: turn the head left or right, and relax-then-smile.

## Suggested demo script (one phone)

1. **Licensing office › Staff & authorisations**: enrol yourself with all roles.
2. **New application**: new driver, class B. Then **My licence** › take the knowledge test.
3. **Licensing office › Approvals & issuance**: approve the learner permit.
4. **Demo clock +90 days**. My licence › apply for a provisional licence › book the exam. **Driving examinations** › conduct it. Approve the provisional licence.
5. **Demo clock +1 year**. Apply for and approve the full licence.
6. Upgrade to class C: record a medical certificate, take the class C test and exam, approve.
7. Renew and replace the card. **Roadside enforcement**: verify the licence, check the vehicle class and driver match; identify by face.
8. **Suspensions & cancellations**: suspend the licence, see it fail at the roadside, apply for restoration, move the clock, restore.
9. With a second person: **New application › I hold a foreign licence** to show recognition rules.

## Real vs. simulated

- **Real, on-device:** camera capture, face detection, active liveness, face templates, 1:1 and 1:N matching, ID QR reading, ECDSA P-256 signatures on licence QR codes, licensing rules and requirement checks, role-based staff authorisation, audit trail (CSV export).
- **Simulated:** OTP delivery (shown on screen), national ID registry and document checks, payments, the central database (data stays in the browser's IndexedDB on that device), and time passing (demo clock).
- **Illustrative:** vehicle classes, ages, periods, medical rules, recognised countries, fines and exam marking — all in `js/config.js`.
- **In production:** SVI eKYC APIs provide passive liveness, ID OCR, face matching and national ID verification, with records in the authority's secure central database.

## Customize

Edit `js/config.js`: authority name, vehicle classes (ages, medical, base class), rules (learner/provisional periods, validity, pass mark, medical age), ID types, foreign country recognition, test centres and slots, staff roles, face-match thresholds, liveness settings, violations and fines.

## Run locally

```bash
cd dls-ekyc-demo   # this repository
python3 -m http.server 8080
# open http://localhost:8080
```

## Deploy

Any static host over **HTTPS** (needed for the camera): GitHub Pages (Settings › Pages › `main` / root), Netlify, Vercel, or Docker (`docker build -t dls . && docker run -p 8080:80 dls`) behind HTTPS.

## Privacy

No photos, face templates or personal data leave the device. Erase everything via **Licensing office › Registry › Erase all demo data**.

## Third-party components

- [@vladmandic/face-api](https://github.com/vladmandic/face-api) (MIT) with TensorFlow.js (Apache-2.0) and pre-trained models
- [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0)
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT)
