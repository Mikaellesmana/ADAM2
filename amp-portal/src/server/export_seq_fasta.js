// Writes the FASTA that the Sequence Search (MMseqs2) index is built from:
// one record per distinct sequence in the PostgreSQL database, named by the
// first ADAM ID that carries it (">ADAM2_000001"). Sequences written in
// chemical notation ("(RRWQWR)4-K2-(AHX)2-C2") cannot be aligned and are
// skipped. Run by deploy/rebuild_sequence_index.ps1:
//
//   node export_seq_fasta.js <output.fasta>

const fs = require("fs");
const path = require("path");
const { Client } = require("pg");

try { process.loadEnvFile(path.join(__dirname, ".env")); } catch { /* settings may come from the environment */ }

const outFile = process.argv[2];
if (!outFile) {
  console.error("Usage: node export_seq_fasta.js <output.fasta>");
  process.exit(1);
}

(async () => {
  const client = process.env.DATABASE_URL
    ? new Client({ connectionString: process.env.DATABASE_URL })
    : new Client({ database: process.env.PGDATABASE || "adam2" });
  await client.connect();
  const { rows } = await client.query(`
    SELECT upper(trim(m.sequence)) AS seq, min(r.adam_id) AS id
    FROM peptide_records r JOIN molecules m USING (molecule_id)
    WHERE m.sequence IS NOT NULL AND trim(m.sequence) <> ''
    GROUP BY 1 ORDER BY 2`);
  await client.end();

  // DRAMP writes some non-standard residues as a circled X; index them as the
  // standard unknown residue X so those peptides can still be found.
  const seen = new Set();
  const records = rows
    .map(({ seq, id }) => ({ seq: seq.replace(/Ⓧ/g, "X"), id }))
    .filter(({ seq }) => /^[A-Z]+$/.test(seq))
    .filter(({ seq }) => !seen.has(seq) && seen.add(seq))
    .map(({ seq, id }) => `>ADAM2_${String(id).padStart(6, "0")}\n${seq}`);
  fs.writeFileSync(outFile, records.join("\n") + "\n");
  console.log(`${rows.length} distinct sequences, ${records.length} written, ${rows.length - records.length} skipped (not plain letters, or the same sequence after Ⓧ → X)`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
