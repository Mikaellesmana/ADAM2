import React, { useEffect, useRef, useState } from "react";
import useRevealOnScroll from "../useRevealOnScroll";
import { API_BASE } from "../api";

// Headline figures, counted live by the server (/api/stats). Records and
// unique peptides differ because the same peptide is often reported by more
// than one database or paper; the note under each figure says so.
// Every figure counts peptides (or sources of them), so no two numbers on the
// strip measure the same thing twice. Source entries appear only in a note.
const STAT_FIELDS = [
  { key: "uniquePeptides",      label: "Antimicrobial Peptides",
    note: (s) => `from ${s.peptideRecords.toLocaleString()} source entries, duplicates merged` },
  { key: "validatedPeptides",   label: "Experimentally Validated", note: () => "peptides tested in the lab" },
  { key: "integratedDatabases", label: "Integrated Databases",     note: () => "DRAMP · CAMP · dbAMP · DBAASP · APD · ADAM" },
  { key: "pubmedPapers",        label: "PubMed Papers",            note: () => "cited as evidence" },
];

const features = [
  {
    title: "Search AMP",
    desc: "Find antimicrobial peptides by name, sequence, or ID",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="28" height="28">
        <circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" strokeLinecap="round" />
      </svg>
    ),
    link: "/search",
    cta: "Search",
  },
  {
    title: "Clustering List",
    desc: "Browse 136 structural fold clusters with 3D structures and sequence similarity networks",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="28" height="28">
        <circle cx="6" cy="12" r="2" /><circle cx="18" cy="6" r="2" /><circle cx="18" cy="18" r="2" />
        <path d="M8 11.5l8-4M8 12.5l8 4" strokeLinecap="round" />
      </svg>
    ),
    link: "/cluster",
    cta: "Browse",
  },
  {
    title: "Prediction System",
    desc: "Predict antimicrobial activity with SVM, HMM and ESM-C FLM models, or all three at once",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="28" height="28">
        <path d="M3 17l4-8 4 5 3-3 4 6" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="2" y="3" width="20" height="18" rx="2" />
      </svg>
    ),
    link: "/prediction",
    cta: "Predict",
  },
  {
    title: "Help",
    desc: "How to use each tool, database statistics and contact details",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="28" height="28">
        <path d="M4 19.5A2.5 2.5 0 016.5 17H20" strokeLinecap="round" />
        <path d="M4 4.5A2.5 2.5 0 016.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15z" />
      </svg>
    ),
    link: "/guide",
    cta: "Learn",
  },
];

// Checked 7 Dec 2026. dbAMP 3.0 is online again at ycclab.cuhk.edu.cn/dbAMP/.
// CAMP moved to camp.bicnirrh.res.in (CAMPR4). DRAMP's site cannot be reached,
// so its card links to the DRAMP 3.0 paper on PubMed instead. Each card shows
// the database's illustrated logo (public/dblogos). They are rebuilt from the
// PNGs in public/ so all five share
// one 3:2 rounded-oval outline at 600x400 (3x the size shown): each picture is
// trimmed, fitted with its title whole, and the space it leaves inside the
// outline filled with a blurred copy of its own colours, which also hides the
// flat, cut-off sides some of the originals had.
const related = [
  { name: "dbAMP",  desc: "Database of Antimicrobial Peptides (dbAMP 3.0)",   url: "https://ycclab.cuhk.edu.cn/dbAMP/" },
  { name: "DBAASP", desc: "Database of Antimicrobial Activity and Structure of Peptides", url: "https://dbaasp.org/" },
  { name: "CAMP",   desc: "Collection of Antimicrobial Peptides (CAMPR4)",    url: "https://camp.bicnirrh.res.in/" },
  { name: "APD",    desc: "Antimicrobial Peptide Database (APD3, UNMC)",      url: "https://aps.unmc.edu/" },
  { name: "DRAMP",  desc: "Data Repository of Antimicrobial Peptides",        url: "https://pubmed.ncbi.nlm.nih.gov/34390348/" },
];

