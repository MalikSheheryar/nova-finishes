#!/usr/bin/env node
/**
 * Design-parity check.
 *
 * Proves that src/app/App.tsx is the Figma Make reference export with ONLY the
 * whitelisted changes applied. It works by reverse-applying every documented
 * edit to the ported file and asserting the result is byte-identical to
 * reference/App.reference.tsx.
 *
 * If anyone later edits a colour, a padding value, a font size or a piece of
 * logic in App.tsx, this test fails and names the change.
 *
 * It then compares every style-affecting literal (hex colours, rgba() values,
 * clamp() expressions, font stacks, weights, letter-spacings, keyframes) as
 * multisets, so drift is caught even if the reverse-transform is updated.
 *
 *   node scripts/parity-check.mjs              # static parity only
 *   node scripts/parity-check.mjs --url=...    # also check a running server
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(root, p), "utf8");

// Change set added after the initial port (quote form wiring). Stored as JSON so
// the exact source strings live in one place rather than being escaped twice.
const EXTRA_CHANGES = JSON.parse(
  readFileSync(path.join(root, "reference/changes-extra.json"), "utf8")
);

let failures = 0;
const pass = (m) => console.log(`  \u001b[32m✓\u001b[0m ${m}`);
const fail = (m) => {
  failures++;
  console.log(`  \u001b[31m✗\u001b[0m ${m}`);
};

// ─────────────────────────────────────────────────────────────────────────────
// The complete, documented change set. Reverse-applying these must reproduce
// the reference exactly.
// ─────────────────────────────────────────────────────────────────────────────
const CHANGES = [
  // --- Next.js / React compatibility -------------------------------------
  {
    id: "A1",
    why: "Next.js client component directive + SSR-safe hook import",
    port:
      '"use client";\n\n' +
      'import { useState, useEffect, useRef, useCallback, useSyncExternalStore } from "react";',
    ref: 'import { useState, useEffect, useRef, useCallback } from "react";',
  },
  {
    id: "A2",
    why: "Next static image imports resolve to StaticImageData, not a string",
    port:
      'import novaLogoAsset from "@/imports/BIG_NEW.png";\n\n' +
      "// Next.js static image imports resolve to StaticImageData, not a bare string.\n" +
      "const novaLogo = novaLogoAsset.src;",
    ref: 'import novaLogo from "@/imports/BIG_NEW.png";',
  },
  {
    id: "D1",
    why: "window.innerWidth in a state initialiser crashes server rendering",
    port:
      "// SSR-safe equivalent of the original resize listener. Same 768px breakpoint,\n" +
      "// same reactivity; useSyncExternalStore supplies a server snapshot so the\n" +
      "// component can be pre-rendered by Next.js without touching `window`.\n" +
      "function subscribeToViewport(onChange: () => void) {\n" +
      '  window.addEventListener("resize", onChange);\n' +
      '  return () => window.removeEventListener("resize", onChange);\n' +
      "}\n" +
      "const readIsMobile = () => window.innerWidth < 768;\n" +
      "const readIsMobileOnServer = () => false;\n\n" +
      "function useIsMobile() {\n" +
      "  return useSyncExternalStore(subscribeToViewport, readIsMobile, readIsMobileOnServer);\n" +
      "}",
    ref:
      "function useIsMobile() {\n" +
      "  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);\n" +
      "  useEffect(() => {\n" +
      "    const fn = () => setIsMobile(window.innerWidth < 768);\n" +
      '    window.addEventListener("resize", fn);\n' +
      '    return () => window.removeEventListener("resize", fn);\n' +
      "  }, []);\n" +
      "  return isMobile;\n" +
      "}",
  },
  {
    id: "D2",
    why: "StepLabel read window during render",
    port: "  const isMob = useIsMobile();",
    ref: "  const isMob = window.innerWidth < 768;",
  },
  {
    id: "D3",
    why: "React 19 requires an explicit useRef initial value",
    port: "  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);",
    ref: "  const timerRef = useRef<ReturnType<typeof setTimeout>>();",
  },

  // --- Hero slider extended at client request (revision 2) ----------------
  // Must be reversed before the B-group: it references the post-B/C hero 5 line.
  {
    id: "E1",
    why: "hero slider extended from 5 to 8 slides (client request)",
    port:
      '  { src: "/images/kitchen-blue-drenched.jpg", alt: "Colour-drenched navy shaker kitchen" },\n' +
      '  { src: "/images/kitchen-crimson-pantry.jpg", alt: "Colour-drenched crimson pantry kitchen" },\n' +
      '  { src: "/images/kitchen-forest-green-galley.jpg", alt: "Colour-drenched forest green galley kitchen" },\n' +
      '  { src: "/images/kitchen-chocolate-victorian.jpg", alt: "Sophisticated chocolate-brown Victorian kitchen" },\n];',
    ref: '  { src: "/images/kitchen-blue-drenched.jpg", alt: "Colour-drenched navy shaker kitchen" },\n];',
  },

  // --- Client photography replaces Unsplash placeholders -------------------
  ...[
    ["/images/kitchen-navy-townhouse.jpg", "https://images.unsplash.com/photo-1663811397261-916af74a9363?w=1920&h=1080&fit=crop&auto=format&q=90", "B1", "hero slide 1"],
    ["/images/kitchen-green-island.jpg", "https://images.unsplash.com/photo-1686023858216-4f54c853acf2?w=1920&h=1080&fit=crop&auto=format&q=90", "B2", "hero slide 2"],
    ["/images/kitchen-neutral-taupe.jpg", "https://images.unsplash.com/photo-1758565811151-c3faa3a09c9f?w=1920&h=1080&fit=crop&auto=format&q=90", "B3", "hero slide 3"],
    ["/images/kitchen-green-brass.jpg", "https://images.unsplash.com/photo-1704383014623-a6630096ff8c?w=1920&h=1080&fit=crop&auto=format&q=90", "B4", "hero slide 4"],
    ["/images/kitchen-blue-drenched.jpg", "https://images.unsplash.com/photo-1652918320907-f9ec8623ab30?w=1920&h=1080&fit=crop&auto=format&q=90", "B5", "hero slide 5"],
    ["/images/kitchen-before-cream.jpg", "https://images.unsplash.com/photo-1682888818620-94875adf5bb9?w=1920&h=900&fit=crop&auto=format&q=85", "B6", "before/after — before (real client photo)"],
    ["/images/kitchen-after-green.jpg", "https://images.unsplash.com/photo-1652918320907-f9ec8623ab30?w=1920&h=900&fit=crop&auto=format&q=85", "B7", "before/after — after (real client photo)"],
    ["/images/kitchen-navy-townhouse.jpg", "https://images.unsplash.com/photo-1663811397261-916af74a9363?w=1400&h=613&fit=crop&auto=format&q=90", "B8", "quote modal welcome"],
    ["/images/kitchen-blue-drenched.jpg", "https://images.unsplash.com/photo-1686023858216-4f54c853acf2?w=900&h=1100&fit=crop&auto=format&q=85", "B9", "gallery — tall"],
    ["/images/kitchen-green-brass.jpg", "https://images.unsplash.com/photo-1681718594031-841394177bb8?w=900&h=700&fit=crop&auto=format&q=85", "B10", "gallery — top right"],
    ["/images/kitchen-neutral-taupe.jpg", "https://images.unsplash.com/photo-1778731525254-b648e28da407?w=900&h=700&fit=crop&auto=format&q=85", "B11", "gallery — bottom right"],
  ].map(([port, ref, id, why]) => ({ id, why: `image src — ${why}`, port, ref, once: true })),

  // --- alt text kept truthful to the new photography ----------------------
  ...[
    ['alt: "Colour-drenched navy shaker kitchen"', 'alt: "Bold green sprayed kitchen"', "C1"],
    ['alt="Kitchen before NOVA spraying — original finish"', 'alt="Kitchen before spraying — original dated cabinetry"', "C2"],
    ['alt="Kitchen after NOVA spraying — sprayed green Victorian cabinetry"', 'alt="Kitchen after NOVA spraying — dramatic colour transformation"', "C3"],
    ['alt="Colour-drenched navy kitchen in a Brighton townhouse"', 'alt="Luxury kitchen island with warm lighting"', "C4"],
    ['alt="Brass cup handles on a sprayed green Victorian kitchen"', 'alt="Gold kitchen fittings detail"', "C5"],
    ['alt="Sprayed neutral shaker kitchen with marble worktops"', 'alt="Modern kitchen with fruit arrangement"', "C6"],
  ].map(([port, ref, id]) => ({ id, why: "alt text", port, ref })),
  ...EXTRA_CHANGES,
];

// ─────────────────────────────────────────────────────────────────────────────
console.log("\nDesign parity: src/app/App.tsx vs reference/App.reference.tsx\n");

const reference = read("reference/App.reference.tsx");
const ported = read("src/app/App.tsx");
let rebuilt = ported;

// The image swaps are one-to-many (three photos are reused across slots), so
// reverse them positionally: replace the first remaining occurrence each time.
for (const c of CHANGES) {
  const before = rebuilt;
  if (c.once) {
    const i = rebuilt.indexOf(c.port);
    if (i !== -1) {
      rebuilt = rebuilt.slice(0, i) + c.ref + rebuilt.slice(i + c.port.length);
    }
  } else {
    rebuilt = rebuilt.split(c.port).join(c.ref);
  }
  if (before === rebuilt) fail(`[${c.id}] whitelisted change not found in port (${c.why})`);
}

console.log("1. Reverse-transform equality");
if (rebuilt === reference) {
  pass(`port reduces exactly to the reference (${CHANGES.length} whitelisted changes, nothing else)`);
} else {
  // Report the first divergence with context.
  let i = 0;
  while (i < rebuilt.length && i < reference.length && rebuilt[i] === reference[i]) i++;
  const line = reference.slice(0, i).split("\n").length;
  fail(`port does NOT reduce to the reference — first divergence at line ~${line}`);
  console.log(`      reference: ${JSON.stringify(reference.slice(i, i + 90))}`);
  console.log(`      ported:    ${JSON.stringify(rebuilt.slice(i, i + 90))}`);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n2. Style-literal multisets (reference ± whitelisted change blocks)");

const multiset = (s, re) => {
  const m = new Map();
  for (const x of s.match(re) ?? []) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
};
const compare = (label, re) => {
  // Expected = the reference's literals, adjusted by exactly what the
  // whitelisted change blocks add and remove. Derived automatically, so adding
  // a documented change never requires hand-editing an allowlist — but any
  // literal that moves OUTSIDE those blocks still fails loudly.
  const a = multiset(reference, re);
  const bump = (x, d) => a.set(x, (a.get(x) ?? 0) + d);
  for (const c of CHANGES) {
    for (const x of c.port.match(re) ?? []) bump(x, +1);
    for (const x of c.ref.match(re) ?? []) bump(x, -1);
  }
  for (const [k, v] of [...a]) if (v <= 0) a.delete(k);

  const b = multiset(ported, re);
  const diffs = [];
  for (const [k, v] of a) if (b.get(k) !== v) diffs.push(`-${k} (${v} → ${b.get(k) ?? 0})`);
  for (const [k, v] of b) if (!a.has(k)) diffs.push(`+${k} (0 → ${v})`);
  const total = [...a.values()].reduce((x, y) => x + y, 0);
  if (diffs.length === 0) pass(`${label}: ${a.size} distinct / ${total} total — as expected`);
  else {
    fail(`${label}: ${diffs.length} difference(s)`);
    diffs.slice(0, 8).forEach((d) => console.log(`      ${d}`));
  }
};

compare("hex colours          ", /#[0-9A-Fa-f]{3,8}\b/g);
compare("rgba/rgb values      ", /rgba?\([^)]*\)/g);
compare("clamp() expressions  ", /clamp\([^)]*\)/g);
compare("font families        ", /fontFamily: "[^"]*"/g);
compare("font weights         ", /fontWeight: [^,}\s]+/g);
compare("font sizes           ", /fontSize: "[^"]*"/g);
compare("letter spacings      ", /letterSpacing: "[^"]*"/g);
compare("padding values       ", /padding: [^,}]+/g);
compare("margin values        ", /margin(?:Top|Bottom|Left|Right)?: [^,}]+/g);
compare("border radii         ", /borderRadius: "[^"]*"/g);
compare("transitions          ", /transition: "[^"]*"/g);
compare("transforms           ", /transform: "[^"]*"/g);
compare("keyframe names       ", /@keyframes \w+/g);
compare("svg path data        ", /d="M[^"]*"/g);
compare("component prices     ", /\b(?:wall_door|base_door|drawer|larder|end_panel|glass|kickboard|cornice|pelmet): \d+/g);

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n3. Asset wiring");
const localImgs = [...ported.matchAll(/"(\/images\/[^"]+)"/g)].map((m) => m[1]);
const unique = [...new Set(localImgs)];
if (ported.includes("unsplash.com")) fail("remote Unsplash references still present");
else pass("no remote image references remain");
pass(`${localImgs.length} image slots wired to ${unique.length} local assets`);

const heroBlock = ported.match(/const HERO_IMAGES = \[([\s\S]*?)\];/);
const heroCount = heroBlock ? (heroBlock[1].match(/\{ src:/g) ?? []).length : 0;
if (heroCount === 8) pass("hero slider has 8 slides");
else fail(`hero slider has ${heroCount} slides, expected 8`);
for (const f of unique) {
  try {
    readFileSync(path.join(root, "public", f));
    pass(`public${f} exists`);
  } catch {
    fail(`public${f} is MISSING`);
  }
}
try {
  readFileSync(path.join(root, "src/imports/BIG_NEW.png"));
  pass("src/imports/BIG_NEW.png (NOVA logo) exists");
} catch {
  fail("src/imports/BIG_NEW.png is MISSING");
}

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n4. Metadata");
const layout = read("src/app/layout.tsx");
const expectTitle = "Premium Kitchen Spraying Specialists";
const expectDesc =
  "Transform your kitchen for up to 90% less than replacement. Premium kitchen spraying specialists in Brighton, Sussex and the South East. Factory finish in just 5 days.";
if (layout.includes(expectTitle)) pass("title present");
else fail("title missing");
if (layout.includes(expectDesc)) pass("description present");
else fail("description missing");
if (layout.includes("Bodoni+Moda") && layout.includes("Jost")) pass("Bodoni Moda + Jost font request present");
else fail("font request missing");

// ─────────────────────────────────────────────────────────────────────────────
const urlArg = process.argv.find((a) => a.startsWith("--url="));
if (urlArg) {
  const url = urlArg.slice(6);
  console.log(`\n5. Live render check (${url})`);
  try {
    const html = await (await fetch(url)).text();
    const need = [
      "Premium Kitchen Spraying Specialists",
      "Luxury without",
      "Factory finish. In just 5 days.",
      "Instant Quote",
      "We come to you.",
      "ENGLISH CHANNEL",
      "Kitchens transformed",
      "hello@novakitchens.co.uk",
      "NOVA Kitchens Ltd",
    ];
    for (const n of need) {
      if (html.includes(n)) pass(`renders "${n}"`);
      else fail(`does NOT render "${n}"`);
    }
    if (html.includes("unsplash")) fail("unsplash reference in served HTML");
    else pass("no unsplash in served HTML");
    const imgs = [...html.matchAll(/src="(\/images\/[^"]+|\/_next\/static\/media\/[^"]+)"/g)].map((m) => m[1]);
    for (const src of [...new Set(imgs)]) {
      const r = await fetch(new URL(src, url));
      if (r.ok) pass(`${src} → ${r.status}`);
      else fail(`${src} → ${r.status}`);
    }
  } catch (e) {
    fail(`could not reach ${url} — is the server running? (${e.message})`);
  }
}

console.log(
  failures === 0
    ? "\n\u001b[32mPARITY OK\u001b[0m — the port is the reference design, unchanged.\n"
    : `\n\u001b[31m${failures} CHECK(S) FAILED\u001b[0m\n`
);
process.exit(failures === 0 ? 0 : 1);
