import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emit a self-contained server bundle for the self-host image
  // (specs/003-self-host-packaging/plan.md, D4). Vercel ignores this and
  // builds its own deployment output.
  output: "standalone",
};

export default nextConfig;
