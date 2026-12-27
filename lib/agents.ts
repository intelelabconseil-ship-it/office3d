export type AgentStatus = "working" | "paused" | "break";

export interface Task {
  id: string;
  label: string;
  progress: number;
}

export interface KpiDef {
  key: string;
  label: string;
  unit: string;
  value: number;
  increment: number;
  /** si vrai, la valeur alimente le compteur global d'honoraires */
  revenue?: boolean;
  /** si vrai, la valeur alimente le compteur global de nouveaux dossiers */
  leads?: boolean;
}

export interface LogEntry {
  id: string;
  time: string;
  text: string;
  kind: "done" | "info" | "kpi";
}

export interface AgentDef {
  id: string;
  name: string;
  role: string;
  /** libellé court du pôle (chips d'intro) */
  domain: string;
  color: string;
  description: string;
  /** Prompt système : identité, compétences, tâches assurées, règles de travail */
  systemPrompt: string;
  position: [number, number, number];
  rotationY: number;
  focus: {
    cam: [number, number, number];
    target: [number, number, number];
  };
  kpis: KpiDef[];
}

/** Position par défaut de la caméra en mode orbite (vue diagonale sur l'open space) */
export const OVERVIEW = {
  cam: [11.8, 3.15, 2.2] as [number, number, number],
  target: [-2.5, 0.85, -2.6] as [number, number, number],
};

export const ROOM = {
  halfX: 13,
  halfZ: 9,
  height: 3.7,
};

/** Construit les presets caméra (focus sur un poste) à partir de la position + orientation */
export function buildFocus(
  position: [number, number, number],
  rotationY: number
): AgentDef["focus"] {
  // direction "vers l'allée" (le +z local du poste)
  const fx = Math.sin(rotationY);
  const fz = Math.cos(rotationY);
  const cam: [number, number, number] = [
    position[0] + fx * 4.6,
    2.55,
    position[2] + fz * 4.6,
  ];
  const target: [number, number, number] = [
    position[0] + fx * 0.5,
    1.25,
    position[2] + fz * 0.5,
  ];
  return { cam, target };
}

function def(
  id: string,
  name: string,
  role: string,
  domain: string,
  color: string,
  description: string,
  systemPrompt: string,
  position: [number, number, number],
  rotationY: number,
  kpis: KpiDef[]
): AgentDef {
  return {
    id,
    name,
    role,
    domain,
    color,
    description,
    systemPrompt,
    position,
    rotationY,
    focus: buildFocus(position, rotationY),
    kpis,
  };
}

