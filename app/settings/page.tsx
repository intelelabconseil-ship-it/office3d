"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link, { useLinkStatus } from "next/link";
import { AGENT_COLORS, freeSlot, slugify, type AgentDef, type KpiDef } from "@/lib/agents";
import {
  hydrateAgents,
  purgeAgentReferences,
  useAgents,
  type AgentDraft,
} from "@/lib/agentStore";
import {
  LLM_PROVIDERS,
  hydrateSettings,
  providerMeta,
  useSettings,
  type ExternalApp,
  type LlmProvider,
  type McpServer,
} from "@/lib/settings";
import { mcpDisconnect, mcpListTools, mcpSessionInfo } from "@/lib/mcpClient";

type Tab = "agents" | "llm" | "voix" | "mcp" | "apps";

const TABS: { id: Tab; label: string; sub: string }[] = [
  { id: "agents", label: "Agents du cabinet", sub: "Créer · Modifier · Supprimer" },
  { id: "llm", label: "Modèle LLM", sub: "OpenRouter · DeepSeek · Claude · OpenAI" },
  { id: "voix", label: "Voix", sub: "Agents vocaux ElevenLabs" },
  { id: "mcp", label: "Connexions MCP", sub: "Serveurs et accès par agent" },
  { id: "apps", label: "Applications externes", sub: "Liens d'accès par agent" },
];

const APP_COLORS = ["#10B981", "#EC4899", "#8B5CF6", "#F59E0B", "#2563EB", "#0EA5E9"];

/* ------------------------------------------------------------------ */
/*  Petits composants                                                  */
/* ------------------------------------------------------------------ */

