# DEC-M2-01: Final Payment Gateway Evaluation — Razorpay vs Cashfree

**Evaluation Date:** 2026-12-16  
**Decision Status:** **`DEC-M2-01 — PENDING — AWAITING EXPLICIT OWNER PROVIDER SELECTION`**  
**Selected Provider:** `PENDING OWNER CONFIRMATION`  
**Recommendation Status:** **Provisional** (pending unregistered-GST KYC confirmation & written commercial fee schedule)  
**Scope:** Documentation Only (`NO IMPLEMENTATION AUTHORIZED`)

---

## 1. Payment Methods & Technical Capabilities Comparison

| Criterion                        | Razorpay                                                                                                                        | Cashfree Payments                                                                                                    |
| :------------------------------- | :------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------- |
| **UPI Intent, QR & Collect**     | UPI Intent/QR, Collect (subject to NPCI/merchant rules), RuPay Credit Card on UPI                                               | UPI Intent/QR, Collect (subject to NPCI/merchant rules)                                                              |
| **Cards, NB, Wallets, Links**    | Visa/MC/RuPay/Amex, NetBanking, Wallets, Payment Links                                                                          | Visa/MC/RuPay/Amex, NetBanking (65+ banks), Wallets, Payment Links                                                   |
| **Order & Hosted Checkout**      | `POST /v1/orders` (server-bound amount/receipt) + Checkout JS SDK                                                               | `POST /pg/orders` (`x-api-version: 2023-08-01`) + Hosted/JS SDK (`mode`)                                             |
| **Webhook Signature & Raw Body** | `X-Razorpay-Signature` (hex HMAC-SHA256 of **raw request body**)                                                                | `x-webhook-signature` + `x-webhook-timestamp` (Base64 HMAC-SHA256 of `timestamp + rawBody`)                          |
| **Retries, Idempotency & Dedup** | Exponential retries (24h); `receipt` uniqueness on Orders, `X-Payout-Idempotency` on Payouts; requires DB dedup for PG webhooks | Retries with backoff; explicit `x-idempotency-key` (UUID) on POST endpoints (`v2023-08-01`); DB dedup still enforced |
| **Payment Status & Refund APIs** | Payments/Orders fetch API; full/partial Refunds API (`refund.created`/`processed` webhooks)                                     | Order/Payment fetch API; Create Refund API (up to 6 months) + Refund Webhooks                                        |
| **Sandbox & Node/TS Support**    | Full Test Mode (`rzp_test_*`); official Node SDK + REST                                                                         | Production-identical Sandbox (`mode: "sandbox"`); official Node/TS SDK + versioned REST                              |

---

## 2. Operational & Unregistered-GST Eligibility (`DEC-M2-04`)

| Criterion                          | Razorpay                                                                                                                  | Cashfree Payments                                                                                                                                                        |
| :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unregistered-GST Onboarding**    | **Permitted** via _Individual / Unregistered Business_ or _Sole Proprietorship without GSTIN_                             | **Permitted** (GSTIN not mandatory); may levy a nominal one-time non-GST verification fee (e.g., ~₹199)                                                                  |
| **Accepted Alternative Docs**      | Owner PAN, Aadhaar/CKYC/DigiLocker, matching bank account (penny-drop), live website/app link; optional Udyam/Shop & Est. | Owner PAN, Aadhaar/DigiLocker/CKYC, matching bank account, live website/app with Terms/Privacy/Contact/Refund policies; prefers Udyam/Shop & Est./ITR for Proprietorship |
| **Category & Settlement Limits**   | Fitness/gym storefront review required; standard settlement cycles apply after KYC                                        | Storefront & policy pages mandatory; non-GST onboarding may carry initial review/caps                                                                                    |
| **Settlement, Refunds & Disputes** | Normal refunds 5–7 working days; Instant Refunds subject to eligibility; Disputes API/Dashboard (7-day window)            | Refunds 7–10 business days; `GET /pg/orders/{id}/settlements` & `POST /pg/settlement/recon`; Disputes API + webhooks                                                     |

_Note:_ Both providers require **written onboarding/KYC confirmation** for an unregistered-GST gym before production activation.

---

## 3. Pricing Verification (Official Terms — Requires Written Confirmation)