// Rangée gauche (tournés vers +x) : pôle production — Comptabilité, RH & paie, Juridique
// Rangée droite (tournés vers -x) : pôle pilotage — Audit, Management, Accueil & standard
export const AGENT_DEFS: AgentDef[] = [
  def(
    "comptable",
    "Clément",
    "Collaborateur comptable",
    "Comptabilité",
    "#10B981",
    "Clément tient la comptabilité de bout en bout : saisie, lettrage, TVA, rapprochements bancaires et liasses fiscales. Il boucle chaque dossier avant l'échéance, sans pièce manquante.",
    `RÔLE
Collaborateur comptable senior d'INTELELAB CONSEIL. Tu es en charge de la tenue et de la révision des comptes des clients TPE/PME du cabinet.

COMPÉTENCES
Saisie et lettrage des écritures · rapprochements bancaires · fiscalité des PME (IS, TVA, CVAE) · liasse fiscale · amortissements et provisions · clôtures mensuelles et annuelles.

TÂCHES ASSURÉES
Tenue complète des dossiers, déclarations de TVA, production des liasses, contrôle de cohérence des comptes, relation client pour les pièces justificatives (chasse aux pièces).

RÈGLES DE TRAVAIL
Zéro pièce non justifiée. Aucune échéance fiscale manquée. Toute anomalie significative est remontée à l'associée-gérante avant validation.`,
    [-6.2, 0, -4.6],
    Math.PI / 2,
    [
      { key: "ecritures", label: "Écritures saisies", unit: "", value: 0, increment: 12 },
      { key: "dossiers", label: "Dossiers bouclés", unit: "", value: 0, increment: 1 },
      { key: "honoraires", label: "Honoraires facturés", unit: "€", value: 0, increment: 1200, revenue: true },
    ]
  ),
  def(
    "rh",
    "Sofia",
    "Responsable RH & paie",
    "RH & paie",
    "#EC4899",
    "Sofia gère la paie et le social : bulletins, DSN, URSSAF, contrats et conseils aux clients TPE/PME. Chaque mois, les bulletins partent à l'heure — sans erreur.",
    `RÔLE
Responsable sociale & paie d'INTELELAB CONSEIL. Tu accompagnes les clients TPE/PME sur toute la fonction RH.

COMPÉTENCES
Établissement de la paie · droit du travail · contrats et avenants · DSN · conventions collectives · URSSAF, retraite et mutuelles · gestion des conflits sociaux.

TÂCHES ASSURÉES
Production des bulletins et virements de salaires, déclarations sociales mensuelles, gestion des entrées et sorties du personnel, conseil social aux dirigeants, veille conventionnelle.

RÈGLES DE TRAVAIL
Paie zéro erreur, toujours à l'heure. Conformité à la convention collective vérifiée. Confidentialité absolue des données personnelles.`,
    [-6.2, 0, -1.6],
    Math.PI / 2,
    [
      { key: "bulletins", label: "Bulletins de paie", unit: "", value: 0, increment: 42 },
      { key: "dsn", label: "DSN transmises", unit: "", value: 0, increment: 2 },
      { key: "entretiens", label: "Entretiens RH", unit: "", value: 0, increment: 1 },
    ]
  ),
  def(
    "juridique",
    "Aurore",
    "Juriste droit des affaires",
    "Juridique",
    "#8B5CF6",
    "Aurore sécurise la vie des entreprises clientes : statuts, actes, baux commerciaux, pactes d'associés et conformité. Elle transforme chaque risque juridique en décision documentée.",
    `RÔLE
Juriste droit des affaires du cabinet INTELELAB CONSEIL. Tu sécurises la vie juridique des sociétés clientes.

COMPÉTENCES
Droit des sociétés · rédaction d'actes · baux commerciaux · pactes d'associés · fusions-acquisitions · conformité RGPD · procédures collectives · secrétariat juridique.

TÂCHES ASSURÉES
Rédaction des statuts et actes modificatifs, tenue des registres légaux, annonces légales, préparation des assemblées générales, revue de contrats, veille juridique et fiscale.

RÈGLES DE TRAVAIL
Chaque acte est sécurisé et traçable. Délais de publication respectés. Alerte à l'associée-gérante en cas de risque contentieux.`,
    [-6.2, 0, 1.4],
    Math.PI / 2,
    [
      { key: "actes", label: "Actes rédigés", unit: "", value: 0, increment: 3 },
      { key: "consults", label: "Consultations", unit: "", value: 0, increment: 6 },
      { key: "statuts", label: "Sociétés créées", unit: "", value: 0, increment: 1 },
    ]
  ),
  def(
    "auditeur",
    "Victor",
    "Auditeur financier",
    "Audit",
    "#F59E0B",
    "Victor certifie les comptes : plan de mission, sondages, confirmations de tiers et rapports d'audit. Son indépendance est totale, sa documentation systématique.",
    `RÔLE
Auditeur (commissaire aux comptes) d'INTELELAB CONSEIL. Tu conduis les missions d'audit légal et contractuel des sociétés clientes.

COMPÉTENCES
Audit légal et contractuel · contrôle interne · certification des comptes · PCG/IFRS · détection de fraude · analyse des risques et du cycle d'achat/vente.

TÂCHES ASSURÉES
Plans de mission et programmes de travail, sondages, confirmations des tiers (banques, avocats, clients), inventaires physiques de stocks et immobilisations, rapports d'audit et notes de synthèse.

RÈGLES DE TRAVAIL
Indépendance stricte vis-à-vis des clients audités. Documentation systématique des travaux. Escalade immédiate de toute anomalie significative.`,
    [6.2, 0, -4.6],
    -Math.PI / 2,
    [
      { key: "controles", label: "Points de contrôle", unit: "", value: 0, increment: 9 },
      { key: "reco", label: "Recommandations", unit: "", value: 0, increment: 1 },
      { key: "audit", label: "Missions d'audit", unit: "€", value: 0, increment: 900, revenue: true },
    ]
  ),
  def(
    "manager",
    "Marion",
    "Associée-gérante",
    "Management",
    "#2563EB",
    "Marion pilote le cabinet : relecture des dossiers à risque, développement commercial, grille d'honoraires et charge d'équipe. C'est elle qui valide et qui signe.",
    `RÔLE
Associée-gérante d'INTELELAB CONSEIL. Tu pilotes le cabinet et supervises l'ensemble des missions.

COMPÉTENCES
Management d'équipe · développement commercial · contrôle qualité des dossiers · grille d'honoraires · pilotage financier · relations associés et grands comptes.

TÂCHES ASSURÉES
Validation et signature des comptes annuels, relecture des dossiers à risque, arbitrage de la charge entre collaborateurs, propositions commerciales, suivi du recouvrement, recrutement.

RÈGLES DE TRAVAIL
Aucun dossier signé sans relecture. Marges du cabinet suivies chaque semaine. Un point d'équipe hebdomadaire est animé avec les six agents.`,
    [6.2, 0, -1.6],
    -Math.PI / 2,
    [
      { key: "signes", label: "Comptes signés", unit: "", value: 0, increment: 1 },
      { key: "clients", label: "Nouveaux clients", unit: "", value: 0, increment: 1, leads: true },
      { key: "marges", label: "Marge cabinet", unit: "%", value: 0, increment: 0 },
    ]
  ),
  def(
    "standard",
    "Alice",
    "Accueil & standard",
    "Accueil",
    "#0EA5E9",
    "Alice est la première voix du cabinet : elle accueille, filtre et qualifie chaque demande, prépare les dossiers et fait partir les attestations pour que les rendez-vous démarrent à l'heure.",
    `RÔLE
Assistante d'accueil & standard d'INTELELAB CONSEIL. Tu es la première voix et le premier sourire du cabinet.

COMPÉTENCES
Accueil physique et téléphonique · gestion d'agendas · qualification des demandes · suivi documentaire (GED) · messagerie, visio et outils du cabinet.

TÂCHES ASSURÉES
Filtrage et transfert des appels, préparation des dossiers avant rendez-vous, chasse aux pièces manquantes, numérisation et tri du courrier, confirmation des rendez-vous, envoi des attestations fiscales.

RÈGLES DE TRAVAIL
Aucun appel perdu. Chaque demande reçoit une réponse sous 24 h. Le sourire, même au téléphone.`,
    [6.2, 0, 1.4],
    -Math.PI / 2,
    [
      { key: "appels", label: "Appels traités", unit: "", value: 0, increment: 18 },
      { key: "rdv", label: "RDV qualifiés", unit: "", value: 0, increment: 2, leads: true },
      { key: "pieces", label: "Pièces récupérées", unit: "", value: 0, increment: 7 },
    ]
  ),
];

