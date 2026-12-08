# Google Play Data Safety Worksheet — Digital Labour Naka (LEMON)

Use these answers when filling out the **Data Safety** form in Google Play Console:

| Question | Value | Notes |
|---|---|---|
| Does your app collect or share any of the required user data types? | **Yes** | Collects phone number, name, approximate/precise location (when map used), optional photo/audio. |
| Is all user data collected encrypted in transit? | **Yes** | `android:usesCleartextTraffic="false"` and HTTPS endpoints only. |
| Do you provide a way for users to request that their data is deleted? | **Yes** | In-app Settings deletion request + `lemonabuses@gmail.com` (`docs/DATA_DELETION.md`). |
| Does your app use self-updating APK downloads? | **No (Play flavor)** | `play` flavor sets `BuildConfig.ENABLE_SELF_UPDATE = false`, disabling `AppUpdateModal`. |

## Data Types Collected
- **Personal info:** Name, Phone number (App functionality, Account management; not shared with ad networks).
- **Location:** Approximate & Precise location (Map job/worker discovery; optional/point-of-use).
- **Photos & Videos / Audio:** Optional profile photo, attendance check-in, voice job description, voice chat notes.
- **App activity / Diagnostics:** Job status, dispute submissions, error logs.
