"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { Html } from "@react-three/drei";
import type { AgentDef } from "@/lib/agents";
import { useAgents } from "@/lib/agentStore";
import { htmlPortal } from "@/lib/htmlPortal";

const WALNUT = "#5d4030";
const TOP = "#f0ede6";
const DARK = "#1c1f26";
const ALU = "#3a3f47";

function makeMeetingScreen(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 288;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#0a1020";
  ctx.fillRect(0, 0, 512, 288);
  ctx.fillStyle = "#5b9dff";
  ctx.fillRect(0, 0, 512, 34);
  ctx.fillStyle = "#04101f";
  ctx.font = "700 17px Inter, Arial";
  ctx.fillText("REVUE DE DOSSIERS — 14H00", 16, 23);
  ctx.fillStyle = "#c9d7ee";
  ctx.font = "500 15px Inter, Arial";
  const lines = [
    "• Liasse Morel : à valider avant vendredi",
    "• Audit Ravel : confirmation bancaire reçue",
    "• TVA Duval : crédit constaté — 3 480 €",
    "• Paie de janvier : 42 bulletins prêts",
    "• Nouveau client : SCI Marnier signée",
  ];
  lines.forEach((l, i) => ctx.fillText(l, 16, 70 + i * 34));
  ctx.strokeStyle = "#26406b";
  ctx.strokeRect(2, 2, 508, 284);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCeoScreen(defs: AgentDef[]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 300;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 300);
  g.addColorStop(0, "#0c1428");
  g.addColorStop(1, "#050810");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 300);
  ctx.fillStyle = "#7cc4ff";
  ctx.font = "800 20px Inter, Arial";
  ctx.fillText("VUE D'ENSEMBLE DU CABINET", 18, 34);
  ctx.fillStyle = "#e8eefb";
  ctx.font = "800 30px Inter, Arial";
  ctx.fillText(`${Math.max(defs.length, 0)} collaborateur${defs.length > 1 ? "s" : ""} actif${defs.length > 1 ? "s" : ""}`, 18, 78);
  ctx.fillStyle = "#34d399";
  ctx.font = "600 15px Inter, Arial";
  ctx.fillText("Toutes les missions opérationnelles", 18, 104);
  const bars = [64, 88, 47, 72, 55, 91];
  defs.slice(0, 6).forEach((d, i) => {
    const b = bars[i % bars.length];
    ctx.fillStyle = d.color;
    ctx.fillRect(18 + i * 82, 270 - b * 1.35, 46, b * 1.35);
    ctx.fillStyle = "#93a0b8";
    ctx.font = "600 11px Inter, Arial";
    ctx.fillText(d.name.slice(0, 4).toUpperCase(), 18 + i * 82 + 4, 288);
  });
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  for (let y = 130; y < 270; y += 35) {
    ctx.beginPath();
    ctx.moveTo(18, y);
    ctx.lineTo(494, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Chaise simple (pour invités / réunion) */
function SimpleChair({ position, rotationY = 0 }: { position: [number, number, number]; rotationY?: number }) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.45, 0]} castShadow>
        <boxGeometry args={[0.46, 0.07, 0.46]} />
        <meshStandardMaterial color={DARK} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.73, -0.21]} castShadow>
        <boxGeometry args={[0.46, 0.52, 0.07]} />
        <meshStandardMaterial color={DARK} roughness={0.7} />
      </mesh>
      {[[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.22, z]}>
          <cylinderGeometry args={[0.02, 0.02, 0.45, 6]} />
          <meshStandardMaterial color={ALU} metalness={0.8} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

/** Bureau de l'associée-gérante + grands écrans */
function CeoDesk() {
  const defs = useAgents((s) => s.defs);
  const screenTex = useMemo(() => makeCeoScreen(defs), [defs]);
  return (
    <group position={[0, 0, -7.2]}>
      {/* plateau */}
      <mesh position={[0, 0.76, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.4, 0.06, 1.25]} />
        <meshStandardMaterial color={TOP} roughness={0.5} />
      </mesh>
      {[-1.6, 1.6].map((x) => (
        <mesh key={x} position={[x, 0.38, 0]} castShadow>
          <boxGeometry args={[0.08, 0.72, 1.1]} />
          <meshStandardMaterial color={WALNUT} roughness={0.65} />
        </mesh>
      ))}
      {/* écrans sur bras */}
      {[-0.78, 0.78].map((x) => (
        <group key={x} position={[x, 0, -0.32]}>
          <mesh position={[0, 0.84, 0]} castShadow>
            <cylinderGeometry args={[0.025, 0.025, 0.5, 8]} />
            <meshStandardMaterial color={ALU} metalness={0.8} roughness={0.35} />
          </mesh>
          <mesh position={[0, 1.1, 0]} castShadow>
            <boxGeometry args={[1.15, 0.62, 0.04]} />
            <meshStandardMaterial color="#14181f" roughness={0.4} />
          </mesh>
          <mesh position={[x < 0 ? 0.03 : -0.03, 1.1, 0.026]} rotation={[0, x < 0 ? 0.22 : -0.22, 0]}>
            <planeGeometry args={[1.07, 0.54]} />
            <meshStandardMaterial map={screenTex} emissive="#9fc8ff" emissiveMap={screenTex} emissiveIntensity={1.0} toneMapped={false} />
          </mesh>
        </group>
      ))}
      {/* fauteuil vide (poste de commandement) */}
      <group position={[0, 0, -0.95]}>
        <mesh position={[0, 0.46, 0]} castShadow>
          <boxGeometry args={[0.56, 0.09, 0.52]} />
          <meshStandardMaterial color={DARK} roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.82, -0.26]} rotation={[-0.14, 0, 0]} castShadow>
          <boxGeometry args={[0.54, 0.68, 0.08]} />
          <meshStandardMaterial color={DARK} roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.42, 8]} />
          <meshStandardMaterial color={ALU} metalness={0.8} roughness={0.4} />
        </mesh>
        {Array.from({ length: 5 }, (_, i) => (i / 5) * Math.PI * 2).map((a, i) => (
          <mesh key={i} position={[Math.sin(a) * 0.2, 0.06, Math.cos(a) * 0.2]} rotation={[0, -a, 0]}>
            <boxGeometry args={[0.32, 0.04, 0.05]} />
            <meshStandardMaterial color={ALU} metalness={0.7} roughness={0.45} />
          </mesh>
        ))}
      </group>
      {/* plaque de bureau */}
      <Html
        transform
        sprite
        distanceFactor={2.4}
        position={[0, 1.95, 0.3]}
        portal={htmlPortal as import("react").RefObject<HTMLElement>}
        style={{ pointerEvents: "none" }}
      >
        <div className="nameplate" style={{ width: 186 }}>
          <div className="np-row">
            <span className="np-dot" style={{ background: "#7cc4ff" }} />
            <span className="np-name">Poste de l&apos;associée-gérante</span>
          </div>
          <div className="np-role">Marion — vue d&apos;ensemble du cabinet INTELELAB CONSEIL</div>
        </div>
      </Html>
      {/* chaises invitées */}
      <SimpleChair position={[-0.95, 0, 1.35]} rotationY={Math.PI} />
      <SimpleChair position={[0.95, 0, 1.35]} rotationY={Math.PI} />
    </group>
  );
}

