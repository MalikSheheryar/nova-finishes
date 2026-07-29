# NOVA Kitchens — Next.js build

Premium kitchen spraying specialists, Brighton. This is the Figma Make design
(`Luxury_Kitchen_Website_Design.zip`) ported to **Next.js 16 / App Router** with
the client's own photography wired in.

The design is reproduced exactly. Not "closely" — there is an automated test
(`npm run verify`) that proves the page source reduces to the original export
with only 41 documented changes, and that every colour, font size, spacing
value, transition and SVG path is accounted for.

**Revision 2:** the hero slider now runs **8 slides instead of 5**, at client
request, to show the full colour range. That is the one intentional departure
from the original layout — see `E1` below.

**Revision 5:** two layout corrections, whitelisted as `H1`–`H3` in
`reference/changes-extra.json`:

- **Hero tagline (`H1`, `H2`).** "Premium Kitchen Spraying Specialists" was
  `position: absolute; top: 158px` while the headline block was centred in the
  full viewport, so on any short or wide window the serif ran straight through
  it. The hero is now a flex column and the tagline sits in flow, so the two can
  no longer overlap at any size. On a tall desktop it lands within ~14px of its
  original position.
- **Process steps (`H3`).** The five day-by-day cards kept the original grid,
  dividers and icons; only the spacing rhythm and text sizes changed. Body copy
  went 11px/32% → 12px/42% opacity, titles 13px → 14px, and the flat `gap: 14px`
  was replaced with real hierarchy (20px under the icon, 10px under the day
  label). The copy was close to unreadable at the original values.

---

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000
```

```bash
npm run build && npm start   # production
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run verify` | **Design-parity test against the reference export** |
| `npm run verify:live` | Parity test + checks a running server on :3000 |
| `npm test` | typecheck + lint + verify |

---

## Quote form — how it works

The form POSTs to `src/app/api/quote/route.ts`, which sends **two** emails via
[Resend](https://resend.com):

1. **Notification to the business** — full breakdown of components, quantities,
   finish, colour, preferred survey date and the indicative estimate, with the
   customer's photo attached. `Reply-To` is set to the customer, so hitting
   reply in Gmail goes straight to them.
2. **Confirmation to the customer** — branded acknowledgement with their
   estimate.

### Setup (about 15 minutes, free)

1. Create an account at **resend.com** — free tier is 3,000 emails/month,
   100/day. No card required.
2. **Domains → Add Domain** → enter `novafinishes.co.uk`. Resend gives you three
   records to add in Squarespace DNS. **Read the SPF warning below first.**
3. **API Keys → Create** → copy it (shown once).
4. In Vercel → Settings → Environment Variables, add all three from
   `.env.example`, scoped to Production.
5. **Redeploy.** Env vars only apply at build time.

### ⚠️ SPF: do not add a second root record

This domain already has `v=spf1 include:_spf.google.com ~all` on `@` for Google
Workspace. **A domain may only have one SPF record on a given host** — adding a
second silently breaks email authentication for everything, including the
client's Google Workspace mail.

Resend defaults to a **subdomain** (`send.novafinishes.co.uk`), which carries its
own SPF and leaves the root record untouched. Keep that default. If Resend ever
offers you a root-level SPF, merge the includes into the existing record instead
of adding a new one:

```
v=spf1 include:_spf.google.com include:amazonses.com ~all
```

Because sending is from the subdomain, `QUOTE_FROM_EMAIL` must use it — e.g.
`quotes@send.novafinishes.co.uk`. `QUOTE_TO_EMAIL` can be any address.

### Getting notified

The notification email *is* the alert. To make it feel instant:

- **Gmail mobile** — set the NOVA inbox to notify for all mail, or add a filter
  on subject `New quote enquiry` with a label and high-priority notification.
- **Free push alternative** — a Telegram bot: create one via `@BotFather`, then
  add a `fetch` to `https://api.telegram.org/bot<TOKEN>/sendMessage` in the route
  handler after the Resend call. Free, unlimited, instant.
