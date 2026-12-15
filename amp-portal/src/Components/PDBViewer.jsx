import React, { useEffect, useRef, useState } from "react";

// firstModelOnly: NMR entries hold many overlaid models; show just the first.
// chain: show only that chain (a cluster's representative is one chain of a
// larger PDB entry). onError: tells the parent the structure could not load.
export default function PDBViewer({ clusterId, structureUrl, height = 350, firstModelOnly = false, chain = "", onError }) {
  const viewerRef  = useRef(null);
  const stageRef   = useRef(null);
  const [error, setError]     = useState(false);
  const [ready, setReady]     = useState(false);

  useEffect(() => {
    if (!viewerRef.current) return;

    // If stage already exists from previous run, dispose it first
    if (stageRef.current) {
      stageRef.current.dispose();
      stageRef.current = null;
    }

    setError(false);
    setReady(false);

    let cancelled = false;

    import("ngl").then(NGL => {
      if (cancelled) return;

      const stage = new NGL.Stage(viewerRef.current, {
        backgroundColor: "white",
      });
      stageRef.current = stage;

      const fileUrl = structureUrl || `/pdb/${clusterId}.pdb`;
      const parsedUrl = new URL(fileUrl, window.location.href);
      const sourceName = parsedUrl.searchParams.get("file") || parsedUrl.pathname;
      const ext = structureUrl ? (parsedUrl.searchParams.get("as") || sourceName.split(".").pop() || "pdb") : "pdb";
      stage.loadFile(fileUrl, { ext })
        .then(component => {
          if (cancelled) return;
          const parts = [firstModelOnly && "/0", /^[A-Za-z0-9]$/.test(chain) && `:${chain}`].filter(Boolean);
          const sele = parts.join(" and ");
          component.addRepresentation("cartoon", {
            colorScheme: "residueindex",
            ...(sele ? { sele } : {}),
          });
          component.autoView(sele || undefined);
          setReady(true);
        })
        .catch(err => {
          if (cancelled) return;
          console.error("PDB load error:", err);
          setError(true);
          onError?.(err);
        });

    }).catch(err => {
      if (cancelled) return;
      console.error("NGL import error:", err);
      setError(true);
    });

    return () => {
      cancelled = true;
      if (stageRef.current) {
        stageRef.current.dispose();
        stageRef.current = null;
      }
    };
  }, [clusterId, structureUrl, firstModelOnly, chain]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return (
    <div style={{
      height,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      color: "var(--muted)",
      fontFamily: "var(--mono)",
      fontSize: 12,
      background: "var(--cream)",
    }}>
      No structure available
    </div>
  );

  return (
    <div style={{ position: "relative", width: "100%", height }}>
      <div ref={viewerRef} style={{ width: "100%", height, display: "block" }} />
      {!ready && (
        <div style={{
          position: "absolute", inset: 0,
          display: "flex", alignItems: "center", justifyContent: "center",
          background: "var(--cream)",
          fontFamily: "var(--mono)", fontSize: 12, color: "var(--muted)",
        }}>
          Loading structure…
        </div>
      )}
    </div>
  );
}
