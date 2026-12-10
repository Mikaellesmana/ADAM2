import { useEffect, useMemo, useState } from "react";
import { API_BASE } from "../api";
import ActivityIcon from "./ActivityIcon";

/**
 * The measured values recorded for one peptide (MIC, IC50, CC50, % hemolysis …).
 *
 * The source databases keep these as free text — "Escherichia coli ATCC 25922
 * (MIC=8 µg/mL), Staphylococcus aureus 725 (MIC=8 µg/mL)" — and the ADAM2
 * curation read each number out into its own row of the delivered database's
 * bioactivities table. Until now the site showed only the original sentences,
 * so none of that work was visible here.
 *
 * Two rules shape this component:
 *
 *  - Every row carries the sentence it was read from. The numbers are a
 *    reading of someone else's text, so the reader is always one glance away
 *    from the original and never has to take our word for it.
 *  - Values the curation could not settle (an implausible unit, a duplicate, a
 *    contradiction in the source) carry a flag and are kept out of the main
 *    tables, behind a toggle that says what is wrong with them. Mixing them in
 *    would put the least trustworthy numbers in front of the reader first.
 *
 * Values are shown in the unit the source used. They are deliberately not
 * sorted or filtered across units: µM and µg/mL only convert through the
 * molecular weight, which 4,790 molecules do not have.
 */

// The six classes the v4 database uses, in the order they are shown. `icon` is
// the activity name ActivityIcon knows (see BY_CLASS in ActivityIcon.jsx).
const GROUPS = [
  { key: "antimicrobial", label: "Antimicrobial", icon: "Antibacterial" },
  { key: "antiviral",     label: "Antiviral",     icon: "Antiviral" },
  { key: "anticancer",    label: "Anticancer",    icon: "Anticancer" },
  { key: "antiparasitic", label: "Antiparasitic", icon: "Antiparasitic" },
  { key: "hemolysis",     label: "Hemolysis",     icon: "Hemolytic" },
  { key: "cytotoxicity",  label: "Cytotoxicity",  icon: "Cytotoxic" },
];

// What each quality flag means, in the reader's words rather than the
// database's. A row can carry several, separated by ";".
const FLAG_TEXT = {
  implausible_high_check_unit: "unusually high — the unit may be wrong in the source",
  very_low_check:              "unusually low for this kind of measurement",
  possible_duplicate:          "the same measurement appears more than once for this entry",
  conflicting_values:          "another value for the same target disagrees with this one",
  range_swapped:               "the source wrote the range backwards; stored low–high",
  unit_check:                  "mM and µM are mixed in the same sentence",
  metric_check:                "the source is unclear about which measurement this is",
  source_value_check:          "the number in the source cannot be read as written",
  copied_text_check:           "the identical sentence appears for other peptides",
};

const PAGE = 25;          // rows shown per class before "Show all"
const EMPTY = "—";

/** Short, readable number: no trailing zeros, no 15-digit float noise. */
function num(value) {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return String(Number(n.toPrecision(6)));
}

/** "> 256 µg/mL", "0.16–0.31 µM", "2.5 ± 0.3 µg/mL", "no effect up to 100 µM". */
function measurement(row) {
  const unit = row.unit ? ` ${row.unit}` : "";
  // "Nothing happened up to the highest concentration tested": these rows carry
  // no operator and no value — all 431 of them keep that concentration in
  // test_conc, so the sentence is built from there and the "Tested at" column
  // stays empty rather than repeating it.
  if (row.assay_metric === "no_effect_up_to") {
    const conc = num(row.value) || num(row.test_conc);
    const concUnit = row.unit || row.test_conc_unit || "";
    return `no effect up to ${conc}${concUnit ? ` ${concUnit}` : ""}`;
  }
  const op = row.operator && row.operator !== "=" ? `${row.operator} ` : "";
  const span = num(row.value_max) ? `${num(row.value)}–${num(row.value_max)}` : num(row.value);
  const err = num(row.value_error) ? ` ± ${num(row.value_error)}` : "";
  return `${op}${span}${err}${unit}`;
}

