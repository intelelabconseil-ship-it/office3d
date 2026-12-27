"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import HUD from "@/components/HUD";
import Simulation from "@/components/Simulation";
import SceneErrorBoundary from "@/components/SceneErrorBoundary";
import { htmlPortal } from "@/lib/htmlPortal";
import { useOffice } from "@/lib/store";
import { hydrateAgents, useAgents } from "@/lib/agentStore";
import { hydrateDocuments } from "@/lib/documents";
import { hydrateChat } from "@/lib/chat";

const OfficeScene = dynamic(() => import("@/components/OfficeScene"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "grid",
        placeItems: "center",
        background: "#05070d",
        color: "#93a0b8",
        fontFamily: "Inter, sans-serif",
        fontSize: 13,
        letterSpacing: "0.05em",
      }}
    >
      Chargement du cabinet 3D…
    </div>
  ),
});

export default function Page() {
  const [ready, setReady] = useState(false);
  const defs = useAgents((s) => s.defs);

  useEffect(() => {
    htmlPortal.current = document.getElementById("html-portal") as HTMLDivElement;
    return () => {
      htmlPortal.current = null;
    };
  }, []);

  // Chargement de l'équipe et des livrables sauvegardés (localStorage) avant d'ouvrir le cabinet
  useEffect(() => {
    hydrateAgents();
    hydrateDocuments();
    hydrateChat();
    setReady(true);
  }, []);

  // Le runtime (tâches, KPI, journal) suit l'équipe courante
  useEffect(() => {
    useOffice.getState().syncAgents(defs);
  }, [defs]);

  return (
    <main className="app">
      {ready ? (
        <>
          <SceneErrorBoundary>
            <OfficeScene />
          </SceneErrorBoundary>
          <Simulation />
          <HUD />
        </>
      ) : null}
      {/* cible des éléments Html 3D (plaques nominatives) — toujours montée */}
      <div id="html-portal" />
    </main>
  );
}
