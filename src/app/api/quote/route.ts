import { NextResponse } from "next/server";
import { Resend } from "resend";

export const runtime = "nodejs";

// ─── Pricing / labels, kept in step with src/app/App.tsx ─────────────────────

const COMPONENT_LABELS: Record<string, string> = {
  wall_door: "Kitchen Doors",
  base_door: "Base Doors",
  drawer: "Drawer Fronts",
  larder: "Tall Unit Doors",
  end_panel: "End Panels",
  glass: "Glass Insert Doors",
  kickboard: "Kickboards",
  cornice: "Cornice",
  pelmet: "Pelmet",
};

const PRICES: Record<string, number> = {
  wall_door: 45, base_door: 45, drawer: 35, larder: 85, end_panel: 80,
  glass: 65, kickboard: 20, cornice: 35, pelmet: 25,
};

// Inside Edge Refinement — must stay in step with EDGE_ELIGIBLE / EDGE_RATE in
// src/app/App.tsx.
const EDGE_ELIGIBLE = ["wall_door", "base_door", "larder", "glass"];
const EDGE_RATE = 0.2;

// ─── Types ───────────────────────────────────────────────────────────────────

type Payload = {
  name?: string;
  email?: string;
  phone?: string;
  preferredDate?: string | null;
  finish?: string | null;
  colour?: string | null;
  customColour?: string;
  quantities?: Record<string, number>;
  investment?: number;
  /** Inside Edge Refinement upgrade — the customer's explicit choice. */
  insideEdges?: boolean;
  /** Sent for reference; recomputed server-side before it reaches the email. */
  edgeCost?: number;
  photo?: { filename: string; base64: string } | null;
  /** Honeypot — real users never fill this in. */
  company?: string;
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const formatDate = (iso?: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
};

function buildLineItems(quantities: Record<string, number>) {
  return Object.entries(quantities)
    .filter(([, n]) => Number(n) > 0)
    .map(([type, n]) => ({
      label: COMPONENT_LABELS[type] ?? type,
      qty: Number(n),
      unit: PRICES[type] ?? 0,
      total: Number(n) * (PRICES[type] ?? 0),
    }));
}

// ─── Route ───────────────────────────────────────────────────────────────────

export async function POST(request: Request) {
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.QUOTE_TO_EMAIL;
  const from = process.env.QUOTE_FROM_EMAIL;

  if (!apiKey || !to || !from) {
    console.error("Quote form is not configured", {
      hasApiKey: Boolean(apiKey), hasTo: Boolean(to), hasFrom: Boolean(from),
    });
    return NextResponse.json(
      { error: "The enquiry form is not configured. Please call us instead." },
      { status: 500 }
    );
  }

  let body: Payload;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // Honeypot: pretend everything is fine, send nothing.
  if (body.company) return NextResponse.json({ ok: true });

  const name = (body.name ?? "").trim();
  const email = (body.email ?? "").trim();
  const phone = (body.phone ?? "").trim();

  if (!name || !email || !phone) {
    return NextResponse.json(
      { error: "Please provide your name, email and phone number." },
      { status: 400 }
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "That email address looks incorrect." }, { status: 400 });
  }

  const quantities = body.quantities ?? {};
  const lineItems = buildLineItems(quantities);
  // Recomputed server-side rather than trusting body.investment / body.edgeCost —
  // otherwise the headline total in the email can contradict the line items.
  // `insideEdges` is a genuine user choice, so that flag is taken as sent.
  const insideEdges = body.insideEdges === true;
  const edgeCost = insideEdges
    ? Math.round(
        Object.entries(quantities)
          .filter(([type]) => EDGE_ELIGIBLE.includes(type))
          .reduce((sum, [type, n]) => sum + Math.max(0, Number(n) || 0) * (PRICES[type] ?? 0), 0) * EDGE_RATE
      )
    : 0;
  const investment = Math.round(lineItems.reduce((a, li) => a + li.total, 0) * 1.2) + edgeCost;
  const finish = body.finish ? body.finish[0].toUpperCase() + body.finish.slice(1) : null;
  const colour = (body.customColour || "").trim() || body.colour || null;
  const surveyDate = formatDate(body.preferredDate);

  // ── Internal notification ──────────────────────────────────────────────────

  const rows = lineItems
    .map(
      (li) => `<tr>
        <td style="padding:7px 0;border-bottom:1px solid #eee;">${esc(li.label)}</td>
        <td style="padding:7px 0;border-bottom:1px solid #eee;text-align:center;">${li.qty}</td>
        <td style="padding:7px 0;border-bottom:1px solid #eee;text-align:right;">£${li.total.toLocaleString("en-GB")}</td>
      </tr>`
    )
    .join("");

  const detail = (label: string, value: string | null) =>
    value
      ? `<tr><td style="padding:5px 16px 5px 0;color:#777;white-space:nowrap;">${esc(label)}</td><td style="padding:5px 0;font-weight:600;">${esc(value)}</td></tr>`
      : "";

  const internalHtml = `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:640px;margin:0 auto;color:#1a1a1a;">
    <div style="background:#14100C;padding:22px 26px;">
      <p style="margin:0;color:#C4A058;font-size:11px;letter-spacing:.22em;text-transform:uppercase;">New Quote Enquiry</p>
      <p style="margin:6px 0 0;color:#F0E8DC;font-size:22px;">${esc(name)}</p>
    </div>
    <div style="padding:24px 26px;background:#fff;border:1px solid #e6e6e6;border-top:none;">
      <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:22px;">
        ${detail("Email", email)}
        ${detail("Phone", phone)}
        ${detail("Preferred survey", surveyDate)}
        ${detail("Finish", finish)}
        ${detail("Colour", colour)}
      </table>

      ${
        lineItems.length
          ? `<table style="width:100%;border-collapse:collapse;font-size:14px;">
              <thead>
                <tr style="color:#777;font-size:11px;letter-spacing:.12em;text-transform:uppercase;">
                  <th style="text-align:left;padding-bottom:7px;">Component</th>
                  <th style="text-align:center;padding-bottom:7px;">Qty</th>
                  <th style="text-align:right;padding-bottom:7px;">Subtotal</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
            <p style="margin:14px 0 0;padding:10px 12px;font-size:14px;background:${insideEdges ? "#faf8f4" : "#f6f6f6"};border-left:3px solid ${insideEdges ? "#C4A058" : "#ddd"};">
              <strong>Inside Edge Refinement:</strong>
              ${insideEdges && edgeCost > 0
                ? `<span style="color:#8a6d1f;">TAKEN — +£${edgeCost.toLocaleString("en-GB")}</span> <span style="color:#888;font-size:12px;">(20% of eligible doors)</span>`
                : `<span style="color:#888;">Not taken</span>`}
            </p>
            <p style="text-align:right;margin:16px 0 0;font-size:17px;">
              Indicative estimate: <strong>£${investment.toLocaleString("en-GB")}</strong>
              <span style="color:#888;font-size:12px;"> incl. VAT</span>
            </p>`
          : `<p style="color:#888;font-size:14px;">No components were selected.</p>`
      }

      <p style="margin:22px 0 0;font-size:13px;color:#888;">
        ${body.photo ? "A photo of the kitchen is attached." : "No photo was uploaded."}
        Reply to this email to respond to ${esc(name)} directly.
      </p>
    </div>
  </div>`;

  // ── Customer confirmation ──────────────────────────────────────────────────

  const customerHtml = `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
    <div style="background:#14100C;padding:34px 30px;text-align:center;">
      <p style="margin:0;color:#F0E8DC;font-size:26px;letter-spacing:.16em;">NOVA</p>
      <p style="margin:8px 0 0;color:#C4A058;font-size:10px;letter-spacing:.24em;text-transform:uppercase;">Kitchen Spraying Specialists</p>
    </div>
    <div style="padding:30px;background:#fff;border:1px solid #e6e6e6;border-top:none;line-height:1.75;font-size:15px;">
      <p style="margin:0 0 16px;">Hi ${esc(name.split(" ")[0])},</p>
      <p style="margin:0 0 16px;">
        Thank you for your enquiry. We&rsquo;ve received your kitchen details and one of
        our team will be in touch within one working day with a full written quote.
      </p>
      ${
        investment
          ? `<div style="margin:22px 0;padding:18px 20px;background:#faf8f4;border-left:3px solid #C4A058;">
              <p style="margin:0;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#8a7a5c;">Your indicative estimate</p>
              <p style="margin:6px 0 0;font-size:26px;">£${investment.toLocaleString("en-GB")}</p>
              ${insideEdges && edgeCost > 0
                ? `<p style="margin:8px 0 0;font-size:13px;color:#6b6b6b;">Includes Inside Edge Refinement (+£${edgeCost.toLocaleString("en-GB")}) — the visible front edges of your cabinet openings, sprayed to match. A seamless colour finish, even when your cupboards are open.</p>`
                : ""}
              <p style="margin:4px 0 0;font-size:12px;color:#888;">Including VAT. Confirmed after your free survey.</p>
            </div>`
          : ""
      }
      ${surveyDate ? `<p style="margin:0 0 16px;">Preferred survey date: <strong>${esc(surveyDate)}</strong>. We&rsquo;ll confirm availability when we call.</p>` : ""}
      <p style="margin:0;">Kind regards,<br/>The NOVA Kitchens team</p>
    </div>
  </div>`;

  // ── Send ───────────────────────────────────────────────────────────────────

  const resend = new Resend(apiKey);
  const attachments =
    body.photo?.base64
      ? [{ filename: body.photo.filename || "kitchen.jpg", content: body.photo.base64 }]
      : undefined;

  try {
    const notification = await resend.emails.send({
      from,
      to: to.split(",").map((a) => a.trim()),
      replyTo: email,
      subject: `New quote enquiry — ${name}${investment ? ` — £${investment.toLocaleString("en-GB")}` : ""}`,
      html: internalHtml,
      attachments,
    });

    if (notification.error) {
      console.error("Resend notification failed", notification.error);
      return NextResponse.json(
        { error: "We couldn't send your enquiry. Please call us or try again shortly." },
        { status: 502 }
      );
    }

    // Best-effort. If the customer copy fails, the enquiry is already safe.
    const confirmation = await resend.emails.send({
      from,
      to: email,
      // Replies land in the business inbox, not the unmonitored sending address.
      replyTo: to.split(",").map((a) => a.trim()),
      subject: "We've received your kitchen enquiry — NOVA Kitchens",
      html: customerHtml,
    });
    if (confirmation.error) console.error("Customer confirmation failed", confirmation.error);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Quote submission threw", err);
    return NextResponse.json(
      { error: "Something went wrong sending your enquiry. Please call us." },
      { status: 500 }
    );
  }
}
