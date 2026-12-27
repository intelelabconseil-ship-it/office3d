import { NextResponse } from "next/server";
import { AGENT_DEFS } from "@/lib/agents";

/**
 * Équipe par défaut du cabinet (compteur de départ).
 * L'équipe effective est gérée côté client (onglet « Agents du cabinet »)
 * et persistée dans le navigateur.
 */
export async function GET() {
  return NextResponse.json({
    agency: "INTELELAB CONSEIL",
    activity: "Expertise comptable agréée",
    agents: AGENT_DEFS.map((def) => ({
      ...def,
    })),
    count: AGENT_DEFS.length,
  });
}
