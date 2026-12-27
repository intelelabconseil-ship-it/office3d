"use client";

import { useMemo } from "react";
import * as THREE from "three";

/* ---------- Textures procédurales ---------- */

function makeWoodTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const palette = ["#b98d5f", "#b08456", "#c29468", "#aa7c50", "#bd9266", "#a87e52"];
  const rows = 16;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    ctx.fillStyle = palette[(r * 7 + 3) % palette.length];
    ctx.fillRect(0, y, 512, rh);
    // veinage
    for (let i = 0; i < 14; i++) {
      ctx.strokeStyle = `rgba(90, 60, 35, ${0.05 + Math.random() * 0.07})`;
      ctx.lineWidth = 0.7 + Math.random();
      ctx.beginPath();
      const gy = y + Math.random() * rh;
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(140, gy + (Math.random() - 0.5) * 4, 360, gy + (Math.random() - 0.5) * 4, 512, gy);
      ctx.stroke();
    }
    // nœuds occasionnels
    if (Math.random() < 0.4) {
      ctx.fillStyle = "rgba(70, 45, 25, 0.25)";
      ctx.beginPath();
      ctx.ellipse(Math.random() * 512, y + rh / 2, 3.5, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // joint horizontal
    ctx.fillStyle = "rgba(60, 42, 28, 0.55)";
    ctx.fillRect(0, y, 512, 1.6);
    // joint vertical décalé
    const vx = ((r * 137) % 512) + 0.5;
    ctx.fillRect(vx, y, 1.6, rh);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 3.6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeCityWindowTexture(seed: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#04060e";
  ctx.fillRect(0, 0, 128, 256);
  const cols = 12;
  const rowsN = 30;
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rowsN; y++) {
      const rnd = Math.abs(Math.sin(seed + x * 12.9898 + y * 78.233)) % 1;
      if (rnd > 0.55) {
        const warm = Math.abs(Math.sin(x * 3.7 + seed + y)) > 0.45;
        ctx.fillStyle = warm ? "#ffcf9e" : "#9fc2ff";
        ctx.globalAlpha = 0.5 + (rnd % 0.5);
        ctx.fillRect(x * 10.6 + 2.5, y * 8.5 + 2, 6.5, 4.8);
      }
    }
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLogoDecal(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1280;
  c.height = 270;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 1280, 270);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#dfe8f6";
  ctx.font = "800 88px Inter, Arial, sans-serif";
  ctx.letterSpacing = "14px";
  ctx.fillText("INTELELAB CONSEIL", 640, 96);
  ctx.fillStyle = "#7cc4ff";
  ctx.font = "700 26px Inter, Arial, sans-serif";
  ctx.letterSpacing = "6px";
  ctx.fillText("— INTELLIGENCE ARTIFICIELLE POUR LA FINANCE MODERNE —", 640, 208);
  return new THREE.CanvasTexture(c);
}

/* ---------- Ville nocturne ---------- */

function City() {
  const buildings = useMemo(() => {
    const texs = [makeCityWindowTexture(1), makeCityWindowTexture(7), makeCityWindowTexture(13)];
    const list: {
      x: number;
      z: number;
      w: number;
      h: number;
      d: number;
      tex: THREE.CanvasTexture;
      intensity: number;
    }[] = [];
    for (let i = 0; i < 46; i++) {
      const ang = (i / 46) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const radius = 23 + Math.random() * 13;
      const h = 5 + Math.pow(Math.random(), 1.7) * 24;
      list.push({
        x: Math.cos(ang) * radius,
        z: Math.sin(ang) * radius,
        w: 2.6 + Math.random() * 5,
        d: 2.6 + Math.random() * 5,
        h,
        tex: texs[i % 3],
        intensity: 0.45 + Math.random() * 0.4,
      });
    }
    return list;
  }, []);

  const stars = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 95;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = 10 + r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return geo;
  }, []);

  return (
    <group>
      {/* sol extérieur */}
      <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[240, 240]} />
        <meshStandardMaterial color="#070b16" roughness={1} />
      </mesh>
      {/* immeubles */}
      {buildings.map((b, i) => (
        <mesh key={i} position={[b.x, b.h / 2, b.z]}>
          <boxGeometry args={[b.w, b.h, b.d]} />
          <meshStandardMaterial
            color="#0d1322"
            roughness={0.9}
            emissive="#ffc98a"
            emissiveMap={b.tex}
            emissiveIntensity={b.intensity}
          />
        </mesh>
      ))}
      {/* étoiles */}
      <points geometry={stars}>
        <pointsMaterial color="#cfd8ff" size={0.65} sizeAttenuation transparent opacity={0.85} />
      </points>
      {/* lune */}
      <mesh position={[-38, 30, -34]}>
        <sphereGeometry args={[2.4, 24, 24]} />
        <meshBasicMaterial color="#e9efff" />
      </mesh>
    </group>
  );
}

/* ---------- Plante verte ---------- */