/** Salle de réunion vitrée */
function MeetingRoom() {
  const screen = useMemo(() => makeMeetingScreen(), []);
  const x0 = 5.2;
  const x1 = 10.8;
  const z0 = -7.8;
  const z1 = -3.4;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const glass = (
    <meshPhysicalMaterial
      color="#b9d4ee"
      transparent
      opacity={0.1}
      roughness={0.06}
      metalness={0.3}
    />
  );
  return (
    <group>
      {/* panneaux vitrés + montants */}
      {[
        { p: [cx, 1.4, z0], s: [x1 - x0, 2.8, 0.04] },
        { p: [cx, 1.4, z1], s: [x1 - x0, 2.8, 0.04] },
        { p: [x0, 1.4, cz], s: [0.04, 2.8, z1 - z0] },
      ].map((m, i) => (
        <mesh key={`g${i}`} position={m.p as [number, number, number]}>
          <boxGeometry args={m.s as [number, number, number]} />
          {glass}
        </mesh>
      ))}
      {/* face avant (z1) avec porte : deux panneaux */}
      <mesh position={[(x0 + 8.0) / 2, 1.4, z1]}>
        <boxGeometry args={[8.0 - x0, 2.8, 0.04]} />
        <meshPhysicalMaterial color="#b9d4ee" transparent opacity={0.1} roughness={0.06} metalness={0.3} />
      </mesh>
      <mesh position={[(9.6 + x1) / 2, 1.4, z1]}>
        <boxGeometry args={[x1 - 9.6, 2.8, 0.04]} />
        <meshPhysicalMaterial color="#b9d4ee" transparent opacity={0.1} roughness={0.06} metalness={0.3} />
      </mesh>
      {/* montants */}
      {[
        [x0, z0], [x1, z0], [x0, z1], [x1, z1], [8.0, z1], [9.6, z1], [cx, z0],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, 1.42, z]}>
          <boxGeometry args={[0.09, 2.86, 0.09]} />
          <meshStandardMaterial color="#2c3038" metalness={0.65} roughness={0.4} />
        </mesh>
      ))}
      {[0.02, 2.82].map((y) => (
        <mesh key={y} position={[cx, y, z1]}>
          <boxGeometry args={[x1 - x0, 0.09, 0.09]} />
          <meshStandardMaterial color="#2c3038" metalness={0.65} roughness={0.4} />
        </mesh>
      ))}
      {/* table */}
      <mesh position={[cx, 0.75, cz - 0.3]} castShadow receiveShadow>
        <boxGeometry args={[3.4, 0.06, 1.35]} />
        <meshStandardMaterial color={WALNUT} roughness={0.5} />
      </mesh>
      {[-1.5, 1.5].map((dx) => (
        <mesh key={dx} position={[cx + dx, 0.37, cz - 0.3]} castShadow>
          <boxGeometry args={[0.09, 0.72, 1.15]} />
          <meshStandardMaterial color="#23262e" roughness={0.6} />
        </mesh>
      ))}
      {/* chaises */}
      <SimpleChair position={[cx - 1.05, 0, cz + 0.55]} rotationY={Math.PI} />
      <SimpleChair position={[cx, 0, cz + 0.55]} rotationY={Math.PI} />
      <SimpleChair position={[cx + 1.05, 0, cz + 0.55]} rotationY={Math.PI} />
      <SimpleChair position={[cx - 1.05, 0, cz - 1.15]} />
      <SimpleChair position={[cx, 0, cz - 1.15]} />
      <SimpleChair position={[cx + 1.05, 0, cz - 1.15]} />
      {/* écran de réunion */}
      <mesh position={[cx, 1.75, z0 + 0.09]}>
        <boxGeometry args={[2.5, 1.45, 0.05]} />
        <meshStandardMaterial color="#10141c" roughness={0.4} />
      </mesh>
      <mesh position={[cx, 1.75, z0 + 0.125]}>
        <planeGeometry args={[2.38, 1.33]} />
        <meshStandardMaterial map={screen} emissive="#bcd6ff" emissiveMap={screen} emissiveIntensity={1.05} toneMapped={false} />
      </mesh>
      {/* paperboard */}
      <group position={[x1 - 0.12, 0, cz + 0.9]}>
        <mesh position={[0, 0.95, 0]} castShadow>
          <boxGeometry args={[0.06, 1.9, 1.1]} />
          <meshStandardMaterial color="#f5f3ee" roughness={0.9} />
        </mesh>
        {[-0.35, 0, 0.3].map((y, i) => (
          <mesh key={i} position={[0.035, 1.35 - i * 0.18, -0.25 + i * 0.18]} rotation={[0, 0, 0.12 * (i - 1)]}>
            <boxGeometry args={[0.02, 0.04, 0.62]} />
            <meshStandardMaterial color={["#3b82f6", "#10b981", "#f59e0b"][i]} roughness={0.6} />
          </mesh>
        ))}
        {[0.08, -0.08].map((dx) => (
          <mesh key={dx} position={[dx, 0.03, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 0.06, 8]} />
            <meshStandardMaterial color={ALU} metalness={0.7} roughness={0.4} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Coin café */
function CoffeeCorner() {
  return (
    <group position={[8.5, 0, 4.6]}>
      {/* comptoir */}
      <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.6, 0.96, 0.8]} />
        <meshStandardMaterial color="#e8e4db" roughness={0.65} />
      </mesh>
      <mesh position={[0, 0.99, 0]} castShadow>
        <boxGeometry args={[2.75, 0.06, 0.95]} />
        <meshStandardMaterial color={WALNUT} roughness={0.45} />
      </mesh>
      {/* machine à café */}
      <group position={[-0.7, 1.02, -0.08]}>
        <mesh position={[0, 0.22, 0]} castShadow>
          <boxGeometry args={[0.36, 0.44, 0.32]} />
          <meshStandardMaterial color="#1c1f26" roughness={0.35} metalness={0.3} />
        </mesh>
        <mesh position={[0, 0.44, 0.14]}>
          <boxGeometry args={[0.28, 0.05, 0.02]} />
          <meshStandardMaterial color="#7cc4ff" emissive="#7cc4ff" emissiveIntensity={1.6} />
        </mesh>
        <mesh position={[0, 0.1, 0.17]}>
          <boxGeometry args={[0.14, 0.05, 0.02]} />
          <meshStandardMaterial color="#e8eefb" roughness={0.4} />
        </mesh>
      </group>
      {/* tasses sur le comptoir */}
      {[
        [0.2, "#EC4899"],
        [0.42, "#3B82F6"],
        [0.64, "#10B981"],
      ].map(([x, col], i) => (
        <mesh key={i} position={[x as number, 1.09, 0.08]} castShadow>
          <cylinderGeometry args={[0.045, 0.04, 0.1, 10]} />
          <meshStandardMaterial color={col as string} roughness={0.5} />
        </mesh>
      ))}
      {/* tabourets */}
      {[-0.8, 0, 0.8].map((dx) => (
        <group key={dx} position={[dx, 0, 1.05]}>
          <mesh position={[0, 0.66, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.17, 0.05, 14]} />
            <meshStandardMaterial color={WALNUT} roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.33, 0]}>
            <cylinderGeometry args={[0.025, 0.035, 0.66, 8]} />
            <meshStandardMaterial color={ALU} metalness={0.8} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.19, 0.19, 0.03, 14]} />
            <meshStandardMaterial color={ALU} metalness={0.7} roughness={0.45} />
          </mesh>
        </group>
      ))}
      {/* lampes suspendues */}
      {[-0.6, 0.6].map((dx) => (
        <group key={dx} position={[dx, 0, 0]}>
          <mesh position={[0, 3.0, 0]}>
            <cylinderGeometry args={[0.008, 0.008, 1.35, 6]} />
            <meshStandardMaterial color="#1a1d24" />
          </mesh>
          <mesh position={[0, 2.3, 0]}>
            <sphereGeometry args={[0.1, 16, 14]} />
            <meshStandardMaterial color="#ffe6bf" emissive="#ffd9a0" emissiveIntensity={2.2} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Accueil */
function Reception() {
  return (
    <group position={[3.2, 0, 7.8]}>
      <mesh position={[0, 0.51, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.9, 1.02, 0.62]} />
        <meshStandardMaterial color="#e8e4db" roughness={0.65} />
      </mesh>
      <mesh position={[0, 1.05, 0]} castShadow>
        <boxGeometry args={[2.05, 0.06, 0.76]} />
        <meshStandardMaterial color={WALNUT} roughness={0.45} />
      </mesh>
      {/* écran d'accueil */}
      <group position={[-0.4, 1.08, 0]} rotation={[0, 0.35, 0]}>
        <mesh position={[0, 0.24, 0]} castShadow>
          <boxGeometry args={[0.5, 0.34, 0.03]} />
          <meshStandardMaterial color="#14181f" roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.24, 0.018]}>
          <planeGeometry args={[0.45, 0.29]} />
          <meshStandardMaterial color="#7cc4ff" emissive="#4a90d9" emissiveIntensity={0.9} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0.11, 0]}>
          <cylinderGeometry args={[0.022, 0.028, 0.16, 8]} />
          <meshStandardMaterial color={ALU} metalness={0.7} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.03, 0]}>
          <boxGeometry args={[0.06, 0.06, 0.06]} />
          <meshStandardMaterial color={ALU} metalness={0.7} roughness={0.4} />
        </mesh>
      </group>
      {/* plante sur le comptoir */}
      <group position={[0.65, 1.08, -0.1]} scale={0.55}>
        <mesh position={[0, 0.2, 0]} castShadow>
          <cylinderGeometry args={[0.14, 0.11, 0.28, 10]} />
          <meshStandardMaterial color="#c96f4a" roughness={0.75} />
        </mesh>
        <mesh position={[0, 0.48, 0]} castShadow>
          <sphereGeometry args={[0.2, 10, 9]} />
          <meshStandardMaterial color="#2e7d4f" roughness={0.85} />
        </mesh>
      </group>
    </group>
  );
}

export default function Furniture() {
  return (
    <group>
      <CeoDesk />
      <MeetingRoom />
      <CoffeeCorner />
      <Reception />
    </group>
  );
}
