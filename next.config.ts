import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev server only: lets phones on the home network open `next dev` via the laptop's IP.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.16.*.*", "*.local"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "img.youtube.com",
      },
    ],
  },
};

export default nextConfig;
