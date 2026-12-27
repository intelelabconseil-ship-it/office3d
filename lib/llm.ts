/* ------------------------------------------------------------------ */
/*  Helper serveur : appel unifié des providers LLM                    */
/*  (OpenAI-compatible / OpenRouter / DeepSeek / Claude Messages)      */
/* ------------------------------------------------------------------ */

export interface LlmCallSettings {
  provider?: string;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** durée maximale d'appel en ms */
  timeoutMs?: number;
}

/** Appel d'outil demandé par le modèle (format neutre de l'application) */
export interface LlmToolCall {
  id: string;
  name: string;
  /** arguments sérialisés en JSON */
  arguments: string;
}

export interface LlmMessage {
  role: "user" | "assistant" | "tool";
  content: string;
  /** présent sur un message assistant : appels d'outils demandés par le modèle */
  toolCalls?: LlmToolCall[];
  /** présent sur un message tool : identifiant de l'appel auquel il répond */
  toolCallId?: string;
  /** présent sur un message tool : nom de l'outil appelé */
  name?: string;
}

/** Définition d'un outil exposé au modèle (ex. un outil MCP) */
export interface LlmToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export type LlmResult =
  | { ok: true; content: string; toolCalls?: LlmToolCall[] }
  | {
      ok: false;
      error: string;
      /** true si l'erreur est transitoire : une nouvelle tentative peut réussir */
      retryable?: boolean;
    };

/* ------------------------------------------------------------------ */
/*  Résilience : les fournisseurs de modèles (OpenRouter et autres)     */
/*  renvoient régulièrement des erreurs passagères — limite de débit    */
/*  (429) sur les modèles gratuits, surcharge du fournisseur (5xx),     */
/*  coupures réseau. Un échange entre agents enchaîne plusieurs appels  */
/*  en quelques secondes : sans relance automatique, une seule erreur   */
/*  passagère faisait échouer toute la chaîne (« erreur de modèle »).   */
/*  Ces erreurs sont désormais retentées avec un backoff, et chaque     */
/*  échec final est traduit en message clair et actionnable.            */
/* ------------------------------------------------------------------ */

/** Erreurs HTTP transitoires : une nouvelle tentative a de bonnes chances. */
const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504]);

/** Nombre maximal de tentatives pour un appel (1 initiale + 2 relances). */
const LLM_MAX_ATTEMPTS = 3;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Délai avant relance : honore Retry-After (secondes), sinon backoff exponentiel. */
function retryDelayMs(retryAfter: string | null, attempt: number): number {
  const s = retryAfter ? Number.parseFloat(retryAfter) : NaN;
  if (Number.isFinite(s) && s > 0) return Math.min(15000, s * 1000);
  return 1200 * attempt;
}

/** Traduit une erreur HTTP du fournisseur en message clair et actionnable. */
function classifyHttpError(
  status: number,
  detail: string,
  retryAfter: string | null
): { ok: false; error: string; retryable?: boolean } {
  const suffix = detail ? ` — ${detail}` : "";
  if (status === 429) {
    const wait = retryAfter ? ` (nouvelle tentative dans ~${retryAfter} s)` : "";
    return {
      ok: false,
      error: `Limite de débit du modèle atteinte (429)${wait}${suffix}`,
      retryable: true,
    };
  }
  if (status === 401 || status === 403) {
    return {
      ok: false,
      error: `Clé API refusée (${status}) — vérifiez la clé dans les paramètres (Modèle LLM).${suffix}`,
    };
  }
  if (status === 404) {
    return {
      ok: false,
      error: `Modèle introuvable (404) — vérifiez l'identifiant du modèle dans les paramètres (Modèle LLM).${suffix}`,
    };
  }
  if (RETRYABLE_STATUS.has(status)) {
    return {
      ok: false,
      error: `Modèle momentanément indisponible (${status}) — surcharge passagère du fournisseur, relance automatique effectuée.${suffix}`,
      retryable: true,
    };
  }
  return { ok: false, error: `Erreur ${status}${suffix}` };
}

