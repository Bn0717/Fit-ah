/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {}, 
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' },
        ],
      },
      // 3D models + their textures: the URLs carry no version, so not "immutable"; an hour fresh, then served from the
      // cache while it is checked again in the background. Production only (in dev a re-export shows at once)
      ...(process.env.NODE_ENV === 'production' ? [{
        source: '/models/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' }],
      }] : []),
    ];
  },

  // 3. Webpack fallbacks for MediaPipe/WASM
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        child_process: false,
        canvas: false,
        net: false,
        tls: false,
      };
    }
    return config;
  },
};

export default nextConfig;