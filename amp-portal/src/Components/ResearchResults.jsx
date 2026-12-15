import { useEffect, useMemo, useRef, useState } from "react";
import { API_BASE } from "../api";
import PDBViewer from "./PDBViewer";

const FILE_URL = (dataset, file) => `${API_BASE}/api/research/file?dataset=${dataset}&file=${encodeURIComponent(file)}`;
const PAGE_SIZE = 24;
const ESM_FILE_URL = (file) => `${API_BASE}/api/research/esm/file?file=${encodeURIComponent(file)}`;
const ESM_KIND = { structure: "structure", plot: "plots", descriptions: "feature descriptions" };

// "In ADAM: LL-37 · ..." links for a result's sequence: the database entries
// with exactly that sequence, so a result leads back to its peptide page.
function AdamLinks({ sequence }) {
  const [hits, setHits] = useState(null);
  useEffect(() => {
    setHits(null);
    if (!sequence) return;
    fetch(`${API_BASE}/api/peptides/by-sequence?seq=${encodeURIComponent(sequence)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setHits)
      .catch(() => setHits([]));
  }, [sequence]);
  if (!sequence || hits === null) return null;
  return <div className="research-adam">
    <strong>In the ADAM database:</strong>{" "}
    {hits.length
      ? hits.map((h, i) => <span key={h.id}>{i > 0 && " · "}<a href={`/result/${h.id}`}>{h.name || h.adamId}</a></span>)
      : <span className="research-adam-none">no entry with exactly this sequence</span>}
  </div>;
}

// /research-results?seq=GIGKF... opens that sequence's ESM results (linked
// from the Clustering List).
const LINKED_SEQ = (new URLSearchParams(window.location.search).get("seq") || "").trim().toUpperCase().replace(/[^A-Z]/g, "");

export default function ResearchResults() {
  const [tab, setTab] = useState("esmfold");
  const [catalog, setCatalog] = useState({ alphafold: [], esmCount: 0 });
  const [analysis, setAnalysis] = useState([]);
  const [query, setQuery] = useState(LINKED_SEQ);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  // The ESM tab holds ~38,000 sequences, so the server searches and pages it.
  const [esm, setEsm] = useState({ total: 0, rows: [] });
  const [esmLoading, setEsmLoading] = useState(true);
  const pendingSeq = useRef(LINKED_SEQ);
  const detailRef = useRef(null);

  // On a phone the details sit below the list, so jump to them after a tap.
  function choose(item) {
    setSelected(item);
    if (window.matchMedia("(max-width: 760px)").matches) {
      setTimeout(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    }
  }

  useEffect(() => {
    Promise.all([
      fetch(`${API_BASE}/api/research/catalog`).then((r) => { if (!r.ok) throw new Error("Could not load structure archives."); return r.json(); }),
      fetch(`${API_BASE}/api/research/sequence-analysis`).then((r) => { if (!r.ok) throw new Error("Could not load sequence analysis."); return r.json(); }),
    ]).then(([results, sequenceResults]) => {
      setCatalog(results);
      setAnalysis(sequenceResults);
      setError("");
    }).catch((err) => setError(err.message)).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (tab !== "esmfold") return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      setEsmLoading(true);
      const params = new URLSearchParams({ q: query.trim(), page: String(page), size: String(PAGE_SIZE) });
      fetch(`${API_BASE}/api/research/esm?${params}`)
        .then((r) => { if (!r.ok) throw new Error("Could not load the ESM results."); return r.json(); })
        .then((data) => {
          if (cancelled) return;
          setEsm(data);
          const linked = pendingSeq.current && data.rows.find((r) => r.sequence === pendingSeq.current);
          if (linked) { pendingSeq.current = ""; choose(linked); }
        })
        .catch((err) => { if (!cancelled) setError(err.message); })
        .finally(() => { if (!cancelled) setEsmLoading(false); });
    }, query ? 250 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [tab, query, page]);

  const rows = useMemo(() => {
    if (tab === "esmfold") return [];
    const list = tab === "sequence" ? analysis : (catalog[tab] || []);
    const needle = query.trim().toLowerCase();
    return needle ? list.filter((item) => `${item.id} ${item.sequence || ""}`.toLowerCase().includes(needle)) : list;
  }, [analysis, catalog, query, tab]);
  const isEsm = tab === "esmfold";
  const total = isEsm ? esm.total : rows.length;
  const pageRows = isEsm ? esm.rows : rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const busy = loading || (isEsm && esmLoading);

  function changeTab(next) { setTab(next); setQuery(""); setPage(0); setSelected(null); }

  return <div className="research-page">
    <style>{`
      .research-page{max-width:1200px;margin:0 auto;padding:52px 32px 80px;color:#272727;font-family:'IBM Plex Sans',sans-serif}
      .research-kicker{font:600 11px 'IBM Plex Mono',monospace;letter-spacing:.13em;text-transform:uppercase;color:#a80000}
      .research-page h1{font:500 clamp(32px,5vw,48px) 'Source Serif 4',Georgia,serif;margin:12px 0 10px}
      .research-intro{max-width:760px;color:#666;line-height:1.7;margin:0 0 28px}
      .research-tabs{display:flex;gap:8px;flex-wrap:wrap;border-bottom:1px solid #ddd;margin-bottom:24px}
      .research-tab{background:none;border:0;padding:12px 16px;color:#666;font-family:inherit;font-size:14px;font-weight:500;cursor:pointer;border-bottom:2px solid transparent}
      .research-tab.active{color:#a80000;border-color:#a80000}
      .research-tools{display:flex;gap:14px;align-items:center;justify-content:space-between;margin:20px 0;color:#777;font-size:13px}
      .research-search{width:min(420px,100%);padding:11px 13px;border:1px solid #d7d7d3;border-radius:7px;background:white;font-family:inherit;font-size:14px}
      .research-layout{display:grid;grid-template-columns:minmax(240px, .72fr) minmax(0,1.5fr);gap:20px;align-items:start}
      .research-list,.research-detail{background:#fff;border:1px solid #e5e3df;border-radius:10px;overflow:hidden}
      .research-list{max-height:710px;overflow:auto}
      .research-row{width:100%;text-align:left;padding:13px 15px;border:0;border-bottom:1px solid #efeeeb;background:white;cursor:pointer;color:#333}
      .research-row:hover,.research-row.selected{background:#fff7f5}.research-row strong{display:block;font:500 13px 'IBM Plex Mono',monospace;overflow-wrap:anywhere}
      .research-row span{display:block;color:#999;font-size:11px;margin-top:5px}
      .research-detail{padding:20px;min-height:360px}.research-detail h2{font:500 20px 'IBM Plex Mono',monospace;overflow-wrap:anywhere;margin:0 0 8px}
      .research-meta{font-size:12px;color:#777;line-height:1.7;margin-bottom:16px}.research-visual{background:#f6f6f3;border-radius:8px;overflow:hidden;margin:14px 0}.research-visual img{width:100%;display:block}
      .research-detail iframe{width:100%;height:480px;border:0;background:white}.research-structure{height:380px;border:1px solid #eee;border-radius:8px;overflow:hidden}
      .research-links{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}.research-links a{color:#a80000;font-size:13px;text-decoration:none}.research-links a:hover{text-decoration:underline}
      .research-feature{border-top:1px solid #eee;padding:14px 0}.research-feature-head{display:flex;justify-content:space-between;gap:12px;font-size:13px}.research-feature p{font-size:12px;line-height:1.65;color:#666;white-space:pre-wrap;margin:8px 0}
      .research-adam{font-size:13px;color:#555;margin:0 0 14px;line-height:1.6}.research-adam a{color:#a80000;text-decoration:none}.research-adam a:hover{text-decoration:underline}.research-adam-none{color:#999}
      .research-exemplars{font-size:12px;color:#666;margin:4px 0 0}.research-exemplars summary{cursor:pointer;color:#a80000}.research-exemplars ul{margin:8px 0 0;padding-left:18px;line-height:1.6}
      .research-bar{height:5px;background:#eee;border-radius:5px;margin-top:8px}.research-bar i{display:block;height:100%;background:#c93333;border-radius:5px}
      .research-pager{display:flex;justify-content:space-between;align-items:center;padding:12px;color:#777;font-size:12px}.research-pager button{background:white;border:1px solid #ddd;border-radius:5px;padding:6px 10px;cursor:pointer}
      .research-empty{padding:36px 18px;text-align:center;color:#888;font-size:13px;line-height:1.6}.research-error{padding:14px 16px;background:#fff1ee;border-radius:8px;color:#8c2020;font-size:13px}
      @media(max-width:760px){.research-page{padding:36px 18px 60px}.research-layout{grid-template-columns:1fr}.research-list{max-height:300px}.research-tools{align-items:stretch;flex-direction:column}.research-detail{padding:15px}
        .research-tabs{flex-wrap:nowrap;overflow-x:auto;gap:2px;scrollbar-width:none}.research-tabs::-webkit-scrollbar{display:none}
        .research-tab{padding:10px 12px;white-space:nowrap;flex-shrink:0}
        .research-detail{scroll-margin-top:72px}.research-detail h2{font-size:15px;line-height:1.4}
        .research-detail iframe{height:360px}.research-structure{height:300px}}
    `}</style>
    <div className="research-kicker">ADAM · Data Explorer</div>
    <h1>Research Results</h1>
    <p className="research-intro">Explore this project's predicted protein structures and ESM analysis: for {catalog.esmCount ? catalog.esmCount.toLocaleString() : "thousands of"} ADAM peptide sequences, the ESMFold structure, feature activation plots and the top sparse-autoencoder feature descriptions; AlphaFold models for the fold clusters; and sequence-level analysis.</p>
    <div className="research-tabs" role="tablist" aria-label="Result collections">
      {[ ["esmfold","ESM structures & features"],["alphafold","AlphaFold"],["sequence","Sequence analysis"] ].map(([id,label]) => <button key={id} role="tab" aria-selected={tab===id} className={`research-tab${tab===id?" active":""}`} onClick={()=>changeTab(id)}>{label}</button>)}
    </div>
    {error && <div className="research-error">{error} Start the project backend with the usual project launcher, then reload this page.</div>}
    <div className="research-tools"><input className="research-search" value={query} onChange={(event)=>{setQuery(event.target.value);setPage(0);setSelected(null)}} placeholder={tab === "alphafold" ? "Search by result ID" : "Search by sequence (any part of it)"} aria-label="Search research results"/><span>{busy ? "Reading results…" : `${total.toLocaleString()} results`}</span></div>
    {!loading && !error && <div className="research-layout">
      <section className="research-list" aria-label="Available results">
        {pageRows.map((item,index)=><button key={`${item.id}-${index}`} className={`research-row${selected===item?" selected":""}`} onClick={()=>choose(item)}><strong>{tab === "sequence" ? `Sequence ${item.sequence_index}` : item.id}</strong><span>{tab === "sequence" ? `${item.sequence_length} residues · ${item.top_features?.length || 0} feature descriptions` : isEsm ? `${item.length ? `${item.length} residues` : "sequence name cut to 30 residues"} · ${item.available.map((k) => ESM_KIND[k]).join(" · ")}` : `Predicted structure · ${(item.available || Object.keys(item.files || {})).join(" · ")}`}</span></button>)}
        {!pageRows.length&&!busy&&<div className="research-empty">{query.trim() ? "No matching results. Try a shorter search term." : "These result files are not on the server right now. They will appear here once the archives are restored."}</div>}
        <div className="research-pager"><span>{total ? `${(page*PAGE_SIZE+1).toLocaleString()}–${Math.min((page+1)*PAGE_SIZE,total).toLocaleString()} of ${total.toLocaleString()}` : "0 results"}</span><div><button disabled={page===0} onClick={()=>setPage((p)=>Math.max(0,p-1))}>Previous</button> <button disabled={(page+1)*PAGE_SIZE>=total} onClick={()=>setPage((p)=>p+1)}>Next</button></div></div>
      </section>
      <section className="research-detail" aria-live="polite" ref={detailRef}>
        {!selected ? <div className="research-empty">Choose a result to view its structure, plots, confidence data, or feature descriptions.</div> : tab === "sequence" ? <SequenceDetail item={selected}/> : isEsm ? <EsmDetail key={selected.id} item={selected}/> : <StructureDetail item={selected} dataset={tab}/>}
      </section>
    </div>}
  </div>;
}

function StructureDetail({item,dataset}) {
  const [confidence,setConfidence]=useState(null);
  useEffect(()=>{
    setConfidence(null);
    if(dataset!=="alphafold"||!item.files.confidence)return;
    fetch(FILE_URL(dataset,item.files.confidence)).then((r)=>r.json()).then(setConfidence).catch(()=>setConfidence({error:true}));
  },[dataset,item]);
  const structure=item.files.structure;
  const plot=item.files.plot;
  const viewer=item.files.viewer;
  return <>
    <h2>{item.sequence || item.id}</h2>
    <div className="research-meta">{dataset === "esmfold" ? `ESMFold prediction · ${item.sequence?.length || ""} residues` : `AlphaFold prediction · ${item.id}`}<br/>{item.sequence && `Sequence: ${item.sequence}`}</div>
    {dataset === "alphafold" && /^ac_\d+$/i.test(item.id) && (
      <div className="research-adam"><strong>Cluster:</strong>{" "}
        <a href={`/cluster?id=${Number(item.id.slice(3))}`}>open AC_{String(Number(item.id.slice(3))).padStart(3, "0")} in the Clustering List</a>
      </div>
    )}
    {item.sequence && <AdamLinks sequence={item.sequence} />}
    {structure&&<><div className="research-structure"><PDBViewer clusterId={item.id} structureUrl={FILE_URL(dataset,structure)} height={378}/></div><div className="research-links"><a href={FILE_URL(dataset,structure)} download={`${item.id}.${structure.toLowerCase().endsWith(".cif")?"cif":"pdb"}`}>Download structure</a>{item.files.confidence&&<a href={FILE_URL(dataset,item.files.confidence)} target="_blank" rel="noreferrer">Open confidence JSON</a>}</div></>}
    {plot&&<div className="research-visual"><img src={FILE_URL(dataset,plot)} alt={`ESMFold feature plots for ${item.id}`} loading="lazy"/></div>}
    {viewer&&<div className="research-visual"><iframe title={`Structure report for ${item.id}`} src={FILE_URL(dataset,viewer)}/></div>}
    {confidence&&<div className="research-feature"><strong>Model confidence summary</strong><p>{confidence.error ? "Confidence data could not be loaded." : Object.entries(confidence).filter(([,value])=>typeof value === "number" || (Array.isArray(value)&&value.length<12)).map(([key,value])=>`${key.replaceAll("_"," ")}: ${Array.isArray(value)?value.map((v)=>typeof v==="number"?v.toFixed(2):v).join(", "):value.toFixed(2)}`).join("\n")}</p></div>}
    {!structure&&!plot&&!viewer&&<div className="research-empty">This result has summary data but no displayable structure or plot file.</div>}
  </>;
}

// One sequence from the ESM output folders: ESMFold structure, feature
// activation plots and the top sparse-autoencoder feature descriptions.
function EsmDetail({item}) {
  const [data,setData]=useState(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let cancelled=false;
    fetch(`${API_BASE}/api/research/esm/item?seq=${encodeURIComponent(item.id)}`)
      .then((r)=>{ if(!r.ok) throw new Error(); return r.json(); })
      .then((d)=>{ if(!cancelled) setData(d); })
      .catch(()=>{ if(!cancelled) setFailed(true); });
    return ()=>{ cancelled=true; };
  },[item]);
  if(failed) return <div className="research-empty">These results could not be loaded.</div>;
  if(!data) return <div className="research-empty">Loading…</div>;
  const {files,features}=data;
  const name=(data.sequence||data.id).slice(0,12);
  return <>
    <h2>{data.sequence || data.id}</h2>
    <div className="research-meta">ESM results · {data.length ? `${data.length} residues` : "full sequence not recorded (file name cut to 30 residues)"}<br/>Available: {data.available.map((k)=>ESM_KIND[k]).join(" · ")}</div>
    {data.sequence && <AdamLinks sequence={data.sequence} />}
    {files.structure&&<><div className="research-structure"><PDBViewer clusterId={data.id} structureUrl={ESM_FILE_URL(files.structure)+(files.structure.toLowerCase().endsWith(".cif")?"&as=pdb":"")} height={378}/></div></>}
    <div className="research-links">
      {files.structure&&(()=>{const cif=files.structure.toLowerCase().endsWith(".cif");return <a href={ESM_FILE_URL(files.structure)} download={`${name}_structure.${cif?"cif":"pdb"}`}>Download structure ({cif?"mmCIF":"PDB"})</a>;})()}
      {files.plot&&<a href={ESM_FILE_URL(files.plot)} target="_blank" rel="noreferrer">Open plots</a>}
      {files.descriptions&&<a href={ESM_FILE_URL(files.descriptions)} target="_blank" rel="noreferrer">Open descriptions (text)</a>}
    </div>
    {files.plot&&<div className="research-visual"><img src={ESM_FILE_URL(files.plot)} alt={`ESM feature activation plots for ${data.id}`} loading="lazy"/></div>}
    {features.length>0&&<>
      <div className="research-feature-head" style={{marginTop:18}}><strong>Top sequence feature descriptions</strong><span>{features.length}</span></div>
      {features.map((f)=><article className="research-feature" key={`${f.rank}-${f.featureId}`}>
        <div className="research-feature-head"><strong>Feature {f.featureId} · rank {f.rank}</strong></div>
        {f.summary&&<p><b>Summary.</b> {f.summary}</p>}
        {f.activation&&<p><b>Activation pattern.</b> {f.activation}</p>}
        {f.exemplars.length>0&&<details className="research-exemplars"><summary>Exemplars ({f.exemplars.length})</summary><ul>{f.exemplars.map((e,i)=><li key={i}>{e}</li>)}</ul></details>}
      </article>)}
    </>}
    {!files.structure&&!files.plot&&!features.length&&<div className="research-empty">No displayable files for this sequence.</div>}
  </>;
}

function SequenceDetail({item}) {
  const top=item.top_features || [];
  return <>
    <h2>Sequence {item.sequence_index}</h2>
    <div className="research-meta">{item.sequence_length} residues<br/><strong>Sequence</strong><br/>{item.sequence}</div>
    <AdamLinks sequence={item.sequence} />
    <div className="research-feature-head"><strong>Top sequence feature descriptions</strong><span>{top.length}</span></div>
    {top.map((feature)=><article className="research-feature" key={`${feature.rank}-${feature.feature_id}`}>
      <div className="research-feature-head"><strong>Feature {feature.feature_id} · rank {feature.rank}</strong><span>Activation {Number(feature.max_activation).toFixed(3)}</span></div>
      <div className="research-bar" aria-label={`Maximum activation ${feature.max_activation}`}><i style={{width:`${Math.max(0,Math.min(100,Number(feature.max_activation)*100))}%`}}/></div>
      <p>{feature.description}</p>
      {feature.top_uniref?.uniref_id&&<small>Top UniRef: {feature.top_uniref.uniref_id} · activation {Number(feature.top_uniref.activation).toFixed(2)}</small>}
    </article>)}
  </>;
}
