"use client";

/* ------------------------------------------------------------------ */
/*  Client MCP navigateur — double chemin, bascule automatique         */
/*                                                                     */
/*  Deux réalités coexistent :                                         */
/*  1. Certains serveurs MCP ne sont joignables que depuis le réseau   */
/*     de l'utilisateur (ex. VPS en IPv6 seul) — seul son navigateur  */
/*     peut les appeler.                                                */
/*  2. Beaucoup de serveurs MCP n'envoient pas les en-têtes CORS :     */
/*     l'appel direct navigateur y est bloqué, alors que le relais     */
/*     de l'application (/api/mcp/proxy) passe très bien.              */
/*                                                                     */
/*  Le client tente donc l'appel direct depuis le navigateur, puis    */
/*  bascule sur le relais en cas d'échec (et réciproquement après un   */
/*  changement de configuration). Le chemin qui fonctionne est         */
/*  mémorisé par serveur. Dans tous les cas, le modèle de langage      */
/*  reste appelé côté serveur.                                         */
/* ------------------------------------------------------------------ */

import type { McpServer } from "./settings";

export interface McpToolInfo {
  name: string;
  description: string;
  /** schéma JSON des arguments de l'outil */
  inputSchema: Record<string, unknown>;
}

export interface McpCallResult {
  ok: boolean;
  /** texte assemblé à partir du contenu de la réponse */
  text: string;
}

/* ------------------------------------------------------------------ */
/*  Transport                                                          */
/* ------------------------------------------------------------------ */

/** Chemin d'appel d'un serveur MCP. */
export type McpStrategy = "browser" | "proxy";

interface SessionInfo {
  url: string;
  authHeader: string;
  sessionId: string;
  /** version du protocole renvoyée par le serveur (renvoyée ensuite à chaque requête) */
  protocolVersion: string;
  strategy: McpStrategy;
}

/* Sessions ouvertes, en mémoire (une par serveur configuré) */
const sessions = new Map<string, SessionInfo>();

/** État de la session d'un serveur (chemin retenu, version du protocole…) — utile à l'affichage. */
export function mcpSessionInfo(serverId: string): SessionInfo | null {
  return sessions.get(serverId) ?? null;
}

/** Oublie la session d'un serveur (après une erreur de session, ou pour retester). */
export function mcpDisconnect(serverId: string) {
  sessions.delete(serverId);
}

