---
name: JEVA
description: Partner grant reporting for eye-care programs, run on the SEVA palette at Stripe Dashboard calm.
colors:
  plum: "#801a50"
  plum-deep: "#5e1239"
  ground: "#ffffff"
  ink: "#1f1a1d"
  muted-ink: "#6b6166"
  wash: "#f6f3f5"
  plum-wash: "#f6eef2"
  rail: "#fbf9fa"
  rail-active: "#f3ebef"
  hairline: "#e7e1e4"
  rail-hairline: "#ece6e9"
  field-edge: "#d9d1d5"
  error: "#b42318"
  status-submitting-fg: "#5d5458"
  status-submitting-bg: "#f4f1f3"
  status-submitted-fg: "#801a50"
  status-submitted-bg: "#f7e9f0"
  status-review-fg: "#9a4a00"
  status-review-bg: "#fff2e0"
  status-approved-fg: "#17663c"
  status-approved-bg: "#e6f4ec"
  status-changes-fg: "#b93a0e"
  status-changes-bg: "#fff0e9"
  status-rejected-fg: "#a3135f"
  status-rejected-bg: "#fbe9f2"
  chart-submitted: "#7a4a8c"
  chart-review: "#f0a020"
  chart-approved: "#2f8f5b"
  chart-changes: "#e8451a"
  chart-rejected: "#d6338a"
  chart-submitting: "#c9c1c5"
typography:
  wordmark:
    fontFamily: "Geist Variable, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    letterSpacing: "0.18em"
  headline:
    fontFamily: "Geist Variable, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.333
    letterSpacing: "-0.025em"
    fontFeature: "\"cv11\", \"ss01\""
  title:
    fontFamily: "Geist Variable, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
    fontFeature: "\"cv11\", \"ss01\""
  body:
    fontFamily: "Geist Variable, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4286
    fontFeature: "\"cv11\", \"ss01\""
  label:
    fontFamily: "Geist Variable, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.333
    fontFeature: "\"cv11\", \"ss01\""
  code:
    fontFamily: "'Geist Mono Variable', ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.333
    fontFeature: "\"tnum\""
rounded:
  sm: "4.8px"
  md: "6.4px"
  lg: "8px"
  xl: "11.2px"
  full: "9999px"
spacing:
  row-y: "12px"
  panel: "16px"
  gutter: "20px"
  gutter-md: "32px"
  section: "40px"
components:
  button-primary:
    backgroundColor: "{colors.plum}"
    textColor: "{colors.ground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  button-outline:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  button-ghost-hover:
    backgroundColor: "{colors.wash}"
    textColor: "{colors.ink}"
  input:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "4px 10px"
    height: "32px"
  status-badge:
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  nav-item-active:
    backgroundColor: "{colors.rail-active}"
    textColor: "{colors.plum-deep}"
    rounded: "{rounded.md}"
    padding: "6px 10px"
  nav-rail:
    backgroundColor: "{colors.rail}"
    width: "232px"
  data-panel:
    backgroundColor: "{colors.ground}"
    rounded: "{rounded.lg}"
    padding: "{spacing.panel}"
  count-chip-active:
    backgroundColor: "{colors.plum-wash}"
    textColor: "{colors.plum-deep}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "0 6px"
---

# Design System: JEVA

## Overview

**Creative North Star: "The Status Ledger"**

JEVA is a calm, data-honest admin tool in which a report's status is always the clearest thing on screen. It follows the category standard (the left-rail admin app) and holds it to the Stripe Dashboard bar: white ground, hairline borders, dense but readable tables, detail pages with a sticky side panel. The brand comes from the pinned SEVA palette alone. Plum carries identity and primary action, and every other hue in the system belongs to a report status. Neutrals are tinted very slightly toward plum, so the greys feel warm instead of the blue-grey of generic SaaS.

The system rejects decoration. There is no hero imagery, no gradients, no illustration and no logo. The wordmark is plain letterspaced type, so JEVA can never be mistaken for an official SEVA product (`src/components/jeva-mark.tsx`). Depth comes from 1px borders and pale tonal washes. The only drop shadows are on floating menus.

Status is encoded three ways everywhere: colour, a fixed Lucide icon and, for drafts, a dashed outline (`src/components/status-badge.tsx`). It always uses the same words, taken from the `status` and `event` keys in `src/i18n/locales/`.