/** Retire en tête d'historique les réponses d'outils orphelines (sans appel parent). */
function trimHistory(messages: LlmMessage[], keep: number): LlmMessage[] {
  const sliced = messages.slice(-keep);
  while (sliced.length > 0 && sliced[0].role === "tool") sliced.shift();
  return sliced;
}

/** Convertit l'historique neutre au format messages OpenAI (chat/completions). */
function toOpenAiMessages(systemPrompt: string, messages: LlmMessage[]) {
  const out: Record<string, unknown>[] = [{ role: "system", content: systemPrompt }];
  for (const m of messages) {
    if (m.role === "tool") {
      out.push({
        role: "tool",
        tool_call_id: m.toolCallId ?? "",
        name: m.name ?? "",
        content: m.content,
      });
    } else if (m.role === "assistant" && m.toolCalls?.length) {
      out.push({
        role: "assistant",
        content: m.content || null,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function",
          function: { name: tc.name, arguments: tc.arguments },
        })),
      });
    } else {
      out.push({ role: m.role, content: m.content });
    }
  }
  return out;
}

/** Convertit l'historique neutre au format Claude Messages (blocs tool_use / tool_result). */
function toClaudeMessages(messages: LlmMessage[]) {
  const out: Record<string, unknown>[] = [];
  for (const m of messages) {
    if (m.role === "tool") {
      out.push({
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: m.toolCallId ?? "", content: m.content },
        ],
      });
    } else if (m.role === "assistant" && m.toolCalls?.length) {
      const blocks: Record<string, unknown>[] = [];
      if (m.content) blocks.push({ type: "text", text: m.content });
      for (const tc of m.toolCalls) {
        let input: unknown = {};
        try {
          input = JSON.parse(tc.arguments || "{}");
        } catch {
          input = {};
        }
        blocks.push({ type: "tool_use", id: tc.id, name: tc.name, input });
      }
      out.push({ role: "assistant", content: blocks });
    } else {
      out.push({ role: m.role, content: m.content });
    }
  }
  return out;
}

/**
 * Appelle le modèle configuré avec le prompt système et l'historique fournis.
 * `tools` : définitions d'outils (function calling) — le modèle peut y répondre
 * par des appels d'outils retournés dans `toolCalls`, que l'appelant exécute
 * puis renvoie comme messages de rôle "tool".
 * Les erreurs transitoires du fournisseur (429, 5xx, réseau, délai dépassé)
 * sont retentées automatiquement (backoff, Retry-After honoré).
 * La clé API ne transite que par la requête : rien n'est persisté côté serveur.
 */