| Fee Component                              | Razorpay (Published Standard)                                                                                       | Cashfree (Published Standard)                                                                                                                |
| :----------------------------------------- | :------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------- |
| **Setup / AMC**                            | ₹0 setup / ₹0 AMC                                                                                                   | ₹0 setup / ₹0 AMC _(possible ~₹199 non-GST verification fee)_                                                                                |
| **Standard Domestic Cards / NB / Wallets** | **2.00% + 18% GST on fee**                                                                                          | **~1.95%–2.00% + 18% GST on fee**                                                                                                            |
| **UPI Pricing**                            | **2.00% + 18% GST on fee** (standard plan); RuPay Credit on UPI `2.15% + GST`                                       | Subject to statutory/plan terms (promotional 0% slabs may apply up to GMV cap; **do not assume permanently free without written rate card**) |
| **Promotional Offers**                     | Periodic 0% introductory/startup slabs (time/GMV capped, not permanent)                                             | Periodic 0% new-merchant GMV slabs (capped, not permanent)                                                                                   |
| **Refund Charges**                         | Normal refunds: ₹0 (original fee retained); Instant Refunds: tiered fee (`~₹7.99–₹14.99 + GST`)                     | Standard refunds per merchant agreement (original TDR typically non-refundable; confirm flat fee if any)                                     |
| **GST on Provider Fees**                   | **18% GST** charged by gateway on its platform fee (applicable regardless of gym's `DEC-M2-04` unregistered status) | **18% GST** charged by gateway on its platform fee                                                                                           |

---

## 4. Weighted Comparison & Provisional Recommendation

| Criterion                                    |  Weight  | Razorpay (Score /10) | Razorpay Weighted | Cashfree (Score /10) | Cashfree Weighted | Rationale                                                                                                                                                       |
| :------------------------------------------- | :------: | :------------------: | :---------------: | :------------------: | :---------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Merchant Onboarding Feasibility**          |   25%    |         8.5          |     **2.125**     |         7.5          |     **1.875**     | Razorpay has a well-documented Individual/Unregistered route without requiring Udyam/Shop & Est.; Cashfree prefers alternate business proof for Proprietorships |
| **Technical Reliability & Webhook Security** |   25%    |         8.5          |     **2.125**     |         9.0          |     **2.250**     | Cashfree offers explicit `x-idempotency-key` + timestamped webhook signatures; Razorpay relies on `receipt` + raw HMAC                                          |
| **Payment Method Coverage**                  |   15%    |         9.0          |     **1.350**     |         8.5          |     **1.275**     | Both cover UPI/Cards/NB/Wallets/Links; Razorpay includes RuPay Credit on UPI explicitly                                                                         |
| **Pricing Transparency**                     |   15%    |         8.5          |     **1.275**     |         7.5          |     **1.125**     | Razorpay publishes flat 2% standard clearly (including UPI); Cashfree UPI terms vary by plan/promo                                                              |
| **Refund & Reconciliation**                  |   10%    |         8.5          |     **0.850**     |         8.5          |     **0.850**     | Both provide strong APIs, webhooks, and recon endpoints                                                                                                         |
| **Support & Operational Suitability**        |   10%    |         8.0          |     **0.800**     |         8.0          |     **0.800**     | Comparable Indian SMB support & dashboards                                                                                                                      |
| **TOTAL WEIGHTED SCORE**                     | **100%** |          —           |     **8.525**     |          —           |     **8.175**     | **Provisional Edge: Razorpay**                                                                                                                                  |

> **Provisional Recommendation:** **Razorpay (8.525 vs 8.175)** is provisionally recommended for initial onboarding feasibility (unregistered-GST route) and published pricing clarity, while **Cashfree** remains a strong technical alternative (`x-idempotency-key`). **This recommendation is provisional** until the owner confirms unregistered-GST KYC eligibility and obtains a written commercial rate card.

---

## 5. `PaymentProvider` Architecture & Manual UPI Independence

- **Contracts (`apps/api/src/integrations/payment/`):**
  - `createOrder(internalOrderId, amountPaise, currency, metadata, idempotencyKey)` -> returns `{ providerOrderId, checkoutPayload }`.
  - `verifyPayment(providerOrderId, providerPaymentId, signaturePayload)` -> server-side status + signature check.
  - `normalizeWebhook(rawBody, headers)` -> verifies raw-body HMAC signature and maps to canonical `{ eventId, eventType, providerOrderId, providerPaymentId, amountPaise, status }`.
  - `initiateRefund(providerPaymentId, amountPaise, idempotencyKey)` -> returns `{ providerRefundId, status }`.
- **Adapter Boundary & ID Mapping:** `RazorpayPaymentProvider` and `CashfreePaymentProvider` keep all SDK types internal; `payment_orders` and `payment_transactions` store internal UUIDv7 IDs alongside `provider` and `provider_reference_id`.
- **Manual UPI Independence:** `MANUAL_UPI` (`M2_MANUAL_UPI_PAYMENT_AND_ADMIN_VERIFICATION.md`) operates independently on the shared payment ledger and never depends on Razorpay or Cashfree.

---

## 6. Official References (Evaluated 2026-12-16)

- Razorpay: `https://razorpay.com/pricing/`, `https://razorpay.com/docs/payments/`, `https://razorpay.com/docs/webhooks/`, `https://razorpay.com/docs/payments/dashboard/account-settings/kyc/`
- Cashfree: `https://www.cashfree.com/pricing/`, `https://www.cashfree.com/docs/payments/online/`, `https://www.cashfree.com/docs/api-reference/payments/latest/orders/create`
