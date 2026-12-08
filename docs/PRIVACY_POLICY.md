# Privacy Policy — Digital Labour Naka (LEMON)

**Effective Date:** December 8, 2026  
**Contact & Support Email:** `lemonabuses@gmail.com`

## 1. Information We Collect
Digital Labour Naka ("we", "our", "the App") collects only the minimum data needed to connect daily-wage workers, work teams, and contractors/job posters:
- **Account & Profile Info:** Phone number, full name / business name, Naka area, trade skills, unit type (individual/group/family/friends), daily wage rate, and optional profile photo.
- **Job & Attendance Records:** Job title, work date/shift, site location/coordinates, QR attendance check-in status, and dispute reports.
- **Audio & Media:** Optional voice job descriptions, group chat voice notes, worker activation proofs, and referral UPI scanner proofs.

## 2. Android Permissions Used (At Point of Use)
- **Camera (`CAMERA`):** Used only when you actively scan a job attendance QR code or capture a profile/check-in photo.
- **Microphone (`RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`):** Used only when you actively record a voice job description or voice chat message.
- **Location (`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`):** Used only to center the job map and match nearby work/workers.
- **Internet (`INTERNET`):** Used to sync job listings, profiles, chats, and verification updates over HTTPS.

## 3. Storage & Security
- Data is transmitted exclusively over HTTPS (`usesCleartextTraffic="false"`).
- Application data is stored in AWS DynamoDB (`ap-south-1` Mumbai) behind API Gateway with no AWS IAM credentials bundled in client binaries.
- Android automatic device cloud backup is disabled (`allowBackup="false"`).

## 4. Data Sharing & Retention
- Job details (site address, wage, shift) and assigned contact numbers are visible only as needed to coordinate active work between workers and job posters.
- Media objects uploaded via presigned S3 URLs expire according to the 1-day bucket lifecycle policy unless referenced in an active dispute.
- We do **not** sell personal data or share it with third-party advertising networks.

## 5. Your Rights & Account Deletion
You may request deletion of your account and personal records at any time from inside the app (**Settings > Request Data Deletion**) or by emailing **`lemonabuses@gmail.com`**. See [`DATA_DELETION.md`](./DATA_DELETION.md) for full details.
