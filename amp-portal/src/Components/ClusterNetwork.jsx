import React, { useRef, useEffect, useState } from "react";
import ForceGraph2D from "react-force-graph-2d";
import { API_BASE } from "../api";

// Simple sequence similarity using k-mer overlap
function similarity(seqA, seqB, k = 3) {
  if (!seqA || !seqB) return 0;
  const kmers = (s) => new Set([...Array(s.length - k + 1)].map((_, i) => s.slice(i, i + k)));
  const a = kmers(seqA);
  const b = kmers(seqB);
  const intersection = [...a].filter(x => b.has(x)).length;
  const union = new Set([...a, ...b]).size;
  return union === 0 ? 0 : intersection / union;
}

export default function ClusterNetwork({ entries, clusterId }) {
  const containerRef = useRef(null);
  const [dimensions, setDimensions] = useState({ width: 500, height: 350 });
  const [graphData, setGraphData]   = useState({ nodes: [], links: [] });
  const [loading, setLoading]       = useState(true);

  useEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver(e => {
      const { width, height } = e[0].contentRect;
      setDimensions({ width, height });
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!entries || entries.length === 0) return;
    setLoading(true);

    const validEntries = entries.filter(
      e => !(e.pdb_id || "").toUpperCase().startsWith("PDB")
    );

    // Fetch sequences then compute similarity
    fetch(`${API_BASE}/api/clusters/${clusterId.replace("AC_", "")}/sequences`)
      .then(r => r.json())
      .then(seqData => {
        const nodes = seqData.map(s => ({
          id:    s.pdb_id,
          label: s.pdb_id,
          seq:   s.sequence,
        }));

        const links = [];
        const THRESHOLD = 0.015; // draw pairs that share at least 1.5% of their 3-mers

        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const sim = similarity(nodes[i].seq, nodes[j].seq);
            if (sim >= THRESHOLD) {
              links.push({
                source: nodes[i].id,
                target: nodes[j].id,
                value:  sim,
              });
            }
          }
        }

        // If no edges found, connect to nearest neighbors
        if (links.length === 0 && nodes.length > 1) {
          for (let i = 0; i < nodes.length - 1; i++) {
            links.push({ source: nodes[i].id, target: nodes[i + 1].id, value: 0, placeholder: true });
          }
        }

        setGraphData({ nodes, links });
        setLoading(false);
      })
      .catch(() => {
        // Fallback to hub-and-spoke if fetch fails
        const validNodes = validEntries.map(e => ({ id: e.pdb_id, label: e.pdb_id }));
        const center = validNodes[0]?.id;
        const fallbackLinks = validNodes.slice(1).map(n => ({ source: center, target: n.id }));
        setGraphData({ nodes: validNodes, links: fallbackLinks });
        setLoading(false);
      });

  }, [clusterId, entries]);

  if (loading) return (
    <div style={{
      height: 350, display: "flex", alignItems: "center",
      justifyContent: "center", color: "var(--muted)",
      fontFamily: "var(--mono)", fontSize: 12, background: "var(--cream)",
    }}>
      Calculating similarity network…
    </div>
  );

  if (graphData.nodes.length === 0) return (
    <div style={{
      height: 350, display: "flex", alignItems: "center",
      justifyContent: "center", color: "var(--muted)",
      fontFamily: "var(--mono)", fontSize: 12, background: "var(--cream)",
    }}>
      No network data
    </div>
  );

  // Line thickness and strength follow the similarity: the most similar pair
  // in this cluster gets the thickest, darkest line and the least similar the
  // thinnest, so differences show even when every value is small.
  const real = graphData.links.filter((l) => !l.placeholder);
  const lo = Math.min(...real.map((l) => l.value), Infinity);
  const hi = Math.max(...real.map((l) => l.value), -Infinity);
  const strength = (l) => (l.placeholder ? 0 : hi > lo ? (l.value - lo) / (hi - lo) : 1);

  return (
    <div ref={containerRef} style={{ width: "100%", height: 350, background: "#fff", position: "relative" }}>
      {real.length > 0 && (
        <div style={{
          position: "absolute", left: 8, bottom: 6, zIndex: 1, display: "flex", alignItems: "center", gap: 6,
          fontFamily: "var(--mono)", fontSize: 10, color: "#666", background: "rgba(255,255,255,0.85)", padding: "2px 6px", borderRadius: 4,
        }}>
          <svg width="46" height="10" aria-hidden="true">
            <line x1="1" y1="5" x2="14" y2="5" stroke="#7b68ee" strokeOpacity="0.35" strokeWidth="1" />
            <line x1="17" y1="5" x2="30" y2="5" stroke="#7b68ee" strokeOpacity="0.65" strokeWidth="3" />
            <line x1="33" y1="5" x2="45" y2="5" stroke="#7b68ee" strokeWidth="6" />
          </svg>
          thicker line = more similar sequences ({Math.round(lo * 100)}–{Math.round(hi * 100)}% shared 3-mers)
        </div>
      )}
      <ForceGraph2D
        width={dimensions.width}
        height={dimensions.height}
        graphData={graphData}
        nodeLabel="label"
        nodeColor={() => "#4da6ff"}
        nodeRelSize={6}
        linkColor={(l) => (l.placeholder ? "rgba(0,0,0,0.12)" : `rgba(123,104,238,${0.3 + 0.7 * strength(l)})`)}
        linkWidth={(l) => (l.placeholder ? 0.5 : 0.8 + 6.2 * strength(l))}
        linkLabel={(l) => (l.placeholder ? "no shared 3-mers" : `${Math.round(l.value * 100)}% shared 3-mers`)}
        nodeCanvasObject={(node, ctx, globalScale) => {
          const fontSize = 10 / globalScale;
          ctx.font       = `${fontSize}px monospace`;
          ctx.fillStyle  = "#4da6ff";
          ctx.beginPath();
          ctx.arc(node.x, node.y, 6, 0, 2 * Math.PI);
          ctx.fill();
          ctx.fillStyle    = "#333";
          ctx.textAlign    = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(node.label, node.x, node.y + 14);
        }}
        cooldownTicks={150}
      />
    </div>
  );
}