import "./GoalBackdrop.css";

/** A side-on player who kicks a ball into a goal, drawn in hairlines behind the whole page. */
export function GoalBackdrop() {
  return (
    <svg className="goal-backdrop" viewBox="110 100 650 270" aria-hidden="true">
      <path className="goal-backdrop-line" d="M0 360H800M600 360V250H740V360" />
      <g className="goal-backdrop-line">
        <circle cx="150" cy="120" r="14" />
        <path d="M150 140V230M150 230L145 295L140 360M150 165L180 200M150 165L125 205" />
        <g className="goal-backdrop-thigh">
          <path d="M150 230V300" />
          <g className="goal-backdrop-shin">
            <path d="M150 300V355L172 360" />
          </g>
        </g>
      </g>
      <g className="goal-backdrop-x"><g className="goal-backdrop-y">
        <circle className="goal-backdrop-ball" cx="215" cy="350" r="10" />
      </g></g>
      <circle className="goal-backdrop-ring" cx="680" cy="285" r="10" />
    </svg>
  );
}
