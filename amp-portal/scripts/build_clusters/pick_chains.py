"""For each cited PDB entry, pick the protein chain that is the ADAM peptide.
Match order: exact sequence, then the peptide inside the chain or the chain
inside the peptide (with the overlap at least 80% of the shorter one), then
(fallback) the shortest protein chain. Writes chains.json."""
import json, sys, collections
d = sys.argv[1]
M = json.load(open(f"{d}/meta.json"))
meta, cites = M["meta"], M["cites"]
picked, how = {}, collections.Counter()
for pid, e in meta.items():
    ents = [p for p in e.get("polymer_entities") or [] if (p.get("entity_poly") or {}).get("rcsb_entity_polymer_type") == "Protein"]
    if not ents: how["no protein chain"] += 1; continue
    peps = [s for s in cites.get(pid, []) if s]
    best = None
    for ent in ents:
        ep = ent["entity_poly"]
        s = (ep.get("pdbx_seq_one_letter_code_can") or "").replace("\n", "").upper()
        chain = (ep.get("pdbx_strand_id") or "A").split(",")[0]
        for pep in peps:
            if s == pep: score = (3, -len(s))
            elif pep in s and len(pep) >= 0.8 * len(s): score = (2, -len(s))
            elif s in pep and len(s) >= 0.8 * len(pep): score = (2, -len(s))
            elif pep in s or s in pep: score = (1, -len(s))
            else: continue
            if best is None or score > best[0]: best = (score, chain, s, ent["rcsb_id"])
    if best is None:
        ent = min(ents, key=lambda x: x["entity_poly"].get("rcsb_sample_sequence_length") or 9999)
        ep = ent["entity_poly"]
        best = ((0, 0), (ep.get("pdbx_strand_id") or "A").split(",")[0], (ep.get("pdbx_seq_one_letter_code_can") or "").replace("\n", ""), ent["rcsb_id"])
    how[{3: "exact sequence", 2: "peptide ~ chain (>=80%)", 1: "partial overlap", 0: "no match: shortest protein chain"}[best[0][0]]] += 1
    picked[pid] = {"chain": best[1], "sequence": best[2], "entity": best[3], "match": best[0][0],
                   "method": (e.get("rcsb_entry_info") or {}).get("experimental_method"), "title": (e.get("struct") or {}).get("title")}
json.dump(picked, open(f"{d}/chains.json", "w"), indent=0)
L = [len(v["sequence"]) for v in picked.values()]
print("entries with a chosen chain:", len(picked)); print(dict(how))
print("chain length: min", min(L), "median", sorted(L)[len(L)//2], "max", max(L), " >200 residues:", sum(1 for x in L if x > 200))
