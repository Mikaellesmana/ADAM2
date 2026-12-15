"""Write cluster_list.json and cluster_detail.json (same fields the site
already reads) from clusters.json + annot.json + meta.json.
Clusters with 2+ structures only, numbered by size (largest = 1).
argv: dir, output dir"""
import json, sys, collections
d, outdir = sys.argv[1], sys.argv[2]
C = json.load(open(f"{d}/clusters.json"))
annot = json.load(open(f"{d}/annot.json"))
chains = json.load(open(f"{d}/chains.json"))
M = json.load(open(f"{d}/meta.json"))
cites = {k: set(v) - {""} for k, v in M["cites"].items()}
nb = C["nb"]

import re
PLACEHOLDER = re.compile(r"^(chain\b|chain:)", re.I)   # CATH's unnamed superfamilies ("Chain A", "Chain A, domain 2")
def fields(a):
    cath = [None if v and PLACEHOLDER.match(v) else v for v in ((a or {}).get("cath") or [None] * 4)]
    scop = (a or {}).get("scop") or [None] * 4
    return {"cath_c": cath[0], "cath_a": cath[1], "cath_t": cath[2], "cath_h": cath[3],
            "scop_c": scop[0], "scop_f1": scop[1], "scop_s": scop[2], "scop_f2": scop[3]}

clusters = [m for m in C["clusters"] if len(m) >= 2]
lst, detail = [], {}
for n, members in enumerate(clusters, 1):
    rep = members[0]
    entries = []
    for k in members:
        a = annot.get(k, {})
        entries.append({"pdb_id": k, "chain": chains[k]["chain"], "seq_count": len(cites.get(k, ())),
                        "pfam_domains": " ".join(a.get("pfam") or []) or None, **fields(a),
                        "tm_to_rep": 1.0 if k == rep else round(nb[rep][k], 3),
                        "method": chains[k].get("method"), "title": chains[k].get("title")})
    # summary: the representative's value, else the commonest among members
    summ = {}
    for key in ("cath_c", "cath_a", "cath_t", "cath_h", "scop_c", "scop_f1", "scop_s", "scop_f2"):
        rv = entries[0][key]
        if rv: summ[key] = rv; continue
        vals = [e[key] for e in entries if e[key]]
        summ[key] = collections.Counter(vals).most_common(1)[0][0] if vals else None
    pf = collections.Counter(p for e in entries for p in (e["pfam_domains"] or "").split())
    pfam = " ".join(p for p, _ in pf.most_common()) or None
    seqs = set().union(*(cites.get(k, set()) for k in members))
    row = {"cluster_id": n, "pdb_id": rep + chains[rep]["chain"], "seq_count": len(seqs),
           "pfam_domain": pfam, **summ}
    lst.append(row)
    detail[str(n)] = {**row, "pfam_count": len(pf), "entries": entries}

json.dump(lst, open(f"{outdir}/cluster_list.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
json.dump(detail, open(f"{outdir}/cluster_detail.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
tot = sum(len(m) for m in clusters)
print(f"clusters {len(lst)}  structures {tot}  sum seq_count {sum(r['seq_count'] for r in lst)}")
print("no CATH class:", sum(1 for r in lst if not r["cath_c"]), " no SCOP class:", sum(1 for r in lst if not r["scop_c"]), " no Pfam:", sum(1 for r in lst if not r["pfam_domain"]))
print("seq_count 0:", sum(1 for r in lst if not r["seq_count"]))
