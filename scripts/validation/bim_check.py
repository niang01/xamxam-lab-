"""Relecture indépendante d'une maquette IFC et d'un plan DXF produits par XAM-XAM LAB (ifcopenshell, ezdxf).
Usage : python bim_check.py <fichier.ifc> <fichier.dxf>
→ JSON {ifc: {schema, erreurs de validation, nombre d'entités par type, volumes géométriques}, dxf: {erreurs d'audit, entités par calque}}"""
import json, sys, logging
import ifcopenshell, ifcopenshell.validate, ifcopenshell.geom, ifcopenshell.util.shape
import ezdxf

ifc_path, dxf_path = sys.argv[1], sys.argv[2]
f = ifcopenshell.open(ifc_path)
log = logging.getLogger("v"); log.setLevel(logging.ERROR)
class H(logging.Handler):
    def __init__(self): super().__init__(); self.n = []
    def emit(self, r): self.n.append(r.getMessage()[:300])
h = H(); log.addHandler(h)
ifcopenshell.validate.validate(f, log, express_rules=True)
types = {}
for t in ["IfcProject", "IfcSite", "IfcBuilding", "IfcBuildingStorey", "IfcWall", "IfcOpeningElement", "IfcDoor", "IfcWindow", "IfcSlab", "IfcStair", "IfcRoof", "IfcRelVoidsElement", "IfcRelFillsElement"]:
    types[t] = len(f.by_type(t))
s = ifcopenshell.geom.settings(); s.set("use-world-coords", True)
vol = {}
for el in f.by_type("IfcElement"):
    if el.is_a("IfcOpeningElement") or not el.Representation: continue
    sh = ifcopenshell.geom.create_shape(s, el)
    v = ifcopenshell.util.shape.get_volume(sh.geometry)
    zs = ifcopenshell.util.shape.get_vertices(sh.geometry)[:, 2]
    vol[el.Tag or el.GlobalId] = {"type": el.is_a(), "volume": round(float(v), 4), "zmin": round(float(zs.min()), 4), "zmax": round(float(zs.max()), 4)}
storeys = {st.Name: round(st.Elevation, 3) for st in f.by_type("IfcBuildingStorey")}
doc = ezdxf.readfile(dxf_path)
aud = doc.audit()
layers = {}
for e in doc.modelspace(): layers.setdefault(e.dxf.layer, {}).setdefault(e.dxftype(), 0); layers[e.dxf.layer][e.dxftype()] += 1
print(json.dumps({"ifc": {"schema": f.schema, "errors": h.n, "types": types, "elements": vol, "storeys": storeys}, "dxf": {"errors": len(aud.errors), "layers": layers}}, ensure_ascii=False))
