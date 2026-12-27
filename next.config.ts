import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  /* Le preview est servi via une passerelle avec un autre en-tête Host :
     autoriser les ressources dev (overlay, stack frames) depuis ce domaine. */
  allowedDevOrigins: ["*.space-z.ai"],
};

export default nextConfig;
