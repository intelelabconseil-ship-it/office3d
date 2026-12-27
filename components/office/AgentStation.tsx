"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { useOffice } from "@/lib/store";
import { STATUS_COLOR, STATUS_LABEL, type AgentDef } from "@/lib/agents";
import { hitboxes } from "@/lib/hitboxes";
import { htmlPortal } from "@/lib/htmlPortal";
import Avatar from "./Avatar";
import Laptop from "./Laptop";

const WALNUT = "#5d4030";
const TOP = "#f0ede6";
const DARK = "#1c1f26";
const ALU = "#3a3f47";

/** Écran d'analyse statique pour l'écran externe de certains agents */
function makeAnalyticsTexture(def: AgentDef): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 224;
  const ctx = c.getContext("2d")!;
  const bg = ctx.createLinearGradient(0, 0, 0, 224);
  bg.addColorStop(0, "#0a1120");
  bg.addColorStop(1, "#05080f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 384, 224);
  // entête
  ctx.fillStyle = def.color;
  ctx.fillRect(0, 0, 384, 30);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 15px Inter, Arial";
  ctx.fillText((def.role.replace("Agent ", "") + " · LIVE").toUpperCase(), 12, 21);
  // courbe
  ctx.strokeStyle = def.color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(12, 150);
  for (let x = 0; x <= 12; x++) {
    const y = 150 - Math.abs(Math.sin(x * 1.3 + def.position[2])) * 60 - x * 2;
    ctx.lineTo(12 + x * 30, y);
  }
  ctx.stroke();
  // barres
  const bars = [42, 66, 30, 78, 52, 70];
  bars.forEach((b, i) => {
    ctx.fillStyle = i % 2 ? def.color : "rgba(159,208,255,0.75)";
    ctx.fillRect(16 + i * 62, 208 - b * 0.6, 26, b * 0.6);
  });
  // grille
  ctx.strokeStyle = "rgba(124,196,255,0.12)";
  for (let y = 44; y < 208; y += 33) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(384, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function Nameplate({ def }: { def: AgentDef }) {
  const agent = useOffice((s) => s.agents[def.id]);
  const selected = useOffice((s) => s.selectedId === def.id);
  if (!agent) return null;
  const status = agent.status;
  return (
    <div
      className="nameplate"
      style={{
        borderColor: selected ? "rgba(124,196,255,.65)" : undefined,
        boxShadow: selected
          ? "0 0 0 1px rgba(124,196,255,.45), 0 10px 30px rgba(2,5,12,.6)"
          : undefined,
      }}
    >
      <div className="np-row">
        <span
          className={`np-dot ${status === "working" ? "pulse" : ""}`}
          style={{ background: STATUS_COLOR[status] }}
        />
        <span className="np-name">{def.name}</span>
        <span style={{ fontSize: 10, color: STATUS_COLOR[status], fontWeight: 700, marginLeft: "auto" }}>
          {STATUS_LABEL[status]}
        </span>
      </div>
      <div className="np-role">
        {def.role} · {def.domain}
      </div>
      <div className="np-bar">
        <i
          style={{
            width: `${agent.currentTask ? agent.currentTask.progress : 0}%`,
            background: def.color,
          }}
        />
      </div>
      <div className="np-task">
        {agent.currentTask ? agent.currentTask.label : "En attente de mission"}
      </div>
    </div>
  );
}

/** Anneau de statut au sol */
function StatusRing({ def }: { def: AgentDef }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const s = useOffice.getState();
    const agent = s.agents[def.id];
    if (!ref.current || !mat.current || !agent) return;
    const active = agent.status === "working";
    const sel = s.selectedId === def.id;
    mat.current.color.set(sel ? def.color : STATUS_COLOR[agent.status]);
    mat.current.opacity =
      (sel ? 0.55 : 0.3) + (active ? Math.sin(t * 2.4) * 0.12 : 0);
    const sc = 1 + (sel ? Math.sin(t * 3.2) * 0.02 : 0);
    ref.current.scale.set(sc, sc, 1);
  });
  return (
    <mesh ref={ref} position={[0, 0.02, -0.1]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[1.62, 1.78, 48]} />
      <meshBasicMaterial ref={mat} transparent opacity={0.35} side={THREE.DoubleSide} />
    </mesh>
  );
}

