// ESM results per peptide sequence, read straight from two folders the team
// drops into amp-portal/ (they are far too big for git, ~1.6 GB):
//
//   Protein_ESM_Outputs/        first batch
//   protein_output_downloads/   later batch
//
// Every file is named <SEQUENCE>[_truncated]_<kind>, where kind is
//   descriptions.txt  the top sparse-autoencoder features for the sequence
//   plots.png         feature activation plots
//   structure.pdb     the ESMFold structure
// Names longer than 30 residues are cut to the first 30 and marked
// "_truncated"; the description file's second line holds the full sequence.
// A sequence can have any subset of the three files.
//
// Several long sequences can share the same first 30 residues, so their files
// share a name. A description says whose it is on its second line. A plot or
// structure does not, so one with a shared name is placed by when it was
// saved: the files
// were made in database order, so the description files saved just before and
// after it give a range of database entries, and the one entry in that range
// whose sequence fits the name is the owner. (Tested on the ~42,000 files
// whose owner is already known: none placed wrongly; the rest are left out.)
//
// Structures are filed by their file name, like the other two kinds. (A check
// in Dec 2026 found that most structure files' residues do not spell the
// sequence in their name; the team chose to show them by name anyway.)
// Each description's sequence line is saved in esm_structure_index.json next
// to this file, keyed by file size and time, so a restart reads only new or
// changed files.
//
// ESMFOLD2/ holds a newer ESMFold run: AMPnnnnnn.cif structures. Their ID is
// not the ADAM2 number (AMP000001 is not ADAM2_000001), so each file's
// residues are read from its atom records and it is filed under the database
// sequence it spells; a file that spells no database sequence is left out.
// These structures are checked, so for a sequence that has one it replaces a
// structure filed only by name from the two older folders.
//
// ESM_OUTPUT_DIR can point at another folder that holds these folders.
const fs = require("fs");
const path = require("path");

const BASE = process.env.ESM_OUTPUT_DIR || path.resolve(__dirname, "..", "..");
const FOLDERS = ["Protein_ESM_Outputs", "protein_output_downloads"];
const FILE_RE = /^([A-Z]+)(_truncated)?_(descriptions\.txt|plots\.png|structure\.pdb)$/;
const ESMFOLD2 = "ESMFOLD2";
const ESMFOLD2_RE = /^AMP\d{6}\.cif$/;
const THREE = { ALA: "A", ARG: "R", ASN: "N", ASP: "D", CYS: "C", GLN: "Q", GLU: "E", GLY: "G", HIS: "H", ILE: "I",
  LEU: "L", LYS: "K", MET: "M", PHE: "F", PRO: "P", SER: "S", THR: "T", TRP: "W", TYR: "Y", VAL: "V" };
const KIND = { "descriptions.txt": "descriptions", "plots.png": "plot", "structure.pdb": "structure" };
const KIND_ORDER = ["structure", "plot", "descriptions"];
const SEQUENCE_CACHE = path.join(__dirname, "esm_structure_index.json");
// The most database entries two neighbouring description files may be apart
// for a file saved between them to be placed by date.
const MAX_GAP = 400;

let index = null;   // { bySeq: Map(seq -> record), list: [record], sharedNames: {...counts} }

function firstLines(file, count) {
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(8192);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    return buf.toString("utf8", 0, n).split(/\r?\n/).slice(0, count);
  } finally { fs.closeSync(fd); }
}

function readSequenceCache() {
  try { return JSON.parse(fs.readFileSync(SEQUENCE_CACHE, "utf8")).files || {}; }
  catch { return {}; }
}

