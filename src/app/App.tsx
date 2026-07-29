"use client";

import { useState, useEffect, useRef, useCallback, useSyncExternalStore } from "react";
import { ArrowRight, X, Plus, Minus, ChevronLeft, ChevronRight } from "lucide-react";
import { ImageWithFallback } from "@/app/components/figma/ImageWithFallback";
import novaLogoAsset from "@/imports/BIG_NEW.png";

// Next.js static image imports resolve to StaticImageData, not a bare string.
const novaLogo = novaLogoAsset.src;

// ─── Types ────────────────────────────────────────────────────────────────────

type ComponentType = "wall_door" | "base_door" | "drawer" | "larder" | "end_panel" | "glass" | "kickboard" | "cornice" | "pelmet";
type QuoteStep = "welcome" | "kitchen" | "finish" | "colour" | "estimate" | "done";
type FinishType = "matt" | "satin" | "gloss";

// ─── Constants ────────────────────────────────────────────────────────────────

const HERO_IMAGES = [
  { src: "/images/kitchen-navy-townhouse.jpg", alt: "Dramatic dark kitchen cabinetry" },
  { src: "/images/kitchen-green-island.jpg", alt: "Luxury kitchen with centre island" },
  { src: "/images/kitchen-neutral-taupe.jpg", alt: "Editorial modern kitchen" },
  { src: "/images/kitchen-green-brass.jpg", alt: "Architectural marble kitchen" },
  { src: "/images/kitchen-blue-drenched.jpg", alt: "Colour-drenched navy shaker kitchen" },
  { src: "/images/kitchen-crimson-pantry.jpg", alt: "Colour-drenched crimson pantry kitchen" },
  { src: "/images/kitchen-forest-green-galley.jpg", alt: "Colour-drenched forest green galley kitchen" },
  { src: "/images/kitchen-chocolate-victorian.jpg", alt: "Sophisticated chocolate-brown Victorian kitchen" },
];

const GUIDE_STEPS: { type: ComponentType; label: string; desc: string }[] = [
  { type: "wall_door", label: "Kitchen Doors", desc: "The large opening wall cabinet doors." },
  { type: "base_door", label: "Base Doors", desc: "Lower cabinet door faces beneath the worktop." },
  { type: "drawer", label: "Drawer Fronts", desc: "The face panels of each individual drawer." },
  { type: "larder", label: "Tall Unit Doors", desc: "Full-height tower and larder doors." },
  { type: "end_panel", label: "End Panels", desc: "Exposed side panels at each end of the run." },
  { type: "glass", label: "Glass Insert Doors", desc: "Cabinet doors with glazed panels." },
  { type: "kickboard", label: "Kickboards", desc: "The plinth panels running along the base of all units." },
  { type: "cornice", label: "Cornice", desc: "Decorative top moulding running above the wall units." },
  { type: "pelmet", label: "Pelmet", desc: "The light pelmet strip running beneath the wall units." },
];

const PRICES: Record<ComponentType, number> = {
  wall_door: 45, base_door: 45, drawer: 35, larder: 85, end_panel: 80, glass: 65,
  kickboard: 20, cornice: 35, pelmet: 25,
};

// ─── Inside Edge Refinement ───────────────────────────────────────────────────
// A 20% uplift charged only on components that sit in front of an open carcass —
// those are the ones with a visible front rim to spray. Drawer fronts, end
// panels, kickboards, cornice and pelmet have no exposed opening behind them and
// are deliberately excluded.
const EDGE_ELIGIBLE: ComponentType[] = ["wall_door", "base_door", "larder", "glass"];
const EDGE_RATE = 0.2;

const edgeCostFor = (q: Partial<Record<ComponentType, number>>) =>
  Math.round(EDGE_ELIGIBLE.reduce((sum, t) => sum + (q[t] ?? 0) * PRICES[t], 0) * EDGE_RATE);

// The walkthrough has 9 component-quantity steps plus the Inside Edge screen.
const TOTAL_GUIDE_STEPS = GUIDE_STEPS.length + 1;


const COLOUR_SWATCHES = [
  { name: "Railings", brand: "F&B", hex: "#2C3336" },
  { name: "Hague Blue", brand: "F&B", hex: "#274B6E" },
  { name: "Calke Green", brand: "F&B", hex: "#5B7C6B" },
  { name: "Mole's Breath", brand: "F&B", hex: "#958D85" },
  { name: "Elephant's Breath", brand: "F&B", hex: "#C2BCAE" },
  { name: "Warm White", brand: "Lick", hex: "#F5F0E8" },
  { name: "Jet Black", brand: "RAL 9005", hex: "#0D0D0D" },
  { name: "Custom", brand: "", hex: null },
];

// ─── Quote submission helpers ─────────────────────────────────────────────────

/**
 * Phone photos are routinely 4–12 MB, which exceeds the request body limit on
 * Vercel serverless functions. Downscale to 1600px on the long edge and
 * re-encode as JPEG — typically 200–500 KB, and plenty for a survey reference.
 */
async function compressPhoto(file: File): Promise<{ filename: string; base64: string } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    const base64 = dataUrl.split(",")[1];
    if (!base64 || base64.length > 3_500_000) return null;
    return { filename: file.name.replace(/\.[^.]+$/, "") + ".jpg", base64 };
  } catch {
    return null;
  }
}

// ─── Hooks ────────────────────────────────────────────────────────────────────

// SSR-safe equivalent of the original resize listener. Same 768px breakpoint,
// same reactivity; useSyncExternalStore supplies a server snapshot so the
// component can be pre-rendered by Next.js without touching `window`.
function subscribeToViewport(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}
const readIsMobile = () => window.innerWidth < 768;
const readIsMobileOnServer = () => false;

function useIsMobile() {
  return useSyncExternalStore(subscribeToViewport, readIsMobile, readIsMobileOnServer);
}

function useAnimatedNumber(target: number, duration = 750) {
  const [v, setV] = useState(target);
  const prev = useRef(target);
  const raf = useRef(0);
  useEffect(() => {
    const from = prev.current, to = target, t0 = performance.now();
    cancelAnimationFrame(raf.current);
    const tick = (now: number) => {
      const p = Math.min((now - t0) / duration, 1);
      const e = 1 - Math.pow(1 - p, 4);
      setV(Math.round(from + (to - from) * e));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    prev.current = target;
    return () => cancelAnimationFrame(raf.current);
  }, [target, duration]);
  return v;
}

function usePulse() {
  const [v, setV] = useState(0.5);
  useEffect(() => {
    let id: number;
    const t0 = performance.now();
    const tick = (now: number) => {
      setV(Math.sin(((now - t0) / 1800) * Math.PI * 2) * 0.35 + 0.65);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);
  return v;
}

// ─── Hero Slider ──────────────────────────────────────────────────────────────

function HeroSlider({ onQuote }: { onQuote: () => void }) {
  const [idx, setIdx] = useState(0);
  const [fading, setFading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const advance = useCallback((next: number) => {
    setFading(true);
    setTimeout(() => {
      setIdx(next);
      setFading(false);
    }, 600);
  }, []);

  useEffect(() => {
    timerRef.current = setTimeout(() => advance((idx + 1) % HERO_IMAGES.length), 6000);
    return () => clearTimeout(timerRef.current);
  }, [idx, advance]);

  const [btnActive, setBtnActive] = useState(false);

  return (
    <section style={{ position: "relative", height: "100svh", minHeight: 600, overflow: "hidden", background: "#0E0B08", display: "flex", flexDirection: "column" }}>
      {/* Image */}
      <img
        src={HERO_IMAGES[idx].src}
        alt={HERO_IMAGES[idx].alt}
        style={{
          position: "absolute", inset: 0, width: "100%", height: "100%",
          objectFit: "cover", opacity: fading ? 0 : 0.72,
          transition: "opacity 0.6s ease",
        }}
      />
      {/* Gradient */}
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to bottom, rgba(14,11,8,0.2) 0%, rgba(14,11,8,0) 35%, rgba(14,11,8,0.55) 100%)" }} />

      {/* Counter top-right */}
      <div style={{ position: "absolute", top: 88, right: 48, fontFamily: "'Jost', sans-serif", fontWeight: 200, fontSize: "11px", letterSpacing: "0.2em", color: "rgba(247,244,239,0.38)" }}>
        {String(idx + 1).padStart(2, "0")} / {String(HERO_IMAGES.length).padStart(2, "0")}
      </div>

      {/* Tagline — near the top, but in flow so it can never collide with the headline */}
      <div style={{ position: "relative", zIndex: 2, flexShrink: 0, display: "flex", justifyContent: "center", paddingTop: "clamp(100px, 15vh, 158px)" }}>
        <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 500, fontSize: "clamp(11px,3.2vw,19px)", letterSpacing: "clamp(0.08em,1.2vw,0.18em)", color: "rgba(247,244,239,0.88)", textTransform: "uppercase", margin: 0, textShadow: "0 1px 16px rgba(0,0,0,0.7)", textAlign: "center", padding: "0 24px", lineHeight: 1.6, maxWidth: "min(900px, 100%)", boxSizing: "border-box" }}>
          Premium Kitchen Spraying Specialists
        </p>
      </div>

      {/* Center content — fills the space below the tagline; bottom padding reserves the dot row */}
      <div style={{ position: "relative", zIndex: 1, flex: 1, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "0 32px", paddingBottom: "clamp(96px, 14vh, 140px)" }}>
        <h1 style={{
          fontFamily: "'Bodoni Moda', serif", fontStyle: "italic",
          fontSize: "clamp(34px, 5.5vw, 68px)", fontWeight: 300, lineHeight: 1.05,
          color: "#F7F4EF", margin: "0 0 16px",
          letterSpacing: "-0.01em",
          opacity: fading ? 0 : 1, transition: "opacity 0.4s",
          textShadow: "0 4px 32px rgba(0,0,0,0.7), 0 1px 8px rgba(0,0,0,0.5)",
        }}>
          Luxury without<br />replacement.
        </h1>
        <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "clamp(16px,1.8vw,20px)", color: "rgba(247,244,239,0.90)", letterSpacing: "0.04em", marginBottom: "48px", marginTop: "32px", textShadow: "0 1px 12px rgba(0,0,0,0.65)" }}>
          Factory finish. In just 5 days.
        </p>

        {/* Glassmorphic pill button */}
        <button
          onMouseDown={() => setBtnActive(true)}
          onMouseUp={() => setBtnActive(false)}
          onClick={onQuote}
          style={{
            display: "flex", alignItems: "center", gap: "12px",
            padding: "17px 44px",
            background: "rgba(247,244,239,0.11)",
            backdropFilter: "blur(24px) saturate(1.3)",
            WebkitBackdropFilter: "blur(24px) saturate(1.3)",
            border: "1px solid rgba(247,244,239,0.22)",
            borderRadius: "60px",
            fontFamily: "'Jost', sans-serif", fontWeight: 400,
            fontSize: "13px", letterSpacing: "0.2em", textTransform: "uppercase",
            color: "#F7F4EF", cursor: "pointer",
            transform: btnActive ? "scale(0.97)" : "scale(1)",
            boxShadow: btnActive ? "none" : "0 8px 40px rgba(0,0,0,0.18)",
            transition: "transform 0.15s cubic-bezier(0.34,1.56,0.64,1), box-shadow 0.2s, background 0.2s",
          }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "rgba(247,244,239,0.18)"; }}
          onMouseLeave={(e) => { setBtnActive(false); (e.currentTarget as HTMLElement).style.background = "rgba(247,244,239,0.11)"; }}
        >
          Instant Quote <ArrowRight size={15} />
        </button>
      </div>

      {/* Dot indicators */}
      <div style={{ position: "absolute", bottom: 100, left: "50%", transform: "translateX(-50%)", display: "flex", gap: "10px", alignItems: "center" }}>
        {HERO_IMAGES.map((_, i) => (
          <button
            key={i}
            onClick={() => { clearTimeout(timerRef.current); advance(i); }}
            style={{
              width: i === idx ? "24px" : "6px", height: "6px",
              borderRadius: "3px",
              background: i === idx ? "#F7F4EF" : "rgba(247,244,239,0.3)",
              border: "none", cursor: "pointer", padding: 0,
              transition: "all 0.4s cubic-bezier(0.34,1.56,0.64,1)",
            }}
          />
        ))}
      </div>
    </section>
  );
}

// ─── Coverage Map ─────────────────────────────────────────────────────────────