// Newest first. Older entries are left as written: they describe the site as it
// was at the time, not as it is now.
const updates = [
  { date: "Dec 2026", title: "Site revisions", body: "ADAM2 is now described as a database throughout, and the whole site is in English (Pepi still answers in English or Chinese). The search bar finds an entry by its ADAM ID. Each activity icon has its own colour. Team members on the Help page are named in English and linked to their email by name. Lactoferricin B is a one-click example in Sequence Search, the Prediction System and Structure Search, where it loads PDB 1LFC; Cecropin A and Indolicidin are no longer examples." },
  { date: "Dec 2026", title: "Database corrections (v5)", body: "Every merged record was checked against the original download files of its source databases, and the problems left by the merge were fixed. 139 molecules that had joined different compounds (different D-residue positions or end modifications) were split by source, and their D/L forms were recalculated from the original DRAMP and CAMP sequences. The test organisms of the activity data (strains, viruses, red-blood-cell species) were checked against the position in the original text and misplaced ones corrected. Activity text that DRAMP records but was missing here was added back. 16 exact duplicate records were merged, and their old IDs now redirect to the kept record. No measured values were changed." },
  { date: "Dec 2026", title: "Database corrections (v4)", body: "The ADAM2 database was corrected following external review. A peptide now counts as Cyclic only when its backbone is joined head to tail, so disulfide bonds alone no longer make it cyclic (Cyclic molecules went from 1,385 to 812, and cyclotides and θ-defensins are now labelled correctly). Antitumor data were separated from cytotoxicity into a category of their own. Antiviral data now carry standardised virus names. Hemolysis tests have their species restored. The spelling of synthetic sources and some other terms was made consistent. Peptide and record counts are unchanged." },
  { date: "Dec 2026", title: "AI assistant renamed, activity icons", body: "The AI assistant is now called Pepi. Search results show activities as icons; hover over an icon to see the activity name. Student numbers were removed from the Help page. The ESM-C FLM label on the Prediction System page is centred. The related-database images were remade with the same frame and size at a higher resolution. The database statistics on the Help page gained an UpSet plot showing which source databases list each peptide." },
  { date: "Dec 2026", title: "Home page figures and text corrections", body: "Home page figures now count peptides: antimicrobial peptides, experimentally validated peptides, the 6 databases integrated directly, and PubMed papers. Binding target was renamed Molecular target and its spelling tidied. UniProt and PubMed IDs each link separately. The Help page lists the teaching assistants' contacts. Sequence Search was rebuilt from the current database (from 26,788 to 55,761 sequences). Several descriptions that did not match what the tools actually do were corrected." },
  { date: "Dec 2026", title: "Site content update", body: "Home page figures now show peptide records, unique peptides, source databases and validated entries. The AI assistant was given a name. Activities on the peptide page are shown as icons. The search pages gained introductions, and their examples now use well-known AMPs such as LL-37 and Magainin 2. Structure Search results show the file name and the full cluster name. Line widths in the cluster network follow similarity. Related databases have logos and updated links (the dbAMP site is back online)." },
  { date: "Dec 2026", title: "Database update (December 2026 release)", body: "The site now uses the reorganised ADAM2 database with 57,472 peptide records. Origins were reassigned with NCBI Taxonomy (unknown origins fell from 6,204 to 3,056), references were consolidated from 7,080 to 6,178 papers, and activities were grouped into 32 classes. 9 exact duplicate records were merged into the kept record, and their old URLs redirect to it." },
  { date: "Dec 2026", title: "Related database links updated", body: "CAMP and DRAMP now use their new official addresses, and dbAMP links to the dbAMP 3.0 site." },
  { date: "Oct 2026", title: "New download page", body: "The full database (CSV) and all sequences (FASTA) can be downloaded directly. The files are generated from the current database, so their counts follow each update." },
  { date: "Oct 2026", title: "New ADAM2 logo", body: "The whole site now uses the ADAM2 logo, keeping the deep red of the original. It displays clearly on both desktop and mobile." },
  { date: "Oct 2026", title: "Database statistics on the Help page", body: "New charts of peptide origins, activity distribution and sequence length, all computed from live data, with an explanation of what the Unclassified entries are." },
  { date: "Oct 2026", title: "Prediction models retrained on balanced data", body: "29,213 AMP and 29,213 non-AMP sequences. Five-fold cross-validation accuracy is 89.2% for SVM, 84.5% for HMM and 94.8% for ESM-C FLM." },
  { date: "Oct 2026", title: "Database expanded to 57,385 entries", body: "The site now uses the latest ADAM2 database with 57,385 peptide entries (previously 26,788)." },
  { date: "May 2025", title: "System rebuilt", body: "The front end was rebuilt with React 18 and Vite, with a modern, responsive interface." },
  { date: "May 2025", title: "Cluster browsing launched", body: "New pages browse the top 30 structural clusters, with RCSB PDB structure thumbnails and sequence similarity networks that can be viewed full screen." },
  { date: "May 2025", title: "Prediction system integrated", body: "The SVM and HMM prediction pipelines were integrated into the new system, so sequences can be submitted from the web page and results returned directly." },
];

