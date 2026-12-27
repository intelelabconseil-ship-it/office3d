"use client";

/* ------------------------------------------------------------------ */
/*  Moteur de conversation unifié                                     */
/*                                                                     */
/*  Missions et discussions passent par le même circuit : la fenêtre   */
/*  de conversation latérale. Chaque agent garde UNE conversation      */
/*  persistante (historique complet servi au modèle), ses serveurs     */
/*  MCP sont annoncés dans son prompt système (il sait à quoi il est   */
/*  relié), et la longueur des réponses est proportionnée à la         */
/*  demande : question simple = réponse courte.                        */
/* ------------------------------------------------------------------ */

import type { AgentDef } from "./agents";
import type { LlmMessage } from "./llm";
import { agentMcpServers, useSettings, type McpServer } from "./settings";
import { useChat } from "./chat";
import { useOffice } from "./store";
import { useDocuments } from "./documents";
import { useAgents } from "./agentStore";
import { mcpCallTool, mcpListTools, safeToolName } from "./mcpClient";

export type TurnMode = "mission" | "chat";

interface TurnResult {
  ok: boolean;
  /** réponse finale du modèle (si ok) */
  content?: string;
  /** cause de l'échec (si !ok) : permet des messages précis à l'interlocuteur */
  error?: string;
}

/* ------------------------------------------------------------------ */
/*  Messagerie interne entre agents                                    */
/* ------------------------------------------------------------------ */

/** Outil exposé à chaque agent : écrire à un(e) collègue du cabinet. */
const PEER_TOOL_NAME = "message_collegue";

/** Nombre maximal de transmissions successives d'un même échange :
     la direction parle à A (profondeur 0), A peut écrire à B (1),
     B peut relayer à C (2) — au-delà, le modèle répond directement. */
const MAX_PEER_DEPTH = 2;

/** Options d'un tour : origine de l'échange et profondeur de transmission. */
interface TurnOpts {
  /** défini quand le message entrant vient d'un collègue (pas de la direction) */
  peerFrom?: AgentDef;
  /** nombre de transmissions internes déjà effectuées */
  depth?: number;
}

/** Nom normalisé pour la recherche d'un collègue (minuscules, sans accents). */
function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Retrouve un collègue depuis son prénom (ou son identifiant),
    accents et casse tolérés, puis par préfixe ou inclusion. */
function findPeer(query: string, team: AgentDef[]): AgentDef | undefined {
  const q = norm(query ?? "");
  if (!q) return undefined;
  return (
    team.find((d) => d.id === query.trim() || norm(d.name) === q) ??
    team.find((d) => norm(d.name).startsWith(q)) ??
    team.find((d) => norm(d.name).includes(q))
  );
}

/* Un seul tour à la fois par agent ; les missions attendent leur tour. */
const busy = new Set<string>();
const missionQueue = new Map<string, string[]>();

/* ------------------------------------------------------------------ */
/*  Prompt système : identité + connexions MCP + style                 */
/* ------------------------------------------------------------------ */

