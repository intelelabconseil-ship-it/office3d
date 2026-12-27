"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useOffice } from "@/lib/store";
import { STATUS_COLOR, STATUS_LABEL, type AgentDef } from "@/lib/agents";
import { useAgents } from "@/lib/agentStore";
import { useChat, type ChatMessage } from "@/lib/chat";
import { sendChatMessage } from "@/lib/agentRunner";
import { useSettings } from "@/lib/settings";

/** Longueur au-delà de laquelle une réponse est repliée (dépliable). */
const COLLAPSE_AT = 600;

/**
 * Fenêtre de conversation dédiée : elle s'ouvre à côté du panneau agent et
 * conserve l'historique complet de l'échange (persisté dans le navigateur) —
 * on peut fermer, rouvrir et continuer la même conversation. Les missions
 * envoyées depuis l'espace agent arrivent également ici.
 */
export default function ChatWindow() {
  const openId = useChat((s) => s.openId);
  const closeChat = useChat((s) => s.closeChat);
  const clearChat = useChat((s) => s.clear);
  const defs = useAgents((s) => s.defs);
  const agents = useOffice((s) => s.agents);
  const selectedId = useOffice((s) => s.selectedId);
  const llm = useSettings((s) => s.llm);

  const thread = useChat((s) => (openId ? s.threads[openId] : undefined)) ?? [];
  const typing = useChat((s) => (openId ? !!s.typing[openId] : false));
  const chatError = useChat((s) => (openId ? s.errors[openId] : undefined)) ?? "";

  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const def = openId ? defs.find((d) => d.id === openId) : undefined;
  const a = openId ? agents[openId] : undefined;

  /* L'agent a pu être supprimé : fermer proprement la fenêtre */
  useEffect(() => {
    if (openId && !def) closeChat();
  }, [openId, def, closeChat]);

  /* Focus sur le composeur à l'ouverture de la fenêtre */
  useEffect(() => {
    if (openId && def) inputRef.current?.focus();
  }, [openId, def]);

  /* Suivi du bas de la conversation (nouveau message / ouverture) */
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [thread.length, typing, chatError, openId]);

  /* Annule la confirmation d'effacement après 3 s */
  useEffect(() => {
    if (!confirmClear) return;
    const id = setTimeout(() => setConfirmClear(false), 3000);
    return () => clearTimeout(id);
  }, [confirmClear]);

  /* Composeur : la hauteur suit la saisie (doit rester avant tout retour) */
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [text, openId]);

  if (!openId || !def) return null;

  const send = () => {
    const value = text.trim();
    if (!value || typing) return;
    setText("");
    sendChatMessage(def, value);
  };

  const copyThread = async () => {
    const md = thread
      .map((m) =>
        m.toolCallId
          ? `> ${m.toolName ?? "outil"} — ${m.content}`
          : `**${
              m.role === "user"
                ? m.peer
                  ? `${m.peer.fromName} (interne)`
                  : "Vous"
                : def.name
            } (${m.time})${m.mission ? " · mission" : ""}** — ${m.content}`
      )
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* presse-papiers indisponible */
    }
  };

  const lastMessage = [...thread].reverse().find((m) => !m.toolCallId && m.content);
  const msgCount = thread.filter((m) => !m.toolCallId).length;

  return (
    <div
      className={`chatwin glass ${selectedId ? "" : "free"}`}
      role="dialog"
      aria-label={`Conversation avec ${def.name}`}
    >
      {/* ---- En-tête ---- */}
      <div className="cw-head">
        <div className="cw-avatar" style={{ background: def.color }}>
          {def.name[0]}
        </div>
        <div className="cw-title">
          <div className="cw-name">
            {def.name}
            {a ? (
              <span className="cw-status">
                <span
                  className={`dot ${a.status === "working" ? "pulse" : ""}`}
                  style={{ background: STATUS_COLOR[a.status] }}
                />
                {STATUS_LABEL[a.status]}
              </span>
            ) : null}
          </div>
          <div className="cw-role">{def.role}</div>
        </div>
        <div className="cw-head-actions">
          <button
            className="cw-icon-btn"
            onClick={copyThread}
            disabled={thread.length === 0}
            title="Copier la conversation"
          >
            {copied ? "Copié !" : "Copier"}
          </button>
          <button
            className={`cw-icon-btn warn ${confirmClear ? "sure" : ""}`}
            onClick={() => {
              if (!confirmClear) {
                setConfirmClear(true);
                return;
              }
              setConfirmClear(false);
              clearChat(def.id);
            }}
            disabled={thread.length === 0}
            title="Effacer la conversation"
          >
            {confirmClear ? "Confirmer ?" : "Effacer"}
          </button>
          <button className="cw-icon-btn" onClick={closeChat} title="Fermer la fenêtre">
            ✕
          </button>
        </div>
      </div>

      {/* ---- Messages ---- */}
      <div className="cw-msgs" ref={listRef}>
        {thread.length === 0 ? (
          <div className="cw-empty">
            <div className="cw-empty-avatar" style={{ background: def.color }}>
              {def.name[0]}
            </div>
            <div className="cw-empty-title">Discutez avec {def.name}</div>
            <p>
              Posez votre question, collez un texte long ou une consigne détaillée :{" "}
              {def.name} répond dans cette fenêtre et la conversation est conservée —
              vous pourrez la rouvrir et la continuer plus tard.
            </p>
            {!llm.apiKey ? (
              <div className="cw-note">
                Renseignez la clé API du modèle dans{" "}
                <Link href="/settings#llm">les paramètres du cabinet</Link> pour discuter.
              </div>
            ) : null}
          </div>
        ) : (
          thread.map((m) => <MessageRow key={m.id} m={m} def={def} />)
        )}
        {typing ? (
          <div className="cw-msg assistant typing-row">
            <span className="cw-msg-author">{def.name}</span>
            <span className="cw-typing">
              <i /><i /><i />
            </span>
          </div>
        ) : null}
      </div>

      {/* ---- Erreur ---- */}
      {chatError ? <div className="cw-error">{chatError}</div> : null}

      {/* ---- Composeur ---- */}
      <div className="cw-composer">
        <div className="cw-input-row">
          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={2}
            disabled={typing}
            placeholder={`Écrivez à ${def.name} — Entrée pour envoyer, Maj+Entrée pour une nouvelle ligne`}
          />
          <button
            className="cw-send"
            onClick={send}
            disabled={typing || !text.trim() || !llm.apiKey}
            title={
              !llm.apiKey
                ? "Configurez la clé API du modèle dans les paramètres du cabinet"
                : "Envoyer (Entrée)"
            }
          >
            Envoyer
          </button>
        </div>
        <div className="cw-meta">
          <span>
            {!llm.apiKey
              ? "Clé API du modèle requise — ouvrez les paramètres du cabinet"
              : typing
                ? `${def.name} écrit…`
                : lastMessage
                  ? `${msgCount} message${msgCount > 1 ? "s" : ""} dans cette conversation`
                  : "Nouvelle conversation"}
          </span>
          <span className="cw-count">Aucune limite de longueur</span>
        </div>
      </div>
    </div>
  );
}