**Key Characteristics:**
- White ground with plum-tinted neutrals and 1px hairlines (#e7e1e4).
- Plum (#801a50) for the wordmark, primary buttons, focus rings, active tabs and links.
- One colour family per status, split into text/icon tokens (`--status-*-fg/bg`) and chart fills (`--chart-*`).
- Geist Variable at a compact 12/14/16/20/24px ramp with tabular numerals on every figure.
- 8px radius on controls and panels, and pill shapes only for status and counts.
- Every chart carries visible counts plus a table or list, and never relies on colour alone.

## Colors

A white, plum-warmed workspace in which colour is reserved for brand action and report status.

### Primary
- **SEVA Plum** (#801a50): the primary button fill, wordmark, active tab underline, text links, focus ring (`--ring`), caret, radio accent and the Submitted badge text. It is pinned by PRODUCT.md and set in `src/index.css` as `--seva-plum` and `--primary`.
- **Deep Plum** (#5e1239): text on plum washes, such as the active nav item, the active tab count chip and menu focus (`--accent-foreground`, `--sidebar-accent-foreground`).

### Neutral
- **Ground** (#ffffff): page, card and popover backgrounds. The login page also sits on white.
- **Ink** (#1f1a1d): all primary text.
- **Muted Ink** (#6b6166): secondary text, descriptions, metadata, table headers and inactive nav.
- **Wash** (#f6f3f5): `--muted`/`--secondary`. Used for table header rows (at 50%), row hover, skeletons and the history-bar track.
- **Plum Wash** (#f6eef2): `--accent`. Used for the selected decision option, menu focus and active count chips.
- **Rail** (#fbf9fa) and **Rail Active** (#f3ebef): the left navigation background and its active item.
- **Hairline** (#e7e1e4), **Rail Hairline** (#ece6e9) and **Field Edge** (#d9d1d5): the borders on panels, the rail and inputs.
- **Error** (#b42318): `--destructive`. Used for load-error panels (border at 30%, fill at 5%), the "(required)" marker and the delete-file hover state.

### Status (text and icons)
Each status has a foreground of at least 4.5:1 on its own pale background. Badges, callouts and inline warnings read these tokens as `var(--status-${token}-fg|bg)` via `STATUS_TOKEN[status]`.
- **Submitting / Draft** (#5d5458 on #f4f1f3): grey with a dashed border.
- **Submitted** (#801a50 on #f7e9f0): plum.
- **Under review** (#9a4a00 on #fff2e0): deep amber.
- **Changes requested** (#b93a0e on #fff0e9): sunrise orange, darkened for text.
- **Approved** (#17663c on #e6f4ec): green, chosen for legibility outside the SEVA family.
- **Rejected** (#a3135f on #fbe9f2): magenta.

### Status (chart fills)
These are read only through `STATUS_FILL` in `src/lib/status.ts`. The history duration bars use them. The set was validated with the dataviz palette validator in the order submitted, under_review, approved, changes_requested, rejected (CVD ΔE ≥ 10.1, normal-vision ΔE ≥ 15).
- **Submitted fill** (#7a4a8c): a deeper violet-plum, so Rejected can keep SEVA magenta.
- **Review fill** (#f0a020): amber, under 3:1 on white.
- **Approved fill** (#2f8f5b), **Changes fill** (#e8451a, SEVA sunrise), **Rejected fill** (#d6338a).
- **Draft fill** (#c9c1c5): neutral.

### Named Rules
**The Status Owns Colour Rule.** Apart from plum for brand and action, and red for errors, every hue on screen means a report status. Audit test: any coloured element that is not plum, error red or a `--status-*`/`--chart-*` token is drift.

**The Two-Token Rule.** Text and icons use `--status-*-fg`. Filled marks use `STATUS_FILL`. Never set text in a chart fill, because amber and magenta fills fail contrast as text.

**The Attention Orange Rule.** The changes-requested orange (#b93a0e as text) also marks anything that needs the partner's action: a missing document, the "changes requested" note in a table row, and any queue wait of seven days or more.

## Typography

**UI Font:** Geist Variable (`@fontsource-variable/geist`) with a sans-serif fallback and the `cv11` and `ss01` features applied on `body`. It is a neutral, precise grotesk that keeps tables dense without feeling cramped.
**Mono:** Geist Mono Variable (`@fontsource-variable/geist-mono`, mapped to `--font-mono`). It is used only for report codes such as HSC-26Q3 for one-time passwords in the account-created dialog, and for the SQL shown as evidence in the Agent.

### Hierarchy
- **Figure** (600, 36px, tracking −0.025em): the one headline number in each dashboard section.
- **Wordmark** (600, 24px on login and 18px in the rail, 0.18em tracking, plum): "JEVA" in plain letters. It is the only tracked-out text in the system.
- **Headline** (600, 20px rising to 24px from md, tracking −0.025em, `text-balance`): the page title in `PageHeader`, with one per screen.
- **Title** (600, 16px): section headings such as Compliance, Documents and History, each followed by a 14px muted description.
- **Panel title** (600, 14px): headings in the side panel and document cards.
- **Body** (400–500, 14px): table cells, list rows, nav items, buttons and callout copy. Comments use `leading-relaxed`.
- **Label** (500, 12px): badges, metadata lines, count chips and helper text.

**The Tabular Figures Rule.** Every count, period, duration and code gets the `.tabular` class (`font-variant-numeric: tabular-nums`), so numbers align in columns and do not jitter when they change.

**The Sentence Case Rule.** Headings, buttons and labels are sentence case ("Send for review", "Or try a demo role"). There is no uppercase eyebrow text anywhere in the app.

## Layout

- **Shell** (`src/components/app-shell.tsx`): a 232px left rail (sticky, full height) beside a fluid main column from md (768px). Below md the rail collapses to a top bar with horizontally scrolling nav.
- **Page gutters**: 20px on mobile and 32px from md. `PageHeader` uses 24px top padding (32px from md), 20px bottom padding and a hairline under it.
- **Detail pages**: a main column plus a 340px sticky side panel from lg (`src/routes/report-detail.tsx`).
- **Dashboard** (`src/routes/dashboard.tsx`): stacked sections, each a title, the question it answers and one panel. From lg the panel splits at a hairline into a 280px figure column and the chart that explains it; below lg they stack.
- **Rhythm**: 40px between dashboard sections, 32px between detail sections, 16px inside panels, 12px × 16px list rows and 10px × 16px table header cells.
- **Login**: a centred 420px column on white with 48px vertical padding (80px from md). The independence note is pinned to the foot.
- **Breakpoints**: Tailwind defaults (sm 640, md 768, lg 1024, xl 1280).

## Elevation & Depth

The surfaces are flat. Hierarchy comes from 1px hairlines and pale washes, not shadows. Cards and dialogs use a 1px ring at 10% of ink in place of a shadow.

**Shadow Vocabulary**
- `shadow-md` (0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)): select menus and dropdown content.
- `shadow-lg` (0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)): dropdown sub-menus.

**The Floating-Only Shadow Rule.** A shadow means the element floats above the page (menus, selects). Panels, cards, tables and callouts are never shadowed.

## Shapes

- `--radius` is 0.5rem. Buttons, inputs, selects, panels, tables, callouts and demo-role buttons use **8px**. Nav items, menu items and decision options use **6.4px**. The shadcn Card (login, password forms) and Dialog keep **11.2px**.
- **Pills** (fully rounded) are only for status badges, tab count chips, avatars, the history duration bar and status dots.
- **The Dashed Means Draft Rule.** A dashed outline only ever means "not yet done": the Submitting badge and unmet checklist items in the submit panel.
- Chart bars are square at the baseline with a 4.8px radius at the data end.

## Components

### Buttons
Quiet and compact (`src/components/ui/button.tsx`).
- **Primary**: plum fill, white 14px/500 text, 32px tall (28px for sm and 36px for lg), 8px radius. Hover goes to plum at 80%. Active nudges down 1px. Disabled is 50% opacity. While a mutation is pending it shows a spinning `Loader2`. The side panel's single action is full width.
- **Outline**: white with a hairline border and a wash on hover. Used for secondary actions and retry.
- **Ghost**: transparent with a wash on hover. Used for icon buttons (32px square) such as download, delete and sign out.
- **Link**: plum text, underlined on hover.
- **Focus** (all buttons): the border turns plum with a 3px plum ring at 50%.

### Inputs
32px tall with a 1px Field Edge border and an 8px radius. Text is 16px on mobile and 14px from md. Focus gives a plum border and a 3px ring at 50%. Invalid (`aria-invalid`) gives an error border and a 3px error ring at 20%. Search fields lead with a 16px muted icon.

### Status Badge (signature)
A pill with 2px × 10px padding and 12px/500 text. It has a 14px Lucide icon (CircleDashed, Send, Eye, MessageSquareWarning, CircleCheck, CircleX), status fg text on status bg, and a border mixing the fg at 28%. Drafts are dashed. `StatusDot` is the 10px dot form.

### Navigation
- **Rail items**: 14px/500 muted text with a 16px icon, 6px × 10px padding and a 6.4px radius. Hover and active use Rail Active with Deep Plum text.
- **Underline tabs** (`src/routes/reports.tsx`): 14px/500 muted text with a 2px plum bottom border when selected. Each tab carries a pill count chip (wash when idle, plum wash when active). The tabs sit on the page header's bottom hairline.

### Data panels and tables
These are bordered 8px containers with no shadow. Table headers sit on a 50% wash in muted 14px/500 text. Rows are divided by hairlines and hover to a 50% wash. Sortable headers (`src/routes/reports.tsx`) are ghost buttons with a 14px icon: muted up-and-down chevrons when idle, and ink text with a plum arrow on the sorted column. Filters in use turn plum wash with a plum border. Ones that take several values are checkbox menus that stay open while ticking, list what was already ticked first, and read "3 partners" when closed. Long tables end in a strip with the rows showing on the left and page buttons on the right (`src/components/table-pagination.tsx`), the current page on plum wash. A focused row link shows a 2px inset plum outline. Empty states are one centred muted sentence that says what happens next. Error states are an error-tinted panel with a bold "Couldn't load…" line, the message and an outline Retry button.

### Next-step callout
This is a bordered 8px panel at the top of the detail side panel (`report-detail.tsx`). When the partner must act, or a decision comment exists, it takes the status bg with its border mixing the status fg at 25%. It states the next step from the `partnerNext`/`staffNext` strings for that status, then quotes the reviewer's comment with attribution.

### Decision panel
This is a radio list of bordered 6.4px options with a label and a hint. The selected option gets a plum border and a plum-wash fill. Nothing is pre-selected. When the decision needs a comment the textarea is marked "(required)" in error red, and the submit button stays disabled until a decision is chosen and any required comment is entered.

### Charts
- **Ranked bars**: 20px bars on a shared scale, longest first, with the label on the left and the count at the tip. The top bar is plum with a bolder label; the rest are neutral `--chart-5`, because these bars are not statuses.
- **Histogram**: one column per day with 2px gaps, the count above and the day below. Columns are at least 24px wide and scroll sideways when they don't fit. The median day is plum.
- **History durations**: 6px pill bars on a wash track, with duration text beside them.

## Do's and Don'ts

### Do:
- **Do** take status words from the `status` and `event` keys in `src/i18n/locales/`, the same everywhere.
- **Do** pair every status colour with its icon, and pair drafts with a dashed border.
- **Do** use `--status-*-fg` for status text and icons, and `STATUS_FILL` (`--chart-*`) for bars and swatches.
- **Do** show counts next to every chart mark, and back every chart with a table or list.
- **Do** put `.tabular` on every number.
- **Do** keep primary actions plum (#801a50), with one per panel.
- **Do** separate surfaces with 1px hairlines (#e7e1e4) and pale washes.
- **Do** keep the independence line "Not an official SEVA tool" on the login page.

### Don't:
- **Don't** use SEVA's logo, marks, Gotham or official copy. The wordmark stays plain letterspaced text.
- **Don't** introduce hues outside plum, error red and the status families.
- **Don't** set text in a chart fill, especially amber #f0a020 or magenta #d6338a.
- **Don't** shadow panels, cards or tables. Shadows are for floating menus only.
- **Don't** pre-select a review decision.
- **Don't** add uppercase kickers, eyebrows, gradients or decorative illustration.
- **Don't** use unicode glyphs as icons. Use Lucide SVGs, sized 14 to 16px.
