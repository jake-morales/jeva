---
version: 1
slug: "src-routes-login-tsx"
primary_target: "src/routes/login.tsx"
related_targets: ["src/App.tsx"]
---

# Surface: JEVA app shell, starting with sign-in + demo role picker

Scope: login (`src/routes/login.tsx`) first, then the shared app shell, partner reports, review, dashboard and admin accounts in the same system.
Mode: operate. Audience and job: see PRODUCT.md (partners, staff, admins; everyone daily).
Constraints: SEVA palette pinned; category-standard layout chosen; quality bar Stripe Dashboard; no SEVA logo or Gotham; demo affordance limited to the login role buttons.

## Direction contract

THESIS: JEVA is a calm, data-honest admin tool where status is always the clearest thing on screen. It refuses the generic blue-SaaS look by running the whole system on SEVA's plum and sunrise-orange palette, and refuses decoration of any kind.

OWN-WORLD: White ground, neutral greys tinted slightly toward plum. Plum (#801a50) is the brand and primary-action colour; sunrise orange (#f05422) is reserved for "needs attention" (changes requested, unread changes). Status colours map to the SEVA family: amber under review, plum submitted, green-leaning approved for legibility, magenta rejected, grey dashed draft. Geist for UI, Geist Mono only for figures and codes. 8px radius, 1px borders, one soft offset shadow for raised menus only.

STORY: Visitors land on sign-in, understand in one line what JEVA is, and either sign in or press one of two demo roles (Partner, Staff). They land straight in their seat: partners on their reports, staff on the live dashboard. Admin is not a one-click role, because it can create accounts; its sign-in is shared on request.

FIRST VIEWPORT: Centered 420px card on a white page. JEVA wordmark in plum above it, a one-line description, email and password fields, a full-width plum "Sign in" button and a "Forgot password?" link. Below the card, "Try a demo role" with two equal outlined rows (Partner, Staff), each with the person and what they can do, and a note that admin access is shared on request. The independence note sits small at the foot.

FORM: canon (the category standard, chosen on round 3 over the dealt directions); seed:5a6e73a3cd2bf801.

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