export default function AgentStation({ def, index }: { def: AgentDef; index: number }) {
  const hitRef = useRef<THREE.Mesh>(null);
  const [plateNear, setPlateNear] = useState(true);

  // position monde de la plaque nominative (LOD : masque au-delà de 11 m)
  const plateWorld = useMemo(() => {
    const [x, , z] = def.position;
    const lx = Math.sin(def.rotationY) * -0.3;
    const lz = Math.cos(def.rotationY) * -0.3;
    return new THREE.Vector3(x + lx, 2.32, z + lz);
  }, [def]);

  useFrame(({ camera }) => {
    const near = camera.position.distanceTo(plateWorld) < 11;
    if (near !== plateNear) setPlateNear(near);
  });

  useEffect(() => {
    if (hitRef.current) {
      hitRef.current.userData.agentId = def.id;
      hitboxes.set(def.id, hitRef.current);
    }
    return () => {
      hitboxes.delete(def.id);
    };
  }, [def.id]);

  const onOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    useOffice.getState().setHovered(def.id);
    document.body.style.cursor = "pointer";
  };
  const onOut = () => {
    if (useOffice.getState().hoveredId === def.id) {
      useOffice.getState().setHovered(null);
      document.body.style.cursor = "auto";
    }
  };
  const onDown = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    useOffice.getState().selectAgent(def.id);
  };

  // petites variations de déco par agent
  const hasMonitor = index % 2 === 0;
  const hasLamp = index % 3 !== 1;
  const hasDeskPlant = index % 3 === 1;
  const analyticsTex = useMemo(
    () => (hasMonitor ? makeAnalyticsTexture(def) : null),
    [def, hasMonitor]
  );

  return (
    <group position={def.position} rotation={[0, def.rotationY, 0]}>
      {/* ---------- bureau ---------- */}
      <mesh position={[0, 0.745, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.2, 0.05, 1.0]} />
        <meshStandardMaterial color={TOP} roughness={0.5} />
      </mesh>
      {[-0.98, 0.98].map((x) => (
        <mesh key={x} position={[x, 0.37, 0]} castShadow>
          <boxGeometry args={[0.06, 0.72, 0.92]} />
          <meshStandardMaterial color={WALNUT} roughness={0.65} />
        </mesh>
      ))}
      {/* cache-câbles */}
      <mesh position={[0, 0.55, -0.42]}>
        <boxGeometry args={[1.9, 0.16, 0.06]} />
        <meshStandardMaterial color={DARK} roughness={0.7} />
      </mesh>

      {/* ---------- chaise ---------- */}
      <group position={[0, 0, -0.85]}>
        <mesh position={[0, 0.46, 0]} castShadow>
          <boxGeometry args={[0.52, 0.09, 0.5]} />
          <meshStandardMaterial color={DARK} roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.78, -0.24]} rotation={[-0.13, 0, 0]} castShadow>
          <boxGeometry args={[0.5, 0.6, 0.08]} />
          <meshStandardMaterial color={DARK} roughness={0.6} />
        </mesh>
        {/* appui-tête couleur agent */}
        <mesh position={[0, 1.1, -0.29]} rotation={[-0.13, 0, 0]}>
          <boxGeometry args={[0.3, 0.14, 0.06]} />
          <meshStandardMaterial color={def.color} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.035, 0.035, 0.42, 8]} />
          <meshStandardMaterial color={ALU} metalness={0.8} roughness={0.4} />
        </mesh>
        {Array.from({ length: 5 }, (_, i) => (i / 5) * Math.PI * 2).map((a, i) => (
          <mesh key={i} position={[Math.sin(a) * 0.19, 0.06, Math.cos(a) * 0.19]} rotation={[0, -a, 0]}>
            <boxGeometry args={[0.3, 0.04, 0.045]} />
            <meshStandardMaterial color={ALU} metalness={0.7} roughness={0.45} />
          </mesh>
        ))}
      </group>

      {/* ---------- avatar ---------- */}
      <group position={[0, 0, -0.72]}>
        <Avatar def={def} />
      </group>

      {/* ---------- laptop ---------- */}
      <group position={[-0.32, 0.77, 0.02]} rotation={[0, 0.34, 0]}>
        <Laptop def={def} />
      </group>

      {/* ---------- écran externe (certains agents) ---------- */}
      {hasMonitor && (
        <group position={[0.55, 0.77, -0.28]} rotation={[0, -0.22, 0]}>
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[0.1, 0.12, 0.02, 10]} />
            <meshStandardMaterial color={ALU} metalness={0.7} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.2, 0]}>
            <cylinderGeometry args={[0.02, 0.02, 0.24, 6]} />
            <meshStandardMaterial color={ALU} metalness={0.7} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.42, 0]} castShadow>
            <boxGeometry args={[0.62, 0.38, 0.035]} />
            <meshStandardMaterial color="#14181f" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.42, 0.02]}>
            <planeGeometry args={[0.57, 0.33]} />
            <meshStandardMaterial
              map={analyticsTex ?? undefined}
              emissive="#ffffff"
              emissiveMap={analyticsTex ?? undefined}
              emissiveIntensity={0.9}
              color={analyticsTex ? "#ffffff" : def.color}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {/* ---------- lampe de bureau ---------- */}
      {hasLamp && (
        <group position={[0.88, 0.77, 0.18]}>
          <mesh position={[0, 0.015, 0]}>
            <cylinderGeometry args={[0.07, 0.08, 0.03, 12]} />
            <meshStandardMaterial color={ALU} metalness={0.75} roughness={0.35} />
          </mesh>
          <mesh position={[0.0, 0.19, -0.05]} rotation={[-0.5, 0, 0]}>
            <cylinderGeometry args={[0.012, 0.012, 0.36, 6]} />
            <meshStandardMaterial color={ALU} metalness={0.75} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.34, 0.08]} rotation={[0.9, 0, 0]}>
            <cylinderGeometry args={[0.05, 0.09, 0.12, 12, 1, true]} />
            <meshStandardMaterial color={ALU} metalness={0.75} roughness={0.35} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0.31, 0.1]}>
            <sphereGeometry args={[0.035, 8, 8]} />
            <meshStandardMaterial color="#ffe6bf" emissive="#ffd9a0" emissiveIntensity={2.4} />
          </mesh>
        </group>
      )}

      {/* ---------- déco : mug + papiers + plante ---------- */}
      <mesh position={[0.15, 0.82, 0.22]} castShadow>
        <cylinderGeometry args={[0.042, 0.038, 0.095, 10]} />
        <meshStandardMaterial color={def.color} roughness={0.55} />
      </mesh>
      <mesh position={[-0.72, 0.755, 0.3]} rotation={[0, 0.4, 0]}>
        <boxGeometry args={[0.24, 0.004, 0.32]} />
        <meshStandardMaterial color="#ffffff" roughness={0.9} />
      </mesh>
      {hasDeskPlant && (
        <group position={[0.95, 0.77, -0.22]} scale={0.5}>
          <mesh position={[0, 0.18, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.09, 0.22, 10]} />
            <meshStandardMaterial color="#c96f4a" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.42, 0]} castShadow>
            <sphereGeometry args={[0.17, 10, 9]} />
            <meshStandardMaterial color="#2e7d4f" roughness={0.85} />
          </mesh>
        </group>
      )}

      {/* ---------- plaque nominative 3D (LOD distance) ---------- */}
      <Html
        transform
        sprite
        distanceFactor={2.35}
        position={[0, 2.32, -0.3]}
        portal={htmlPortal as import("react").RefObject<HTMLElement>}
        style={{ pointerEvents: "none", opacity: plateNear ? 1 : 0, transition: "opacity .3s" }}
      >
        {plateNear ? <Nameplate def={def} /> : <span />}
      </Html>

      {/* ---------- anneau de statut ---------- */}
      <StatusRing def={def} />

      {/* ---------- hitbox d'interaction ---------- */}
      <mesh
        ref={hitRef}
        position={[0, 1.1, -0.2]}
        onPointerOver={onOver}
        onPointerOut={onOut}
        onPointerDown={onDown}
      >
        <boxGeometry args={[2.5, 2.5, 2.1]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  );
}
