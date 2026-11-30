"""
Étape 2 de la photothèque : publication des photos validées une par une après contrôle visuel des planches.
Usage : python3 scripts/catalogue/approve.py <dossier candidats> [<dossier candidats> ...]
Lit data/catalogue/photos-validation.json : {clé: {"accept": [n, ...], "reason": "marquage lu / boîtier", "reject": "motif"}}
→ copie les photos acceptées dans public/catalogue/photos/ et écrit data/catalogue/photos.json (auteur, licence, source
conservés). Une clé sans photo acceptée garde son motif de refus dans le fichier de validation (traçabilité).
"""
import json, os, shutil, sys
ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
VAL = os.path.join(ROOT, "data", "catalogue", "photos-validation.json")
OUT = os.path.join(ROOT, "data", "catalogue", "photos.json")
PUB = os.path.join(ROOT, "public", "catalogue", "photos")

def main(dirs):
    val = json.load(open(VAL))
    cands = {}
    for d in dirs:
        p = os.path.join(d, "candidates.json")
        if os.path.exists(p):
            for k, v in json.load(open(p)).items(): cands[k] = (d, v)
    os.makedirs(PUB, exist_ok=True)
    photos = json.load(open(OUT)) if os.path.exists(OUT) else {}
    for key, dec in val.items():
        if not dec.get("accept"): photos.pop(key, None); continue
        if key not in cands: raise SystemExit(f"{key} : candidats introuvables")
        d, v = cands[key]; got = []
        for n in dec["accept"]:
            c = next(x for x in v["candidates"] if x["n"] == n)
            shutil.copyfile(os.path.join(d, c["file"]), os.path.join(PUB, c["file"]))
            got.append({k: c[k] for k in ("file", "title", "author", "license", "license_url", "source", "description", "w", "h")} | {"validation": dec["reason"]})
        photos[key] = got
    json.dump(photos, open(OUT, "w"), ensure_ascii=False, indent=1)
    print(len(photos), "références illustrées ;", sum(len(v) for v in photos.values()), "photos")

if __name__ == "__main__":
    main(sys.argv[1:])
