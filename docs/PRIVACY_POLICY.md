# Privacy Policy — Digital Labour Naka

**Last Updated:** December 9, 2026  
**Package Name:** `com.lemon.digital_labour_naka`  
**Contact:** `lemonabuses@gmail.com`

## 1. Information We Collect
- **Account & Identity Info**: Google email address (via Firebase Google Sign-In), 10-digit mobile phone number (for further communication & account linking), name, gender, and selected role (Worker or Job Poster).
- **Government ID Verification (Aadhaar)**: Mandatory for Job Posters and optional for Workers. Aadhaar numbers are **masked (`XXXX-XXXX-1234`)** and stored with a **SHA-256 hash** for uniqueness; raw 12-digit Aadhaar numbers are never displayed to other users.
- **Profile Photo (Live Selfie)**: Compressed on-device to `100×100 px` (`< 100 KB` JPEG) and stored in Supabase Storage (`profile_photos` / `worker_photos` / `poster_photos`).
- **Location & Naka Selection**: Selected Naka hub (e.g., Akhbar Nagar, Ghatlodia, Paldi, Palak, Gurukul, Sarkhej) and job-site GPS coordinates selected by Job Posters.
- **Work, Ratings & Chat**: Skills/categories, 4-day availability dates, job assignments, ratings, disputes, and job-scoped chat messages (expired after job completion).
- **Optional Voice Job Descriptions**: Audio recordings attached to job postings.

## 2. How We Use & Protect Data
- **Privacy Isolation**: Worker phone numbers and Aadhaar details are **never** shown in Job Poster Naka directories. Posters view Workers by `workerId`, compressed photo, rating, work history, and 4-day availability only.
- **Infrastructure**: Authentication & structured records run on **Google Firebase** (Auth & Cloud Firestore `asia-south1`) with Firestore Security Rules; compressed media runs on **Supabase Storage** over HTTPS/TLS.
- **Payments**: Platform fees are paid externally via UPI deep-link (`upi://pay?...`). No payment card numbers or payment screenshots are collected or stored.

## 3. Data Deletion
You may request deletion of your account and personal data at any time from **Settings → Security & Delete My Data** inside the app, or by following `docs/DATA_DELETION.md`.
