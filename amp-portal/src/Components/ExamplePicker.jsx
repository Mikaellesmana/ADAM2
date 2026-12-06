import React from "react";
import { FAMOUS_AMPS, toFasta } from "./famousAmps";

// "Try a well-known AMP: [LL-37] [Magainin 2] …" under a sequence box.
// Clicking a name puts that peptide into the box as FASTA.
export default function ExamplePicker({ onPick, label = "Try a well-known AMP:" }) {
  return (
    <div className="ex-picker">
      <style>{`
        .ex-picker { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 10px; }
        .ex-picker-label { font-size: 12px; color: var(--muted, #6b6b6b); margin-right: 2px; }
        .ex-picker button {
          font: 500 12px var(--sans, 'IBM Plex Sans', sans-serif); color: var(--accent, #c93333);
          background: #fdf0f0; border: 1px solid #f0c8c8; border-radius: 20px; padding: 3px 11px; cursor: pointer;
        }
        .ex-picker button:hover { background: #fbe3e3; }
      `}</style>
      <span className="ex-picker-label">{label}</span>
      {FAMOUS_AMPS.map((p) => (
        <button type="button" key={p.name} title={`${p.name}: ${p.note}`} onClick={() => onPick(toFasta(p))}>
          {p.name}
        </button>
      ))}
    </div>
  );
}
