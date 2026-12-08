# Account & Data Deletion Policy — Digital Labour Naka (LEMON)

Google Play requires a clear, accessible path for users to delete their account and associated data both in-app and externally.

## In-App Data Deletion Request
1. Open **Digital Labour Naka**.
2. Go to **Settings** (Worker or Poster portal).
3. Tap **Request Data Deletion** and submit your registered phone number and reason.
4. Your request is logged in `lemon_deletion_requests` and reviewed in the **Admin Dashboard > Deletion Requests** queue.

## External Deletion Request (Without Installing the App)
Send an email to **`lemonabuses@gmail.com`** with:
- Subject: `Data Deletion Request - Digital Labour Naka`
- Registered 10-digit mobile number
- Account role (`Worker` or `Job Poster`)

## What Gets Deleted vs. Retained
- **Deleted within 7 business days:** Profile record (`lemon_workers` / `lemon_posters`), profile photo, referral account records, and local session state.
- **Anonymized or retained strictly for legal/dispute compliance (up to 90 days):** Completed financial/dispute audit records where an active wage dispute (`lemon_disputes`) is unresolved.