function CoverageMap() {
  const pulse = usePulse();

  // Coordinate scale: x=(lng+7)*56.5, y=(58.8-lat)*66.7
  const goldA = (a: number) => `rgba(196,160,88,${a.toFixed(2)})`;
  const creamA = (a: number) => `rgba(240,232,220,${a.toFixed(2)})`;

  // Surrounding uncovered counties
  const surrounding = [
    { id: "dorset",          name: "Dorset",          labelX: 262, labelY: 536,
      path: "M220,545 L270,540 L298,537 L290,555 L265,562 L235,558 Z" },
    { id: "somerset",        name: "Somerset",        labelX: 238, labelY: 510,
      path: "M200,510 L248,505 L270,476 L270,540 L220,545 L200,530 Z" },
    { id: "gloucester",      name: "Gloucs",          labelX: 253, labelY: 476,
      path: "M220,460 L270,460 L270,476 L248,505 L218,492 Z" },
    { id: "northants",       name: "Northants",       labelX: 352, labelY: 450,
      path: "M310,440 L413,440 L413,460 L347,460 L310,460 Z" },
    { id: "cambridgeshire",  name: "Cambs",           labelX: 436, labelY: 449,
      path: "M413,440 L470,438 L472,458 L462,458 L413,460 Z" },
    { id: "suffolk",         name: "Suffolk",         labelX: 468, labelY: 468,
      path: "M462,458 L490,455 L495,478 L477,496 L462,477 Z" },
  ];

  // All covered counties — junction points shared exactly to eliminate gaps:
  // P1=270,476  P2=310,486  P3=347,479  P4=366,479  P5=413,479  P6=462,477
  // P7=307,502  P8=347,499  P9=366,499  P10=413,499 P11=399,499 P12=399,513
  // P13=343,512 P14=385,512 P15=411,513 P16=436,487
  const counties = [
    { id: "oxfordshire",     name: "Oxfordshire",   labelX: 308, labelY: 474,
      path: "M270,460 L347,460 L347,479 L310,486 L270,476 Z" },
    { id: "buckinghamshire", name: "Bucks",         labelX: 356, labelY: 472,
      path: "M347,460 L366,460 L366,479 L347,479 Z" },
    { id: "hertfordshire",   name: "Hertfordshire", labelX: 390, labelY: 472,
      path: "M366,460 L413,460 L413,479 L366,479 Z" },
    { id: "essex",           name: "Essex",         labelX: 436, labelY: 471,
      path: "M413,460 L462,458 L462,477 L436,487 L413,479 Z" },
    { id: "wiltshire",       name: "Wiltshire",     labelX: 281, labelY: 505,
      path: "M270,476 L310,486 L307,502 L298,537 L270,540 Z" },
    { id: "berkshire",       name: "Berkshire",     labelX: 333, labelY: 491,
      path: "M310,486 L347,479 L366,479 L366,499 L347,499 L343,512 L307,502 Z" },
    { id: "london",          name: "London",        labelX: 390, labelY: 490,
      path: "M366,479 L413,479 L413,499 L366,499 Z" },
    { id: "surrey",          name: "Surrey",        labelX: 372, labelY: 508,
      path: "M347,499 L366,499 L413,499 L399,499 L399,513 L385,512 L343,512 Z" },
    { id: "kent",            name: "Kent",          labelX: 441, labelY: 510,
      path: "M413,479 L436,487 L462,477 L477,496 L470,513 L451,527 L437,524 L411,513 L399,513 L399,499 L413,499 Z" },
    { id: "hampshire",       name: "Hampshire",     labelX: 314, labelY: 521,
      path: "M307,502 L343,512 L334,534 L316,527 L298,537 Z" },
    { id: "west-sussex",     name: "West Sussex",   labelX: 362, labelY: 528,
      path: "M343,512 L385,512 L391,533 L375,533 L351,539 L334,534 Z" },
    { id: "east-sussex",     name: "East Sussex",   labelX: 411, labelY: 531,
      path: "M385,512 L411,513 L437,524 L428,531 L410,540 L391,533 Z" },
  ];

  // Southern coastline only — runs along the bottom of the county group
  const coastPath = "M200,530 L220,545 L235,558 L265,562 L290,555 L298,537 L316,527 L334,534 L351,539 L375,533 L391,533 L410,540 L428,531 L437,524 L451,527 L470,513 L490,505";

  return (
    <section style={{ background: "#0E0D0B", padding: "100px 24px 80px", display: "flex", flexDirection: "column", alignItems: "center" }}>
      <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "10px", letterSpacing: "0.30em", textTransform: "uppercase", color: creamA(0.28), marginBottom: "20px" }}>
        Coverage
      </p>
      <h2 style={{ fontFamily: "'Bodoni Moda', serif", fontStyle: "italic", fontWeight: 300, fontSize: "clamp(28px,3.5vw,44px)", color: "#F0EBE4", textAlign: "center", margin: "0 0 12px", lineHeight: 1.2 }}>
        We come to you.
      </h2>
      <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "14px", color: creamA(0.35), letterSpacing: "0.04em", marginBottom: "52px", textAlign: "center" }}>
        Based in Brighton — covering East & West Sussex, Surrey, Kent, Hampshire, Wiltshire, Berkshire, Oxfordshire, Buckinghamshire, Hertfordshire, Essex & Greater London.
      </p>

      <svg viewBox="195 430 310 175" style={{ width: "min(880px, 96vw)", overflow: "visible" }}>
        <defs>
          <filter id="mapGlowC" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.5" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="dotGlow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="1.5" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <clipPath id="covClip">
            {counties.map(c => <path key={c.id} d={c.path} />)}
          </clipPath>
          <radialGradient id="covGlow" cx="55%" cy="80%" r="60%">
            <stop offset="0%" stopColor="rgba(196,160,88,0.22)" />
            <stop offset="100%" stopColor="rgba(196,160,88,0)" />
          </radialGradient>
        </defs>

        {/* Surrounding uncovered counties */}
        {surrounding.map(c => (
          <path key={c.id} d={c.path}
            fill={creamA(0.03)}
            stroke={creamA(0.12)}
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
        ))}
        {surrounding.map(c => (
          <text key={`s-${c.id}`} x={c.labelX} y={c.labelY}
            textAnchor="middle"
            fontFamily="'Jost', sans-serif" fontWeight={300}
            fontSize="5"
            fill={creamA(0.20)}
          >{c.name.toUpperCase()}</text>
        ))}

        {/* Covered county fills */}
        {counties.map(c => (
          <path key={c.id} d={c.path}
            fill={goldA(0.07 + pulse * 0.04)}
            stroke={goldA(0.30 + pulse * 0.15)}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
        ))}

        {/* Warm glow wash */}
        <g clipPath="url(#covClip)">
          <rect x="270" y="460" width="240" height="100" fill="url(#covGlow)" opacity={0.8 + pulse * 0.2} />
        </g>

        {/* Coastline */}
        <path d={coastPath}
          fill="none"
          stroke={creamA(0.12)}
          strokeWidth="0.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* County labels */}
        {counties.map(c => (
          <text key={`lbl-${c.id}`} x={c.labelX} y={c.labelY}
            textAnchor="middle"
            fontFamily="'Jost', sans-serif" fontWeight={300}
            fontSize="5.5"
            fill={goldA(0.55 + pulse * 0.10)}
          >
            {c.name.toUpperCase()}
          </text>
        ))}


        {/* English Channel label */}
        <text x="390" y="556" textAnchor="middle"
          fontFamily="'Jost', sans-serif" fontWeight={200} fontSize="5"
          letterSpacing="0.15em" fill={creamA(0.15)}>ENGLISH CHANNEL</text>
      </svg>

      <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "11px", color: creamA(0.22), letterSpacing: "0.08em", marginTop: "40px", textTransform: "uppercase" }}>
        Free site visit &nbsp;·&nbsp; Nationwide enquiries welcome
      </p>
    </section>
  );
}

// ─── Process Steps ────────────────────────────────────────────────────────────