- **SMS** costs money (Twilio ~4p/message) and isn't worth it while email works.

### Failure behaviour

- Missing/invalid name, email or phone → `400`, message shown in the form.
- Resend rejects or is down → `502`, the customer sees an error and the form
  stays filled in so they can retry. **The enquiry is not silently lost.**
- Customer confirmation failing does *not* fail the request — the business
  notification is what matters.
- A `company` honeypot is checked server-side and silently discards the
  submission. Note there is currently **no hidden `company` input in the form** —
  the client always posts `company: ""` — so this only catches bots that hit the
  API directly and guess the field. Adding a visually-hidden input to the form
  would make it effective against page-scraping bots.

Photos are downscaled to 1600px and re-encoded as JPEG in the browser before
upload (`compressPhoto` in `App.tsx`), keeping the request under Vercel's 4.5 MB
body limit. Phone photos land around 200–500 KB.

### Alternative: no new account

If the client would rather not sign up for Resend, `nodemailer` can relay through
their existing Google Workspace SMTP (`smtp.gmail.com:465`) using an App
Password. Free, no DNS changes, 500 sends/day. Trade-offs: requires 2FA plus an
App Password on the account, and SMTP from serverless is slower and less
reliable than an HTTP API. Resend is the better default.

---

## Inside Edge Refinement — step 10 (revision 6)

The 10th and final sub-step of the Kitchen walkthrough, sitting after all nine
component steps and before Finish. Offers a 20% upgrade to spray the visible
front rims of cabinet openings. Registered as `S1`–`S8` in
`reference/changes-extra.json`.

**Structure.** `GUIDE_STEPS` deliberately stays at 9 entries — they drive
`Kitchen3D`, the quantity stepper and the estimate line items, and a fake 10th
component would have polluted all three. Instead `guideStep` is allowed to reach
`GUIDE_STEPS.length`, and `isEdgeStep` swaps the body. The top-level `StepLabel`
("Kitchen / Finish / Colour / Estimate") is untouched.

**Pricing.** `(wall_door + base_door + larder + glass) × 20%`, rounded to the
pound. Drawer fronts, end panels, kickboards, cornice and pelmet are excluded —
no exposed opening sits behind them. Verified against the client's own worked
example: his £2,000 of eligible doors → £400. Both `App.tsx` and
`api/quote/route.ts` define `EDGE_ELIGIBLE` / `EDGE_RATE`; they must stay in step
(the existing `PRICES` duplication has the same constraint).

### ⚠️ Two things for the client to confirm

1. **VAT on the upgrade.** Every other line in the estimate is
   `qty × price × 1.2`. The brief's formula applies the 20% to the **ex-VAT**
   door subtotal, so the upgrade alone carries no VAT. It is implemented exactly
   as specified, but the numbers differ: on a typical kitchen (10 wall, 12 base,
   4 tall, 2 glass, 8 drawers) the upgrade shows **+£292**, where charging it
   consistently with everything else would be **+£350** — about £58 under per
   kitchen, and more on larger jobs. It is labelled "estimate only · inc. VAT"
   and confirmed after survey, so nothing is mis-invoiced, but the quoted figure
   is low. One-line fix if he wants consistency: multiply `edgeCostFor` by `1.2`
   (and the same expression in `route.ts`).
2. **Copy deviation.** The client wrote "sprayed to match your **chosen**
   colour", but also placed this screen *before* the colour step — nothing is
   chosen yet. Changed to "your kitchen colour".

### Decisions taken where the brief was open

- **Neither option preselected.** `insideEdges` starts `null` and `Continue` is
  disabled with a "Choose an option to continue" prompt. The strictest reading of
  "do not preselect the paid option".
- **Zero eligible doors.** The screen still shows, with the paid card disabled and
  the reason given ("Needs kitchen, base, tall or glass cabinet doors"). Never
  offers "+£0" as a purchase, never silently skips.
