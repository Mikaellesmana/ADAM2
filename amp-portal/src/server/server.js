const express   = require("express");
const cors      = require("cors");
const XLSX      = require("xlsx");
const fs        = require("fs");
const path      = require("path");
const https     = require("https");
const { spawn, execFileSync } = require("child_process");
try { process.loadEnvFile(path.join(__dirname, ".env")); } catch { /* no .env: Excel data, AI off */ }
const { inferOrigin, fillFromSequence, fillFromFamily } = require("./origin_curation");
const { createAssistant } = require("./assistant");
const aiInfo = require("./assistant_ai");
const researchResults = require("./research_results");
const esmOutputs = require("./esm_outputs");

const SERVER_DIR  = __dirname;
const PYTHON_DIR  = path.join(SERVER_DIR, "python");

const WSL_EXE      = "wsl.exe";
// Folder inside WSL holding foldseek/, mmseqs/ and adam_db/. SEARCH_TOOLS_DIR
// in .env overrides it (deploy/setup_server.ps1 installs them to /opt/adam).
const TOOLS_DIR    = (process.env.SEARCH_TOOLS_DIR || "/home/asus").replace(/\/+$/, "");
const FOLDSEEK_BIN = `${TOOLS_DIR}/foldseek/bin/foldseek`;
const MMSEQS_BIN   = `${TOOLS_DIR}/mmseqs/bin/mmseqs`;
const STRUCT_DB    = `${TOOLS_DIR}/adam_db/struct_db`;
const SEQ_DB       = `${TOOLS_DIR}/adam_db/seq_db`;
const WSL_TMP      = `${TOOLS_DIR}/adam_db/tmp`;

// "D:\Final Project\..." -> "/mnt/d/Final Project/..."
function winToWsl(p) {
  const abs = path.resolve(p);
  return "/mnt/" + abs[0].toLowerCase() + abs.slice(2).replace(/\\/g, "/");
}

console.log("Server directory:", SERVER_DIR);
console.log("Python directory:", PYTHON_DIR);

const app  = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json());

/* ===========================
   Load cluster JSON files
=========================== */
let clusterList   = [];
let clusterDetail = {};

const clusterListPath   = path.join(SERVER_DIR, "cluster_list.json");
const clusterDetailPath = path.join(SERVER_DIR, "cluster_detail.json");

if (fs.existsSync(clusterListPath)) {
  clusterList = JSON.parse(fs.readFileSync(clusterListPath, "utf8"));
  console.log(`Loaded cluster_list.json — ${clusterList.length} clusters`);
} else {
  console.warn("cluster_list.json not found — run: node scrape_clusters.js");
}

if (fs.existsSync(clusterDetailPath)) {
  clusterDetail = JSON.parse(fs.readFileSync(clusterDetailPath, "utf8"));
  console.log(`Loaded cluster_detail.json — ${Object.keys(clusterDetail).length} clusters`);
} else {
  console.warn("cluster_detail.json not found — run: node scrape_clusters.js");
}

/* ===========================
   Load peptide database: PostgreSQL (ADAM2, 09_final) or Excel
=========================== */
// DATA_SOURCE=postgres in .env reads the ADAM2 PostgreSQL database through
// pg_source.js, which returns rows with the Excel file's column names. If the
// database cannot be reached the server falls back to the Excel file, so the
// site always starts.
const EXCEL_FILE = "ADAM2_database_57385.xlsx";

function loadRows() {
  if ((process.env.DATA_SOURCE || "").trim().toLowerCase() === "postgres") {
    const { describe } = require("./pg_source");
    try {
      const out = execFileSync(process.execPath, [path.join(SERVER_DIR, "pg_source.js")],
        { encoding: "utf8", maxBuffer: 1024 * 1024 * 1024, timeout: 120000, stdio: ["ignore", "pipe", "pipe"] });
      return { rows: JSON.parse(out), source: describe() };
    } catch (e) {
      const why = String(e.stderr || e.message || e).trim().split("\n")[0];
      console.warn(`PostgreSQL unavailable (${why}) — falling back to ${EXCEL_FILE}`);
    }
  }
  const workbook = XLSX.readFile(path.join(SERVER_DIR, EXCEL_FILE));
  // The current file keeps its rows in a "peptides" sheet and a column
  // dictionary in a second "fields" sheet; the older ADAMV2(2).xlsx had a single
  // sheet. Taking the first sheet picks the right one in both.
  return { rows: XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]), source: EXCEL_FILE };
}

// The measured values (MIC, IC50, CC50, % hemolysis …) the curation read out of
// the source databases' free text. They live in the delivered database's
// bioactivities table, which the Excel file does not have, so this is loaded
// only from PostgreSQL and the peptide page simply leaves the section out when
// it is empty. 85k small rows, read once at startup like everything else.
function loadActivities() {
  if ((process.env.DATA_SOURCE || "").trim().toLowerCase() !== "postgres") return [];
  try {
    const out = execFileSync(process.execPath, [path.join(SERVER_DIR, "pg_source.js"), "--activities"],
      { encoding: "utf8", maxBuffer: 1024 * 1024 * 1024, timeout: 120000, stdio: ["ignore", "pipe", "pipe"] });
    return JSON.parse(out);
  } catch (e) {
    const why = String(e.stderr || e.message || e).trim().split("\n")[0];
    console.warn(`Measured activities unavailable (${why}) — peptide pages will omit the section`);
    return [];
  }
}

console.log("Loading peptide database...");
const { rows: rawRows, source: DATA_SOURCE } = loadRows();
console.log(`Data source: ${DATA_SOURCE}`);

const activitiesById = new Map();
for (const row of loadActivities()) {
  const key = Number(row.adam_id);
  const { adam_id, ...rest } = row;
  if (!activitiesById.has(key)) activitiesById.set(key, []);
  activitiesById.get(key).push(rest);
}
if (activitiesById.size) {
  const total = [...activitiesById.values()].reduce((n, rows) => n + rows.length, 0);
  console.log(`Measured activities: ${total.toLocaleString()} values for ${activitiesById.size.toLocaleString()} records`);
}

// ADAM2_database_57385.xlsx names its columns in lower-case snake_case where
// ADAMV2(2).xlsx capitalised them ("peptide_name" vs "Peptide_Name"). Folding
// each row's keys to lower case lets the mapping below read either file
// unchanged — the same case-insensitive approach common.py takes on the Python
// side. The API shape it produces is deliberately unchanged, so the frontend
// and every endpoint below carry on reading the same field names.
// The molecular target (shown as "Molecular target", kept as Binding_Target in
// the API) is free text copied from DRAMP and DBAASP. Tidy it for display and
// search without touching the delivered database: a "Not given" placeholder
// becomes empty, two misspellings of "membrane" are corrected (so a search for
// "membrane" finds them), and an all-lower-case first word is capitalised so
// "membrane" and "Membrane" read the same. Mixed-case names such as "pUL84",
// "mRNA" or "gp41" are left as they are.
function cleanTarget(value) {
  if (value === null || value === undefined) return null;
  let text = String(value).trim();
  if (!text || /^not given$/i.test(text)) return null;
  text = text.replace(/\bmembra(?:nc|bc)e\b/gi, (m) => (m[0] === "M" ? "Membrane" : "membrane"));
  return text.replace(/^[a-z]+\b/, (w) => w[0].toUpperCase() + w.slice(1));
}

