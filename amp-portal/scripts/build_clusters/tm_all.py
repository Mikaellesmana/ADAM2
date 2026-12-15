"""All-vs-all TM-align over the chosen chains.
A pair is aligned only if the shorter chain is at least half the longer one
(otherwise the TM-score normalised by the longer chain cannot reach 0.5).
Writes pairs.json: [[a, b, tm_by_a, tm_by_b, rmsd], ...] for pairs with
max(tm) >= 0.3. argv: dir, [sample_size for a timing run]"""
import json, sys, time, os, itertools, multiprocessing as mp
import numpy as np
d = sys.argv[1]
SAMPLE = int(sys.argv[2]) if len(sys.argv) > 2 else 0
ca = {k: v for k, v in json.load(open(f"{d}/ca.json")).items() if v.get("xyz") and len(v["xyz"]) >= 5}
keys = sorted(ca)
if SAMPLE: keys = keys[:SAMPLE]
X = {k: np.array(ca[k]["xyz"], dtype=float) for k in keys}
S = {k: ca[k]["seq"] for k in keys}

def work(chunk):
    from tmtools import tm_align
    out = []
    for a, b in chunk:
        r = tm_align(X[a], X[b], S[a], S[b])
        if max(r.tm_norm_chain1, r.tm_norm_chain2) >= 0.3:
            out.append([a, b, round(r.tm_norm_chain1, 4), round(r.tm_norm_chain2, 4), round(r.rmsd, 3)])
    return out

if __name__ == "__main__":
    L = {k: len(S[k]) for k in keys}
    pairs = [(a, b) for a, b in itertools.combinations(keys, 2) if min(L[a], L[b]) >= 0.5 * max(L[a], L[b])]
    # long pairs first so the slow ones spread across workers
    pairs.sort(key=lambda p: -(L[p[0]] * L[p[1]]))
    chunks = [pairs[i::400] for i in range(400)]
    t = time.time()
    with mp.Pool(max(1, os.cpu_count() - 1)) as pool:
        res = [x for part in pool.imap_unordered(work, chunks) for x in part]
    print(f"chains {len(keys)}  pairs aligned {len(pairs)}  kept (tm>=0.3) {len(res)}  time {time.time()-t:.0f}s  cpus {os.cpu_count()}")
    if not SAMPLE:
        json.dump({"chains": keys, "pairs": res}, open(f"{d}/pairs.json", "w"))