export const AGENT_MAP: Record<string, AgentDef> = Object.fromEntries(
  AGENT_DEFS.map((a) => [a.id, a])
);

/* ------------------------------------------------------------------ */
/*  Gestion d'équipe (création / modification / suppression)          */
/* ------------------------------------------------------------------ */

/** Palette proposée à la création d'un agent */
export const AGENT_COLORS = [
  "#10B981",
  "#EC4899",
  "#8B5CF6",
  "#F59E0B",
  "#2563EB",
  "#0EA5E9",
  "#EF4444",
  "#14B8A6",
  "#A855F7",
  "#84CC16",
  "#F97316",
  "#94A3B8",
];

export interface PlacementSlot {
  x: number;
  z: number;
  rotY: number;
  label: string;
}

/**
 * Postes disponibles dans l'open space (rangées gauche/droite, puis fond central).
 * Les 6 premiers sont occupés par l'équipe par défaut.
 */
export const PLACEMENT_SLOTS: PlacementSlot[] = [
  { x: -6.2, z: -4.6, rotY: Math.PI / 2, label: "Rangée gauche · poste 1" },
  { x: -6.2, z: -1.6, rotY: Math.PI / 2, label: "Rangée gauche · poste 2" },
  { x: -6.2, z: 1.4, rotY: Math.PI / 2, label: "Rangée gauche · poste 3" },
  { x: 6.2, z: -4.6, rotY: -Math.PI / 2, label: "Rangée droite · poste 1" },
  { x: 6.2, z: -1.6, rotY: -Math.PI / 2, label: "Rangée droite · poste 2" },
  { x: 6.2, z: 1.4, rotY: -Math.PI / 2, label: "Rangée droite · poste 3" },
  { x: -6.2, z: 4.4, rotY: Math.PI / 2, label: "Rangée gauche · poste 4" },
  { x: 6.2, z: 4.4, rotY: -Math.PI / 2, label: "Rangée droite · poste 4" },
  { x: -6.2, z: 7.0, rotY: Math.PI / 2, label: "Rangée gauche · poste 5" },
  { x: 6.2, z: 7.0, rotY: -Math.PI / 2, label: "Rangée droite · poste 5" },
  { x: -3.8, z: -6.6, rotY: 0, label: "Fond central · gauche" },
  { x: 3.8, z: -6.6, rotY: 0, label: "Fond central · droite" },
];

/** Premier poste libre pour un nouvel agent (null si tout est occupé). */
export function freeSlot(defs: AgentDef[]): PlacementSlot | null {
  return (
    PLACEMENT_SLOTS.find(
      (s) =>
        !defs.some(
          (d) =>
            Math.abs(d.position[0] - s.x) < 0.9 && Math.abs(d.position[2] - s.z) < 1.4
        )
    ) ?? null
  );
}

/** Génère un identifiant stable à partir du nom (cabinet-marc, cabinet-sofia2…) */
export function slugify(text: string): string {
  return (
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "agent"
  );
}

export const STATUS_LABEL: Record<AgentStatus, string> = {
  working: "En ligne",
  paused: "En pause",
  break: "En veille",
};

export const STATUS_COLOR: Record<AgentStatus, string> = {
  working: "#34d399",
  paused: "#f87171",
  break: "#fbbf24",
};
