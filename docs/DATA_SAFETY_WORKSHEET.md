# Google Play Data Safety Worksheet — Digital Labour Naka

| Data Type | Collected | Shared | Ephemeral | Purpose | Storage / Protection |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Name** | Yes | Yes (Workers/Posters in matched jobs) | No | App functionality, Account management | Firebase Firestore (`asia-south1`), TLS |
| **Email address** | Yes (Google Sign-In) | No | No | Account management, Phone-account linking | Firebase Auth & Firestore `users/{uid}` |
| **Phone number** | Yes (Communication) | **No** (Hidden from Naka directory) | No | Communication & account linking | Firebase Firestore private `users/{uid}` / `phoneIndex` |
| **Government ID (Aadhaar)** | Yes (Masked + SHA-256 hash) | **No** | No | Fraud prevention, Identity verification | Masked (`XXXX-XXXX-1234`) + SHA-256 hash only |
| **Photos (Live Selfie)** | Yes (`100×100`, `<100 KB`) | Yes (Shown on Worker/Poster card) | No | Identity & trust | Supabase Storage over HTTPS |
| **Approximate / Precise Location** | Yes | Yes (Job site pin / Naka hub) | No | Naka & job matching | Firebase Firestore |
| **Audio files (Voice JD, optional)** | Optional | Yes (Matched workers) | No | Job description accessibility | Supabase Storage / Firestore |
| **In-app messages (Job Chat)** | Yes | Yes (Job participants) | Yes (Expires on completion) | Coordination during active jobs | Firebase Firestore |
| **App interactions / Crash diagnostics** | Yes (Firebase Analytics, optional) | No | No | Analytics & stability | Firebase Analytics |

- **All user data is encrypted in transit (HTTPS/TLS)** (`usesCleartextTraffic="false"`).
- **Users can request full data deletion** via in-app Settings (`deletionRequests` collection) and `docs/DATA_DELETION.md`.
