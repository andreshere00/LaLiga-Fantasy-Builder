import "./GoalBackdrop.css";

const range = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => from + index * step);
const BACK_X = range(624, 754, 10);
const BACK_Y = range(222, 322, 10);
const TOP_X = range(590, 720, 13);
const SIDE_Y = range(236, 336, 10);

/** A side-on player who kicks a ball into a goal with a net, drawn faintly below the sign-in panel. */
export function GoalBackdrop() {
  return (
    <svg className="goal-backdrop" viewBox="0 0 800 360" aria-hidden="true">
      <path className="goal-backdrop-ground" d="M20 336H780" />
      <g className="goal-backdrop-net">
        {BACK_X.map(x => <path key={`b${x}`} d={`M${x} 222V322`} />)}
        {BACK_Y.map(y => <path key={`h${y}`} d={`M624 ${y}H754`} />)}
        {TOP_X.map(x => <path key={`t${x}`} d={`M${x} 236L${x + 34} 222`} />)}
        {SIDE_Y.map(y => <path key={`s${y}`} d={`M590 ${y}L624 ${y - 14}`} />)}
      </g>
      <path className="goal-backdrop-frame-back" d="M624 322V222H754V322M590 236L624 222M720 236L754 222M590 336L624 322M720 336L754 322" />
      <path className="goal-backdrop-frame" d="M590 336V236H720V336" />
      <g className="goal-backdrop-player">
        <path className="goal-backdrop-skin-line" d="M176 130L152 162L144 192M180 130L204 158L226 148" />
        <path className="goal-backdrop-skin-line" d="M186 238L190 282" />
        <path className="goal-backdrop-sock-line" d="M190 282L188 322" />
        <path className="goal-backdrop-boot" d="M180 318H196L216 326V336H178Z" />
        <g className="goal-backdrop-thigh">
          <path className="goal-backdrop-skin-line" d="M172 238V286" />
          <g className="goal-backdrop-shin">
            <path className="goal-backdrop-sock-line" d="M172 286V326" />
            <path className="goal-backdrop-boot" d="M164 322H180L202 330V338H162Z" />
          </g>
        </g>
        <path className="goal-backdrop-shorts" d="M154 198L194 196L198 240L150 242Z" />
        <path className="goal-backdrop-shirt" d="M158 114Q190 108 194 128L192 200L154 202Q150 158 158 114Z" />
        <rect className="goal-backdrop-skin" x="170" y="104" width="12" height="14" />
        <circle className="goal-backdrop-skin" cx="178" cy="92" r="17" />
        <path className="goal-backdrop-hair" d="M161 90A17 17 0 0 1 195 86Q180 82 168 98Z" />
        <path className="goal-backdrop-skin" d="M194 92L202 98L194 102Z" />
      </g>
      <g className="goal-backdrop-x"><g className="goal-backdrop-y"><g className="goal-backdrop-spin">
        <circle className="goal-backdrop-ball" cx="250" cy="324" r="12" />
        <path className="goal-backdrop-panel" d="M250 317L257 322L254 330H246L243 322Z" />
      </g></g></g>
      <circle className="goal-backdrop-ring" cx="700" cy="272" r="10" />
    </svg>
  );
}
