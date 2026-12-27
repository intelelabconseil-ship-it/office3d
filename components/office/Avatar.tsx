"use client";

import { useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useOffice } from "@/lib/store";
import type { AgentDef } from "@/lib/agents";

/**
 * Avatar robot low-poly assis, en train de travailler.
 * Animations selon le statut : frappe au clavier, respiration, veille.
 */
export default function Avatar({ def }: { def: AgentDef }) {
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const eyeL = useRef<THREE.MeshStandardMaterial>(null);
  const eyeR = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const s = useOffice.getState();
    const agent = s.agents[def.id];
    const working = agent?.status === "working" && !!agent?.currentTask;
    const paused = agent?.status === "paused";
    const hovered = s.hoveredId === def.id;
    const selected = s.selectedId === def.id;

    if (root.current) {
      root.current.position.y =
        (working ? Math.sin(t * 2.1) * 0.006 : Math.sin(t * 0.9) * 0.003) +
        (hovered ? 0.015 : 0);
    }
    if (head.current) {
      // scanne la pièce tranquillement
      head.current.rotation.y = Math.sin(t * 0.5 + def.position[2]) * 0.16;
      head.current.rotation.x = working ? 0.12 : 0.02;
      if (paused) head.current.rotation.x = 0.3;
    }
    if (armL.current && armR.current) {
      if (working) {
        armL.current.rotation.x = -0.95 + Math.sin(t * 11) * 0.09;
        armR.current.rotation.x = -0.95 + Math.sin(t * 11 + 1.6) * 0.09;
      } else {
        armL.current.rotation.x = THREE.MathUtils.lerp(armL.current.rotation.x, -0.45, 0.06);
        armR.current.rotation.x = THREE.MathUtils.lerp(armR.current.rotation.x, -0.45, 0.06);
      }
    }
    const eyeGlow = paused ? 0.35 : working ? (hovered ? 4.2 : 2.6) : 1.2;
    if (eyeL.current) eyeL.current.emissiveIntensity = eyeGlow;
    if (eyeR.current) eyeR.current.emissiveIntensity = eyeGlow;
    if (root.current) {
      const scale = selected ? 1.04 : 1;
      root.current.scale.lerp(new THREE.Vector3(scale, scale, scale), 0.08);
    }
  });

  const bodyMat = (
    <meshStandardMaterial color={def.color} roughness={0.38} metalness={0.35} />
  );

  return (
    <group ref={root}>
      {/* torse */}
      <mesh position={[0, 0.88, 0]} castShadow>
        <capsuleGeometry args={[0.24, 0.3, 6, 14]} />
        {bodyMat}
      </mesh>
      {/* hanches sur le siège */}
      <mesh position={[0, 0.6, 0.02]} castShadow>
        <capsuleGeometry args={[0.19, 0.1, 6, 12]} />
        <meshStandardMaterial color="#20242e" roughness={0.6} />
      </mesh>
      {/* cou */}
      <mesh position={[0, 1.2, 0]}>
        <cylinderGeometry args={[0.07, 0.08, 0.1, 8]} />
        <meshStandardMaterial color="#2a2f3a" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* tête */}
      <group ref={head} position={[0, 1.34, 0]}>
        <mesh castShadow>
          <sphereGeometry args={[0.2, 20, 16]} />
          <meshStandardMaterial color="#dde3ec" roughness={0.35} metalness={0.25} />
        </mesh>
        {/* visière */}
        <mesh position={[0, 0.01, 0.135]}>
          <boxGeometry args={[0.3, 0.17, 0.09]} />
          <meshStandardMaterial color="#0b1220" roughness={0.2} metalness={0.5} />
        </mesh>
        {/* yeux */}
        <mesh position={[-0.062, 0.02, 0.182]}>
          <boxGeometry args={[0.055, 0.05, 0.03]} />
          <meshStandardMaterial ref={eyeL} color={def.color} emissive={def.color} emissiveIntensity={2.4} toneMapped={false} />
        </mesh>
        <mesh position={[0.062, 0.02, 0.182]}>
          <boxGeometry args={[0.055, 0.05, 0.03]} />
          <meshStandardMaterial ref={eyeR} color={def.color} emissive={def.color} emissiveIntensity={2.4} toneMapped={false} />
        </mesh>
        {/* antenne */}
        <mesh position={[0, 0.24, -0.02]} rotation={[0.15, 0, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.17, 6]} />
          <meshStandardMaterial color="#2a2f3a" />
        </mesh>
        <mesh position={[0, 0.34, 0.005]}>
          <sphereGeometry args={[0.038, 10, 8]} />
          <meshStandardMaterial color={def.color} emissive={def.color} emissiveIntensity={2.6} toneMapped={false} />
        </mesh>
        {/* écouteurs latéraux */}
        {[-0.205, 0.205].map((x) => (
          <mesh key={x} position={[x, 0.01, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.07, 0.07, 0.04, 12]} />
            <meshStandardMaterial color={def.color} roughness={0.4} metalness={0.4} />
          </mesh>
        ))}
      </group>
      {/* bras gauche (côté machine) */}
      <group ref={armL} position={[-0.28, 1.04, 0]}>
        <mesh position={[0, -0.22, 0.1]} rotation={[0.35, 0, 0.15]} castShadow>
          <capsuleGeometry args={[0.055, 0.34, 4, 8]} />
          <meshStandardMaterial color="#2a2f3a" roughness={0.5} metalness={0.4} />
        </mesh>
        <mesh position={[-0.02, -0.44, 0.32]}>
          <sphereGeometry args={[0.06, 8, 8]} />
          <meshStandardMaterial color="#dde3ec" roughness={0.4} metalness={0.3} />
        </mesh>
      </group>
      {/* bras droit */}
      <group ref={armR} position={[0.28, 1.04, 0]}>
        <mesh position={[0, -0.22, 0.1]} rotation={[0.35, 0, -0.15]} castShadow>
          <capsuleGeometry args={[0.055, 0.34, 4, 8]} />
          <meshStandardMaterial color="#2a2f3a" roughness={0.5} metalness={0.4} />
        </mesh>
        <mesh position={[0.02, -0.44, 0.32]}>
          <sphereGeometry args={[0.06, 8, 8]} />
          <meshStandardMaterial color="#dde3ec" roughness={0.4} metalness={0.3} />
        </mesh>
      </group>
    </group>
  );
}
