import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ensure Prisma client & MCP SDK work cleanly in Next.js server routes
  serverExternalPackages: ["@prisma/client", "prisma"],
  images: { unoptimized: true },
};

export default nextConfig;
