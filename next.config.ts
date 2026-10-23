import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Imagen Docker minima: `next build` emite .next/standalone (server.js + node_modules trazados).
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
