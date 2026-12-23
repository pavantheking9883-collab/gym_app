# TFC I GYM — Android APK Wrapper (Capacitor)

Wraps the live **TFC I GYM** app (`https://tfci-gym-pwa.vercel.app`) into a real native Android `.apk` so that:
- Notifications come directly from **TFC I GYM** (no `"Chrome"` label!).
- Daily **5:00 AM wake-up alarm**, pre-workout, breakfast, snack, lunch, dinner & **every 2-hour water reminders** fire natively even when the app is completely closed.

## Build the `.apk` (requires JDK 21 + Android SDK / Android Studio)

```bash
cd apps/mobile-android
npm install
npx cap add android
npx cap sync android
```

Then either:
- **Android Studio:** `npx cap open android` → **Build → Build Bundle(s) / APK(s) → Build APK(s)**
- **CLI:**
  ```bash
  cd android
  ./gradlew assembleDebug
  ```
The installable APK will be created at:
`apps/mobile-android/android/app/build/outputs/apk/debug/app-debug.apk`

### Required Android Manifest Permissions
Add inside `android/app/src/main/AndroidManifest.xml` under `<manifest>`:
```xml
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
```
