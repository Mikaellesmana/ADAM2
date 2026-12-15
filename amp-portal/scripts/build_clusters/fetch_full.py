"""Full-atom model-1 chains of every cluster member, for the Foldseek
structure-search database. Files: AC_001-1FD4.cif (cluster, PDB entry).
argv: cluster_detail.json, output dir"""
import json, os, sys, time, urllib.request, urllib.parse, concurrent.futures as cf
detail = json.load(open(sys.argv[1], encoding="utf-8"))
out = sys.argv[2]; os.makedirs(out, exist_ok=True)
jobs = [(f"AC_{int(cid):03d}-{e['pdb_id']}", e["pdb_id"], e["chain"]) for cid, c in detail.items() for e in c["entries"]]
def get(job):
    name, pdb, chain = job
    dest = os.path.join(out, name + ".cif")
    if os.path.exists(dest) and os.path.getsize(dest) > 0: return name, "cached"
    q = urllib.parse.urlencode({"auth_asym_id": chain, "model_nums": 1, "encoding": "cif"})
    for _ in range(3):
        try:
            data = urllib.request.urlopen(urllib.request.Request(f"https://models.rcsb.org/v1/{pdb.lower()}/atoms?{q}", headers={"User-Agent": "adam2-cluster-builder"}), timeout=120).read()
            if b"_atom_site." not in data: return name, "no atoms"
            open(dest, "wb").write(data); return name, "ok"
        except Exception as e: err = str(e); time.sleep(3)
    return name, "error " + err
with cf.ThreadPoolExecutor(6) as ex: res = list(ex.map(get, jobs))
from collections import Counter
print("chains:", len(jobs), dict(Counter(r.split()[0] for _, r in res)))
print("size MB:", round(sum(os.path.getsize(os.path.join(out, f)) for f in os.listdir(out)) / 1e6, 1))
