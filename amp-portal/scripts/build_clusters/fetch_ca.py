"""Download CA atoms (model 1) of each chosen chain from the RCSB ModelServer.
Writes ca.json: pdb -> {chain, seq (from the CA residues), xyz [[x,y,z],...]}.
Only chains matched to the citing peptide (match >= 1) are fetched."""
import json, sys, time, urllib.request, urllib.parse, concurrent.futures as cf
d = sys.argv[1]
chains = json.load(open(f"{d}/chains.json"))
THREE = {"ALA":"A","ARG":"R","ASN":"N","ASP":"D","CYS":"C","GLN":"Q","GLU":"E","GLY":"G","HIS":"H","ILE":"I","LEU":"L","LYS":"K","MET":"M","PHE":"F","PRO":"P","SER":"S","THR":"T","TRP":"W","TYR":"Y","VAL":"V"}

def parse(text):
    cols, seq, xyz, seen = [], [], [], set()
    for line in text.splitlines():
        if line.startswith("_atom_site."): cols.append(line[11:].strip()); continue
        if cols and (line.startswith("ATOM") or line.startswith("HETATM")):
            f = line.split()
            if f[cols.index("label_atom_id")] != "CA": continue
            key = (f[cols.index("label_seq_id")], f[cols.index("pdbx_PDB_ins_code")] if "pdbx_PDB_ins_code" in cols else "")
            if key in seen: continue          # alternate locations
            seen.add(key)
            seq.append(THREE.get(f[cols.index("label_comp_id")], "X"))
            xyz.append([float(f[cols.index(c)]) for c in ("Cartn_x", "Cartn_y", "Cartn_z")])
    return "".join(seq), xyz

def get(item):
    pid, c = item
    q = urllib.parse.urlencode({"auth_asym_id": c["chain"], "label_atom_id": "CA", "model_nums": 1, "encoding": "cif"})
    url = f"https://models.rcsb.org/v1/{pid.lower()}/atoms?{q}"
    for attempt in range(3):
        try:
            text = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "adam2-cluster-builder"}), timeout=120).read().decode()
            s, xyz = parse(text)
            return pid, {"chain": c["chain"], "seq": s, "xyz": xyz}
        except Exception as e:
            err = str(e); time.sleep(3)
    return pid, {"error": err}

todo = [(p, c) for p, c in chains.items() if c["match"] >= 1]
out = {}
with cf.ThreadPoolExecutor(6) as ex:
    for i, (pid, r) in enumerate(ex.map(get, todo)):
        out[pid] = r
json.dump(out, open(f"{d}/ca.json", "w"))
ok = [r for r in out.values() if r.get("xyz")]
print("chains requested:", len(todo), " with CA atoms:", len(ok), " failed:", sum(1 for r in out.values() if "error" in r), " empty:", sum(1 for r in out.values() if "error" not in r and not r["xyz"]))
print("CA count: min", min(len(r["xyz"]) for r in ok), "max", max(len(r["xyz"]) for r in ok))
