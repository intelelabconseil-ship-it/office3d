import { NextResponse } from "next/server";

interface CreateBody {
  apiKey?: string;
  name?: string;
  systemPrompt?: string;
  voiceId?: string;
  firstMessage?: string;
  language?: string;
}

/** Crée un agent conversationnel ElevenLabs associé à un agent du cabinet. */
export async function POST(req: Request) {
  let body: CreateBody;
  try {
    body = (await req.json()) as CreateBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Requête invalide." }, { status: 400 });
  }

  const apiKey = (body.apiKey ?? "").trim();
  const name = (body.name ?? "").trim();
  const systemPrompt = (body.systemPrompt ?? "").trim();
  const voiceId = (body.voiceId ?? "").trim();
  const language = (body.language ?? "fr").trim();

  if (!apiKey) {
    return NextResponse.json({ ok: false, error: "Clé ElevenLabs manquante." }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ ok: false, error: "Nom de l'agent vocal manquant." }, { status: 400 });
  }
  if (!voiceId) {
    return NextResponse.json({ ok: false, error: "Sélectionnez une voix avant de créer l'agent." }, { status: 400 });
  }

  try {
    const res = await fetch("https://api.elevenlabs.io/v1/convai/agents/create", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "xi-api-key": apiKey,
      },
      body: JSON.stringify({
        name,
        conversation_config: {
          agent: {
            prompt: {
              prompt: systemPrompt || "Tu es un assistant professionnel du cabinet INTELELAB CONSEIL.",
              temperature: 0.4,
            },
            first_message:
              body.firstMessage?.trim() ||
              `Bonjour, je suis ${name}, agent du cabinet INTELELAB CONSEIL. Comment puis-je vous aider ?`,
            language,
          },
          tts: {
            voice_id: voiceId,
          },
        },
      }),
      signal: AbortSignal.timeout(30000),
    });

    const text = await res.text();
    if (!res.ok) {
      let detail = text.slice(0, 300);
      try {
        const j = JSON.parse(text);
        detail = j?.detail?.message ?? j?.detail ?? j?.message ?? detail;
      } catch {
        /* réponse non JSON */
      }
      return NextResponse.json({ ok: false, error: `ElevenLabs a répondu ${res.status} — ${detail}` }, { status: 200 });
    }

    const json = JSON.parse(text);
    const agentId = json?.agent_id ?? json?.agentId ?? "";
    return NextResponse.json({ ok: true, agentId, name });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur réseau";
    return NextResponse.json({ ok: false, error: `Connexion impossible — ${message}` }, { status: 200 });
  }
}
