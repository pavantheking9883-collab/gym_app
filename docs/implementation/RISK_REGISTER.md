# Risk Register & Unresolved Decisions

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review

---

## 1. Technical & Product Risks

| ID       | Risk                                                                                                                                                                | Likelihood | Impact   | Mitigation                                                                                                                                                               |
| :------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------- | :------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R-01** | **iOS Safari PWA Limitations:** Background JS timer throttling and Web Push requiring "Add to Home Screen" (iOS 16.4+).                                             | High       | Medium   | Timestamp-anchored timers (`targetEndAt - Date.now()`), Wake Lock API during workouts, guided iOS A2HS onboarding, server-side Web Push alerts, native companion in M14. |
| **R-02** | **QR Attendance Fraud:** Photo-sharing static entrance QR codes.                                                                                                    | High       | High     | Rotating 30–60s HMAC-SHA256 signed QR tokens + Redis nonce/duplicate check + server-side membership validation.                                                          |
| **R-03** | **Music Commercial Licensing:** Playing Spotify personal accounts or unlicensed audio over gym floor speakers violates TOS / Indian copyright law (PPL/IPRS/Novex). | Medium     | High     | Restrict Spotify to personal Premium user playback; enforce license metadata on In-app Music catalogue; require legal sign-off before commercial playback.               |
| **R-04** | **Telugu Script Layout Overflow:** Telugu glyphs have taller ascenders/descenders and ~20–30% longer strings than English.                                          | Medium     | Medium   | Load `Noto Sans Telugu`, set `line-height: 1.5–1.6`, test all mobile `360px` cards and PDF reports in `te` locale during every milestone.                                |
| **R-05** | **Cross-Tenant Data Leakage:** Future multi-gym onboarding exposes data across gyms.                                                                                | Low        | Critical | `gym_id` enforced in JWT, NestJS TenantGuard, Prisma Client Extension, PostgreSQL RLS, and automated isolation tests.                                                    |
| **R-06** | **Wearable API Misconception:** Browser PWAs cannot read Apple HealthKit or Android Health Connect directly.                                                        | Medium     | Medium   | Explicitly scoped M14 as requiring a native companion app; `WEARABLE` provenance modeled in M8 DB schema from Day 1.                                                     |

---

## 2. Unresolved Decisions (Marked CONDITIONAL in Stage 0)

1. **DEC-01 (Auth Mix):** Confirm whether Members use Phone+OTP exclusively or Phone+OTP + optional Email/Password, and whether Admin/Trainer MFA is mandatory in M2.
2. **DEC-02 (Payment Gateway):** Select primary initial adapter (**Razorpay** vs. **Cashfree**) and confirm GST invoicing requirements.
3. **DEC-03 (Music Licensing):** Legal confirmation on In-app Music licensing scope (personal mobile streaming vs. gym floor speaker playback in India).
4. **DEC-04 (Cloud Region & Hosting):** Confirm AWS `ap-south-1` (Mumbai) or equivalent Indian hosting provider for DPDP Act alignment.
5. **DEC-05 (Business Rules):** Finalize membership freeze fee/day limits, guest pass quotas per plan, and refund/cancellation policy text.
