/**
 * The TV before a sofa and the computer on a desk, on first start's first page
 * (FirstStart.tsx). Drawn by us: there is no library yet, so no film pictures
 * to show.
 */
const CARDS = ['#d9785a', '#5b87c9', '#e0b15a', '#6aa889', '#a071c4', '#c95c6e', '#7fa3b5'];

/** A small picture of Skrin's Home on a screen. */
function Screen({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const at = (fx: number, fy: number) => ({ x: x + w * fx, y: y + h * fy });
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx={5} fill="#141217" />
      <rect {...at(0.42, 0)} width={w * 0.58 - 2} height={h * 0.52} fill="url(#fs-sky)" />
      <rect {...at(0.06, 0.2)} width={w * 0.26} height={h * 0.08} rx={2} fill="#f7ece1" />
      <rect {...at(0.06, 0.34)} width={w * 0.2} height={h * 0.035} rx={2} fill="#f7ece1" opacity={0.5} />
      <rect {...at(0.06, 0.43)} width={w * 0.11} height={h * 0.075} rx={4} fill="#ff5a00" />
      {CARDS.map((c, i) => (
        <rect key={c} {...at(0.06 + i * 0.129, 0.63)} width={w * 0.108} height={w * 0.157} rx={2.5} fill={c} />
      ))}
      <rect x={x} y={y} width={w} height={h} rx={5} fill="none" stroke="#f5f5f7" strokeWidth={3} />
    </>
  );
}

function Defs() {
  return (
    <defs>
      <linearGradient id="fs-sky" x1="0" x2="1">
        <stop stopColor="#141217" />
        <stop offset=".6" stopColor="#b5532a" />
        <stop offset="1" stopColor="#f0a35a" />
      </linearGradient>
      <radialGradient id="fs-glow">
        <stop stopColor="#ff8a3c" stopOpacity=".34" />
        <stop offset="1" stopColor="#ff8a3c" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

const line = {
  fill: '#1b191d',
  stroke: '#f5f5f7',
  strokeWidth: 3,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
} as const;

export function Sofa() {
  return (
    <svg viewBox="0 0 600 300" aria-hidden="true">
      <Defs />
      <ellipse cx={300} cy={122} rx={290} ry={118} fill="url(#fs-glow)" />
      <Screen x={160} y={26} w={280} h={158} />
      <path d="M120 200H480" stroke="#f5f5f7" strokeWidth={3} strokeLinecap="round" />
      <g {...line}>
        <path d="M150 310v-64a18 18 0 0 1 18-18h264a18 18 0 0 1 18 18v64z" />
        <path d="M300 228v72" />
        <path d="M116 310v-44a17 17 0 0 1 34 0v44zM450 310v-44a17 17 0 0 1 34 0v44z" />
      </g>
      <g {...line} strokeWidth={2.6}>
        <path d="M62 302V150" />
        <path d="M38 150l11-40h26l11 40z" fill="#f2b36c" />
      </g>
    </svg>
  );
}

export function Desk() {
  return (
    <svg viewBox="0 0 600 300" aria-hidden="true">
      <Defs />
      <ellipse cx={300} cy={122} rx={280} ry={118} fill="url(#fs-glow)" />
      <Screen x={186} y={40} w={228} h={132} />
      <g {...line}>
        <path d="M288 173v33h24v-33M262 206h76" />
        <path d="M232 226l8-9h108l8 9z" />
        <path d="M380 226v-8a9 9 0 0 1 18 0v8" />
        <path d="M70 227H530" />
        <path d="M104 227v80M496 227v80" />
      </g>
      <g {...line} strokeWidth={2.6}>
        <path d="M92 227h42M113 227l-14-62 26-30" fill="none" />
        <path d="M114 112l42 22-30 24z" fill="#f2b36c" />
        <path d="M448 227v-32h26v32M474 201h9v15h-9" />
      </g>
    </svg>
  );
}