const PROCESS_STEPS = [
  {
    day: "Day 1",
    title: "Preparation\n& Protection",
    desc: "Doors removed, surfaces degreased and sanded. Your kitchen masked and fully protected.",
    icon: (
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
        <path d="M18 4L6 9v10c0 7 5.4 13.2 12 15 6.6-1.8 12-8 12-15V9L18 4z" stroke="rgba(196,160,88,0.7)" strokeWidth="1.2" strokeLinejoin="round"/>
        <path d="M12 18l4 4 8-8" stroke="rgba(196,160,88,0.7)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
  },
  {
    day: "Day 2",
    title: "On-Site\nSpraying",
    desc: "Cabinet frames sprayed in situ. First coats applied with professional HVLP equipment.",
    icon: (
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
        <rect x="8" y="14" width="12" height="16" rx="2" stroke="rgba(196,160,88,0.7)" strokeWidth="1.2"/>
        <path d="M20 20h4a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-4" stroke="rgba(196,160,88,0.7)" strokeWidth="1.2"/>
        <path d="M14 14v-4M10 10h8" stroke="rgba(196,160,88,0.7)" strokeWidth="1.2" strokeLinecap="round"/>
        <circle cx="26" cy="10" r="1.5" fill="rgba(196,160,88,0.5)"/>
        <circle cx="30" cy="8" r="1" fill="rgba(196,160,88,0.35)"/>
        <circle cx="29" cy="12" r="1" fill="rgba(196,160,88,0.35)"/>
      </svg>
    ),
  },
  {
    day: "Day 3",
    title: "Workshop\nPreparation",
    desc: "Doors taken to our controlled workshop. Stripped, primed and flatted to perfection.",
    icon: (
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
        <rect x="6" y="22" width="24" height="8" rx="1.5" stroke="rgba(196,160,88,0.7)" strokeWidth="1.2"/>
        <path d="M10 22v-4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4" stroke="rgba(196,160,88,0.7)" strokeWidth="1.2"/>
        <path d="M13 16v-4h10v4" stroke="rgba(196,160,88,0.7)" strokeWidth="1.2"/>
        <line x1="18" y1="22" x2="18" y2="30" stroke="rgba(196,160,88,0.4)" strokeWidth="1" strokeDasharray="2 2"/>
      </svg>
    ),
  },
  {
    day: "Day 4",
    title: "Factory-Finish\nTopcoats",
    desc: "Multiple topcoats applied in our spray booth. Cured for a flawless, durable finish.",
    icon: (
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
        <rect x="7" y="26" width="22" height="3" rx="1" fill="rgba(196,160,88,0.55)"/>
        <rect x="9" y="21" width="18" height="3" rx="1" fill="rgba(196,160,88,0.42)"/>
        <rect x="11" y="16" width="14" height="3" rx="1" fill="rgba(196,160,88,0.3)"/>
        <rect x="13" y="11" width="10" height="3" rx="1" fill="rgba(196,160,88,0.18)"/>
        <path d="M18 8v-3M15 8l-2-2M21 8l2-2" stroke="rgba(196,160,88,0.5)" strokeWidth="1" strokeLinecap="round"/>
      </svg>
    ),
  },
  {
    day: "Day 5",
    title: "Reinstallation\n& Quality Check",
    desc: "Doors rehung, hardware refitted. Full inspection before we hand back your kitchen.",
    icon: (
      <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
        <rect x="7" y="12" width="22" height="16" rx="2" stroke="rgba(196,160,88,0.7)" strokeWidth="1.2"/>
        <line x1="18" y1="12" x2="18" y2="28" stroke="rgba(196,160,88,0.35)" strokeWidth="1"/>
        <circle cx="14" cy="20" r="1.5" fill="rgba(196,160,88,0.5)"/>
        <circle cx="22" cy="20" r="1.5" fill="rgba(196,160,88,0.5)"/>
        <path d="M10 12V9a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3" stroke="rgba(196,160,88,0.7)" strokeWidth="1.2"/>
        <path d="M24 34l3-3-3-3" stroke="rgba(196,160,88,0.5)" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    ),
  },
];

function ProcessSteps() {
  const isMobile = useIsMobile();
  return (
    <section style={{ background: "#0A0806", borderTop: "1px solid rgba(240,232,220,0.05)" }}>
      <div style={{ maxWidth: "1200px", margin: "0 auto", padding: isMobile ? "0 16px" : "0 40px", display: "grid", gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(5, 1fr)" }}>
        {PROCESS_STEPS.map((s, i) => (
          <div key={s.day} style={{ padding: isMobile ? "40px 16px" : "56px 26px 60px", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", borderRight: isMobile ? "none" : (i < 4 ? "1px solid rgba(240,232,220,0.05)" : "none"), borderBottom: isMobile ? "1px solid rgba(240,232,220,0.05)" : "none", gridColumn: isMobile && i === 4 ? "1 / -1" : undefined }}>
            <div style={{ display: "flex", marginBottom: "20px" }}>{s.icon}</div>
            <span style={{ fontFamily: "'Jost', sans-serif", fontWeight: 200, fontSize: "9px", letterSpacing: "0.22em", textTransform: "uppercase", color: "rgba(196,160,88,0.62)" }}>{s.day}</span>
            <h3 style={{ fontFamily: "'Jost', sans-serif", fontWeight: 400, fontSize: "14px", letterSpacing: "0.06em", color: "#F0E8DC", margin: "10px 0 0", lineHeight: 1.5, whiteSpace: "pre-line" }}>{s.title}</h3>
            <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "12px", color: "rgba(240,232,220,0.42)", margin: "14px 0 0", lineHeight: 1.75, maxWidth: "215px" }}>{s.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

// ─── Before / After Slider ────────────────────────────────────────────────────

function BeforeAfterSlider() {
  const [pos, setPos] = useState(78);
  const [dragging, setDragging] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const hasAnimated = useRef(false);

  useEffect(() => {
    if (hasAnimated.current) return;
    hasAnimated.current = true;
    const delay = setTimeout(() => {
      let start: number | null = null;
      const from = 78, to = 45, dur = 2800;
      const ease = (t: number) => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
      const tick = (now: number) => {
        if (!start) start = now;
        const p = Math.min((now - start) / dur, 1);
        setPos(from + (to - from) * ease(p));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, 800);
    return () => clearTimeout(delay);
  }, []);

  const move = (clientX: number) => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    setPos(Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100)));
  };

  return (
    <section style={{ background: "#0E0B08" }}>

      <div
        ref={ref}
        style={{ position: "relative", width: "100%", height: "clamp(340px, 56vh, 680px)", cursor: "ew-resize", userSelect: "none", overflow: "hidden" }}
        onMouseDown={() => setDragging(true)}
        onMouseMove={(e) => dragging && move(e.clientX)}
        onMouseUp={() => setDragging(false)}
        onMouseLeave={() => setDragging(false)}
        onTouchMove={(e) => move(e.touches[0].clientX)}
        onTouchEnd={() => setDragging(false)}
      >
        {/* Before */}
        <img
          src="/images/kitchen-before-cream.jpg"
          alt="Kitchen before NOVA spraying — original finish"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
        />
        {/* After */}
        <div style={{ position: "absolute", inset: 0, clipPath: `inset(0 0 0 ${pos}%)`, transition: dragging ? "none" : "clip-path 0.05s" }}>
          <img
            src="/images/kitchen-after-green.jpg"
            alt="Kitchen after NOVA spraying — sprayed green Victorian cabinetry"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
          />
        </div>

        {/* Labels */}
        <div style={{ position: "absolute", top: 24, left: 24, padding: "5px 14px", background: "rgba(14,11,8,0.6)", backdropFilter: "blur(8px)", border: "1px solid rgba(240,232,220,0.12)", fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "10px", letterSpacing: "0.2em", color: "rgba(240,232,220,0.5)", textTransform: "uppercase" }}>
          Before
        </div>
        <div style={{ position: "absolute", top: 24, right: 24, padding: "5px 14px", background: "rgba(14,11,8,0.6)", backdropFilter: "blur(8px)", border: "1px solid rgba(196,160,88,0.3)", fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "10px", letterSpacing: "0.2em", color: "#C4A058", textTransform: "uppercase" }}>
          After
        </div>

        {/* Handle */}
        <div style={{ position: "absolute", top: 0, bottom: 0, left: `${pos}%`, transform: "translateX(-50%)", pointerEvents: "none" }}>
          <div style={{ position: "absolute", top: 0, bottom: 0, left: "50%", width: "1.5px", background: "rgba(247,244,239,0.7)", transform: "translateX(-50%)" }} />
          <div style={{
            position: "absolute", top: "50%", left: "50%",
            transform: "translate(-50%, -50%)",
            width: "44px", height: "44px", borderRadius: "50%",
            background: "rgba(247,244,239,0.92)",
            display: "flex", alignItems: "center", justifyContent: "center",
            boxShadow: "0 4px 24px rgba(0,0,0,0.4)",
          }}>
            <ChevronLeft size={12} color="#0E0B08" style={{ marginRight: "-2px" }} />
            <ChevronRight size={12} color="#0E0B08" style={{ marginLeft: "-2px" }} />
          </div>
        </div>
      </div>
    </section>
  );
}

// ─── Investment Panel ─────────────────────────────────────────────────────────

const PER_6FT: Partial<Record<ComponentType, true>> = { kickboard: true, cornice: true, pelmet: true };

function InvestmentPanel({ quantities, insideEdges = null, edgeCost = 0 }: {
  quantities: Partial<Record<ComponentType, number>>;
  insideEdges?: boolean | null;
  edgeCost?: number;
}) {
  const subtotal = (Object.keys(quantities) as ComponentType[]).reduce((a, t) => a + (quantities[t] || 0) * PRICES[t], 0);
  const basePrice = Math.round(subtotal * 1.2);
  const edge      = insideEdges === true ? edgeCost : 0;
  const price     = basePrice + edge;
  const saving    = Math.round(price * 4.2);
  const showEdge  = edge > 0;

  const animPrice = useAnimatedNumber(price);
  const animSav   = useAnimatedNumber(saving);
  const animBase  = useAnimatedNumber(basePrice);
  const animEdge  = useAnimatedNumber(edge);
  const [prev, setPrev] = useState(price);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    if (price !== prev) { setPrev(price); setFlash(true); setTimeout(() => setFlash(false), 500); }
  }, [price, prev]);

  const lineItems = GUIDE_STEPS
    .filter(s => (quantities[s.type] || 0) > 0)
    .map(s => ({
      label: s.label,
      qty:   quantities[s.type] || 0,
      per6ft: !!PER_6FT[s.type],
      total: (quantities[s.type] || 0) * PRICES[s.type],
    }));

  const jost = (sz: string, w = 300, a = 1) => ({
    fontFamily: "'Jost', sans-serif", fontWeight: w, fontSize: sz,
    color: `rgba(240,232,220,${a})`,
  } as const);

  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <p style={{ ...jost("9px", 200, 0.28), letterSpacing: "0.24em", textTransform: "uppercase" as const, marginBottom: "24px" }}>
        Your Estimate
      </p>

      {/* ── Price — hero figure ── */}
      <p style={{ ...jost("9px", 200, 0.28), letterSpacing: "0.18em", textTransform: "uppercase" as const, marginBottom: "8px" }}>
        Price
      </p>
      <div style={{
        fontFamily: "'Bodoni Moda', serif", fontSize: "clamp(40px,4.8vw,60px)",
        fontWeight: 300, lineHeight: 1,
        color: price > 0 ? "#C4A058" : "rgba(240,232,220,0.12)",
        transform: flash ? "scale(1.03)" : "scale(1)",
        transition: "transform 0.3s cubic-bezier(0.34,1.56,0.64,1), color 0.5s",
        marginBottom: "6px",
      }}>
        {price > 0 ? `£${animPrice.toLocaleString()}` : "—"}
      </div>
      {price > 0 && (
        <p style={{ ...jost("10px", 300, 0.28), marginBottom: "24px" }}>inc. VAT · estimate only</p>
      )}

      {/* ── Line items ── */}
      {lineItems.length > 0 && (
        <>
          <div style={{ height: "1px", background: "rgba(240,232,220,0.07)", marginBottom: "16px" }} />
          <div style={{ display: "flex", flexDirection: "column", gap: "9px", marginBottom: "20px" }}>
            {lineItems.map(item => (
              <div key={item.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px" }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: "5px", minWidth: 0 }}>
                  <span style={{ ...jost("11px", 300, 0.58) }}>{item.label}</span>
                  <span style={{ ...jost("10px", 300, 0.30), whiteSpace: "nowrap" as const }}>
                    ×{item.qty}{item.per6ft ? " (6ft)" : ""}
                  </span>
                </div>
                <span style={{ ...jost("11px", 300, 0.55), whiteSpace: "nowrap" as const }}>
                  £{item.total.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ── Inside edge refinement — three-line delta ── */}
      {showEdge && (
        <>
          <div style={{ height: "1px", background: "rgba(196,160,88,0.18)", marginBottom: "14px" }} />
          <div style={{ display: "flex", flexDirection: "column", gap: "7px", marginBottom: "14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px" }}>
              <span style={{ ...jost("11px", 300, 0.45) }}>Current estimate</span>
              <span style={{ ...jost("11px", 300, 0.45), whiteSpace: "nowrap" as const }}>£{animBase.toLocaleString()}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px" }}>
              <span style={{ ...jost("11px", 300), color: "rgba(196,160,88,0.85)" }}>Inside edge refinement</span>
              <span style={{ ...jost("11px", 400), color: "#C4A058", whiteSpace: "nowrap" as const }}>+£{animEdge.toLocaleString()}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px", paddingTop: "7px", borderTop: "1px solid rgba(240,232,220,0.07)" }}>
              <span style={{ ...jost("11px", 400, 0.72) }}>Updated estimate</span>
              <span style={{ ...jost("12px", 400, 0.9), whiteSpace: "nowrap" as const }}>£{animPrice.toLocaleString()}</span>
            </div>
          </div>
          <p style={{ ...jost("10px", 300, 0.3), lineHeight: 1.65, fontStyle: "italic" as const, marginBottom: "20px" }}>
            A seamless colour finish, even when your cupboards are open.
          </p>
        </>
      )}

      {/* ── Your saving — small, lower ── */}
      {saving > 0 && (
        <>
          <div style={{ height: "1px", background: "rgba(240,232,220,0.05)", marginBottom: "14px" }} />
          <p style={{ ...jost("10px", 300, 0.30), lineHeight: 1.6 }}>
            Saving vs new kitchen&ensp;
            <span style={{ color: "rgba(196,160,88,0.55)" }}>~£{animSav.toLocaleString()}</span>
          </p>
        </>
      )}

      {price === 0 && (
        <p style={{ marginTop: "12px", ...jost("12px", 300, 0.20), lineHeight: 1.7 }}>
          Select your elements above to see your price.
        </p>
      )}
    </div>
  );
}

// ─── 3D Kitchen Diagram ───────────────────────────────────────────────────────

function Kitchen3D({
  quantities, guideType, onTypeClick,
}: {
  quantities: Partial<Record<ComponentType, number>>;
  guideType: ComponentType | null;
  onTypeClick: (t: ComponentType) => void;
}) {
  const pulse = usePulse();

  // Geometry — oblique cabinet projection
  // Base unit run = 5 cols (col 5 is the tall larder, freestanding)
  const BX = 60, UW = 88;
  const RUN = UW * 5;        // base/wall run width = 440
  const LRDX = BX + RUN;     // larder left x = 500
  const RX = LRDX + UW;      // full right edge = 588
  const BY_BOT = 434;         // base unit floor
  const KICK_H = 18;          // kickboard height
  const WT_Y = 256, WT_H = 16;
  const BU_Y = WT_Y + WT_H;  // = 272
  const unitH = BY_BOT - BU_Y; // = 162
  const DDX = 52, DDY = -26;
  const WX = BX + DDX;        // wall unit left x = 112
  const WY_BOT = 172;         // wall unit bottom; back-worktop at WT_Y+DDY=230 → gap=58px
  const WY_TOP = 44;           // wall unit top
  const WH = WY_BOT - WY_TOP; // = 128
  const CORN_H = 13;           // cornice/pelmet bar height
  // Tall larder: floor-to-ceiling full-height unit
  const LRD_TOP = WY_TOP - CORN_H; // aligns with cornice top
  const LRD_H = BY_BOT - LRD_TOP;  // full height = ~403px

  const gold  = (a: number) => `rgba(196,160,88,${a.toFixed(2)})`;
  const cream = (a: number) => `rgba(240,232,220,${a.toFixed(2)})`;

  const elStyle = (type: ComponentType, order: number) => {
    const qty = quantities[type] || 0;
    const isLit = order < qty;
    const isGuide = type === guideType;
    const fa = isGuide ? 0.09 + pulse * 0.14 : isLit ? 0.16 : 0.10;
    const sa = isGuide ? 0.34 + pulse * 0.52 : isLit ? 0.64 : 0.18;
    const active = isGuide || isLit;
    return { fill: active ? gold(fa) : cream(fa), stroke: active ? gold(sa) : cream(sa), sw: isGuide ? 0.9 : 0.65, active };
  };

  const para     = (x: number, y: number, w: number) =>
    `M${x},${y} L${x+DDX},${y+DDY} L${x+w+DDX},${y+DDY} L${x+w},${y} Z`;
  const sideFace = (x: number, y: number, h: number) =>
    `M${x},${y} L${x+DDX},${y+DDY} L${x+DDX},${y+h+DDY} L${x},${y+h} Z`;

  // Wall unit columns — only 5 (col 5 slot is the tall larder)
  const wallCols: { type: ComponentType; order: number }[] = [
    { type: "wall_door", order: 0 },
    { type: "glass",     order: 0 },
    { type: "wall_door", order: 1 },
    { type: "wall_door", order: 2 },
    { type: "glass",     order: 1 },
  ];

  const drH  = [unitH * 0.28, unitH * 0.28, unitH * 0.44]; // 3-drawer bank (col 1)
  const drH2 = [unitH * 0.42, unitH * 0.58];                // 2-drawer bank (col 4)

  // Second larder: dummy non-selectable unit for visualisation
  const LRDX2 = LRDX + UW + 6; // second larder left x (6px gap from first)
  const LRD2_W = UW;            // same width

  return (
    <svg viewBox="0 0 870 475" style={{ width: "100%", maxHeight: 440 }}>
      <defs>
        <filter id="glow3d" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3.5" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <filter id="glow3d-sm" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      {/* ── Back wall panel behind wall units ── */}
      <rect x={WX} y={WY_TOP - CORN_H - 4} width={RUN} height={WY_BOT - WY_TOP + CORN_H + 4}
        fill="rgba(240,232,220,0.018)" stroke="rgba(240,232,220,0.045)" strokeWidth="0.5" />

      {/* ── CORNICE — clickable bar above wall units ── */}
      {(() => {
        const s = elStyle("cornice", 0);
        return (
          <g onClick={() => onTypeClick("cornice")} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d-sm)" : undefined}>
            {/* front face bar — spans wall units + both larders */}
            <rect x={WX} y={WY_TOP - CORN_H} width={LRDX2 + LRD2_W - WX} height={CORN_H}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} />
          </g>
        );
      })()}


      {/* ── Wall unit fronts ── */}
      {wallCols.map((col, ci) => {
        const s = elStyle(col.type, col.order);
        const fx = WX + ci * UW;
        const isGlass = col.type === "glass";
        return (
          <g key={`wf${ci}`} onClick={() => onTypeClick(col.type)} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d)" : undefined}>
            <rect x={fx} y={WY_TOP} width={UW} height={WH}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} rx="0.5" />
            {isGlass && (() => {
              // glass panel ends 26px from bottom so handle knob at WH-13 sits on outer frame
              const gTop = WY_TOP + 9, gBot = WY_TOP + WH - 26, gH = gBot - gTop;
              const gL = fx + 9, gR = fx + UW - 9;
              return <>
                {/* glass pane frame */}
                <rect x={gL} y={gTop} width={gR - gL} height={gH} rx="1"
                  fill={cream(s.active ? 0.06 : 0.03)} stroke={cream(s.active ? 0.28 : 0.14)} strokeWidth="0.8" />
                {/* horizontal muntins — thirds within the glass */}
                <line x1={gL} y1={gTop + gH * 0.33} x2={gR} y2={gTop + gH * 0.33}
                  stroke={cream(s.active ? 0.22 : 0.10)} strokeWidth="0.7" />
                <line x1={gL} y1={gTop + gH * 0.66} x2={gR} y2={gTop + gH * 0.66}
                  stroke={cream(s.active ? 0.22 : 0.10)} strokeWidth="0.7" />
                {/* vertical centre muntin */}
                <line x1={fx + UW / 2} y1={gTop} x2={fx + UW / 2} y2={gBot}
                  stroke={cream(s.active ? 0.22 : 0.10)} strokeWidth="0.7" />
              </>;
            })()}
            {/* handle — lower-right corner */}
            <circle cx={fx + UW - 11} cy={WY_TOP + WH - 13} r={3.5}
              fill={cream(s.active ? 0.22 : 0.12)} stroke={cream(s.active ? 0.40 : 0.22)} strokeWidth="0.7" />
          </g>
        );
      })}

      {/* ── PELMET — clickable strip below wall units (light pelmet) ── */}
      {(() => {
        const s = elStyle("pelmet", 0);
        return (
          <g onClick={() => onTypeClick("pelmet")} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d-sm)" : undefined}>
            <rect x={WX} y={WY_BOT} width={RUN} height={10}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} />
          </g>
        );
      })()}

      {/* ── Splashback ── */}
      <rect x={WX} y={WY_BOT + 10} width={RUN} height={WT_Y + DDY - WY_BOT - 10}
        fill="rgba(240,232,220,0.028)" stroke="rgba(240,232,220,0.035)" strokeWidth="0.3" />
      {[0, 1, 2, 3, 4].map(i => (
        <line key={`sb${i}`}
          x1={WX + i * (RUN / 4)} y1={WY_BOT + 14}
          x2={WX + i * (RUN / 4)} y2={WT_Y + DDY - 4}
          stroke="rgba(240,232,220,0.038)" strokeWidth="0.4" />
      ))}

      {/* ── Larder backing — drawn before larder doors so clicks reach them ── */}
      <rect x={LRDX} y={LRD_TOP} width={UW} height={LRD_H} fill="rgba(14,12,9,0.70)" />

      {/* ── TALL LARDER — full-height unit (clickable as larder) ── */}
      {(() => {
        const s = elStyle("larder", 0);
        const doorA_H = Math.round(LRD_H * 0.58); // upper door
        const doorB_H = LRD_H - doorA_H;           // lower door
        return (
          <g onClick={() => onTypeClick("larder")} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d)" : undefined}>
            {/* upper door */}
            <rect x={LRDX} y={LRD_TOP} width={UW} height={doorA_H}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} rx="0.5" />
            <circle cx={LRDX + UW - 11} cy={LRD_TOP + doorA_H - 14} r={3.5}
              fill={cream(s.active ? 0.22 : 0.12)} stroke={cream(s.active ? 0.40 : 0.22)} strokeWidth="0.7" />
            {/* lower door */}
            <rect x={LRDX} y={LRD_TOP + doorA_H} width={UW} height={doorB_H}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} rx="0.5" />
            <circle cx={LRDX + UW - 11} cy={LRD_TOP + doorA_H + doorB_H - 14} r={3.5}
              fill={cream(s.active ? 0.22 : 0.12)} stroke={cream(s.active ? 0.40 : 0.22)} strokeWidth="0.7" />
            {/* mid-rail divider */}
            <line x1={LRDX + 1} y1={LRD_TOP + doorA_H} x2={LRDX + UW - 1} y2={LRD_TOP + doorA_H}
              stroke={s.stroke} strokeWidth="0.7" />
            {/* vent slots at top */}
            {[0, 1, 2].map(i => (
              <line key={i}
                x1={LRDX + 14 + i * 12} y1={LRD_TOP + 8}
                x2={LRDX + 22 + i * 12} y2={LRD_TOP + 8}
                stroke={cream(s.active ? 0.20 : 0.08)} strokeWidth="0.8" strokeLinecap="round" />
            ))}
          </g>
        );
      })()}


      {/* ── Worktop top surface (cols 0–4 only) ── */}
      <path d={para(BX, WT_Y, RUN)}
        fill="rgba(240,232,220,0.08)" stroke="rgba(240,232,220,0.22)" strokeWidth="0.7" />

      {/* ── Left end panel ── */}
      {(() => {
        const s = elStyle("end_panel", 0);
        return (
          <g onClick={() => onTypeClick("end_panel")} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d-sm)" : undefined}>
            <path d={sideFace(BX, WT_Y, unitH + WT_H)}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} />
          </g>
        );
      })()}

      {/* ── Worktop front face ── */}
      <rect x={BX} y={WT_Y} width={RUN} height={WT_H}
        fill="rgba(240,232,220,0.09)" stroke="rgba(240,232,220,0.24)" strokeWidth="0.7" />

      {/* ── Base unit backing — drawn here so base doors render on top of it ── */}
      <rect x={BX} y={BU_Y} width={RUN} height={unitH} fill="rgba(14,12,9,0.70)" />

      {/* ── Base units ── */}

      {/* Col 0: base_door */}
      {(() => {
        const s = elStyle("base_door", 0);
        return (
          <g onClick={() => onTypeClick("base_door")} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d)" : undefined}>
            <rect x={BX} y={BU_Y} width={UW} height={unitH}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} rx="0.5" />
            <circle cx={BX + UW - 11} cy={BU_Y + 14} r={3.5}
              fill={cream(s.active ? 0.22 : 0.12)} stroke={cream(s.active ? 0.40 : 0.22)} strokeWidth="0.7" />
          </g>
        );
      })()}

      {/* Col 1: drawer bank */}
      {drH.map((dh, di) => {
        const s = elStyle("drawer", di);
        const dy = BU_Y + drH.slice(0, di).reduce((a, b) => a + b, 0);
        const cx = BX + UW + UW / 2;
        return (
          <g key={`dr${di}`} onClick={() => onTypeClick("drawer")} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d-sm)" : undefined}>
            <rect x={BX + UW} y={dy} width={UW} height={dh}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} rx="0.5" />
            <circle cx={BX + UW + UW / 2} cy={dy + dh / 2} r={3}
              fill={cream(s.active ? 0.22 : 0.12)} stroke={cream(s.active ? 0.40 : 0.22)} strokeWidth="0.7" />
          </g>
        );
      })}

      {/* Col 2: OVEN (decorative only — hardcoded neutral, never inherits base_door selection) */}
      {(() => {
        const ox = BX + UW * 2;
        const ctrlH = 22;
        const doorY = BU_Y + ctrlH;
        const doorH = unitH - ctrlH;
        const oFill = cream(0.10);
        const oStr  = cream(0.18);
        return (
          <g style={{ pointerEvents: "none" }}>
            <rect x={ox} y={BU_Y} width={UW} height={ctrlH}
              fill={cream(0.07)} stroke={oStr} strokeWidth="0.65" />
            {[ox + 16, ox + 32, ox + 52, ox + 68].map((dx, i) => (
              <circle key={i} cx={dx} cy={BU_Y + ctrlH / 2} r={5}
                fill={cream(0.10)} stroke={oStr} strokeWidth="0.6" />
            ))}
            <rect x={ox} y={doorY} width={UW} height={doorH}
              fill={oFill} stroke={oStr} strokeWidth="0.65" rx="0.5" />
            <rect x={ox + 8} y={doorY + 10} width={UW - 16} height={doorH - 26} rx="2"
              fill={cream(0.05)} stroke={oStr} strokeWidth="0.5" />
          </g>
        );
      })()}

      {/* Col 3: base_door */}
      {(() => {
        const s = elStyle("base_door", 2);
        const bx3 = BX + UW * 3;
        return (
          <g onClick={() => onTypeClick("base_door")} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d)" : undefined}>
            <rect x={bx3} y={BU_Y} width={UW} height={unitH}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} rx="0.5" />
            <circle cx={bx3 + UW - 11} cy={BU_Y + 14} r={3.5}
              fill={cream(s.active ? 0.22 : 0.12)} stroke={cream(s.active ? 0.40 : 0.22)} strokeWidth="0.7" />
          </g>
        );
      })()}

      {/* Col 4: drawer bank 2 */}
      {drH2.map((dh, di) => {
        const s = elStyle("drawer", di + 3);
        const dy = BU_Y + drH2.slice(0, di).reduce((a, b) => a + b, 0);
        const cx = BX + UW * 4 + UW / 2;
        return (
          <g key={`dr2-${di}`} onClick={() => onTypeClick("drawer")} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d-sm)" : undefined}>
            <rect x={BX + UW * 4} y={dy} width={UW} height={dh}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} rx="0.5" />
            <circle cx={BX + UW * 4 + UW / 2} cy={dy + dh / 2} r={3}
              fill={cream(s.active ? 0.22 : 0.12)} stroke={cream(s.active ? 0.40 : 0.22)} strokeWidth="0.7" />
          </g>
        );
      })}

      {/* ── KICKBOARD — runs under base units AND tall larder ── */}
      {(() => {
        const s = elStyle("kickboard", 0);
        const kw = LRDX2 + LRD2_W - BX; // extends to right edge of second larder
        return (
          <g onClick={() => onTypeClick("kickboard")} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d-sm)" : undefined}>
            <rect x={BX} y={BY_BOT} width={kw} height={KICK_H}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} />
          </g>
        );
      })()}

      {/* ── Second larder backing ── */}
      <rect x={LRDX2} y={LRD_TOP} width={LRD2_W} height={LRD_H} fill="rgba(14,12,9,0.70)" />

      {/* ── SECOND TALL LARDER — selectable (larder order 1, lights when qty ≥ 2) ── */}
      {(() => {
        const s = elStyle("larder", 1);
        const doorA_H = Math.round(LRD_H * 0.58);
        const doorB_H = LRD_H - doorA_H;
        return (
          <g onClick={() => onTypeClick("larder")} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d)" : undefined}>
            {/* upper door */}
            <rect x={LRDX2} y={LRD_TOP} width={LRD2_W} height={doorA_H}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} rx="0.5" />
            <circle cx={LRDX2 + LRD2_W - 11} cy={LRD_TOP + doorA_H - 14} r={3.5}
              fill={cream(s.active ? 0.22 : 0.12)} stroke={cream(s.active ? 0.40 : 0.22)} strokeWidth="0.7" />
            {/* lower door */}
            <rect x={LRDX2} y={LRD_TOP + doorA_H} width={LRD2_W} height={doorB_H}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} rx="0.5" />
            <circle cx={LRDX2 + LRD2_W - 11} cy={LRD_TOP + doorA_H + doorB_H - 14} r={3.5}
              fill={cream(s.active ? 0.22 : 0.12)} stroke={cream(s.active ? 0.40 : 0.22)} strokeWidth="0.7" />
            {/* mid-rail divider */}
            <line x1={LRDX2 + 1} y1={LRD_TOP + doorA_H} x2={LRDX2 + LRD2_W - 1} y2={LRD_TOP + doorA_H}
              stroke={s.stroke} strokeWidth="0.7" />
          </g>
        );
      })()}

      {/* ── Right end panel (side of second larder) ── */}
      {(() => {
        const s = elStyle("end_panel", 1);
        return (
          <g onClick={() => onTypeClick("end_panel")} style={{ cursor: "pointer" }}
            filter={s.active ? "url(#glow3d-sm)" : undefined}>
            <path d={sideFace(LRDX2 + LRD2_W, LRD_TOP, LRD_H)}
              fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} />
          </g>
        );
      })()}

      {/* ── Floor line ── */}
      <line x1={BX} y1={BY_BOT + KICK_H} x2={LRDX2 + LRD2_W + DDX} y2={BY_BOT + KICK_H}
        stroke="rgba(240,232,220,0.07)" strokeWidth="0.6" />
    </svg>
  );
}

