/**
 * Tailwind CSS v4 is wired in through its PostCSS plugin.
 * The Vite export used @tailwindcss/vite; this is the equivalent for Next.js.
 * Do not add `autoprefixer` — Tailwind v4 handles vendor prefixing itself.
 */
export default {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};