const peptides = rawRows.map(raw => {
  const r = Object.create(null);
  for (const key of Object.keys(raw)) r[key.trim().toLowerCase()] = raw[key];

  return {
    Adam_ID:                 r["adam_id"]               ?? null,
    Peptide_Name:            r["peptide_name"]          ?? null,
    Source:                  r["source_organism"]       ?? null,
    Source_Category:         r["source_category"]       ?? null,
    Source_Databases:        r["source_databases"]      ?? null,
    // The PostgreSQL database has no free-text taxonomy; its curated `taxon` group
    // ("Amphibian", "Plant", …) fills the field instead.
    Tax:                     r["taxonomy"]              ?? r["taxon"] ?? null,
    Uniprot:                 r["uniprot_id"]            ?? null,
    PDB:                     r["pdb_id"]                ?? null,
    Targets:                 r["target_organism"]       ?? null,
    Sequence:                r["sequence"]              ?? null,
    Sequence_Length:         r["length"]                ?? null,
    // Hard-coded null previously because ADAMV2(2).xlsx had no such column;
    // the current file carries it for 4,865 entries.
    Swiss_Prot_Entry:        r["swiss_prot_entry"]      ?? null,
    Family:                  r["protein_family"]        ?? null,
    Gene:                    r["gene"]                  ?? null,
    Activity:                r["activity"]              ?? null,
    Protein_existence:       r["protein_existence"]     ?? null,
    Structure:               r["structure"]             ?? null,
    Structure_Description:   r["structure_description"] ?? null,
    Comments:                r["comments"]              ?? null,
    Hemolytic_activity:      r["hemolytic_activity"]    ?? null,
    Linear_Cyclic_Branched:  r["linear_cyclic_branched"] ?? null,
    N_terminal_Modification: r["n_terminus"]            ?? null,
    C_terminal_Modification: r["c_terminus"]            ?? null,
    Other_Modifications:     r["other_modifications"]   ?? null,
    Stereochemistry:         r["stereochemistry"]       ?? null,
    Cytotoxicity:            r["cytotoxicity"]          ?? null,
    Binding_Target:          cleanTarget(r["binding_target"]),
    Pubmed_ID:               r["pubmed_id"]             ?? null,
    Reference:               r["reference"]             ?? null,
    Author:                  r["author"]                ?? null,
    Title:                   r["reference_title"]       ?? null,
    // PostgreSQL only: [{ pmid, title, authors, reference }], one per paper.
    Publications:            Array.isArray(r["publications"]) ? r["publications"] : null,
    Validation:              r["validation"]            ?? null,
  };
});

console.log(`Loaded ${peptides.length} peptides.`);

/* ===========================
   HELPER — fetch FASTA from RCSB
=========================== */
function fetchFasta(pdb4) {
  return new Promise((resolve, reject) => {
    const url = `https://www.rcsb.org/fasta/entry/${pdb4}/display`;
    https.get(url, { rejectUnauthorized: false }, (res) => {
      // follow redirect
      if (res.statusCode === 301 || res.statusCode === 302) {
        return fetchFasta(res.headers.location).then(resolve).catch(reject);
      }
      let data = "";
      res.on("data", chunk => data += chunk);
      res.on("end", () => resolve(data));
    }).on("error", reject);
  });
}

/* ===========================
   PEPTIDE ENDPOINTS (Excel-based)
=========================== */

app.get("/api/peptides/count", (req, res) => {
  res.json({ total: peptides.length });
});

// Homepage headline figures, derived from the loaded dataset (computed once at
// startup; the dataset is static for the life of the process).
// - peptideRecords: one per source record. The same peptide reported by
//   several databases or papers is several records.
// - uniquePeptides: distinct molecules (sequence plus its terminal
//   modifications and stereochemistry), so those repeats count once. The
//   PostgreSQL data names each molecule; the Excel fallback has no molecule
//   ID, so there it counts distinct sequences.
// - sourceDatabases: every database name in the records, including the
//   original sources the old ADAM cites (YADAMP, HIP, AVP, …).
// - integratedDatabases: the databases ADAM2 merged directly.
// - validated: records with experimental evidence; validatedPeptides counts
//   the molecules behind them, so it shares a unit with uniquePeptides.
// - pubmedPapers: distinct PubMed IDs cited by the records.
const INTEGRATED_DATABASES = ["dramp", "camp", "dbamp3", "dbaasp", "apd", "adam"];
const databaseStats = (() => {
  const molecules = new Set();
  const validatedMolecules = new Set();
  const databases = new Set();
  const pmids = new Set();
  let validated = 0;

  peptides.forEach((p, i) => {
    const molecule = rawRows[i]?.molecule_id;
    const seq = String(p.Sequence ?? "").trim().toUpperCase();
    const key = molecule != null ? `m${molecule}` : seq;
    if (key) molecules.add(key);

    for (const d of String(p.Source_Databases ?? "").split(/[;,]/)) {
      const t = d.trim();
      if (t) databases.add(t.toLowerCase());
    }
    for (const id of String(p.Pubmed_ID ?? "").split(/[;,\s]+/)) {
      if (/^\d+$/.test(id)) pmids.add(id);
    }
    // Excel writes "Experimentally validated", PostgreSQL "Experimental".
    if (/experiment/i.test(String(p.Validation ?? ""))) {
      validated++;
      if (key) validatedMolecules.add(key);
    }
  });

  return {
    peptideRecords:      peptides.length,
    uniquePeptides:      molecules.size,
    sourceDatabases:     databases.size,
    integratedDatabases: INTEGRATED_DATABASES.filter((d) => databases.has(d)).length,
    validated,
    validatedPeptides:   validatedMolecules.size,
    pubmedPapers:        pmids.size,
  };
})();

app.get("/api/stats", (req, res) => res.json(databaseStats));

app.get("/api/peptides", (req, res) => {
  const page   = Math.max(1, parseInt(req.query.page)  || 1);
  const limit  = Math.max(1, parseInt(req.query.limit) || 10);
  const search = (req.query.search || "").trim().toLowerCase();

  let filtered = peptides.map((p, i) => ({ ...p, id: adamNo(i) }));

  if (search) {
    filtered = filtered.filter(p =>
      String(p.Peptide_Name ?? "").toLowerCase().includes(search) ||
      String(p.Sequence     ?? "").toLowerCase().includes(search) ||
      String(p.Activity     ?? "").toLowerCase().includes(search)
    );
  }

  const total      = filtered.length;
  const totalPages = Math.ceil(total / limit) || 1;
  const start      = (page - 1) * limit;
  const data       = filtered.slice(start, start + limit);

  res.json({ total, page, limit, totalPages, data });
});

// ADAM IDs that were removed as exact duplicates in the delivered database,
// mapped to the record each was merged into, so old links still land on the
// right peptide instead of "not found".
const ID_REDIRECTS = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(SERVER_DIR, "id_redirects.json"), "utf8")).redirects || {}; }
  catch { return {}; }
})();

/* ===========================
   PREDICTED STRUCTURE — ESMFold, folded on first request and cached
=========================== */
// Peptides without an experimental (PDB) structure get an ESMFold prediction
// from Meta's public ESM Atlas service the first time their page asks for one.
// The result is kept in esmfold_cache/ (one .pdb per sequence), so each
// sequence is folded once and later views read the file. Only the 20 standard
// amino acids, up to 400 residues (the service's limit), are sent.
const ESMFOLD_URL   = process.env.ESMFOLD_URL || "https://api.esmatlas.com/foldSequence/v1/pdb/";
const ESMFOLD_CACHE = path.join(SERVER_DIR, "esmfold_cache");
const esmfoldInFlight = new Map();   // sequence -> Promise<string>, so one fold per sequence at a time

function foldWithEsmfold(seq) {
  const file = path.join(ESMFOLD_CACHE, `${require("crypto").createHash("sha1").update(seq).digest("hex")}.pdb`);
  if (fs.existsSync(file)) return Promise.resolve(fs.readFileSync(file, "utf8"));
  if (esmfoldInFlight.has(seq)) return esmfoldInFlight.get(seq);
  const job = fetch(ESMFOLD_URL, { method: "POST", body: seq, signal: AbortSignal.timeout(90000) })
    .then(async (r) => {
      const text = await r.text();
      if (!r.ok || !/^ATOM /m.test(text)) throw new Error(`ESMFold returned HTTP ${r.status}`);
      fs.mkdirSync(ESMFOLD_CACHE, { recursive: true });
      fs.writeFileSync(file, text);
      return text;
    })
    .finally(() => esmfoldInFlight.delete(seq));
  esmfoldInFlight.set(seq, job);
  return job;
}

app.get("/api/peptide/:id/esmfold.pdb", async (req, res) => {
  const row = rowByNo.get(parseInt(req.params.id));
  if (row === undefined) return res.status(404).json({ error: "Peptide not found" });
  const seq = String(peptides[row].Sequence ?? "").replace(/\s/g, "").toUpperCase();
  if (!/^[ACDEFGHIKLMNPQRSTVWY]{2,400}$/.test(seq)) {
    return res.status(422).json({ error: "Sequence cannot be folded (non-standard residues or longer than 400)" });
  }
  try {
    const pdb = await foldWithEsmfold(seq);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.type("chemical/x-pdb").send(pdb);
  } catch (e) {
    console.warn(`ESMFold failed for peptide ${req.params.id}: ${e.message}`);
    res.status(502).json({ error: "Structure prediction is unavailable right now." });
  }
});