// ─── Inside Edge Diagram ──────────────────────────────────────────────────────

/**
 * Close-up of one open wall cabinet, drawn as a solid box rather than a flat
 * elevation: the carcass shows its top and right side, so the door in front of
 * it reads as a door and not as a side panel.
 *
 * Only the front-facing rim around the opening is gold. Carcass walls, back
 * panel and shelves stay dark, so what is and isn't included reads at a glance.
 */
function CabinetEdge3D({ selected, isMobile }: { selected: boolean; isMobile: boolean }) {
  const pulse = usePulse();

  const gold  = (a: number) => `rgba(196,160,88,${a.toFixed(2)})`;
  const cream = (a: number) => `rgba(240,232,220,${a.toFixed(2)})`;

  // ── Real 3-D, not an oblique cheat ──────────────────────────────────────────
  // Model space: x right, y up, z towards the viewer. z = 0 is the carcass front
  // plane. Everything goes through one perspective camera, so receding edges
  // converge and — crucially — the open door genuinely sits nearer the lens than
  // the box, which is what makes it read as a door rather than a side panel.
  const W = 216, H = 208, DEP = 124, T = 13;   // carcass size + panel thickness
  const YAW = (-24 * Math.PI) / 180;           // turn the right-hand side into view
  const PITCH = (12 * Math.PI) / 180;          // look slightly down onto the top
  const CAM = 780, FOCAL = 840, CX = 330, CY = 210;

  const cyw = Math.cos(YAW), syw = Math.sin(YAW);
  const cpt = Math.cos(PITCH), spt = Math.sin(PITCH);

  type P3 = [number, number, number];
  const project = ([x, y, z]: P3): [number, number] => {
    const X = x * cyw + z * syw;
    const Zy = -x * syw + z * cyw;
    const Y = y * cpt - Zy * spt;
    const Z = y * spt + Zy * cpt;
    const k = FOCAL / (CAM - Z);
    return [CX + X * k, CY - Y * k];
  };
  const face = (...pts: P3[]) =>
    "M" + pts.map((p) => project(p).map((n) => n.toFixed(1)).join(",")).join(" L") + " Z";

  const HW = W / 2, HH = H / 2;          // half width / height
  const IW = HW - T, IH = HH - T;        // opening half-extents
  const BZ = -DEP + T;                   // inner face of the back panel

  // ── Door: hinged on the carcass's front-left edge and swung past 90° so it
  // clears the opening. At that angle a real door shows its inner face and its
  // hinges — which is precisely the cue that removes any ambiguity.
  const ANG = (105 * Math.PI) / 180;
  const DW = 190, DT = 11;                        // leaf width / thickness
  const dx = Math.cos(ANG), dz = Math.sin(ANG);   // along the leaf, from the hinge
  const nx = -Math.sin(ANG), nz = Math.cos(ANG);  // leaf normal (outer face)
  /** u = distance from the hinge, t = through the leaf thickness. */
  const D = (u: number, y: number, t = 0): P3 => [-HW + u * dx + t * nx, y, u * dz + t * nz];

  const shelfYs = [H / 6, -H / 6];
  const rim =
    `${face([-HW, HH, 0], [HW, HH, 0], [HW, -HH, 0], [-HW, -HH, 0])} ` +
    `${face([-IW, IH, 0], [IW, IH, 0], [IW, -IH, 0], [-IW, -IH, 0])}`;

  const rimStroke = selected ? gold(0.74 + pulse * 0.12) : gold(0.5);
  const LABEL = isMobile ? 18 : 12;
  const rimAnchor = project([HW - T / 2, HH * 0.34, 0]);
  const doorAnchor = project(D(DW * 0.5, -HH, 0));

  return (
    <svg viewBox="0 0 700 420" style={{ width: "100%", maxHeight: 372 }}>
      <defs>
        {/* Kept tight — a wider blur reads as neon tubing rather than sprayed gold. */}
        <filter id="edgeGlow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="2.6" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <filter id="softShadow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
        {/* Sprayed-finish falloff on the rim: light from the upper left. */}
        <linearGradient id="rimGrad" x1="0" y1="0" x2="0.85" y2="1">
          <stop offset="0%"   stopColor={selected ? gold(0.62) : gold(0.30)} />
          <stop offset="45%"  stopColor={selected ? gold(0.40) : gold(0.19)} />
          <stop offset="100%" stopColor={selected ? gold(0.26) : gold(0.12)} />
        </linearGradient>
        <linearGradient id="topGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={cream(0.085)} /><stop offset="100%" stopColor={cream(0.035)} />
        </linearGradient>
        <linearGradient id="sideGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={cream(0.055)} /><stop offset="100%" stopColor={cream(0.02)} />
        </linearGradient>
        <linearGradient id="doorGrad" x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0%" stopColor={cream(0.145)} /><stop offset="100%" stopColor={cream(0.075)} />
        </linearGradient>
        {/* Interior falls away into the dark towards the back. */}
        <radialGradient id="innerGrad" cx="0.62" cy="0.42" r="0.75">
          <stop offset="0%" stopColor="rgba(24,19,13,0.95)" /><stop offset="100%" stopColor="rgba(6,5,4,1)" />
        </radialGradient>
      </defs>

      {/* ── Contact shadow, so the unit sits in space rather than floating ── */}
      <ellipse cx={CX + 6} cy={project([0, -HH, 0])[1] + 26} rx={148} ry={17}
        fill="rgba(0,0,0,0.55)" filter="url(#softShadow)" />

      {/* ── Carcass exterior: top and right-hand side ── */}
      <path d={face([-HW, HH, 0], [HW, HH, 0], [HW, HH, -DEP], [-HW, HH, -DEP])}
        fill="url(#topGrad)" stroke={cream(0.17)} strokeWidth="0.9" />
      <path d={face([HW, HH, 0], [HW, HH, -DEP], [HW, -HH, -DEP], [HW, -HH, 0])}
        fill="url(#sideGrad)" stroke={cream(0.14)} strokeWidth="0.9" />

      {/* ── Interior. Base fill first so nothing shows through, then only the
             surfaces a viewer at this angle would actually see. ── */}
      <path d={face([-IW, IH, 0], [IW, IH, 0], [IW, -IH, 0], [-IW, -IH, 0])} fill="url(#innerGrad)" />
      <path d={face([-IW, IH, BZ], [IW, IH, BZ], [IW, -IH, BZ], [-IW, -IH, BZ])}
        fill="rgba(9,7,5,0.96)" stroke={cream(0.07)} strokeWidth="0.6" />
      <path d={face([-IW, IH, 0], [-IW, IH, BZ], [-IW, -IH, BZ], [-IW, -IH, 0])}
        fill="rgba(20,16,11,0.85)" stroke={cream(0.08)} strokeWidth="0.6" />
      <path d={face([-IW, -IH, 0], [IW, -IH, 0], [IW, -IH, BZ], [-IW, -IH, BZ])}
        fill="rgba(15,12,8,0.9)" stroke={cream(0.08)} strokeWidth="0.6" />

      {/* ── Shelves: solid boards with a visible front edge, kept dark because
             they are explicitly NOT part of the upgrade ── */}
      {shelfYs.map((ys) => (
        <g key={ys}>
          <path d={face([-IW, ys + 4.5, BZ], [IW, ys + 4.5, BZ], [IW, ys + 4.5, -8], [-IW, ys + 4.5, -8])}
            fill="rgba(26,21,15,0.95)" stroke={cream(0.10)} strokeWidth="0.6" />
          <path d={face([-IW, ys + 4.5, -8], [IW, ys + 4.5, -8], [IW, ys - 4.5, -8], [-IW, ys - 4.5, -8])}
            fill="rgba(17,14,10,0.95)" stroke={cream(0.13)} strokeWidth="0.6" />
        </g>
      ))}

      {/* ── The rim: the front edges of the four carcass panels, and the only
             thing this step sells ── */}
      <path d={rim} fillRule="evenodd" fill="url(#rimGrad)"
        stroke={rimStroke} strokeWidth={selected ? 1.6 : 1}
        filter={selected ? "url(#edgeGlow)" : undefined} />
      <path d={face([-IW, IH, 0], [IW, IH, 0], [IW, -IH, 0], [-IW, -IH, 0])}
        fill="none" stroke={selected ? gold(0.78) : gold(0.34)} strokeWidth="0.9" />

      {/* ── Open door. Its free edge is ~180 units nearer the camera than the
             carcass front, so perspective alone sells the swing. ── */}
      <g>
        <path d={face(D(0, HH), D(DW, HH), D(DW, HH, DT), D(0, HH, DT))}
          fill={cream(0.075)} stroke={cream(0.26)} strokeWidth="0.8" />
        <path d={face(D(DW, HH), D(DW, -HH), D(DW, -HH, DT), D(DW, HH, DT))}
          fill={cream(0.19)} stroke={cream(0.34)} strokeWidth="0.8" />
        <path d={face(D(0, HH), D(DW, HH), D(DW, -HH), D(0, -HH))}
          fill="url(#doorGrad)" stroke={cream(0.42)} strokeWidth="1.1" />
        {/* frame rails/stiles — visible on the back of a painted shaker door */}
        <path d={face(D(26, HH - 26), D(DW - 26, HH - 26), D(DW - 26, -HH + 26), D(26, -HH + 26))}
          fill="none" stroke={cream(0.24)} strokeWidth="0.8" />
        {/* hinges, correctly mounted on the inner face beside the hinge stile */}
        {[HH - 46, -HH + 46].map((hy) => (
          <path key={hy} d={face(D(9, hy + 12, -2), D(34, hy + 12, -2), D(34, hy - 12, -2), D(9, hy - 12, -2))}
            fill={cream(0.44)} stroke={cream(0.58)} strokeWidth="0.7" />
        ))}
      </g>

      {/* ── Labels: gold for what the upgrade covers, neutral for what it doesn't ── */}
      <line x1={rimAnchor[0]} y1={rimAnchor[1]} x2={rimAnchor[0] + 78} y2={rimAnchor[1] - 34}
        stroke={selected ? gold(0.55) : cream(0.16)} strokeWidth="0.8" />
      <circle cx={rimAnchor[0] + 78} cy={rimAnchor[1] - 34} r="2.4"
        fill={selected ? gold(0.8) : cream(0.24)} />
      <text x={rimAnchor[0] + 87} y={rimAnchor[1] - 29}
        fontFamily="'Jost', sans-serif" fontWeight={300} fontSize={LABEL} letterSpacing="0.09em"
        fill={selected ? gold(0.88) : cream(0.34)}>
        Inner rim
      </text>

      <line x1={doorAnchor[0]} y1={doorAnchor[1]} x2={doorAnchor[0]} y2={doorAnchor[1] + 30}
        stroke={cream(0.16)} strokeWidth="0.8" />
      <circle cx={doorAnchor[0]} cy={doorAnchor[1] + 30} r="2.4" fill={cream(0.24)} />
      <text x={doorAnchor[0] - 46} y={doorAnchor[1] + 30 + LABEL + 6}
        fontFamily="'Jost', sans-serif" fontWeight={300} fontSize={LABEL} letterSpacing="0.09em"
        fill={cream(0.34)}>
        Door, already included
      </text>
    </svg>
  );
}
/**
 * The two-way choice under the diagram. Neither option is preselected — `value`
 * stays null until the customer commits, so the paid upgrade is never opt-out.
 */