function testedAt(row) {
  if (row.assay_metric === "no_effect_up_to") return EMPTY;   // already in the measurement
  const v = num(row.test_conc);
  if (!v) return EMPTY;
  return `${v}${row.test_conc_unit ? ` ${row.test_conc_unit}` : ""}`;
}

function flagNotes(flag) {
  return String(flag || "")
    .split(";")
    .map((f) => f.trim())
    .filter(Boolean)
    .map((f) => FLAG_TEXT[f] || f.replace(/_/g, " "));
}

function Rows({ rows, showFlags }) {
  return (
    <div className="ma-scroll">
      <table className="ma-table">
        <thead>
          <tr>
            <th className="ma-th-target">Target</th>
            <th className="ma-th-measure">Measurement</th>
            <th className="ma-th-conc">Tested at</th>
            <th>From the source text</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.bioactivity_id}>
              <td>
                {/* Antiviral targets are written as a whole clause in the
                    source ("HIV-1V38A: inhibition of virus replication in HeLa
                    cells"); the standardised virus name leads, the clause
                    follows in smaller type. */}
                {row.target_virus ? (
                  <>
                    <span className="ma-target">{row.target_virus}</span>
                    {row.target && <span className="ma-target-sub">{row.target}</span>}
                  </>
                ) : (
                  <span className="ma-target">{row.target || EMPTY}</span>
                )}
                {showFlags && flagNotes(row.value_flag).map((note) => (
                  <span className="ma-flag-note" key={note}>{note}</span>
                ))}
              </td>
              <td>
                <span className="ma-metric">{row.assay_metric || EMPTY}</span>
                <span className="ma-value">{measurement(row)}</span>
              </td>
              <td className="ma-conc">{testedAt(row)}</td>
              <td>
                <span className="ma-raw" title={row.raw_text || ""}>{row.raw_text || EMPTY}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function MeasuredActivities({ id }) {
  const [rows, setRows] = useState([]);
  const [expanded, setExpanded] = useState({});     // class -> showing every row
  const [showFlagged, setShowFlagged] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRows([]);
    setExpanded({});
    setShowFlagged(false);
    fetch(`${API_BASE}/api/peptide/${id}/activities`)
      .then((r) => (r.ok ? r.json() : { rows: [] }))
      .then((body) => { if (!cancelled) setRows(Array.isArray(body?.rows) ? body.rows : []); })
      // Secondary content: if it cannot be loaded the page simply does without it.
      .catch(() => { if (!cancelled) setRows([]); });
    return () => { cancelled = true; };
  }, [id]);

  const { groups, flagged, total } = useMemo(() => {
    const clean = rows.filter((r) => !r.value_flag);
    const flagged = rows.filter((r) => r.value_flag);
    const groups = GROUPS
      .map((g) => ({ ...g, rows: clean.filter((r) => r.activity_type === g.key) }))
      .filter((g) => g.rows.length);
    // Anything with an activity_type the six classes do not cover stays visible
    // rather than silently disappearing.
    const known = new Set(GROUPS.map((g) => g.key));
    const other = clean.filter((r) => !known.has(r.activity_type));
    if (other.length) groups.push({ key: "other", label: "Other", icon: "peptide", rows: other });
    return { groups, flagged, total: rows.length };
  }, [rows]);

  if (!total) return null;

  return (
    <div className="res-card ma-card">
      <div className="res-card-head">Measured activities · {total.toLocaleString()} value{total === 1 ? "" : "s"}</div>

      <p className="ma-note">
        Numbers read out of the source databases' free text during curation. Each row keeps the
        sentence it came from, and every value is in the unit the source used.
      </p>

      {groups.map((group) => {
        const all = expanded[group.key];
        const shown = all ? group.rows : group.rows.slice(0, PAGE);
        return (
          <div className="ma-group" key={group.key}>
            <div className="ma-group-head">
              <ActivityIcon activity={group.icon} size={15} />
              {group.label}
              <span className="ma-count">{group.rows.length}</span>
            </div>
            <Rows rows={shown} />
            {group.rows.length > PAGE && (
              <button className="ma-more" onClick={() => setExpanded((e) => ({ ...e, [group.key]: !all }))}>
                {all ? "Show fewer" : `Show all ${group.rows.length}`}
              </button>
            )}
          </div>
        );
      })}

      {flagged.length > 0 && (
        <div className="ma-group ma-flagged">
          <button className="ma-more ma-flag-toggle" onClick={() => setShowFlagged((v) => !v)}>
            {showFlagged
              ? "Hide values needing checking"
              : `Show ${flagged.length} value${flagged.length === 1 ? "" : "s"} needing checking`}
          </button>
          {showFlagged && (
            <>
              <p className="ma-note ma-note-flag">
                The curation could not settle these, so they are kept apart from the values above.
                They are shown exactly as the source has them.
              </p>
              <Rows rows={flagged} showFlags />
            </>
          )}
        </div>
      )}

      <style>{`
        .ma-card { margin-top: 20px; }
        .ma-note { padding: 13px 20px 0; font-size: 12.5px; line-height: 1.6; color: var(--muted); max-width: 86ch; }
        .ma-note-flag { padding: 12px 20px 2px; }

        .ma-group + .ma-group { border-top: 1px solid #ececea; }
        .ma-group-head { display: flex; align-items: center; gap: 8px; padding: 16px 20px 9px; font-family: var(--mono); font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--navy); }
        .ma-count { font-size: 10.5px; letter-spacing: 0.06em; color: var(--muted); background: var(--warm-white); border: 1px solid var(--border); border-radius: 20px; padding: 1px 8px; }

        /* Narrow screens scroll the table rather than crushing the columns. */
        .ma-scroll { overflow-x: auto; }
        .ma-table { width: 100%; border-collapse: collapse; font-size: 13px; }
        .ma-table th { text-align: left; font-weight: 500; font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); background: var(--warm-white); border-top: 1px solid #ececea; border-bottom: 1px solid #ececea; padding: 7px 20px; white-space: nowrap; }
        .ma-table td { padding: 10px 20px; border-bottom: 1px solid #f1f0ee; vertical-align: top; }
        .ma-table tr:last-child td { border-bottom: none; }
        .ma-th-target { width: 28%; }
        .ma-th-measure { width: 21%; }
        .ma-th-conc { width: 11%; }

        .ma-target { display: block; color: var(--text); word-break: break-word; }
        .ma-target-sub { display: block; margin-top: 2px; font-size: 11.5px; line-height: 1.45; color: var(--muted); word-break: break-word; }
        .ma-metric { display: block; font-family: var(--mono); font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
        .ma-value { display: block; margin-top: 2px; font-family: var(--mono); font-size: 13.5px; color: var(--accent); white-space: nowrap; }
        .ma-conc { font-family: var(--mono); font-size: 12.5px; color: var(--muted); white-space: nowrap; }

        /* The source sentence: two lines here, the whole thing on hover. */
        .ma-raw { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 12px; line-height: 1.5; color: var(--muted); }

        .ma-more { display: block; margin: 10px 20px 16px; font-family: var(--mono); font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); background: none; border: 1px solid var(--border); border-radius: 20px; padding: 6px 15px; cursor: pointer; transition: border-color 0.14s, color 0.14s; }
        .ma-more:hover { border-color: var(--navy); color: var(--navy); }

        .ma-flagged { background: #fbfaf8; }
        .ma-flag-toggle { margin-top: 16px; }
        .ma-flag-note { display: block; margin-top: 4px; font-size: 11.5px; line-height: 1.45; color: var(--accent); }

        @media (max-width: 900px) {
          .ma-table { min-width: 680px; }
        }
      `}</style>
    </div>
  );
}
