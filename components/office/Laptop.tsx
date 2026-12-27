"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useOffice } from "@/lib/store";
import type { AgentDef } from "@/lib/agents";

/**
 * Ordinateur portable : l'écran affiche la tâche en cours,
 * la progression et un mini terminal propre à l'agent.
 */
export default function Laptop({ def }: { def: AgentDef }) {
  const W = 512;
  const H = 320;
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
    if (t - lastDraw.current < 0.45) return;
    lastDraw.current = t;

    const agent = useOffice.getState().agents[def.id];
    if (!agent) return;

    // fond
    ctx.fillStyle = "#070c18";
    ctx.fillRect(0, 0, W, H);
    // barre supérieure aux couleurs de l'agent
    ctx.fillStyle = def.color;
    ctx.fillRect(0, 0, W, 46);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 22px Inter, Arial, sans-serif";
    ctx.fillText(def.name.toUpperCase(), 18, 31);
    ctx.font = "600 15px Inter, Arial";
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.textAlign = "right";
    ctx.fillText(agent.status === "working" ? "EN LIGNE" : agent.status === "paused" ? "PAUSE" : "VEILLE", W - 18, 30);
    ctx.textAlign = "left";

    // tâche en cours
    if (agent.currentTask) {
      ctx.fillStyle = "#c9d7ee";
      ctx.font = "700 19px Inter, Arial";
      const words = agent.currentTask.label.split(" ");
      let line = "";
      let y = 82;
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > W - 36) {
          ctx.fillText(line, 18, y);
          y += 27;
          line = w;
        } else line = test;
      }
      ctx.fillText(line, 18, y);
      // barre de progression
      const bx = 18;
      const by = 178;
      const bw = W - 36;
      ctx.fillStyle = "#141c2e";
      ctx.fillRect(bx, by, bw, 22);
      const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      g.addColorStop(0, def.color);
      g.addColorStop(1, "#9fd0ff");
      ctx.fillStyle = g;
      ctx.fillRect(bx + 2, by + 2, (bw - 4) * (agent.currentTask.progress / 100), 18);
      ctx.fillStyle = "#e8eefb";
      ctx.font = "800 16px Inter, Arial";
      ctx.textAlign = "right";
      ctx.fillText(`${Math.floor(agent.currentTask.progress)}%`, bx + bw, by + 60);
      ctx.textAlign = "left";
    } else {
      ctx.fillStyle = "#5b6a85";
      ctx.font = "600 18px Inter, Arial";
      ctx.fillText("En attente d'une nouvelle mission...", 18, 92);
    }

    // mini terminal — reflète uniquement l'état réel de l'agent
    ctx.fillStyle = "#04070f";
    ctx.fillRect(18, 250, W - 36, 56);
    const termLine = agent.currentTask
      ? `› livrable en production : ${agent.currentTask.label}`
      : "› agent connecté — en attente de mission";
    ctx.fillStyle = agent.currentTask ? "#4be3a4" : "#5b6a85";
    ctx.font = "500 15px ui-monospace, monospace";
    let txt = termLine;
    while (ctx.measureText(txt).width > W - 60 && txt.length > 4) {
      txt = `${txt.slice(0, -2)}…`;
    }
    ctx.fillText(txt, 30, 274);
    ctx.fillStyle = agent.currentTask ? "rgba(75,227,164,0.6)" : "rgba(147,160,184,0.35)";
    ctx.fillRect(30, 288, 10 + (Math.floor(t * 6) % 40), 2);

    tex.needsUpdate = true;
  });

  return (
    <group>
      {/* base */}
      <mesh position={[0, 0.015, 0.19]} castShadow>
        <boxGeometry args={[0.62, 0.028, 0.42]} />
        <meshStandardMaterial color="#2c3038" roughness={0.4} metalness={0.6} />
      </mesh>
      {/* clavier */}
      <mesh position={[0, 0.032, 0.2]}>
        <boxGeometry args={[0.5, 0.008, 0.26]} />
        <meshStandardMaterial color="#1e2128" roughness={0.6} />
      </mesh>
      {/* écran */}
      <group position={[0, 0.03, 0]} rotation={[-1.92, 0, 0]}>
        <mesh position={[0, 0.19, -0.005]} castShadow>
          <boxGeometry args={[0.62, 0.4, 0.022]} />
          <meshStandardMaterial color="#2c3038" roughness={0.4} metalness={0.6} />
        </mesh>
        <mesh position={[0, 0.19, 0.012]}>
          <planeGeometry args={[0.58, 0.36]} />
          <meshStandardMaterial
            map={tex}
            emissive="#ffffff"
            emissiveMap={tex}
            emissiveIntensity={0.85}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}
