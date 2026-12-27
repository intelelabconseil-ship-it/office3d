"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useThree, useFrame } from "@react-three/fiber";
import { PointerLockControls } from "@react-three/drei";
import { useOffice } from "@/lib/store";
import { useAgents } from "@/lib/agentStore";
import { hitboxes } from "@/lib/hitboxes";
import { collidersFor, WALK_BOUNDS } from "@/lib/collision";

const EYE = 1.62;

export default function WalkControls() {
  const controlsRef = useRef<any>(null);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const keys = useRef<Record<string, boolean>>({});
  const vel = useRef(new THREE.Vector3());
  const fwd = useRef(new THREE.Vector3());
  const right = useRef(new THREE.Vector3());

  // Position de départ dans le hall
  useEffect(() => {
    camera.position.set(0, EYE, 6.4);
    camera.lookAt(0, 1.4, -4);
    const t = setTimeout(() => {
      try {
        controlsRef.current?.lock();
      } catch {
        /* l'utilisateur cliquera pour verrouiller */
      }
    }, 80);
    return () => clearTimeout(t);
  }, [camera]);

  // Clavier
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      keys.current[e.code] = true;
    };
    const up = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // Clic (verrouillé) : sélectionne l'agent visé au centre de l'écran
  useEffect(() => {
    const ray = new THREE.Raycaster();
    const center = new THREE.Vector2(0, 0);
    const onClick = () => {
      if (document.pointerLockElement !== gl.domElement) return;
      ray.setFromCamera(center, camera);
      const hits = ray.intersectObjects([...hitboxes.values()], false);
      const hit = hits.find((h) => h.object.userData?.agentId);
      if (hit) useOffice.getState().selectAgent(hit.object.userData.agentId);
    };
    gl.domElement.addEventListener("click", onClick);
    return () => gl.domElement.removeEventListener("click", onClick);
  }, [camera, gl]);

  useFrame((_, delta) => {
    const k = keys.current;
    const locked = document.pointerLockElement === gl.domElement;
    const speed = k["ShiftLeft"] || k["ShiftRight"] ? 6.2 : 3.1;

    fwd.current
      .set(0, 0, -1)
      .applyQuaternion(camera.quaternion)
      .setY(0)
      .normalize();
    right.current
      .set(1, 0, 0)
      .applyQuaternion(camera.quaternion)
      .setY(0)
      .normalize();

    const move = new THREE.Vector3();
    if (locked) {
      if (k["KeyW"] || k["ArrowUp"]) move.add(fwd.current);
      if (k["KeyS"] || k["ArrowDown"]) move.sub(fwd.current);
      if (k["KeyD"] || k["ArrowRight"]) move.add(right.current);
      if (k["KeyA"] || k["ArrowLeft"]) move.sub(right.current);
    }
    if (move.lengthSq() > 0) move.normalize().multiplyScalar(speed);
    vel.current.lerp(move, Math.min(1, delta * 10));

    const p = camera.position;
    const nx = p.x + vel.current.x * delta;
    const nz = p.z + vel.current.z * delta;

    // Résolution des collisions boîte par boîte (poussée hors du collider)
    let px = nx;
    let pz = nz;
    const r = 0.38;
    for (const c of collidersFor(useAgents.getState().defs)) {
      if (
        px > c.x - c.hx - r &&
        px < c.x + c.hx + r &&
        pz > c.z - c.hz - r &&
        pz < c.z + c.hz + r
      ) {
        const dxLeft = Math.abs(px - (c.x - c.hx - r));
        const dxRight = Math.abs(c.x + c.hx + r - px);
        const dzTop = Math.abs(pz - (c.z - c.hz - r));
        const dzBottom = Math.abs(c.z + c.hz + r - pz);
        const m = Math.min(dxLeft, dxRight, dzTop, dzBottom);
        if (m === dxLeft) px = c.x - c.hx - r;
        else if (m === dxRight) px = c.x + c.hx + r;
        else if (m === dzTop) pz = c.z - c.hz - r;
        else pz = c.z + c.hz + r;
      }
    }
    p.x = THREE.MathUtils.clamp(px, -WALK_BOUNDS.x, WALK_BOUNDS.x);
    p.z = THREE.MathUtils.clamp(pz, -WALK_BOUNDS.z, WALK_BOUNDS.z);
    p.y = EYE;
  });

  return (
    <PointerLockControls
      ref={controlsRef}
      onLock={() => useOffice.getState().setWalkLocked(true)}
      onUnlock={() => useOffice.getState().setWalkLocked(false)}
    />
  );
}