export default function HomePage() {
  const heroRef = useRef(null);

  useRevealOnScroll(0.1);

  const [stats, setStats] = useState(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/api/stats`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && d) setStats(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  return (
    <>
      <style>{`

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        :root {
          --navy: #2a2a2a;
          --navy-mid: #383838;
          --navy-light: #E84545;
          --accent: #c93333;
          --accent-light: #E84545;
          --cream: #E3E1DC;
          --warm-white: #F3F3F1;
          --border: #cccac4;
          --text: #1c1c1c;
          --muted: #6b6b6b;
          --card-bg: #ffffff;
          --serif: 'Source Serif 4', Georgia, serif;
          --sans: 'IBM Plex Sans', sans-serif;
          --mono: 'IBM Plex Mono', monospace;
        }

        body { font-family: var(--sans); color: var(--text); background: var(--warm-white); }

        /* ── Animations ── */
        [data-fade] { opacity: 0; transform: translateY(18px); transition: opacity 0.55s ease, transform 0.55s ease; }
        [data-fade].visible { opacity: 1; transform: translateY(0); }
        [data-fade-delay="1"] { transition-delay: 0.08s; }
        [data-fade-delay="2"] { transition-delay: 0.16s; }
        [data-fade-delay="3"] { transition-delay: 0.24s; }
        [data-fade-delay="4"] { transition-delay: 0.32s; }
        [data-fade-delay="5"] { transition-delay: 0.40s; }
        [data-fade-delay="6"] { transition-delay: 0.48s; }

        /* ── Hero ── */
        .hero {
          background: var(--navy);
          color: #fff;
          padding: 72px 48px 80px;
          position: relative;
          overflow: hidden;
        }
        .hero::before {
          content: '';
          position: absolute;
          inset: 0;
          background: repeating-linear-gradient(
            90deg,
            rgba(255,255,255,0.02) 0px,
            rgba(255,255,255,0.02) 1px,
            transparent 1px,
            transparent 60px
          ),
          repeating-linear-gradient(
            180deg,
            rgba(255,255,255,0.02) 0px,
            rgba(255,255,255,0.02) 1px,
            transparent 1px,
            transparent 60px
          );
          pointer-events: none;
        }
        .hero-inner { max-width: 1100px; margin: 0 auto; position: relative; }
        .hero-eyebrow {
          font-family: var(--mono);
          font-size: 11px;
          letter-spacing: 0.14em;
          text-transform: uppercase;
          color: rgba(255,255,255,0.45);
          margin-bottom: 20px;
        }
        /* One line on desktop and tablet: the title is about 24.2 times its
           font size wide, so the size follows the width available. Phones,
           too narrow for a readable single line, let it wrap. */
        .hero-title {
          font-family: var(--serif);
          font-size: min(44px, calc((100vw - 96px) / 24.8));
          white-space: nowrap;
          font-weight: 300;
          line-height: 1.18;
          margin-bottom: 18px;
          letter-spacing: -0.01em;
        }
        .hero-title em { font-style: italic; color: rgba(255,255,255,0.75); }
        .hero-sub {
          font-size: 15px;
          color: rgba(255,255,255,0.6);
          max-width: 480px;
          line-height: 1.7;
          margin-bottom: 40px;
          font-weight: 300;
        }
        .hero-actions { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
        .btn-primary {
          background: var(--accent);
          color: #fff;
          text-decoration: none;
          padding: 10px 24px;
          font-size: 13px;
          font-weight: 500;
          letter-spacing: 0.04em;
          border-radius: 3px;
          transition: background 0.15s;
          display: inline-block;
        }
        .btn-primary:hover { background: var(--accent-light); }
        .btn-ghost {
          color: rgba(255,255,255,0.7);
          text-decoration: none;
          font-size: 13px;
          padding: 10px 24px;
          border: 1px solid rgba(255,255,255,0.2);
          border-radius: 3px;
          transition: border-color 0.15s, color 0.15s;
          display: inline-block;
        }
        .btn-ghost:hover { border-color: rgba(255,255,255,0.5); color: #fff; }

        /* ── Stats Bar ── */
        .stats-bar {
          background: #222222;
          border-top: 1px solid rgba(255,255,255,0.06);
        }
        .stats-inner {
          max-width: 1100px;
          margin: 0 auto;
          display: flex;
          padding: 0 48px;
        }
        .stat-item {
          flex: 1;
          padding: 22px 0;
          text-align: center;
          border-right: 1px solid rgba(255,255,255,0.08);
        }
        .stat-item:last-child { border-right: none; }
        .stat-value {
          font-family: var(--mono);
          font-size: 24px;
          color: #fff;
          font-weight: 400;
          display: block;
          margin-bottom: 4px;
        }
        .stat-label {
          font-size: 11px;
          color: rgba(255,255,255,0.42);
          letter-spacing: 0.08em;
          text-transform: uppercase;
          display: block;
        }
        .stat-note { display: block; margin-top: 3px; font-size: 11px; color: rgba(255,255,255,0.3); }

        /* ── AI assistant highlight ── */
        .ai-band { background: var(--warm-white); padding: 40px 48px 0; }
        .ai-card {
          max-width: 1100px; margin: 0 auto;
          display: flex; align-items: center; gap: 24px;
          background: #fff; border: 1px solid var(--border); border-left: 4px solid var(--accent);
          border-radius: 6px; padding: 22px 26px;
        }
        .ai-card img { width: 72px; height: 72px; object-fit: contain; flex-shrink: 0; }
        .ai-card-body { flex: 1; min-width: 0; }
        .ai-card-label { font-family: var(--mono); font-size: 10px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--accent); margin-bottom: 6px; }
        .ai-card-title { font-family: var(--serif); font-size: 22px; color: var(--navy); margin-bottom: 6px; }
        .ai-card-text { font-size: 13.5px; color: var(--muted); line-height: 1.65; }
        .ai-card-btn {
          flex-shrink: 0; background: var(--accent); color: #fff; border: 0; border-radius: 3px;
          padding: 10px 20px; font: 500 13px var(--sans); letter-spacing: 0.04em; cursor: pointer;
        }
        .ai-card-btn:hover { background: var(--accent-light); }

        /* ── Sections ── */
        .section { padding: 64px 48px; }
        .section-inner { max-width: 1100px; margin: 0 auto; }
        .section-label {
          font-family: var(--mono);
          font-size: 10px;
          letter-spacing: 0.16em;
          text-transform: uppercase;
          color: var(--accent);
          margin-bottom: 12px;
        }
        .section-title {
          font-family: var(--serif);
          font-size: clamp(22px, 2.5vw, 30px);
          font-weight: 400;
          color: var(--navy);
          margin-bottom: 8px;
          letter-spacing: -0.01em;
        }
        .section-desc {
          font-size: 14px;
          color: var(--muted);
          max-width: 540px;
          line-height: 1.7;
          margin-bottom: 40px;
        }

        /* ── Feature grid ── */
        .feature-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 1px;
          background: var(--border);
          border: 1px solid var(--border);
          border-radius: 6px;
          overflow: hidden;
        }
        .feature-card {
          background: var(--card-bg);
          padding: 32px 28px;
          text-decoration: none;
          color: inherit;
          transition: background 0.15s;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .feature-card:hover { background: #f9f8f5; }
        .feature-icon {
          width: 44px; height: 44px;
          background: #eae8e3;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--navy-light);
          flex-shrink: 0;
        }
        .feature-title {
          font-size: 14px;
          font-weight: 500;
          color: var(--navy);
          margin-bottom: 4px;
        }
        .feature-desc {
          font-size: 13px;
          color: var(--muted);
          line-height: 1.6;
          flex: 1;
        }
        .feature-link {
          font-size: 12px;
          color: var(--accent);
          font-weight: 500;
          letter-spacing: 0.04em;
          display: flex;
          align-items: center;
          gap: 4px;
          margin-top: 4px;
        }

        /* ── What is section ── */
        .about-section { background: var(--cream); }
        .about-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 48px;
          align-items: start;
        }
        .about-body {
          font-size: 14px;
          color: #444;
          line-height: 1.8;
        }
        .about-body p { margin-bottom: 16px; }
        .about-body strong { color: var(--navy); font-weight: 500; }
        .quick-links { list-style: none; }
        .quick-links li {
          border-bottom: 1px solid var(--border);
          padding: 10px 0;
        }
        .quick-links li:first-child { border-top: 1px solid var(--border); }
        .quick-links a {
          font-size: 13px;
          color: var(--navy-light);
          text-decoration: none;
          display: flex;
          align-items: center;
          justify-content: space-between;
          transition: color 0.12s;
        }
        .quick-links a:hover { color: var(--accent); }
        .quick-links a::after { content: '→'; font-size: 12px; opacity: 0.5; }

        /* ── Related DBs ── */
        /* Wrapping row of bordered cards: a short last row is centred instead
           of leaving an empty grey cell. 5 per row on desktop, 3 below 900px. */
        .related-grid {
          --rel-gap: 12px; --rel-cols: 5;
          display: flex; flex-wrap: wrap; justify-content: center;
          gap: var(--rel-gap);
        }
        .related-card {
          flex: 0 0 calc((100% - (var(--rel-cols) - 1) * var(--rel-gap)) / var(--rel-cols));
          box-sizing: border-box;
          background: var(--card-bg);
          border: 1px solid var(--border);
          border-radius: 6px;
          padding: 24px 20px;
          text-decoration: none;
          color: inherit;
          transition: background 0.15s;
          text-align: center;
        }
        .related-card:hover { background: #f9f8f5; }
        /* Every picture is the same 3:2 shape, so a fixed aspect ratio shows
           them all at one size, as wide as the card allows up to 200px. */
        .related-logo {
          display: block; width: 100%; max-width: 200px; height: auto;
          aspect-ratio: 3 / 2; object-fit: contain; margin: 0 auto 14px;
          transition: transform 0.2s ease;
        }
        .related-card:hover .related-logo { transform: scale(1.03); }
        .related-name {
          font-size: 13px;
          font-weight: 500;
          color: var(--navy);
          margin-bottom: 4px;
        }
        .related-desc {
          font-size: 11px;
          color: var(--muted);
          line-height: 1.5;
        }

        /* ── Updates ── */
        .updates-list { display: flex; flex-direction: column; gap: 0; }
        .update-item {
          display: grid;
          grid-template-columns: 90px 1fr;
          gap: 24px;
          padding: 24px 0;
          border-bottom: 1px solid var(--border);
        }
        .update-item:first-child { border-top: 1px solid var(--border); }
        .update-date {
          font-family: var(--mono);
          font-size: 11px;
          color: var(--muted);
          padding-top: 3px;
          letter-spacing: 0.05em;
        }
        .update-title {
          font-size: 14px;
          font-weight: 500;
          color: var(--navy);
          margin-bottom: 6px;
        }
        .update-body { font-size: 13px; color: var(--muted); line-height: 1.65; }

        @media (max-width: 900px) {
          .hero { padding: 48px 20px 56px; }
          .hero-title { font-size: calc((100vw - 40px) / 24.8); }
          .section { padding: 48px 20px; }
          .stats-inner { padding: 0 20px; flex-wrap: wrap; }
          .ai-band { padding: 32px 20px 0; }
          .stat-item { flex: 1 1 50%; border-right: none; border-bottom: 1px solid rgba(255,255,255,0.08); }
          .feature-grid { grid-template-columns: 1fr 1fr; }
          .about-grid { grid-template-columns: 1fr; }
          .related-grid { --rel-cols: 3; }
        }
       @media (max-width: 900px) {
        .feature-grid { grid-template-columns: 1fr 1fr; }
        }
        @media (max-width: 640px) {
          .hero-title { white-space: normal; font-size: 30px; }
        }
        @media (max-width: 560px) {
          .feature-grid { grid-template-columns: 1fr; }
          .ai-card { flex-direction: column; text-align: center; padding: 20px 18px; }
          .related-grid { --rel-gap: 8px; }
          .related-card { padding: 18px 8px; }
          /* Date above the update instead of a narrow date column. */
          .update-item { grid-template-columns: 1fr; gap: 6px; padding: 18px 0; }
          .update-date { padding-top: 0; }
        }
      `}</style>

      {/* Hero */}
      <section className="hero">
        <div className="hero-inner">
          <p className="hero-eyebrow">ADAM2 · A Database of Antimicrobial Peptides</p>
          <h1 className="hero-title" ref={heroRef}>
            Structure, function &amp; activity of <em>antimicrobial peptides</em>
          </h1>
          <p className="hero-sub">
            Antimicrobial peptides from six public databases, merged into one curated
            database with structure, activity and literature annotations, plus prediction
            and clustering tools.
          </p>
          <div className="hero-actions">
            <a href="/search" className="btn-primary">Search AMP</a>
            <a href="/cluster" className="btn-ghost">Clustering List</a>
          </div>
        </div>
      </section>

      {/* Stats bar */}
      <div className="stats-bar">
        <div className="stats-inner">
          {STAT_FIELDS.map((s) => (
            <div className="stat-item" key={s.label}>
              <span className="stat-value">
                {stats ? stats[s.key].toLocaleString() : "—"}
              </span>
              <span className="stat-label">{s.label}</span>
              <span className="stat-note">{stats ? s.note(stats) : " "}</span>
            </div>
          ))}
        </div>
      </div>

      {/* AI assistant: Pepi, the octopus in the corner of every page */}
      <div className="ai-band">
        <div className="ai-card" data-fade>
          <img src="/mascot/octopus.webp" alt="" width="72" height="70" />
          <div className="ai-card-body">
            <p className="ai-card-label">AI assistant</p>
            <p className="ai-card-title">Ask Pepi</p>
            <p className="ai-card-text">
              Pepi is ADAM's AI assistant, the octopus in the corner of every page. Ask in English
              or 中文 how to use the site, or type a peptide name, an ADAM ID or a sequence to
              jump straight to the entry.
            </p>
          </div>
          <button type="button" className="ai-card-btn"
            onClick={() => window.dispatchEvent(new Event("adam-assistant-open"))}>
            Chat with Pepi
          </button>
        </div>
      </div>

      {/* Feature grid */}
      <section className="section" style={{ background: "var(--warm-white)" }}>
        <div className="section-inner">
          <p className="section-label" data-fade>Tools &amp; Resources</p>
          <h2 className="section-title" data-fade>Explore the Database</h2>
          <p className="section-desc" data-fade>
            Access curated AMP data, predictive models, and clustering tools through
            the modules below.
          </p>
          <div className="feature-grid">
            {features.map((f, i) => (
              <a
                key={f.title}
                href={f.link}
                className="feature-card"
                data-fade
                data-fade-delay={String((i % 3) + 1)}
              >
                <div className="feature-icon">{f.icon}</div>
                <div>
                  <p className="feature-title">{f.title}</p>
                  <p className="feature-desc">{f.desc}</p>
                </div>
                <span className="feature-link">{f.cta} →</span>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* About section */}
      <section className="section about-section">
        <div className="section-inner">
          <div className="about-grid">
            <div data-fade>
              <p className="section-label">About</p>
              <h2 className="section-title">What is ADAM?</h2>
              <div className="about-body">
                <p>
                  <strong>ADAM is a curated database of antimicrobial peptides (AMPs)</strong> collected
                  from published literature and public repositories. Entries from six source databases
                  are merged into one database, checked for duplicates and errors, and annotated with
                  structural and functional data.
                </p>
                <p>
                  AMPs are small, naturally occurring or synthetic peptides that exhibit broad-spectrum
                  activity against bacteria, fungi, viruses, and parasites. ADAM provides a
                  centralised resource for researchers studying innate immunity and peptide-based
                  therapeutics.
                </p>
                <p>
                  Integrated computational tools — SVM and HMM classifiers, a fine-tuned ESM-C protein
                  language model (ESM-C FLM), and a weighted ensemble of all three — allow users to predict
                  activity for novel sequences directly from the web interface. Pepi, the site's AI
                  assistant, answers questions about the database and the tools.
                </p>
              </div>
            </div>
            <div data-fade data-fade-delay="2">
              <p className="section-label" style={{ marginTop: 0 }}>Quick access</p>
              <ul className="quick-links">
                <li><a href="/search">Search by peptide name or ID</a></li>
                <li><a href="/search/sequence">Search by amino acid sequence</a></li>
                <li><a href="/search">Search by activity</a></li>
                <li><a href="/cluster">Browse structural fold clusters</a></li>
                <li><a href="/prediction">Run activity prediction</a></li>
                <li><a href="/download">Download full database</a></li>
                <li><a href="/guide">Read the help page</a></li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Related databases */}
      <section className="section" style={{ background: "var(--warm-white)", paddingTop: 0 }}>
        <div className="section-inner">
          <p className="section-label" data-fade>External Resources</p>
          <h2 className="section-title" data-fade>Related Databases</h2>
          <p className="section-desc" data-fade>Other curated antimicrobial peptide repositories. Click a card to open the database's website.</p>
          <div className="related-grid">
            {related.map((db, i) => (
              <a
                key={db.name}
                href={db.url}
                target="_blank"
                rel="noreferrer"
                className="related-card"
                data-fade
                data-fade-delay={String(i + 1)}
              >
                <img className="related-logo" src={`/dblogos/${db.name.toLowerCase()}.webp`} alt="" loading="lazy" width="600" height="400" />
                <p className="related-name">{db.name}</p>
                <p className="related-desc">{db.desc}</p>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Updates */}
      <section className="section" style={{ background: "var(--cream)" }}>
        <div className="section-inner">
          <p className="section-label" data-fade>Changelog</p>
          <h2 className="section-title" data-fade>Latest Updates</h2>
          <div className="updates-list">
            {updates.map((u, i) => (
              <div
                key={u.title}
                className="update-item"
                data-fade
                data-fade-delay={String(i + 1)}
              >
                <p className="update-date">{u.date}</p>
                <div>
                  <p className="update-title">{u.title}</p>
                  <p className="update-body">{u.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

    </>
  );
}