function InsideEdgeOptions({ value, onChange, edgeCost, available, isMobile }: {
  value: boolean | null;
  onChange: (v: boolean) => void;
  edgeCost: number;
  available: boolean;
  isMobile: boolean;
}) {
  const card = (on: boolean, disabled = false): React.CSSProperties => ({
    display: "flex", alignItems: "flex-start", gap: "13px",
    width: "100%", textAlign: "left",
    padding: isMobile ? "16px" : "18px 20px",
    background: on ? "rgba(196,160,88,0.12)" : "rgba(240,232,220,0.02)",
    border: `1px solid ${on ? "rgba(196,160,88,0.70)" : "rgba(240,232,220,0.10)"}`,
    borderRadius: "3px",
    cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.42 : 1,
    boxShadow: on ? "0 0 26px rgba(196,160,88,0.10)" : "none",
    transition: "background 0.25s, border-color 0.25s, box-shadow 0.25s",
  });

  const dot = (on: boolean) => (
    <span style={{
      width: "15px", height: "15px", borderRadius: "50%", flexShrink: 0, marginTop: "2px",
      border: `1px solid ${on ? "#C4A058" : "rgba(240,232,220,0.25)"}`,
      display: "flex", alignItems: "center", justifyContent: "center",
      transition: "border-color 0.25s",
    }}>
      {on && <span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#C4A058" }} />}
    </span>
  );

  const title = (on: boolean): React.CSSProperties => ({
    fontFamily: "'Jost', sans-serif", fontWeight: 400, fontSize: "10px",
    letterSpacing: "0.18em", textTransform: "uppercase",
    color: on ? "#C4A058" : "#F0E8DC", transition: "color 0.25s",
  });
  const body: React.CSSProperties = {
    fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "12px",
    color: "rgba(240,232,220,0.42)", lineHeight: 1.6, margin: "7px 0 0",
  };

  return (
    <div style={{ marginTop: "22px" }}>
      <p style={{ fontFamily: "'Bodoni Moda', serif", fontSize: "19px", fontWeight: 300, color: "#F0E8DC", margin: "0 0 14px" }}>
        Complete the finish?
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <button type="button" onClick={() => onChange(false)} style={card(value === false)}>
          {dot(value === false)}
          <span style={{ minWidth: 0 }}>
            <span style={{ ...title(value === false), display: "block" }}>Standard Finish</span>
            <p style={body}>Doors, drawer fronts and exterior cabinet surfaces.</p>
          </span>
        </button>

        <button type="button" onClick={() => available && onChange(true)} disabled={!available} style={card(value === true, !available)}>
          {dot(value === true)}
          <span style={{ minWidth: 0, flex: 1 }}>
            <span style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
              <span style={title(value === true)}>Add Inside Edges — +20%</span>
              {available && (
                <span style={{ fontFamily: "'Jost', sans-serif", fontWeight: 400, fontSize: "13px", color: "#C4A058", whiteSpace: "nowrap" }}>
                  +£{edgeCost.toLocaleString()}
                </span>
              )}
            </span>
            <p style={body}>Visible inner cabinet rims sprayed to match your kitchen colour.</p>
            <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "10px", letterSpacing: "0.04em", color: "rgba(196,160,88,0.65)", margin: "8px 0 0" }}>
              {available
                ? "+20% to selected door preparation and spraying"
                : "Needs kitchen, base, tall or glass cabinet doors — none selected yet."}
            </p>
          </span>
        </button>
      </div>

      <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "11px", color: "rgba(240,232,220,0.28)", lineHeight: 1.7, margin: "14px 0 0", maxWidth: "520px" }}>
        Includes the visible front edges of cabinet openings only. Shelves and full cabinet interiors are not included.
      </p>
    </div>
  );
}

// ─── Quote Modal ──────────────────────────────────────────────────────────────

