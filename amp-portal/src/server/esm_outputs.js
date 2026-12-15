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
// Structure files are NOT trusted by name: when they were made, most were
// saved under the wrong sequence's name (only ~40 of ~14,000 hold the protein
// their name says). So each structure's residues are read from its ATOM
// records and it is filed under the sequence it really contains: its own
// name, another ADAM peptide, or (no match in the database) not shown at all.
// The residues read are saved in esm_structure_index.json next to this file,
// keyed by file size and time, so a restart reads only new or changed files.
//
// ESM_OUTPUT_DIR can point at another folder that holds the two folders.
const fs = require("fs");
const path = require("path");

const BASE = process.env.ESM_OUTPUT_DIR || path.resolve(__dirname, "..", "..");
const FOLDERS = ["Protein_ESM_Outputs", "protein_output_downloads"];
const FILE_RE = /^([A-Z]+)(_truncated)?_(descriptions\.txt|plots\.png|structure\.pdb)$/;
const KIND = { "descriptions.txt": "descriptions", "plots.png": "plot", "structure.pdb": "structure" };
const KIND_ORDER = ["structure", "plot", "descriptions"];
const STRUCTURE_CACHE = path.join(__dirname, "esm_structure_index.json");
const THREE = { ALA: "A", ARG: "R", ASN: "N", ASP: "D", CYS: "C", GLN: "Q", GLU: "E", GLY: "G", HIS: "H", ILE: "I",
  LEU: "L", LYS: "K", MET: "M", PHE: "F", PRO: "P", SER: "S", THR: "T", TRP: "W", TYR: "Y", VAL: "V" };

let index = null;   // { bySeq: Map(seq -> record), list: [record], structures: {...counts} }

function firstLines(file, count) {
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(8192);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    return buf.toString("utf8", 0, n).split(/\r?\n/).slice(0, count);
  } finally { fs.closeSync(fd); }
}

/** The one-letter sequence of the residues in a PDB file's ATOM records. */
function pdbSequence(file) {
  const seen = new Set();
  let out = "";
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.startsWith("ATOM") || line.length < 27) continue;
    const key = line.slice(21, 27);   // chain + residue number + insertion code
    if (seen.has(key)) continue;
    seen.add(key);
    out += THREE[line.slice(17, 20).trim()] || "X";
  }
  return out;
}

function readStructureCache() {
  try { return JSON.parse(fs.readFileSync(STRUCTURE_CACHE, "utf8")).files || {}; }
  catch { return {}; }
}

/**
 * Builds the index. db.withPrefix(prefix) gives the database sequences that
 * start with a 30-residue prefix; db.has(sequence) says whether a sequence is
 * in the database.
 */
function build(db) {
  const stems = new Map();   // "SEQ" or "SEQ_truncated" -> { prefix, truncated, files }
  const structureFiles = [];
  for (const folder of FOLDERS) {
    const dir = path.join(BASE, folder);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const m = FILE_RE.exec(name);
      if (!m) continue;
      const kind = KIND[m[3]];
      if (kind === "structure") { structureFiles.push(`${folder}/${name}`); continue; }
      const stem = m[1] + (m[2] || "");
      if (!stems.has(stem)) stems.set(stem, { prefix: m[1], truncated: Boolean(m[2]), files: {} });
      const files = stems.get(stem).files;
      if (!files[kind]) files[kind] = `${folder}/${name}`;   // the first folder wins
    }
  }

  const bySeq = new Map();
  const recordFor = (key, sequence, truncatedName) => {
    if (!bySeq.has(key)) bySeq.set(key, { id: key, sequence, truncatedName, files: {} });
    return bySeq.get(key);
  };
  for (const { prefix, truncated, files } of stems.values()) {
    let sequence = truncated ? null : prefix;
    if (truncated) {
      const candidates = db ? db.withPrefix(prefix) : [];
      if (candidates.length === 1) sequence = candidates[0];
      else if (files.descriptions) {
        const line = (firstLines(path.join(BASE, files.descriptions), 2)[1] || "").trim().toUpperCase();
        if (/^[A-Z]+$/.test(line) && line.startsWith(prefix)) sequence = line;
      }
    }
    const record = recordFor(sequence || `${prefix}…`, sequence, truncated);
    for (const kind of KIND_ORDER) if (files[kind] && !record.files[kind]) record.files[kind] = files[kind];
  }

  // Structures go to the sequence their residues spell, never just their name.
  const cache = readStructureCache();
  const nextCache = {};
  const counts = { files: structureFiles.length, ownName: 0, otherPeptide: 0, notInDatabase: 0, duplicate: 0 };
  for (const rel of structureFiles) {
    const full = path.join(BASE, rel);
    let sequence;
    try {
      const st = fs.statSync(full);
      const hit = cache[rel];
      sequence = hit && hit.size === st.size && hit.mtime === st.mtimeMs ? hit.seq : pdbSequence(full);
      nextCache[rel] = { size: st.size, mtime: st.mtimeMs, seq: sequence };
    } catch { continue; }
    const m = FILE_RE.exec(rel.split("/")[1]);
    const named = m[2] ? sequence.startsWith(m[1]) : sequence === m[1];
    const known = bySeq.has(sequence) || (db && db.has(sequence));
    if (!known) { counts.notInDatabase++; continue; }
    const record = recordFor(sequence, sequence, sequence.length > 30);
    if (record.files.structure) { counts.duplicate++; continue; }
    record.files.structure = rel;
    if (named) counts.ownName++; else counts.otherPeptide++;
  }
  try { fs.writeFileSync(STRUCTURE_CACHE, JSON.stringify({ note: "Residues read from each ESM structure file; rebuilt automatically.", files: nextCache })); }
  catch (e) { console.warn("Could not save the ESM structure index:", e.message); }

  const list = [...bySeq.values()].sort((a, b) => a.id.localeCompare(b.id));
  for (const r of list) r.available = KIND_ORDER.filter((k) => r.files[k]);
  index = { bySeq, list, structures: counts };
  console.log(`ESM outputs: ${list.length} sequences; structures ${JSON.stringify(counts)}`);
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
  if (extra !== undefined || !FOLDERS.includes(folder) || !FILE_RE.test(name || "")) return null;
  const full = path.join(BASE, folder, name);
  return fs.existsSync(full) ? full : null;
}

/** Builds the index now (at startup), so the first visitor does not wait. */
function warm(db) { ensure(db); }

module.exports = { search, count, forSequence, detail, filePath, warm };
