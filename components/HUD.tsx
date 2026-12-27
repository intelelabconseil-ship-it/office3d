"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { useOffice, selectGlobals } from "@/lib/store";
import { slugify, STATUS_COLOR, STATUS_LABEL, type AgentDef } from "@/lib/agents";
import { agentDocs, useDocuments, type DocEntry } from "@/lib/documents";
import { useAgents } from "@/lib/agentStore";
import {
  agentApps,
  agentMcpServers,
  agentVoice,
  hydrateSettings,
  useSettings,
} from "@/lib/settings";
import { EMPTY_THREAD, useChat } from "@/lib/chat";
import { sendMission } from "@/lib/agentRunner";
import ChatWindow from "@/components/ChatWindow";

/* ---------- Engrenage des paramètres : tourne pendant la navigation ---------- */
function SettingsGear() {
  const { pending } = useLinkStatus();
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={pending ? "spinning" : undefined}
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

/* ---------- Horloge (rendue côté client uniquement : évite l'écart d'hydratation) ---------- */
function Clock() {
  const [date, setDate] = useState<Date | null>(null);
  useEffect(() => {
    setDate(new Date());
    const id = setInterval(() => setDate(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!date) {
    return (
      <div className="brand-clock">
        <b>--:--:--</b>
        <div>Chargement…</div>
      </div>
    );
  }
  const time = date.toLocaleTimeString("fr-FR");
  const day = date.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return (
    <div className="brand-clock">
      <b>{time}</b>
      <div style={{ textTransform: "capitalize" }}>{day}</div>
    </div>
  );
}

/* ---------- Toast d'activité ---------- */
function Toasts() {
  const toasts = useOffice((s) => s.toasts);
  const removeToast = useOffice((s) => s.removeToast);
  useEffect(() => {
    if (toasts.length === 0) return;
    const id = setTimeout(() => removeToast(toasts[0].id), 6000);
    return () => clearTimeout(id);
  }, [toasts, removeToast]);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className="toast glass">
          <span className="ac-color" style={{ background: t.color }} />
          <div className="t-name">
            {t.agentName} <span style={{ color: "rgba(147,160,184,.7)", fontWeight: 600 }}>· {t.time}</span>
          </div>
          <div className="t-text">{t.text}</div>
        </div>
      ))}
    </div>
  );
}

