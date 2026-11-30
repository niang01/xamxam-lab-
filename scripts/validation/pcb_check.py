"""Relecture indépendante des fichiers de fabrication produits par XAM-XAM LAB (outils libres : gerbonara, kiutils).
Usage : python pcb_check.py <dossier> → JSON {couche: {objets, emprise}, drill: {trous}, kicad: {empreintes, pistes, vias}}"""
import json, os, sys
from gerbonara import GerberFile, ExcellonFile
from kiutils.board import Board

d = sys.argv[1]; out = {}
for f in sorted(os.listdir(d)):
    p = os.path.join(d, f)
    if f.endswith((".gtl", ".gbl", ".gts", ".gbs", ".gto", ".gm1")):
        g = GerberFile.open(p)
        objs = list(g.objects)
        (x0, y0), (x1, y1) = g.bounding_box()
        out[f] = {"objects": len(objs), "flashes": sum(1 for o in objs if type(o).__name__ == "Flash"), "lines": sum(1 for o in objs if type(o).__name__ == "Line"), "bbox": [round(x0, 3), round(y0, 3), round(x1, 3), round(y1, 3)]}
    elif f.endswith(".drl"):
        e = ExcellonFile.open(p)
        out[f] = {"holes": len(list(e.drills())), "tools": sorted({round(h.tool.diameter, 3) for h in e.drills()})}
    elif f.endswith(".kicad_pcb"):
        b = Board.from_file(p)
        out[f] = {"footprints": len(b.footprints), "segments": sum(1 for x in b.traceItems if type(x).__name__ == "Segment"), "vias": sum(1 for x in b.traceItems if type(x).__name__ == "Via"), "nets": len(b.nets)}
print(json.dumps(out))
