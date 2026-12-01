/**
 * Schémas développés de référence (électricité industrielle et bâtiment), conformes aux conventions des cours
 * d'électricité industrielle : puissance (L1-L2-L3 verticaux, sectionneur porte-fusibles, contacteurs, relais
 * thermique, moteur) et commande (contacts repérés, auto-maintien, verrouillages, temporisation).
 * Chaque schéma est accompagné de scénarios de vérification exécutés par le simulateur (src/lib/schematics/developpe.ts).
 */
import type { Action, Control, El, Sheet } from "./developpe";

const no = (tag: string, t: [string, string], act: "push" | "aux" | "limit" | "switch" | "timer" = "push", dev?: string): El => ({ k: "no", tag, t, act, dev });
const nc = (tag: string, t: [string, string], act: "push" | "aux" | "limit" | "thermal" | "switch" | "timer" | "estop" = "push", dev?: string): El => ({ k: "nc", tag, t, act, dev });
const coil = (tag: string, kind: "contactor" | "relay" | "timer" | "impulse" = "contactor", delay?: number): El => ({ k: "coil", tag, kind, delay });
const lamp = (tag: string): El => ({ k: "lamp", tag });
const par = (...lanes: El[][]): El => ({ k: "par", lanes });
/** Partie commune : contact auxiliaire du sectionneur, thermique 95-96, arrêt (NF). */
const common = (stop = "S1"): El[] => [no("Q1", ["13", "14"], "switch", "Q1"), nc("F1", ["95", "96"], "thermal"), nc(stop, ["11", "12"])];

export interface Expectation { name: string; actions: Action[]; expect: { at: number; on: string[] }[] }
export interface IndustrialSchematic { key: string; sheet: Sheet; scenarios: Expectation[] }

/** 1. Démarrage direct, un sens de marche (cours : Q1, KM1, F1, M1 ; S1 arrêt, S2 marche, auto-maintien KM1 13-14). */
export function directStart(withLamp = true): IndustrialSchematic {
  const control: Control = { supply: ["L1 (Q1:2)", "N (Q1:6)"], top: common(), rungs: [[par([no("S2", ["13", "14"])], [no("KM1", ["13", "14"], "aux")]), coil("KM1")], ...(withLamp ? [[no("KM1", ["23", "24"], "aux"), lamp("H1")]] : [])], titles: ["Marche moteur", ...(withLamp ? ["Voyant marche"] : [])] };
  return {
    key: "demarrage_direct", sheet: { title: "Démarrage direct d'un moteur asynchrone triphasé — un sens de marche", subtitle: "Q1 sectionneur porte-fusibles · KM1 contacteur · F1 relais thermique · S1 arrêt · S2 marche · H1 voyant", power: { lines: ["L1", "L2", "L3"], stages: [{ k: "sect_fuse", tag: "Q1" }, { k: "contactor", tag: "KM1" }, { k: "thermal", tag: "F1" }], motor: { tag: "M1", mode: "direct" } }, control },
    scenarios: [
      { name: "Marche par impulsion sur S2, auto-maintien, arrêt par S1", actions: [{ at: 0, press: ["Q1"] }, { at: 1, press: ["S2"] }, { at: 2, release: ["S2"] }, { at: 3, press: ["S1"] }, { at: 4, release: ["S1"] }],
        expect: [{ at: 0, on: [] }, { at: 1, on: withLamp ? ["H1", "KM1"] : ["KM1"] }, { at: 2, on: withLamp ? ["H1", "KM1"] : ["KM1"] }, { at: 3, on: [] }, { at: 4, on: [] }] },
      { name: "Déclenchement du relais thermique F1 : arrêt, pas de redémarrage sans réarmement", actions: [{ at: 0, press: ["Q1", "S2"] }, { at: 1, release: ["S2"] }, { at: 2, trip: ["F1"] }, { at: 3, press: ["S2"] }],
        expect: [{ at: 0, on: withLamp ? ["H1", "KM1"] : ["KM1"] }, { at: 2, on: [] }, { at: 3, on: [] }] },
      { name: "Sectionneur Q1 ouvert : aucune commande possible", actions: [{ at: 0, press: ["S2"] }], expect: [{ at: 0, on: [] }] },
    ],
  };
}

