# GMS Calls (Android)

Times the calls that staff start from the CRM on their own phone.

1. In the CRM the person taps Call and picks GMS Calls. The website opens `gmscalls://call` with the number and a one-time code.
2. The app shows the number. The person presses Call.
3. When the call ends, the app reads that one call from the phone's call list and posts its length to `/api/phone-calls/report`. Without a network it tries again later.

It never reads or sends other calls, and does not record.

Build it with `build.ps1`, then put the file at `frontend/public/gms-calls.apk`. The CRM offers the app only when that file is on the website.
Raise `versionCode` in `AndroidManifest.xml` for every new version, and always sign with the same key. Never commit the key.