/** The one-letter sequence of the residues in an mmCIF file's atom_site loop. */
function cifSequence(file) {
  const cols = [];
  const seen = new Set();
  let out = "";
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (line.startsWith("_atom_site.")) { cols.push(line.slice(11).trim()); continue; }
    if (!cols.length) continue;
    if (!line.startsWith("ATOM") && !line.startsWith("HETATM")) { if (out && line.startsWith("#")) break; continue; }
    const f = line.trim().split(/\s+/);
    const key = `${f[cols.indexOf("label_asym_id")]}:${f[cols.indexOf("label_seq_id")]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out += THREE[f[cols.indexOf("label_comp_id")]] || "X";
  }
  return out;
}

/**
 * An mmCIF file's atom_site records as PDB text. The ESMFold mmCIF files hold
 * little more than the atoms, which the 3D viewer's mmCIF reader cannot load,
 * so the viewer is given this PDB version (the download stays the .cif).
 */
function cifToPdb(file) {
  const cols = [];
  const out = [];
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (line.startsWith("_atom_site.")) { cols.push(line.slice(11).trim()); continue; }
    if (!cols.length) continue;
    if (!line.startsWith("ATOM") && !line.startsWith("HETATM")) { if (out.length && line.startsWith("#")) break; continue; }
    const f = line.trim().split(/\s+/);
    const v = (name, fallback = "") => { const i = cols.indexOf(name); const x = i < 0 ? undefined : f[i]; return x === undefined || x === "." || x === "?" ? fallback : x; };
    const element = v("type_symbol").slice(0, 2);
    const atom = v("auth_atom_id", v("label_atom_id")).replace(/^"|"$/g, "");
    const name = atom.length < 4 && element.length === 1 ? ` ${atom}`.padEnd(4) : atom.padEnd(4).slice(0, 4);
    const num = (x, w, d) => Number(x).toFixed(d).padStart(w);
    out.push(
      v("group_PDB", "ATOM").padEnd(6) + String(Number(v("id", out.length + 1)) % 100000).padStart(5) + " " + name + " " +
      v("auth_comp_id", v("label_comp_id")).padStart(3) + " " + v("auth_asym_id", v("label_asym_id", "A")).slice(0, 1) +
      String(v("auth_seq_id", v("label_seq_id", "0"))).padStart(4) + "    " +
      num(v("Cartn_x", 0), 8, 3) + num(v("Cartn_y", 0), 8, 3) + num(v("Cartn_z", 0), 8, 3) +
      num(v("occupancy", 1), 6, 2) + num(v("B_iso_or_equiv", 0), 6, 2) + "          " + element.padStart(2));
  }
  return out.join("\n") + "\nEND\n";
}

/** The sequence on a description file's second line, or "". */
function descriptionSequence(file) {
  const line = (firstLines(file, 2)[1] || "").trim().toUpperCase();
  return /^[A-Z]+$/.test(line) ? line : "";
}

/**
 * Places files of one folder by save time. Anchors are the description files
 * whose sequence is in the database, each at the database entry nearest the
 * previous anchor (a sequence can occur more than once). Returns a function
 * (time, prefix) -> the one sequence fitting the name between the two
 * neighbouring anchors, or null.
 */
function datePlacer(descriptions, db) {
  const anchors = [];
  let last = null;
  for (const { t, sequence } of [...descriptions].sort((a, b) => a.t - b.t)) {
    const rows = sequence ? db.rowsOf(sequence) : [];
    if (!rows.length) continue;
    const row = last === null ? rows[0] : rows.reduce((best, r) => (Math.abs(r - last) < Math.abs(best - last) ? r : best));
    anchors.push({ t, row });
    last = row;
  }
  return (t, prefix) => {
    let lo = 0, hi = anchors.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (anchors[mid].t < t) lo = mid + 1; else hi = mid; }
    const before = anchors[lo - 1], after = anchors[lo];
    if (!before || !after || after.row < before.row || after.row - before.row > MAX_GAP) return null;
    const found = new Set();
    for (let r = before.row; r <= after.row; r++) {
      const seq = db.at(r);
      if (seq.length > 30 && seq.startsWith(prefix)) found.add(seq);
    }
    return found.size === 1 ? [...found][0] : null;
  };
}

/**
 * Builds the index. db.withPrefix(prefix) gives the database sequences that
 * start with a 30-residue prefix; db.rowsOf(sequence) and db.at(row) give
 * the entry order.
 */
function build(db) {
  const cache = readSequenceCache();
  const nextCache = {};
  // The sequence a file holds, read once and then kept while the file is unchanged.
  const cachedSequence = (rel, st, read) => {
    const hit = cache[rel];
    const seq = hit && hit.size === st.size && hit.mtime === st.mtimeMs ? hit.seq : read(path.join(BASE, rel));
    nextCache[rel] = { size: st.size, mtime: st.mtimeMs, seq };
    return seq;
  };

  const perFolder = [];        // [{ descriptions: [file], files: [file] }]
  for (const folder of FOLDERS) {
    const dir = path.join(BASE, folder);
    const entry = { descriptions: [], files: [] };
    perFolder.push(entry);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const m = FILE_RE.exec(name);
      if (!m) continue;
      const kind = KIND[m[3]];
      const rel = `${folder}/${name}`;
      let st;
      try { st = fs.statSync(path.join(dir, name)); } catch { continue; }
      const file = { rel, kind, prefix: m[1], truncated: Boolean(m[2]), t: st.mtimeMs, sequence: null };
      if (kind === "descriptions") {
        file.sequence = cachedSequence(rel, st, descriptionSequence);
        entry.descriptions.push(file);
      }
      entry.files.push(file);
    }
  }

  const bySeq = new Map();
  const recordFor = (key, sequence, truncatedName) => {
    if (!bySeq.has(key)) bySeq.set(key, { id: key, sequence, truncatedName, files: {} });
    return bySeq.get(key);
  };
  const sharedNames = { files: 0, byDate: 0, byDescription: 0, unplaced: 0 };   // plots and structures
  for (const { descriptions, files } of perFolder) {
    const place = db && db.rowsOf ? datePlacer(descriptions, db) : () => null;
    // Description sequences by name in this folder, the fallback for a plot or structure.
    const described = new Map(descriptions.map((d) => [d.prefix + (d.truncated ? "_t" : ""), d.sequence]));
    for (const f of files) {
      let sequence = f.truncated ? null : f.prefix;
      if (f.truncated) {
        const candidates = db ? db.withPrefix(f.prefix) : [];
        if (candidates.length === 1) sequence = candidates[0];
        else if (f.kind === "descriptions") sequence = f.sequence && f.sequence.startsWith(f.prefix) ? f.sequence : null;
        else {
          sharedNames.files++;
          sequence = place(f.t, f.prefix);
          if (sequence) sharedNames.byDate++;
          else {
            const d = described.get(f.prefix + "_t");
            sequence = d && d.startsWith(f.prefix) ? d : null;
            if (sequence) sharedNames.byDescription++; else sharedNames.unplaced++;
          }
        }
      }
      const record = recordFor(sequence || `${f.prefix}…`, sequence, f.truncated);
      if (!record.files[f.kind]) record.files[f.kind] = f.rel;   // the first folder wins
    }
  }

  // ESMFOLD2 structures go to the database sequence their residues spell.
  const esmfold2 = { files: 0, placed: 0, replacedByName: 0, notInDatabase: 0, duplicate: 0 };
  const dir2 = path.join(BASE, ESMFOLD2);
  if (fs.existsSync(dir2)) {
    for (const name of fs.readdirSync(dir2).filter((n) => ESMFOLD2_RE.test(n)).sort()) {
      const rel = `${ESMFOLD2}/${name}`;
      let sequence;
      try { sequence = cachedSequence(rel, fs.statSync(path.join(dir2, name)), cifSequence); }
      catch { continue; }
      esmfold2.files++;
      if (!db || !db.rowsOf || !db.rowsOf(sequence).length) { esmfold2.notInDatabase++; continue; }
      const record = recordFor(sequence, sequence, sequence.length > 30);
      if (record.files.structure && record.files.structure.startsWith(`${ESMFOLD2}/`)) { esmfold2.duplicate++; continue; }
      if (record.files.structure) esmfold2.replacedByName++;
      record.files.structure = rel;
      esmfold2.placed++;
    }
  }

  try { fs.writeFileSync(SEQUENCE_CACHE, JSON.stringify({ note: "Sequences read from ESM description and ESMFOLD2 structure files; rebuilt automatically.", files: nextCache })); }
  catch (e) { console.warn("Could not save the ESM sequence index:", e.message); }

  const list = [...bySeq.values()].sort((a, b) => a.id.localeCompare(b.id));
  for (const r of list) r.available = KIND_ORDER.filter((k) => r.files[k]);
  index = { bySeq, list, sharedNames, esmfold2 };
  console.log(`ESM outputs: ${list.length} sequences; plots and structures with a shared name ${JSON.stringify(sharedNames)}; ESMFOLD2 ${JSON.stringify(esmfold2)}`);
  return index;
}

function ensure(db) { return index || build(db); }

const summary = (r) => ({ id: r.id, sequence: r.sequence, length: r.sequence ? r.sequence.length : null, available: r.available });

/** Paged search over all sequences; q matches anywhere in the sequence. */
function search({ q = "", page = 0, size = 24 } = {}, db) {
  const { list } = ensure(db);
  const needle = String(q).trim().toUpperCase().replace(/[^A-Z]/g, "");
  const rows = needle ? list.filter((r) => r.id.includes(needle)) : list;
  // An exact match goes first, so a link with ?seq= finds its record at once.
  if (needle) rows.sort((a, b) => (b.sequence === needle) - (a.sequence === needle));
  const start = Math.max(0, page) * size;
  return { total: rows.length, rows: rows.slice(start, start + size).map(summary) };
}

function count(db) { return ensure(db).list.length; }

/** How many sequences have a predicted structure, and how many of those come from ESMFOLD2/. */
function structureCounts(db) {
  const withStructure = ensure(db).list.filter((r) => r.files.structure);
  return { total: withStructure.length, esmfold2: withStructure.filter((r) => r.files.structure.startsWith(`${ESMFOLD2}/`)).length };
}

/** The record for a full sequence, or null. */
function forSequence(sequence, db) {
  const seq = String(sequence || "").trim().toUpperCase();
  return ensure(db).bySeq.get(seq) || null;
}

/** Splits a descriptions.txt into its ranked features. */
function parseDescriptions(text) {
  const features = [];
  let current = null;
  let field = null;
  for (const raw of text.split(/\r?\n/)) {
    const head = /^---\s*Top\s+(\d+):\s*Feature\s+(\d+)\s*---/i.exec(raw);
    if (head) {
      current = { rank: Number(head[1]), featureId: Number(head[2]), summary: "", activation: "", exemplars: [] };
      features.push(current);
      field = null;
      continue;
    }
    if (!current) continue;
    const line = raw.trim();
    let m;
    if ((m = /^Summary:\s*(.*)$/i.exec(line))) { current.summary = m[1]; field = "summary"; }
    else if ((m = /^Activation pattern:\s*(.*)$/i.exec(line))) { current.activation = m[1]; field = "activation"; }
    else if ((m = /^Exemplars:\s*(.*)$/i.exec(line))) { field = "exemplars"; if (m[1]) current.exemplars.push(m[1].replace(/^-\s*/, "")); }
    else if (!line) continue;
    else if (field === "exemplars") current.exemplars.push(line.replace(/^-\s*/, ""));
    else if (field) current[field] += ` ${line}`;
  }
  return features;
}

/** Full detail for one sequence: file links and the parsed descriptions. */
function detail(sequence, db) {
  const record = forSequence(sequence, db);
  if (!record) return null;
  let features = [];
  if (record.files.descriptions) {
    try { features = parseDescriptions(fs.readFileSync(path.join(BASE, record.files.descriptions), "utf8")); }
    catch { features = []; }
  }
  return { ...summary(record), files: record.files, features };
}

/** Absolute path for a file the index knows, or null. Rejects anything else. */
function filePath(rel) {
  if (typeof rel !== "string") return null;
  const [folder, name, extra] = rel.split("/");
  if (extra !== undefined) return null;
  const known = FOLDERS.includes(folder) ? FILE_RE.test(name || "") : folder === ESMFOLD2 && ESMFOLD2_RE.test(name || "");
  if (!known) return null;
  const full = path.join(BASE, folder, name);
  return fs.existsSync(full) ? full : null;
}

/** Builds the index now (at startup), so the first visitor does not wait. */
function warm(db) { ensure(db); }

module.exports = { search, count, structureCounts, forSequence, detail, filePath, warm, cifToPdb };