/** Erreur MCP typée : kind oriente la bascule navigateur ↔ relais. */
class McpError extends Error {
  kind: "auth" | "http" | "protocol" | "network" | "proxy";
  constructor(kind: McpError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

function describeError(err: unknown): string {
  if (err instanceof TypeError) return "requête bloquée (CORS ou réseau du navigateur)";
  const m = err instanceof Error ? err.message : String(err);
  if (/abort|timeout/i.test(m)) return "délai d'attente dépassé";
  return m;
}

/** Construit les en-têtes d'authentification à partir du champ "en-tête d'authentification". */
function authHeaders(server: McpServer): Record<string, string> {
  const raw = (server.authHeader ?? "").trim();
  if (!raw) return {};
  const idx = raw.indexOf(":");
  if (idx > 0 && /^[A-Za-z0-9-]+$/.test(raw.slice(0, idx).trim())) {
    return { [raw.slice(0, idx).trim().toLowerCase()]: raw.slice(idx + 1).trim() };
  }
  /* jeton brut sans nom d'en-tête : envoyé comme Bearer */
  return { authorization: `Bearer ${raw}` };
}

/** En-têtes communs à toute requête MCP (JSON + éventuelle session + version de protocole). */
function jsonRpcHeaders(
  server: McpServer,
  sessionId?: string,
  protocolVersion?: string
): Record<string, string> {
  return {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    ...authHeaders(server),
    ...(sessionId ? { "mcp-session-id": sessionId } : {}),
    ...(protocolVersion ? { "mcp-protocol-version": protocolVersion } : {}),
  };
}

/**
 * Extrait un objet JSON d'un texte MCP : soit application/json,
 * soit première trame `data:` d'un flux text/event-stream.
 */
function parseMcpPayload(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  for (const line of trimmed.split("\n")) {
    if (line.startsWith("data:")) {
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        const parsed = JSON.parse(data);
        if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
      } catch {
        /* trame partielle, on continue */
      }
    }
  }
  return null;
}

/** Première trame data: contenant une réponse JSON-RPC (result/error). */
function firstRpcFrame(buffer: string): string | null {
  for (const line of buffer.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    try {
      const j = JSON.parse(data) as Record<string, unknown>;
      if (j && ("result" in j || "error" in j)) return data;
    } catch {
      /* trame partielle */
    }
  }
  return null;
}

/**
 * Lit le corps d'une réponse MCP : JSON complet, ou flux SSE dont on
 * s'arrête à la première trame portant une réponse JSON-RPC (certains
 * serveurs laissent le flux ouvert — l'ancienne lecture attendait la
 * fin du flux et perdait la réponse).
 */
async function readRpcBody(res: Response, capMs: number): Promise<string> {
  const ct = (res.headers.get("content-type") ?? "").toLowerCase();
  if (res.body && ct.includes("text/event-stream")) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const deadline = Date.now() + capMs;
    try {
      for (;;) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) break;
        const timeout = new Promise<{ done: true; value?: undefined }>((r) =>
          setTimeout(() => r({ done: true }), remaining)
        );
        const chunk = await Promise.race([reader.read(), timeout]);
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const frame = firstRpcFrame(buffer);
        if (frame) {
          void reader.cancel().catch(() => undefined);
          return frame;
        }
      }
    } catch {
      /* flux interrompu : on rend ce qui a été lu */
    }
    return buffer.trim();
  }
  return res.text();
}

interface RpcResponse {
  status: number;
  sessionId: string;
  json: Record<string, unknown> | null;
}

/** Appel direct navigateur → serveur MCP. */
async function directRpc(
  server: McpServer,
  body: Record<string, unknown>,
  opts: { sessionId?: string; protocolVersion?: string; timeoutMs?: number } = {}
): Promise<RpcResponse> {
  const res = await fetch(server.url, {
    method: "POST",
    headers: jsonRpcHeaders(server, opts.sessionId, opts.protocolVersion),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
  });
  const raw = await readRpcBody(res, Math.min(opts.timeoutMs ?? 20_000, 20_000));
  return { status: res.status, sessionId: res.headers.get("mcp-session-id") ?? "", json: parseMcpPayload(raw) };
}

/** Appel via le relais de l'application (serveur → serveur, sans contrainte CORS). */
async function proxyRpc(
  server: McpServer,
  body: Record<string, unknown>,
  opts: { sessionId?: string; protocolVersion?: string; timeoutMs?: number } = {}
): Promise<RpcResponse> {
  const res = await fetch("/api/mcp/proxy", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: server.url,
      authHeader: server.authHeader ?? "",
      rpc: body,
      ...(opts.sessionId ? { sessionId: opts.sessionId } : {}),
      ...(opts.protocolVersion ? { protocolVersion: opts.protocolVersion } : {}),
      timeoutMs: opts.timeoutMs ?? 20_000,
    }),
    signal: AbortSignal.timeout((opts.timeoutMs ?? 20_000) + 10_000),
  });
  const json = (await res.json()) as {
    ok?: boolean;
    status?: number;
    sessionId?: string;
    body?: string;
    error?: string;
  };
  if (!json.ok) {
    throw new McpError("proxy", json.error ?? "Le relais de l'application a échoué.");
  }
  return {
    status: json.status ?? 0,
    sessionId: json.sessionId ?? "",
    json: parseMcpPayload(json.body ?? ""),
  };
}

function rpcVia(
  strategy: McpStrategy,
  server: McpServer,
  body: Record<string, unknown>,
  opts: { sessionId?: string; protocolVersion?: string; timeoutMs?: number } = {}
): Promise<RpcResponse> {
  return strategy === "proxy" ? proxyRpc(server, body, opts) : directRpc(server, body, opts);
}