function buildSystemPrompt(
  def: AgentDef,
  mode: TurnMode,
  servers: McpServer[],
  toolInfos: Map<string, string[]>,
  team: AgentDef[],
  peerFrom?: AgentDef
): string {
  const blocks: string[] = [def.systemPrompt.trim()];

  /* Équipe : les collègues sont réellement joignables par messagerie interne */
  const others = team.filter((d) => d.id !== def.id);
  if (others.length > 0) {
    blocks.push(
      [
        "ÉQUIPE DU CABINET — MESSAGERIE INTERNE",
        "Tes collègues (tous joignables par l'outil " + PEER_TOOL_NAME + ") :",
        ...others.map((d) => `- ${d.name} — ${d.role} (${d.domain})`),
        `Pour écrire à un collègue, appelle l'outil ${PEER_TOOL_NAME} avec son prénom et ton message : il le reçoit réellement dans sa conversation, et sa réponse te revient automatiquement.`,
        "Ne dis jamais « je vais lui demander » ou « je lui transmets » sans appeler l'outil : sans appel, le collègue ne reçoit rien.",
      ].join("\n")
    );
  }

  /* Connexions : l'agent sait ce à quoi il est relié */
  if (servers.length === 0) {
    blocks.push(
      "CONNEXIONS\nAucun serveur MCP n'est relié à ton poste : tu n'as pas d'accès direct à une application externe. Si une demande l'exige, dis-le simplement et propose une alternative."
    );
  } else {
    const lines = servers.map((s) => {
      const tools = toolInfos.get(s.id);
      if (!tools || tools.length === 0) {
        return `- ${s.name} (${s.url}) : configuré, mais aucun outil accessible pour le moment (serveur momentanément injoignable ou sans outil publié).`;
      }
      return `- ${s.name} (${s.url}) : ${tools.length} outil(s) — ${tools.join(", ")}.`;
    });
    blocks.push(
      [
        "CONNEXIONS MCP",
        "Tu es un agent du cabinet virtuel Office 3D d'INTELELAB CONSEIL et tu es relié aux serveurs MCP suivants :",
        ...lines,
        "Si l'on te demande si tu es connecté par MCP à une application, la réponse est oui pour les serveurs ci-dessus (précise leur nom). Utilise leurs outils dès qu'ils servent la demande, et cite les données qu'ils te renvoient.",
      ].join("\n")
    );
  }

  /* Style : réponse proportionnée à la demande */
  blocks.push(
    [
      "STYLE DE RÉPONSE",
      "- Réponds en français, sur le ton d'un(e) collègue professionnel(le), dans une conversation de travail.",
      "- Adapte la longueur à la demande : une question simple ou factuelle appelle une réponse directe en une à quelques phrases, sans titre, sans section, sans liste inutile.",
      "- Ne produis un document structuré (titres, sections, tableaux) que si la demande porte sur un vrai travail de fond (rapport, note, courrier, déclaration, comparatif…).",
      "- N'ajoute pas de conclusion, de « points à valider » ou de recommandations non demandés.",
    ].join("\n")
  );

  if (mode === "mission") {
    blocks.push(
      [
        "TOUR ACTUEL : MISSION",
        "Le message qui suit est une mission confiée par la direction du cabinet.",
        "- Question ou demande simple → réponds de façon concise et directe, comme dans une conversation.",
        "- Travail de fond → produis le livrable en Markdown : un titre « # » qui le nomme, puis des sections utiles, sans t'étendre au-delà du nécessaire.",
        "- Signale tes hypothèses ; n'invente jamais de chiffres présentés comme réels (utilise des placeholders comme « [à confirmer] »).",
      ].join("\n")
    );
  } else if (peerFrom) {
    blocks.push(
      [
        "TOUR ACTUEL : MESSAGE INTERNE",
        `Le message qui suit vient de ${peerFrom.name} (${peerFrom.role}), un(e) collègue du cabinet, via la messagerie interne — ce n'est pas la direction.`,
        "Ta réponse lui sera transmise telle quelle : sois direct(e), précis(e) et autonome (le collègue ne voit pas ta conversation avec la direction).",
      ].join("\n")
    );
  } else {
    blocks.push(
      [
        "TOUR ACTUEL : CONVERSATION",
        "Tu discutes avec la direction dans une messagerie instantanée. Reste naturel, bref et utile ; l'historique complet de la conversation te sert de mémoire.",
      ].join("\n")
    );
  }

  return blocks.filter(Boolean).join("\n\n");
}

/* Réponse de la route /api/chat (format neutre). */
interface ChatApiResponse {
  ok: boolean;
  error?: string;
  content?: string;
  toolCalls?: { id: string; name: string; arguments: string }[];
}

/**
 * POST /api/chat avec une petite tolérance réseau (une reprise après
 * 0,9 s) : le navigateur peut perdre brièvement la connexion locale,
 * et une coupure à cet endroit ne doit pas faire échouer un échange.
 */
