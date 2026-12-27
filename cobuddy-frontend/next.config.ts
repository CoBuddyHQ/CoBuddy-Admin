import type { NextConfig } from 'next';

function buildAdminCsp(): string {
  const connectSources = new Set<string>([
    "'self'",
    'https://*.googleapis.com',
    'https://*.gstatic.com',
    'https://cobuddy-admin-api-avinash-dsa3bqfpeggfe8d0.indiasouthcentral-01.azurewebsites.net',
    'wss://cobuddy-admin-api-avinash-dsa3bqfpeggfe8d0.indiasouthcentral-01.azurewebsites.net',
  ]);
  const rawApi = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  if (rawApi) {
    try {
      const apiUrl = new URL(rawApi);
      connectSources.add(apiUrl.origin);
      connectSources.add(`${apiUrl.protocol === 'https:' ? 'wss:' : 'ws:'}//${apiUrl.host}`);
    } catch {
      // Invalid URL is handled by check-vercel-config.mjs at build time.
    }
  }
  if (process.env.NODE_ENV !== 'production') {
    connectSources.add('http://127.0.0.1:*');
    connectSources.add('http://localhost:*');
    connectSources.add('ws://127.0.0.1:*');
    connectSources.add('ws://localhost:*');
  }
  return [
    "default-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "script-src 'self' 'unsafe-inline' https://maps.googleapis.com https://maps.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://maps.googleapis.com https://maps.gstatic.com https://*.googleusercontent.com",
    "worker-src 'self' blob:",
    `connect-src ${Array.from(connectSources).join(' ')}`,
  ].join('; ');
}

const nextConfig: NextConfig = {
  allowedDevOrigins: ['127.0.0.1'],
  poweredByHeader: false,
  output: 'standalone',
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
  experimental: {
    agentUpgrade: 'security',
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          {
            key: 'Content-Security-Policy',
            value: buildAdminCsp(),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
