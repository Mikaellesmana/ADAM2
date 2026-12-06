import React from "react";
import { ICONS, ICON_STROKE } from "./ActivityIcon";

// The organism group a peptide comes from (the database's `taxon`: Mammal,
// Amphibian, Plant, Synthetic, ...), shown as an icon in its own colour so the
// source stands out on peptide pages and in search results.

const DRAW = {
  synthetic: (
    <>
      <path d="M9 3h6M10 3v6.5L4.8 18.2A2 2 0 006.5 21h11a2 2 0 001.7-2.8L14 9.5V3" />
      <path d="M7.2 15h9.6" />
    </>
  ),
  amphibian: (
    <>
      <path d="M4.5 13.5c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5c0 3.3-3.4 5.5-7.5 5.5s-7.5-2.2-7.5-5.5z" />
      <circle cx="8" cy="7.2" r="2.4" /><circle cx="16" cy="7.2" r="2.4" />
      <circle cx="8" cy="7.2" r="0.8" fill="currentColor" /><circle cx="16" cy="7.2" r="0.8" fill="currentColor" />
      <path d="M9 14.5c1.8 1.3 4.2 1.3 6 0" />
    </>
  ),
  mammal: (
    <>
      <ellipse cx="12" cy="16" rx="4.5" ry="3.8" />
      <ellipse cx="6" cy="10.5" rx="1.8" ry="2.3" /><ellipse cx="18" cy="10.5" rx="1.8" ry="2.3" />
      <ellipse cx="9.3" cy="6.2" rx="1.8" ry="2.4" /><ellipse cx="14.7" cy="6.2" rx="1.8" ry="2.4" />
    </>
  ),
  plant: (
    <>
      <path d="M5 19C5 10 10 5 20 4c0 9-5 15-13 15" />
      <path d="M5 19l8-8" />
    </>
  ),
  fish: (
    <>
      <path d="M3 12c3-4.5 9-6 14-2.5l4-2.5v10l-4-2.5C12 18 6 16.5 3 12z" />
      <circle cx="7.5" cy="11" r="0.8" fill="currentColor" />
    </>
  ),
  shell: (
    <>
      <path d="M12 12a1.5 1.5 0 11-1.5-1.5A3 3 0 1115 12a4.5 4.5 0 11-4.5-4.5A6 6 0 1118 12" />
      <path d="M18 12c0 3.6-1.6 6.5-3.5 8H3.5" />
    </>
  ),
  starfish: <path d="M12 3l2.4 5.6 6.1.5-4.6 4 1.4 6-5.3-3.2-5.3 3.2 1.4-6-4.6-4 6.1-.5z" />,
  eukaryote: (
    <>
      <path d="M12 3.5c4.8 0 8.5 3.5 8.5 8.3 0 4.6-3.7 8.7-8.7 8.7-4.7 0-8.3-3.8-8.3-8.4 0-4.9 3.7-8.6 8.5-8.6z" />
      <circle cx="12.5" cy="11.5" r="3" />
      <circle cx="12.5" cy="11.5" r="0.9" fill="currentColor" />
    </>
  ),
  archaea: (
    <>
      <path d="M12 4l2 1.6 2.5-.3.9 2.4 2.3 1-.3 2.5L21 13l-1.8 1.8.3 2.5-2.4.9-1 2.3-2.5-.3L12 21.5l-1.6-1.8-2.5.3-.9-2.4-2.3-1 .3-2.5L3 12.4l1.8-1.8-.3-2.5 2.4-.9 1-2.3 2.5.3z" />
      <circle cx="12" cy="12.6" r="2.4" />
    </>
  ),
  unknown: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.3M12 17v.2" />
    </>
  ),
};

// Group -> drawing, colour and the label shown. Colours are dark enough for
// white text on the pill and stay apart from the site's red accent.
const GROUPS = {
  synthetic:          { draw: "synthetic", color: "#4a5a75", label: "Synthetic" },
  amphibian:          { draw: "amphibian", color: "#2f7a4b", label: "Amphibian" },
  mammal:             { draw: "mammal",    color: "#8a5a2b", label: "Mammal" },
  plant:              { draw: "plant",     color: "#3f7d23", label: "Plant" },
  bacteria:           { draw: "bacterium", color: "#6a3f9e", label: "Bacteria" },
  virus:              { draw: "virus",     color: "#b4561e", label: "Virus" },
  fungi:              { draw: "fungus",    color: "#8c6d1f", label: "Fungi" },
  insect:             { draw: "insect",    color: "#a2721a", label: "Insect" },
  invertebrate:       { draw: "shell",     color: "#1f7a7a", label: "Invertebrate" },
  "other vertebrate": { draw: "fish",      color: "#2a5f9e", label: "Other vertebrate" },
  "other animal":     { draw: "starfish",       color: "#7a5a46", label: "Other animal" },
  "other eukaryote":  { draw: "eukaryote", color: "#7d4a7a", label: "Other eukaryote" },
  archaea:            { draw: "archaea",   color: "#5d6b2a", label: "Archaea" },
  unknown:            { draw: "unknown",   color: "#777777", label: "Unknown" },
};

// The Excel fallback holds free-text taxonomy, so match on keywords too.
const KEYWORDS = [
  [/synthetic|designed|artificial/i, "synthetic"], [/amphibia|frog|toad/i, "amphibian"],
  [/mammal|human|homo sapiens|bovine|mouse|pig/i, "mammal"], [/plant|viridiplantae/i, "plant"],
  [/bacteri/i, "bacteria"], [/vir(us|al)/i, "virus"], [/fung/i, "fungi"], [/insect/i, "insect"],
  [/invertebrate/i, "invertebrate"], [/vertebrate|fish|bird|reptile/i, "other vertebrate"],
  [/archae/i, "archaea"], [/eukaryot|protist/i, "other eukaryote"], [/animal/i, "other animal"],
];

export function taxonomyGroup(tax) {
  const t = String(tax ?? "").trim().toLowerCase();
  if (!t) return null;
  if (GROUPS[t]) return GROUPS[t];
  const hit = KEYWORDS.find(([re]) => re.test(t));
  return hit ? GROUPS[hit[1]] : { ...GROUPS.unknown, label: String(tax).trim() };
}

export function TaxonomyIcon({ tax, size = 16 }) {
  const g = taxonomyGroup(tax) || GROUPS.unknown;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" {...ICON_STROKE}>
      {DRAW[g.draw] || ICONS[g.draw]}
    </svg>
  );
}

// A coloured pill: icon + group name. `size` is "sm" (search results, fields)
// or "lg" (the peptide page header).
export default function TaxonomyBadge({ tax, size = "sm", prefix }) {
  const g = taxonomyGroup(tax);
  if (!g) return null;
  const lg = size === "lg";
  return (
    <span title={`Source organism group: ${g.label}`} style={{
      display: "inline-flex", alignItems: "center", gap: lg ? 8 : 5,
      background: g.color, color: "#fff", borderRadius: 999,
      padding: lg ? "6px 14px 6px 8px" : "2px 10px 2px 6px",
      fontSize: lg ? 13 : 11.5, fontWeight: 600, letterSpacing: "0.02em", lineHeight: 1.3, whiteSpace: "nowrap",
    }}>
      <span style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        width: lg ? 26 : 18, height: lg ? 26 : 18, borderRadius: "50%", background: "rgba(255,255,255,0.18)",
      }}>
        <TaxonomyIcon tax={tax} size={lg ? 17 : 13} />
      </span>
      {prefix && <span style={{ fontWeight: 400, opacity: 0.85 }}>{prefix}</span>}
      {g.label}
    </span>
  );
}
