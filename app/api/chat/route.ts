import { NextResponse } from "next/server";
import { callLlm, type LlmMessage, type LlmToolDef } from "@/lib/llm";

interface ChatBody {
  provider?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  systemPrompt?: string;
  messages?: LlmMessage[];
  /** outils exposés au modèle (function calling) */
  tools?: LlmToolDef[];
}

/**
 * Discussion avec un agent : le modèle LLM configuré répond en suivant le prompt
 * système de l'agent. Les outils MCP sont exécutés par le navigateur : cette route
 * relaie uniquement les définitions d'outils au modèle et lui renvoie ses résultats.
 */
export async function POST(req: Request) {
  let body: ChatBody;
  try {
    body = (await req.json()) as ChatBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Requête invalide." }, { status: 400 });
  }

  const result = await callLlm(body, {
    systemPrompt: body.systemPrompt ?? "",
    messages: Array.isArray(body.messages) ? body.messages : [],
    tools: Array.isArray(body.tools) ? body.tools : [],
  });

  return NextResponse.json(result);
}
