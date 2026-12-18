# PWA Architecture

## Member Mobile-First Progressive Web App

**Document Status:** Stage 0 — Draft for Review

---

## 1. Installability & App Shell

- **Web App Manifest (`manifest.webmanifest`):**
  - `display: "standalone"`, `orientation: "portrait"`, `start_url: "/?source=pwa"`.
  - Adaptive maskable icons (`192x192`, `512x512`) and Apple touch icons (`apple-touch-icon`).
  - `theme_color` and `background_color` aligned with Design System light/dark tokens.
- **Safe-Area Handling:** `viewport-fit=cover` + CSS `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` for iOS notch and Android gesture bars.

---

## 2. Service Worker & Offline Strategy (Workbox / Serwist)

| Resource Type                            | Caching Strategy                              | Offline Behavior                                                                                       |
| :--------------------------------------- | :-------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| App Shell & Static Assets                | `CacheFirst` (versioned)                      | Instant load offline                                                                                   |
| Localization (`en`, `te`)                | `StaleWhileRevalidate`                        | Always available offline                                                                               |
| Today's Workout & Exercise Instructions  | `NetworkFirst` + IndexedDB sync               | Full Strength & Recovery viewing offline                                                               |
| Workout Set Logs (during active session) | **IndexedDB Offline Queue + Background Sync** | Queued locally if gym basement has poor signal; synced automatically on reconnect with idempotency key |
| QR Attendance Check-In                   | **NetworkOnly**                               | Must NEVER succeed offline; displays clear "Internet connection required for check-in"                 |
| Payments & Membership Actions            | **NetworkOnly**                               | Requires live server verification                                                                      |

---

## 3. Camera Permissions & QR Scanning

- Uses `navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })` over HTTPS.
- Graceful fallback UI if permission is denied, with clear instructions to re-enable camera access in iOS Safari / Android Chrome settings.
- Supports both **Entrance Attendance QR** and **Equipment QR Guide**.

---

## 4. Clock, Timers & Background Execution Limitations

- **Workout Rest Timer & Interval Timer:**
  - Store `startedAt` and `targetEndAt` UTC timestamps in Zustand + `localStorage` / `IndexedDB` rather than relying solely on `setInterval` ticks. When the user switches apps or locks the phone and returns, remaining time is computed accurately via `targetEndAt - Date.now()`.
  - **Browser Limitation:** iOS Safari and Android Chrome throttle or suspend JS timers and Web Audio when a PWA is backgrounded or the screen is locked.
  - **Mitigation:**
    1. Use the **Wake Lock API** (`navigator.wakeLock.request('screen')`) during active workout sessions (with user toggle) to prevent screen sleep.
    2. Schedule a server-side **Web Push** notification via API/BullMQ for critical rest/interval completion when the user enables background timer alerts (subject to OS push delivery latency).
    3. Document clearly that true OS-level background audio/alarms require a **native companion wrapper (M14)**.

---

## 5. Web Push & Wearable Reality Check

- **Web Push:** Uses VAPID keys + Service Worker `push` event listener. On iOS, Web Push requires iOS 16.4+ **and** the user to install the PWA to the Home Screen ("Add to Home Screen"). Onboarding flow will guide iOS users through installation.
- **Wearables:** Standard browser PWAs **cannot** directly access Apple HealthKit or Android Health Connect. M14 documents the required native companion app (e.g., Capacitor/React Native bridge) for HealthKit/Health Connect sync.