// Every measured value recorded for one peptide, each with the sentence it was
// read from. A record merged into another keeps the merged record's values, the
// same redirect /api/peptide/:id follows.
app.get("/api/peptide/:id/activities", (req, res) => {
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: "Bad peptide id" });
  const key = activitiesById.has(id) ? id : (ID_REDIRECTS[id] ?? id);
  res.json({ id: key, rows: activitiesById.get(key) ?? [] });
});

app.get("/api/peptide/:id", (req, res) => {
  const id = parseInt(req.params.id);
  const row = rowByNo.get(id);
  if (row === undefined) {
    const merged = ID_REDIRECTS[id];
    if (merged && rowByNo.has(merged)) return res.json({ ...peptides[rowByNo.get(merged)], id: merged, mergedFrom: id });
    return res.status(404).json({ error: "Peptide not found" });
  }
  res.json({ ...peptides[row], id });
});

// The ADAM ID filter takes one or more IDs in any common form: "ADAM2_000052",
// "ADAM_52", "52" or "#52", separated by commas or spaces. It matches the ID
// exactly (52 does not also find 520 or 1052), and an ID that was merged into
// another record finds the record it was merged into.
function parseAdamIds(value) {
  const ids = new Set();
  for (const token of String(value).split(/[\s,;]+/)) {
    const m = /^(?:#|ADAM2?_?)?0*(\d{1,6})$/i.exec(token.trim());
    if (!m) continue;
    const n = Number(m[1]);
    ids.add(rowByNo.has(n) ? n : (ID_REDIRECTS[n] ?? n));
  }
  return ids;
}

app.post("/api/search", (req, res) => {
  const filters = req.body;
  console.log("Filters received:", filters);
  const adamIds = filters.Adam_ID ? parseAdamIds(filters.Adam_ID) : null;

  const results = peptides
    .map((p, index) => ({ ...p, id: adamNo(index) }))
    .filter(peptide => {
      return Object.entries(filters).every(([key, value]) => {
        if (value === null || value === undefined || value === "") return true;
        if (key === "Adam_ID") return adamIds.has(peptide.id);
        if (key === "minLength") return (peptide.Sequence_Length ?? 0)    >= Number(value);
        if (key === "maxLength") return (peptide.Sequence_Length ?? 9999) <= Number(value);
        const cell = String(peptide[key] ?? "").toLowerCase();
        return cell.includes(String(value).toLowerCase());
      });
    })
    .map(({ id, Peptide_Name, Source, Activity, Sequence_Length, Tax, Uniprot }) => ({
      id, Peptide_Name, Source, Activity, Sequence_Length, Tax, Uniprot,
    }));

  console.log("Results found:", results.length);
  res.json(results);
});

/* ===========================
   CLUSTER LIST — /api/clusters
=========================== */
app.get("/api/clusters", (req, res) => {
  if (clusterList.length === 0) {
    return res.status(503).json({
      error: "Cluster data not available. Run: node scrape_clusters.js"
    });
  }
  res.json(clusterList);
});

/* ===========================
   CLUSTER DETAIL — /api/clusters/:id
=========================== */
app.get("/api/clusters/:id", (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid cluster ID" });

  const data = clusterDetail[id] || clusterDetail[String(id)];

  if (!data) {
    return res.status(404).json({
      error: `No data for cluster ${id}. Run: node scrape_clusters.js`
    });
  }

  // Link the cluster to the current database: for each PDB entry, the ADAM
  // peptides whose record cites that PDB ID, and the number of distinct ADAM
  // peptides across the whole cluster.
  const seen = new Map();
  const entries = (data.entries || []).map((e) => {
    const pdb4 = String(e.pdb_id ?? "").slice(0, 4).toUpperCase();
    const adam = /^[0-9][A-Z0-9]{3}$/.test(pdb4) ? peptidesForPdb(pdb4) : [];
    adam.forEach((p) => { if (!seen.has(p.id)) seen.set(p.id, { ...p, pdb: pdb4 }); });
    return { ...e, adamCount: adam.length, adam: adam.slice(0, 5) };
  });

  // Those ADAM peptides that have ESM results (structure, plots, feature
  // descriptions) in Protein_ESM_Outputs / protein_output_downloads.
  const esm = [];
  for (const p of seen.values()) {
    const row = rowByNo.get(p.id);
    const sequence = row === undefined ? "" : cleanSequence(peptides[row].Sequence);
    const record = sequence && esmOutputs.forSequence(sequence, esmDb);
    if (record) esm.push({ ...p, sequence, length: sequence.length, available: record.available });
  }
  esm.sort((a, b) => b.available.length - a.available.length || a.id - b.id);
  res.json({ ...data, entries, adamPeptides: seen.size, esmCount: esm.length, esm: esm.slice(0, 200) });
});

const cleanSequence = (s) => String(s ?? "").replace(/\s/g, "").toUpperCase();

// 30-residue prefix -> the database sequences starting with it. ESM output
// files for longer sequences are named by their first 30 residues.
let prefixIndex = null;
function sequencesWithPrefix(prefix) {
  if (!prefixIndex) {
    prefixIndex = new Map();
    for (const p of peptides) {
      const s = cleanSequence(p.Sequence);
      if (s.length <= 30) continue;
      const key = s.slice(0, 30);
      if (!prefixIndex.has(key)) prefixIndex.set(key, new Set());
      prefixIndex.get(key).add(s);
    }
  }
  return [...(prefixIndex.get(prefix) || [])];
}

// What esm_outputs.js needs to know about the database: sequences by their
// first 30 residues, and the order of the entries (the ESM files were made in
// that order, so a file's save time tells which entry it belongs to when its
// 30-residue name is shared).
let rowsBySequence = null;
const esmDb = {
  withPrefix: sequencesWithPrefix,
  rowsOf(sequence) {
    if (!rowsBySequence) {
      rowsBySequence = new Map();
      peptides.forEach((p, i) => {
        const s = cleanSequence(p.Sequence);
        if (!rowsBySequence.has(s)) rowsBySequence.set(s, []);
        rowsBySequence.get(s).push(i);
      });
    }
    return rowsBySequence.get(sequence) || [];
  },
  at: (row) => cleanSequence(peptides[row] && peptides[row].Sequence),
};

// PDB ID (4 characters, upper case) -> ADAM peptides citing it. Built on first use.
let peptidesByPdb = null;
function peptidesForPdb(pdb4) {
  if (!peptidesByPdb) {
    peptidesByPdb = new Map();
    peptides.forEach((p, i) => {
      for (const m of String(p.PDB ?? "").toUpperCase().matchAll(/\b[0-9][A-Z0-9]{3}\b/g)) {
        if (!peptidesByPdb.has(m[0])) peptidesByPdb.set(m[0], []);
        peptidesByPdb.get(m[0]).push({ id: adamNo(i), adamId: p.Adam_ID, name: p.Peptide_Name });
      }
    });
  }
  return peptidesByPdb.get(pdb4) || [];
}

/* ===========================
   CLUSTER ALPHAFOLD STRUCTURE — /api/clusters/:id/alphafold.cif
   The cluster's AlphaFold prediction, read from the AlphaFold/ archives.
   Gives clusters without a /pdb/AC_xxx.pdb file a 3D structure.
=========================== */
app.get("/api/clusters/:id/alphafold.cif", (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid cluster ID" });
  try {
    const entry = researchResults.alphafoldForCluster(id);
    if (!entry) return res.status(404).json({ error: `No AlphaFold structure for cluster ${id}` });
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.type("chemical/x-cif").send(researchResults.readEntry(entry));
  } catch (error) {
    console.error("AlphaFold cluster structure error:", error);
    res.status(500).json({ error: "Could not read the AlphaFold structure." });
  }
});

/* ===========================
   CLUSTER SEQUENCES — /api/clusters/:id/sequences
   Fetches FASTA sequences from RCSB for each PDB entry
   Used by ClusterNetwork to calculate similarity edges
=========================== */
app.get("/api/clusters/:id/sequences", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid cluster ID" });

  const data = clusterDetail[id] || clusterDetail[String(id)];
  if (!data) return res.status(404).json({ error: "Cluster not found" });

  const entries = (data.entries || []).filter(
    e => !(e.pdb_id || "").toUpperCase().startsWith("PDB")
  );

  console.log(`Fetching sequences for cluster ${id} — ${entries.length} entries`);

  const results = [];

  for (const entry of entries.slice(0, 40)) {
    const pdb4 = (entry.pdb_id || "").slice(0, 4).toUpperCase();
    const chain = (entry.pdb_id || "").slice(4, 5).toUpperCase() || entry.chain || "A";

    try {
      const fasta = await fetchFasta(pdb4);

      // Parse FASTA — find the chain that matches
      const blocks = fasta.split(">").filter(Boolean);
      let sequence = null;

      for (const block of blocks) {
        const lines   = block.split("\n");
        const header  = lines[0];
        const seq     = lines.slice(1).join("").trim();

        // Match chain in header like "|Chain A|" or "Chain A,"
        if (header.includes(`Chain ${chain}`) || header.includes(`|${chain}|`) || blocks.length === 1) {
          sequence = seq;
          break;
        }
      }

      // Fallback: use first chain if no match
      if (!sequence && blocks.length > 0) {
        const lines = blocks[0].split("\n");
        sequence = lines.slice(1).join("").trim();
      }

      results.push({
        pdb_id:   entry.pdb_id,
        sequence: sequence || null,
      });

      console.log(`  ${entry.pdb_id} — ${sequence ? sequence.length + " aa" : "no seq"}`);

    } catch (e) {
      console.error(`  ${entry.pdb_id} — fetch error:`, e.message);
      results.push({ pdb_id: entry.pdb_id, sequence: null });
    }
  }

  res.json(results);
});

