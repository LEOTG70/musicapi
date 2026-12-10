import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/ui": ["./templates/index.html"],
  },
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/",
          destination: "/api/ui",
        },
      ],
    };
  },
};

export default nextConfig;