function StepLabel({ steps, current }: { steps: string[]; current: number }) {
  const isMob = useIsMobile();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0" }}>
      {steps.map((s, i) => (
        <div key={s} style={{ display: "flex", alignItems: "center" }}>
          {i > 0 && <div style={{ width: isMob ? "16px" : "28px", height: "1px", background: i <= current ? "rgba(196,160,88,0.4)" : "rgba(240,232,220,0.1)" }} />}
          <div style={{ display: "flex", alignItems: "center", gap: isMob ? "0" : "6px" }}>
            <div style={{
              width: "6px", height: "6px", borderRadius: "50%",
              background: i < current ? "#C4A058" : i === current ? "rgba(196,160,88,0.8)" : "rgba(240,232,220,0.15)",
              boxShadow: i === current ? "0 0 6px rgba(196,160,88,0.5)" : "none",
              transition: "all 0.4s",
            }} />
            {!isMob && (
              <span style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "9px", letterSpacing: "0.14em", textTransform: "uppercase", color: i === current ? "rgba(240,232,220,0.6)" : "rgba(240,232,220,0.22)", transition: "color 0.3s" }}>
                {s}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Booking Calendar ─────────────────────────────────────────────────────────

const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

function BookingCalendar({ selected, onChange }: { selected: Date | null; onChange: (d: Date | null) => void }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); }
    else setViewMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); }
    else setViewMonth((m) => m + 1);
  };

  // First day of month (0=Sun…6=Sat) → convert to Mon-based grid offset
  const firstDow = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun
  const offset = (firstDow + 6) % 7; // Mon=0
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  // Can we go back? Don't allow before current month
  const isCurrentMonth = viewYear === today.getFullYear() && viewMonth === today.getMonth();

  const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  // Pad to full weeks
  while (cells.length % 7 !== 0) cells.push(null);

  const isDisabled = (day: number) => {
    const d = new Date(viewYear, viewMonth, day);
    if (d < today) return true;
    const dow = d.getDay();
    return dow === 0; // disable Sundays
  };

  const isSelected = (day: number) => {
    if (!selected) return false;
    return selected.getFullYear() === viewYear && selected.getMonth() === viewMonth && selected.getDate() === day;
  };

  const isToday = (day: number) => {
    return today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === day;
  };

  const handleDay = (day: number) => {
    if (isDisabled(day)) return;
    const d = new Date(viewYear, viewMonth, day);
    if (isSelected(day)) { onChange(null); return; }
    onChange(d);
  };

  const gold = (a: number) => `rgba(196,160,88,${a})`;
  const cream = (a: number) => `rgba(240,232,220,${a})`;

  return (
    <div style={{ background: "rgba(240,232,220,0.025)", border: "1px solid rgba(240,232,220,0.09)", borderRadius: "2px", padding: "20px 18px", userSelect: "none" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "18px" }}>
        <button type="button" onClick={prevMonth} disabled={isCurrentMonth}
          style={{ background: "none", border: "none", cursor: isCurrentMonth ? "default" : "pointer", color: isCurrentMonth ? cream(0.15) : cream(0.45), padding: "4px 8px", fontSize: "14px", transition: "color 0.15s" }}
          onMouseEnter={(e) => { if (!isCurrentMonth) (e.currentTarget as HTMLElement).style.color = "#C4A058"; }}
          onMouseLeave={(e) => { if (!isCurrentMonth) (e.currentTarget as HTMLElement).style.color = cream(0.45); }}>
          ‹
        </button>
        <span style={{ fontFamily: "'Bodoni Moda', serif", fontStyle: "italic", fontSize: "15px", fontWeight: 300, color: "#F0E8DC", letterSpacing: "0.04em" }}>
          {MONTHS[viewMonth]} {viewYear}
        </span>
        <button type="button" onClick={nextMonth}
          style={{ background: "none", border: "none", cursor: "pointer", color: cream(0.45), padding: "4px 8px", fontSize: "14px", transition: "color 0.15s" }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = "#C4A058"; }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = cream(0.45); }}>
          ›
        </button>
      </div>
      {/* Day labels */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: "2px", marginBottom: "6px" }}>
        {DAYS.map((d) => (
          <div key={d} style={{ textAlign: "center", fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "9px", letterSpacing: "0.12em", textTransform: "uppercase", color: cream(0.22), padding: "4px 0" }}>
            {d}
          </div>
        ))}
      </div>
      {/* Day grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: "2px" }}>
        {cells.map((day, i) => {
          if (!day) return <div key={`e${i}`} />;
          const disabled = isDisabled(day);
          const sel = isSelected(day);
          const tod = isToday(day);
          return (
            <button
              key={day}
              type="button"
              onClick={() => handleDay(day)}
              disabled={disabled}
              style={{
                background: sel ? gold(0.18) : "transparent",
                border: sel ? `1px solid ${gold(0.6)}` : tod ? `1px solid ${cream(0.18)}` : "1px solid transparent",
                borderRadius: "2px",
                color: disabled ? cream(0.15) : sel ? "#C4A058" : tod ? cream(0.8) : cream(0.55),
                fontFamily: "'Jost', sans-serif",
                fontWeight: sel ? 400 : 300,
                fontSize: "12px",
                padding: "7px 0",
                cursor: disabled ? "default" : "pointer",
                transition: "all 0.12s",
                textDecoration: disabled ? "line-through" : "none",
                textDecorationColor: cream(0.1),
              }}
              onMouseEnter={(e) => { if (!disabled && !sel) (e.currentTarget as HTMLElement).style.background = cream(0.06); }}
              onMouseLeave={(e) => { if (!disabled && !sel) (e.currentTarget as HTMLElement).style.background = "transparent"; }}
            >
              {day}
            </button>
          );
        })}
      </div>
      {/* Selected display */}
      {selected && (
        <div style={{ marginTop: "14px", paddingTop: "12px", borderTop: "1px solid rgba(240,232,220,0.07)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "11px", color: gold(0.75) }}>
            {selected.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </span>
          <button type="button" onClick={() => onChange(null)}
            style={{ background: "none", border: "none", cursor: "pointer", fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "9px", letterSpacing: "0.1em", textTransform: "uppercase", color: cream(0.25), textDecoration: "underline", textUnderlineOffset: "3px" }}>
            Clear
          </button>
        </div>
      )}
    </div>
  );
}

function QuoteModal({ onClose, closing }: { onClose: () => void; closing?: boolean }) {
  const isMobile = useIsMobile();
  const [step, setStep] = useState<QuoteStep>("welcome");
  const [welcomeLeaving, setWelcomeLeaving] = useState(false);
  const [guideStep, setGuideStep] = useState(0);
  const [quantities, setQuantities] = useState<Partial<Record<ComponentType, number>>>({});
  const [finish, setFinish] = useState<FinishType | null>(null);
  const [colour, setColour] = useState<string | null>(null);
  const [customColour, setCustomColour] = useState("");
  const [kitchenPhoto, setKitchenPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [preferredDate, setPreferredDate] = useState<Date | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  // null until the customer picks one — the paid option is never preselected.
  const [insideEdges, setInsideEdges] = useState<boolean | null>(null);

  const currentGuide = GUIDE_STEPS[guideStep];
  const qty = quantities[currentGuide?.type] || 0;
  const setQty = (n: number) => setQuantities((p) => ({ ...p, [currentGuide.type]: Math.max(0, n) }));
  const stepIdx = { welcome: -1, kitchen: 0, finish: 1, colour: 2, estimate: 3, done: 3 }[step];

  // The 10th sub-step: Inside Edge Refinement. GUIDE_STEPS stays at 9 entries —
  // they drive Kitchen3D, the quantity bar and the line items — so this screen
  // is an index past the end rather than a fake component.
  const isEdgeStep = guideStep === GUIDE_STEPS.length;
  const edgeCost = edgeCostFor(quantities);
  const edgeAvailable = edgeCost > 0;

  const investment = Math.round(
    (Object.keys(quantities) as ComponentType[]).reduce((a, t) => a + (quantities[t] || 0) * PRICES[t], 0) * 1.2
  ) + (insideEdges === true ? edgeCost : 0);

  // If they take the upgrade and then go back and remove every eligible door,
  // the choice no longer means anything — clear it so they pick again rather
  // than carrying a silent "+£0 upgrade" through to the quote email.
  useEffect(() => {
    if (insideEdges === true && !edgeAvailable) setInsideEdges(null);
  }, [insideEdges, edgeAvailable]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setSendError(null);
    try {
      const photo = kitchenPhoto ? await compressPhoto(kitchenPhoto) : null;
      const res = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          phone: form.phone,
          preferredDate: preferredDate ? preferredDate.toISOString() : null,
          finish,
          colour,
          customColour,
          quantities,
          investment,
          insideEdges: insideEdges === true,
          edgeCost: insideEdges === true ? edgeCost : 0,
          photo,
          company: "", // honeypot
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "We couldn't send your enquiry. Please try again.");
      }
      setStep("done");
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const btnStyle = (active = false): React.CSSProperties => ({
    display: "flex", alignItems: "center", justifyContent: "center", gap: "10px",
    padding: "14px 28px",
    background: active ? "rgba(196,160,88,0.82)" : "rgba(196,160,88,0.10)",
    border: `1px solid ${active ? "rgba(196,160,88,0.7)" : "rgba(196,160,88,0.28)"}`,
    borderRadius: "60px",
    fontFamily: "'Jost', sans-serif", fontWeight: 400, fontSize: "10px",
    letterSpacing: "0.2em", textTransform: "uppercase",
    color: active ? "#0E0B08" : "#C4A058",
    cursor: "pointer", transition: "all 0.2s",
    boxShadow: active ? "0 0 10px rgba(196,160,88,0.2), 0 0 3px rgba(196,160,88,0.12)" : "none",
  });

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 50, background: "#0E0B08", display: "flex", flexDirection: "column", overflowX: "hidden", overflowY: "auto", animation: closing ? "modalOut 0.35s ease forwards" : "modalIn 0.45s ease forwards" }}>

      {/* Nav bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: isMobile ? "0 20px" : "0 40px", height: "60px", borderBottom: "1px solid rgba(240,232,220,0.06)", flexShrink: 0 }}>
        <ImageWithFallback src={novaLogo} alt="NOVA" style={{ height: "24px", width: "auto", objectFit: "contain", filter: "brightness(0) invert(1)" }} />
        {step !== "welcome" && step !== "done" && (
          <StepLabel steps={["Kitchen", "Finish", "Colour", "Estimate"]} current={stepIdx} />
        )}
        <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "rgba(240,232,220,0.3)", display: "flex", alignItems: "center", gap: "7px", fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "10px", letterSpacing: "0.14em", textTransform: "uppercase", transition: "color 0.2s" }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = "#F0E8DC"; }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = "rgba(240,232,220,0.3)"; }}>
          <X size={13} /> Close
        </button>
      </div>

      {/* Body */}
      <div style={{ flex: 1, overflow: "auto" }}>

        {/* Welcome */}
        {step === "welcome" && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "100%", padding: isMobile ? "40px 20px" : "60px 32px", textAlign: "center", animation: welcomeLeaving ? "welcomeFadeOut 0.5s ease forwards" : undefined }}>
            <div style={{ width: "100%", maxWidth: isMobile ? "100%" : "700px", position: "relative", marginBottom: "32px" }}>
              <div style={{ aspectRatio: "16/7", overflow: "hidden", background: "#1A1410", position: "relative" }}>
                <img src="/images/kitchen-navy-townhouse.jpg" alt="Beautiful dark sprayed kitchen" style={{ width: "100%", height: "100%", objectFit: "cover", opacity: 0.75 }} />
                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(14,11,8,0.85) 0%, transparent 55%)" }} />
              </div>
              <h2 style={{ fontFamily: "'Bodoni Moda', serif", fontStyle: "italic", fontSize: "clamp(36px,6vw,68px)", fontWeight: 300, color: "#F0E8DC", lineHeight: 1.1, margin: 0, position: "absolute", bottom: "-1.15em", left: 0, right: 0 }}>
                Let&apos;s transform<br />your kitchen.
              </h2>
            </div>
            <button
              onClick={() => {
                setWelcomeLeaving(true);
                setTimeout(() => { setStep("kitchen"); setWelcomeLeaving(false); }, 520);
              }}
              style={{ display: "flex", alignItems: "center", gap: "14px", padding: "18px 52px", background: "rgba(196,160,88,0.82)", border: "1px solid rgba(196,160,88,0.6)", cursor: "pointer", fontFamily: "'Jost', sans-serif", fontWeight: 400, fontSize: "12px", letterSpacing: "0.24em", textTransform: "uppercase", color: "#0E0B08", borderRadius: "60px", boxShadow: "0 0 14px rgba(196,160,88,0.22), 0 0 4px rgba(196,160,88,0.13)", marginTop: "80px", animation: welcomeLeaving ? "beginShootRight 0.5s cubic-bezier(0.4,0,1,1) forwards" : undefined, transition: welcomeLeaving ? "none" : "opacity 0.2s" }}
              onMouseEnter={(e) => { if (!welcomeLeaving) (e.currentTarget as HTMLElement).style.opacity = "0.85"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.opacity = "1"; }}>
              Begin <ArrowRight size={14} />
            </button>
          </div>
        )}

        {/* Kitchen — guided diagram */}
        {step === "kitchen" && (
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 260px", minHeight: isMobile ? "auto" : "calc(100vh - 60px)" }}>
            <div style={{ padding: isMobile ? "20px 16px" : "36px 44px", borderRight: isMobile ? "none" : "1px solid rgba(240,232,220,0.06)", display: "flex", flexDirection: "column", minWidth: 0, overflowX: "hidden" }}>
              {/* Guide header */}
              <div style={{ marginBottom: "8px" }}>
                <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 200, fontSize: "9px", letterSpacing: "0.24em", color: "rgba(240,232,220,0.28)", textTransform: "uppercase", marginBottom: "4px" }}>
                  Step {guideStep + 1} of {TOTAL_GUIDE_STEPS}
                </p>
                <h3 style={{ fontFamily: "'Bodoni Moda', serif", fontSize: isMobile ? "26px" : "clamp(24px,3vw,36px)", fontWeight: 300, color: "#F0E8DC", margin: "0 0 4px", lineHeight: 1.2 }}>
                  {isEdgeStep ? "Inside Edge Refinement" : currentGuide.label}
                </h3>
                <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "13px", color: "rgba(240,232,220,0.38)", lineHeight: isEdgeStep ? 1.65 : undefined, maxWidth: isEdgeStep ? "560px" : undefined }}>
                  {isEdgeStep
                    ? "Complete the transformation by spraying the visible inner edges of your cabinet openings for a seamless finish when the doors are open."
                    : currentGuide.desc}
                </p>
              </div>

              {/* Diagram */}
              <div style={{ width: "100%", minWidth: 0 }}>
                {isEdgeStep ? (
                  <CabinetEdge3D selected={insideEdges === true} isMobile={isMobile} />
                ) : (
                  <Kitchen3D
                    quantities={quantities}
                    guideType={currentGuide.type}
                    onTypeClick={(t) => {
                      const idx = GUIDE_STEPS.findIndex((g) => g.type === t);
                      if (idx >= 0) setGuideStep(idx);
                    }}
                  />
                )}
              </div>

              {isEdgeStep && (
                <InsideEdgeOptions
                  value={insideEdges}
                  onChange={setInsideEdges}
                  edgeCost={edgeCost}
                  available={edgeAvailable}
                  isMobile={isMobile}
                />
              )}

              {/* Quantity bar */}
              <div style={{ borderTop: "1px solid rgba(240,232,220,0.07)", paddingTop: "20px", marginTop: "12px", display: "flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", justifyContent: "space-between", gap: "16px" }}>
                {isEdgeStep ? (
                  <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "10px", letterSpacing: "0.12em", textTransform: "uppercase", color: insideEdges === null ? "rgba(196,160,88,0.6)" : "rgba(240,232,220,0.22)", margin: 0, textAlign: isMobile ? "center" : "left" }}>
                    {insideEdges === null ? "Choose an option to continue" : "Change your mind any time before submitting"}
                  </p>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: "0", justifyContent: isMobile ? "center" : "flex-start" }}>
                    <button
                      onClick={() => setQty(qty - 1)}
                      style={{ width: "44px", height: "44px", borderRadius: "50%", border: "1px solid rgba(240,232,220,0.12)", background: "transparent", color: "rgba(240,232,220,0.4)", cursor: qty === 0 ? "default" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.15s", opacity: qty === 0 ? 0.3 : 1 }}
                    >
                      <Minus size={15} />
                    </button>
                    <div style={{ width: "72px", textAlign: "center" }}>
                      <span style={{ fontFamily: "'Bodoni Moda', serif", fontSize: "44px", fontWeight: 300, color: qty > 0 ? "#C4A058" : "rgba(240,232,220,0.2)", transition: "color 0.3s", lineHeight: 1 }}>
                        {qty}
                      </span>
                    </div>
                    <button
                      onClick={() => setQty(qty + 1)}
                      style={{ width: "44px", height: "44px", borderRadius: "50%", border: "1px solid rgba(196,160,88,0.35)", background: "rgba(196,160,88,0.08)", color: "#C4A058", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.15s" }}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                )}

                <div style={{ display: "flex", alignItems: "center", gap: "12px", justifyContent: isMobile ? "center" : "flex-end" }}>
                  {guideStep > 0 && (
                    <button onClick={() => setGuideStep((s) => s - 1)} style={{ background: "none", border: "none", cursor: "pointer", fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "10px", letterSpacing: "0.12em", color: "rgba(240,232,220,0.3)", textTransform: "uppercase" }}>
                      Back
                    </button>
                  )}
                  {isEdgeStep ? (
                    <button
                      onClick={() => setStep("finish")}
                      disabled={insideEdges === null}
                      style={{ ...btnStyle(true), opacity: insideEdges === null ? 0.35 : 1, cursor: insideEdges === null ? "default" : "pointer" }}
                    >
                      Next: Finish <ArrowRight size={13} />
                    </button>
                  ) : (
                    <button onClick={() => setGuideStep((s) => s + 1)} style={btnStyle(true)}>
                      {guideStep === GUIDE_STEPS.length - 1 ? "Next: Inside Edges" : "Continue"} <ArrowRight size={13} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Investment */}
            {!isMobile && (
              <div style={{ padding: "36px 28px" }}>
                <InvestmentPanel quantities={quantities} insideEdges={insideEdges} edgeCost={edgeCost} />
              </div>
            )}
            {isMobile && (
              <div style={{ padding: "24px 20px", borderTop: "1px solid rgba(240,232,220,0.06)" }}>
                <InvestmentPanel quantities={quantities} insideEdges={insideEdges} edgeCost={edgeCost} />
              </div>
            )}
          </div>
        )}

        {/* Finish */}
        {step === "finish" && (
          <div style={{ maxWidth: "680px", margin: "0 auto", padding: isMobile ? "40px 20px" : "56px 40px" }}>
            <h2 style={{ fontFamily: "'Bodoni Moda', serif", fontSize: "clamp(28px,4vw,44px)", fontWeight: 300, color: "#F0E8DC", marginBottom: "8px" }}>
              Choose your finish.
            </h2>
            <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "14px", color: "rgba(240,232,220,0.4)", marginBottom: "40px", lineHeight: 1.6 }}>
              Every NOVA finish is applied in a dust-controlled environment to automotive standards.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: "14px", marginBottom: "44px" }}>
              {([
                { id: "matt", label: "Matt", desc: "Velvet-like. No reflection. The contemporary choice." },
                { id: "satin", label: "Satin", desc: "A subtle sheen. Our most popular. Practical and beautiful." },
                { id: "gloss", label: "Gloss", desc: "Maximum shine. Dramatic and classic. Makes a statement." },
              ] as { id: FinishType; label: string; desc: string }[]).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFinish(f.id)}
                  style={{
                    padding: "28px 20px", textAlign: "left", cursor: "pointer",
                    background: finish === f.id ? "rgba(196,160,88,0.1)" : "rgba(240,232,220,0.03)",
                    border: `1px solid ${finish === f.id ? "#C4A058" : "rgba(240,232,220,0.1)"}`,
                    borderRadius: "2px", transition: "all 0.2s",
                  }}
                >
                  <div style={{ width: "100%", height: "48px", marginBottom: "16px", borderRadius: "2px", background: f.id === "gloss" ? "linear-gradient(135deg, #3a3a3a 0%, #888 40%, #ddd 55%, #888 70%, #3a3a3a 100%)" : f.id === "satin" ? "linear-gradient(135deg, #2a2a2a 0%, #555 50%, #3a3a3a 100%)" : "#2a2a2a" }} />
                  <p style={{ fontFamily: "'Bodoni Moda', serif", fontSize: "17px", fontWeight: 400, color: "#F0E8DC", marginBottom: "8px" }}>{f.label}</p>
                  <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "11px", color: "rgba(240,232,220,0.38)", lineHeight: 1.6 }}>{f.desc}</p>
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: "12px" }}>
              <button onClick={() => setStep("kitchen")} style={{ ...btnStyle(), padding: "14px 24px" }}>← Back</button>
              <button onClick={() => setStep("colour")} style={{ ...btnStyle(true), flex: 1 }} disabled={!finish}>
                Next: Colour <ArrowRight size={13} />
              </button>
            </div>
          </div>
        )}

        {/* Colour */}
        {step === "colour" && (
          <div style={{ maxWidth: "680px", margin: "0 auto", padding: isMobile ? "40px 20px" : "56px 40px" }}>
            <h2 style={{ fontFamily: "'Bodoni Moda', serif", fontSize: "clamp(28px,4vw,44px)", fontWeight: 300, color: "#F0E8DC", marginBottom: "8px" }}>
              Your colour.
            </h2>
            <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "14px", color: "rgba(240,232,220,0.4)", marginBottom: "40px" }}>
              We can match any colour. Most popular choices below, or describe your own.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(4, 1fr)", gap: "10px", marginBottom: "28px" }}>
              {COLOUR_SWATCHES.map((s) => (
                <button
                  key={s.name}
                  onClick={() => setColour(s.hex ? s.name : null)}
                  style={{
                    padding: "0", cursor: "pointer", overflow: "hidden",
                    border: `1px solid ${colour === s.name ? "#C4A058" : "rgba(240,232,220,0.1)"}`,
                    borderRadius: "2px", background: "transparent", transition: "border-color 0.2s",
                  }}
                >
                  {s.hex ? (
                    <>
                      <div style={{ height: "52px", background: s.hex }} />
                      <div style={{ padding: "8px 10px", textAlign: "left", background: "rgba(240,232,220,0.03)" }}>
                        <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 400, fontSize: "10px", color: "#F0E8DC", margin: "0 0 2px" }}>{s.name}</p>
                        <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "9px", color: "rgba(240,232,220,0.32)", margin: 0 }}>{s.brand}</p>
                      </div>
                    </>
                  ) : (
                    <div style={{ height: "100px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "rgba(240,232,220,0.03)" }}>
                      <span style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "10px", color: "rgba(240,232,220,0.4)", letterSpacing: "0.1em" }}>Custom</span>
                    </div>
                  )}
                </button>
              ))}
            </div>
            <div style={{ marginBottom: "32px" }}>
              <label style={{ display: "block", fontFamily: "'Jost', sans-serif", fontWeight: 200, fontSize: "9px", letterSpacing: "0.2em", textTransform: "uppercase", color: "rgba(240,232,220,0.3)", marginBottom: "8px" }}>
                Or describe your preferred colour
              </label>
              <input
                value={customColour}
                onChange={(e) => { setCustomColour(e.target.value); setColour(e.target.value || null); }}
                placeholder="e.g. Farrow & Ball Railings, or I'd like help choosing"
                style={{ width: "100%", background: "rgba(240,232,220,0.04)", border: "1px solid rgba(240,232,220,0.1)", borderRadius: "2px", padding: "12px 16px", color: "#F0E8DC", fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "13px", outline: "none", boxSizing: "border-box", transition: "border-color 0.2s" }}
                onFocus={(e) => { e.target.style.borderColor = "rgba(196,160,88,0.5)"; }}
                onBlur={(e) => { e.target.style.borderColor = "rgba(240,232,220,0.1)"; }}
              />
            </div>
            {/* Photo upload */}
            <div style={{ marginBottom: "36px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "10px" }}>
                <div style={{ flex: 1, height: "1px", background: "rgba(240,232,220,0.08)" }} />
                <span style={{ fontFamily: "'Jost', sans-serif", fontWeight: 200, fontSize: "9px", letterSpacing: "0.22em", textTransform: "uppercase", color: "rgba(240,232,220,0.22)" }}>Optional</span>
                <div style={{ flex: 1, height: "1px", background: "rgba(240,232,220,0.08)" }} />
              </div>
              <input
                id="kitchen-photo-upload"
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setKitchenPhoto(file);
                  if (file) {
                    const url = URL.createObjectURL(file);
                    setPhotoPreview(url);
                  } else {
                    setPhotoPreview(null);
                  }
                }}
              />
              {photoPreview ? (
                <div style={{ position: "relative", borderRadius: "2px", overflow: "hidden", border: "1px solid rgba(196,160,88,0.35)" }}>
                  <img src={photoPreview} alt="Your kitchen" style={{ width: "100%", height: "200px", objectFit: "cover", display: "block" }} />
                  <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to top, rgba(14,11,8,0.72) 0%, transparent 50%)" }} />
                  <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: "16px 18px", display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
                    <div>
                      <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "11px", color: "rgba(240,232,220,0.9)", margin: 0, letterSpacing: "0.04em" }}>{kitchenPhoto?.name}</p>
                      <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 200, fontSize: "9px", color: "rgba(240,232,220,0.4)", margin: "3px 0 0", letterSpacing: "0.08em" }}>
                        We'll send your colour visualisation to your email
                      </p>
                    </div>
                    <button
                      onClick={() => { setKitchenPhoto(null); setPhotoPreview(null); }}
                      style={{ background: "rgba(14,11,8,0.6)", border: "1px solid rgba(240,232,220,0.15)", borderRadius: "60px", padding: "5px 12px", color: "rgba(240,232,220,0.5)", fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "9px", letterSpacing: "0.12em", textTransform: "uppercase", cursor: "pointer" }}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <label
                  htmlFor="kitchen-photo-upload"
                  style={{
                    display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                    gap: "14px", padding: "32px 24px", cursor: "pointer",
                    border: "1px dashed rgba(240,232,220,0.14)", borderRadius: "2px",
                    background: "rgba(240,232,220,0.02)", transition: "border-color 0.2s, background 0.2s",
                  }}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "rgba(196,160,88,0.4)"; (e.currentTarget as HTMLElement).style.background = "rgba(196,160,88,0.04)"; }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "rgba(240,232,220,0.14)"; (e.currentTarget as HTMLElement).style.background = "rgba(240,232,220,0.02)"; }}
                >
                  <svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <rect x="2" y="6" width="24" height="18" rx="2" stroke="rgba(196,160,88,0.55)" strokeWidth="1.2" />
                    <circle cx="9" cy="12" r="2" stroke="rgba(196,160,88,0.55)" strokeWidth="1.2" />
                    <path d="M2 20l6-6 5 5 4-4 9 9" stroke="rgba(196,160,88,0.55)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M14 2v8M11 5l3-3 3 3" stroke="rgba(196,160,88,0.45)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <div style={{ textAlign: "center" }}>
                    <p style={{ fontFamily: "'Bodoni Moda', serif", fontStyle: "italic", fontSize: "15px", fontWeight: 300, color: "#C4A058", margin: "0 0 6px" }}>
                      Upload a photo of your kitchen
                    </p>
                    <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "11px", color: "rgba(240,232,220,0.35)", margin: 0, lineHeight: 1.65 }}>
                      We'll create a free colour visualisation<br />and send it directly to your email
                    </p>
                  </div>
                  <span style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "9px", letterSpacing: "0.18em", textTransform: "uppercase", color: "rgba(196,160,88,0.55)", border: "1px solid rgba(196,160,88,0.25)", borderRadius: "60px", padding: "5px 14px" }}>
                    Choose photo
                  </span>
                </label>
              )}
            </div>
            <div style={{ display: "flex", gap: "12px" }}>
              <button onClick={() => setStep("finish")} style={{ ...btnStyle(), padding: "14px 24px" }}>← Back</button>
              <button onClick={() => setStep("estimate")} style={{ ...btnStyle(true), flex: 1 }}>
                View Your Estimate <ArrowRight size={13} />
              </button>
            </div>
          </div>
        )}

        {/* Estimate */}
        {step === "estimate" && (
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 320px", minHeight: "calc(100vh - 60px)" }}>
            <div style={{ padding: "48px 44px", borderRight: isMobile ? "none" : "1px solid rgba(240,232,220,0.06)" }}>
              <h2 style={{ fontFamily: "'Bodoni Moda', serif", fontSize: "clamp(28px,4vw,44px)", fontWeight: 300, color: "#F0E8DC", marginBottom: "8px" }}>
                Your details.
              </h2>
              <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "14px", color: "rgba(240,232,220,0.4)", marginBottom: "36px" }}>
                We&apos;ll be in touch within one working day with a full written quote.
              </p>
              <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                {[
                  { key: "name", label: "Full Name", placeholder: "Sarah Williams", type: "text" },
                  { key: "email", label: "Email Address", placeholder: "sarah@example.com", type: "email" },
                  { key: "phone", label: "Phone Number", placeholder: "+44 7700 900 000", type: "tel" },
                ].map((f) => (
                  <div key={f.key}>
                    <label style={{ display: "block", fontFamily: "'Jost', sans-serif", fontWeight: 200, fontSize: "9px", letterSpacing: "0.2em", textTransform: "uppercase", color: "rgba(240,232,220,0.3)", marginBottom: "7px" }}>
                      {f.label}
                    </label>
                    <input required type={f.type} placeholder={f.placeholder}
                      value={form[f.key as keyof typeof form]}
                      onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}
                      style={{ width: "100%", background: "rgba(240,232,220,0.04)", border: "1px solid rgba(240,232,220,0.1)", borderRadius: "2px", padding: "12px 16px", color: "#F0E8DC", fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "14px", outline: "none", boxSizing: "border-box", transition: "border-color 0.2s" }}
                      onFocus={(e) => { e.target.style.borderColor = "rgba(196,160,88,0.5)"; }}
                      onBlur={(e) => { e.target.style.borderColor = "rgba(240,232,220,0.1)"; }}
                    />
                  </div>
                ))}
                {/* ── Preferred date ── */}
                <div>
                  <label style={{ display: "block", fontFamily: "'Jost', sans-serif", fontWeight: 200, fontSize: "9px", letterSpacing: "0.2em", textTransform: "uppercase", color: "rgba(240,232,220,0.3)", marginBottom: "14px" }}>
                    Preferred Survey Date <span style={{ color: "rgba(240,232,220,0.18)" }}>(optional)</span>
                  </label>
                  <BookingCalendar selected={preferredDate} onChange={setPreferredDate} />
                </div>
                {sendError && (
                  <p role="alert" style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "12px", lineHeight: 1.6, color: "#E4A0A0", background: "rgba(228,160,160,0.07)", border: "1px solid rgba(228,160,160,0.22)", borderRadius: "2px", padding: "11px 14px", margin: 0 }}>
                    {sendError}
                  </p>
                )}
                <div style={{ display: "flex", gap: "12px", marginTop: "8px" }}>
                  <button type="button" onClick={() => setStep("colour")} style={{ ...btnStyle(), padding: "14px 24px" }}>← Back</button>
                  <button type="submit" disabled={sending} style={{ ...btnStyle(true), flex: 1, opacity: sending ? 0.7 : 1, cursor: sending ? "default" : "pointer" }}>
                    {sending ? "Sending…" : <>Request Quote <ArrowRight size={13} /></>}
                  </button>
                </div>
              </form>
            </div>
            <div style={{ padding: isMobile ? "24px 20px" : "48px 28px", borderTop: isMobile ? "1px solid rgba(240,232,220,0.06)" : "none" }}>
              <InvestmentPanel quantities={quantities} insideEdges={insideEdges} edgeCost={edgeCost} />
              <div style={{ marginTop: "28px", paddingTop: "20px", borderTop: "1px solid rgba(240,232,220,0.07)" }}>
                {finish && <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "11px", color: "rgba(240,232,220,0.3)", marginBottom: "6px" }}>Finish: {finish.charAt(0).toUpperCase() + finish.slice(1)}</p>}
                {(colour || customColour) && <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "11px", color: "rgba(240,232,220,0.3)" }}>Colour: {customColour || colour}</p>}
              </div>
            </div>
          </div>
        )}

        {/* Done */}
        {step === "done" && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "calc(100vh - 60px)", padding: "80px 40px", textAlign: "center" }}>
            <div style={{ width: "60px", height: "60px", borderRadius: "50%", border: "1px solid rgba(196,160,88,0.4)", background: "rgba(196,160,88,0.07)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: "36px" }}>
              <span style={{ color: "#C4A058", fontSize: "22px" }}>✓</span>
            </div>
            <h2 style={{ fontFamily: "'Bodoni Moda', serif", fontStyle: "italic", fontSize: "clamp(36px,6vw,64px)", fontWeight: 300, color: "#F0E8DC", marginBottom: "18px", lineHeight: 1.1 }}>
              Quote received.
            </h2>
            <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "15px", color: "rgba(240,232,220,0.42)", maxWidth: "400px", lineHeight: 1.8, marginBottom: preferredDate ? "24px" : "44px" }}>
              {form.name ? `Thank you, ${form.name.split(" ")[0]}.` : "Thank you."} One of our team will review your selections and be in touch within one working day.
            </p>
            {preferredDate && (
              <div style={{ marginBottom: "36px", padding: "14px 28px", border: "1px solid rgba(196,160,88,0.2)", background: "rgba(196,160,88,0.05)", display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
                <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 200, fontSize: "9px", letterSpacing: "0.2em", textTransform: "uppercase", color: "rgba(240,232,220,0.28)", margin: 0 }}>Preferred Survey Date</p>
                <p style={{ fontFamily: "'Bodoni Moda', serif", fontStyle: "italic", fontSize: "17px", fontWeight: 300, color: "#C4A058", margin: 0 }}>
                  {preferredDate.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                </p>
              </div>
            )}
            <div style={{ padding: "16px 36px", border: "1px solid rgba(196,160,88,0.25)", marginBottom: "32px", display: "flex", gap: "32px" }}>
              <div style={{ textAlign: "left" }}>
                <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 200, fontSize: "9px", letterSpacing: "0.18em", textTransform: "uppercase", color: "rgba(240,232,220,0.25)", marginBottom: "4px" }}>Your Investment</p>
                <p style={{ fontFamily: "'Bodoni Moda', serif", fontSize: "22px", fontWeight: 300, color: "#F0E8DC" }}>£{investment.toLocaleString()} inc. VAT</p>
              </div>
              <div style={{ textAlign: "left" }}>
                <p style={{ fontFamily: "'Jost', sans-serif", fontWeight: 200, fontSize: "9px", letterSpacing: "0.18em", textTransform: "uppercase", color: "rgba(240,232,220,0.25)", marginBottom: "4px" }}>Your Saving</p>
                <p style={{ fontFamily: "'Bodoni Moda', serif", fontSize: "22px", fontWeight: 300, color: "#C4A058" }}>~£{Math.round(investment * 4.2).toLocaleString()}</p>
              </div>
            </div>
            <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "11px", letterSpacing: "0.12em", color: "rgba(240,232,220,0.28)", textTransform: "uppercase", textDecoration: "underline", textUnderlineOffset: "4px" }}>
              Return to site
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Intro Animation ──────────────────────────────────────────────────────────

