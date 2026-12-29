import React, { useEffect, useMemo, useState } from "react";

type LampPalette = {
  wax: string;
  glow: string;
  liquid: string;
  accent: string;
};

const PALETTES: LampPalette[] = [
  { wax: "#f2a23a", glow: "rgba(242,162,58,.32)", liquid: "#382522", accent: "#e9b35f" },
  { wax: "#ed4e69", glow: "rgba(237,78,105,.3)", liquid: "#321d32", accent: "#ee7890" },
  { wax: "#43c5ba", glow: "rgba(67,197,186,.28)", liquid: "#152f35", accent: "#7ce0d0" },
  { wax: "#8d75e8", glow: "rgba(141,117,232,.32)", liquid: "#28233e", accent: "#b8a4f4" },
  { wax: "#e8c95d", glow: "rgba(232,201,93,.28)", liquid: "#393221", accent: "#f2de8b" },
  { wax: "#58a8e8", glow: "rgba(88,168,232,.3)", liquid: "#172b3c", accent: "#92d0ff" },
  { wax: "#d86bc6", glow: "rgba(216,107,198,.3)", liquid: "#352037", accent: "#efa2df" },
  { wax: "#8dc66b", glow: "rgba(141,198,107,.28)", liquid: "#233528", accent: "#bce994" }
];

const LAMPS = Array.from({ length: 32 }, (_, index) => ({
  id: index + 1,
  palette: PALETTES[(index * 5 + Math.floor(index / 8) * 3) % PALETTES.length],
  duration: 6.4 + ((index * 7) % 11) * 0.47,
  delay: -((index * 13) % 29) * 0.41,
  drift: ((index * 17) % 13) - 6
}));

/**
 * Entropy Garden is an intentionally decorative lamp wall. The component is
 * mounted only while its navigation view is selected, so its CSS motion stops
 * as soon as the user leaves the tab. It is not an entropy or security source.
 */
export function EntropyGardenView() {
  const [documentVisible, setDocumentVisible] = useState(() => document.visibilityState === "visible");
  const rows = useMemo(() => Array.from({ length: 4 }, (_, row) => LAMPS.slice(row * 8, row * 8 + 8)), []);

  useEffect(() => {
    const updateVisibility = () => setDocumentVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  return (
    <section className={`tw-entropy-garden ${documentVisible ? "is-motion-active" : "is-motion-paused"}`} aria-label="Entropy Garden lava lamp wall">
      <header className="tw-entropy-header">
        <div className="tw-entropy-heading-copy">
          <div className="tw-entropy-eyebrow"><span className="tw-entropy-live-dot"/> OPTICAL ARRAY / CHAOTIC MOTION STUDY</div>
          <h1>Entropy Garden</h1>
          <p>A quiet field of moving light, fluid shapes and controlled disorder.</p>
        </div>
        <div className="tw-entropy-readout" aria-label="Array status">
          <span className="tw-entropy-readout-label">ARRAY STATUS</span>
          <strong><i/> {documentVisible ? "OBSERVING" : "SUSPENDED"}</strong>
          <small>32 LAMPS <span>·</span> 04 ROWS</small>
        </div>
      </header>

      <div className="tw-entropy-wall-frame">
        <div className="tw-entropy-wall-topline"><span>EG / 001</span><span>FLUID MORPHOLOGY DISPLAY</span><span>LOCAL VISUALIZATION</span></div>
        <div className="tw-entropy-shelf-stack">
          {rows.map((row, rowIndex) => (
            <div className="tw-entropy-shelf-row" key={rowIndex} aria-label={`Lamp row ${rowIndex + 1}`}>
              <div className="tw-entropy-lamp-grid">
                {row.map((lamp) => (
                  <div
                    className="tw-entropy-lamp"
                    key={lamp.id}
                    style={{
                      "--eg-wax": lamp.palette.wax,
                      "--eg-glow": lamp.palette.glow,
                      "--eg-liquid": lamp.palette.liquid,
                      "--eg-accent": lamp.palette.accent,
                      "--eg-duration": `${lamp.duration}s`,
                      "--eg-delay": `${lamp.delay}s`,
                      "--eg-drift": `${lamp.drift}px`
                    } as React.CSSProperties}
                    aria-label={`Lamp ${String(lamp.id).padStart(2, "0")}`}
                    title={`LAMP ${String(lamp.id).padStart(2, "0")}`}
                  >
                    <div className="tw-entropy-cap"><span/></div>
                    <div className="tw-entropy-glass">
                      <div className="tw-entropy-fluid">
                        <div className="tw-entropy-wax-field">
                          <i className="tw-entropy-blob tw-entropy-blob-a"/>
                          <i className="tw-entropy-blob tw-entropy-blob-b"/>
                          <i className="tw-entropy-blob tw-entropy-blob-c"/>
                          <i className="tw-entropy-blob tw-entropy-blob-d"/>
                        </div>
                      </div>
                      <span className="tw-entropy-glass-shine"/>
                      <span className="tw-entropy-glass-edge"/>
                    </div>
                    <div className="tw-entropy-base"><span/></div>
                    <span className="tw-entropy-lamp-index">{String(lamp.id).padStart(2, "0")}</span>
                  </div>
                ))}
              </div>
              <div className="tw-entropy-shelf"><span/><span/><span/></div>
            </div>
          ))}
        </div>
        <div className="tw-entropy-wall-bottomline"><span>UNPREDICTABLE BY DESIGN</span><span>ACHERNUS / ENTROPY GARDEN</span></div>
      </div>

      <footer className="tw-entropy-footer">
        <div className="tw-entropy-footer-mark"><span>✳</span><div><strong>LET THE PATTERNS DRIFT</strong><small>Ambient motion · no interaction required</small></div></div>
        <p>Decorative simulation only. This display does not generate cryptographic entropy or security keys.</p>
      </footer>
    </section>
  );
}