/* ===========================
   SPECIES DISTRIBUTION — static
=========================== */
app.get("/api/stats/species", (req, res) => {
  res.json({
    labels: [
      "Archaea", "Artificial", "Bacteria", "Fungi", "Insect",
      "Mollusca", "Plant", "Algae", "Vertebrate", "Virus",
      "Other arthropods", "Other eukaryotes", "Other invertebrate"
    ],
    values: [47, 235, 1699, 180, 452, 49, 923, 17, 2997, 823, 203, 66, 120],
  });
});

/* ===========================
   PFAM STATS — static
=========================== */
app.get("/api/stats/pfam", (req, res) => {
  res.json({
    labels: ["Unknown", "Pfam match"],
    values: [3549, 4262],
  });
});

/* ===========================
   DATABASE STATISTICS — powers the charts on the Help page.

   Derived from the loaded dataset rather than hard-coded, for the same reason
   the homepage figures are: the older /api/stats/species and /api/stats/pfam
   tables above are static and have drifted (they total ~7,800 against 57,385
   actual entries). Computed once at startup — the dataset is static for the
   life of the process.
=========================== */

// Where a peptide came from. ADAM2_database_57385.xlsx annotates this in two
// places and they are not equally usable: `taxonomy` is free text that is only
// 16% populated (it was 93% in ADAMV2(2).xlsx), while `source_category` is a
// controlled vocabulary covering 72% of rows. So the origin breakdown is built
// from source_category first; the 16,052 rows without one are filled in from
// the organism, taxonomy and name fields by origin_curation.js.
//
// A row can hold several terms ("synthetic; mammal; animal; natural"), so the
// first match in this order wins and the buckets stay mutually exclusive.
// "animal" is the umbrella term — amphibian/mammal/insect rows always carry it
// too — and "natural" is dropped, being the complement of synthetic rather
// than an origin of its own.
const ORIGIN_PRIORITY = [
  ["synthetic", "Synthetic"],
  ["animal",    "Animal"],
  ["plant",     "Plant"],
  ["bacteria",  "Bacteria"],
  ["virus",     "Virus"],
  ["fungi",     "Fungi"],
];
const ORIGIN_ORDER = [...ORIGIN_PRIORITY.map(([, label]) => label), "Unclassified"];

// Every peptide gets an `Origin`: the source database's category when it gave
// one, otherwise ADAM's curated reading of the rest of the row (see
// origin_curation.js). `Origin_Basis` records which of the two it was, and for
// curated rows which clue decided it.
for (const p of peptides) {
  const terms  = String(p.Source_Category ?? "").toLowerCase().split(";").map(t => t.trim());
  const bucket = ORIGIN_PRIORITY.find(([term]) => terms.includes(term));
  if (bucket) {
    p.Origin = bucket[1];
    p.Origin_Basis = "source";
  } else {
    const inferred = inferOrigin(p);
    p.Origin = inferred?.origin ?? null;
    p.Origin_Basis = inferred?.basis ?? null;
  }
}
// Rows still empty take the origin of the same sequence elsewhere in the file,
// then of their peptide family.
fillFromSequence(peptides);
fillFromFamily(peptides);

// Page numbers follow the ADAM ID, so /result/52 is ADAM2_000052 (the IDs
// have gaps, so this is not the row position).
const adamNo = (i) => {
  const m = /(\d+)\s*$/.exec(String(peptides[i].Adam_ID ?? ""));
  return m ? Number(m[1]) : i + 1;
};
const rowByNo = new Map(peptides.map((p, i) => [adamNo(i), i]));

// Upper bound of each length bin; the final bin is open-ended.
const LENGTH_BINS = [
  { label: "1–10",   max: 10  },
  { label: "11–20",  max: 20  },
  { label: "21–30",  max: 30  },
  { label: "31–40",  max: 40  },
  { label: "41–50",  max: 50  },
  { label: "51–75",  max: 75  },
  { label: "76–100", max: 100 },
  { label: "> 100",  max: Infinity },
];

