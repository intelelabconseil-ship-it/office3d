import { NextResponse } from "next/server";
import { promises as dns } from "node:dns";

interface TestBody {
  url?: string;
  authHeader?: string;
}

/** Vérifie qu'un serveur MCP répond à l'initialisation JSON-RPC (Streamable HTTP / SSE). */
export async function POST(req: Request) {
  let body: TestBody;
  try {
    body = (await req.json()) as TestBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Requête invalide." }, { status: 400 });
  }

  const url = (body.url ?? "").trim();
  const authHeader = (body.authHeader ?? "").trim();

  if (!/^https?:\/\//i.test(url)) {
    return NextResponse.json({ ok: false, error: "URL de serveur MCP invalide." }, { status: 400 });
  }

  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    /* URL déjà validée ci-dessus */
  }

  /* Diagnostic DNS : adresses IPv4 / IPv6 du serveur distant */
  let dnsInfo: { v4: string[]; v6: string[] } = { v4: [], v6: [] };
  if (host) {
    const [v4, v6] = await Promise.all([
      dns.resolve4(host).catch(() => [] as string[]),
      dns.resolve6(host).catch(() => [] as string[]),
    ]);
    dnsInfo = { v4, v6 };
  }

  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (authHeader) {
    const idx = authHeader.indexOf(":");
    if (idx > 0) {
      headers[authHeader.slice(0, idx).trim()] = authHeader.slice(idx + 1).trim();
    } else {
      /* jeton brut sans nom d'en-tête : envoyé comme Bearer */
      headers["Authorization"] = `Bearer ${authHeader}`;
    }
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "intelelab-conseil", version: "1.0" },
        },
      }),
      signal: AbortSignal.timeout(15000),
    });

    /* SSE : ne pas attendre la fin d'un flux resté ouvert, lire au plus 4 s */
    const text = await Promise.race([
      res.text(),
      new Promise<string>((r) => setTimeout(() => r(""), 4000)),
    ]);
    const sessionId = res.headers.get("mcp-session-id") ?? "";
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, kind: "http", error: `Le serveur a répondu ${res.status} — ${text.slice(0, 200)}` },
        { status: 200 }
      );
    }

    return NextResponse.json({
      ok: true,
      kind: "ok",
      status: res.status,
      sessionId,
      contentType: res.headers.get("content-type") ?? "",
      sample: text.slice(0, 300),
    });
  } catch (err) {
    const e = err as Error & {
      cause?: { code?: string; errors?: { code?: string }[] };
    };
    const message = e.message || "Erreur réseau";
    let code = e.cause?.code ?? "";
    if (!code && Array.isArray(e.cause?.errors)) {
      code = e.cause.errors
        .map((x) => x.code)
        .filter(Boolean)
        .join(", ");
    }

    /* Message d'aide ciblé selon la cause réseau */
    let hint = "";
    const addr = `IPv4 : ${dnsInfo.v4.join(", ") || "aucune"} · IPv6 : ${dnsInfo.v6.join(", ") || "aucune"}`;
    if (code.includes("ENOTFOUND")) {
      hint = `Le domaine ${host || "?"} est introuvable côté DNS. Vérifiez l'orthographe de l'URL.`;
    } else if (code.includes("ETIMEDOUT") || code.includes("TIMEOUT") || code.includes("UND_ERR_CONNECT_TIMEOUT")) {
      hint = `Délai dépassé en joignant ${host || "le serveur"} (${addr}). Le réseau sortant de l'hébergement de l'application est filtré (ou le service n'est servi qu'en IPv6) : la connexion est alors tentée depuis votre navigateur, qui portera les appels d'outils.`;
    } else if (code.includes("ECONNREFUSED")) {
      hint = `Connexion refusée par ${host || "le serveur"} — le service est peut-être arrêté sur ce port.`;
    } else if (code.includes("CERT") || code.includes("TLS") || code.includes("SSL")) {
      hint = `Le certificat TLS de ${host || "ce serveur"} est invalide ou non approuvé pour cette adresse.`;
    } else {
      hint = `Erreur réseau en joignant ${host || "le serveur"} (${addr}).`;
    }

    return NextResponse.json(
      {
        ok: false,
        kind: "network",
        error: `Connexion impossible — ${message}`,
        networkCode: code || "inconnu",
        hint,
      },
      { status: 200 }
    );
  }
}