/** 2. Démarrage direct deux sens de marche : verrouillage électrique par contacts NF croisés (KM1 21-22 / KM2 21-22). */
export function reversing(): IndustrialSchematic {
  const control: Control = { supply: ["L1 (Q1:2)", "N (Q1:6)"], top: common(), titles: ["Sens 1 (avant)", "Sens 2 (arrière)"], rungs: [
    [par([no("S2", ["13", "14"])], [no("KM1", ["13", "14"], "aux")]), nc("KM2", ["21", "22"], "aux"), coil("KM1")],
    [par([no("S3", ["13", "14"])], [no("KM2", ["13", "14"], "aux")]), nc("KM1", ["21", "22"], "aux"), coil("KM2")],
  ] };
  return {
    key: "inversion_sens", sheet: { title: "Démarrage direct — deux sens de marche (inverseur)", subtitle: "KM1 sens 1 · KM2 sens 2 (L1 et L3 permutées) · verrouillage électrique KM1/KM2 (contacts 21-22) · S1 arrêt · S2 sens 1 · S3 sens 2", power: { lines: ["L1", "L2", "L3"], stages: [{ k: "sect_fuse", tag: "Q1" }, { k: "contactor", tag: "KM1" }, { k: "thermal", tag: "F1" }], motor: { tag: "M1", mode: "reversing" }, reverse: { tag2: "KM2" } }, control },
    scenarios: [
      { name: "Sens 1 puis demande sens 2 sans arrêt : refusée (verrouillage)", actions: [{ at: 0, press: ["Q1", "S2"] }, { at: 1, release: ["S2"] }, { at: 2, press: ["S3"] }, { at: 3, release: ["S3"] }],
        expect: [{ at: 0, on: ["KM1"] }, { at: 2, on: ["KM1"] }, { at: 3, on: ["KM1"] }] },
      { name: "Arrêt S1 puis sens 2", actions: [{ at: 0, press: ["Q1", "S2"] }, { at: 1, release: ["S2"] }, { at: 2, press: ["S1"] }, { at: 3, release: ["S1"] }, { at: 4, press: ["S3"] }, { at: 5, release: ["S3"] }],
        expect: [{ at: 2, on: [] }, { at: 4, on: ["KM2"] }, { at: 5, on: ["KM2"] }] },
    ],
  };
}

/** 3. Démarrage étoile-triangle : KM1 ligne, KM2 étoile, KM3 triangle, KA1 relais temporisé au travail ; verrouillage KM2/KM3. */
export function starDelta(t = 5): IndustrialSchematic {
  const control: Control = { supply: ["L1 (Q1:2)", "N (Q1:6)"], top: [...common(), par([no("S2", ["13", "14"])], [no("KM1", ["13", "14"], "aux")])], titles: ["Contacteur de ligne", "Temporisation", "Couplage étoile", "Couplage triangle"], rungs: [
    [coil("KM1")],
    [coil("KA1", "timer", t)],
    [nc("KA1", ["55", "56"], "timer"), nc("KM3", ["21", "22"], "aux"), coil("KM2")],
    [no("KA1", ["67", "68"], "timer"), nc("KM2", ["21", "22"], "aux"), coil("KM3")],
  ] };
  return {
    key: "etoile_triangle", sheet: { title: `Démarrage étoile-triangle — temporisation ${t} s`, subtitle: "KM1 ligne · KM2 étoile · KM3 triangle · KA1 relais temporisé (55-56 NF, 67-68 NO temporisés) · verrouillage KM2/KM3", power: { lines: ["L1", "L2", "L3"], stages: [{ k: "sect_fuse", tag: "Q1" }, { k: "contactor", tag: "KM1" }, { k: "thermal", tag: "F1" }], motor: { tag: "M1", mode: "star_delta" }, starDelta: { star: "KM2", delta: "KM3" } }, control },
    scenarios: [
      { name: `Marche : étoile pendant ${t} s puis triangle`, actions: [{ at: 0, press: ["Q1", "S2"] }, { at: 0.5, release: ["S2"] }, { at: t - 0.5 }, { at: t }, { at: t + 1 }],
        expect: [{ at: 0, on: ["KA1", "KM1", "KM2"] }, { at: t - 0.5, on: ["KA1", "KM1", "KM2"] }, { at: t, on: ["KA1", "KM1", "KM3"] }, { at: t + 1, on: ["KA1", "KM1", "KM3"] }] },
      { name: "Arrêt S1 : tout retombe ; nouveau départ en étoile", actions: [{ at: 0, press: ["Q1", "S2"] }, { at: 1, release: ["S2"] }, { at: t + 1 }, { at: t + 2, press: ["S1"] }, { at: t + 3, release: ["S1"], press: ["S2"] }],
        expect: [{ at: t + 2, on: [] }, { at: t + 3, on: ["KA1", "KM1", "KM2"] }] },
    ],
  };
}

