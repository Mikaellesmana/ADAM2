# Building the fold clusters

The Clustering List (`src/server/cluster_list.json`, `src/server/cluster_detail.json`)
and the Structure Search database are built from the experimental 3D structures
(PDB) that ADAM2 peptides cite. Re-run these steps when the database changes.

The steps work in one folder (`WORK` below, outside the repo) and need Python 3
with internet access to RCSB and InterPro. Only step 4 needs extra packages:

```powershell
python -m venv $WORK\venv
& $WORK\venv\Scripts\python.exe -m pip install tmtools numpy
```

| Step | Script | What it does |
|---|---|---|
| 1 | `fetch_meta.py <ADAM2_09_final\peptide_records.csv> <WORK>` | Every PDB ID in `pdb_ids`, the ADAM sequences citing it (from `molecules.csv`), and each entry's chains from the RCSB Data API → `meta.json` |
| 2 | `pick_chains.py <WORK>` | In each entry, the chain that is the ADAM peptide (same sequence, ≥80% overlap, or partial overlap). Entries with no matching chain are left out → `chains.json` |
| 3 | `fetch_ca.py <WORK>` | The CA atoms (model 1) of each chosen chain from the RCSB ModelServer → `ca.json` |
| 4 | `tm_all.py <WORK>` (venv Python) | All-vs-all TM-align (pairs whose lengths differ by more than 2× are skipped) → `pairs.json` (~8 min on 12 cores) |
| 5 | `cluster.py <WORK> 0.5 write` | Greedy centroid clustering on the TM-score normalised by the longer chain, at TM ≥ 0.5 → `clusters.json` |
| 6 | `fetch_annot.py <WORK>` | CATH and SCOP (RCSB) and Pfam (RCSB, short names from InterPro) for each chain → `annot.json` |
| 7 | `build_files.py <WORK> amp-portal\src\server` | Writes `cluster_list.json` and `cluster_detail.json`: clusters with 2+ structures, numbered by size |
| 8 | `fetch_full.py amp-portal\src\server\cluster_detail.json <WORK>\chains_full` | Full-atom chain of every cluster member, named `AC_001-1FD4.cif` |

Then rebuild the Structure Search database inside WSL (the server reads
`<SEARCH_TOOLS_DIR>/adam_db/cluster_struct_db`):

```sh
cd /opt/adam/adam_db
/opt/adam/foldseek/bin/foldseek createdb /mnt/c/.../chains_full cluster_struct_db
```

Restart the server afterwards: it reads the cluster files at start-up.

## Choices

- **Threshold TM ≥ 0.5** (the usual "same fold" cut-off). Inside the clusters
  99% of members agree on CATH topology and on SCOP fold (0.45: 97%, 0.6: 100%
  but many more singletons).
- **Representative**: the chain with the most neighbours at TM ≥ 0.5.
- **Summary CATH/SCOP**: the representative's value, else the commonest among
  members. CATH's placeholder names for unnamed superfamilies ("Chain A") are
  left empty. **Pfam**: every member's families, commonest first.
- **#SEQ**: distinct ADAM2 sequences whose records cite any member entry.