/* ---------- Rendu markdown léger d'une réponse ---------- */

/** En gras **ainsi**. */
function inline(text: string, key: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? (
      <b key={`${key}-${i}`}>{p.slice(2, -2)}</b>
    ) : (
      <span key={`${key}-${i}`}>{p}</span>
    )
  );
}

function RichText({ content }: { content: string }) {
  const lines = content.split("\n");
  const out: React.ReactNode[] = [];
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const head = line.match(/^#{1,4}\s+(.*)$/);
    if (head) {
      out.push(
        <div key={`h${i}`} className="md-h">
          {inline(head[1], `h${i}`)}
        </div>
      );
      return;
    }
    const bullet = line.match(/^\s*[-•*]\s+(.*)$/);
    if (bullet) {
      out.push(
        <div key={`li${i}`} className="md-li">
          <span className="md-bullet">•</span>
          <span>{inline(bullet[1], `li${i}`)}</span>
        </div>
      );
      return;
    }
    const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (numbered) {
      out.push(
        <div key={`ol${i}`} className="md-li">
          <span className="md-bullet">{numbered[1]}.</span>
          <span>{inline(numbered[2], `ol${i}`)}</span>
        </div>
      );
      return;
    }
    out.push(
      <p key={`p${i}`} className="md-p">
        {inline(line, `p${i}`)}
      </p>
    );
  });
  return <>{out}</>;
}

/* ---------- Un message de l'historique ---------- */
function MessageRow({ m, def }: { m: ChatMessage; def: AgentDef }) {
  if (m.toolCallId) {
    return (
      <details className={`cw-tool ${m.toolOk === false ? "err" : ""}`}>
        <summary>
          <span className="cw-tool-dot" />
          <span className="cw-tool-name">{m.toolName ?? "outil MCP"}</span>
          <span className="cw-tool-chev">détails</span>
        </summary>
        <pre>{m.content}</pre>
      </details>
    );
  }
  if (!m.content) return null;

  /* Message interne d'un collègue (messagerie entre agents) */
  if (m.peer) {
    return (
      <div
        className="cw-msg user peer"
        style={{ borderLeft: `3px solid ${m.peer.fromColor}` }}
      >
        <span className="cw-msg-author">
          <span className="cw-peer-dot" style={{ background: m.peer.fromColor }} />
          {m.peer.fromName}
          <i className="cw-chip">interne</i>
          <i>· {m.time}</i>
        </span>
        <p>{m.content}</p>
      </div>
    );
  }

  /* Longues réponses : repliées, dépliables d'un clic. */
  const isLong = m.content.length > COLLAPSE_AT;

  return (
    <div className={`cw-msg ${m.role === "user" ? "user" : "assistant"}`}>
      <span className="cw-msg-author">
        {m.role === "user" ? "Vous" : def.name}
        {m.mission ? <i className="cw-chip">mission</i> : <></>}
        <i>· {m.time}</i>
      </span>
      {m.role === "user" ? (
        <p>{m.content}</p>
      ) : isLong ? (
        <LongContent content={m.content} />
      ) : (
        <div className="cw-rich">
          <RichText content={m.content} />
        </div>
      )}
    </div>
  );
}

/* Réponse longue : aperçu + bouton « dérouler » (état local au message). */
function LongContent({ content }: { content: string }) {
  const [open, setOpen] = useState(false);
  const preview = `${content.slice(0, COLLAPSE_AT).replace(/\s+\S*$/, "")}…`;
  return (
    <>
      <div className="cw-rich">
        <RichText content={open ? content : preview} />
      </div>
      <button className="cw-expand" onClick={() => setOpen(!open)}>
        {open
          ? "Replier"
          : `Dérouler la réponse (${content.length.toLocaleString("fr-FR")} caractères)`}
      </button>
    </>
  );
}
