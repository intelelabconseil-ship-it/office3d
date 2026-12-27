"use client";

import { create } from "zustand";
import {
  AgentDef,
  AgentStatus,
  LogEntry,
  Task,
} from "./agents";

export interface AgentRuntime {
  id: string;
  status: AgentStatus;
  currentTask: Task | null;
  queue: Task[];
  log: LogEntry[];
  tasksDone: number;
  kpis: AgentDef["kpis"];
}

export interface Toast {
  id: string;
  agentId: string;
  agentName: string;
  color: string;
  text: string;
  time: string;
}

export type CamRequest =
  | { type: "overview"; nonce: number }
  | { type: "agent"; id: string; nonce: number }
  | { type: "enter"; nonce: number };

interface OfficeState {
  agents: Record<string, AgentRuntime>;
  order: string[];
  selectedId: string | null;
  viewMode: "orbit" | "walk";
  speed: 1 | 2 | 4;
  introDone: boolean;
  toasts: Toast[];
  globalLog: LogEntry[];
  camRequest: CamRequest | null;
  walkLocked: boolean;
  hoveredId: string | null;

  tick: () => void;
  /** Aligne le runtime sur l'équipe courante (créations, renommages, suppressions) */
  syncAgents: (defs: AgentDef[]) => void;
  setWalkLocked: (v: boolean) => void;
  setHovered: (id: string | null) => void;
  selectAgent: (id: string | null) => void;
  setViewMode: (m: "orbit" | "walk") => void;
  setSpeed: (s: 1 | 2 | 4) => void;
  enterOffice: () => void;
  pauseAgent: (id: string) => void;
  resumeAgent: (id: string) => void;
  addTask: (id: string, label: string) => void;
  /** Conclut la tâche courante d'un agent (livrable prêt, réponse envoyée ou échec) et enchaîne sur la file */
  finishTask: (
    id: string,
    result: {
      ok: boolean;
      title?: string;
      error?: string;
      /** "doc" = livrable versé, "answer" = réponse simple en conversation */
      kind?: "doc" | "answer";
    }
  ) => void;
  removeToast: (id: string) => void;
  requestOverview: () => void;
}

let uid = 0;
const nextId = () => `${Date.now().toString(36)}-${(uid++).toString(36)}`;

/** Définitions courantes de l'équipe (mises à jour via syncAgents) */
let currentDefs: AgentDef[] = [];
const defOf = (id: string): Pick<AgentDef, "name" | "color"> =>
  currentDefs.find((d) => d.id === id) ?? { name: id, color: "#5b9dff" };

const now = () =>
  new Date().toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

function makeLog(text: string, kind: LogEntry["kind"] = "done"): LogEntry {
  return { id: nextId(), time: now(), text, kind };
}

/** Construit l'état initial d'un agent : en ligne, sans tâche affectée. */
function makeRuntime(d: AgentDef): AgentRuntime {
  return {
    id: d.id,
    status: "working",
    currentTask: null,
    queue: [],
    log: [
      makeLog("Agent connecté — en attente de mission", "info"),
    ],
    tasksDone: 0,
    kpis: d.kpis.map((k) => ({ ...k })),
  };
}

let nonceCounter = 0;

