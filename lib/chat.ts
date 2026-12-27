"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  time: string;
  /** trace d'un outil MCP appelé par l'agent */
  toolCallId?: string;
  /** nom affiché de l'outil, ex. "recrut · search_cvs" */
  toolName?: string;
  /** l'outil a-t-il réussi */
  toolOk?: boolean;
  /** message envoyé via le champ « mission » de l'espace agent */
  mission?: boolean;
  /** message reçu par la messagerie interne : auteur = un collègue, pas la direction */
  peer?: { fromId: string; fromName: string; fromColor: string };
  /** appels d'outils demandés par le modèle sur ce message assistant */
  toolCalls?: { id: string; name: string; arguments: string }[];
}

interface ChatState {
  threads: Record<string, ChatMessage[]>;
  typing: Record<string, boolean>;
  errors: Record<string, string>;
  /** agent dont la fenêtre de conversation est ouverte (null = fermée) */
  openId: string | null;

  push: (agentId: string, role: ChatMessage["role"], content: string, extra?: Partial<ChatMessage>) => void;
  setTyping: (agentId: string, v: boolean) => void;
  setError: (agentId: string, message: string) => void;
  clear: (agentId: string) => void;
  openChat: (agentId: string) => void;
  closeChat: () => void;
}

/** Nombre de messages conservés par agent (l'historique reste consultable). */
const THREAD_CAP = 300;

const stamp = () =>
  new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** Rejette les entrées corrompues issues d'un vieux localStorage */
function sanitizeThreads(threads: unknown): Record<string, ChatMessage[]> {
  if (!threads || typeof threads !== "object") return {};
  const clean: Record<string, ChatMessage[]> = {};
  for (const [agentId, list] of Object.entries(threads as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const msgs: ChatMessage[] = [];
    for (const m of list) {
      const msg = m as ChatMessage;
      if (!msg || typeof msg.id !== "string" || typeof msg.content !== "string") continue;
      msgs.push({
        id: msg.id,
        role: msg.role === "assistant" ? "assistant" : "user",
        content: msg.content,
        time: typeof msg.time === "string" ? msg.time : "",
        ...(typeof msg.toolCallId === "string" ? { toolCallId: msg.toolCallId } : {}),
        ...(typeof msg.toolName === "string" ? { toolName: msg.toolName } : {}),
        ...(typeof msg.toolOk === "boolean" ? { toolOk: msg.toolOk } : {}),
        ...(msg.mission === true ? { mission: true } : {}),
        ...(msg.peer && typeof msg.peer.fromId === "string" && typeof msg.peer.fromName === "string"
          ? {
              peer: {
                fromId: msg.peer.fromId,
                fromName: msg.peer.fromName,
                fromColor: typeof msg.peer.fromColor === "string" ? msg.peer.fromColor : "#94A3B8",
              },
            }
          : {}),
      });
    }
    if (msgs.length > 0) clean[agentId] = msgs;
  }
  return clean;
}

export const useChat = create<ChatState>()(
  persist(
    (set) => ({
      threads: {},
      typing: {},
      errors: {},
      openId: null,

      push: (agentId, role, content, extra) =>
        set((s) => {
          const thread = s.threads[agentId] ?? [];
          const msg: ChatMessage = {
            id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
            role,
            content,
            time: stamp(),
            ...(extra ?? {}),
          };
          return { threads: { ...s.threads, [agentId]: [...thread, msg].slice(-THREAD_CAP) } };
        }),

      setTyping: (agentId, v) =>
        set((s) => ({ typing: { ...s.typing, [agentId]: v } })),

      setError: (agentId, message) =>
        set((s) => ({ errors: { ...s.errors, [agentId]: message } })),

      clear: (agentId) =>
        set((s) => {
          const threads = { ...s.threads };
          delete threads[agentId];
          const errors = { ...s.errors };
          delete errors[agentId];
          return { threads, errors };
        }),

      openChat: (agentId) => set({ openId: agentId }),

      closeChat: () => set({ openId: null }),
    }),
    {
      name: "intelelab-chat-v1",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      /* seules les conversations sont sauvegardées : la fenêtre ouverte,
         l'état « écrit… » et les erreurs sont volatils */
      partialize: (s) => ({ threads: s.threads }) as unknown as ChatState,
      merge: (persisted, current) => {
        const p = persisted as { threads?: Record<string, ChatMessage[]> } | undefined;
        return {
          ...current,
          threads: p ? sanitizeThreads(p.threads) : current.threads,
        };
      },
    }
  )
);

/** À appeler une fois côté client pour recharger les conversations sauvegardées. */
export function hydrateChat() {
  if (typeof window === "undefined") return;
  useChat.persist.rehydrate();
}

export const EMPTY_THREAD: ChatMessage[] = [];
