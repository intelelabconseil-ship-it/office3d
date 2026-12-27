"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useOffice, selectGlobals } from "@/lib/store";
import { useAgents } from "@/lib/agentStore";

/** Écran géant au mur : KPI globaux + activité des agents */
export default function WallDashboard() {
  const W = 1024;
  const H = 560;
  const tex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const canvas = useMemo(() => tex.image as HTMLCanvasElement, [tex]);
  const ctx = useMemo(() => canvas.getContext("2d")!, [canvas]);
  const lastDraw = useRef(0);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (t - lastDraw.current < 0.6) return;
    lastDraw.current = t;

    const s = useOffice.getState();
    const defs = useAgents.getState().defs;
    const g = selectGlobals(s.agents);
    const now = new Date().toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
    });

    // fond
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0b1526");
    bg.addColorStop(1, "#060a14");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // grille discrète
    ctx.strokeStyle = "rgba(124,196,255,0.05)";
    ctx.lineWidth = 1;
    for (let y = 60; y < H; y += 55) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // entête
    ctx.fillStyle = "#7cc4ff";
    ctx.fillRect(0, 0, 8, H);
    ctx.textAlign = "left";
    ctx.fillStyle = "#e8eefb";
    ctx.font = "800 34px Inter, Arial, sans-serif";
    ctx.fillText("TABLEAU DE BORD — INTELELAB CONSEIL", 40, 56);
    ctx.textAlign = "right";
    ctx.fillStyle = "#93a0b8";
    ctx.font = "600 24px Inter, Arial";
    ctx.fillText(now, W - 40, 56);
    ctx.textAlign = "left";

    // KPI globaux
    const kpis: [string, string][] = [
      [String(g.tasksDone), "tâches terminées"],
      [`${g.active}/${Math.max(defs.length, 1)}`, "collaborateurs actifs"],
      [String(g.leads), "nouveaux dossiers"],
      [`${Math.round(g.revenue).toLocaleString("fr-FR")} €`, "honoraires facturés"],
    ];
    kpis.forEach(([v, l], i) => {
      const x = 40 + i * 240;
      ctx.fillStyle = "rgba(124,196,255,0.08)";
      ctx.strokeStyle = "rgba(124,196,255,0.25)";
      ctx.beginPath();
      ctx.roundRect(x, 92, 220, 100, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#e8eefb";
      ctx.font = "800 44px Inter, Arial";
      ctx.fillText(v, x + 20, 148);
      ctx.fillStyle = "#93a0b8";
      ctx.font = "600 17px Inter, Arial";
      ctx.fillText(l.toUpperCase(), x + 20, 176);
    });

    // histogramme des tâches par agent
    const chartY = 360;
    ctx.fillStyle = "#93a0b8";
    ctx.font = "700 17px Inter, Arial";
    ctx.fillText("PERFORMANCE PAR COLLABORATEUR — TÂCHES TERMINÉES", 40, 236);
    const maxDone = Math.max(
      ...defs.map((d) => s.agents[d.id]?.tasksDone ?? 0),
      10
    );
    defs.slice(0, 6).forEach((d, i) => {
      const agent = s.agents[d.id];
      const x = 60 + i * 155;
      const h = ((agent?.tasksDone ?? 0) / maxDone) * 88;
      ctx.fillStyle = d.color;
      ctx.fillRect(x, chartY - h, 72, h);
      ctx.fillStyle = "#93a0b8";
      ctx.font = "600 15px Inter, Arial";
      ctx.textAlign = "center";
      ctx.fillText(d.name.toUpperCase(), x + 36, chartY + 24);
      ctx.fillStyle = "#e8eefb";
      ctx.font = "700 16px Inter, Arial";
      ctx.fillText(String(agent?.tasksDone ?? 0), x + 36, chartY - h - 8);
      ctx.textAlign = "left";
    });

    // fil d'activité
    ctx.fillStyle = "#93a0b8";
    ctx.font = "700 17px Inter, Arial";
    ctx.fillText("ACTIVITÉ EN DIRECT", 40, 428);
    const logs = s.globalLog.slice(0, 4);
    logs.forEach((l, i) => {
      const y = 460 + i * 26;
      ctx.fillStyle = "rgba(75,227,164,0.9)";
      ctx.beginPath();
      ctx.arc(48, y - 5, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c9d7ee";
      ctx.font = "500 17px Inter, Arial";
      const txt = l.text.length > 74 ? `${l.text.slice(0, 74)}…` : l.text;
      ctx.fillText(txt, 62, y);
    });

    tex.needsUpdate = true;
  });

  return (
    <group position={[0, 2.02, -8.84]}>
      <mesh castShadow>
        <boxGeometry args={[8.6, 4.7, 0.12]} />
        <meshStandardMaterial color="#11151d" roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0, 0.065]}>
        <planeGeometry args={[8.28, 4.4]} />
        <meshStandardMaterial
          map={tex}
          emissive="#ffffff"
          emissiveMap={tex}
          emissiveIntensity={0.95}
          toneMapped={false}
        />
      </mesh>
      {/* barre LED sous l'écran */}
      <mesh position={[0, -2.44, 0.08]}>
        <boxGeometry args={[6.8, 0.05, 0.05]} />
        <meshStandardMaterial color="#7cc4ff" emissive="#7cc4ff" emissiveIntensity={2.2} />
      </mesh>
    </group>
  );
}
