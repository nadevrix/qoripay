import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Keep the dev overlay badge out of demo recordings and screenshots.
  devIndicators: false,
};

export default nextConfig;