const statsOverview = (() => {
  const origin    = Object.fromEntries(ORIGIN_ORDER.map(k => [k, 0]));
  const lengths   = [];
  const lengthBin = LENGTH_BINS.map(b => ({ label: b.label, value: 0 }));
  const activity  = {};
  let validated   = 0;

  // ADAM merges four databases. Source_Databases lists every database that
  // holds the peptide ("dbAMP3; ADAM; DADP"); the first of the four named is
  // the one it was taken from, so each entry counts once and the four rows
  // add up to the Unclassified total.
  const ADAM_DATABASES = ["DRAMP", "CAMP", "dbAMP3", "DBAASP"];
  function primaryDatabase(value) {
    for (const part of String(value ?? "").split(/[;,]/)) {
      const hit = ADAM_DATABASES.find((db) => db.toLowerCase() === part.trim().toLowerCase());
      if (hit) return hit;
    }
    return "Other";
  }

  // What the entries still without an origin do (and do not) record.
  const uncKinds    = { seqonly: 0, nameonly: 0, vague: 0, other: 0 };
  const uncExamples = { nameonly: {}, vague: {}, other: {} };
  const srcUnc      = {};   // entries per source database, unclassified only
  const srcAll      = {};   // entries per source database, whole dataset

  for (const p of peptides) {
    const srcName = primaryDatabase(p.Source_Databases);
    srcAll[srcName] = (srcAll[srcName] || 0) + 1;

    origin[p.Origin ?? "Unclassified"]++;

    if (!p.Origin) {
      srcUnc[srcName] = (srcUnc[srcName] || 0) + 1;
      const org  = String(p.Source ?? "").trim();
      const name = String(p.Peptide_Name ?? "").trim();
      const kind = p.Origin_Basis === "other" ? "other" : org ? "vague" : name ? "nameonly" : "seqonly";
      uncKinds[kind]++;
      const ex = kind === "nameonly" ? name : org;
      if (ex && uncExamples[kind]) uncExamples[kind][ex] = (uncExamples[kind][ex] || 0) + 1;
    }

    const len = Number(p.Sequence_Length);
    if (Number.isFinite(len) && len > 0) {
      lengths.push(len);
      lengthBin[LENGTH_BINS.findIndex(b => len <= b.max)].value++;
    }

    for (const a of String(p.Activity ?? "").split(";")) {
      const t = a.trim();
      if (t) activity[t] = (activity[t] || 0) + 1;
    }

    // Rows can carry several validation terms ("Experimentally validated;
    // Predicted"); any experimental evidence at all counts here.
    // The Excel file writes "Experimentally validated"; PostgreSQL writes
    // the evidence level "Experimental".
    if (/experiment/i.test(String(p.Validation ?? ""))) validated++;
  }

  lengths.sort((a, b) => a - b);

  // UpSet plot: which of the six merged databases list each unique peptide.
  // Counted per molecule (the same unit as uniquePeptides), with the database
  // names gathered over all of that molecule's records. Each combination is
  // "exactly these databases and none of the other merged ones".
  const OVERLAP_SETS = [
    { key: "dramp",  label: "DRAMP"  },
    { key: "camp",   label: "CAMP"   },
    { key: "dbamp3", label: "dbAMP"  },
    { key: "dbaasp", label: "DBAASP" },
    { key: "apd",    label: "APD"    },
    { key: "adam",   label: "ADAM"   },
  ];
  const sourceOverlap = (() => {
    const perMolecule = new Map();
    peptides.forEach((p, i) => {
      const molecule = rawRows[i]?.molecule_id;
      const key = molecule != null ? `m${molecule}` : String(p.Sequence ?? "").trim().toUpperCase() || `r${i}`;
      let mask = perMolecule.get(key) || 0;
      for (const part of String(p.Source_Databases ?? "").split(/[;,]/)) {
        const bit = OVERLAP_SETS.findIndex((s) => s.key === part.trim().toLowerCase());
        if (bit >= 0) mask |= 1 << bit;
      }
      perMolecule.set(key, mask);
    });
    const combos = new Map();
    const totals = OVERLAP_SETS.map(() => 0);
    let none = 0;
    for (const mask of perMolecule.values()) {
      if (!mask) { none++; continue; }
      combos.set(mask, (combos.get(mask) || 0) + 1);
      OVERLAP_SETS.forEach((_, b) => { if (mask & (1 << b)) totals[b]++; });
    }
    return {
      peptides: perMolecule.size,
      none,
      sets: OVERLAP_SETS.map((s, b) => ({ label: s.label, value: totals[b] })),
      combos: [...combos.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([mask, value]) => ({
          sets: OVERLAP_SETS.filter((_, b) => mask & (1 << b)).map((s) => s.label),
          value,
        })),
    };
  })();

  const topNames =(m, n) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([name]) => name);

  return {
    summary: {
      totalEntries:   peptides.length,
      uniquePeptides:  databaseStats.uniquePeptides,
      sourceDatabases: databaseStats.sourceDatabases,
      activityTerms:   Object.keys(activity).length,
      medianLength:    lengths[Math.floor(lengths.length / 2)] ?? 0,
      validated,
      validatedPct:    Math.round((validated / peptides.length) * 1000) / 10,
    },
    // Pie: one slice per origin, Unclassified kept last so it reads as the
    // remainder rather than as another category.
    origin: ORIGIN_ORDER.map(label => ({ label, value: origin[label] })),
    // What the "Unclassified" slice is made of. Groups sum to the slice.
    unclassified: {
      total: origin["Unclassified"],
      groups: [
        { key: "seqonly",  label: "Sequence only", value: uncKinds.seqonly,
          note: "The source record holds only the sequence: no peptide name, organism, taxonomy or reference, and almost never an activity.",
          examples: [] },
        { key: "nameonly", label: "Name only, no organism", value: uncKinds.nameonly,
          note: "A peptide name is given, but nothing about the organism. Some could be traced from the name by hand (magainins come from frogs, for example).",
          examples: topNames(uncExamples.nameonly, 3) },
        { key: "vague",    label: "Generic label", value: uncKinds.vague,
          note: "The organism field holds a word that does not name a source.",
          examples: topNames(uncExamples.vague, 3) },
        { key: "other",    label: "Archaea or protist", value: uncKinds.other,
          note: "The organism is known, but it belongs to none of the six origin categories.",
          examples: topNames(uncExamples.other, 3) },
      ],
      // Per source database: how many of its entries are unclassified.
      sources: Object.entries(srcUnc)
        .sort((a, b) => b[1] - a[1])
        .map(([label, value]) => ({ label, value, total: srcAll[label] })),
    },
    // Column chart: sequence length, binned.
    lengthBins: lengthBin,
    // UpSet plot: unique peptides per combination of merged source databases.
    sourceOverlap,
    // Horizontal bars: activity terms are multi-valued per peptide, so these
    // counts overlap and deliberately sum to more than the entry count.
    activity: Object.entries(activity)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([label, value]) => ({ label, value })),
  };
})();

app.get("/api/stats/overview", (req, res) => res.json(statsOverview));

/* ===========================
   HELP ASSISTANT — /api/assistant
   The chat panel on every page. Built after origins are filled in, so
   searches can match on origin too. See assistant.js.
=========================== */
// The assistant also gets the site's 3D structure counts, so it can answer
// "how many structures are there". Counted on first use (the ESM index is built
// at startup) and kept: the files only change when the server restarts.
let structureFactsCache = null;
function structureFacts() {
  if (structureFactsCache) return structureFactsCache;
  const esm = esmOutputs.structureCounts(esmDb);
  const pdbIds = new Set();
  let pdbRecords = 0;
  for (const p of peptides) {
    const ids = String(p.PDB ?? "").toUpperCase().match(/\b[0-9][A-Z0-9]{3}\b/g) || [];
    if (ids.length) pdbRecords++;
    ids.forEach((id) => pdbIds.add(id));
  }
  let alphafold = 0;
  try { alphafold = researchResults.listAlphafold().filter((r) => r.files.structure).length; } catch { alphafold = 0; }
  let folded = 0;
  try { folded = fs.readdirSync(ESMFOLD_CACHE).filter((f) => f.endsWith(".pdb")).length; } catch { folded = 0; }
  structureFactsCache = { esm, pdbIds: pdbIds.size, pdbRecords, clusters: clusterList.length, alphafold, folded };
  return structureFactsCache;
}
const assistant = createAssistant(peptides, { ...statsOverview, structureFacts });
console.log(`Assistant AI (${aiInfo.PROVIDER}, ${aiInfo.MODEL}): ${assistant.aiAvailable() ? "on" : `off (no ${aiInfo.KEY_VAR} in src/server/.env)`}.`);

app.get("/api/assistant/status", (req, res) => res.json({ ai: assistant.aiAvailable(), provider: aiInfo.PROVIDER }));

app.post("/api/assistant", async (req, res) => {
  res.json(await assistant.answer(req.body?.message, req.body?.history, req.body?.lastIds));
});

/* ===========================
   DATASET DOWNLOAD — powers the /download page.

   Built from the loaded peptides on first request and cached: the dataset is
   static for the life of the process. Column names follow the source
   spreadsheet so the file reads the same as ADAM2_database_57385.xlsx.
=========================== */
const DOWNLOAD_COLUMNS = [
  ["adam_id",          "Adam_ID"],
  ["peptide_name",     "Peptide_Name"],
  ["sequence",         "Sequence"],
  ["length",           "Sequence_Length"],
  ["activity",         "Activity"],
  ["validation",       "Validation"],
  ["source_organism",  "Source"],
  ["source_category",  "Source_Category"],
  ["origin",           "Origin"],
  ["origin_basis",     "Origin_Basis"],
  ["taxonomy",         "Tax"],
  ["target_organism",  "Targets"],
  ["uniprot_id",       "Uniprot"],
  ["pdb_id",           "PDB"],
  ["pubmed_id",        "Pubmed_ID"],
  ["source_databases", "Source_Databases"],
];

