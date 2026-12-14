import React from "react";

// One small line icon per activity class, so a peptide's activities read at a
// glance (a bacterium for Antibacterial, a mushroom for Antifungal, ...).
// Each picture has its own colour (ICON_COLOR), so different activities can be
// told apart at a glance even before the shape is read. Classes without their
// own picture fall back to a peptide chain.

export const ICON_STROKE = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };

// A rod-shaped bacterium with a flagellum; the Gram-stain variants add a
// plus or minus badge.
const bacterium = (
  <>
    <rect x="4" y="7.5" width="17" height="9" rx="4.5" transform="rotate(-30 12.5 12)" />
    <path d="M5.2 17.2c-1.2.2-1.5 1.3-2.7 1.5M6.8 19c-.6.9-.3 2-1.3 2.6" />
    <circle cx="11" cy="13" r="0.8" fill="currentColor" /><circle cx="14.4" cy="11" r="0.8" fill="currentColor" />
  </>
);
const smallRod = (
  <>
    <rect x="1.8" y="5" width="13" height="7" rx="3.5" transform="rotate(-30 8.3 8.5)" />
    <path d="M2.6 12.6c-.9.2-1.1 1-2 1.2" />
    <circle cx="17.5" cy="17.5" r="5" />
  </>
);

export const ICONS = {
  bacterium,
  gramPos: <>{smallRod}<path d="M17.5 15v5M15 17.5h5" /></>,
  gramNeg: <>{smallRod}<path d="M15 17.5h5" /></>,
  fungus: (
    <>
      <path d="M3 12a9 7 0 0118 0z" />
      <path d="M10 12v7a2 2 0 004 0v-7" />
      <circle cx="9" cy="8.5" r="0.8" fill="currentColor" /><circle cx="14.5" cy="7.5" r="0.8" fill="currentColor" />
    </>
  ),
  virus: (
    <>
      <circle cx="12" cy="12" r="5" />
      <path d="M12 7V3.5M12 17v3.5M7 12H3.5M17 12h3.5M8.5 8.5L6 6M15.5 15.5L18 18M15.5 8.5L18 6M8.5 15.5L6 18" />
    </>
  ),
  cancer: (
    <>
      <circle cx="12" cy="12" r="8" strokeDasharray="3 2.2" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  parasite: (
    <>
      <path d="M4 15c2-6 5 2 8-3s5-4 8-1" />
      <circle cx="20" cy="11" r="1.6" />
      <path d="M4 15l-1.5 2" />
    </>
  ),
  insect: (
    <>
      <ellipse cx="12" cy="14" rx="4" ry="5.5" />
      <circle cx="12" cy="6.5" r="2" />
      <path d="M8 12H4M8 15.5l-3.5 1.5M16 12h4M16 15.5l3.5 1.5M10.5 4.8L9 3M13.5 4.8L15 3" />
    </>
  ),
  blood: <path d="M12 3.5s6 6.5 6 10.5a6 6 0 01-12 0c0-4 6-10.5 6-10.5z" />,
  cellBurst: (
    <>
      <path d="M12 4a8 8 0 016.9 4M20 12a8 8 0 01-4 6.9M12 20a8 8 0 01-6.9-4M4 12a8 8 0 014-6.9" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  biofilm: (
    <>
      <path d="M3 19h18M3 15c3-2 6 2 9 0s6 2 9 0" />
      <circle cx="8" cy="9" r="1.8" /><circle cx="15" cy="7" r="1.8" />
    </>
  ),
  toxin: (
    <>
      <path d="M12 3.5l9 16H3z" />
      <path d="M12 10v4.5M12 17.2v.3" />
    </>
  ),
  flame: <path d="M12 21c-4 0-6.5-2.8-6.5-6.2C5.5 10.5 10 9 9.5 3.5c3.5 2 7 5.8 7 10.8 0 1.2-.3 2.2-.8 3 .3-2-1-3.6-2.2-4.3.2 2.6-1.5 3.6-2.4 3.6S9.5 16 9.6 14.7C8.7 16.5 9.2 21 12 21z" />,
  bandage: (
    <>
      <rect x="2" y="8.5" width="20" height="7" rx="3.5" transform="rotate(-35 12 12)" />
      <path d="M10.5 11.5l.01.01M13.5 12.5l.01.01M12 10l.01.01M12 14l.01.01" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3l7.5 3v6c0 4.5-3.2 7.8-7.5 9-4.3-1.2-7.5-4.5-7.5-9V6z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  nerve: (
    <>
      <circle cx="9" cy="10" r="3" />
      <path d="M11.5 11.5L20 20M9 7V3M6.5 8.5L3.5 6M6 11H2.5M17 17l2.5-1M17.5 17.5l-.8 2.7" />
    </>
  ),
  noEntry: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6 18L18 6" />
    </>
  ),
  peptide: (
    <>
      <circle cx="4.5" cy="15" r="2" /><circle cx="10" cy="9" r="2" /><circle cx="15" cy="15" r="2" /><circle cx="20" cy="9" r="2" />
      <path d="M6 13.5l2.6-3M11.5 10.5l2.2 3M16.5 13.5l2.2-3" />
    </>
  ),
};

// Activity class (lower case) -> picture.
const BY_CLASS = {
  "antibacterial": "bacterium", "antibiotic": "bacterium", "broad spectrum": "bacterium", "anti-infective": "bacterium",
  "anti-gram-positive": "gramPos",
  "anti-gram-negative": "gramNeg",
  "antifungal": "fungus",
  "antiviral": "virus",
  "anticancer": "cancer", "antiproliferative": "cancer", "antitumor": "cancer",
  "antiprotozoal": "parasite", "antiparasitic": "parasite",
  "insecticidal": "insect",
  "hemolytic": "blood",
  "cytotoxic": "cellBurst", "cytolytic": "cellBurst", "anti-mammalian cells": "cellBurst", "archaeolytic": "cellBurst", "proteolytic": "cellBurst",
  "antibiofilm": "biofilm",
  "toxin": "toxin",
  "anti-inflammatory": "flame",
  "wound healing": "bandage",
  "immunomodulatory": "shield", "chemotactic": "shield", "defense response": "shield",
  "antinociceptive": "nerve", "antiallodynic": "nerve", "neuropeptide": "nerve",
  "non-antimicrobial": "noEntry", "non-antibacterial": "noEntry",
};

// Picture -> colour. Hues are spread so the classes that often appear together
// (Antibacterial, Gram-positive, Gram-negative, Antifungal, Antiviral,
// Anticancer, Antiparasitic, Insecticidal) never share one; all are dark
// enough to read on white.
export const ICON_COLOR = {
  bacterium: "#2e7d32", // green
  gramPos:   "#1565c0", // blue
  gramNeg:   "#d81b60", // pink
  fungus:    "#a0522d", // sienna
  virus:     "#ef6c00", // orange
  cancer:    "#7b1fa2", // purple
  parasite:  "#827717", // olive
  insect:    "#00838f", // cyan
  blood:     "#c62828", // red
  cellBurst: "#6d4c41", // brown
  biofilm:   "#607d8b", // blue grey
  toxin:     "#b8860b", // dark gold
  flame:     "#f4511e", // red orange
  bandage:   "#00897b", // teal
  shield:    "#3949ab", // indigo
  nerve:     "#ab47bc", // orchid
  noEntry:   "#757575", // grey
  peptide:   "#263238", // charcoal
};

export function activityIconName(activity) {
  return BY_CLASS[String(activity ?? "").trim().toLowerCase()] || "peptide";
}

export function activityColor(activity) {
  return ICON_COLOR[activityIconName(activity)];
}

// The icon draws in its activity's colour; pass plain to use the surrounding
// text colour instead.
export default function ActivityIcon({ activity, size = 14, className, plain = false }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className={className}
      style={plain ? undefined : { color: activityColor(activity) }} {...ICON_STROKE}>
      {ICONS[activityIconName(activity)]}
    </svg>
  );
}
