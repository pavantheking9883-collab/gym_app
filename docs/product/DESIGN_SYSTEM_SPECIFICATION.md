# Design System Specification

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review  
**Theme Support:** Light Mode & Dark Mode (CSS Variables + Tailwind CSS + shadcn/ui)

---

## 1. Visual Identity Principles

- **Tone:** Athletic, precise, trustworthy, calm — inspired by commercial fitness products.
- **Restraint:** Avoid excessive gradients, heavy glassmorphism, oversized decorative cards, or distracting animations. Use crisp borders, subtle elevation, and high-contrast typography.

---

## 2. Color Tokens (Semantic CSS Variables)

| Token                   | Light Mode              | Dark Mode | Usage                                        |
| :---------------------- | :---------------------- | :-------- | :------------------------------------------- |
| `--bg-canvas`           | `#F8FAFC`               | `#0B0F17` | App background                               |
| `--bg-surface`          | `#FFFFFF`               | `#131A26` | Cards, tables, sheets                        |
| `--bg-surface-elevated` | `#F1F5F9`               | `#1C2536` | Hover states, nested panels                  |
| `--text-primary`        | `#0F172A`               | `#F8FAFC` | Headings, primary values                     |
| `--text-secondary`      | `#475569`               | `#94A3B8` | Labels, metadata                             |
| `--border-default`      | `#E2E8F0`               | `#263248` | Card & table dividers                        |
| `--brand-primary`       | `#10B981` (Emerald 500) | `#34D399` | Primary CTAs, active tabs, Strength progress |
| `--brand-secondary`     | `#2563EB` (Blue 600)    | `#60A5FA` | Recovery mode, water/sleep accents           |
| `--status-success`      | `#16A34A`               | `#4ADE80` | Check-in valid, paid, goal met               |
| `--status-warning`      | `#D97706`               | `#FBBF24` | Expiring soon, due payment                   |
| `--status-danger`       | `#DC2626`               | `#F87171` | SOS, overdue, error, invalid QR              |
| `--status-info`         | `#0284C7`               | `#38BDF8` | Announcements, tips                          |

---

## 3. Typography

- **Primary Sans (Latin):** `Inter` (weights 400, 500, 600, 700).
- **Telugu Script:** `Noto Sans Telugu` (weights 400, 500, 600, 700), loaded via `next/font/google` with fallback to system Telugu fonts.
- **Numeric / Timers:** `tabular-nums` (`font-variant-numeric: tabular-nums`) mandatory for clocks, rest timers, weights, reps, currency (`₹`), and table columns.
- **Type Scale:**
  - `display`: `28px / 34px` (Mobile Hero KPI / Timer)
  - `h1`: `24px / 32px` (Page Title)
  - `h2`: `20px / 28px` (Section Title)
  - `h3`: `16px / 24px` (Card Title)
  - `body`: `14px / 22px` (Default UI copy; `1.6` line-height for Telugu)
  - `caption`: `12px / 18px` (Metadata, timestamps)

---

## 4. Spacing, Radius & Shadows

- **Spacing Scale (4px base):** `4, 8, 12, 16, 20, 24, 32, 40, 48, 64` px.
- **Border Radius:**
  - `radius-sm`: `6px` (Badges, inputs)
  - `radius-md`: `10px` (Buttons, small cards)
  - `radius-lg`: `14px` (Main cards, dialogs)
  - `radius-full`: `9999px` (Pills, avatars, FABs)
- **Shadows:** Minimal in dark mode (rely on `1px` `--border-default`); subtle `0 1px 3px rgba(15,23,42,0.08)` in light mode for cards, `0 10px 25px rgba(15,23,42,0.12)` for modals/drawers.

---

## 5. Core Component Standards

- **Icons:** `lucide-react` (consistent `1.75px` stroke width; `20px` in nav, `16px` inline).
- **Buttons:** Primary, Secondary, Outline, Ghost, Destructive. Minimum height `44px` on mobile, `36px–40px` on desktop. Always show loading spinner + disabled state on async submit.
- **Inputs:** Explicit visible labels above inputs, inline error messages below, `44px` height on mobile to prevent iOS zoom (`font-size >= 16px` on mobile inputs).
- **Tables (Desktop):** Sticky header, zebra or subtle row hover, right-aligned numeric columns, status badges, row action menu.
- **Dialogs & Drawers:** Bottom Sheet (`Drawer`) on mobile (`< 768px`), centered `Dialog` or right `Sheet` on desktop (`>= 768px`).
- **Cards:** Consistent `16px` padding on mobile, `20px–24px` on desktop; max 3 data points per compact mobile card.
- **Charts (Recharts):** Consistent 2–3 color palette, clean gridlines (`--border-default` at 40% opacity), accessible tooltips, responsive container, localized axis labels.
- **Animations:** `150ms–200ms` ease-out transitions; respect `prefers-reduced-motion: reduce`.
