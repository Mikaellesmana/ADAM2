import React, { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

// NTOU campus map for the Help page, with the Computer Science and
// Engineering building (資工系館, building code INS) drawn in red.
//
// The outline is OpenStreetMap way 367832849, the building tagged ref=INS
// (NTOU's code for 資工系館). It agrees with the university's own campus
// layout map, which places 資工系館 beside 電機二館 on the seaside campus
// across Beining Road, and with the department's pin on Google Maps.
const CSE_OUTLINE = [
  [25.151105, 121.7798667],
  [25.1510169, 121.7801557],
  [25.1509202, 121.7804731],
  [25.1508622, 121.7804517],
  [25.1507629, 121.7804146],
  [25.1509477, 121.7798082],
];
const CSE_CENTER = [25.15094, 121.78013];
// Main campus and the seaside campus together.
const CAMPUS_BOUNDS = [[25.1478, 121.7722], [25.1528, 121.7836]];

const OSM_LINK = "https://www.openstreetmap.org/way/367832849";
const GOOGLE_LINK = `https://www.google.com/maps/search/?api=1&query=${CSE_CENTER.join(",")}`;

export default function CampusMap() {
  const boxRef = useRef(null);

  useEffect(() => {
    let map = null;
    let cancelled = false;
    // Leaflet touches window on import, so load it only when the map mounts.
    import("leaflet").then(({ default: L }) => {
      if (cancelled || !boxRef.current) return;
      map = L.map(boxRef.current, {
        scrollWheelZoom: false, // the page keeps scrolling over the map
        attributionControl: true,
      });
      map.fitBounds(CAMPUS_BOUNDS);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);

      L.polygon(CSE_OUTLINE, {
        color: "#A80000", weight: 3, fillColor: "#A80000", fillOpacity: 0.55,
      }).addTo(map);

      // A pulsing ring over the building so it stands out at any zoom.
      L.marker(CSE_CENTER, {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: "cmap-pulse", html: "<span></span>", iconSize: [18, 18] }),
      }).addTo(map);

      L.tooltip({ permanent: true, direction: "top", offset: [0, -14], className: "cmap-label" })
        .setLatLng(CSE_CENTER)
        .setContent("<strong>Computer Science &amp; Engineering</strong><br/>資工系館 (INS)")
        .addTo(map);
    });
    return () => {
      cancelled = true;
      if (map) map.remove();
    };
  }, []);

  return (
    <div className="cmap" data-fade>
      <style>{`
        .cmap { margin-top: 40px; display: grid; grid-template-columns: 1fr 300px; gap: 24px; align-items: stretch; }
        .cmap-box {
          height: 420px; border: 1px solid var(--border, #cccac4); border-radius: 8px; overflow: hidden;
          background: #e8e6e1; z-index: 0;
        }
        .cmap-info {
          background: #fff; border: 1px solid var(--border, #cccac4); border-radius: 8px; padding: 22px;
          display: flex; flex-direction: column; gap: 12px; font-size: 13.5px; color: #333; line-height: 1.6;
        }
        .cmap-kicker { font-family: var(--mono, monospace); font-size: 10.5px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--accent, #A80000); }
        .cmap-title { font-family: var(--serif, Georgia, serif); font-size: 19px; color: #1a1a1a; line-height: 1.3; }
        .cmap-title small { display: block; font-family: var(--sans, sans-serif); font-size: 13px; color: var(--muted, #6b6b6b); margin-top: 4px; }
        .cmap-swatch { display: inline-block; width: 11px; height: 11px; border-radius: 2px; background: #A80000; vertical-align: -1px; margin-right: 6px; }
        .cmap-links { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; }
        .cmap-links a {
          font-size: 12.5px; color: var(--accent, #A80000); text-decoration: none;
          border: 1px solid #f0c8c8; background: #fdf0f0; border-radius: 20px; padding: 4px 12px;
        }
        .cmap-links a:hover { background: #fbe3e3; }

        .cmap-label.leaflet-tooltip {
          background: #A80000; color: #fff; border: none; border-radius: 6px;
          font: 500 12px/1.35 var(--sans, sans-serif); padding: 6px 10px; text-align: center;
          box-shadow: 0 2px 8px rgba(0,0,0,0.25);
        }
        .cmap-label.leaflet-tooltip-top::before { border-top-color: #A80000; }
        .cmap-pulse span {
          display: block; width: 18px; height: 18px; border-radius: 50%;
          border: 3px solid #A80000; box-sizing: border-box;
          animation: cmap-pulse 1.8s ease-out infinite;
        }
        @keyframes cmap-pulse {
          0%   { transform: scale(0.6); opacity: 1; }
          100% { transform: scale(2.6); opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) { .cmap-pulse span { animation: none; } }
        @media (max-width: 900px) {
          .cmap { grid-template-columns: 1fr; }
          .cmap-box { height: 340px; }
        }
      `}</style>

      <div className="cmap-box" ref={boxRef} role="region" aria-label="Map of the NTOU campus with the Computer Science and Engineering building highlighted" />

      <div className="cmap-info">
        <p className="cmap-kicker">Find us</p>
        <p className="cmap-title">
          Computer Science &amp; Engineering Building
          <small>資工系館 · building code INS</small>
        </p>
        <p><span className="cmap-swatch" />The building in red on the map.</p>
        <p>
          It is on the seaside campus, across Beining Road from the main campus, next to the
          College of Engineering and the Electrical Engineering buildings. The nearest bus stop
          is NTOU Gymnasium.
        </p>
        <p>No. 2, Beining Rd., Zhongzheng Dist., Keelung City 202301, Taiwan</p>
        <div className="cmap-links">
          <a href={GOOGLE_LINK} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
          <a href={OSM_LINK} target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
        </div>
      </div>
    </div>
  );
}
