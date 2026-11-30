/**
 * Espaces de travail par filière : pour chaque filière de la bibliothèque, les éditeurs, laboratoires et logiciels de
 * dimensionnement qui EXISTENT dans l'application (routes vérifiées par un test unitaire). Une filière sans outil
 * spécialisé n'est pas complétée artificiellement : ses manques sont listés tels quels.
 */
import { FILIERES } from "./library";
import { SOFTWARE } from "./studies";
import type { MsgKey } from "./i18n/messages";

export interface Tool { href: string; label: MsgKey | null; title?: string; kind: "editor" | "lab" | "sizing" | "library" }
/** Éditeurs et laboratoires interactifs, par discipline de la bibliothèque. */
const EDITORS: Record<string, Tool[]> = {
  electrique: [{ href: "/lab/electrical", label: "nav.electrical", kind: "lab" }, { href: "/schemas", label: "nav.schemas", kind: "editor" }],
  electronique: [{ href: "/lab/electronics", label: "nav.electronics", kind: "editor" }, { href: "/lab/electronics/pcb", label: "nav.pcb", kind: "editor" }],
  puissance: [{ href: "/lab/electronics", label: "nav.electronics", kind: "editor" }, { href: "/lab/electronics/pcb", label: "nav.pcb", kind: "editor" }],
  cartes: [{ href: "/lab/iot", label: "nav.iotlab", kind: "lab" }, { href: "/lab/electronics/pcb", label: "nav.pcb", kind: "editor" }],
  solaire: [{ href: "/lab/solar", label: "nav.solar", kind: "lab" }],
  iot: [{ href: "/lab/iot", label: "nav.iotlab", kind: "lab" }],
  automatisme: [{ href: "/lab/automatisme", label: "nav.automatisme", kind: "editor" }],
  instrumentation: [{ href: "/lab/automatisme", label: "nav.automatisme", kind: "editor" }],
  mecanique: [{ href: "/lab/mechanical", label: "nav.mechanical", kind: "lab" }, { href: "/studio", label: "nav.studio", kind: "editor" }],
  ia_robotique: [{ href: "/studio", label: "nav.studio", kind: "editor" }],
  froid: [{ href: "/lab/refrigeration", label: "nav.refrigeration", kind: "lab" }],
  reseau: [{ href: "/lab/network", label: "nav.network", kind: "lab" }, { href: "/schemas", label: "nav.schemas", kind: "editor" }],
  telecom: [{ href: "/lab/network", label: "nav.network", kind: "lab" }],
  informatique: [{ href: "/lab/network", label: "nav.network", kind: "lab" }],
  genie_civil: [{ href: "/lab/batiment", label: "nav.building", kind: "editor" }],
  domotique: [{ href: "/lab/batiment", label: "nav.building", kind: "editor" }, { href: "/lab/iot", label: "nav.iotlab", kind: "lab" }, { href: "/schemas", label: "nav.schemas", kind: "editor" }],
  plomberie: [{ href: "/schemas", label: "nav.schemas", kind: "editor" }],
  hydraulique: [{ href: "/schemas", label: "nav.schemas", kind: "editor" }],
  drone: [{ href: "/drones", label: "nav.drones", kind: "lab" }],
};

/** Filières sans outil spécialisé dans l'application : manque affiché « non disponible », jamais comblé par un lien sans rapport. */
export const MISSING: Record<string, string> = {
  logiciel: "Éditeur et exécution de code web et mobile (projet front-end, émulateur mobile) : non disponible",
};
export interface Workspace { key: string; label: string; tools: Tool[]; missing: string | null }
export function workspaces(): Workspace[] {
  return FILIERES.map((f) => {
    const seen = new Set<string>(), tools: Tool[] = [];
    const add = (t: Tool) => { if (!seen.has(t.href)) { seen.add(t.href); tools.push(t); } };
    for (const d of f.disciplines) for (const t of EDITORS[d] ?? []) add(t);
    for (const s of SOFTWARE) if ((f.disciplines as string[]).includes(s.discipline)) add({ href: `/dimensionnement/${s.key}`, label: null, title: s.title, kind: "sizing" });
    add({ href: `/components?filiere=${f.key}`, label: "nav.components", kind: "library" });
    return { key: f.key, label: f.label, tools, missing: MISSING[f.key] ?? null };
  });
}