function IntroOverlay({ onComplete }: { onComplete: () => void }) {
  const [phase, setPhase] = useState<"in" | "show" | "load" | "out">("in");
  const [loadW, setLoadW] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setPhase("show"), 350);
    const t2 = setTimeout(() => setPhase("load"), 900);
    const t3 = setTimeout(() => {
      let w = 0;
      const iv = setInterval(() => {
        w = Math.min(100, w + 4);
        setLoadW(w);
        if (w >= 100) { clearInterval(iv); setPhase("out"); }
      }, 28);
    }, 1100);
    const t4 = setTimeout(onComplete, 2200);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearTimeout(t4); };
  }, [onComplete]);

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 100, background: "#0A0806",
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      opacity: phase === "out" ? 0 : 1, transition: phase === "out" ? "opacity 0.4s ease" : "none",
    }}>
      <div style={{ opacity: phase === "in" ? 0 : 1, transform: phase === "in" ? "translateY(8px)" : "translateY(0)", transition: "all 0.6s cubic-bezier(0.16,1,0.3,1)", textAlign: "center" }}>
        <ImageWithFallback src={novaLogo} alt="NOVA" style={{ height: "52px", width: "auto", filter: "brightness(0) invert(1) opacity(0.9)", marginBottom: "24px" }} />
        <p style={{ fontFamily: "'Bodoni Moda', serif", fontStyle: "italic", fontSize: "15px", color: "rgba(240,232,220,0.38)", letterSpacing: "0.04em" }}>
          Precision takes a moment.
        </p>
        <div style={{ marginTop: "32px", width: "160px", height: "1px", background: "rgba(240,232,220,0.08)", position: "relative", overflow: "hidden" }}>
          <div style={{ position: "absolute", left: 0, top: 0, height: "100%", background: "#C4A058", width: `${loadW}%`, transition: "width 0.05s linear" }} />
        </div>
      </div>
    </div>
  );
}