const csvCell = (v) => {
  if (v === null || v === undefined) return "";
  const t = String(v);
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

let downloadCache = null;
function buildDownloads() {
  if (downloadCache) return downloadCache;

  const lines = [DOWNLOAD_COLUMNS.map(([name]) => name).join(",")];
  for (const p of peptides) lines.push(DOWNLOAD_COLUMNS.map(([, key]) => csvCell(p[key])).join(","));
  // The BOM lets Excel detect UTF-8, so names with Greek letters or Chinese
  // characters open correctly instead of as mojibake.
  const csv = Buffer.from("\uFEFF" + lines.join("\r\n") + "\r\n", "utf8");

  const fasta = [];
  let fastaCount = 0;
  for (const p of peptides) {
    const seq = String(p.Sequence ?? "").replace(/\s+/g, "").toUpperCase();
    if (!seq) continue;
    const name = String(p.Peptide_Name ?? "").replace(/\s+/g, " ").trim();
    fasta.push(`>${p.Adam_ID ?? "ADAM"}${name ? " " + name : ""}`);
    for (let i = 0; i < seq.length; i += 60) fasta.push(seq.slice(i, i + 60));
    fastaCount++;
  }
  const fastaBuf = Buffer.from(fasta.join("\n") + "\n", "utf8");

  downloadCache = {
    csv, fasta: fastaBuf,
    info: {
      entries: peptides.length,
      columns: DOWNLOAD_COLUMNS.map(([name]) => name),
      csvBytes: csv.length,
      fastaSequences: fastaCount,
      fastaBytes: fastaBuf.length,
      // Shown on the public Download page: name the release, not the
      // server's internal database address ("PostgreSQL adam2 @ localhost").
      sourceFile: /^PostgreSQL/.test(DATA_SOURCE) ? "the ADAM2 database (December 2026 release)" : DATA_SOURCE,
    },
  };
  return downloadCache;
}

app.get("/api/download/info", (req, res) => res.json(buildDownloads().info));

app.get("/api/download/peptides.csv", (req, res) => {
  const { csv } = buildDownloads();
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="ADAM2_peptides.csv"');
  res.send(csv);
});

app.get("/api/download/peptides.fasta", (req, res) => {
  const { fasta } = buildDownloads();
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="ADAM2_peptides.fasta"');
  res.send(fasta);
});

/* ===========================
   SHARED — proxy to the persistent Python inference server (serve.py).
   Models are loaded once there, so requests here are fast (no per-call
   Python/torch/sklearn import + model-load overhead).
=========================== */
const PYTHON_SERVE_URL = "http://127.0.0.1:5100";

// Sequences go to the models in capitals; FASTA header lines keep the name as
// typed ("LL-37 (human cathelicidin)"), since they are only shown back.
function normaliseFasta(text) {
  return String(text).trim().replace(/\r/g, "").split("\n")
    .map((line) => (line.startsWith(">") ? line : line.toUpperCase())).join("\n");
}

async function runPrediction(modelName, sequence, res, label) {
  try {
    const upstream = await fetch(`${PYTHON_SERVE_URL}/predict/${modelName}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sequence: normaliseFasta(sequence) }),
    });
    const results = await upstream.json();
    console.log(`${label} results:`, Array.isArray(results) ? results.length : 1);
    res.status(upstream.status).json(results);
  } catch (err) {
    console.error(`${label} request error:`, err);
    res.status(500).json({ error: `Failed to reach ${label} predictor`, details: err.message });
  }
}

/* ===========================
   SVM PREDICTION — composition + physicochemical features
=========================== */
app.post("/api/predict/svm", (req, res) => {
  const { sequence } = req.body;
  if (!sequence || !sequence.trim()) {
    return res.status(400).json({ error: "No sequence provided" });
  }
  runPrediction("svm", sequence, res, "SVM");
});

/* ===========================
   HMM PREDICTION — AMP position-frequency profile, log-odds vs background
=========================== */
app.post("/api/predict/hmm", (req, res) => {
  const { sequence } = req.body;
  if (!sequence || !sequence.trim()) {
    return res.status(400).json({ error: "No sequence provided" });
  }
  runPrediction("hmm", sequence, res, "HMM");
});

/* ===========================
   ESM-C FLM PREDICTION — fine-tuned language model.

   The public model name is "esmcflm"; ESMC_FLM_BACKEND is the Flask route it
   actually calls — the fine-tuned ESM Cambrian (esmc_flm_model_full). Set it
   back to "flm" to serve the fine-tuned ESM-2 instead.
=========================== */
const ESMC_FLM_BACKEND = "esmcflm";

app.post("/api/predict/esmcflm", (req, res) => {
  const { sequence } = req.body;
  if (!sequence || !sequence.trim()) {
    return res.status(400).json({ error: "No sequence provided" });
  }
  runPrediction(ESMC_FLM_BACKEND, sequence, res, "ESM-C FLM");
});

// Previous URLs, kept so saved links and any cached frontend bundle keep working.
app.post("/api/predict/esmc", (req, res) => {
  const { sequence } = req.body;
  if (!sequence || !sequence.trim()) {
    return res.status(400).json({ error: "No sequence provided" });
  }
  runPrediction(ESMC_FLM_BACKEND, sequence, res, "ESM-C FLM");
});

app.post("/api/predict/flm", (req, res) => {
  const { sequence } = req.body;
  if (!sequence || !sequence.trim()) {
    return res.status(400).json({ error: "No sequence provided" });
  }
  runPrediction(ESMC_FLM_BACKEND, sequence, res, "ESM-C FLM");
});

/* ===========================
   ENSEMBLE PREDICTION — runs all 3 models and combines them into a
   single accuracy-weighted consensus, so no single model's call has
   to be trusted alone. Weights come from each model's cross-validated
   accuracy (ESM-C FLM 94.83%, SVM 89.19%, HMM 84.53%), all 5-fold CV on the
   balanced 58,426-sequence set.
=========================== */
// Keep in step with MODEL_META in EnsemblePrediction.jsx.
const MODEL_WEIGHTS = { svm: 0.89, hmm: 0.85, esmcflm: 0.95 };
const MODEL_NAMES   = ["svm", "hmm", "esmcflm"];
// Public model name -> Flask route, since the Python service still exposes the
// underlying model under its own name.
const BACKEND_ROUTE = { svm: "svm", hmm: "hmm", esmcflm: ESMC_FLM_BACKEND };

app.post("/api/predict/ensemble", async (req, res) => {
  const { sequence } = req.body;
  if (!sequence || !sequence.trim()) {
    return res.status(400).json({ error: "No sequence provided" });
  }
  const cleaned = normaliseFasta(sequence);

  try {
    const responses = await Promise.all(
      MODEL_NAMES.map((m) =>
        fetch(`${PYTHON_SERVE_URL}/predict/${BACKEND_ROUTE[m]}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sequence: cleaned }),
        })
          .then((r) => r.json())
          .catch((err) => ({ error: err.message }))
      )
    );

    const perModel = {};
    MODEL_NAMES.forEach((m, i) => { perModel[m] = responses[i]; });

    const entryCount = Math.max(
      0, ...MODEL_NAMES.map((m) => (Array.isArray(perModel[m]) ? perModel[m].length : 0))
    );

    const merged = [];
    for (let i = 0; i < entryCount; i++) {
      const models = {};
      let weightedSum = 0, weightTotal = 0, ampVotes = 0, modelCount = 0;
      let name = null, seqOut = null;

      for (const m of MODEL_NAMES) {
        const arr = perModel[m];
        const entry = Array.isArray(arr) ? arr[i] : null;
        if (!entry || entry.error || entry.value === null || entry.value === undefined) {
          models[m] = { label: null, value: null };
          continue;
        }
        name = name || entry.name;
        seqOut = seqOut || entry.sequence;
        models[m] = { label: entry.label, value: entry.value };

        const weight = MODEL_WEIGHTS[m];
        const isAmp = entry.label === "AMP" ? 1 : 0;
        weightedSum += weight * isAmp;
        weightTotal += weight;
        ampVotes += isAmp;
        modelCount += 1;
      }

      const weightedScore = weightTotal > 0 ? weightedSum / weightTotal : null;
      const consensus = weightedScore === null ? "Unknown" : (weightedScore >= 0.5 ? "AMP" : "Non-AMP");

      merged.push({
        name, sequence: seqOut, models,
        votes: { amp: ampVotes, total: modelCount },
        weightedScore: weightedScore === null ? null : Math.round(weightedScore * 1000) / 1000,
        consensus,
      });
    }

    res.json(merged);
  } catch (err) {
    console.error("Ensemble request error:", err);
    res.status(500).json({ error: "Failed to run ensemble prediction", details: err.message });
  }
});

const multer  = require("multer");
const tmpDir  = path.join(SERVER_DIR, "tmp");
if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
const upload  = multer({ dest: tmpDir });

