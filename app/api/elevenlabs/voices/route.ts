import { NextResponse } from "next/server";

/** Récupère la liste des voix du compte ElevenLabs (la clé transite seulement dans la requête). */
export async function GET(req: Request) {
  const apiKey = (req.headers.get("xi-api-key") ?? "").trim();
  if (!apiKey) {
    return NextResponse.json({ ok: false, error: "Clé ElevenLabs manquante." }, { status: 400 });
  }

  try {
    const res = await fetch("https://api.elevenlabs.io/v2/voices", {
      headers: { "xi-api-key": apiKey },
      signal: AbortSignal.timeout(20000),
    });
    const text = await res.text();
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: `ElevenLabs a répondu ${res.status} — ${text.slice(0, 200)}` },
        { status: 200 }
      );
    }
    const json = JSON.parse(text);
    const voices = (json?.voices ?? []).map((v: { voice_id?: string; name?: string; category?: string }) => ({
      voiceId: v.voice_id ?? "",
      name: v.name ?? "Voix sans nom",
      category: v.category ?? "",
    }));
    return NextResponse.json({ ok: true, voices });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur réseau";
    return NextResponse.json({ ok: false, error: `Connexion impossible — ${message}` }, { status: 200 });
  }
}
