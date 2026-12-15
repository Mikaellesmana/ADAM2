"""Greedy centroid clustering on TM-score normalised by the longer chain.
argv: dir, threshold [, write]"""
import json, sys, collections
d, T = sys.argv[1], float(sys.argv[2])
WRITE = len(sys.argv) > 3
P = json.load(open(f"{d}/pairs.json"))
ca = json.load(open(f"{d}/ca.json")); annot = json.load(open(f"{d}/annot.json"))
nb = collections.defaultdict(dict)
for a, b, t1, t2, rmsd in P["pairs"]:
    s = min(t1, t2)
    if s >= T: nb[a][b] = s; nb[b][a] = s
left = set(P["chains"]); clusters = []
while left:
    # representative: most neighbours still unassigned, then highest mean TM, then name
    rep = max(left, key=lambda k: (sum(1 for x in nb[k] if x in left), sum(v for x, v in nb[k].items() if x in left), k))
    members = [rep] + sorted((x for x in nb[rep] if x in left), key=lambda x: -nb[rep][x])
    left -= set(members); clusters.append(members)
clusters.sort(key=lambda m: (-len(m), m[0]))
sizes = [len(m) for m in clusters]
multi = [m for m in clusters if len(m) > 1]
def purity(level):   # share of annotated members agreeing with the cluster's commonest value
    agree = tot = 0
    for m in multi:
        vals = [tuple((annot.get(k, {}).get(level) or [None]*4)[:2 if level == "scop" else 3]) for k in m]
        vals = [v for v in vals if v[0]]
        if len(vals) < 2: continue
        agree += collections.Counter(vals).most_common(1)[0][1]; tot += len(vals)
    return f"{agree}/{tot} = {agree/max(tot,1):.0%}"
print(f"threshold {T}: clusters {len(clusters)}  with 2+ chains {len(multi)} covering {sum(len(m) for m in multi)} chains  singletons {sizes.count(1)}")
print("  largest:", sizes[:12])
print("  CATH topology agreement inside clusters:", purity("cath"), "  SCOP fold agreement:", purity("scop"))
if WRITE:
    json.dump({"threshold": T, "clusters": clusters, "nb": {k: nb[k] for k in P["chains"]}}, open(f"{d}/clusters.json", "w"))
    print("wrote clusters.json")