async function postChat(body: unknown): Promise<ChatApiResponse | null> {
  for (let i = 0; i < 2; i++) {
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      return (await res.json()) as ChatApiResponse;
    } catch {
      if (i === 0) await new Promise((r) => setTimeout(r, 900));
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/*  Un tour : historique → modèle (+ outils MCP) → réponse             */
/* ------------------------------------------------------------------ */

async function runTurn(
  def: AgentDef,
  text: string,
  mode: TurnMode,
  opts: TurnOpts = {}
): Promise<TurnResult> {
  const chat = useChat.getState();
  const { llm, mcpServers } = useSettings.getState();

  if (busy.has(def.id)) return { ok: false };
  busy.add(def.id);

  try {
    /* Outils MCP de l'agent, exécutés depuis le navigateur :
       c'est lui qui joint les serveurs (réseau de l'utilisateur),
       le modèle reste appelé côté serveur. */
    const servers = agentMcpServers(mcpServers, def.id);
    const toolDefs: {
      name: string;
      description: string;
      parameters: Record<string, unknown>;
    }[] = [];
    const routing = new Map<
      string,
      { server: McpServer; tool: string }
    >();
    const toolInfos = new Map<string, string[]>();

    for (const s of servers) {
      try {
        const tools = await mcpListTools(s);
        toolInfos.set(
          s.id,
          tools.map((t) => t.name)
        );
        for (const t of tools) {
          const fn = safeToolName(s.id, t.name);
          routing.set(fn, { server: s, tool: t.name });
          toolDefs.push({
            name: fn,
            description: `[${s.name}] ${t.description || `Outil ${t.name} du serveur MCP ${s.name}.`}`,
            parameters: t.inputSchema,
          });
        }
      } catch (err) {
        /* le serveur est configuré mais injoignable : trace visible */
        useChat.getState().push(
          def.id,
          "assistant",
          err instanceof Error ? err.message : "erreur inconnue",
          {
            toolCallId: `srv-${s.id}`,
            toolName: `${s.name} — serveur MCP`,
            toolOk: false,
          }
        );
      }
    }

    /* Messagerie interne : toujours disponible, même sans serveur MCP.
       Elle est exposée au modèle comme un outil supplémentaire, résolu
       ici (aucun aller-retour vers un serveur externe). */
    const team = useAgents.getState().defs;
    if (team.some((d) => d.id !== def.id)) {
      toolDefs.push({
        name: PEER_TOOL_NAME,
        description:
          "Messagerie interne du cabinet : envoie un message à un(e) collègue (par son prénom) et renvoie sa réponse. À utiliser dès que tu dois consulter, informer ou charger un collègue — c'est le seul canal réel entre vous.",
        parameters: {
          type: "object",
          properties: {
            collegue: {
              type: "string",
              description: "Prénom exact du collègue à contacter (ex. Victor, Sofia, Clément, Aurore, Marion, Alice)",
            },
            message: {
              type: "string",
              description:
                "Message à transmettre : précis et autonome (le collègue ne voit pas cette conversation).",
            },
          },
          required: ["collegue", "message"],
        },
      });
    }

    const systemPrompt = buildSystemPrompt(def, mode, servers, toolInfos, team, opts.peerFrom);

    /* Historique nettoyé : les traces d'outils des tours précédents sont
       un journal à l'écran, elles ne sont pas renvoyées au modèle.
       Les messages internes reçus gardent la trace de leur auteur.
       Construit AVANT l'ajout du message courant. */
    const history: LlmMessage[] = (useChat.getState().threads[def.id] ?? [])
      .filter((m) => !m.toolCallId && m.content)
      .map((m) => ({
        role: m.role,
        content: m.peer
          ? `Message interne de ${m.peer.fromName} : ${m.content}`
          : m.content,
      }));
    const inbound = opts.peerFrom
      ? `Message interne de ${opts.peerFrom.name} (${opts.peerFrom.role}) : ${text}`
      : text;
    history.push({ role: "user", content: inbound });

    chat.push(def.id, "user", text, {
      ...(mode === "mission" ? { mission: true } : {}),
      ...(opts.peerFrom
        ? {
            peer: {
              fromId: opts.peerFrom.id,
              fromName: opts.peerFrom.name,
              fromColor: opts.peerFrom.color,
            },
          }
        : {}),
    });
    chat.setTyping(def.id, true);
    chat.setError(def.id, "");

    /* Les livrables demandent plus de place qu'une réponse de chat. */
    const maxTokens =
      mode === "mission" ? Math.max(2048, llm.maxTokens ?? 0) : llm.maxTokens;

    let answer = "";
    for (let round = 0; round < 5; round++) {
      const json = await postChat({
        ...llm,
        maxTokens,
        systemPrompt,
        messages: history,
        ...(toolDefs.length ? { tools: toolDefs } : {}),
      });
      if (!json) {
        const msg = "Serveur de conversation injoignable — réessayez.";
        useChat.getState().setError(def.id, msg);
        return { ok: false, error: msg };
      }
      if (!json.ok) {
        const msg = json.error ?? "Le modèle n'a pas répondu.";
        useChat.getState().setError(def.id, msg);
        return { ok: false, error: msg };
      }

      /* Le modèle demande des outils : exécution depuis le navigateur */
      if (json.toolCalls?.length) {
        history.push({
          role: "assistant",
          content: json.content ?? "",
          toolCalls: json.toolCalls,
        });
        for (const call of json.toolCalls as {
          id: string;
          name: string;
          arguments: string;
        }[]) {
          /* Messagerie interne : l'agent écrit à un collègue */
          if (call.name === PEER_TOOL_NAME) {
            let peerArgs: Record<string, unknown> = {};
            try {
              peerArgs = JSON.parse(call.arguments || "{}");
            } catch {
              /* arguments malformés : appel à vide */
            }
            const delivery = await deliverPeerMessage(def, peerArgs, opts.depth ?? 0);
            useChat.getState().push(def.id, "assistant", delivery.display, {
              toolCallId: call.id,
              toolName: delivery.label,
              toolOk: delivery.ok,
            });
            history.push({
              role: "tool",
              content: delivery.text,
              toolCallId: call.id,
              name: call.name,
            });
            continue;
          }
          const target = routing.get(call.name);
          if (!target) {
            useChat
              .getState()
              .push(def.id, "assistant", `Outil inconnu : ${call.name}`, {
                toolCallId: call.id,
                toolName: call.name,
                toolOk: false,
              });
            history.push({
              role: "tool",
              content: `Outil inconnu : ${call.name}`,
              toolCallId: call.id,
              name: call.name,
            });
            continue;
          }
          let args: Record<string, unknown> = {};
          try {
            args = JSON.parse(call.arguments || "{}");
          } catch {
            /* arguments malformés : appel à vide */
          }
          const label = `${target.server.name} · ${target.tool}`;
          useChat
            .getState()
            .push(def.id, "assistant", JSON.stringify(args), {
              toolCallId: call.id,
              toolName: label,
            });
          const result = await mcpCallTool(target.server, target.tool, args);
          useChat
            .getState()
            .push(def.id, "assistant", result.text.slice(0, 1200), {
              toolCallId: call.id,
              toolName: `${label} — résultat`,
              toolOk: result.ok,
            });
          history.push({
            role: "tool",
            content: result.text.slice(0, 4000),
            toolCallId: call.id,
            name: target.tool,
          });
        }
        continue;
      }

      /* Réponse finale */
      answer = json.content ?? "";
      break;
    }

    if (answer) {
      useChat.getState().push(def.id, "assistant", answer);
      return { ok: true, content: answer };
    }
    const noFinal = "Le modèle n'a pas produit de réponse finale après les appels d'outils.";
    if (toolDefs.length) {
      useChat.getState().setError(def.id, noFinal);
    }
    return { ok: false, error: noFinal };
  } catch {
    const netMsg = "Erreur réseau lors de l'appel au modèle.";
    useChat.getState().setError(def.id, netMsg);
    return { ok: false, error: netMsg };
  } finally {
    useChat.getState().setTyping(def.id, false);
    busy.delete(def.id);
    /* des missions peuvent attendre : enchaîner */
    void drainMissions(def.id);
  }
}

/* ------------------------------------------------------------------ */
/*  Transmission d'un message interne vers un collègue                 */
/* ------------------------------------------------------------------ */

interface PeerDelivery {
  ok: boolean;
  /** libellé de la trace affichée dans la conversation de l'expéditeur */
  label: string;
  /** texte affiché dans la trace (journal à l'écran) */
  display: string;
  /** résultat renvoyé au modèle (message de rôle « tool ») */
  text: string;
}

/**
 * Transmet un message interne : le collègue le reçoit dans sa
 * conversation (visible dans sa fenêtre), son tour produit une réponse
 * qui revient à l'expéditeur — réellement, pas simulée.
 */
async function deliverPeerMessage(
  from: AgentDef,
  args: Record<string, unknown>,
  depth: number
): Promise<PeerDelivery> {
  const team = useAgents.getState().defs.filter((d) => d.id !== from.id);
  const query = String(args.collegue ?? "").trim();
  const message = String(args.message ?? "").trim();

  if (!message) {
    return {
      ok: false,
      label: "Messagerie interne",
      display: "Message vide — rien n'a été transmis.",
      text: "Erreur : message vide, rien n'a été transmis.",
    };
  }
  const target = findPeer(query, team);
  if (!target) {
    const names = team.map((d) => d.name).join(", ");
    return {
      ok: false,
      label: "Messagerie interne",
      display: `Collègue « ${query} » introuvable. Équipe : ${names}.`,
      text: `Collègue « ${query} » introuvable. Équipe du cabinet : ${names}.`,
    };
  }
  if (depth >= MAX_PEER_DEPTH) {
    return {
      ok: false,
      label: `Messagerie interne → ${target.name}`,
      display: "Transmission refusée : trop de renvois successifs dans l'échange.",
      text: `Transmission refusée : l'échange a déjà été transmis ${MAX_PEER_DEPTH} fois. Réponds directement avec les éléments dont tu disposes.`,
    };
  }
  if (busy.has(target.id)) {
    /* collègue occupé (autre échange en cours) : le message est déposé
       dans sa conversation, il le traitera dès son tour libre */
    useChat.getState().push(target.id, "user", message, {
      peer: { fromId: from.id, fromName: from.name, fromColor: from.color },
    });
    return {
      ok: true,
      label: `Messagerie interne → ${target.name}`,
      display: `${target.name} est occupé(e) : message déposé dans sa conversation, il y répondra dès qu'il sera libre.`,
      text: `${target.name} est actuellement occupé(e) (un autre échange est en cours). Le message a été déposé dans sa conversation : il y répondra dès qu'il sera libre.`,
    };
  }

  /* transmission réelle : tour du collègue, sa réponse revient
     à l'expéditeur (et reste visible dans la conversation du collègue) */
  const result = await runTurn(target, message, "chat", {
    peerFrom: from,
    depth: depth + 1,
  });
  if (!result.ok || !result.content) {
    const cause = (result.error ?? "erreur inconnue").slice(0, 240);
    return {
      ok: false,
      label: `Messagerie interne → ${target.name}`,
      display: `${target.name} n'a pas pu répondre — cause : ${cause}`,
      text: `${target.name} n'a pas pu répondre (cause : ${cause}). Le message figure dans sa conversation : rappelle-le avec l'outil ${PEER_TOOL_NAME} pour lui donner une seconde chance.`,
    };
  }
  return {
    ok: true,
    label: `Messagerie interne → ${target.name}`,
    display: result.content,
    text: `Réponse de ${target.name} :\n\n${result.content}`,
  };
}

/* ------------------------------------------------------------------ */
/*  Point d'entrée : message de conversation                          */
/* ------------------------------------------------------------------ */

/** Envoie un message de conversation (fenêtre latérale). */
export function sendChatMessage(def: AgentDef, text: string) {
  void runTurn(def, text, "chat");
}

/* ------------------------------------------------------------------ */
/*  Point d'entrée : mission (file d'attente + simulation)            */
/* ------------------------------------------------------------------ */

/** Envoie une mission : l'échange se déroule dans la fenêtre de conversation. */
export function sendMission(def: AgentDef, text: string) {
  const q = missionQueue.get(def.id) ?? [];
  q.push(text);
  missionQueue.set(def.id, q);
  void drainMissions(def.id);
}

async function drainMissions(agentId: string): Promise<void> {
  if (busy.has(agentId)) return;
  const def = useAgents.getState().defs.find((d) => d.id === agentId);
  const text = missionQueue.get(agentId)?.shift();
  if (!def || !text) {
    if (!text) missionQueue.delete(agentId);
    return;
  }

  /* Simulation : barre de progression, toast, journal */
  useOffice.getState().addTask(agentId, text);
  const result = await runTurn(def, text, "mission");

  const office = useOffice.getState();
  if (result.ok && result.content) {
    /* Livrable si la réponse est un vrai document (titre « # », longueur) */
    const m = result.content.match(/^\s*#\s+(.+)$/m);
    if (m && result.content.length > 350) {
      const title = m[1].trim().slice(0, 90);
      useDocuments.getState().addDoc({
        agentId: def.id,
        agentName: def.name,
        agentColor: def.color,
        title,
        task: text,
        content: result.content,
        status: "ready",
        error: "",
      });
      if (office.agents[agentId]?.currentTask) {
        office.finishTask(agentId, { ok: true, title, kind: "doc" });
      }
    } else if (office.agents[agentId]?.currentTask) {
      office.finishTask(agentId, { ok: true, kind: "answer" });
    }
  } else if (office.agents[agentId]?.currentTask) {
    office.finishTask(agentId, {
      ok: false,
      error: "échec du modèle — voir la conversation",
    });
  }

  if (missionQueue.get(agentId)?.length) void drainMissions(agentId);
}

/** Un tour est-il en cours pour cet agent ? (pour désactiver l'envoi) */
export function isAgentBusy(agentId: string): boolean {
  return busy.has(agentId);
}
