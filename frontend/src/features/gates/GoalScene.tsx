import { useState, type CSSProperties } from "react";

import { useTranslation } from "../../i18n";
import "./GoalScene.css";

const NET_COLUMNS = Array.from({ length: 15 }, (_, index) => 135 + index * 15);
const NET_ROWS = Array.from({ length: 7 }, (_, index) => 71 + index * 15);
/** Where each confetti piece lands, measured from the centre of the goal. */
const CONFETTI = [
  [-205, 40], [-170, -62], [-140, 66], [-112, -84], [-80, 78], [-48, -92], [-16, 84],
  [22, -94], [54, 80], [86, -86], [118, 70], [146, -66], [176, 58], [206, -30],
];

/** A penalty that ends in the top corner. Plays once; pressing the scene shoots again. */
export function GoalScene() {
  const t = useTranslation();
  const [shot, setShot] = useState(0);
  return (
    <button type="button" className="goal-scene" aria-label={t("Shoot again")} onClick={() => setShot(shot + 1)}>
      {/* A new key remounts the drawing, which restarts every CSS animation. */}
      <svg key={shot} viewBox="0 0 480 220" aria-hidden="true">
        <path className="goal-scene-pitch" d="M0 166h480M70 220l34-54M410 220l-34-54" />
        <g className="goal-scene-net">
          {NET_COLUMNS.map(x => <path key={x} d={`M${x} 56v110`} />)}
          {NET_ROWS.map(y => <path key={y} d={`M120 ${y}h240`} />)}
        </g>
        <path className="goal-scene-frame" d="M120 168V56h240v112" />
        <g className="goal-scene-keeper">
          <path className="goal-scene-limbs" d="M232 142l-5 24M248 142l5 24M230 116l-17-19M250 116l17-19" />
          <path className="goal-scene-shirt" d="M227 110h26l-3 34h-20z" />
          <circle className="goal-scene-head" cx="240" cy="99" r="9" />
          <circle className="goal-scene-glove" cx="212" cy="95" r="5" />
          <circle className="goal-scene-glove" cx="268" cy="95" r="5" />
        </g>
        <g className="goal-scene-ball-x"><g className="goal-scene-ball-y"><g className="goal-scene-ball">
          <circle cx="240" cy="200" r="15" />
          <path className="goal-scene-panels" d="M240 193l7 5-3 8h-8l-3-8zM240 185v8M254 195l-7 3M249 212l-5-6M231 212l5-6M226 195l7 3" />
        </g></g></g>
        <g>
          {CONFETTI.map(([x, y], index) => (
            <rect key={index} className="goal-scene-confetti" x="236" y="107" width="8" height="8"
              style={{ "--x": `${x}px`, "--y": `${y}px` } as CSSProperties} />
          ))}
        </g>
        <text className="goal-scene-shout" x="240" y="136" textAnchor="middle">{t("GOAL!")}</text>
      </svg>
    </button>
  );
}
