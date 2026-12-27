import * as THREE from "three";

/** Registre des hitboxes des agents (pour le raycast en mode visite) */
export const hitboxes = new Map<string, THREE.Object3D>();

export interface AABB {
  x: number;
  z: number;
  hx: number;
  hz: number;
}
