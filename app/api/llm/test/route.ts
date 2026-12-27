import { NextResponse } from "next/server";

interface TestBody {
  provider?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

/** Teste la connexion au fournisseur LLM configuré (la clé n'est jamais stockée côté serveur). */
export async function POST(req: Request) {
  let body: TestBody;
  try {
    body = (await req.json()) as TestBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Requête invalide." }, { status: 400 });
  }

  const provider = body.provider ?? "openrouter";
  const apiKey = (body.apiKey ?? "").trim();
  const baseUrl = (body.baseUrl ?? "").replace(/\/+$/, "");
  const model = (body.model ?? "").trim();

  if (!apiKey) {
    return NextResponse.json({ ok: false, error: "Clé API manquante." }, { status: 400 });
  }
  if (!/^https:\/\//i.test(baseUrl)) {
    return NextResponse.json({ ok: false, error: "L'URL de base doit commencer par https://." }, { status: 400 });
  }
  if (!model) {
    return NextResponse.json({ ok: false, error: "Modèle non renseigné." }, { status: 400 });
  }

  try {
    const isClaude = provider === "claude";
    const url = isClaude ? `${baseUrl}/v1/messages` : `${baseUrl}/chat/completions`;
    const res = await fetch(url, {
      method: "POST",
      headers: isClaude
        ? {
            "content-type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
          }
        : {
            "content-type": "application/json",
            authorization: `Bearer ${apiKey}`,
          },
      body: JSON.stringify({
        model,
        max_tokens: 8,
        messages: [{ role: "user", content: "ping" }],
      }),
      signal: AbortSignal.timeout(20000),
    });

    const text = await res.text();
    if (!res.ok) {
      let detail = text.slice(0, 300);
      try {
        const j = JSON.parse(text);
        detail = j?.error?.message ?? j?.message ?? detail;
      } catch {
        /* réponse non JSON */
      }
      return NextResponse.json({ ok: false, error: `Erreur ${res.status} — ${detail}` }, { status: 200 });
    }

    let reply = "";
    try {
      const j = JSON.parse(text);
      reply = j?.choices?.[0]?.message?.content ?? j?.content?.[0]?.text ?? "";
    } catch {
      /* ignore */
    }

    return NextResponse.json({ ok: true, model, reply: String(reply).slice(0, 120) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur réseau";
    return NextResponse.json({ ok: false, error: `Connexion impossible — ${message}` }, { status: 200 });
  }
}
