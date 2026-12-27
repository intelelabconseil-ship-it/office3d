"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  AGENT_DEFS,
  buildFocus,
  slugify,
  type AgentDef,
  type KpiDef,
} from "./agents";
import { useSettings } from "./settings";
import { useChat } from "./chat";
import { useDocuments } from "./documents";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

/** Données d'un agent saisies dans le formulaire (sans id ni focus) */
export interface AgentDraft {
  name: string;
  role: string;
  domain: string;
  color: string;
  description: string;
  systemPrompt: string;
  position: [number, number, number];
  rotationY: number;
  kpis: KpiDef[];
}

interface AgentsState {
  /** Équipe du cabinet : définitions persistées dans le navigateur */
  defs: AgentDef[];
  hydrated: boolean;

  setHydrated: (v: boolean) => void;
  /** Crée un agent et renvoie son identifiant */
  addAgent: (draft: AgentDraft) => string;
  /** Modifie un agent (nom, rôle, prompt, poste, indicateurs…) */
  updateAgent: (id: string, patch: Partial<AgentDraft>) => void;
  /** Supprime un agent de l'équipe */
  removeAgent: (id: string) => void;
  /** Restaure l'équipe par défaut du cabinet */
  resetAgents: () => void;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/** Identifiant unique et stable dérivé du nom */
function freshId(name: string, existing: string[]): string {
  const base = slugify(name);
  let id = base;
  let n = 2;
  while (existing.includes(id)) {
    id = `${base}-${n++}`;
  }
  return id;
}

/** Supprime les références d'un agent dans les autres stores (voix, MCP, apps, discussions, livrables) */
export function purgeAgentReferences(agentId: string) {
  useSettings.getState().purgeAgent(agentId);
  useChat.getState().clear(agentId);
  useDocuments.getState().clearAgent(agentId);
}

/** Rejette les définitions corrompues issues d'un vieux localStorage */
function sanitize(defs: unknown): AgentDef[] {
  if (!Array.isArray(defs)) return AGENT_DEFS;
  const seen = new Set<string>();
  const clean: AgentDef[] = [];
  for (const d of defs) {
    const def = d as AgentDef;
    if (
      !def ||
      typeof def.id !== "string" ||
      !def.id ||
      typeof def.name !== "string" ||
      !def.name ||
      typeof def.role !== "string" ||
      !def.role ||
      !Array.isArray(def.position) ||
      def.position.length !== 3 ||
      typeof def.rotationY !== "number" ||
      !Array.isArray(def.kpis)
    ) {
      continue;
    }
    if (seen.has(def.id)) continue;
    seen.add(def.id);
    clean.push({
      ...def,
      domain: def.domain || def.role,
      color: def.color || "#5B9DFF",
      description: def.description || "",
      systemPrompt: def.systemPrompt || "",
      focus: buildFocus(
        [def.position[0], def.position[1] ?? 0, def.position[2]],
        def.rotationY
      ),
      kpis: def.kpis.map((k) => ({ ...k })),
    });
  }
  return clean;
}

/* ------------------------------------------------------------------ */
/*  Store persisté (localStorage : intelelab-agents-v1)                */
/* ------------------------------------------------------------------ */

export const useAgents = create<AgentsState>()(
  persist(
    (set, get) => ({
      defs: AGENT_DEFS,
      hydrated: false,

      setHydrated: (v) => set({ hydrated: v }),

      addAgent: (draft) => {
        const id = freshId(draft.name, get().defs.map((d) => d.id));
        const def: AgentDef = {
          id,
          ...draft,
          focus: buildFocus(draft.position, draft.rotationY),
        };
        set((s) => ({ defs: [...s.defs, def] }));
        return id;
      },

      updateAgent: (id, patch) =>
        set((s) => ({
          defs: s.defs.map((d) => {
            if (d.id !== id) return d;
            const next: AgentDef = { ...d, ...patch };
            next.focus = buildFocus(next.position, next.rotationY);
            return next;
          }),
        })),

      removeAgent: (id) =>
        set((s) => ({ defs: s.defs.filter((d) => d.id !== id) })),

      resetAgents: () =>
        set({
          defs: AGENT_DEFS.map((d) => ({
            ...d,
            position: [...d.position] as [number, number, number],
            focus: { cam: [...d.focus.cam] as [number, number, number], target: [...d.focus.target] as [number, number, number] },
            kpis: d.kpis.map((k) => ({ ...k })),
          })),
        }),
    }),
    {
      name: "intelelab-agents-v1",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (s) => ({ defs: s.defs }),
      merge: (persisted, current) => {
        const p = persisted as { defs?: AgentDef[] } | undefined;
        return {
          ...current,
          defs: p && Array.isArray(p.defs) ? sanitize(p.defs) : current.defs,
        };
      },
    }
  )
);

/** À appeler une fois côté client pour charger l'équipe sauvegardée. */
export function hydrateAgents() {
  if (typeof window === "undefined") return;
  useAgents.persist.rehydrate();
  useAgents.getState().setHydrated(true);
}
