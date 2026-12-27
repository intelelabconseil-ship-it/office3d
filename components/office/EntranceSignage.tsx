"use client";

import { useEffect, useState } from "react";
import * as THREE from "three";

const BOARD_W = 2.35;
const BOARD_H = 2.6;
const BOARD_BOTTOM = 0.4;
const BOARD_D = 0.08;

/**
 * Fiche signalétique du cabinet, posée à l'entrée (à droite des portes vitrées) :
 * bannière de couverture + logo officiel INTELELAB CONSEIL sur un panneau
 * double face, rétroéclairé, avec ligne d'accent orange de la charte.
 */
export default function EntranceSignage() {
  const [logo, setLogo] = useState<THREE.Texture | null>(null);
  const [banner, setBanner] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    const loader = new THREE.TextureLoader();
    loader.load("/branding/logo.png", (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      setLogo(t);
    });
    loader.load("/branding/banniere.png", (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      setBanner(t);
    });
  }, []);

  const boardCenterY = BOARD_BOTTOM + BOARD_H / 2;
  // bannière de couverture 3:1 (1500×500) en haut du panneau
  const bannerW = BOARD_W - 0.24;
  const bannerH = bannerW / (1500 / 500);
  const bannerY = BOARD_BOTTOM + BOARD_H - 0.1 - bannerH / 2;
  // logo carré sous la bannière, centré dans l'espace restant
  const logoS = 1.05;
  const logoY = BOARD_BOTTOM + (BOARD_H - 0.1 - bannerH) / 2;

  return (
    <group position={[3.4, 0, 6.75]}>
      {/* socle + pieds */}
      <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.75, 0.06, 0.5]} />
        <meshStandardMaterial color="#1c2028" roughness={0.55} metalness={0.35} />
      </mesh>
      {[-0.72, 0.72].map((x) => (
        <mesh key={x} position={[x, 0.26, 0]} castShadow>
          <boxGeometry args={[0.07, 0.44, 0.07]} />
          <meshStandardMaterial color="#3a3f47" metalness={0.75} roughness={0.35} />
        </mesh>
      ))}

      {/* panneau principal */}
      <mesh position={[0, boardCenterY, 0]} castShadow receiveShadow>
        <boxGeometry args={[BOARD_W, BOARD_H, BOARD_D]} />
        <meshStandardMaterial color="#14181f" roughness={0.5} metalness={0.15} />
      </mesh>
      {/* liseré supérieur (accent orange de la charte) */}
      <mesh position={[0, BOARD_BOTTOM + BOARD_H - 0.015, BOARD_D / 2 + 0.012]}>
        <boxGeometry args={[BOARD_W - 0.06, 0.028, 0.012]} />
        <meshStandardMaterial color="#f0622f" emissive="#f0622f" emissiveIntensity={1.9} toneMapped={false} />
      </mesh>

      {/* ---------- face avant : bannière + logo ---------- */}
      <group position={[0, 0, BOARD_D / 2 + 0.005]}>
        {banner ? (
          <mesh position={[0, bannerY, 0]}>
            <planeGeometry args={[bannerW, bannerH]} />
            <meshStandardMaterial
              map={banner}
              emissive="#ffffff"
              emissiveMap={banner}
              emissiveIntensity={0.5}
              toneMapped={false}
              roughness={0.4}
            />
          </mesh>
        ) : (
          <mesh position={[0, bannerY, 0]}>
            <planeGeometry args={[bannerW, bannerH]} />
            <meshStandardMaterial color="#0b0e14" roughness={0.6} />
          </mesh>
        )}
        {logo ? (
          <mesh position={[0, logoY, 0]}>
            <planeGeometry args={[logoS, logoS]} />
            <meshStandardMaterial
              map={logo}
              emissive="#ffffff"
              emissiveMap={logo}
              emissiveIntensity={0.32}
              toneMapped={false}
              roughness={0.55}
            />
          </mesh>
        ) : null}
      </group>

      {/* ---------- face arrière : logo (visible depuis l'intérieur) ---------- */}
      <group position={[0, 0, -(BOARD_D / 2 + 0.005)]} rotation={[0, Math.PI, 0]}>
        {logo ? (
          <mesh position={[0, boardCenterY + 0.1, 0]}>
            <planeGeometry args={[1.15, 1.15]} />
            <meshStandardMaterial
              map={logo}
              emissive="#ffffff"
              emissiveMap={logo}
              emissiveIntensity={0.32}
              toneMapped={false}
              roughness={0.55}
            />
          </mesh>
        ) : (
          <mesh position={[0, boardCenterY + 0.1, 0]}>
            <planeGeometry args={[1.15, 1.15]} />
            <meshStandardMaterial color="#0b0e14" roughness={0.6} />
          </mesh>
        )}
        <mesh position={[0, BOARD_BOTTOM + 0.28, 0]}>
          <boxGeometry args={[BOARD_W - 0.3, 0.02, 0.01]} />
          <meshStandardMaterial color="#f0622f" emissive="#f0622f" emissiveIntensity={1.6} toneMapped={false} />
        </mesh>
      </group>

      {/* éclairage d'accueil */}
      <pointLight position={[0, 2.55, 1.5]} intensity={7} distance={5} decay={2} color="#ffdcae" />
    </group>
  );
}
