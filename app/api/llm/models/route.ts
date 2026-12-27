import { NextResponse } from "next/server";

/* Catalogue complet des modèles du fournisseur (GET /models).
   La clé API transitant par la requête n'est jamais persistée côté serveur. */

interface CatalogModel {
  id: string;
  name?: string;
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Requête invalide." }, { status: 400 });
  }

  const provider = String(body.provider ?? "");
  const apiKey = String(body.apiKey ?? "").trim();
  const baseUrl = String(body.baseUrl ?? "").replace(/\/+$/, "");

  if (!/^https:\/\//i.test(baseUrl)) {
    return NextResponse.json({ ok: false, error: "URL de base invalide (https:// requis)." });
  }
  /* Les catalogues OpenAI, DeepSeek et Anthropic exigent la clé ;
     celui d'OpenRouter est public — on peut le charger avant la clé. */
  if (provider !== "openrouter" && !apiKey) {
    return NextResponse.json({
      ok: false,
      error: "Renseignez d'abord la clé API pour charger la liste complète des modèles.",
    });
  }

  const isClaude = provider === "claude";
  const url = isClaude ? `${baseUrl}/v1/models` : `${baseUrl}/models`;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (isClaude) {
    if (apiKey) headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else if (apiKey) {
    headers.authorization = `Bearer ${apiKey}`;
  }

  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    const text = await res.text();
    if (!res.ok) {
      let detail = text.slice(0, 200);
      try {
        const j = JSON.parse(text);
        detail = String(j?.error?.message ?? j?.message ?? detail);
      } catch {
        /* réponse non JSON */
      }
      return NextResponse.json({ ok: false, error: `Erreur ${res.status} — ${detail}` });
    }

    const json = JSON.parse(text);
    const rows: CatalogModel[] = Array.isArray(json?.data)
      ? json.data
          .map((m: Record<string, unknown>) => ({
            id: String(m?.id ?? "").trim(),
            name: m?.name
              ? String(m.name)
              : m?.display_name
                ? String(m.display_name)
                : undefined,
          }))
          .filter((m: CatalogModel) => m.id.length > 0)
      : [];
    if (rows.length === 0) {
      return NextResponse.json({ ok: false, error: "Le fournisseur n'a renvoyé aucun modèle." });
    }

    /* Chez OpenAI, /models mélange les modèles de chat avec les modèles
       d'embeddings, de voix, d'images… : on n'en garde que les conversatiels.
       Chez OpenRouter, les identifiants préfixés « ~ » sont des alias de
       redirection (ex. toujours la dernière version) absents du catalogue
       public — on les retire pour proposer la même liste que le site. */
    let models = rows;
    if (provider === "openai") {
      const notChat =
        /embedding|whisper|tts|dall-e|moderation|transcribe|realtime|audio|babbage|davinci/i;
      models = models.filter((m) => !notChat.test(m.id));
    }
    models = models.filter((m) => !m.id.startsWith("~"));

    models.sort((a, b) => a.id.localeCompare(b.id));
    return NextResponse.json({ ok: true, count: models.length, models });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur réseau";
    return NextResponse.json({ ok: false, error: `Connexion impossible — ${message}` });
  }
}