/* ---------- Liste des agents (gauche) ---------- */
function AgentList() {
  const agents = useOffice((s) => s.agents);
  const selectedId = useOffice((s) => s.selectedId);
  const selectAgent = useOffice((s) => s.selectAgent);
  const defs = useAgents((s) => s.defs);
  const docs = useDocuments((s) => s.docs);
  const openChat = useChat((s) => s.openChat);
  return (
    <div className="agent-list">
      {defs.map((def) => {
        const a = agents[def.id];
        if (!a) return null;
        return (
          <div
            key={def.id}
            className={`agent-card glass ${selectedId === def.id ? "sel" : ""}`}
            onClick={() => selectAgent(selectedId === def.id ? null : def.id)}
          >
            <span className="ac-color" style={{ background: def.color }} />
            <div className="ac-head">
              <span className="ac-name">{def.name}</span>
              <span className="ac-done">
                {a.tasksDone} tâche{a.tasksDone > 1 ? "s" : ""}
                {(() => {
                  const n = docs.filter((d) => d.agentId === def.id).length;
                  return n > 0 ? ` · ${n} livr.` : "";
                })()}
              </span>
            </div>
            <div className="ac-role">{def.role}</div>
            <div className="ac-foot">
              <span className="ac-status">
                <span
                  className={`dot ${a.status === "working" ? "pulse" : ""}`}
                  style={{ background: STATUS_COLOR[a.status] }}
                />
                {STATUS_LABEL[a.status]}
              </span>
              <span className="ac-bar">
                <i
                  style={{
                    width: `${a.currentTask ? a.currentTask.progress : 0}%`,
                    background: def.color,
                  }}
                />
              </span>
              <button
                className="ac-chat-btn"
                title={`Ouvrir la conversation avec ${def.name}`}
                aria-label={`Ouvrir la conversation avec ${def.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  openChat(def.id);
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                </svg>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Livrables produits par l'agent ---------- */
function Deliverables({ def }: { def: AgentDef }) {
  // ATTENTION : le sélecteur doit retourner une référence stable (s.docs),
  // le filtrage passe par useMemo — sinon boucle de rendu infinie.
  const allDocs = useDocuments((s) => s.docs);
  const docs = useMemo(() => agentDocs(allDocs, def.id), [allDocs, def.id]);
  const removeDoc = useDocuments((s) => s.removeDoc);
  const [openId, setOpenId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const stamp = (t: number) =>
    `${new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} · ${new Date(
      t
    ).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;

  const copy = async (doc: DocEntry) => {
    try {
      await navigator.clipboard.writeText(doc.content);
      setCopiedId(doc.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      /* presse-papiers indisponible */
    }
  };

  const download = (doc: DocEntry) => {
    const blob = new Blob([doc.content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `livrable-${slugify(doc.title).replace(/^-+|-+$/g, "") || "document"}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="ap-section">
      <div className="ap-section-title">
        Livrables de {def.name}
        {docs.length > 0 ? <span className="doc-count">{docs.length}</span> : null}
      </div>
      {docs.length === 0 ? (
        <div className="doc-empty">
          Aucun livrable pour l&apos;instant. Envoyez une mission à {def.name} : le document
          produit sera versé ici — lisible, copiable et téléchargeable en .md.
        </div>
      ) : (
        <div className="doc-list">
          {docs.map((doc) => (
            <div key={doc.id} className={`doc-item ${doc.status === "error" ? "error" : ""}`}>
              <button
                className="doc-head"
                onClick={() => setOpenId(openId === doc.id ? null : doc.id)}
              >
                <span className={`doc-dot ${doc.status}`} />
                <span className="doc-title">{doc.title}</span>
                <span className="doc-date">{stamp(doc.createdAt)}</span>
                <span className="doc-chev">{openId === doc.id ? "▾" : "▸"}</span>
              </button>
              {openId === doc.id ? (
                <div className="doc-body-wrap">
                  {doc.status === "error" ? (
                    <div className="doc-error">{doc.error}</div>
                  ) : (
                    <>
                      <div className="doc-mission">Mission : {doc.task}</div>
                      <pre className="doc-body">{doc.content}</pre>
                      <div className="doc-actions">
                        <button className="doc-btn" onClick={() => copy(doc)}>
                          {copiedId === doc.id ? "Copié !" : "Copier"}
                        </button>
                        <button className="doc-btn ghost" onClick={() => download(doc)}>
                          Télécharger .md
                        </button>
                      </div>
                    </>
                  )}
                  <div className="doc-actions">
                    <button className="doc-del" onClick={() => removeDoc(doc.id)}>
                      Supprimer
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Panneau détail (droite) ---------- */
function AgentPanel() {
  const selectedId = useOffice((s) => s.selectedId);
  const agents = useOffice((s) => s.agents);
  const pauseAgent = useOffice((s) => s.pauseAgent);
  const resumeAgent = useOffice((s) => s.resumeAgent);
  const selectAgent = useOffice((s) => s.selectAgent);
  const elevenlabs = useSettings((s) => s.elevenlabs);
  const mcpServers = useSettings((s) => s.mcpServers);
  const externalApps = useSettings((s) => s.externalApps);
  const llm = useSettings((s) => s.llm);
  const thread = useChat((s) => (selectedId ? s.threads[selectedId] : undefined)) ?? EMPTY_THREAD;
  const openChat = useChat((s) => s.openChat);
  const defs = useAgents((s) => s.defs);
  const [input, setInput] = useState("");
  const [taskError, setTaskError] = useState("");
  const missionRef = useRef<HTMLTextAreaElement>(null);

  /* La hauteur du champ de mission suit la saisie (textes longs admis). */
  useEffect(() => {
    const el = missionRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [input, selectedId]);

  if (!selectedId) return null;
  const def = defs.find((d) => d.id === selectedId);
  const a = agents[selectedId];
  if (!def || !a) return null;

  const lastExchange = [...thread].reverse().find((m) => !m.toolCallId && m.content);
  const chatMsgCount = thread.filter((m) => !m.toolCallId).length;
  const conversationPreview = lastExchange
    ? `${lastExchange.role === "user" ? "Vous" : def.name} : ${lastExchange.content
        .replace(/\s+/g, " ")
        .slice(0, 90)}${lastExchange.content.length > 90 ? "…" : ""}`
    : "Ouvrez la fenêtre dédiée pour écrire à votre agent.";

  const submit = () => {
    if (!input.trim()) return;
    if (!llm.apiKey) {
      setTaskError(
        "Clé API du modèle requise : chaque mission produit une réponse via le modèle configuré."
      );
      return;
    }
    setTaskError("");
    /* L'échange se déroule dans la fenêtre de conversation qui s'ouvre à
       côté : la mission y est traitée, avec les serveurs MCP de l'agent,
       et l'historique est conservé pour continuer la discussion. */
    openChat(def.id);
    sendMission(def, input.trim());
    setInput("");
  };

  return (
    <div className="agent-panel glass">
      <div className="ap-head">
        <div className="ap-avatar" style={{ background: def.color }}>
          {def.name[0]}
        </div>
        <div className="ap-title">
          <div className="ap-name">{def.name}</div>
          <div className="ap-role">{def.role}</div>
        </div>
        <button className="ap-close" onClick={() => selectAgent(null)} aria-label="Fermer">
          ✕
        </button>
      </div>

      <div className="ap-status">
        <span className={`dot ${a.status === "working" ? "pulse" : ""}`} style={{ background: STATUS_COLOR[a.status] }} />
        {STATUS_LABEL[a.status]}
        <span style={{ color: "var(--muted)", fontWeight: 600 }}>· {a.tasksDone} tâches aujourd&apos;hui</span>
      </div>

      <p className="ap-desc">{def.description}</p>

      {/* Mission : champ multi-lignes en tête du panneau */}
      <div className="ap-section">
        <div className="ap-section-title">Envoyer une mission à {def.name}</div>
        <div className="task-form">
          <textarea
            ref={missionRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Ex : établir la TVA du dossier Duval pour le 15/01, puis rapprocher les écritures de décembre…"
            rows={2}
          />
          <button className="ap-btn" onClick={submit}>
            Envoyer
          </button>
        </div>
        <div className="form-meta">
          <span>Aucune limite de longueur · La réponse arrive dans la fenêtre de conversation · Maj+Entrée : nouvelle ligne</span>
        </div>
        {taskError ? (
          <div className="ap-chat-error" style={{ marginTop: 8 }}>
            {taskError}{" "}
            <Link href="/settings#llm">Ouvrir les paramètres du modèle</Link>
          </div>
        ) : null}
        {!llm.apiKey ? (
          <div className="ap-chat-note" style={{ marginTop: 8 }}>
            Renseignez la clé API du modèle dans{" "}
            <Link href="/settings#llm">les paramètres du cabinet</Link> pour que {def.name} réponde.
          </div>
        ) : null}
      </div>

      {/* Conversation : ouvre la fenêtre dédiée à côté du panneau */}
      <div className="ap-section">
        <div className="ap-section-title">Conversation avec {def.name}</div>
        <div className="conv-card">
          <div className="conv-info">
            <div className="conv-title">
              {thread.length > 0
                ? `${chatMsgCount} message${chatMsgCount > 1 ? "s" : ""} échangé${chatMsgCount > 1 ? "s" : ""}`
                : "Aucune conversation"}
            </div>
            <div className="conv-sub">{conversationPreview}</div>
          </div>
          <button className="conv-open" onClick={() => openChat(def.id)}>
            {thread.length > 0 ? "Reprendre" : "Discuter"}
          </button>
        </div>
        <div className="conv-hint">
          Une seule conversation par agent : missions et échanges s&apos;y
          retrouvent, l&apos;historique est conservé même après fermeture ou
          rechargement de la page.
        </div>
      </div>

      <details className="ap-details">
        <summary>Espace agent — connexions</summary>
        <div className="ap-space">
          <div className="ap-space-row">
            <span className="ap-space-k">Voix</span>
            {(() => {
              const v = agentVoice(elevenlabs, def.id);
              return v.enabled ? (
                <span className="ap-tag">
                  {v.voiceName || v.voiceId || "Voix ElevenLabs"}
                </span>
              ) : (
                <span className="ap-tag ap-tag-off">Voix non active</span>
              );
            })()}
            {(() => {
              const v = agentVoice(elevenlabs, def.id);
              return v.agentId ? (
                <span className="ap-tag" title={v.agentId}>
                  Agent vocal {v.agentId.length > 10 ? `${v.agentId.slice(0, 10)}…` : v.agentId}
                </span>
              ) : null;
            })()}
          </div>
          <div className="ap-space-row" style={{ marginTop: 8 }}>
            <span className="ap-space-k">MCP</span>
            {agentMcpServers(mcpServers, def.id).length > 0 ? (
              agentMcpServers(mcpServers, def.id).map((m) => (
                <span key={m.id} className="ap-tag">
                  {m.name}
                </span>
              ))
            ) : (
              <span className="ap-tag ap-tag-off">Aucun serveur connecté</span>
            )}
          </div>
          <div className="ap-space-row" style={{ marginTop: 8 }}>
            <span className="ap-space-k">Apps</span>
            {agentApps(externalApps, def.id).length > 0 ? (
              <span className="ap-apps">
                {agentApps(externalApps, def.id).map((a) => (
                  <a key={a.id} className="ap-app" href={a.url} target="_blank" rel="noreferrer">
                    <i style={{ background: a.color }} />
                    {a.name} ↗
                  </a>
                ))}
              </span>
            ) : (
              <span className="ap-tag ap-tag-off">Aucune application</span>
            )}
          </div>
          <div style={{ marginTop: 10 }}>
            <Link className="ap-space-link" href="/settings#voix">
              Configurer la voix et les connexions →
            </Link>
          </div>
        </div>
      </details>

      <details className="ap-details">
        <summary>Prompt système — mission de l&apos;agent</summary>
        <div className="ap-prompt">{def.systemPrompt}</div>
      </details>

      <div className="ap-section">
        <div className="ap-section-title">Mission en cours</div>
        <div className="task-box">
          <div className="task-label">
            {a.currentTask ? a.currentTask.label : "Aucune tâche — en attente"}
          </div>
          <div className="task-bar">
            <i
              style={{
                width: `${a.currentTask ? a.currentTask.progress : 0}%`,
                background: `linear-gradient(90deg, ${def.color}, #9fd0ff)`,
              }}
            />
          </div>
          <div className="task-meta">
            <span>{a.currentTask ? `${Math.floor(a.currentTask.progress)} % — rédaction en cours` : "—"}</span>
            <span>{a.queue.length > 0 ? `${a.queue.length} en file d'attente` : "file vide"}</span>
          </div>
          {a.currentTask ? (
            <div className="task-note">
              <span className="dot pulse" style={{ background: def.color }} />
              {def.name} rédige le livrable avec le modèle — il sera versé ci-dessous dès qu&apos;il est prêt.
            </div>
          ) : null}
        </div>
      </div>

      <Deliverables def={def} />

      <div className="ap-section">
        <div className="ap-section-title">Indicateurs</div>
        <div className="kpis">
          {a.kpis.map((k) => (
            <div key={k.key} className="kpi">
              <div className="kpi-value">
                {k.value >= 1000 ? Math.round(k.value / 100) / 10 + "k" : Math.round(k.value)}
                {k.unit && <small> {k.unit}</small>}
              </div>
              <div className="kpi-label">{k.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="ap-section">
        <div className="ap-section-title">Journal d&apos;activité</div>
        <div className="log">
          {a.log.slice(0, 6).map((l) => (
            <div key={l.id} className="log-row">
              <span className="log-time">{l.time}</span>
              <span>{l.text}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="ap-actions">
        {a.status === "paused" ? (
          <button className="ap-btn" onClick={() => resumeAgent(def.id)}>
            Reprendre l&apos;agent
          </button>
        ) : (
          <button className="ap-btn ghost" onClick={() => pauseAgent(def.id)}>
            Mettre en pause
          </button>
        )}
        <Link className="ap-btn ghost" href="/settings#agents">
          Modifier l&apos;agent
        </Link>
      </div>
    </div>
  );
}

/* ---------- Barre du bas ---------- */
function BottomBar() {
  const viewMode = useOffice((s) => s.viewMode);
  const setViewMode = useOffice((s) => s.setViewMode);
  const speed = useOffice((s) => s.speed);
  const setSpeed = useOffice((s) => s.setSpeed);
  const requestOverview = useOffice((s) => s.requestOverview);
  const introDone = useOffice((s) => s.introDone);

  return (
    <div className="hud-bottom">
      <div className="help glass">
        {viewMode === "orbit" ? (
          <div>
            <b>Orbite</b> : glisser pour tourner · molette : zoom · <kbd>clic</kbd> sur un agent pour le détailler
          </div>
        ) : (
          <div>
            <b>Visite</b> : <kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> / <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> marcher · <kbd>Maj</kbd> courir · <kbd>Échap</kbd> souris libre · <kbd>V</kbd> orbite
          </div>
        )}
      </div>
      <div className="controls">
        <div className="ctrl-row">
          <span className="ctrl-label">Vitesse</span>
          {([1, 2, 4] as const).map((s) => (
            <button
              key={s}
              className={`chip ${speed === s ? "on" : ""}`}
              onClick={() => setSpeed(s)}
            >
              ×{s}
            </button>
          ))}
        </div>
        <div className="ctrl-row">
          <button className="chip" onClick={requestOverview} disabled={!introDone}>
            Vue d&apos;ensemble
          </button>
          <button
            className={`chip ${viewMode === "walk" ? "on" : ""}`}
            onClick={() => setViewMode(viewMode === "orbit" ? "walk" : "orbit")}
          >
            {viewMode === "orbit" ? "Mode visite" : "Mode orbite"} <span style={{ opacity: 0.7 }}>V</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Écran d'introduction ---------- */
function Intro() {
  const introDone = useOffice((s) => s.introDone);
  const enterOffice = useOffice((s) => s.enterOffice);
  const defs = useAgents((s) => s.defs);
  const [hiding, setHiding] = useState(false);
  const [gone, setGone] = useState(false);

  const enter = () => {
    setHiding(true);
    enterOffice();
    setTimeout(() => setGone(true), 750);
  };

  if (gone) return null;

  return (
    <div className={`intro ${hiding ? "hiding" : ""}`}>
      {/* Accès aux paramètres toujours disponible, même avant d'entrer */}
      <Link
        href="/settings"
        className="intro-settings glass"
        aria-label="Paramètres du cabinet"
        title="Paramètres du cabinet"
      >
        <SettingsGear />
      </Link>
      <div className="intro-card">
        <div className="intro-kicker">INTELELAB CONSEIL</div>
        <h1 className="intro-title">Votre cabinet d&apos;expertise comptable, en 3D</h1>
        <p className="intro-sub">
          {defs.length > 0
            ? `${defs.length} agents IA animent ce cabinet d'expertise comptable agréé : comptabilité, paie & social, juridique, audit, pilotage, accueil. Marchez dans les locaux, consultez leurs espaces de travail et envoyez-leur des tâches.`
            : "Aucun agent pour l'instant. Ouvrez les paramètres du cabinet pour créer votre première recrue."}
        </p>
        {defs.length > 0 ? (
          <div className="intro-agents">
            {defs.map((d) => (
              <span key={d.id} className="ia-chip">
                <span className="dot" style={{ background: d.color }} />
                {d.name} · {d.domain}
              </span>
            ))}
          </div>
        ) : null}
        {defs.length === 0 ? (
          <Link className="intro-btn" href="/settings#agents">
            Créer un agent
          </Link>
        ) : (
          <button className="intro-btn" onClick={enter}>
            Entrer dans le cabinet
          </button>
        )}
        <div className="intro-note">
          Souris pour orbiter · molette pour zoomer · clic sur un agent pour voir
          son poste · touche V pour visiter à pied
        </div>
      </div>
    </div>
  );
}

/* ---------- HUD principal ---------- */
export default function HUD() {
  const agents = useOffice((s) => s.agents);
  const viewMode = useOffice((s) => s.viewMode);
  const walkLocked = useOffice((s) => s.walkLocked);
  const defs = useAgents((s) => s.defs);
  const g = selectGlobals(agents);

  useEffect(() => {
    hydrateSettings();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (e.code === "KeyV") {
        const s = useOffice.getState();
        s.setViewMode(s.viewMode === "orbit" ? "walk" : "orbit");
      }
      if (e.code === "Escape") {
        const chat = useChat.getState();
        if (chat.openId) {
          chat.closeChat();
          return;
        }
        const s = useOffice.getState();
        if (s.viewMode === "orbit" && s.selectedId) s.selectAgent(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={`hud ${viewMode === "walk" ? "walking" : ""} ${walkLocked ? "locked" : ""}`}>
      <div className="hud-top">
        <div className="hud-brand-row">
          <div className="brand glass">
            <div className="brand-logo" />
            <div>
              <div className="brand-name">InteleLab Conseil</div>
              <div className="brand-sub">Intelligence Artificielle pour la Finance Moderne</div>
            </div>
            <Clock />
          </div>
          <Link href="/settings" className="settings-link glass" aria-label="Paramètres du cabinet" title="Paramètres">
            <SettingsGear />
          </Link>
        </div>
        <div className="stats">
          <div className="stat glass">
            <div className="stat-value">{g.tasksDone}</div>
            <div className="stat-label">Tâches terminées</div>
          </div>
          <div className="stat glass">
            <div className="stat-value">{g.active}<small>/ {defs.length}</small></div>
            <div className="stat-label">Agents actifs</div>
          </div>
          <div className="stat glass">
            <div className="stat-value">{g.leads}</div>
            <div className="stat-label">Nouveaux dossiers</div>
          </div>
          <div className="stat glass">
            <div className="stat-value">{Math.round(g.revenue).toLocaleString("fr-FR")}<small>€</small></div>
            <div className="stat-label">Honoraires facturés</div>
          </div>
        </div>
      </div>

      <AgentList />
      <AgentPanel />
      <ChatWindow />
      <Toasts />
      <BottomBar />
      <div className="crosshair" />
      <div className="walk-hint glass">Cliquez pour prendre le contrôle · ZQSD / WASD pour marcher</div>

      <Intro />
    </div>
  );
}
