import { NextResponse } from "next/server";
import { callLlm } from "@/lib/llm";

interface TaskBody {
  provider?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** identité de l'agent exécutant la mission */
  agentName?: string;
  agentRole?: string;
  systemPrompt?: string;
  /** mission confiée par la direction */
  task?: string;
}

/** Extrait le titre du livrable : première ligne « # Titre », sinon la mission. */
function extractTitle(content: string, fallback: string): string {
  const m = content.match(/^\s*#\s+(.+)$/m);
  const title = m ? m[1].trim() : "";
  return (title || fallback).slice(0, 90);
}

/**
 * Exécute une mission confiée à un agent : le modèle LLM configuré rédige
 * le livrable final (document professionnel) en suivant le prompt système de l'agent.
 */
export async function POST(req: Request) {
  let body: TaskBody;
  try {
    body = (await req.json()) as TaskBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Requête invalide." }, { status: 400 });
  }

  const task = (body.task ?? "").trim();
  if (!task) {
    return NextResponse.json({ ok: false, error: "Mission vide." }, { status: 200 });
  }

  const systemPrompt = [
    (body.systemPrompt ?? "").trim(),
    `MODE PRODUCTION DE LIVRABLE
Tu exécutes une mission confiée par la direction du cabinet INTELELAB CONSEIL. Produis le livrable final correspondant : un vrai document professionnel (note de synthèse, déclaration, rapport, courrier, tableau…), directement exploitable par le client ou versé au dossier.

CONTRAINTES DE FORMAT
- Réponds en français, au format Markdown.
- Commence impérativement par un titre de premier niveau « # » qui nomme le livrable.
- Structure le document avec des sections claires (##), des listes ou tableaux si utile.
- Reste concis et opérationnel : entre 250 et 900 mots en général.

CONTRAINTES DE FOND
- Endosse pleinement ton rôle (${body.agentRole ?? "collaborateur"}${body.agentName ? ` « ${body.agentName} »` : ""}).
- Si la mission manque de précisions, formule des hypothèses explicites et signalées (« Hypothèse : … ») plutôt que d'inventer des chiffres présentés comme réels.
- Aucune donnée client réelle n'étant disponible, n'invente pas de montants présentés comme réels : utilise des placeholders clairs (ex. « [montant à confirmer] ») ou des hypothèses signalées.
- Termine par une section « Points à valider par la direction » listant ce qui doit être confirmé avant envoi au client.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  // Les livrables ont besoin de plus de place qu'une réponse de chat.
  const maxTokens = Math.max(1024, Number(body.maxTokens ?? 2048));

  const result = await callLlm(
    { ...body, maxTokens, timeoutMs: 90000 },
    {
      systemPrompt,
      messages: [{ role: "user", content: `Mission confiée par la direction : ${task}` }],
    }
  );

  if (!result.ok) {
    return NextResponse.json(result);
  }

  return NextResponse.json({
    ok: true,
    title: extractTitle(result.content, task),
    content: result.content,
  });
}
