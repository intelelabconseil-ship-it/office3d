"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { AGENT_DEFS } from "./agents";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export type LlmProvider = "openrouter" | "deepseek" | "claude" | "openai";

export interface LlmSettings {
  provider: LlmProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  temperature: number;
  maxTokens: number;
}

export interface VoiceAgentSettings {
  /** voix active pour cet agent */
  enabled: boolean;
  /** identifiant ElevenLabs de la voix */
  voiceId: string;
  /** nom de la voix (affichage) */
  voiceName: string;
  /** identifiant de l'agent conversationnel ElevenLabs créé */
  agentId: string;
}

export interface ElevenLabsSettings {
  apiKey: string;
  /** voix globales du cabinet */
  enabled: boolean;
  agents: Record<string, VoiceAgentSettings>;
}

export type McpTransport = "http" | "sse";

export interface McpServer {
  id: string;
  name: string;
  url: string;
  transport: McpTransport;
  /** en-tête d'authentification brut, ex. "Authorization: Bearer xxx" */
  authHeader: string;
  /** agents autorisés à utiliser ce serveur */
  agents: string[];
  enabled: boolean;
}

export interface ExternalApp {
  id: string;
  name: string;
  url: string;
  description: string;
  /** couleur d'identification dans l'espace agent */
  color: string;
  /** agents qui voient ce raccourci */
  agents: string[];
}

interface SettingsState {
  llm: LlmSettings;
  elevenlabs: ElevenLabsSettings;
  mcpServers: McpServer[];
  externalApps: ExternalApp[];
  hydrated: boolean;

  setHydrated: (v: boolean) => void;
  setLlm: (patch: Partial<LlmSettings>) => void;
  setElevenLabs: (patch: Partial<ElevenLabsSettings>) => void;
  setAgentVoice: (agentId: string, patch: Partial<VoiceAgentSettings>) => void;
  addMcpServer: (server: Omit<McpServer, "id">) => void;
  updateMcpServer: (id: string, patch: Partial<McpServer>) => void;
  removeMcpServer: (id: string) => void;
  toggleMcpAgent: (serverId: string, agentId: string) => void;
  addExternalApp: (app: Omit<ExternalApp, "id">) => void;
  updateExternalApp: (id: string, patch: Partial<ExternalApp>) => void;
  removeExternalApp: (id: string) => void;
  toggleAppAgent: (appId: string, agentId: string) => void;
  /** Supprime toutes les références d'un agent (voix, serveurs MCP, applications) */
  purgeAgent: (agentId: string) => void;
  resetSettings: () => void;
}

/* ------------------------------------------------------------------ */
/*  Providers LLM                                                      */
/* ------------------------------------------------------------------ */

export interface ProviderMeta {
  id: LlmProvider;
  label: string;
  baseUrl: string;
  models: string[];
  hint: string;
}

export const LLM_PROVIDERS: ProviderMeta[] = [
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    /* Modèles servis dans toutes les régions d'abord : le serveur du cabinet
       sort par une région (Hong Kong) où OpenAI et Anthropic refusent de
       servir — Llama, DeepSeek, Qwen et Mistral y restent accessibles. */
    models: [
      "meta-llama/llama-3.3-70b-instruct",
      "deepseek/deepseek-chat",
      "qwen/qwen-2.5-72b-instruct",
      "mistralai/mistral-nemo",
      "mistralai/mistral-large-2512",
      "google/gemini-2.5-flash-lite",
      "openai/gpt-4o-mini",
    ],
    hint: "Agrégateur : une seule clé pour de nombreux modèles (Llama, DeepSeek, Qwen, Mistral…).",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    models: ["deepseek-chat", "deepseek-reasoner"],
    hint: "API OpenAI-compatible, orientée raisonnement.",
  },
  {
    id: "claude",
    label: "Claude (Anthropic)",
    baseUrl: "https://api.anthropic.com",
    models: ["claude-3-5-sonnet-latest", "claude-3-5-haiku-latest"],
    hint: "API Messages Anthropic (en-tête x-api-key).",
  },
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-4o-mini", "gpt-4o"],
    hint: "API OpenAI standard, compatible chat/completions.",
  },
];

export function providerMeta(id: LlmProvider): ProviderMeta {
  return LLM_PROVIDERS.find((p) => p.id === id) ?? LLM_PROVIDERS[0];
}

/* ------------------------------------------------------------------ */
/*  Defaults                                                           */
/* ------------------------------------------------------------------ */

const DEFAULT_LLM: LlmSettings = {
  provider: "openrouter",
  apiKey: "",
  baseUrl: LLM_PROVIDERS[0].baseUrl,
  model: LLM_PROVIDERS[0].models[0],
  temperature: 0.4,
  maxTokens: 1024,
};

function defaultVoices(): Record<string, VoiceAgentSettings> {
  const agents: Record<string, VoiceAgentSettings> = {};
  for (const d of AGENT_DEFS) {
    agents[d.id] = { enabled: false, voiceId: "", voiceName: "", agentId: "" };
  }
  return agents;
}

const DEFAULT_ELEVENLABS: ElevenLabsSettings = {
  apiKey: "",
  enabled: false,
  agents: defaultVoices(),
};

const DEFAULT_SETTINGS = {
  llm: DEFAULT_LLM,
  elevenlabs: DEFAULT_ELEVENLABS,
  mcpServers: [] as McpServer[],
  externalApps: [] as ExternalApp[],
};

