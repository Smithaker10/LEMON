# Digital Labour Naka (LEMON)

Mobile-first workforce marketplace connecting daily-wage workers, family units, and trade teams with construction contractors and job posters across Gujarat and India (`gu` / `hi` / `en`).

[![Android Capacitor 8](https://img.shields.io/badge/Android-Capacitor%208%20%7C%20Java%2021-3DDC84.svg?logo=android&logoColor=white)](android/)
[![Frontend](https://img.shields.io/badge/Frontend-React%2018%20%7C%20TypeScript%20%7C%20Vite%206-61DAFB.svg?logo=react&logoColor=black)](src/)
[![AWS Serverless](https://img.shields.io/badge/Backend-AWS%20SAM%20%7C%20Lambda%20%7C%20DynamoDB-FF9900.svg?logo=amazon-aws&logoColor=white)](infra/template.yaml)

---

## Architecture Overview

```mermaid
flowchart LR
  Client["Web PWA / Android APK (Capacitor 8)"] -->|"HTTPS JSON (No AWS IAM Keys)"| APIGW["API Gateway (CORS Allowlist)"]
  APIGW -->|"JWT Auth / OTP / Validation"| Lambda["Lambda Backend (backend/index.mjs)"]
  Lambda -->|"Least-Privilege IAM Role"| DDB["DynamoDB Tables (lemon_*)"]
  Lambda -->|"Presigned PUT (60s TTL)"| S3["Private S3 Bucket (TLS Only, 1-Day Lifecycle)"]
  Lambda -->|"Server-Side Transactional SMS"| SNS["Amazon SNS OTP Delivery"]
  Client -->|"Direct PUT via Presigned URL"| S3
```

---

## Key Features & Security Design

- **Zero Client-Side AWS Credentials:** No `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, or `@aws-sdk/*` credential clients are bundled in `src/`.
- **Server-Side OTP & Admin Auth:** [`backend/index.mjs`](backend/index.mjs) handles `/auth/send-otp` and `/auth/verify-otp` with salted SHA-256 hashes, 5-minute TTL (`lemon_otps`), attempt caps, and rate limiting, plus HMAC-SHA256 signed Admin JWTs on `/admin-login`.
- **Presigned Media Uploads:** [`src/utils/s3Upload.ts`](src/utils/s3Upload.ts) uses short-lived presigned S3 PUT URLs (`POST /media/presign`) when Lambda API (`VITE_PAYMENT_API_URL`) is active, with DynamoDB media bucket fallback (`CLOUD_API_URL/referrals`).
- **Direct Job Posting (No Screenshot Upload Required):** Contractors post jobs directly from Step 5 in [`PosterCreateJobScreen.tsx`](src/screens/poster/PosterCreateJobScreen.tsx) without screenshot file uploads; Admin reviews & approves/cancels payments in [`AdminDashboardScreen.tsx`](src/screens/admin/AdminDashboardScreen.tsx).
- **Modular Zustand Store:** Split into domain slices under [`src/store/slices/`](src/store/slices/) (`authSlice`, `workersSlice`, `postersSlice`, `jobsSlice`, `disputesSlice`, `referralsSlice`) backed by quota-resilient storage.
- **Map-First Discovery & Multilingual Support:** Interactive Leaflet map, attendance QR verification, ephemeral job group chats, two-way ratings, and 100% key parity across `gu`, `hi`, and `en`.

---

## Local Development & Verification

### Prerequisites
- **Node.js** `20+` / `22` and **npm**
- **Java JDK 21** and **Android SDK** (required only for building `.apk` / `.aab` locally; otherwise built via GitHub Actions)

### Scripts

```bash
# Install dependencies
npm ci

# Start local dev server
npm run dev

# Static checks & automated tests
npm run typecheck
npm run lint
npm test

# Production web & PWA build
npm run build

# Sync web assets to Capacitor 8 Android project
npx cap sync android
```

### Environment Variables

Frontend (`VITE_*` — **public URLs only; never put AWS IAM keys here**):

```env
VITE_CLOUD_API_URL=https://m4n41jppr1.execute-api.ap-south-1.amazonaws.com/prod
# Optional AWS SAM / Lambda backend endpoint for SNS OTP & presigned S3 uploads:
VITE_PAYMENT_API_URL=
VITE_DISTRIBUTION_CHANNEL=sideload
```

---

## Android Release & Google Play Readiness

- **Single Version Source of Truth:** `package.json` (`version` & `buildNumber`) drives `android/app/build.gradle` (`versionName` & `versionCode`), `src/services/appUpdateService.ts`, and `public/version.json`.
- **Product Flavors (`play` vs `sideload`):**
  - `play`: Sets `BuildConfig.ENABLE_SELF_UPDATE = false` (disables self-updating `AppUpdateModal` per Google Play policy).
  - `sideload`: Sets `BuildConfig.ENABLE_SELF_UPDATE = true` for direct GitHub Pages APK updates.
- **Release Signing & Hardening:**
  1. Copy [`android/keystore.properties.example`](android/keystore.properties.example) to `android/keystore.properties` (gitignored) and set your release keystore details.
  2. Release builds enable R8/ProGuard (`minifyEnabled true`, `shrinkResources true`), `allowBackup="false"`, `usesCleartextTraffic="false"`, and restricted WebView origin permissions in [`MainActivity.java`](android/app/src/main/java/com/lemon/app/MainActivity.java).
  3. Build locally or via [`android-release.yml`](.github/workflows/android-release.yml):
     ```bash
     cd android
     ./gradlew bundlePlayRelease       # Google Play AAB
     ./gradlew assembleSideloadRelease # Sideload Release APK
     ```
- **Play Console Docs:** [`docs/PRIVACY_POLICY.md`](docs/PRIVACY_POLICY.md), [`docs/DATA_DELETION.md`](docs/DATA_DELETION.md), [`docs/PLAY_DATA_SAFETY.md`](docs/PLAY_DATA_SAFETY.md).

---

## AWS Infrastructure & CI/CD

- **IaC Template:** [`infra/template.yaml`](infra/template.yaml) (AWS SAM) provisions private S3 storage, pay-per-request DynamoDB `lemon_*` tables, CORS-restricted HTTP API Gateway, and least-privilege Lambda execution permissions.
- **Workflows:**
  - [`ci.yml`](.github/workflows/ci.yml): PR & `main` validation (`typecheck`, `lint`, `test`, `build`).
  - [`deploy.yml`](.github/workflows/deploy.yml): Builds `sideload` APK + deploys GitHub Pages.
  - [`android-release.yml`](.github/workflows/android-release.yml): Manual signed `play` AAB / `sideload` release build.
  - [`aws-deploy.yml`](.github/workflows/aws-deploy.yml): Keyless AWS OIDC SAM deployment (`AWS_DEPLOY_ROLE_ARN`).

---

## Known Limitations

- The active `CLOUD_API_URL` (`m4n41jppr1`) points to an API Gateway-to-DynamoDB VTL proxy (`ap-south-1`). Endpoints requiring Lambda compute (`/auth/send-otp`, `/auth/verify-otp`, `/media/presign`, HMAC JWT `/payments/verify`) require deploying [`infra/template.yaml`](infra/template.yaml) and setting `VITE_PAYMENT_API_URL` to the deployed SAM `ApiEndpoint`.
- Local Gradle compilation requires an Android SDK installation (`ANDROID_HOME`); on hosts without an Android SDK, use the GitHub Actions workflows.

---

## Manual Post-Remediation Checklist

1. **AWS Console (Root/Admin):**
   - Rotate the `DLN` IAM password and enable MFA on both Root and IAM accounts.
   - Verify no legacy `AKIA...` access keys remain active; attach a billing payment method to standalone account `9561-8960-7552`.
   - Deploy `infra/template.yaml` via AWS OIDC (`aws-deploy.yml`) and set `AWS_DEPLOY_ROLE_ARN`, `DLC_ADMIN_PHONE`, `DLC_ADMIN_PASSWORD`, `DLC_ADMIN_JWT_SECRET`, and `DLC_PAYMENT_WEBHOOK_SECRET` in GitHub Environment/Repository secrets.
2. **Git History Purge (for previously committed binaries/keys):**
   Run `git filter-repo --invert-paths` for previously tracked binaries (`bin/cloudflared.exe`, `backend/lambda.zip`, `public/Digital-Labour-Naka.apk`, `public/lemon.apk`) and force-push rewritten history if stripping past blobs from remote clones.
3. **Android Play Signing:**
   Add `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` to GitHub Secrets before triggering `android-release.yml`.