/** 4. Monte-charge (cours, application 1) : montée S2 jusqu'au fin de course haut S4, descente S3 jusqu'au fin de course bas S5, voyants H1 (haut), H2 (bas). */
export function hoist(): IndustrialSchematic {
  const control: Control = { supply: ["L1 (Q1:2)", "N (Q1:6)"], top: common(), titles: ["Montée", "Descente", "Bac en haut", "Bac en bas"], rungs: [
    [par([no("S2", ["13", "14"])], [no("KM1", ["13", "14"], "aux")]), nc("S4", ["21", "22"], "limit"), nc("KM2", ["21", "22"], "aux"), coil("KM1")],
    [par([no("S3", ["13", "14"])], [no("KM2", ["13", "14"], "aux")]), nc("S5", ["21", "22"], "limit"), nc("KM1", ["21", "22"], "aux"), coil("KM2")],
    [no("S4", ["13", "14"], "limit"), lamp("H1")],
    [no("S5", ["13", "14"], "limit"), lamp("H2")],
  ] };
  return {
    key: "monte_charge", sheet: { title: "Monte-charge : montée et descente avec fins de course", subtitle: "S1 arrêt · S2 montée · S3 descente · S4 fin de course haut · S5 fin de course bas · H1 bac en haut · H2 bac en bas", power: { lines: ["L1", "L2", "L3"], stages: [{ k: "sect_fuse", tag: "Q1" }, { k: "contactor", tag: "KM1" }, { k: "thermal", tag: "F1" }], motor: { tag: "M1", mode: "reversing" }, reverse: { tag2: "KM2" } }, control },
    scenarios: [
      { name: "Bac en bas : H2 allumé ; impulsion S2 : montée jusqu'à S4, arrêt et H1", actions: [{ at: 0, press: ["Q1", "S5"] }, { at: 1, press: ["S2"] }, { at: 2, release: ["S2", "S5"] }, { at: 10, press: ["S4"] }],
        expect: [{ at: 0, on: ["H2"] }, { at: 1, on: ["H2", "KM1"] }, { at: 2, on: ["KM1"] }, { at: 10, on: ["H1"] }] },
      { name: "Bac en haut : S2 sans effet ; S3 : descente jusqu'à S5", actions: [{ at: 0, press: ["Q1", "S4"] }, { at: 1, press: ["S2"] }, { at: 2, release: ["S2"], press: ["S3"] }, { at: 3, release: ["S3", "S4"] }, { at: 9, press: ["S5"] }],
        expect: [{ at: 1, on: ["H1"] }, { at: 2, on: ["H1", "KM2"] }, { at: 3, on: ["KM2"] }, { at: 9, on: ["H2"] }] },
    ],
  };
}

/** 5. Éclairage va-et-vient (schéma développé) : la lampe s'allume quand les deux inverseurs sont dans la même position. */
export function twoWay(): IndustrialSchematic {
  const control: Control = { supply: ["L (phase)", "N"], top: [{ k: "fuse", tag: "F1", t: ["1", "2"] }], titles: ["Éclairage E1"], rungs: [
    [par([no("S1", ["1", "2"], "switch"), no("S2", ["1", "2"], "switch")], [nc("S1", ["1", "3"], "switch"), nc("S2", ["1", "3"], "switch")]), lamp("E1")],
  ] };
  return {
    key: "eclairage_va_et_vient", sheet: { title: "Éclairage va-et-vient : deux points de commande", subtitle: "S1 et S2 inverseurs (navettes 2 et 3) · E1 lampe · F1 protection du circuit", control },
    scenarios: [{ name: "Chaque inverseur change l'état de la lampe", actions: [{ at: 0 }, { at: 1, press: ["S1"] }, { at: 2, press: ["S2"] }, { at: 3, release: ["S1"] }],
      expect: [{ at: 0, on: ["E1"] }, { at: 1, on: [] }, { at: 2, on: ["E1"] }, { at: 3, on: [] }] }],
  };
}

/** 6. Télérupteur : chaque impulsion sur un bouton-poussoir (ou le module connecté) inverse l'état de l'éclairage. */
export function impulseRelay(): IndustrialSchematic {
  const control: Control = { supply: ["L (phase)", "N"], top: [{ k: "fuse", tag: "F1", t: ["1", "2"] }], titles: ["Bobine du télérupteur", "Éclairage"], rungs: [
    [par([no("S1", ["13", "14"])], [no("S2", ["13", "14"])], [no("KA1", ["13", "14"], "push")]), coil("KL1", "impulse")],
    [no("KL1", ["1", "2"], "aux"), lamp("E1")],
  ] };
  return {
    key: "domotique_telerupteur", sheet: { title: "Télérupteur commandé par boutons-poussoirs et module connecté", subtitle: "S1, S2 boutons-poussoirs · KA1 contact du module connecté · KL1 télérupteur · E1 éclairage", control },
    scenarios: [{ name: "Impulsions successives : allumé, éteint, allumé", actions: [{ at: 0, press: ["S1"] }, { at: 1, release: ["S1"] }, { at: 2, press: ["S2"] }, { at: 3, release: ["S2"] }, { at: 4, press: ["KA1"] }, { at: 5, release: ["KA1"] }],
      expect: [{ at: 0, on: ["E1", "KL1"] }, { at: 1, on: ["E1", "KL1"] }, { at: 2, on: [] }, { at: 3, on: [] }, { at: 4, on: ["E1", "KL1"] }, { at: 5, on: ["E1", "KL1"] }] }],
  };
}

export const INDUSTRIAL: Record<string, (p?: Record<string, number | string>) => IndustrialSchematic> = {
  demarrage_direct: () => directStart(true),
  inversion_sens: () => reversing(),
  etoile_triangle: (p) => starDelta(Number(p?.t ?? 5)),
  monte_charge: () => hoist(),
  eclairage_va_et_vient: () => twoWay(),
  domotique_telerupteur: () => impulseRelay(),
};
