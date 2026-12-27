import type { AgentDef } from "./agents";
import type { AABB } from "./hitboxes";

/** Colliders fixes du mobilier (déplacement en première personne) */
export const STATIC_COLLIDERS: AABB[] = [
  { x: 0, z: -7.2, hx: 2.0, hz: 1.25 }, // bureau de l'associée-gérante
  { x: 8, z: -5.6, hx: 3.0, hz: 2.35 }, // salle de réunion
  { x: 8.5, z: 4.6, hx: 1.55, hz: 1.0 }, // coin café
  { x: 3.2, z: 7.9, hx: 1.2, hz: 0.7 }, // accueil
  { x: -11.8, z: 7.6, hx: 0.45, hz: 0.45 },
  { x: 11.6, z: 7.8, hx: 0.45, hz: 0.45 },
  { x: -11.8, z: -7.6, hx: 0.45, hz: 0.45 },
  { x: 11.8, z: -1.0, hx: 0.45, hz: 0.45 },
];

/** Colliders des postes de travail, déduits de l'équipe courante */
export function agentColliders(defs: AgentDef[]): AABB[] {
  return defs.map((d) => {
    const rotated = Math.abs(Math.sin(d.rotationY)) > 0.5;
    return {
      x: d.position[0],
      z: d.position[2],
      hx: rotated ? 1.3 : 1.5,
      hz: rotated ? 1.5 : 1.3,
    };
  });
}

/* Cache : la liste n'est reconstruite que si l'équipe change */
let cachedDefs: AgentDef[] | null = null;
let cachedList: AABB[] = [];

/** Colliders complets (mobilier + postes de l'équipe passée en argument) */
export function collidersFor(defs: AgentDef[]): AABB[] {
  if (defs !== cachedDefs) {
    cachedDefs = defs;
    cachedList = [...agentColliders(defs), ...STATIC_COLLIDERS];
  }
  return cachedList;
}

export const WALK_BOUNDS = { x: 12.3, z: 8.3 };