/* ===========================
   SHARED — run an easy-search binary inside WSL, parse the .m8 output
=========================== */
function runEasySearch({ bin, queryWinPath, db, extraArgs, cols, cleanupPaths, res, label, transform }) {
  const outWinPath = path.join(tmpDir, `${label}_${Date.now()}.m8`);
  const args = [
    "-e", bin, "easy-search",
    winToWsl(queryWinPath), db, winToWsl(outWinPath), WSL_TMP,
    ...extraArgs,
  ];

  const proc = spawn(WSL_EXE, args);

  let stderr = "";
  proc.stderr.on("data", (d) => { stderr += d.toString(); });

  proc.on("error", (err) => {
    console.error(`${label} spawn error:`, err);
    cleanupPaths.forEach((p) => fs.existsSync(p) && fs.unlinkSync(p));
    res.status(500).json({ error: `Failed to spawn ${label}`, details: err.message });
  });

  proc.on("close", (code) => {
    if (stderr) console.log(`${label} stderr:`, stderr);

    try {
      if (!fs.existsSync(outWinPath)) {
        cleanupPaths.forEach((p) => fs.existsSync(p) && fs.unlinkSync(p));
        return res.json([]);
      }

      const lines = fs.readFileSync(outWinPath, "utf8").trim().split("\n").filter((l) => l.trim());
      const numericCols = new Set(["fident", "alnlen", "mismatch", "gapopen", "qstart", "qend", "tstart", "tend", "evalue", "bits"]);

      const results = lines.map((line) => {
        const parts = line.split("\t");
        const obj = {};
        cols.forEach((c, i) => {
          obj[c] = numericCols.has(c) ? parseFloat(parts[i]) : parts[i];
        });
        return obj;
      });

      cleanupPaths.forEach((p) => fs.existsSync(p) && fs.unlinkSync(p));
      if (fs.existsSync(outWinPath)) fs.unlinkSync(outWinPath);
      console.log(`${label} results:`, results.length);
      res.json(transform ? transform(results) : results);

    } catch (e) {
      cleanupPaths.forEach((p) => fs.existsSync(p) && fs.unlinkSync(p));
      res.status(500).json({ error: `Failed to parse ${label} results`, details: e.message });
    }
  });
}

/* ===========================
   STRUCTURE SEARCH — Foldseek
=========================== */
// Foldseek names each chain "<file>_MODEL_<n>_<chain>". The uploaded file is
// stored under a random name, so the query is shown with the name the user
// gave it, and each target (one of the cluster structures, "AC_001_MODEL_1_A")
// is spelled out with its cluster's fold name instead of the bare code.
const FOLDSEEK_NAME = /^(.*?)_MODEL_(\d+)_([A-Za-z0-9]+)$/;

function describeChain(name) {
  const m = FOLDSEEK_NAME.exec(String(name ?? ""));
  return m ? { file: m[1], model: Number(m[2]), chain: m[3] } : { file: String(name ?? ""), model: null, chain: null };
}

function clusterFoldName(c) {
  if (!c) return null;
  const pfam = String(c.pfam_domain ?? "").split(/\s+/).filter(Boolean)[0];
  return c.scop_f2 || c.scop_f1 || c.cath_t || pfam || null;
}

function structureHitLabels(hit, uploadName) {
  const q = describeChain(hit.query);
  const t = describeChain(hit.target);
  const where = (d) => [d.model != null && `model ${d.model}`, d.chain && `chain ${d.chain}`].filter(Boolean).join(", ");

  const cm = /^AC_(\d+)$/i.exec(t.file);
  const cluster = cm ? clusterList.find((c) => c.cluster_id === Number(cm[1])) : null;
  const pdb4 = cluster ? String(cluster.pdb_id ?? "").slice(0, 4).toUpperCase() : "";
  const targetLabel = cm
    ? [`Cluster AC_${cm[1].padStart(3, "0")}`, clusterFoldName(cluster), /^[0-9][A-Z0-9]{3}$/.test(pdb4) && `PDB ${pdb4}`]
        .filter(Boolean).join(" · ") + (where(t) ? ` (${where(t)})` : "")
    : t.file.replace(/_/g, " ") + (where(t) ? ` (${where(t)})` : "");

  return {
    ...hit,
    queryLabel: `${uploadName}${where(q) ? ` (${where(q)})` : ""}`,
    targetLabel,
    clusterId: cm ? Number(cm[1]) : null,
  };
}

app.post("/api/search/structure", upload.single("pdb"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No PDB file uploaded" });
  }
  // Browsers send the file name as UTF-8 but multer reads it as Latin-1, which
  // garbles Chinese names; re-decode it.
  const uploadName = Buffer.from(req.file.originalname || "uploaded.pdb", "latin1").toString("utf8");

  runEasySearch({
    bin: FOLDSEEK_BIN,
    queryWinPath: req.file.path,
    db: STRUCT_DB,
    extraArgs: ["--exhaustive-search", "1", "-e", "10.0", "--format-output",
      "query,target,fident,alnlen,mismatch,gapopen,qstart,qend,tstart,tend,evalue,bits"],
    cols: ["query", "target", "fident", "alnlen", "mismatch", "gapopen", "qstart", "qend", "tstart", "tend", "evalue", "bits"],
    cleanupPaths: [req.file.path],
    res,
    label: "struct",
    transform: (hits) => hits.map((h) => structureHitLabels(h, uploadName)),
  });
});

/* ===========================
   SEQUENCE SEARCH — MMseqs2
=========================== */
app.post("/api/search/sequence", (req, res) => {
  const { sequence } = req.body;
  if (!sequence || !sequence.trim()) {
    return res.status(400).json({ error: "No sequence provided" });
  }

  const queryPath = path.join(tmpDir, `seq_${Date.now()}.fasta`);
  fs.writeFileSync(queryPath, sequence.trim().replace(/\r/g, ""));
  // MMseqs2 names a query by the first word of its FASTA header; keep the
  // whole header ("Magainin 2 (African clawed frog skin)") to show instead.
  const queryHeaders = new Map();
  for (const line of sequence.split(/\r?\n/)) {
    const header = line.startsWith(">") ? line.slice(1).trim() : "";
    if (header) queryHeaders.set(header.split(/\s+/)[0], header);
  }

  runEasySearch({
    bin: MMSEQS_BIN,
    queryWinPath: queryPath,
    db: SEQ_DB,
    extraArgs: ["--format-output", "query,target,fident,alnlen,evalue,bits,tseq"],
    cols: ["query", "target", "fident", "alnlen", "evalue", "bits", "sequence"],
    cleanupPaths: [queryPath],
    res,
    label: "seq",
    transform: (hits) => hits.map((h) => {
      const entries = entriesForHit(h);
      // The index names each sequence by its first ADAM ID ("ADAM2_001794");
      // show the matching entry's name, or else the index name made readable.
      const targetLabel = entries[0]?.name
        || String(h.target ?? "").replace(/_\d+$/, "").replace(/_/g, " ");
      return { ...h, entries, targetLabel, queryLabel: queryHeaders.get(h.query) || h.query };
    }),
  });
});

// The MMseqs2 index (deploy/rebuild_sequence_index.ps1) holds one record per
// distinct sequence, named by the first ADAM ID that has it. Hits are matched
// to entries by their exact sequence, so every entry sharing a sequence is
// listed, and an index older than the database still resolves to current IDs;
// an entry whose name appears in the hit name is listed first.
let entriesBySequence = null;
function entriesForHit(hit) {
  if (!entriesBySequence) {
    entriesBySequence = new Map();
    peptides.forEach((p, i) => {
      const seq = String(p.Sequence ?? "").trim().toUpperCase();
      if (!seq) return;
      if (!entriesBySequence.has(seq)) entriesBySequence.set(seq, []);
      entriesBySequence.get(seq).push({ id: adamNo(i), adamId: p.Adam_ID, name: p.Peptide_Name });
    });
  }
  const found = entriesBySequence.get(String(hit.sequence ?? "").trim().toUpperCase()) || [];
  const target = String(hit.target ?? "").toLowerCase();
  const named = (e) => (e.name && target.includes(String(e.name).toLowerCase().replace(/\s+/g, "_")) ? 0 : 1);
  return [...found].sort((a, b) => named(a) - named(b)).slice(0, 5);
}

// ADAM peptides with exactly this sequence (up to 5), so pages showing a bare
// sequence (Research Results) can link to the database entries.
app.get("/api/peptides/by-sequence", (req, res) => {
  const seq = String(req.query.seq ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2,2000}$/.test(seq)) return res.status(400).json({ error: "Give a sequence of letters, e.g. ?seq=GIGKFLHSAKKFGKAFVGEIMNS" });
  res.json(entriesForHit({ sequence: seq, target: "" }));
});

/* ===========================
   RESEARCH RESULTS — AlphaFold archives, ESM output folders
=========================== */
// research_results.js reads files straight out of the ZIP archives in
// AlphaFold/ at the project root, plus sequence_analysis_results.json;
// nothing is unpacked. esm_outputs.js reads the ESM folders in amp-portal/.
app.get("/api/research/catalog", (req, res) => {
  try {
    res.json({ alphafold: researchResults.listAlphafold(), esmCount: esmOutputs.count(esmDb) });
  } catch (error) {
    console.error("Research archive catalog error:", error);
    res.status(500).json({ error: "Could not read research result archives." });
  }
});

