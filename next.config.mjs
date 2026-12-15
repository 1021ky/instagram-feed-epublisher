import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  output: "standalone",
  outputFileTracingRoot: path.resolve(import.meta.dirname),
  experimental: {
    agentUpgrade: false,
  },
  serverExternalPackages: [
    "@lesjoursfr/html-to-epub",
    "fontkit",
    "linebreak",
    "satori",
    "sharp",
    "subset-font",
  ],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.cdninstagram.com",
      },
      {
        protocol: "https",
        hostname: "**.fbcdn.net",
      },
    ],
  },
};

export default nextConfig;