export async function callLlm(
  settings: LlmCallSettings,
  opts: {
    systemPrompt: string;
    messages: LlmMessage[];
    tools?: LlmToolDef[];
  }
): Promise<LlmResult> {
  const apiKey = (settings.apiKey ?? "").trim();
  const baseUrl = (settings.baseUrl ?? "").replace(/\/+$/, "");
  const model = (settings.model ?? "").trim();
  const systemPrompt = opts.systemPrompt.trim();
  const hasTools = Array.isArray(opts.tools) && opts.tools.length > 0;
  /* historique plus large quand des outils sont en jeu : les paires
     appel d'outil / réponse ne doivent pas être coupées */
  const messages = trimHistory(opts.messages, hasTools ? 24 : 12);

  if (!apiKey) {
    return { ok: false, error: "Configurez la clé API du modèle dans les paramètres." };
  }
  /* https:// requis, sauf pour un serveur local (Ollama, LM Studio, serveur
     de développement sur la même machine que l'application). */
  const isLocalBase = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(baseUrl);
  if (!/^https:\/\//i.test(baseUrl) && !isLocalBase) {
    return { ok: false, error: "URL de base invalide (https:// requis)." };
  }
  if (!model) {
    return { ok: false, error: "Aucun modèle sélectionné." };
  }
  if (messages.length === 0) {
    return { ok: false, error: "Message vide." };
  }

  const temperature = Math.min(1, Math.max(0, Number(settings.temperature ?? 0.4)));
  const maxTokens = Math.min(8192, Math.max(64, Number(settings.maxTokens ?? 1024)));
  const isClaude = settings.provider === "claude";
  const timeoutMs = settings.timeoutMs ?? 60000;

  const url = isClaude ? `${baseUrl}/v1/messages` : `${baseUrl}/chat/completions`;
  const payload = isClaude
    ? {
        model,
        max_tokens: maxTokens,
        temperature,
        system: systemPrompt,
        messages: toClaudeMessages(messages),
        ...(hasTools
          ? {
              tools: opts.tools!.map((t) => ({
                name: t.name,
                description: t.description,
                input_schema: t.parameters,
              })),
            }
          : {}),
      }
    : {
        model,
        max_tokens: maxTokens,
        temperature,
        messages: toOpenAiMessages(systemPrompt, messages),
        ...(hasTools
          ? {
              tools: opts.tools!.map((t) => ({
                type: "function",
                function: {
                  name: t.name,
                  description: t.description,
                  parameters: t.parameters,
                },
              })),
              tool_choice: "auto",
            }
          : {}),
      };

  const headers: Record<string, string> = isClaude
    ? {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      }
    : {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      };

  let lastFailure: { ok: false; error: string; retryable?: boolean } | null = null;

  for (let attempt = 1; attempt <= LLM_MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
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
        /* Blocage régional : le message du fournisseur est exact mais abrupt —
           on ajoute la marche à suivre propre au cabinet. */
        if (/region/i.test(detail)) {
          detail +=
            " — ce modèle n'est pas servi depuis la région du serveur : choisissez-en un autre dans les paramètres (Modèle LLM), p. ex. meta-llama/llama-3.3-70b-instruct.";
        }
        const failure = classifyHttpError(res.status, detail, res.headers.get("retry-after"));
        lastFailure = failure;
        if (!failure.retryable || attempt >= LLM_MAX_ATTEMPTS) return failure;
        await sleep(retryDelayMs(res.headers.get("retry-after"), attempt));
        continue;
      }

      const json = JSON.parse(text);

      /* Extraction du contenu et des éventuels appels d'outils */
      let content = "";
      const toolCalls: LlmToolCall[] = [];
      if (isClaude) {
        const blocks = Array.isArray(json?.content) ? json.content : [];
        for (const b of blocks) {
          if (b?.type === "text") content += String(b.text ?? "");
          if (b?.type === "tool_use") {
            toolCalls.push({
              id: String(b.id ?? ""),
              name: String(b.name ?? ""),
              arguments: JSON.stringify(b.input ?? {}),
            });
          }
        }
      } else {
        const msg = json?.choices?.[0]?.message;
        content = String(msg?.content ?? "");
        if (Array.isArray(msg?.tool_calls)) {
          for (const tc of msg.tool_calls) {
            if (!tc?.function?.name) continue;
            toolCalls.push({
              id: String(tc.id ?? ""),
              name: String(tc.function.name),
              arguments: String(tc.function.arguments ?? "{}"),
            });
          }
        }
      }

      if (toolCalls.length === 0 && !content) {
        return { ok: false, error: "Réponse vide du modèle." };
      }

      return { ok: true, content, ...(toolCalls.length ? { toolCalls } : {}) };
    } catch (err) {
      const e = err instanceof Error ? err : new Error("Erreur réseau");
      const timedOut =
        e.name === "TimeoutError" || /timeout|timed out|aborted/i.test(e.message);
      const message = timedOut
        ? `Délai dépassé (${Math.round(timeoutMs / 1000)} s) — le modèle n'a pas répondu à temps, relance automatique effectuée.`
        : `Connexion impossible — ${e.message}`;
      lastFailure = { ok: false, error: message, retryable: true };
      if (attempt >= LLM_MAX_ATTEMPTS) return lastFailure;
      await sleep(retryDelayMs(null, attempt));
      continue;
    }
  }

  return lastFailure ?? { ok: false, error: "Erreur inconnue du modèle." };
}
