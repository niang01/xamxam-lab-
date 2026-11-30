"""Bilan du catalogue par filière (docs/CATALOGUE_BILAN.md), calculé sur data/catalogue/references.json.
Filières et disciplines lues dans src/lib/library.ts (source unique). Usage : python3 scripts/catalogue/report.py"""
import json, os, re, datetime
ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
refs = json.load(open(os.path.join(ROOT, "data/catalogue/references.json")))
lib = open(os.path.join(ROOT, "src/lib/library.ts"), encoding="utf-8").read()
fil = re.findall(r'\{ key: "([a-z_]+)", label: "([^"]+)", disciplines: \[([^\]]*)\] \}', lib)
def stats(rs):
    return [len(rs), sum(1 for r in rs if r.get("photos")), sum(1 for r in rs if r.get("datasheet")), sum(1 for r in rs if r.get("pins")), sum(1 for r in rs if r.get("model3d")), sum(1 for r in rs if r.get("manufacturer"))]
L = ["# Bilan du catalogue de références par filière", "",
     f"Calculé le {datetime.date.today().strftime('%d/%m/%Y')} par `scripts/catalogue/report.py` sur `data/catalogue/references.json` ({len(refs)} références). "
     "Une référence peut relever de plusieurs filières (discipline partagée). Aucune valeur n'est estimée : ce sont des comptages. « Fiche technique » = lien fourni par la bibliothèque KiCad (disponibilité du lien non vérifiée ici).", "",
     "| Filière | Références | Avec photo validée | Avec fiche technique (lien) | Avec brochage | Avec modèle 3D | Avec fabricant |", "|---|---:|---:|---:|---:|---:|---:|"]
for key, label, ds in fil:
    d = re.findall(r'"([a-z_]+)"', ds)
    s = stats([r for r in refs if r["discipline"] in d])
    L.append(f"| {label} | " + " | ".join(str(x) for x in s) + " |")
L.append("| **Total (sans doublon)** | " + " | ".join(f"**{x}**" for x in stats(refs)) + " |")
L += ["", "## Références par discipline", "", "| Discipline | Références | Photos | Fiches |", "|---|---:|---:|---:|"]
for d in sorted({r["discipline"] for r in refs}):
    s = stats([r for r in refs if r["discipline"] == d]); L.append(f"| {d} | {s[0]} | {s[1]} | {s[2]} |")
L += ["", "## Filières sans aucune référence", ""]
empty = [label for key, label, ds in fil if not any(r["discipline"] in re.findall(r'"([a-z_]+)"', ds) for r in refs)]
L += [f"- {x}" for x in empty] or ["- Aucune"]
L += ["", "Photos : validation visuelle consignée dans `data/catalogue/photos-validation.json` (motif d'acceptation ou de refus pour chaque référence contrôlée)."]
open(os.path.join(ROOT, "docs/CATALOGUE_BILAN.md"), "w").write("\n".join(L) + "\n")
print("\n".join(L[4:30]))