function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`st-toggle ${checked ? "on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="st-field">
      <span className="st-label">{label}</span>
      {children}
      {hint ? <span className="st-hint">{hint}</span> : null}
    </label>
  );
}

function SecretInput({
  value,
  onChange,
  placeholder,
  autoComplete = "off",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  autoComplete?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <span className="st-secret">
      <input
        className="st-input"
        type={show ? "text" : "password"}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" className="st-secret-btn" onClick={() => setShow(!show)}>
        {show ? "Masquer" : "Afficher"}
      </button>
    </span>
  );
}

function TestResult({ state }: { state: { ok: boolean; warn?: boolean; msg: ReactNode } | null }) {
  if (!state) return null;
  const cls = state.warn ? "warn" : state.ok ? "ok" : "err";
  return <div className={`st-test ${cls}`}>{state.msg}</div>;
}

/* ------------------------------------------------------------------ */
/*  Section : agents du cabinet (créer / modifier / supprimer)         */
/* ------------------------------------------------------------------ */

type Orientation = "gauche" | "droite" | "entree";

const ORIENT_ROT: Record<Orientation, number> = {
  gauche: Math.PI / 2,
  droite: -Math.PI / 2,
  entree: 0,
};

function orientFromRot(rotY: number): Orientation {
  if (Math.abs(Math.abs(rotY) - Math.PI / 2) < 0.2) {
    return rotY > 0 ? "gauche" : "droite";
  }
  return "entree";
}

interface KpiForm {
  key: string;
  label: string;
  unit: string;
  increment: string;
  counter: "" | "revenue" | "leads";
}

const emptyKpi = (): KpiForm => ({
  key: "",
  label: "",
  unit: "",
  increment: "1",
  counter: "",
});

function promptTemplate(role: string, domain: string): string {
  const r = role.trim() || "Collaborateur";
  const p = domain.trim() || "général";
  return [
    "RÔLE",
    `${r} du cabinet INTELELAB CONSEIL. Tu interviens sur le pôle ${p} auprès des clients TPE/PME.`,
    "",
    "COMPÉTENCES",
    "- …",
    "",
    "TÂCHES ASSURÉES",
    "- …",
    "",
    "RÈGLES DE TRAVAIL",
    "- …",
  ].join("\n");
}

function AgentsSection() {
  const defs = useAgents((s) => s.defs);
  const addAgent = useAgents((s) => s.addAgent);
  const updateAgent = useAgents((s) => s.updateAgent);
  const removeAgent = useAgents((s) => s.removeAgent);
  const resetAgents = useAgents((s) => s.resetAgents);

  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [domain, setDomain] = useState("");
  const [color, setColor] = useState(AGENT_COLORS[6]);
  const [description, setDescription] = useState("");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [placeMode, setPlaceMode] = useState<"auto" | "keep" | "manual">("auto");
  const [posX, setPosX] = useState("0");
  const [posZ, setPosZ] = useState("0");
  const [orient, setOrient] = useState<Orientation>("gauche");
  const [kpis, setKpis] = useState<KpiForm[]>([emptyKpi(), emptyKpi(), emptyKpi()]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const editing = defs.find((d) => d.id === editingId) ?? null;
  const nextSlot = freeSlot(defs);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(id);
  }, [notice]);

  const resetForm = () => {
    setName("");
    setRole("");
    setDomain("");
    setColor(AGENT_COLORS[6]);
    setDescription("");
    setSystemPrompt("");
    setPlaceMode("auto");
    setPosX("0");
    setPosZ("0");
    setOrient("gauche");
    setKpis([emptyKpi(), emptyKpi(), emptyKpi()]);
    setEditingId(null);
    setError("");
  };

  const startEdit = (def: AgentDef) => {
    setEditingId(def.id);
    setName(def.name);
    setRole(def.role);
    setDomain(def.domain);
    setColor(def.color);
    setDescription(def.description);
    setSystemPrompt(def.systemPrompt);
    setPlaceMode("keep");
    setPosX(String(Math.round(def.position[0] * 10) / 10));
    setPosZ(String(Math.round(def.position[2] * 10) / 10));
    setOrient(orientFromRot(def.rotationY));
    const rows: KpiForm[] = def.kpis.map((k) => ({
      key: k.key,
      label: k.label,
      unit: k.unit,
      increment: String(k.increment),
      counter: (k.revenue ? "revenue" : k.leads ? "leads" : "") as KpiForm["counter"],
    }));
    while (rows.length < 3) rows.push(emptyKpi());
    setKpis(rows.slice(0, 3));
    setError("");
    setNotice("");
  };

  const setKpi = (i: number, patch: Partial<KpiForm>) =>
    setKpis((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const submit = () => {
    if (!name.trim()) {
      setError("Le nom de l'agent est obligatoire.");
      return;
    }
    if (!role.trim()) {
      setError("Le rôle de l'agent est obligatoire.");
      return;
    }
    if (!systemPrompt.trim()) {
      setError("Le prompt système est obligatoire — il définit les compétences et les tâches de l'agent.");
      return;
    }

    let position: [number, number, number];
    let rotationY: number;

    if (placeMode === "keep" && editing) {
      position = [...editing.position] as [number, number, number];
      rotationY = editing.rotationY;
    } else if (placeMode === "manual") {
      const x = Math.min(12, Math.max(-12, Number(posX) || 0));
      const z = Math.min(7.9, Math.max(-8.3, Number(posZ) || 0));
      position = [Math.round(x * 10) / 10, 0, Math.round(z * 10) / 10];
      rotationY = ORIENT_ROT[orient];
    } else {
      if (!nextSlot) {
        setError("Tous les postes prédéfinis sont occupés — choisissez une position personnalisée.");
        return;
      }
      position = [nextSlot.x, 0, nextSlot.z];
      rotationY = nextSlot.rotY;
    }

    const cleanKpis: KpiDef[] = kpis
      .filter((k) => k.label.trim())
      .map((k, i) => ({
        key: k.key || `${slugify(k.label)}-${i}`,
        label: k.label.trim(),
        unit: k.unit.trim(),
        value: 0,
        increment: Math.max(0, Number(k.increment) || 0),
        ...(k.counter === "revenue" ? { revenue: true } : {}),
        ...(k.counter === "leads" ? { leads: true } : {}),
      }));

    const draft: AgentDraft = {
      name: name.trim(),
      role: role.trim(),
      domain: domain.trim() || role.trim(),
      color,
      description: description.trim(),
      systemPrompt: systemPrompt.trim(),
      position,
      rotationY,
      kpis: cleanKpis,
    };

    if (editingId) {
      updateAgent(editingId, draft);
      setNotice(`Agent « ${draft.name} » mis à jour.`);
    } else {
      addAgent(draft);
      setNotice(`Agent « ${draft.name} » créé — il apparaît dans le bureau 3D.`);
    }
    resetForm();
  };

  const onDelete = (def: AgentDef) => {
    if (
      !window.confirm(
        `Supprimer « ${def.name} » (${def.role}) ? Son poste disparaît du cabinet et ses connexions (voix, MCP, applications) sont retirées.`
      )
    ) {
      return;
    }
    removeAgent(def.id);
    purgeAgentReferences(def.id);
    if (editingId === def.id) resetForm();
    setNotice(`Agent « ${def.name} » supprimé du cabinet.`);
  };

  const onResetTeam = () => {
    if (
      !window.confirm(
        "Restaurer l'équipe par défaut du cabinet ? Les agents créés ou modifiés seront remplacés."
      )
    ) {
      return;
    }
    resetAgents();
    resetForm();
    setNotice("Équipe par défaut restaurée.");
  };

  return (
    <div className="st-panel glass">
      <div className="st-section">
        <div className="st-row-between">
          <div>
            <h2 className="st-h2">Équipe du cabinet</h2>
            <p className="st-p">
              Créez, modifiez ou supprimez les agents d&apos;INTELELAB CONSEIL :
              nom, rôle, pôle, couleur, prompt système, poste dans le bureau 3D et
              indicateurs. L&apos;équipe est enregistrée dans ce navigateur et le
              bureau 3D se met à jour immédiatement.
            </p>
          </div>
          <button className="st-btn ghost" onClick={onResetTeam}>
            Équipe par défaut
          </button>
        </div>
      </div>

      <div className="st-section">
        <h3 className="st-h3">
          {editingId ? `Modifier « ${editing?.name ?? "l'agent"} »` : "Nouvel agent"}
        </h3>
        <div className="st-form-card">
          <div className="st-grid2">
            <Field label="Nom" hint="Prénom affiché sur le poste et dans les discussions.">
              <input
                className="st-input"
                value={name}
                placeholder="Ex : Marc"
                onChange={(e) => setName(e.target.value)}
                maxLength={24}
              />
            </Field>
            <Field label="Rôle" hint="Ex : Fiscaliste, Collaborateur comptable…">
              <input
                className="st-input"
                value={role}
                placeholder="Ex : Fiscaliste"
                onChange={(e) => setRole(e.target.value)}
                maxLength={40}
              />
            </Field>
            <Field label="Pôle / domaine" hint="Libellé court affiché sur la plaque du poste.">
              <input
                className="st-input"
                value={domain}
                placeholder="Ex : Fiscalité"
                onChange={(e) => setDomain(e.target.value)}
                maxLength={24}
              />
            </Field>
            <Field label="Couleur">
              <div className="st-colors">
                {AGENT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Couleur ${c}`}
                    className={`st-color ${color === c ? "on" : ""}`}
                    style={{ background: c }}
                    onClick={() => setColor(c)}
                  />
                ))}
              </div>
            </Field>
          </div>

          <div style={{ marginTop: 14 }}>
            <Field label="Description (fiche de l'agent)">
              <input
                className="st-input"
                value={description}
                placeholder="Une à deux phrases de présentation"
                maxLength={160}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
          </div>

          <div style={{ marginTop: 14 }}>
            <Field
              label="Prompt système — compétences et tâches"
              hint="Pilote les réponses de l'agent dans la discussion (modèle LLM) et la création de l'agent vocal ElevenLabs."
            >
              <textarea
                className="st-textarea"
                value={systemPrompt}
                placeholder="RÔLE… COMPÉTENCES… TÂCHES ASSURÉES… RÈGLES DE TRAVAIL…"
                onChange={(e) => setSystemPrompt(e.target.value)}
                spellCheck={false}
              />
            </Field>
            <div className="st-actions">
              <button
                className="st-btn"
                onClick={() =>
                  setSystemPrompt(promptTemplate(role, domain))
                }
              >
                Insérer un modèle de prompt
              </button>
            </div>
          </div>

          <div className="st-grid2">
            <Field
              label="Poste dans le cabinet"
              hint={
                placeMode === "auto"
                  ? nextSlot
                    ? `Prochain poste libre : ${nextSlot.label}`
                    : "Aucun poste libre — passez en position personnalisée."
                  : undefined
              }
            >
              <select
                className="st-select"
                value={placeMode}
                onChange={(e) => setPlaceMode(e.target.value as "auto" | "keep" | "manual")}
              >
                {editingId ? <option value="keep">Conserver le poste actuel</option> : null}
                <option value="auto">Premier poste libre</option>
                <option value="manual">Position personnalisée</option>
              </select>
            </Field>
            {placeMode === "keep" && editing ? (
              <Field label="Poste actuel">
                <div className="st-inline" style={{ height: 38 }}>
                  <span className="st-muted">
                    x {editing.position[0]} · z {editing.position[2]}
                  </span>
                </div>
              </Field>
            ) : null}
            {placeMode === "manual" ? (
              <>
                <Field label="Orientation">
                  <select
                    className="st-select"
                    value={orient}
                    onChange={(e) => setOrient(e.target.value as Orientation)}
                  >
                    <option value="gauche">Rangée gauche — tourné vers l&apos;allée</option>
                    <option value="droite">Rangée droite — tourné vers l&apos;allée</option>
                    <option value="entree">Face à l&apos;entrée (fond du cabinet)</option>
                  </select>
                </Field>
                <Field label="Position X" hint="De -12 (mur gauche) à 12 (mur droit).">
                  <input
                    className="st-input"
                    type="number"
                    step="0.1"
                    value={posX}
                    onChange={(e) => setPosX(e.target.value)}
                  />
                </Field>
                <Field label="Position Z" hint="De -8,3 (fond) à 7,9 (entrée).">
                  <input
                    className="st-input"
                    type="number"
                    step="0.1"
                    value={posZ}
                    onChange={(e) => setPosZ(e.target.value)}
                  />
                </Field>
              </>
            ) : null}
          </div>

          <div style={{ marginTop: 14 }}>
            <Field
              label="Indicateurs de l'agent"
              hint="Comptés à chaque tâche terminée. Laissez un libellé vide pour ne pas créer l'indicateur."
            >
              <div className="st-kpi-list">
                {kpis.map((k, i) => (
                  <div className="st-kpi-row" key={i}>
                    <input
                      className="st-input"
                      value={k.label}
                      placeholder={`Indicateur ${i + 1}`}
                      onChange={(e) => setKpi(i, { label: e.target.value })}
                      maxLength={28}
                    />
                    <input
                      className="st-input"
                      value={k.unit}
                      placeholder="Unité (€, %…)"
                      onChange={(e) => setKpi(i, { unit: e.target.value })}
                      maxLength={8}
                    />
                    <input
                      className="st-input"
                      type="number"
                      min={0}
                      step="0.5"
                      value={k.increment}
                      title="Pas à chaque tâche terminée"
                      onChange={(e) => setKpi(i, { increment: e.target.value })}
                    />
                    <select
                      className="st-select"
                      value={k.counter}
                      title="Compteur global alimenté"
                      onChange={(e) =>
                        setKpi(i, { counter: e.target.value as KpiForm["counter"] })
                      }
                    >
                      <option value="">Sans compteur</option>
                      <option value="revenue">Honoraires facturés</option>
                      <option value="leads">Nouveaux dossiers</option>
                    </select>
                  </div>
                ))}
              </div>
            </Field>
          </div>

          <div className="st-actions">
            <button className="st-btn primary" onClick={submit}>
              {editingId ? "Enregistrer les modifications" : "Créer l'agent"}
            </button>
            {editingId ? (
              <button className="st-btn ghost" onClick={resetForm}>
                Annuler
              </button>
            ) : null}
            {error ? <span className="st-error">{error}</span> : null}
          </div>
        </div>
        {notice ? <div className="st-test ok">{notice}</div> : null}
      </div>

      <div className="st-section">
        <h3 className="st-h3">Agents du cabinet ({defs.length})</h3>
        {defs.length === 0 ? (
          <div className="st-empty">
            Aucun agent dans le cabinet. Créez une première recrue ci-dessus ou
            restaurez l&apos;équipe par défaut.
          </div>
        ) : (
          <div className="st-list">
            {defs.map((def) => (
              <div className="st-mcp-card" key={def.id}>
                <div className="st-mcp-head">
                  <div className="st-app-title">
                    <span className="st-app-icon" style={{ background: def.color }}>
                      {def.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <div className="st-mcp-name">
                        {def.name}
                        <span className="st-badge">{def.domain}</span>
                      </div>
                      <div className="st-agent-role">{def.role}</div>
                      <div className="st-mcp-url">
                        poste : x {def.position[0]} · z {def.position[2]} · {def.kpis.length}{" "}
                        indicateur{def.kpis.length > 1 ? "s" : ""}
                      </div>
                      {def.description ? (
                        <div className="st-app-desc">{def.description}</div>
                      ) : null}
                    </div>
                  </div>
                  <div className="st-mcp-actions">
                    <button className="st-btn ghost" onClick={() => startEdit(def)}>
                      Modifier
                    </button>
                    <button
                      className="st-icon-btn"
                      aria-label={`Supprimer ${def.name}`}
                      onClick={() => onDelete(def)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Section : modèle LLM                                               */
/* ------------------------------------------------------------------ */

/* Format de clé attendu selon le fournisseur — aide à repérer une clé
   collée du mauvais service (ex. une clé OpenAI sur OpenRouter). */
const KEY_HINTS: Record<LlmProvider, { hint: string; placeholder: string }> = {
  openrouter: {
    hint: "Clé OpenRouter : commence par sk-or- — créez-la sur openrouter.ai/keys. Une clé sk-… (OpenAI) y sera refusée.",
    placeholder: "sk-or-…",
  },
  deepseek: {
    hint: "Clé DeepSeek : commence par sk- — créée sur platform.deepseek.com.",
    placeholder: "sk-…",
  },
  claude: {
    hint: "Clé Anthropic : commence par sk-ant- — créée sur console.anthropic.com.",
    placeholder: "sk-ant-…",
  },
  openai: {
    hint: "Clé OpenAI : commence par sk- — créée sur platform.openai.com.",
    placeholder: "sk-…",
  },
};

/* Modèle du catalogue du fournisseur (identifiant + libellé commercial) */
interface CatalogModel {
  id: string;
  name?: string;
}

function LlmSection() {
  const llm = useSettings((s) => s.llm);
  const setLlm = useSettings((s) => s.setLlm);
  const [test, setTest] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);
  /* Saisie manuelle d'un identifiant de modèle hors liste */
  const [customModelMode, setCustomModelMode] = useState(false);
  /* Catalogue complet chargé depuis l'API du fournisseur */
  const [catalog, setCatalog] = useState<CatalogModel[]>([]);
  const [catLoading, setCatLoading] = useState(false);
  const [catMsg, setCatMsg] = useState("");

  const providerModels = providerMeta(llm.provider).models;

  /* Interroge le fournisseur (GET /models) pour obtenir TOUT ses modèles,
     pas seulement une liste figée : la liste déroulante reflète le
     catalogue réel, exactement comme sur le site du fournisseur. */
  const loadCatalog = useCallback(
    async (manual: boolean) => {
      if (llm.provider !== "openrouter" && !llm.apiKey.trim()) {
        setCatalog([]);
        setCatMsg(manual ? "Saisissez d'abord la clé API, puis rechargez la liste." : "");
        return;
      }
      setCatLoading(true);
      if (manual) setCatMsg("");
      try {
        const res = await fetch("/api/llm/models", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            provider: llm.provider,
            apiKey: llm.apiKey,
            baseUrl: llm.baseUrl,
          }),
        });
        const json = await res.json();
        if (json.ok) {
          setCatalog(Array.isArray(json.models) ? json.models : []);
          setCatMsg(
            `${json.models?.length ?? 0} modèles chargés depuis ${llm.baseUrl.replace(/^https?:\/\//, "")}.`
          );
        } else {
          setCatalog([]);
          setCatMsg(`Liste intégrée (${providerModels.length} modèles) — ${json.error}`);
        }
      } catch {
        setCatalog([]);
        setCatMsg("Impossible de joindre le fournisseur — liste intégrée utilisée.");
      } finally {
        setCatLoading(false);
      }
    },
    [llm.provider, llm.apiKey, llm.baseUrl, providerModels.length]
  );

  /* Chargement automatique à l'ouverture de la page et à chaque changement
     de fournisseur ou d'URL de base. */
  useEffect(() => {
    setCatalog([]);
    setCatMsg("");
    loadCatalog(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llm.provider, llm.baseUrl]);

  /* Liste affichée : catalogue complet si chargé, sinon liste intégrée.
     Le modèle courant reste toujours sélectionnable, même absent du catalogue. */
  const modelOptions = useMemo<CatalogModel[]>(() => {
    const map = new Map<string, string | undefined>();
    if (catalog.length > 0) {
      for (const m of catalog) map.set(m.id, m.name);
    } else {
      for (const id of providerModels) map.set(id, undefined);
    }
    if (llm.model && !map.has(llm.model)) map.set(llm.model, undefined);
    return Array.from(map, ([id, name]) => ({ id, name }));
  }, [catalog, providerModels, llm.model]);

  const modelIsKnown = modelOptions.some((m) => m.id === llm.model);
  const showCustomModel = customModelMode || !modelIsKnown;

  const chooseProvider = (id: LlmProvider) => {
    const meta = providerMeta(id);
    const baseUrlIsDefault = LLM_PROVIDERS.some((p) => p.baseUrl === llm.baseUrl);
    /* Le modèle suit toujours le fournisseur : on applique son modèle par
       défaut (valide chez lui) pour éviter un identifiant orphelin. */
    setLlm({
      provider: id,
      ...(baseUrlIsDefault ? { baseUrl: meta.baseUrl } : {}),
      model: meta.models[0],
    });
    setCustomModelMode(false);
    setTest(null);
  };

  const runTest = async () => {
    if (!llm.model.trim()) {
      setTest({
        ok: false,
        msg: "Le champ Modèle est vide : choisissez-en un dans la liste avant de tester.",
      });
      return;
    }
    setTesting(true);
    setTest(null);
    const testModel = async (model: string) => {
      const res = await fetch("/api/llm/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...llm, model }),
      });
      return res.json();
    };
    try {
      const json = await testModel(llm.model);
      /* Modèle refusé pour la région du serveur : on essaie les autres
         modèles de la liste et on bascule sur le premier qui répond —
         le problème est réglé une bonne fois. */
      if (!json.ok && /region/i.test(String(json.error))) {
        const others = providerMeta(llm.provider).models.filter(
          (m) => m !== llm.model
        );
        for (const m of others) {
          const retry = await testModel(m);
          if (retry.ok) {
            setLlm({ model: m });
            setTest({
              ok: true,
              msg: `${llm.model} est indisponible depuis la région du serveur. Bascule automatique sur ${m}, qui répond correctement — le modèle actif a été mis à jour.`,
            });
            return;
          }
        }
      }
      setTest(
        json.ok
          ? { ok: true, msg: `Connexion réussie — ${json.model} a répondu.` }
          : { ok: false, msg: json.error ?? "Échec de la connexion." }
      );
    } catch {
      setTest({ ok: false, msg: "Impossible de joindre le serveur de test." });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="st-panel glass">
      <div className="st-section">
        <h2 className="st-h2">Fournisseur du modèle</h2>
        <p className="st-p">
          Ce modèle alimente les réponses de tous les agents du cabinet. La clé API est
          enregistrée uniquement dans ce navigateur et n&apos;est jamais envoyée à un
          tiers autre que le fournisseur choisi.
        </p>
        <div className="st-provider-grid">
          {LLM_PROVIDERS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`st-provider ${llm.provider === p.id ? "on" : ""}`}
              onClick={() => chooseProvider(p.id)}
            >
              <span className="st-provider-name">{p.label}</span>
              <span className="st-provider-hint">{p.hint}</span>
              <span className="st-provider-url">{p.baseUrl}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="st-section">
        <h3 className="st-h3">Identifiants et modèle</h3>
        <div className="st-grid2">
          <Field label="Clé API" hint={KEY_HINTS[llm.provider].hint}>
            <SecretInput
              value={llm.apiKey}
              onChange={(v) => setLlm({ apiKey: v })}
              placeholder={KEY_HINTS[llm.provider].placeholder}
            />
          </Field>
          <Field label="URL de base (base URL)">
            <input
              className="st-input"
              value={llm.baseUrl}
              spellCheck={false}
              onChange={(e) => setLlm({ baseUrl: e.target.value })}
            />
          </Field>
          <Field
            label="Modèle"
            hint={
              catMsg ||
              "Catalogue complet du fournisseur — « Autre » permet de saisir un identifiant exact."
            }
          >
            <div className="st-model-row">
              <select
                className="st-input"
                value={showCustomModel ? "__custom__" : llm.model}
                onChange={(e) => {
                  if (e.target.value === "__custom__") {
                    /* passage en saisie manuelle : on vide le modèle */
                    setCustomModelMode(true);
                    setLlm({ model: "" });
                  } else {
                    setCustomModelMode(false);
                    setLlm({ model: e.target.value });
                  }
                }}
              >
                {modelOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name ? `${m.id} — ${m.name}` : m.id}
                  </option>
                ))}
                <option value="__custom__">Autre (saisie manuelle)…</option>
              </select>
              <button
                type="button"
                className="st-btn ghost"
                onClick={(e) => {
                  e.stopPropagation();
                  loadCatalog(true);
                }}
                disabled={catLoading}
                title="Recharger la liste complète des modèles depuis le fournisseur"
              >
                {catLoading ? "Chargement…" : "Actualiser"}
              </button>
            </div>
            {showCustomModel && (
              <input
                className="st-input"
                value={llm.model}
                spellCheck={false}
                placeholder="identifiant exact du modèle, ex. vendor/model-name"
                onChange={(e) => setLlm({ model: e.target.value })}
                style={{ marginTop: 8 }}
              />
            )}
          </Field>
          <Field label="Température" hint={`Valeur actuelle : ${llm.temperature.toFixed(1)} — plus bas = plus rigoureux.`}>
            <input
              className="st-range"
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={llm.temperature}
              onChange={(e) => setLlm({ temperature: Number(e.target.value) })}
            />
          </Field>
          <Field label="Tokens max par réponse">
            <input
              className="st-input"
              type="number"
              min={128}
              max={8192}
              step={128}
              value={llm.maxTokens}
              onChange={(e) => setLlm({ maxTokens: Math.max(128, Number(e.target.value) || 128) })}
            />
          </Field>
        </div>

        <div className="st-actions">
          <button className="st-btn primary" onClick={runTest} disabled={testing || !llm.apiKey}>
            {testing ? "Test en cours…" : "Tester la connexion"}
          </button>
          <span className="st-muted">
            Modèle actif : <b>{llm.model || "—"}</b>
          </span>
        </div>
        <TestResult state={test} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Section : voix ElevenLabs                                          */
/* ------------------------------------------------------------------ */

interface Voice {
  voiceId: string;
  name: string;
  category: string;
}

function VoiceSection() {
  const defs = useAgents((s) => s.defs);
  const elevenlabs = useSettings((s) => s.elevenlabs);
  const setElevenLabs = useSettings((s) => s.setElevenLabs);
  const setAgentVoice = useSettings((s) => s.setAgentVoice);

  const [voices, setVoices] = useState<Voice[]>([]);
  const [voicesMsg, setVoicesMsg] = useState("");
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState<Record<string, { ok: boolean; text: string }>>({});

  const loadVoices = async () => {
    if (!elevenlabs.apiKey) {
      setVoicesMsg("Renseignez d'abord la clé API ElevenLabs.");
      return;
    }
    setLoadingVoices(true);
    setVoicesMsg("");
    try {
      const res = await fetch("/api/elevenlabs/voices", {
        headers: { "xi-api-key": elevenlabs.apiKey },
      });
      const json = await res.json();
      if (!json.ok) {
        setVoicesMsg(json.error ?? "Impossible de charger les voix.");
        return;
      }
      setVoices(json.voices ?? []);
      setVoicesMsg(`${(json.voices ?? []).length} voix disponibles dans votre compte.`);
    } catch {
      setVoicesMsg("Erreur réseau lors du chargement des voix.");
    } finally {
      setLoadingVoices(false);
    }
  };

  const createAgent = async (def: AgentDef) => {
    const v = elevenlabs.agents[def.id];
    if (!v?.voiceId) {
      setMsg((m) => ({ ...m, [def.id]: { ok: false, text: "Sélectionnez une voix." } }));
      return;
    }
    setBusy((b) => ({ ...b, [def.id]: true }));
    setMsg((m) => ({ ...m, [def.id]: { ok: true, text: "Création en cours…" } }));
    try {
      const res = await fetch("/api/elevenlabs/agents", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          apiKey: elevenlabs.apiKey,
          name: `${def.name} — ${def.role}`,
          systemPrompt: def.systemPrompt,
          voiceId: v.voiceId,
          firstMessage: `Bonjour, je suis ${def.name}, ${def.role.toLowerCase()} du cabinet INTELELAB CONSEIL. Comment puis-je vous aider ?`,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        setMsg((m) => ({ ...m, [def.id]: { ok: false, text: json.error ?? "Échec de la création." } }));
        return;
      }
      setAgentVoice(def.id, { agentId: json.agentId ?? "", voiceName: v.voiceName || v.voiceId });
      setMsg((m) => ({
        ...m,
        [def.id]: { ok: true, text: `Agent vocal créé${json.agentId ? ` (${json.agentId})` : ""}.` },
      }));
    } catch {
      setMsg((m) => ({ ...m, [def.id]: { ok: false, text: "Erreur réseau." } }));
    } finally {
      setBusy((b) => ({ ...b, [def.id]: false }));
    }
  };

  return (
    <div className="st-panel glass">
      <div className="st-section">
        <div className="st-row-between">
          <div>
            <h2 className="st-h2">Connexion ElevenLabs</h2>
            <p className="st-p">
              Chaque agent du cabinet peut disposer de son propre agent vocal
              conversationnel. Les échanges vocaux passent par l&apos;API ElevenLabs.
            </p>
          </div>
          <Toggle
            checked={elevenlabs.enabled}
            onChange={(v) => setElevenLabs({ enabled: v })}
            label="Activer la voix"
          />
        </div>

        <div className="st-grid2">
          <Field label="Clé API ElevenLabs" hint="Visible dans votre tableau de bord ElevenLabs, onglet API Keys.">
            <SecretInput
              value={elevenlabs.apiKey}
              onChange={(v) => setElevenLabs({ apiKey: v })}
              placeholder="sk_…"
            />
          </Field>
          <Field label="Voix du compte">
            <div className="st-inline">
              <button className="st-btn" onClick={loadVoices} disabled={loadingVoices}>
                {loadingVoices ? "Chargement…" : "Charger les voix"}
              </button>
              <span className="st-muted">{voicesMsg}</span>
            </div>
          </Field>
        </div>
      </div>

      <div className="st-section">
        <h3 className="st-h3">Agents vocaux du cabinet</h3>
        <p className="st-p">
          Activez la voix, choisissez une voix ElevenLabs puis créez l&apos;agent
          conversationnel. L&apos;identifiant obtenu peut être réutilisé dans votre
          intégration vocale.
        </p>
        <div className="st-agent-grid">
          {defs.map((def) => {
            const v = elevenlabs.agents[def.id];
            const state = msg[def.id];
            return (
              <div className="st-agent-card" key={def.id}>
                <div className="st-agent-head">
                  <span className="st-dot" style={{ background: def.color }} />
                  <div className="st-agent-title">
                    <div className="st-agent-name">{def.name}</div>
                    <div className="st-agent-role">{def.role}</div>
                  </div>
                  <Toggle
                    checked={!!v?.enabled}
                    onChange={(c) => setAgentVoice(def.id, { enabled: c })}
                    label={`Voix de ${def.name}`}
                  />
                </div>

                <div className="st-grid2">
                  <Field label="Voix">
                    <input
                      className="st-input"
                      list={`voices-${def.id}`}
                      value={v?.voiceId ?? ""}
                      placeholder="ID ou nom de voix"
                      spellCheck={false}
                      onChange={(e) =>
                        setAgentVoice(def.id, {
                          voiceId: e.target.value,
                          voiceName:
                            voices.find((x) => x.voiceId === e.target.value)?.name ?? v?.voiceName ?? "",
                        })
                      }
                    />
                    <datalist id={`voices-${def.id}`}>
                      {voices.map((x) => (
                        <option key={x.voiceId} value={x.voiceId}>
                          {x.name}
                        </option>
                      ))}
                    </datalist>
                  </Field>
                  <Field label="Agent conversationnel">
                    <input
                      className="st-input"
                      value={v?.agentId ?? ""}
                      placeholder="ID créé automatiquement"
                      spellCheck={false}
                      onChange={(e) => setAgentVoice(def.id, { agentId: e.target.value })}
                    />
                  </Field>
                </div>

                <div className="st-actions">
                  <button
                    className="st-btn"
                    disabled={!elevenlabs.apiKey || !v?.voiceId || busy[def.id]}
                    onClick={() => createAgent(def)}
                  >
                    {busy[def.id] ? "Création…" : "Créer l'agent vocal"}
                  </button>
                  {v?.voiceName ? <span className="st-muted">{v.voiceName}</span> : null}
                </div>
                {state ? (
                  <div className={`st-test ${state.ok ? "ok" : "err"}`}>{state.text}</div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Section : MCP                                                      */
/* ------------------------------------------------------------------ */

function McpSection() {
  const defs = useAgents((s) => s.defs);
  const servers = useSettings((s) => s.mcpServers);
  const addMcpServer = useSettings((s) => s.addMcpServer);
  const updateMcpServer = useSettings((s) => s.updateMcpServer);
  const removeMcpServer = useSettings((s) => s.removeMcpServer);
  const toggleMcpAgent = useSettings((s) => s.toggleMcpAgent);

  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [transport, setTransport] = useState<"http" | "sse">("http");
  const [authHeader, setAuthHeader] = useState("");
  const [error, setError] = useState("");
  const [tests, setTests] = useState<Record<string, { ok: boolean; warn?: boolean; msg: ReactNode }>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const resetForm = () => {
    setName("");
    setUrl("");
    setTransport("http");
    setAuthHeader("");
    setEditingId(null);
    setError("");
  };

  const startEdit = (server: McpServer) => {
    setEditingId(server.id);
    setName(server.name);
    setUrl(server.url);
    setTransport(server.transport);
    setAuthHeader(server.authHeader);
    setError("");
  };

  const submit = () => {
    if (!name.trim() || !url.trim()) {
      setError("Le nom et l&apos;URL du serveur sont obligatoires.");
      return;
    }
    try {
      const u = new URL(url);
      if (!/^https?:$/.test(u.protocol)) throw new Error();
    } catch {
      setError("L&apos;URL doit commencer par http:// ou https://.");
      return;
    }
    if (editingId) {
      updateMcpServer(editingId, {
        name: name.trim(),
        url: url.trim(),
        transport,
        authHeader: authHeader.trim(),
      });
    } else {
      addMcpServer({
        name: name.trim(),
        url: url.trim(),
        transport,
        authHeader: authHeader.trim(),
        agents: defs.map((d) => d.id),
        enabled: true,
      });
    }
    resetForm();
  };

  /* Test exactement comme le feront les agents : le client MCP essaie
     d'abord l'appel direct depuis le navigateur, puis le relais de
     l'application, et mémorise le chemin qui fonctionne. */
  const runTest = async (server: McpServer) => {
    setTestingId(server.id);
    setTests((t) => ({ ...t, [server.id]: { ok: true, msg: "Connexion au serveur MCP…" } }));
    try {
      mcpDisconnect(server.id); /* test à froid des deux chemins */
      const tools = await mcpListTools(server);
      const info = mcpSessionInfo(server.id);
      const via =
        info?.strategy === "proxy"
          ? "via le relais de l'application"
          : "directement depuis votre navigateur";
      const names = tools.map((t2) => t2.name).join(", ");
      setTests((t) => ({
        ...t,
        [server.id]:
          tools.length > 0
            ? {
                ok: true,
                msg: (
                  <>
                    Serveur MCP connecté ({via}) — {tools.length} outil(s) : <code>{names}</code>.
                    Les agents autorisés peuvent dès à présent les utiliser.
                  </>
                ),
              }
            : {
                ok: false,
                msg: `Connecté (${via}), mais le serveur ne publie aucun outil — vérifiez son point d'accès MCP.`,
              },
      }));
    } catch (err) {
      const error = err instanceof Error ? err.message : "erreur inconnue";
      /* Enrichissement : diagnostic réseau depuis le serveur de l'application */
      let hint = "";
      try {
        const res = await fetch("/api/mcp/test", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: server.url, authHeader: server.authHeader }),
        });
        const json = await res.json();
        if (json.ok === false && json.kind === "network" && json.hint) {
          hint = json.hint;
        } else if (json.ok === false) {
          hint = json.error ?? "";
        }
      } catch {
        /* diagnostic indisponible */
      }
      setTests((t) => ({
        ...t,
        [server.id]: { ok: false, msg: hint ? `${error} ${hint}` : error },
      }));
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="st-panel glass">
      <div className="st-section">
        <h2 className="st-h2">Serveurs MCP</h2>
        <p className="st-p">
          Le protocole MCP (Model Context Protocol) permet à chaque agent
          d&apos;appeler des outils exposés par des applications externes :
          CRM, GED, banque, moteur de recherche, etc. Ajoutez un serveur puis
          choisissez les agents autorisés. Les appels d&apos;outils passent
          directement depuis votre navigateur, ou via le relais de
          l&apos;application selon la disponibilité — le bon chemin est choisi
          automatiquement.
        </p>

        <div className="st-form-card">
          <div className="st-grid2">
            <Field label="Nom du serveur">
              <input
                className="st-input"
                value={name}
                placeholder="Ex : CRM du cabinet"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label="URL du serveur">
              <input
                className="st-input"
                value={url}
                placeholder="https://mcp.exemple.com/mcp"
                spellCheck={false}
                onChange={(e) => setUrl(e.target.value)}
              />
            </Field>
            <Field label="Transport">
              <select
                className="st-select"
                value={transport}
                onChange={(e) => setTransport(e.target.value as "http" | "sse")}
              >
                <option value="http">Streamable HTTP</option>
                <option value="sse">HTTP + SSE</option>
              </select>
            </Field>
            <Field label="En-tête d'authentification" hint="Ex : Authorization: Bearer TOKEN — ou collez directement le jeton (envoyé comme Bearer)">
              <input
                className="st-input"
                value={authHeader}
                placeholder="Authorization: Bearer …"
                spellCheck={false}
                onChange={(e) => setAuthHeader(e.target.value)}
              />
            </Field>
          </div>
          <div className="st-actions">
            <button className="st-btn primary" onClick={submit}>
              {editingId ? "Enregistrer les modifications" : "Ajouter le serveur"}
            </button>
            {editingId ? (
              <button className="st-btn ghost" onClick={resetForm}>
                Annuler
              </button>
            ) : null}
            {error ? <span className="st-error">{error}</span> : null}
          </div>
        </div>
      </div>

      <div className="st-section">
        <h3 className="st-h3">Serveurs configurés</h3>
        {servers.length === 0 ? (
          <div className="st-empty">
            Aucun serveur MCP pour le moment. Ajoutez un premier serveur pour
            connecter vos outils au cabinet.
          </div>
        ) : (
          <div className="st-list">
            {servers.map((server) => {
              const state = tests[server.id];
              return (
                <div className="st-mcp-card" key={server.id}>
                  <div className="st-mcp-head">
                    <div className="st-mcp-title">
                      <div className="st-mcp-name">
                        {server.name}
                        <span className="st-badge">{server.transport.toUpperCase()}</span>
                      </div>
                      <div className="st-mcp-url">{server.url}</div>
                    </div>
                    <div className="st-mcp-actions">
                      <Toggle
                        checked={server.enabled}
                        onChange={(v) => updateMcpServer(server.id, { enabled: v })}
                        label={`Activer ${server.name}`}
                      />
                      <button
                        className="st-btn ghost"
                        onClick={() => runTest(server)}
                        disabled={testingId === server.id}
                      >
                        {testingId === server.id ? "Test…" : "Tester"}
                      </button>
                      <button className="st-btn ghost" onClick={() => startEdit(server)}>
                        Modifier
                      </button>
                      <button
                        className="st-icon-btn"
                        aria-label={`Supprimer ${server.name}`}
                        onClick={() => removeMcpServer(server.id)}
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  <div className="st-chips">
                    {defs.map((d) => {
                      const on = server.agents.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          className={`st-chip-toggle ${on ? "on" : ""}`}
                          style={{ "--chip": d.color } as CSSProperties}
                          onClick={() => toggleMcpAgent(server.id, d.id)}
                        >
                          <span className="st-dot" style={{ background: d.color }} />
                          {d.name}
                        </button>
                      );
                    })}
                  </div>
                  {state ? <TestResult state={state} /> : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Section : applications externes                                    */
/* ------------------------------------------------------------------ */

function AppsSection() {
  const defs = useAgents((s) => s.defs);
  const apps = useSettings((s) => s.externalApps);
  const addExternalApp = useSettings((s) => s.addExternalApp);
  const updateExternalApp = useSettings((s) => s.updateExternalApp);
  const removeExternalApp = useSettings((s) => s.removeExternalApp);
  const toggleAppAgent = useSettings((s) => s.toggleAppAgent);

  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(APP_COLORS[4]);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const resetForm = () => {
    setName("");
    setUrl("");
    setDescription("");
    setColor(APP_COLORS[4]);
    setEditingId(null);
    setError("");
  };

  const startEdit = (app: ExternalApp) => {
    setEditingId(app.id);
    setName(app.name);
    setUrl(app.url);
    setDescription(app.description);
    setColor(app.color);
    setError("");
  };

  const submit = () => {
    if (!name.trim() || !url.trim()) {
      setError("Le nom et le lien de l&apos;application sont obligatoires.");
      return;
    }
    try {
      const u = new URL(url);
      if (!/^https?:$/.test(u.protocol)) throw new Error();
    } catch {
      setError("Le lien doit commencer par http:// ou https://.");
      return;
    }
    if (editingId) {
      updateExternalApp(editingId, {
        name: name.trim(),
        url: url.trim(),
        description: description.trim(),
        color,
      });
    } else {
      addExternalApp({
        name: name.trim(),
        url: url.trim(),
        description: description.trim(),
        color,
        agents: defs.map((d) => d.id),
      });
    }
    resetForm();
  };

  return (
    <div className="st-panel glass">
      <div className="st-section">
        <h2 className="st-h2">Applications externes</h2>
        <p className="st-p">
          Créez et gérez les raccourcis vers les applications externes du cabinet
          (portail client, banque, URSSAF, GED…). Chaque application apparaît dans
          l&apos;espace de l&apos;agent auquel elle est associée.
        </p>

        <div className="st-form-card">
          <div className="st-grid2">
            <Field label="Nom de l'application">
              <input
                className="st-input"
                value={name}
                placeholder="Ex : Portail client"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label="Lien d'accès">
              <input
                className="st-input"
                value={url}
                placeholder="https://…"
                spellCheck={false}
                onChange={(e) => setUrl(e.target.value)}
              />
            </Field>
            <Field label="Description">
              <input
                className="st-input"
                value={description}
                placeholder="Usage dans le cabinet"
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
            <Field label="Couleur">
              <div className="st-colors">
                {APP_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Couleur ${c}`}
                    className={`st-color ${color === c ? "on" : ""}`}
                    style={{ background: c }}
                    onClick={() => setColor(c)}
                  />
                ))}
              </div>
            </Field>
          </div>
          <div className="st-actions">
            <button className="st-btn primary" onClick={submit}>
              {editingId ? "Enregistrer les modifications" : "Ajouter l&apos;application"}
            </button>
            {editingId ? (
              <button className="st-btn ghost" onClick={resetForm}>
                Annuler
              </button>
            ) : null}
            {error ? <span className="st-error">{error}</span> : null}
          </div>
        </div>
      </div>

      <div className="st-section">
        <h3 className="st-h3">Applications du cabinet</h3>
        {apps.length === 0 ? (
          <div className="st-empty">
            Aucune application externe. Ajoutez un premier raccourci pour l&apos;afficher
            dans les espaces agents.
          </div>
        ) : (
          <div className="st-list">
            {apps.map((app: ExternalApp) => (
              <div className="st-mcp-card" key={app.id}>
                <div className="st-mcp-head">
                  <div className="st-app-title">
                    <span className="st-app-icon" style={{ background: app.color }}>
                      {app.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <div className="st-mcp-name">{app.name}</div>
                      <div className="st-mcp-url">{app.url}</div>
                      {app.description ? <div className="st-app-desc">{app.description}</div> : null}
                    </div>
                  </div>
                  <div className="st-mcp-actions">
                    <a className="st-btn ghost" href={app.url} target="_blank" rel="noreferrer">
                      Ouvrir ↗
                    </a>
                    <button className="st-btn ghost" onClick={() => startEdit(app)}>
                      Modifier
                    </button>
                    <button
                      className="st-icon-btn"
                      aria-label={`Supprimer ${app.name}`}
                      onClick={() => removeExternalApp(app.id)}
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div className="st-chips">
                  {defs.map((d) => {
                    const on = app.agents.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        className={`st-chip-toggle ${on ? "on" : ""}`}
                        style={{ "--chip": d.color } as CSSProperties}
                        onClick={() => toggleAppAgent(app.id, d.id)}
                      >
                        <span className="st-dot" style={{ background: d.color }} />
                        {d.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

/* ---------- Bouton « Retour au cabinet » ----------
   La page d'accueil embarque la scène 3D (Three.js) : via le proxy du
   preview, sa transition peut durer plusieurs secondes. Sans retour
   visuel, le clic paraît sans effet. useLinkStatus (enfant du Link)
   indique la navigation en cours : spinner dans le bouton + voile
   plein écran jusqu'au montage de la scène.

   Garde-fou anti-blocage : si l'onglet a été ouvert avant un
   redémarrage du serveur (recyclage du sandbox), le routeur client
   peut être désynchronisé — le clic est alors intercepté sans effet
   visible (navigation RSC avortée ou jamais démarrée). On surveille
   l'état : si au bout de 5 s nous sommes toujours sur /settings et
   qu'aucune navigation n'est en cours, ou si elle reste bloquée plus
   de 15 s, on force une navigation complète window.location.assign.
   Une navigation pleine page passe toujours, même via le proxy ou
   avec un routeur cassé. */
const BACK_NAV_SOFT_TIMEOUT = 5000; // clic sans effet détectable
const BACK_NAV_HARD_TIMEOUT = 15000; // navigation démarrée mais bloquée

function BackCabinet() {
  const pendingRef = useRef(false);
  const guardRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (guardRef.current !== null) window.clearInterval(guardRef.current);
    },
    [],
  );

  /* Remontée de l'état « navigation en cours » depuis l'enfant
     (useLinkStatus n'est disponible que dans un enfant de Link). */
  const reportPending = useCallback((p: boolean) => {
    pendingRef.current = p;
  }, []);

  /* Démarré au clic : si la navigation côté routeur n'aboutit pas,
     secours par navigation complète. S'arrête tout seul dès que
     l'URL n'est plus /settings (composant démonté de toute façon). */
  const startNavGuard = (e: React.MouseEvent<HTMLAnchorElement>) => {
    /* Cmd/Ctrl/Maj/Alt + clic ou clic molette : ouverture dans un
       nouvel onglet — le routeur ne navigue pas, ne pas intervenir. */
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (guardRef.current !== null) window.clearInterval(guardRef.current);
    const t0 = Date.now();
    guardRef.current = window.setInterval(() => {
      if (window.location.pathname !== "/settings") {
        if (guardRef.current !== null) window.clearInterval(guardRef.current);
        guardRef.current = null;
        return;
      }
      const elapsed = Date.now() - t0;
      if (elapsed > BACK_NAV_HARD_TIMEOUT || (elapsed > BACK_NAV_SOFT_TIMEOUT && !pendingRef.current)) {
        if (guardRef.current !== null) window.clearInterval(guardRef.current);
        guardRef.current = null;
        window.location.assign("/");
      }
    }, 1000);
  };

  return (
    <Link
      href="/"
      className="st-back"
      aria-label="Retour au cabinet"
      onClick={startNavGuard}
    >
      <BackCabinetInner onPending={reportPending} />
    </Link>
  );
}

function BackCabinetInner({ onPending }: { onPending: (p: boolean) => void }) {
  const { pending } = useLinkStatus();

  useEffect(() => {
    onPending(pending);
    return () => onPending(false);
  }, [pending, onPending]);

  return (
    <>
      {pending ? (
        <span className="st-back-spinner" aria-hidden="true" />
      ) : (
        <span aria-hidden="true">←</span>
      )}
      {pending ? "Retour au cabinet…" : "Retour au cabinet"}
      {pending ? (
        <div className="st-nav-overlay" role="status">
          <span className="st-back-spinner big" aria-hidden="true" />
          <div className="st-nav-overlay-text">
            Retour au cabinet — chargement de la scène 3D…
          </div>
        </div>
      ) : null}
    </>
  );
}

export default function SettingsPage() {
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>("agents");
  const resetSettings = useSettings((s) => s.resetSettings);

  useEffect(() => {
    hydrateAgents();
    hydrateSettings();
    const hash = window.location.hash.replace("#", "");
    if (TABS.some((t) => t.id === hash)) setTab(hash as Tab);
    setReady(true);
  }, []);

  const content = useMemo(() => {
    switch (tab) {
      case "llm":
        return <LlmSection />;
      case "voix":
        return <VoiceSection />;
      case "mcp":
        return <McpSection />;
      case "apps":
        return <AppsSection />;
      default:
        return <AgentsSection />;
    }
  }, [tab]);

  const onReset = () => {
    if (window.confirm("Réinitialiser tous les paramètres du cabinet ? Cette action est irréversible.")) {
      resetSettings();
    }
  };

  return (
    <main className="settings-page">
      <div className="st-wrap">
        <header className="st-top">
          <div className="st-brand">
            <div className="st-logo" />
            <div>
              <div className="st-kicker">INTELELAB CONSEIL</div>
              <h1 className="st-title">Paramètres du cabinet</h1>
            </div>
          </div>
          <BackCabinet />
        </header>

        {!ready ? (
          <div className="st-loading glass">Chargement de la configuration…</div>
        ) : (
          <div className="st-layout">
            <nav className="st-nav" aria-label="Sections de paramètres">
              {TABS.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  className={`st-nav-item ${tab === t.id ? "on" : ""}`}
                  onClick={() => setTab(t.id)}
                >
                  <span className="st-nav-num">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <span className="st-nav-label">{t.label}</span>
                    <span className="st-nav-sub">{t.sub}</span>
                  </span>
                </button>
              ))}
              <div className="st-nav-foot">
                <button className="st-btn ghost danger" onClick={onReset}>
                  Réinitialiser
                </button>
                <p className="st-note">
                  Les clés API sont stockées localement dans ce navigateur.
                </p>
              </div>
            </nav>
            <div className="st-content">{content}</div>
          </div>
        )}
      </div>
    </main>
  );
}