function Plant({
  position,
  scale = 1,
}: {
  position: [number, number, number];
  scale?: number;
}) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.2, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.15, 0.4, 12]} />
        <meshStandardMaterial color="#3a3f4a" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.41, 0]}>
        <cylinderGeometry args={[0.185, 0.185, 0.03, 12]} />
        <meshStandardMaterial color="#2b2118" roughness={1} />
      </mesh>
      <mesh position={[0, 0.62, 0]} castShadow>
        <cylinderGeometry args={[0.025, 0.035, 0.45, 8]} />
        <meshStandardMaterial color="#5a4632" roughness={0.9} />
      </mesh>
      <mesh position={[0.06, 1.0, 0.02]} castShadow>
        <sphereGeometry args={[0.3, 12, 10]} />
        <meshStandardMaterial color="#2e7d4f" roughness={0.85} />
      </mesh>
      <mesh position={[-0.14, 0.84, -0.06]} castShadow>
        <sphereGeometry args={[0.24, 12, 10]} />
        <meshStandardMaterial color="#28704a" roughness={0.85} />
      </mesh>
      <mesh position={[0.02, 1.22, -0.12]} castShadow>
        <sphereGeometry args={[0.2, 12, 10]} />
        <meshStandardMaterial color="#348a58" roughness={0.85} />
      </mesh>
    </group>
  );
}

/* ---------- Composant principal ---------- */

