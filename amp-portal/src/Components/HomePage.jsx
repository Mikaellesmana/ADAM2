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
// CAMP moved to camp.bicnirrh.res.in (CAMPR4). DRAMP's https address does not
// answer, its http one does. Each card shows a line icon in the same style as
// the feature cards above (beige tile, red strokes on a 24x24 grid), picked
// for what the database is: a database, a lab flask for activity and
// structure, a stacked collection, a reference book and a repository box.
const related = [
  {
    name: "dbAMP", desc: "Database of Antimicrobial Peptides (dbAMP 3.0)", url: "https://ycclab.cuhk.edu.cn/dbAMP/",
    icon: <><ellipse cx="12" cy="5.5" rx="7" ry="2.5" /><path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13" /><path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" /></>,
  },
  {
    name: "DBAASP", desc: "Database of Antimicrobial Activity and Structure of Peptides", url: "https://dbaasp.org/",
    icon: <><path d="M9 3h6M10 3v6.5L4.8 18.2A2 2 0 006.5 21h11a2 2 0 001.7-2.8L14 9.5V3" /><path d="M7.2 15h9.6" /></>,
  },
  {
    name: "CAMP", desc: "Collection of Antimicrobial Peptides (CAMPR4)", url: "https://camp.bicnirrh.res.in/",
    icon: <><path d="M12 3l9 4.5-9 4.5-9-4.5z" /><path d="M3 12l9 4.5 9-4.5" /><path d="M3 16.5l9 4.5 9-4.5" /></>,
  },
  {
    name: "APD", desc: "Antimicrobial Peptide Database (APD3, UNMC)", url: "https://aps.unmc.edu/",
    icon: <><path d="M12 6.5C10 5 7 4.5 3.5 5v13.5c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z" /><path d="M12 6.5V20" /></>,
  },
  {
    name: "DRAMP", desc: "Data Repository of Antimicrobial Peptides", url: "http://dramp.cpu-bioinfor.org/",
    icon: <><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10a1 1 0 001 1h12a1 1 0 001-1V9" /><path d="M10 13h4" /></>,
  },
];

// Newest first. Older entries are left as written: they describe the site as it
// was at the time, not as it is now.
const updates = [
  { date: "Dec 2026", title: "AI 助理改名與活性圖示", body: "AI 助理由「八八」改名為「Pepi」；搜尋結果的活性改以圖示呈現，滑鼠移到圖示上即顯示活性名稱；說明頁移除學號；預測系統頁 ESM-C FLM 標示置中；相關資料庫改用與網站一致的線條圖示。" },
  { date: "Dec 2026", title: "首頁統計與說明文字修正", body: "首頁統計改以胜肽為單位：抗菌肽數、實驗驗證的胜肽數、直接整合的 6 個資料庫與 PubMed 論文數；Binding target 改名為 Molecular target 並整理拼字；UniProt 與 PubMed 編號各自連結；說明頁加入助教聯絡方式；序列搜尋改用目前資料庫重建（由 26,788 條增至 55,761 條序列）；修正多處與實際功能不符的說明文字。" },
  { date: "Dec 2026", title: "網站內容更新", body: "首頁統計改為肽段記錄、不重複肽段、來源資料庫與實驗驗證筆數；AI 助理命名為「八八」；胜肽頁的活性以圖示呈現；搜尋頁加上簡介，範例改用 LL-37、Magainin 2 等知名抗菌肽；結構搜尋結果顯示檔名與叢集全名；叢集網絡圖的線條粗細依相似度呈現；相關資料庫加上圖示並更新連結（dbAMP 官網已恢復）。" },
  { date: "Dec 2026", title: "資料庫更新（2026 年 12 月版）", body: "改用重新整理的 ADAM2 資料庫，收錄 57,472 筆肽段。來源分類依 NCBI Taxonomy 重新判定（未知來源由 6,204 筆降至 3,056 筆）、文獻由 7,080 篇整併為 6,178 篇、活性分類整理為 32 類；9 筆完全重複的記錄已併入保留的記錄，舊網址會自動轉到新記錄。" },
  { date: "Dec 2026", title: "更新相關資料庫連結", body: "CAMP 與 DRAMP 改用官方新網址，dbAMP 改連到 dbAMP 3.0 官網。" },
  { date: "Oct 2026", title: "新增資料下載頁面", body: "可直接下載完整資料集（CSV）與所有序列（FASTA），檔案由目前的資料庫即時產生，筆數隨資料庫更新。" },
  { date: "Oct 2026", title: "新版 ADAM2 標誌", body: "全站更換為 ADAM2 標誌，並沿用原標誌的深紅色調；在桌機與手機上皆可清楚顯示。" },
  { date: "Oct 2026", title: "說明頁新增資料庫統計", body: "新增肽段來源、活性分佈與序列長度圖表，數據皆由即時資料計算，並說明「未分類」條目的組成。" },
  { date: "Oct 2026", title: "預測模型以平衡資料重新訓練", body: "AMP 與非 AMP 序列各 29,213 筆；SVM、HMM 與 ESM-C FLM 的五折交叉驗證準確率分別為 89.2%、84.5% 與 94.8%。" },
  { date: "Oct 2026", title: "資料庫擴充至 57,385 筆", body: "網站改用最新版 ADAM2 資料庫，收錄 57,385 筆肽段資料（原為 26,788 筆）。" },
  { date: "May 2025", title: "系統重建完成", body: "前端採用 React 18 搭配 Vite 全面重建，介面現代化並支援響應式排版，操作體驗大幅提升。" },
  { date: "May 2025", title: "叢集瀏覽功能上線", body: "新增前 30 個結構叢集瀏覽頁面，整合 RCSB PDB 結構縮圖與序列相似性網絡圖，支援全螢幕檢視。" },
  { date: "May 2025", title: "預測系統整合完成", body: "SVM 與 HMM 預測管線成功整合至新系統，使用者可直接透過網頁介面提交序列並取得預測結果。" },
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
        /* Same beige tile and red line icon as .feature-icon, a size up. */
        .related-logo {
          width: 56px; height: 56px; margin: 0 auto 14px;
          background: #eae8e3; border-radius: 10px;
          display: flex; align-items: center; justify-content: center;
          color: var(--navy-light);
          transition: background 0.15s, color 0.15s;
        }
        .related-card:hover .related-logo { background: #f3dede; color: var(--accent); }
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
          <p className="hero-eyebrow">ADAM2 · A Dataset of Antimicrobial Peptides</p>
          <h1 className="hero-title" ref={heroRef}>
            Structure, function &amp; activity of <em>antimicrobial peptides</em>
          </h1>
          <p className="hero-sub">
            Antimicrobial peptides from six public databases, merged into one curated
            dataset with structure, activity and literature annotations, plus prediction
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
                  are merged into one dataset, checked for duplicates and errors, and annotated with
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
                <li><a href="/download">Download full dataset</a></li>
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
                <div className="related-logo" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    {db.icon}
                  </svg>
                </div>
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