"""Fetch RCSB metadata for every PDB ID cited in ADAM2 v5 peptide_records.csv:
polymer chains (sequence, type), method, atom count. Writes meta.json.
argv: peptide_records.csv, out dir"""
import csv, sys, re, json, time, collections, urllib.request
csv.field_size_limit(10**9)
src, out = sys.argv[1], sys.argv[2]
rows = list(csv.DictReader(open(src, encoding="utf-8-sig", newline="")))
mol = {m["molecule_id"]: m["sequence"] for m in csv.DictReader(open(src.replace("peptide_records.csv", "molecules.csv"), encoding="utf-8-sig", newline=""))}
cites = collections.defaultdict(set)     # pdb -> molecule sequences citing it
adam_of = collections.defaultdict(set)   # pdb -> adam_ids citing it
for r in rows:
    seq = re.sub(r"\s", "", mol.get(r["molecule_id"]) or "").upper()
    for p in set(re.findall(r"\b[0-9][A-Z0-9]{3}\b", (r.get("pdb_ids") or "").upper())): adam_of[p].add(r["adam_id"])
    for p in set(re.findall(r"\b[0-9][A-Z0-9]{3}\b", (r.get("pdb_ids") or "").upper())):
        cites[p].add(seq)
ids = sorted(cites)
Q = """query($ids:[String!]!){ entries(entry_ids:$ids){ rcsb_id
  rcsb_entry_info{ deposited_atom_count experimental_method resolution_combined polymer_entity_count_protein }
  struct{ title }
  polymer_entities{ rcsb_id entity_poly{ pdbx_seq_one_letter_code_can rcsb_entity_polymer_type pdbx_strand_id rcsb_sample_sequence_length } } } }"""
meta = {}
for i in range(0, len(ids), 100):
    batch = ids[i:i + 100]
    body = json.dumps({"query": Q, "variables": {"ids": batch}}).encode()
    req = urllib.request.Request("https://data.rcsb.org/graphql", body, {"Content-Type": "application/json", "User-Agent": "adam2-cluster-builder"})
    for attempt in range(3):
        try:
            data = json.load(urllib.request.urlopen(req, timeout=120)); break
        except Exception as e:
            print("retry", i, e); time.sleep(5)
    for e in (data.get("data") or {}).get("entries") or []:
        if e: meta[e["rcsb_id"]] = e
    time.sleep(0.5)
missing = [p for p in ids if p not in meta]
json.dump({"meta": meta, "cites": {k: sorted(v) for k, v in cites.items()}, "missing": missing, "adam_of": {k: sorted(v, key=int) for k, v in adam_of.items()}}, open(f"{out}/meta.json", "w"))
atoms = [ (m["rcsb_entry_info"] or {}).get("deposited_atom_count") or 0 for m in meta.values()]
meth = collections.Counter((m["rcsb_entry_info"] or {}).get("experimental_method") for m in meta.values())
print("cited IDs:", len(ids), " found at RCSB:", len(meta), " not found (obsolete/typo):", len(missing), missing[:10])
print("methods:", dict(meth))
print("total deposited atoms:", sum(atoms), " largest entries:", sorted(atoms)[-5:])