let seq = 0;
export const newId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${(seq++).toString(36)}`;

/* ------------------------------------------------------------------ */
/*  Store persisté dans le navigateur                                  */
/* ------------------------------------------------------------------ */

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_SETTINGS,
      hydrated: false,

      setHydrated: (v) => set({ hydrated: v }),

      setLlm: (patch) => set((s) => ({ llm: { ...s.llm, ...patch } })),

      setElevenLabs: (patch) =>
        set((s) => ({ elevenlabs: { ...s.elevenlabs, ...patch } })),

      setAgentVoice: (agentId, patch) =>
        set((s) => ({
          elevenlabs: {
            ...s.elevenlabs,
            agents: {
              ...s.elevenlabs.agents,
              [agentId]: { ...(s.elevenlabs.agents[agentId] ?? defaultVoices()[agentId]), ...patch },
            },
          },
        })),

      addMcpServer: (server) =>
        set((s) => ({ mcpServers: [...s.mcpServers, { ...server, id: newId("mcp") }] })),

      updateMcpServer: (id, patch) =>
        set((s) => ({
          mcpServers: s.mcpServers.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        })),

      removeMcpServer: (id) =>
        set((s) => ({ mcpServers: s.mcpServers.filter((m) => m.id !== id) })),

      toggleMcpAgent: (serverId, agentId) =>
        set((s) => ({
          mcpServers: s.mcpServers.map((m) => {
            if (m.id !== serverId) return m;
            const has = m.agents.includes(agentId);
            return {
              ...m,
              agents: has ? m.agents.filter((a) => a !== agentId) : [...m.agents, agentId],
            };
          }),
        })),

      addExternalApp: (app) =>
        set((s) => ({ externalApps: [...s.externalApps, { ...app, id: newId("app") }] })),

      updateExternalApp: (id, patch) =>
        set((s) => ({
          externalApps: s.externalApps.map((a) => (a.id === id ? { ...a, ...patch } : a)),
        })),

      removeExternalApp: (id) =>
        set((s) => ({ externalApps: s.externalApps.filter((a) => a.id !== id) })),

      toggleAppAgent: (appId, agentId) =>
        set((s) => ({
          externalApps: s.externalApps.map((a) => {
            if (a.id !== appId) return a;
            const has = a.agents.includes(agentId);
            return {
              ...a,
              agents: has ? a.agents.filter((x) => x !== agentId) : [...a.agents, agentId],
            };
          }),
        })),

      purgeAgent: (agentId) =>
        set((s) => ({
          elevenlabs: {
            ...s.elevenlabs,
            agents: Object.fromEntries(
              Object.entries(s.elevenlabs.agents).filter(([k]) => k !== agentId)
            ),
          },
          mcpServers: s.mcpServers.map((m) =>
            m.agents.includes(agentId)
              ? { ...m, agents: m.agents.filter((a) => a !== agentId) }
              : m
          ),
          externalApps: s.externalApps.map((a) =>
            a.agents.includes(agentId)
              ? { ...a, agents: a.agents.filter((x) => x !== agentId) }
              : a
          ),
        })),

      resetSettings: () => {
        set({
          llm: { ...DEFAULT_LLM },
          elevenlabs: { ...DEFAULT_ELEVENLABS, agents: defaultVoices() },
          mcpServers: [],
          externalApps: [],
        });
      },
    }),
    {
      name: "intelelab-settings-v1",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (s) => ({
        llm: s.llm,
        elevenlabs: s.elevenlabs,
        mcpServers: s.mcpServers,
        externalApps: s.externalApps,
      }),
    }
  )
);

/** À appeler une fois côté client pour charger la configuration sauvegardée. */
export function hydrateSettings() {
  if (typeof window === "undefined") return;
  useSettings.persist.rehydrate();
  /* Réparations d'une configuration héritée :
     - modèle vide → premier modèle du fournisseur ;
     - ancien modèle par défaut openai/gpt-4o-mini (OpenRouter) →
       refusé depuis la région du serveur, on migre vers le modèle
       par défaut actuel, servi dans toutes les régions.
     Un modèle choisi volontairement (hors ces deux cas) est conservé. */
  const s = useSettings.getState();
  const meta = providerMeta(s.llm.provider);
  if (!s.llm.model || !s.llm.model.trim()) {
    s.setLlm({ model: meta.models[0] });
  } else if (s.llm.provider === "openrouter" && s.llm.model === "openai/gpt-4o-mini") {
    s.setLlm({ model: meta.models[0] });
  }
  useSettings.getState().setHydrated(true);
}

/* ------------------------------------------------------------------ */
/*  Sélecteurs utiles                                                  */
/* ------------------------------------------------------------------ */

export function agentVoice(s: ElevenLabsSettings, agentId: string): VoiceAgentSettings {
  return s.agents[agentId] ?? { enabled: false, voiceId: "", voiceName: "", agentId: "" };
}

export function agentMcpServers(servers: McpServer[], agentId: string): McpServer[] {
  return servers.filter((m) => m.enabled && m.agents.includes(agentId));
}

export function agentApps(apps: ExternalApp[], agentId: string): ExternalApp[] {
  return apps.filter((a) => a.agents.includes(agentId));
}