export default function Room() {
  const wood = useMemo(() => makeWoodTexture(), []);
  const logo = useMemo(() => makeLogoDecal(), []);

  return (
    <group>
      {/* ---------- Lumière ---------- */}
      <hemisphereLight args={["#3a4a72", "#5a5348", 0.55]} />
      <ambientLight intensity={0.16} />
      <directionalLight
        position={[-10, 10, 7]}
        intensity={1.15}
        color="#ffe2b8"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-6, 12, -10]} intensity={0.32} color="#8fa8e8" />
      <directionalLight position={[13, 6, 5]} intensity={0.22} color="#6f8fd0" />
      <pointLight position={[-6, 3.15, -4]} intensity={24} distance={17} decay={2} color="#ffdcae" />
      <pointLight position={[6, 3.15, -4]} intensity={24} distance={17} decay={2} color="#ffdcae" />
      <pointLight position={[-6, 3.15, 3.5]} intensity={22} distance={17} decay={2} color="#ffdcae" />
      <pointLight position={[6, 3.15, 3.5]} intensity={22} distance={17} decay={2} color="#ffdcae" />
      {/* éclairage du côté réunion / café */}
      <pointLight position={[8, 2.7, -5.6]} intensity={14} distance={10} decay={2} color="#ffe2c0" />
      <pointLight position={[8.5, 2.9, 4.6]} intensity={13} distance={9} decay={2} color="#ffd9a0" />
      <pointLight position={[10.8, 3.0, 0.5]} intensity={16} distance={12} decay={2} color="#ffdcae" />

      {/* ---------- Extérieur ---------- */}
      <City />

      {/* ---------- Sol ---------- */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[26, 18]} />
        <meshStandardMaterial map={wood} roughness={0.55} metalness={0.04} />
      </mesh>

      {/* tapis sous les rangées de bureaux */}
      {[-6.2, 6.2].map((x) => (
        <mesh key={x} position={[x, 0.015, -1.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[1, 40]} />
          <meshStandardMaterial color="#2c3547" roughness={0.96} />
        </mesh>
      ))}
      <mesh position={[0, 0.015, -6.9]} rotation={[-Math.PI / 2, 0, 0]} scale={[2.6, 1.55, 1]}>
        <circleGeometry args={[1, 40]} />
        <meshStandardMaterial color="#342d40" roughness={0.96} />
      </mesh>

      {/* ---------- Plafond (double face : vu de l'intérieur ET vu du dessus) ---------- */}
      <mesh position={[0, 3.7, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[26, 18]} />
        <meshStandardMaterial color="#e6e3dc" roughness={0.95} side={THREE.DoubleSide} />
      </mesh>
      {/* panneaux lumineux encastrés */}
      {[-9, -4.5, 0, 4.5, 9].map((x) =>
        [-5.5, -1, 3.5].map((z) => (
          <mesh key={`${x}:${z}`} position={[x, 3.655, z]}>
            <boxGeometry args={[1.15, 0.035, 1.15]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive="#fff2df"
              emissiveIntensity={0.9}
              roughness={0.4}
            />
          </mesh>
        ))
      )}

      {/* ---------- Mur du fond (plein) ---------- */}
      <mesh position={[0, 1.85, -9.12]} receiveShadow>
        <boxGeometry args={[26, 3.7, 0.24]} />
        <meshStandardMaterial color="#ece7de" roughness={0.92} />
      </mesh>

      {/* ---------- Mur droit (plein + logo) ---------- */}
      <mesh position={[13.12, 1.85, 0]} receiveShadow>
        <boxGeometry args={[0.24, 3.7, 18]} />
        <meshStandardMaterial color="#ece7de" roughness={0.92} />
      </mesh>
      <mesh position={[12.98, 2.35, 0.5]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[7.2, 1.55]} />
        <meshStandardMaterial
          map={logo}
          transparent
          roughness={0.9}
          color="#9fb2cf"
        />
      </mesh>

      {/* ---------- Mur gauche (vitrage) ---------- */}
      <mesh position={[-12.94, 1.7, 0]}>
        <boxGeometry args={[0.06, 3.1, 14]} />
        <meshPhysicalMaterial
          color="#a8c6e8"
          transparent
          opacity={0.09}
          roughness={0.08}
          metalness={0.4}
        />
      </mesh>
      {/* montants verticaux */}
      {Array.from({ length: 7 }, (_, i) => -7 + i * (14 / 6)).map((z) => (
        <mesh key={z} position={[-12.94, 1.75, z]}>
          <boxGeometry args={[0.12, 3.5, 0.1]} />
          <meshStandardMaterial color="#2c3038" metalness={0.7} roughness={0.4} />
        </mesh>
      ))}
      {/* rails haut/bas */}
      {[3.42, 0.08].map((y) => (
        <mesh key={y} position={[-12.94, y, 0]}>
          <boxGeometry args={[0.14, 0.14, 14.3]} />
          <meshStandardMaterial color="#2c3038" metalness={0.7} roughness={0.4} />
        </mesh>
      ))}
      {/* allège */}
      <mesh position={[-12.8, 0.06, 0]}>
        <boxGeometry args={[0.34, 0.12, 14.3]} />
        <meshStandardMaterial color="#d9d2c6" roughness={0.9} />
      </mesh>

      {/* ---------- Mur avant (vitrage + porte) ---------- */}
      <mesh position={[0, 1.7, 8.94]}>
        <boxGeometry args={[25, 3.1, 0.06]} />
        <meshPhysicalMaterial
          color="#a8c6e8"
          transparent
          opacity={0.09}
          roughness={0.08}
          metalness={0.4}
        />
      </mesh>
      {Array.from({ length: 11 }, (_, i) => -12.5 + i * 2.5).map((x) => (
        <mesh key={x} position={[x, 1.75, 8.94]}>
          <boxGeometry args={[0.1, 3.5, 0.12]} />
          <meshStandardMaterial color="#2c3038" metalness={0.7} roughness={0.4} />
        </mesh>
      ))}
      {[3.42, 0.08].map((y) => (
        <mesh key={y} position={[0, y, 8.94]}>
          <boxGeometry args={[25.2, 0.14, 0.14]} />
          <meshStandardMaterial color="#2c3038" metalness={0.7} roughness={0.4} />
        </mesh>
      ))}

      {/* porte vitrée double */}
      {[-0.62, 0.62].map((x) => (
        <group key={x}>
          <mesh position={[x, 1.6, 8.9]}>
            <boxGeometry args={[1.18, 3.04, 0.05]} />
            <meshPhysicalMaterial
              color="#b9d4ee"
              transparent
              opacity={0.14}
              roughness={0.06}
              metalness={0.35}
            />
          </mesh>
          <mesh position={[x + (x < 0 ? -0.56 : 0.56), 1.6, 8.9]}>
            <boxGeometry args={[0.06, 3.1, 0.08]} />
            <meshStandardMaterial color="#23262e" metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh position={[x + (x < 0 ? 0.42 : -0.42), 1.15, 8.82]}>
            <boxGeometry args={[0.05, 0.62, 0.05]} />
            <meshStandardMaterial color="#8b95a4" metalness={0.9} roughness={0.25} />
          </mesh>
        </group>
      ))}
      {/* panneau d'entrée au-dessus de la porte */}
      <mesh position={[0, 3.28, 8.86]}>
        <planeGeometry args={[4.4, 0.78]} />
        <meshStandardMaterial map={logo} transparent color="#cfe0f5" roughness={0.85} />
      </mesh>

      {/* ---------- Plinthes ---------- */}
      {[
        { p: [0, 0.07, -8.93], s: [26, 0.14, 0.06] },
        { p: [13.0, 0.07, 0], s: [0.06, 0.14, 18] },
        { p: [-12.86, 0.07, -7.35], s: [0.06, 0.14, 3.3] },
        { p: [-12.86, 0.07, 7.35], s: [0.06, 0.14, 3.3] },
      ].map((b, i) => (
        <mesh key={i} position={b.p as [number, number, number]}>
          <boxGeometry args={b.s as [number, number, number]} />
          <meshStandardMaterial color="#2a2e36" roughness={0.7} />
        </mesh>
      ))}

      {/* ---------- Plantes ---------- */}
      <Plant position={[-11.6, 0, 7.5]} scale={1.25} />
      <Plant position={[11.4, 0, 7.7]} />
      <Plant position={[-11.6, 0, -7.5]} />
      <Plant position={[11.5, 0, -0.8]} scale={1.1} />
      <Plant position={[4.4, 0, -8.35]} />
      <Plant position={[-4.6, 0, -8.4]} scale={0.9} />
    </group>
  );
}
