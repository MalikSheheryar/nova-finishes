/** @type {import('next').NextConfig} */
const nextConfig = {
  // The reference build mounted <App /> without React.StrictMode. StrictMode
  // double-invokes effects in development, which would suppress the one-shot
  // reveal animation in BeforeAfterSlider (it is guarded by a ref). Left off so
  // `npm run dev` behaves exactly like the reference. Production builds are
  // unaffected either way.
  reactStrictMode: false,
  poweredByHeader: false,
};

export default nextConfig;
