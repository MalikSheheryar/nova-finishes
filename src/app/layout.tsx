import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@/styles/index.css";

const TITLE = "Premium Kitchen Spraying Specialists";
const DESCRIPTION =
  "Transform your kitchen for up to 90% less than replacement. Premium kitchen spraying specialists in Brighton, Sussex and the South East. Factory finish in just 5 days.";

// Set this to the production domain before going live so that Open Graph and
// canonical URLs resolve absolutely.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://novakitchens.co.uk";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "NOVA Kitchens",
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: "website",
    url: "/",
    siteName: "NOVA Kitchens",
    title: TITLE,
    description: DESCRIPTION,
    locale: "en_GB",
    images: [
      {
        url: "/images/kitchen-green-brass.jpg",
        width: 1456,
        height: 816,
        alt: "Sprayed green Victorian kitchen with brass cup handles",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/images/kitchen-green-brass.jpg"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Bodoni Moda + Jost — the exact same Google Fonts request the Vite
            export made from src/styles/fonts.css, moved here because Tailwind
            v4's PostCSS pipeline strips remote @import rules. Preconnect hints
            take the DNS/TLS handshake off the critical path. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:ital,opsz,wght@0,6..96,300;0,6..96,400;0,6..96,500;1,6..96,300;1,6..96,400&family=Jost:wght@200;300;400;500&display=swap"
        />
      </head>
      <body>
        <div id="root">{children}</div>
      </body>
    </html>
  );
}