export const useOffice = create<OfficeState>((set, get) => ({
  agents: {},
  order: [],
  selectedId: null,
  viewMode: "orbit",
  speed: 1,
  introDone: false,
  toasts: [],
  globalLog: [],
  camRequest: null,
  walkLocked: false,
  hoveredId: null,

  syncAgents: (defs) => {
    currentDefs = defs;
    const state = get();
    const agents: Record<string, AgentRuntime> = {};
    for (const d of defs) {
      const prev = state.agents[d.id];
      if (prev) {
        // définitions de KPI à jour, valeurs conservées par clé
        const kpis = d.kpis.map((k) => {
          const old = prev.kpis.find((x) => x.key === k.key);
          return old ? { ...k, value: old.value } : { ...k };
        });
        agents[d.id] = { ...prev, kpis };
      } else {
        agents[d.id] = makeRuntime(d);
      }
    }
    const selectedId =
      state.selectedId && agents[state.selectedId] ? state.selectedId : null;
    set({ agents, order: defs.map((d) => d.id), selectedId });
  },

  tick: () => {
    const state = get();
    const agents = { ...state.agents };

    // La progression n'est qu'un retour visuel : elle plafonne à 90 %.
    // La tâche ne se conclut qu'à l'arrivée du livrable (finishTask),
    // produit par le modèle LLM configuré.
    for (const id of state.order) {
      const a = agents[id];
      if (!a) continue;
      if (a.status !== "working" || !a.currentTask) continue;
      const inc = 3 + Math.random() * 6;
      agents[id] = {
        ...a,
        currentTask: {
          ...a.currentTask,
          progress: Math.min(90, a.currentTask.progress + inc),
        },
      };
    }

    set({ agents });
  },

  setWalkLocked: (v) => set({ walkLocked: v }),
  setHovered: (id) => set({ hoveredId: id }),

  selectAgent: (id) => {
    set({ selectedId: id });
    if (id) {
      set({ camRequest: { type: "agent", id, nonce: ++nonceCounter } });
    }
  },

  setViewMode: (m) => {
    // en quittant la visite, libérer explicitement le pointeur
    if (get().viewMode === "walk" && m === "orbit") {
      if (typeof document !== "undefined" && document.pointerLockElement) {
        document.exitPointerLock();
      }
    }
    set({ viewMode: m });
  },
  setSpeed: (s) => set({ speed: s }),

  enterOffice: () => {
    set({ introDone: true, camRequest: { type: "enter", nonce: ++nonceCounter } });
  },

  pauseAgent: (id) => {
    const state = get();
    const a = state.agents[id];
    if (!a) return;
    const def = defOf(id);
    set({
      agents: {
        ...state.agents,
        [id]: {
          ...a,
          status: "paused",
          log: [makeLog("Mise en pause par la direction", "info"), ...a.log].slice(0, 12),
        },
      },
      toasts: [
        ...state.toasts,
        {
          id: nextId(),
          agentId: id,
          agentName: def.name,
          color: def.color,
          text: "Agent mis en pause par la direction",
          time: now(),
        },
      ].slice(-4),
    });
  },

  resumeAgent: (id) => {
    const state = get();
    const a = state.agents[id];
    if (!a) return;
    set({
      agents: {
        ...state.agents,
        [id]: {
          ...a,
          status: "working",
          log: [makeLog("Reprise de l'activité", "info"), ...a.log].slice(0, 12),
        },
      },
    });
  },

  addTask: (id, label) => {
    const state = get();
    const a = state.agents[id];
    if (!a || !label.trim()) return;
    const def = defOf(id);
    const task: Task = { id: nextId(), label: label.trim(), progress: 0 };
    const agents = { ...state.agents };
    if (!a.currentTask) {
      agents[id] = {
        ...a,
        status: "working",
        currentTask: task,
        log: [makeLog(`Nouvelle tâche reçue : ${task.label}`, "info"), ...a.log].slice(0, 12),
      };
    } else {
      agents[id] = {
        ...a,
        queue: [...a.queue, task],
        log: [makeLog(`Tâche ajoutée à la file : ${task.label}`, "info"), ...a.log].slice(0, 12),
      };
    }
    set({
      agents,
      toasts: [
        ...state.toasts,
        {
          id: nextId(),
          agentId: id,
          agentName: def.name,
          color: def.color,
          text: `Nouvelle tâche reçue de la direction : ${task.label}`,
          time: now(),
        },
      ].slice(-4),
    });
  },

  finishTask: (id, result) => {
    const state = get();
    const a = state.agents[id];
    if (!a || !a.currentTask) return;
    const def = defOf(id);
    const doneTask = a.currentTask;
    const next: Task | null = a.queue.length > 0 ? a.queue[0] : null;
    const queue = a.queue.slice(1);

    const logText = !result.ok
      ? `Mission échouée : ${doneTask.label} — ${result.error ?? "erreur inconnue"}`
      : result.kind === "answer"
        ? `Réponse envoyée : ${doneTask.label.slice(0, 60)}${doneTask.label.length > 60 ? "…" : ""}`
        : `Livrable prêt : ${result.title ?? doneTask.label}`;

    const kpis = result.ok
      ? a.kpis.map((k) => {
          const nk = { ...k };
          nk.value = Math.max(0, nk.value + nk.increment);
          return nk;
        })
      : a.kpis;

    set({
      agents: {
        ...state.agents,
        [id]: {
          ...a,
          currentTask: next,
          queue,
          tasksDone: a.tasksDone + (result.ok ? 1 : 0),
          kpis,
          log: [makeLog(logText, result.ok ? "done" : "info"), ...a.log].slice(0, 12),
        },
      },
      toasts: [
        ...state.toasts,
        {
          id: nextId(),
          agentId: id,
          agentName: def.name,
          color: def.color,
          text: logText,
          time: now(),
        },
      ].slice(-4),
      globalLog: [makeLog(`${def.name} — ${logText}`, result.ok ? "done" : "info"), ...state.globalLog].slice(0, 14),
    });
  },

  removeToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  requestOverview: () =>
    set({ camRequest: { type: "overview", nonce: ++nonceCounter } }),
}));

/** Sélecteurs utilitaires */
export function selectGlobals(agents: Record<string, AgentRuntime>) {
  let tasksDone = 0;
  let active = 0;
  let leads = 0;
  let revenue = 0;
  let currentTasks = 0;
  for (const id of Object.keys(agents)) {
    const a = agents[id];
    tasksDone += a.tasksDone;
    if (a.status === "working") active += 1;
    if (a.currentTask) currentTasks += 1;
    for (const k of a.kpis) {
      if (k.leads) leads += k.value;
      if (k.revenue) revenue += k.value;
    }
  }
  return { tasksDone, active, leads, revenue, currentTasks };
}