// ─── App ──────────────────────────────────────────────────────────────────────

export default function App() {
  const isMobile = useIsMobile();
  const [quoteState, setQuoteState] = useState<"closed" | "fading" | "intro" | "open" | "closing">("closed");
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 80);
    window.addEventListener("scroll", fn, { passive: true });
    return () => window.removeEventListener("scroll", fn);
  }, []);

  useEffect(() => {
    document.body.style.overflow = quoteState !== "closed" && quoteState !== "fading" ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [quoteState]);

  const openQuote = () => {
    setQuoteState("fading");
    setTimeout(() => setQuoteState("intro"), 900);
  };
  const closeQuote = () => {
    setQuoteState("closing");
    setTimeout(() => setQuoteState("closed"), 600);
  };

  return (
    <div style={{ background: "#F7F4EF", color: "#1C1810", minHeight: "100vh" }}>

      {/* Nav */}
      <nav style={{
        position: "fixed", top: 0, left: 0, right: 0, zIndex: 40,
        height: "68px", display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center",
        padding: isMobile ? "0 20px" : "0 48px",
        background: scrolled ? "rgba(247,244,239,0.32)" : "transparent",
        backdropFilter: scrolled ? "blur(20px)" : "none",
        borderBottom: scrolled ? "1px solid rgba(28,24,16,0.06)" : "none",
        transition: "all 0.45s ease",
      }}>
        {/* left spacer */}
        <div />
        <ImageWithFallback
          src={novaLogo} alt="NOVA"
          style={{
            height: "48px", width: "auto", objectFit: "contain",
            filter: scrolled ? "none" : "brightness(0) invert(1)",
            transition: "filter 0.45s ease",
            justifySelf: "center",
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: "40px", justifySelf: "end" }}>
        </div>
      </nav>

      {/* Hero */}
      <HeroSlider onQuote={openQuote} />

      {/* Process */}
      <ProcessSteps />

      {/* Before/After */}
      <BeforeAfterSlider />

      {/* Coverage Map */}
      <CoverageMap />

      {/* Gallery */}
      <section id="projects" style={{ padding: isMobile ? "60px 20px" : "100px 56px 100px", background: "#07050A" }}>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1.3fr 1fr", gap: "12px", maxWidth: "1200px" }}>
          <div style={{ gridRow: isMobile ? undefined : "1/3", overflow: "hidden", background: "#1A1410", position: "relative" }}>
            <img src="/images/kitchen-blue-drenched.jpg" alt="Colour-drenched navy kitchen in a Brighton townhouse" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", transition: "transform 0.8s ease" }}
              onMouseEnter={(e) => { (e.target as HTMLImageElement).style.transform = "scale(1.04)"; }}
              onMouseLeave={(e) => { (e.target as HTMLImageElement).style.transform = "scale(1)"; }} />
          </div>
          <div style={{ overflow: "hidden", background: "#1A1410", aspectRatio: "4/3" }}>
            <img src="/images/kitchen-green-brass.jpg" alt="Brass cup handles on a sprayed green Victorian kitchen" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", transition: "transform 0.8s ease" }}
              onMouseEnter={(e) => { (e.target as HTMLImageElement).style.transform = "scale(1.04)"; }}
              onMouseLeave={(e) => { (e.target as HTMLImageElement).style.transform = "scale(1)"; }} />
          </div>
          <div style={{ overflow: "hidden", background: "#1A1410", aspectRatio: "4/3" }}>
            <img src="/images/kitchen-neutral-taupe.jpg" alt="Sprayed neutral shaker kitchen with marble worktops" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", transition: "transform 0.8s ease" }}
              onMouseEnter={(e) => { (e.target as HTMLImageElement).style.transform = "scale(1.04)"; }}
              onMouseLeave={(e) => { (e.target as HTMLImageElement).style.transform = "scale(1)"; }} />
          </div>
        </div>

        <div style={{ display: "flex", gap: isMobile ? "28px" : "72px", marginTop: "72px", flexWrap: "wrap" }}>
          {[["100+", "Kitchens transformed"], ["1,000+", "Colours available"], ["10 year", "Paint manufacturer guarantee"]].map(([v, l]) => (
            <div key={l}>
              <div style={{ fontFamily: "'Bodoni Moda', serif", fontSize: "clamp(28px,3.5vw,44px)", fontWeight: 300, color: "#F0E8DC", lineHeight: 1, marginBottom: "6px" }}>{v}</div>
              <div style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "11px", letterSpacing: "0.1em", color: "rgba(240,232,220,0.35)", textTransform: "uppercase" }}>{l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer style={{ padding: isMobile ? "36px 20px 120px" : "44px 56px 120px", borderTop: "1px solid rgba(240,232,220,0.07)", background: "#07050A", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "20px" }}>
        <ImageWithFallback src={novaLogo} alt="NOVA" style={{ height: "28px", width: "auto", objectFit: "contain", filter: "brightness(0) invert(1)" }} />
        <span style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "12px", color: "rgba(240,232,220,0.3)", letterSpacing: "0.03em" }}>info@novafinishes.co.uk</span>
        <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
          {/* Instagram */}
          <a href="https://www.instagram.com/novafinishes" aria-label="NOVA Kitchens on Instagram" target="_blank" rel="noopener noreferrer" style={{ color: "rgba(240,232,220,0.35)", transition: "color 0.2s", display: "flex" }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = "#F0E8DC"; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = "rgba(240,232,220,0.35)"; }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
              <circle cx="12" cy="12" r="4"/>
              <circle cx="17.5" cy="6.5" r="0.5" fill="currentColor" stroke="none"/>
            </svg>
          </a>
          {/* TikTok */}
          <a href="https://www.tiktok.com/@novafinishes" aria-label="NOVA Kitchens on TikTok" target="_blank" rel="noopener noreferrer" style={{ color: "rgba(240,232,220,0.35)", transition: "color 0.2s", display: "flex" }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = "#F0E8DC"; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = "rgba(240,232,220,0.35)"; }}>
            <svg width="16" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.27 8.27 0 0 0 4.84 1.56V6.81a4.85 4.85 0 0 1-1.07-.12z"/>
            </svg>
          </a>
          <span style={{ fontFamily: "'Jost', sans-serif", fontWeight: 300, fontSize: "11px", color: "rgba(240,232,220,0.18)" }}>© 2025 NOVA Kitchens Ltd.</span>
        </div>
      </footer>

      {/* Glassmorphism CTA bar */}
      <div style={{
        position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 30,
        height: "72px", display: "flex", alignItems: "center",
        justifyContent: "center", padding: "0 48px",
        background: "rgba(247,244,239,0.28)",
        backdropFilter: "blur(32px) saturate(1.5)",
        WebkitBackdropFilter: "blur(32px) saturate(1.5)",
        borderTop: "1px solid rgba(255,255,255,0.65)",
        boxShadow: "0 -1px 0 rgba(28,24,16,0.05), 0 -12px 40px rgba(28,24,16,0.04)",
      }}>
        <button onClick={openQuote} style={{
          display: "flex", alignItems: "center", gap: "12px",
          padding: "13px 36px",
          background: "rgba(247,244,239,0.12)",
          backdropFilter: "blur(12px)",
          border: "1px solid rgba(28,24,16,0.2)",
          borderRadius: "50px",
          fontFamily: "'Jost', sans-serif", fontWeight: 400, fontSize: "11px",
          letterSpacing: "0.2em", textTransform: "uppercase",
          color: "#1C1810", cursor: "pointer",
          boxShadow: "0 2px 16px rgba(28,24,16,0.06)",
          transition: "all 0.2s cubic-bezier(0.34,1.56,0.64,1)",
        }}
          onMouseEnter={(e) => { const el = e.currentTarget as HTMLElement; el.style.background = "#1C1810"; el.style.color = "#F7F4EF"; el.style.borderColor = "#1C1810"; el.style.transform = "scale(1.02)"; }}
          onMouseLeave={(e) => { const el = e.currentTarget as HTMLElement; el.style.background = "rgba(247,244,239,0.12)"; el.style.color = "#1C1810"; el.style.borderColor = "rgba(28,24,16,0.2)"; el.style.transform = "scale(1)"; }}
        >
          Instant Quote <ArrowRight size={13} />
        </button>
      </div>

      {/* Slow fade to black on open */}
      {quoteState === "fading" && (
        <div style={{ position: "fixed", inset: 0, zIndex: 60, background: "#0A0806", animation: "fadeToBlack 0.85s ease forwards", pointerEvents: "none" }} />
      )}

      {/* Backdrop */}
      {(quoteState === "open" || quoteState === "closing") && (
        <div style={{ position: "fixed", inset: 0, zIndex: 49, background: "rgba(10,8,6,0.5)", backdropFilter: "blur(4px)", animation: quoteState === "closing" ? "overlayFadeOut 0.55s ease forwards" : "overlayFadeIn 0.4s ease forwards" }} />
      )}

      {/* Intro + Modal */}
      {quoteState === "intro" && <IntroOverlay onComplete={() => setQuoteState("open")} />}
      {(quoteState === "open" || quoteState === "closing") && (
        <QuoteModal onClose={closeQuote} closing={quoteState === "closing"} />
      )}

      <style>{`
        @keyframes modalIn {
          0%   { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes modalOut {
          0%   { opacity: 1; }
          100% { opacity: 0; }
        }
        @keyframes overlayFadeIn  { from{opacity:0} to{opacity:1} }
        @keyframes overlayFadeOut { from{opacity:1} to{opacity:0} }
        @keyframes fadeToBlack {
          0%   { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes welcomeFadeOut {
          0%   { opacity: 1; transform: translateY(0); }
          100% { opacity: 0; transform: translateY(-18px); }
        }
        @keyframes beginShootRight {
          0%   { opacity: 1; transform: translateX(0) scale(1); }
          60%  { opacity: 1; transform: translateX(120px) scale(1.04); }
          100% { opacity: 0; transform: translateX(220px) scale(0.9); }
        }
        * { scrollbar-width:none; }
        *::-webkit-scrollbar { display:none; }
        input::placeholder { color:rgba(240,232,220,0.2); }
        @media(max-width:640px){ .hide-mobile{display:none} }
      `}</style>
    </div>
  );
}
