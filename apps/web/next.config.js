/** @type {import('next').NextConfig} */
const path = require('node:path');
module.exports = {
  // Isolated QA builds can run without locking an existing .next server.
  distDir: process.env.WEB_BUILD_DIR || '.next',
  outputFileTracingRoot: path.join(__dirname, '../..'),
  reactStrictMode: true, poweredByHeader: false, output: 'standalone',
  // Five 5 MB notebooks plus multipart fields must pass through the API proxy intact.
  experimental: { proxyClientMaxBodySize: '26mb' },
  transpilePackages: ['@krypton/types', '@krypton/utils'],
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self)' },
    ] }, { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] }];
  },
  async rewrites() {
    const backend = (process.env.API_URL || 'http://localhost:3001').replace(/\/$/, '');
    return { fallback: [
      { source: '/api/v1/:path*', destination: `${backend}/api/v1/:path*` },
      { source: '/api/:path*', destination: `${backend}/api/v1/:path*` },
    ] };
  },
};