/* ESM results (esm_outputs.js): paged search, one sequence's detail, files. */
app.get("/api/research/esm", (req, res) => {
  const page = Math.max(0, parseInt(req.query.page, 10) || 0);
  const size = Math.min(100, Math.max(1, parseInt(req.query.size, 10) || 24));
  try { res.json(esmOutputs.search({ q: req.query.q || "", page, size }, esmDb)); }
  catch (error) {
    console.error("ESM output index error:", error);
    res.status(500).json({ error: "Could not read the ESM output folders." });
  }
});

app.get("/api/research/esm/item", (req, res) => {
  const item = esmOutputs.detail(req.query.seq, esmDb);
  if (!item) return res.status(404).json({ error: "No ESM results for this sequence." });
  res.json(item);
});

app.get("/api/research/esm/file", (req, res) => {
  const full = esmOutputs.filePath(req.query.file);
  if (!full) return res.status(404).json({ error: "File not found." });
  const types = { ".pdb": "chemical/x-pdb", ".cif": "chemical/x-cif", ".png": "image/png", ".txt": "text/plain; charset=utf-8" };
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, max-age=86400");
  // ?as=pdb gives an mmCIF structure as PDB text, for the 3D viewer.
  if (req.query.as === "pdb" && path.extname(full).toLowerCase() === ".cif") {
    try { return res.type("chemical/x-pdb").send(esmOutputs.cifToPdb(full)); }
    catch { return res.status(500).json({ error: "Could not read the structure." }); }
  }
  res.type(types[path.extname(full).toLowerCase()] || "application/octet-stream");
  res.sendFile(full);
});

app.get("/api/research/sequence-analysis", (req, res) => {
  try { res.json(researchResults.sequenceAnalysis()); }
  catch (error) {
    console.error("Sequence analysis results error:", error);
    res.status(500).json({ error: "Could not read sequence analysis results." });
  }
});

app.get("/api/research/file", (req, res) => {
  const { dataset, file } = req.query;
  if (dataset !== "alphafold" || typeof file !== "string") {
    return res.status(400).json({ error: "Unknown dataset or file." });
  }
  try {
    const entry = researchResults.fileFor(dataset, file);
    if (!entry) return res.status(404).json({ error: "Research result file not found." });
    const body = researchResults.readEntry(entry);
    const ext = path.extname(file).toLowerCase();
    const types = { ".cif": "chemical/x-cif", ".pdb": "chemical/x-pdb", ".png": "image/png", ".json": "application/json", ".csv": "text/csv", ".html": "text/html; charset=utf-8" };
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.type(types[ext] || "application/octet-stream").send(body);
  } catch (error) {
    console.error("Research archive file error:", error);
    res.status(500).json({ error: "Could not open research result file." });
  }
});

/* ===========================
   FEEDBACK
=========================== */
// Each submission goes to the team's Google Form ("Feedback": Name, Email,
// Message) and is also kept in feedback.json as a local backup. Another form
// can be set in .env with FEEDBACK_FORM_ID and FEEDBACK_ENTRY_NAME / _EMAIL /
// _MESSAGE (the entry.<number> IDs from the form's page).
const FEEDBACK_FORM = {
  id:      process.env.FEEDBACK_FORM_ID      || "1FAIpQLSfiLPhLT5USWEsKHZRGHnPDtB5oownnLr3ao25l8xdWUP4yWA",
  name:    process.env.FEEDBACK_ENTRY_NAME    || "entry.363379346",
  email:   process.env.FEEDBACK_ENTRY_EMAIL   || "entry.1943044839",
  message: process.env.FEEDBACK_ENTRY_MESSAGE || "entry.901411385",
};
const FEEDBACK_LIMITS = { name: 200, email: 200, message: 5000 };
const feedbackHits = new Map();   // ip -> recent submission times (5 per minute)

app.post("/api/feedback", async (req, res) => {
  const clean = (v, max) => String(v ?? "").trim().slice(0, max);
  const entry = {
    name:    clean(req.body?.name, FEEDBACK_LIMITS.name),
    email:   clean(req.body?.email, FEEDBACK_LIMITS.email),
    message: clean(req.body?.message, FEEDBACK_LIMITS.message),
  };
  if (!entry.message) return res.status(400).json({ success: false, error: "Please write a message." });

  // Visitors arriving through a tunnel (Tailscale Funnel, Cloudflare) all
  // connect from this machine; the tunnel passes the real address along.
  const local = /^(::1|127\.|::ffff:127\.)/.test(req.ip || "");
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const ip = req.headers["cf-connecting-ip"] || (local && forwarded) || req.ip;
  const now = Date.now();
  const recent = (feedbackHits.get(ip) || []).filter((t) => now - t < 60_000);
  if (recent.length >= 5) return res.status(429).json({ success: false, error: "Too many submissions. Please wait a minute." });
  feedbackHits.set(ip, [...recent, now]);

  let sent = false;
  try {
    const body = new URLSearchParams({
      [FEEDBACK_FORM.name]: entry.name, [FEEDBACK_FORM.email]: entry.email, [FEEDBACK_FORM.message]: entry.message,
    });
    const r = await fetch(`https://docs.google.com/forms/d/e/${FEEDBACK_FORM.id}/formResponse`, {
      method: "POST", body, signal: AbortSignal.timeout(15000),
    });
    sent = r.ok;
    if (!sent) console.warn(`Google Form rejected feedback: HTTP ${r.status}`);
  } catch (e) {
    console.warn(`Google Form unreachable: ${e.message}`);
  }

  // Local backup, whatever Google said.
  try {
    const file = path.join(SERVER_DIR, "feedback.json");
    const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
    data.push({ ...entry, date: new Date(), sentToGoogleForm: sent });
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error("Could not save feedback backup:", e.message);
  }

  if (!sent) return res.status(502).json({ success: false, error: "Feedback could not be sent right now. Please try again later." });
  res.json({ success: true });
});

/* ===========================
   WEBSITE (production build)
=========================== */
// After `npm run build`, amp-portal/dist holds the finished site. Serving it
// here puts the pages and the API on one address, so a single port (and one
// tunnel or port forward) is all a server needs. In development Vite serves
// the pages instead and this does nothing until dist exists.
// Cluster network thumbnails come from the original ADAM server; Vite proxies
// /adam in development, and this does the same in production. When that
// server does not answer, the page hides the picture: give up after 5 s and,
// for 10 minutes after a failure, answer at once, so the stalled requests do
// not hold up the fold pictures loading beside them.
let adamDownUntil = 0;
app.get(/^\/adam\/(?!.*\.\.)[\w\/.-]+$/, (req, res) => {
  if (Date.now() < adamDownUntil) return res.sendStatus(502);
  const fail = () => { adamDownUntil = Date.now() + 10 * 60 * 1000; if (!res.headersSent) res.sendStatus(502); };
  const up = https.get(`https://bioinformatics.cs.ntou.edu.tw${req.path}`, { rejectUnauthorized: false, timeout: 5000 }, (r) => {
    res.status(r.statusCode || 502);
    if (r.headers["content-type"]) res.setHeader("Content-Type", r.headers["content-type"]);
    res.setHeader("Cache-Control", "public, max-age=86400");
    r.pipe(res);
  });
  up.on("timeout", () => up.destroy(new Error("timeout")));
  up.on("error", fail);
});

// Old page addresses of merged duplicates go to the record that replaced them.
app.get("/result/:id", (req, res, next) => {
  const merged = ID_REDIRECTS[parseInt(req.params.id)];
  if (merged && rowByNo.has(merged)) return res.redirect(301, `/result/${merged}`);
  next();
});

const DIST_DIR = path.join(SERVER_DIR, "..", "..", "dist");
if (fs.existsSync(path.join(DIST_DIR, "index.html"))) {
  app.use(express.static(DIST_DIR, { index: false, maxAge: "1h" }));
  // Any other page address (/search, /result/52 …) is a React route.
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(DIST_DIR, "index.html")));
  console.log(`Serving website from ${DIST_DIR}`);
}

/* ===========================
   START
=========================== */
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  // Index the ESM output folders now rather than on the first visit.
  setImmediate(() => {
    try { esmOutputs.warm(esmDb); }
    catch (error) { console.error("ESM output index error:", error); }
  });
});