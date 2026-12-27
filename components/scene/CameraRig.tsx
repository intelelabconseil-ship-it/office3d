"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useThree, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useOffice } from "@/lib/store";
import { useAgents } from "@/lib/agentStore";
import { OVERVIEW } from "@/lib/agents";

/** Vue dédiée sur la fiche signalétique d'entrée (lien profond ?view=entree) */
const ENTRANCE_VIEW = {
  cam: [3.4, 2.05, 11.2] as [number, number, number],
  target: [3.4, 1.55, 6.75] as [number, number, number],
};

type Tween = {
  fromCam: THREE.Vector3;
  fromTgt: THREE.Vector3;
  toCam: THREE.Vector3;
  toTgt: THREE.Vector3;
  start: number;
  dur: number;
};

export default function CameraRig() {
  const controlsRef = useRef<any>(null);
  const tweenRef = useRef<Tween | null>(null);
  const camera = useThree((s) => s.camera);
  const camRequest = useOffice((s) => s.camRequest);
  const nonceSeen = useRef<number>(-1);

  // Annule le tween dès que l'utilisateur prend la main
  useEffect(() => {
    const c = controlsRef.current;
    if (!c) return;
    const cancel = () => (tweenRef.current = null);
    c.addEventListener("start", cancel);
    return () => c.removeEventListener("start", cancel);
  }, [controlsRef.current]);

  useEffect(() => {
    if (!camRequest || camRequest.nonce === nonceSeen.current) return;
    nonceSeen.current = camRequest.nonce;

    let goal = OVERVIEW;
    if (camRequest.type === "agent") {
      const def = useAgents.getState().defs.find((d) => d.id === camRequest.id);
      goal = def ? def.focus : OVERVIEW;
    } else if (camRequest.type === "enter") {
      camera.position.set(0, 16.5, 23.5);
      if (controlsRef.current) {
        controlsRef.current.target.set(0, 1.2, -1);
      }
      // vue directe sur la fiche signalétique si ?view=entree
      if (
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("view") === "entree"
      ) {
        goal = ENTRANCE_VIEW;
      }
    }

    const dur =
      camRequest.type === "enter" ? 2800 : camRequest.type === "agent" ? 1500 : 1200;

    tweenRef.current = {
      fromCam: camera.position.clone(),
      fromTgt: controlsRef.current
        ? controlsRef.current.target.clone()
        : new THREE.Vector3(0, 1, 0),
      toCam: new THREE.Vector3(...goal.cam),
      toTgt: new THREE.Vector3(...goal.target),
      start: performance.now(),
      dur,
    };
  }, [camRequest, camera]);

  useFrame(() => {
    const t = tweenRef.current;
    if (!t || !controlsRef.current) return;
    const k = Math.min(1, (performance.now() - t.start) / t.dur);
    const e = 1 - Math.pow(1 - k, 3);
    camera.position.lerpVectors(t.fromCam, t.toCam, e);
    controlsRef.current.target.lerpVectors(t.fromTgt, t.toTgt, e);
    controlsRef.current.update();
    if (k >= 1) tweenRef.current = null;
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.09}
      minDistance={2.2}
      maxDistance={42}
      maxPolarAngle={Math.PI / 2 - 0.04}
      target={[...OVERVIEW.target]}
    />
  );
}
