import { NextResponse } from "next/server";

/* ------------------------------------------------------------------ */
/*  Relais serveur des appels MCP                                      */
/*                                                                     */
/*  Certains serveurs MCP n'autorisent pas les appels multi-origines   */
/*  (CORS) depuis le navigateur : la requête y est alors bloquée.      */
/*  Cette route relaie l'appel JSON-RPC depuis le serveur de           */
/*  l'application — un appel serveur→serveur n'est pas soumis à CORS.  */
/*  Le client (lib/mcpClient.ts) bascule automatiquement entre        */
/*  l'appel direct navigateur et ce relais selon ce qui fonctionne.    */
/* ------------------------------------------------------------------ */

interface ProxyBody {
  url?: string;
  /** en-tête d'authentification brut du serveur MCP (recopié tel quel) */
  authHeader?: string;
  /** corps JSON-RPC à transmettre */
  rpc?: Record<string, unknown>;
  /** session MCP à reprendre */
  sessionId?: string;
  /** version du protocole négociée avec le serveur */
  protocolVersion?: string;
  timeoutMs?: number;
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
      /* trame partielle : on continue à lire */
    }
  }
  return null;
}

/**
 * Lit le corps d'une réponse MCP : soit un JSON complet, soit un flux
 * text/event-stream dont on s'arrête à la première trame `data:` portant
 * une réponse JSON-RPC (certains serveurs laissent le flux ouvert).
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

export async function POST(req: Request) {
  let body: ProxyBody;
  try {
    body = (await req.json()) as ProxyBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Requête invalide." }, { status: 400 });
  }

  const url = (body.url ?? "").trim();
  if (!/^https?:\/\//i.test(url)) {
    return NextResponse.json({ ok: false, error: "URL de serveur MCP invalide." }, { status: 400 });
  }

  const timeoutMs = Math.min(90_000, Math.max(3_000, Number(body.timeoutMs ?? 20_000)));

  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  const auth = (body.authHeader ?? "").trim();
  if (auth) {
    const idx = auth.indexOf(":");
    if (idx > 0 && /^[A-Za-z0-9-]+$/.test(auth.slice(0, idx).trim())) {
      headers[auth.slice(0, idx).trim()] = auth.slice(idx + 1).trim();
    } else {
      headers.authorization = `Bearer ${auth}`;
    }
  }
  if (body.sessionId) headers["mcp-session-id"] = body.sessionId;
  if (body.protocolVersion) headers["mcp-protocol-version"] = body.protocolVersion;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body.rpc ?? {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const raw = await readRpcBody(res, Math.min(timeoutMs, 90_000));
    return NextResponse.json({
      ok: true,
      status: res.status,
      sessionId: res.headers.get("mcp-session-id") ?? "",
      protocolVersion: res.headers.get("mcp-protocol-version") ?? "",
      body: raw,
    });
  } catch (err) {
    const e = err as Error & { cause?: { code?: string; errors?: { code?: string }[] } };
    let code = e.cause?.code ?? "";
    if (!code && Array.isArray(e.cause?.errors)) {
      code = e.cause.errors
        .map((x) => x.code)
        .filter(Boolean)
        .join(", ");
    }
    const message = e.message || "Erreur réseau";
    let detail = `Le relais n'a pas pu joindre ${url} — ${message}`;
    if (code.includes("ENOTFOUND")) {
      detail = `Domaine introuvable (ENOTFOUND) — vérifiez l'URL du serveur MCP.`;
    } else if (code.includes("ETIMEDOUT") || code.includes("TIMEOUT") || code.includes("UND_ERR_CONNECT_TIMEOUT")) {
      detail = `Délai dépassé pour joindre le serveur MCP — inaccessible depuis l'hébergement de l'application.`;
    } else if (code.includes("ECONNREFUSED")) {
      detail = `Connexion refusée par le serveur MCP — service arrêté ou port fermé.`;
    } else if (code.includes("CERT") || code.includes("TLS") || code.includes("SSL")) {
      detail = `Certificat TLS invalide sur le serveur MCP.`;
    }
    return NextResponse.json({ ok: false, kind: "network", code: code || "inconnu", error: detail });
  }
}
