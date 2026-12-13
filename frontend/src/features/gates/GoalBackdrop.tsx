import "./GoalBackdrop.css";

/** A faint ball that rolls into a drawn goal behind the sign-in gate, on a slow loop. */
export function GoalBackdrop() {
  return (
    <svg className="goal-backdrop" viewBox="0 0 560 300" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <path className="goal-backdrop-frame" d="M390 190V80h130v110" />
      <circle className="goal-backdrop-ring" cx="470" cy="130" r="8" />
      <g className="goal-backdrop-x"><g className="goal-backdrop-y"><circle className="goal-backdrop-ball" cx="60" cy="260" r="7" /></g></g>
    </svg>
  );
}
