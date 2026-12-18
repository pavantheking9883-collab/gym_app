# Responsive UI/UX Specification

## Mobile-First, Desktop-Next Architecture

**Document Status:** Stage 0 — Draft for Review

---

## 1. Core Philosophy

- **Mobile-First for Members:** Designed natively for `360px–430px` portrait touchscreens with thumb-zone ergonomics, bottom navigation, safe-area insets (`env(safe-area-inset-*)`), and zero horizontal overflow.
- **Desktop-Next for Operations:** Admin Dashboard and Trainer Portal are designed natively for `1280px+` widescreen productivity (persistent sidebar, multi-column grids, dense filterable data tables, keyboard shortcuts, split-pane builders) — **never** enlarged mobile cards.
- **Tablet (`768px–1279px`):** Adaptive bridge with collapsible rail navigation and two-column layouts.

---

## 2. Breakpoint Strategy

| Token       | Width             | Target Devices                      | Layout Pattern                                                              |
| :---------- | :---------------- | :---------------------------------- | :-------------------------------------------------------------------------- |
| `xs` / Base | `360px – 430px`   | Mobile phones (portrait)            | Single column, bottom tab bar (5 items), full-screen modals for workouts/QR |
| `sm`        | `640px`           | Large phones / small landscape      | Single/2-col compact cards                                                  |
| `md`        | `768px – 1023px`  | Tablets (portrait)                  | Collapsible nav rail, 2-column grid, side-by-side workout & timer           |
| `lg`        | `1024px – 1279px` | Tablets (landscape) / small laptops | Persistent slim sidebar, 2–3 column dashboards                              |
| `xl`        | `1280px – 1535px` | Standard desktops                   | Full sidebar (240px), top bar (64px), multi-column analytics, wide tables   |
| `2xl`       | `1536px+`         | Large monitors                      | Max-width container (`1440px` content cap) with balanced whitespace         |

---

## 3. Member PWA Navigation & Information Architecture

### 3.1 Primary Bottom Navigation (5 Tabs)

1. **Home** — Greeting, Quick QR Check-in button (prominent), Today's Workout card, Membership & Next Payment pill, Streak & Daily Snapshot (Water, Sleep, Weight), Trainer Announcements.
2. **Workout** — Mode switcher (**Strength Mode** / **Recovery Mode**), Active Program, Exercise Library, Equipment QR Scanner shortcut, Workout History.
3. **Nutrition** — Daily calorie/macro rings, Meal slots (Breakfast, Lunch, Snacks, Dinner), Indian/Telugu food search & log, Trainer Diet Plan.
4. **Trackers** — Unified grid of all 16 trackers, quick-log drawers, Daily/Weekly/Monthly trend charts, Personal Goals.
5. **Profile** — Digital Membership Card, Payments & Renewal, Freeze/Guest Passes, PDF Reports, Localization (`English` / `తెలుగు`), Theme (Dark/Light), Notification Preferences, SOS/Emergency Contacts.

### 3.2 Contextual Navigation

- **Top Header Utilities:** Notifications bell, Messages (Trainer Chat), Clock/Timers quick-access, Music mini-player/drawer.
- **Floating / Prominent Action:** Quick QR Scan button on Home (and accessible from Workout for Equipment QR Guide).
- **Full-Screen Focus Views:** Active Workout Player (Strength/Recovery), QR Scanner Camera View, SOS Confirmation & First-Aid View.

---

## 4. Trainer Portal Information Architecture (Desktop & Tablet)

- **Persistent Sidebar:**
  - Dashboard (Today's sessions, pending workout reviews, unread messages)
  - My Members (Assigned members only — searchable, filterable)
  - Workout Builder (Strength & Recovery templates, exercise & video assignment, sets/reps/rest)
  - Diet Builder (Meal templates, Indian/Telugu food picker, macro targets)
  - Schedule & Appointments
  - Messages (Real-time trainer-member chat)
  - Announcements
- **Split-Pane Workflows:** Member list on left + Member profile/measurements/workout compliance on right; Workout builder with exercise library drawer on left + day/muscle-group canvas on right.

---

## 5. Admin Dashboard Information Architecture (Desktop-First)

- **Persistent Sidebar (Grouped):**
  - _Overview:_ Gym KPIs, Revenue & Attendance Summary
  - _People:_ Members, Registration, Trainers & Staff, Staff Attendance, Leads & Free Trials
  - _Operations:_ QR Attendance & Corrections, Membership Plans, Freeze Approvals, Guest Passes, Emergency Incidents
  - _Finance:_ Payments, Reconciliation, Outstanding Dues, Revenue Reports, Expenses, Offers & Coupons, Referrals
  - _Content:_ Exercise & Video Library, Diet Templates, Music Catalogue, Announcements & Notifications
  - _System:_ Feedback & Complaints, Gym Settings, Roles & Permissions, Audit Logs
- **Table UX:** Server-side pagination, multi-facet filters, column sorting, CSV/PDF export, bulk actions (e.g., renewal reminders), keyboard navigation (`/` to search, `Esc` to close drawers).

---

## 6. UI States & Accessibility Standards

- **Mandatory States for Every Screen:**
  1. **Loading:** Skeleton loaders matching card/table geometry (no generic full-page spinners).
  2. **Empty:** Clear illustration/icon, concise explanation in `en`/`te`, primary CTA.
  3. **Success:** Non-blocking toast or inline confirmation; haptic-friendly feedback on mobile.
  4. **Error:** Actionable message with retry button and offline indicator when network is unavailable.
- **Accessibility (WCAG 2.1 AA):**
  - Minimum contrast `4.5:1` for body text, `3:1` for large text/UI components.
  - Minimum `44x44px` touch targets (`48x48px` preferred for primary workout/QR controls).
  - Visible focus rings (`2px solid`) for keyboard users on desktop.
  - Telugu script (`Noto Sans Telugu`) tested for line-height (`1.5–1.6`) to prevent diacritic clipping.