- **Taking the upgrade, then removing every eligible door** clears the choice back
  to `null` rather than carrying a silent "+£0 upgrade" into the quote email.
- **Server recomputes.** `body.edgeCost` and `body.investment` are accepted but
  never read — both are derived from `quantities` server-side, so a tampered
  client cannot put a false total in the business's email. Only the `insideEdges`
  boolean is taken as sent, since it is a genuine user choice.

## ⚠️ Still to confirm before launch

- **Footer email** — `src/app/App.tsx` hardcodes `info@novafinishes.co.uk` (corrected
  in revision 4 — confirm it's right). The footer still says `© 2025`.
- **Social links** — ✅ wired in revision 5 (`G2`, `G3`) to
  `instagram.com/novafinishes` and `tiktok.com/@novafinishes`. The TikTok share
  link's `?_r=…&_t=…` tracking parameters were stripped — they're per-share
  session tokens, not part of the profile URL. Both icons also gained an
  `aria-label`; they contain only an SVG, so screen readers previously announced
  them as bare "link".
- **Before/After slider** — ✅ resolved in revision 5. Now uses a genuine client
  pair of the same kitchen (cream tongue-and-groove → dark green):
  `kitchen-before-cream.jpg` / `kitchen-after-green.jpg`. The reference's
  `saturate(0.5) brightness(0.88) sepia(0.12)` fake-ageing filter on the before
  image was removed (`H4`) — it existed only to make a stock photo read as
  "dated", and applying it to a real customer's kitchen would misrepresent it.
  **Caveat:** the two shots were taken from different positions — the before is
  tight on the sink run, the after is wider and includes the range. A wipe slider
  works best with identical framing, so the cabinets don't line up as you drag.
  A re-shot "after" from the before's exact position would fix it; failing that,
  a side-by-side pair would read more honestly than a wipe.
- **`NEXT_PUBLIC_SITE_URL`** must be `https://www.novafinishes.co.uk` (with the
  `www`, matching the canonical set by Vercel's apex redirect).

## Project structure

```
├── public/images/              5 optimised kitchen photos (served)
├── assets/source-images/       original PNGs, untouched, not served
├── reference/                  the Figma Make export, for the parity test
│   ├── App.reference.tsx       ← npm run verify diffs against this
│   ├── ATTRIBUTIONS.md
│   ├── default_shadcn_theme.css
│   └── FIGMA_EXPORT_README.md
├── scripts/parity-check.mjs    the parity test
├── src/
│   ├── app/
│   │   ├── layout.tsx          <head>, metadata, fonts, #root wrapper
│   │   ├── page.tsx            renders <App />
│   │   ├── App.tsx             the entire site (ported, 1,860 lines)
│   │   └── components/
│   │       ├── figma/ImageWithFallback.tsx
│   │       └── ui/             48 shadcn/ui files — see "Cleanup" below
│   ├── imports/BIG_NEW.png     NOVA logo
│   └── styles/
│       ├── index.css           entry: tailwind → theme → shell
│       ├── tailwind.css        unchanged from export
│       ├── theme.css           unchanged from export (CSS vars + @layer base)
│       └── shell.css           html/body/#root rules from the export's index.html
└── guidelines/Guidelines.md
```

The whole site is one component tree in `src/app/App.tsx`, styled entirely with
inline `style` objects — that is how the export was authored, and splitting it
into modules would have meant touching every line and risking visual drift. It
is deliberately left as one file. Breaking it into
`components/HeroSlider.tsx`, `CoverageMap.tsx`, `QuoteModal.tsx` etc. is a
worthwhile follow-up, and the parity test will tell you the moment a value moves
while you do it.

---

## What changed from the reference — all 41 edits

`npm run verify` reverse-applies this exact list and asserts the result is
byte-identical to `reference/App.reference.tsx`.

### Next.js / React compatibility (5)

| # | Change | Why |
| --- | --- | --- |
| A1 | Added `"use client"` + `useSyncExternalStore` import | The page is interactive; App Router needs the directive |
| A2 | `import novaLogo` → `novaLogoAsset.src` | Next static image imports resolve to `StaticImageData`, not a string |
| D1 | `useIsMobile` rewritten with `useSyncExternalStore` | The original read `window.innerWidth` inside a `useState` initialiser, which throws during server rendering. Same 768 px breakpoint, same reactivity, plus a server snapshot |
| D2 | `StepLabel` uses `useIsMobile()` | It read `window.innerWidth` directly during render |
| D3 | `useRef<...>(undefined)` | React 19 requires an explicit initial argument |

These were not stylistic. Type-checking the untouched reference file produces
exactly these five errors.

### Client photography replaces Unsplash placeholders (11)

Eleven `src` values across the hero slider (5), before/after (2), quote-modal
welcome (1) and gallery (3), all repointed at `/images/*.jpg`.

### Alt text (6)

Six `alt` strings updated so they describe the new photos rather than the
Unsplash ones they replaced. No visual effect.

### Hero slider extended, 5 → 8 slides (1) — the one intentional layout change

| # | Change | Why |
| --- | --- | --- |
| E1 | Three entries appended to `HERO_IMAGES` | Client request — showcase the colour range |

Three slides were added: the crimson pantry, the forest-green galley and the
chocolate-brown Victorian kitchen. Nothing in `HeroSlider` was rewritten — it
already derived everything from `HERO_IMAGES.length`, so the knock-on effects
are automatic and consistent:

- The top-right counter now reads `01 / 08` rather than `01 / 05`.
- There are now **8 dot indicators** instead of 5 (~136 px wide at the active
  state, comfortably within the layout).
- A full auto-advance loop takes 48 s instead of 30 s (6 s per slide, unchanged).

The before/after slider was left exactly as delivered, as requested.

### Quote form wiring (4) — revision 3

| # | Change | Why |
| --- | --- | --- |
| F1 | `compressPhoto()` helper added | Downscale uploads under Vercel's body limit |
| F2 | `sendError` state | Surface failures to the customer |
| F3 | `handleSubmit` POSTs to `/api/quote` | Replaces the export's 1400 ms stub |
| F4 | Error message element in the form | Was no failure path at all |

F4 is the only one that adds anything visible, and only when a send fails. It
introduces one new colour (`#E4A0A0`) and two rgba values — the parity test
derives its expectations from the change blocks themselves, so these are
accounted for rather than allow-listed by hand.

**Nothing else was touched** — no colour, spacing, font, animation, breakpoint,
z-index, pricing constant or SVG coordinate outside those blocks. The parity
test confirms:

```
hex colours          : 22 distinct /  77 total — identical
rgba/rgb values      : 92 distinct / 198 total — identical
clamp() expressions  : 11 distinct /  14 total — identical
font families        :  2 distinct /  71 total — identical
font weights         :  6 distinct /  70 total — identical
font sizes           : 18 distinct /  72 total — identical
letter spacings      : 14 distinct /  40 total — identical
padding values       : 38 distinct /  45 total — identical
margin values        : 43 distinct /  71 total — identical
border radii         :  5 distinct /  21 total — identical
transitions          : 20 distinct /  30 total — identical
transforms           :  2 distinct /   4 total — identical
keyframe names       :  7 distinct /   7 total — identical
svg path data        : 12 distinct /  12 total — identical
component prices     :  9 distinct /   9 total — identical
```

---

## Implementation notes

### Fonts — a real bug in the export, fixed

The export loaded Bodoni Moda and Jost via `@import url(...)` inside
`src/styles/fonts.css`. Tailwind v4's PostCSS pipeline inlines local `@import`
statements, which pushes that remote `@import` below other rules — where CSS
forbids it — and **it gets stripped**. The compiled bundle contained no
reference to either typeface, so the entire design would have fallen back to
system serif/sans-serif.

The identical Google Fonts request now lives in `<link>` tags in `layout.tsx`,
with `preconnect` hints. Same files, same family names, same rendering — just
loaded in a way that survives the build. `fonts.css` was removed;
`src/styles/index.css` documents why.

If you'd rather remove the external request entirely, self-host the two families
and declare them with `@font-face` using the same family names — that keeps the
~100 inline `fontFamily: "'Bodoni Moda', serif"` declarations working.
`next/font/google` is *not* a drop-in here: it generates hashed family names, so
every one of those inline declarations would have to be rewritten.

### Tailwind version drift — checked, not assumed

The export pinned `tailwindcss@4.1.12`; this project uses `4.3.3`. I compiled
the identical CSS with both versions and diffed the output. Every
design-critical rule is byte-identical — Tailwind's preflight, the `@layer base`
typography in `theme.css` (the `h1`–`h4` / `button` / `input` / `label`
`line-height: 1.5` rules the design leans on), all theme variables, and
`shell.css`. The only differences are constant-folding
(`calc(var(--spacing)*1)` → `var(--spacing)`) in utility classes that nothing
renders.

`theme.css` matters more than it looks: `App.tsx` uses **zero** Tailwind
classes, but it depends on Tailwind's preflight reset and on that `@layer base`
block for element defaults. Removing Tailwind would change the rendering.

### `reactStrictMode: false`

The export mounted `<App />` without `React.StrictMode`. StrictMode
double-invokes effects in development, which would suppress the one-shot reveal
animation in `BeforeAfterSlider` (guarded by a `hasAnimated` ref) — it would
look broken in `npm run dev` and fine in production. Left off so dev matches the
reference. Production builds are identical either way. Turn it on if you'd
rather have the extra checks and don't mind that animation not firing locally.

### Plain `<img>`, not `next/image`

`next/image` wraps images, injects sizing attributes and changes the rendered
DOM. Given the pixel-parity requirement I kept the export's plain `<img>` tags
and pre-optimised the files instead. `@next/next/no-img-element` is switched off
in `eslint.config.mjs` with that reasoning recorded.

Moving to `next/image` later would gain AVIF/WebP and responsive `srcset`; it
needs a careful visual pass on the hero (`objectFit: cover` at `100svh`) and the
gallery's `gridRow: 1/3` tall slot.

### ESLint

`npm run lint` is clean: 0 errors, 3 warnings. The warnings are unused locals
(`RX`, and two `cx`) that exist in the reference source — left visible as a
to-do rather than silenced.

Rules that flagged pre-existing patterns in `App.tsx`
(`react-hooks/set-state-in-effect` on the price-flash effect,
`react/no-unescaped-entities` on apostrophes in the upload copy) are disabled
**scoped to that file**, with the reason in the config. I chose to configure the
linter rather than edit ported behaviour. The vendored `components/ui/` folder is
exempted separately.

---

## Assets

Eight photos across 14 slots.

| File in `public/images/` | Source | Orientation | Used for |
| --- | --- | --- | --- |
| `kitchen-navy-townhouse.jpg` | `..._abe6b214_1.png` | landscape | Hero 1, quote-modal welcome |
| `kitchen-green-island.jpg` | `..._59a50033_0.png` | landscape | Hero 2 |
| `kitchen-neutral-taupe.jpg` | `..._8a0e5bb3_2.png` | landscape | Hero 3, before/after "before", gallery bottom-right |
| `kitchen-green-brass.jpg` | `..._a56455ac_1.png` | landscape | Hero 4, before/after "after", gallery top-right, OG image |
| `kitchen-blue-drenched.jpg` | `..._069fd79d_2.png` | portrait | Hero 5, gallery tall portrait |
| `kitchen-crimson-pantry.jpg` | `..._dd17ee96_0.png` | portrait | Hero 6 |
| `kitchen-forest-green-galley.jpg` | `..._0a5b982c_2.png` | portrait | Hero 7 |
| `kitchen-chocolate-victorian.jpg` | `..._94b650b1_0.png` | portrait | Hero 8 |
| `src/imports/BIG_NEW.png` | `BIG_NEW.png` | — | Logo — nav, footer, intro overlay, modal bar |

All eight photos are used, plus the logo.

**A note on the portrait hero slides.** The hero is full-bleed at `100svh` with
`objectFit: cover`, so slides 5–8 (all 960×1200) are centre-cropped to a
horizontal band on a wide desktop — roughly the middle 45% of the frame. All four
carry their subject in that band, so they read well, and on a phone they fill the
viewport better than the landscape slides do. If a slide crops awkwardly on a
particular screen, reorder `HERO_IMAGES` in `src/app/App.tsx` — the counter and
dot indicators follow automatically.

Optimised to progressive JPEG, quality 92, 4:4:4 chroma —
**13 MB → 2.5 MB**, no visible difference. Originals are preserved untouched in
`assets/source-images/` (not served).

Because the hero preloads nothing and the browser only fetches the visible
slide, the extra three slides cost nothing on first load.

---

## SEO / metadata

Set in `src/app/layout.tsx` via the Metadata API:

- **Title:** Premium Kitchen Spraying Specialists
- **Description:** Transform your kitchen for up to 90% less than replacement. Premium kitchen spraying specialists in Brighton, Sussex and the South East. Factory finish in just 5 days.
- Open Graph + Twitter card, `og:image` → `kitchen-green-brass.jpg`, `en_GB`
- Canonical URL, `robots: index, follow`

Two things to set before launch:

1. **`NEXT_PUBLIC_SITE_URL`** — defaults to `https://novakitchens.co.uk`. Set it
   to the real domain so canonical and OG URLs resolve absolutely.
2. The export carried `<meta name="robots" content="noindex, nofollow">`. I
   changed it to `index, follow`, since a live marketing site needs to be
   crawlable — that was a prototype guard, not a design decision. Flagging it
   because it's a deliberate departure.

Worth adding later: `LocalBusiness` JSON-LD (Brighton address, service area,
opening hours) — strong for a local-service business, and a `sitemap.ts` /
`robots.ts` pair.

---

## Deployment

Zero-config on Vercel: push the repo, set `NEXT_PUBLIC_SITE_URL`, deploy. The
route is statically prerendered (`○ (Static)`), so it serves from the edge cache.

Any Node 20.9+ host works with `npm run build && npm start`.

---

## Cleanup you may want

`src/app/components/ui/` holds 48 shadcn/ui components carried over from the
export so that nothing is missing. **`App.tsx` imports none of them** — the site
uses zero Tailwind classes and zero shadcn components. They type-check and build
cleanly, but they pull in roughly 35 dependencies (all the Radix packages,
recharts, embla, cmdk, vaul, sonner, next-themes, react-day-picker).

Deleting that folder and its dependencies would shrink `node_modules`
substantially and cut the dependency-audit surface, with **no visual change
whatsoever**. I left them in because completeness was the brief; say the word
and I'll strip them.

`src/styles/globals.css` is an empty file from the export, imported by nothing.
Harmless, kept for fidelity.

---

## Verifying it yourself

```bash
npm test
```

You should see `PARITY OK — the port is the reference design, unchanged.`

To check a running server too:

```bash
npm run build && npm start        # in one terminal
npm run verify:live               # in another
```

That fetches the served HTML, asserts every section and headline renders, checks
no Unsplash reference survived, and requests every image to confirm a 200.

**One limitation, stated plainly:** parity here is proven at the source and CSS
level, not by screenshot comparison — no headless browser was available in the
environment where this was built. The source-level proof is stricter in some
ways (it catches a single changed hex digit) but it is not a substitute for
looking at it. Please eyeball the hero slider, the interactive 3D kitchen
diagram in the quote flow, and the SVG coverage map across desktop and mobile.

---

## Licensing

shadcn/ui components are MIT (see `reference/ATTRIBUTIONS.md`). The Unsplash
attribution in that file applied to the placeholder photography, which has been
fully replaced by the client's own images — no Unsplash asset remains.