/** Vérifie qu'un serveur est défini et prêt à être appelé. */
function requireServer(server: McpServer): { ok: boolean; error?: string } {
  if (!server?.url || !/^https?:\/\//i.test(server.url)) {
    return { ok: false, error: "URL de serveur MCP invalide." };
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/*  Connexion : initialize + notification initialized                   */
/* ------------------------------------------------------------------ */

/** Version du protocole annoncée au serveur (la plus récente supportée). */
const CLIENT_PROTOCOL_VERSION = "2025-03-26";

/** Ouvre une session sur un chemin donné (navigateur ou relais). */
async function connectVia(server: McpServer, strategy: McpStrategy): Promise<SessionInfo> {
  const init = await rpcVia(
    strategy,
    server,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: CLIENT_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "intelelab-conseil", version: "1.2" },
      },
    },
    { timeoutMs: 12_000 }
  );

  if (init.status === 401 || init.status === 403) {
    throw new McpError(
      "auth",
      `Authentification refusée (${init.status}) — vérifiez le jeton du serveur ${server.name}.`
    );
  }
  if (init.status === 404) {
    throw new McpError(
      "http",
      `Endpoint introuvable (404) — l'URL ${server.url} ne ressemble pas à un serveur MCP Streamable HTTP.`
    );
  }
  if (init.json?.error) {
    throw new McpError(
      "protocol",
      `Le serveur ${server.name} a rejeté l'initialisation : ${
        String((init.json.error as { message?: string })?.message ?? "erreur inconnue")
      }`
    );
  }
  if (!init.json?.result) {
    throw new McpError(
      "protocol",
      `Réponse illisible du serveur ${server.name} (HTTP ${init.status}) — protocole MCP non respecté.`
    );
  }

  const protocolVersion =
    (init.json.result as { protocolVersion?: string }).protocolVersion ?? CLIENT_PROTOCOL_VERSION;
  const sessionId = init.sessionId;

  /* notification initialized (202 attendu, corps souvent vide) */
  if (sessionId) {
    await rpcVia(
      strategy,
      server,
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { sessionId, protocolVersion, timeoutMs: 8_000 }
    ).catch(() => undefined);
  }

  return {
    url: server.url,
    authHeader: server.authHeader ?? "",
    sessionId,
    protocolVersion,
    strategy,
  };
}

/**
 * Ouvre (ou réutilise) une session : le navigateur tente d'abord l'appel
 * direct (seul chemin pour un serveur joignable uniquement depuis le
 * réseau de l'utilisateur), puis bascule sur le relais de l'application
 * (seul chemin pour un serveur sans en-têtes CORS). Le chemin retenu est
 * mémorisé ; l'échec des deux est rapporté avec les deux causes.
 */
async function ensureSession(server: McpServer): Promise<SessionInfo> {
  const check = requireServer(server);
  if (!check.ok) throw new McpError("protocol", check.error ?? "URL de serveur MCP invalide.");

  const cached = sessions.get(server.id);
  if (cached && cached.url === server.url && cached.authHeader === (server.authHeader ?? "")) {
    return cached;
  }

  const failures: string[] = [];
  for (const strategy of ["browser", "proxy"] as McpStrategy[]) {
    try {
      const session = await connectVia(server, strategy);
      sessions.set(server.id, session);
      return session;
    } catch (err) {
      failures.push(
        `${strategy === "browser" ? "appel direct depuis votre navigateur" : "relais de l'application"} : ${describeError(err)}`
      );
    }
  }
  throw new McpError(
    "network",
    `Serveur ${server.name} injoignable — ${failures.join(" · ")}.` +
      ` Si le serveur est pourtant en ligne, vérifiez son URL, son jeton et qu'il expose bien le protocole MCP (Streamable HTTP) sur cette adresse.`
  );
}

/** Met à jour l'identifiant de session si le serveur en délivre un nouveau. */
function refreshSession(server: McpServer, session: SessionInfo, res: RpcResponse) {
  if (res.sessionId && res.sessionId !== session.sessionId) {
    const updated = { ...session, sessionId: res.sessionId };
    sessions.set(server.id, updated);
  }
}

