"""CATH, SCOP and Pfam for each chosen chain, from the RCSB Data API, with
Pfam short names from InterPro. Writes annot.json: pdb -> {cath:[c,a,t,h],
scop:[class, fold, superfamily, family], pfam:[short names]}."""
import json, sys, time, urllib.request, collections
d = sys.argv[1]
chains = json.load(open(f"{d}/chains.json"))
todo = sorted(p for p, c in chains.items() if c["match"] >= 1)
Q = """query($ids:[String!]!){ entries(entry_ids:$ids){ rcsb_id polymer_entities{
  rcsb_polymer_entity_annotation{ type annotation_id name }
  polymer_entity_instances{ rcsb_polymer_entity_instance_container_identifiers{ auth_asym_id }
    rcsb_polymer_instance_annotation{ type annotation_id name annotation_lineage{ name depth } } } } } }"""
UA = {"User-Agent": "adam2-cluster-builder"}
def post(ids):
    body = json.dumps({"query": Q, "variables": {"ids": ids}}).encode()
    for _ in range(3):
        try: return json.load(urllib.request.urlopen(urllib.request.Request("https://data.rcsb.org/graphql", body, {**UA, "Content-Type": "application/json"}), timeout=120))
        except Exception as e: print("retry", e); time.sleep(5)
    return {}
def lineage(a, n):
    lin = sorted(a.get("annotation_lineage") or [], key=lambda x: x["depth"])
    names = [x["name"] for x in lin][:n]
    return names + [None] * (n - len(names))
out, pf_ids = {}, set()
for i in range(0, len(todo), 100):
    for e in ((post(todo[i:i+100]).get("data") or {}).get("entries") or []):
        if not e: continue
        want = chains[e["rcsb_id"]]["chain"]
        rec = {"cath": None, "scop": None, "pfam": []}
        for ent in e["polymer_entities"] or []:
            insts = ent.get("polymer_entity_instances") or []
            mine = [x for x in insts if (x["rcsb_polymer_entity_instance_container_identifiers"] or {}).get("auth_asym_id") == want]
            if not mine: continue
            for a in ent.get("rcsb_polymer_entity_annotation") or []:
                if a["type"] == "Pfam": rec["pfam"].append(a["annotation_id"]); pf_ids.add(a["annotation_id"])
            for a in mine[0].get("rcsb_polymer_instance_annotation") or []:
                if a["type"] == "CATH" and not rec["cath"]: rec["cath"] = lineage(a, 4)
                if a["type"] == "SCOP" and not rec["scop"]: rec["scop"] = lineage(a, 4)
        out[e["rcsb_id"]] = rec
    time.sleep(0.5)
short = {}
for pf in sorted(pf_ids):
    try:
        m = json.load(urllib.request.urlopen(urllib.request.Request(f"https://www.ebi.ac.uk/interpro/api/entry/pfam/{pf}", headers=UA), timeout=60))["metadata"]
        short[pf] = (m.get("name") or {}).get("short") or pf
    except Exception: short[pf] = pf
    time.sleep(0.2)
for r in out.values(): r["pfam"] = sorted({short.get(p, p) for p in r["pfam"]})
json.dump(out, open(f"{d}/annot.json", "w"), indent=0)
c = collections.Counter()
for r in out.values():
    c["cath"] += bool(r["cath"]); c["scop"] += bool(r["scop"]); c["pfam"] += bool(r["pfam"])
print("chains annotated:", len(out), dict(c), " pfam families:", len(short))
