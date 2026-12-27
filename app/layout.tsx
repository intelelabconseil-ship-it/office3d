import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cabinet 3D — INTELELAB CONSEIL · IA pour la Finance Moderne",
  description:
    "Visitez en 3D le cabinet INTELELAB CONSEIL (Intelligence Artificielle pour la Finance Moderne) : comptabilité, paie & social, juridique, audit, pilotage et accueil, animés par six agents IA.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#05070d",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