/* ------------------------------------------------------------------ */
/*  Opérations                                                         */
/* ------------------------------------------------------------------ */

/** Appelle un serveur MCP ; réessaie une fois en rouvrant la session si elle a expiré. */
async function withSession<T>(
  server: McpServer,
  op: (session: SessionInfo) => Promise<T>
): Promise<T> {
  let session = await ensureSession(server);
  try {
    return await op(session);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const retryable =
      err instanceof McpError
        ? err.kind === "network" ||
          err.kind === "proxy" ||
          /session|expir|404|410|précondition|precondition|invalide/i.test(msg)
        : /session|expir|404|410/i.test(msg);
    if (!retryable) throw err;
    mcpDisconnect(server.id);
    session = await ensureSession(server);
    return await op(session);
  }
}

/** Liste les outils exposés par un serveur MCP (pagination gérée). */
export async function mcpListTools(server: McpServer): Promise<McpToolInfo[]> {
  return withSession(server, async (session) => {
    const all: McpToolInfo[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const res = await rpcVia(
        session.strategy,
        server,
        { jsonrpc: "2.0", id: 2, method: "tools/list", ...(cursor ? { params: { cursor } } : {}) },
        { sessionId: session.sessionId, protocolVersion: session.protocolVersion, timeoutMs: 15_000 }
      );
      refreshSession(server, session, res);
      const err = res.json?.error as { message?: string } | undefined;
      if (err) {
        throw new McpError(
          "protocol",
          `Le serveur ${server.name} a refusé tools/list : ${err.message ?? "erreur inconnue"}`
        );
      }
      const result = res.json?.result as { tools?: unknown[]; nextCursor?: string } | undefined;
      for (const t of Array.isArray(result?.tools) ? result!.tools! : []) {
        const tool = t as Record<string, unknown>;
        if (!tool || typeof tool.name !== "string") continue;
        all.push({
          name: String(tool.name),
          description: typeof tool.description === "string" ? tool.description : "",
          inputSchema:
            tool.inputSchema && typeof tool.inputSchema === "object"
              ? (tool.inputSchema as Record<string, unknown>)
              : { type: "object", properties: {} },
        });
      }
      cursor = typeof result?.nextCursor === "string" ? result.nextCursor : undefined;
      pages++;
    } while (cursor && pages < 10);
    return all;
  });
}

/** Appelle un outil précis sur un serveur MCP et renvoie son résultat texte. */
export async function mcpCallTool(
  server: McpServer,
  toolName: string,
  args: Record<string, unknown>
): Promise<McpCallResult> {
  return withSession(server, async (session) => {
    const res = await rpcVia(
      session.strategy,
      server,
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: toolName, arguments: args } },
      { sessionId: session.sessionId, protocolVersion: session.protocolVersion, timeoutMs: 60_000 }
    );
    refreshSession(server, session, res);
    const err = res.json?.error as { message?: string } | undefined;
    if (err) {
      return {
        ok: false,
        text: `Erreur du serveur ${server.name} : ${err.message ?? "erreur inconnue"}`,
      };
    }
    const result = res.json?.result as
      | { content?: { type?: string; text?: string }[]; isError?: boolean; structuredContent?: unknown }
      | undefined;
    if (!result) {
      return {
        ok: false,
        text: `Réponse illisible du serveur ${server.name} (HTTP ${res.status}).`,
      };
    }
    const text = (Array.isArray(result.content) ? result.content : [])
      .map((c) => (c?.type === "text" ? String(c.text ?? "") : ""))
      .filter(Boolean)
      .join("\n");
    const body = text || (result.structuredContent ? JSON.stringify(result.structuredContent) : "");
    return { ok: !result.isError, text: body || "(réponse vide)" };
  });
}

/** Nom d'outil compatible avec l'API des modèles : lettres, chiffres, - et _ uniquement. */
export function safeToolName(serverId: string, toolName: string): string {
  return `mcp_${serverId}_${toolName}`.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
}
