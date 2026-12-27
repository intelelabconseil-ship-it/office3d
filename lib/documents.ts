"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

/* ------------------------------------------------------------------ */
/*  Livrables produits par les agents                                  */
/* ------------------------------------------------------------------ */

export interface DocEntry {
  id: string;
  /** agent producteur */
  agentId: string;
  agentName: string;
  agentColor: string;
  /** titre du livrable (extrait par le modèle ou = mission) */
  title: string;
  /** mission d'origine */
  task: string;
  /** contenu Markdown du livrable */
  content: string;
  createdAt: number;
  status: "ready" | "error";
  /** message d'erreur si status = "error" */
  error: string;
}

interface DocumentsState {
  /** tous les livrables du cabinet, persistés dans le navigateur */
  docs: DocEntry[];
  hydrated: boolean;
  setHydrated: (v: boolean) => void;
  addDoc: (doc: Omit<DocEntry, "id" | "createdAt">) => void;
  removeDoc: (id: string) => void;
  /** supprime tous les livrables d'un agent (suppression d'agent) */
  clearAgent: (agentId: string) => void;
  clearAll: () => void;
}

/** Rejette les entrées corrompues issues d'un vieux localStorage */
function sanitize(docs: unknown): DocEntry[] {
  if (!Array.isArray(docs)) return [];
  const clean: DocEntry[] = [];
  for (const d of docs) {
    const doc = d as DocEntry;
    if (!doc || typeof doc.id !== "string" || typeof doc.agentId !== "string") continue;
    clean.push({
      id: doc.id,
      agentId: doc.agentId,
      agentName: typeof doc.agentName === "string" ? doc.agentName : doc.agentId,
      agentColor: typeof doc.agentColor === "string" ? doc.agentColor : "#5B9DFF",
      title: typeof doc.title === "string" ? doc.title : "Livrable",
      task: typeof doc.task === "string" ? doc.task : "",
      content: typeof doc.content === "string" ? doc.content : "",
      createdAt: typeof doc.createdAt === "number" ? doc.createdAt : Date.now(),
      status: doc.status === "error" ? "error" : "ready",
      error: typeof doc.error === "string" ? doc.error : "",
    });
  }
  return clean;
}

let seq = 0;
const docId = () => `doc_${Date.now().toString(36)}_${(seq++).toString(36)}`;

export const useDocuments = create<DocumentsState>()(
  persist(
    (set) => ({
      docs: [],
      hydrated: false,

      setHydrated: (v) => set({ hydrated: v }),

      addDoc: (doc) =>
        set((s) => ({
          docs: [{ ...doc, id: docId(), createdAt: Date.now() }, ...s.docs].slice(0, 200),
        })),

      removeDoc: (id) => set((s) => ({ docs: s.docs.filter((d) => d.id !== id) })),

      clearAgent: (agentId) =>
        set((s) => ({ docs: s.docs.filter((d) => d.agentId !== agentId) })),

      clearAll: () => set({ docs: [] }),
    }),
    {
      name: "intelelab-docs-v1",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (s) => ({ docs: s.docs }),
      merge: (persisted, current) => {
        const p = persisted as { docs?: DocEntry[] } | undefined;
        return {
          ...current,
          docs: p && Array.isArray(p.docs) ? sanitize(p.docs) : current.docs,
        };
      },
    }
  )
);

/** À appeler une fois côté client pour charger les livrables sauvegardés. */
export function hydrateDocuments() {
  if (typeof window === "undefined") return;
  useDocuments.persist.rehydrate();
  useDocuments.getState().setHydrated(true);
}

/** Sélecteur : livrables d'un agent, du plus récent au plus ancien */
export function agentDocs(docs: DocEntry[], agentId: string): DocEntry[] {
  return docs.filter((d) => d.agentId === agentId);
}
