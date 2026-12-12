/**
 * One fact, drawn: a framed plate with a drawing or large lettering in white
 * and one quieter tone. What is drawn is decided in factMarks.ts. Every mark
 * is the same height, so a row of them reads as one line, and everything is
 * `currentColor` or a named tone, so the light look, high contrast and one
 * colour all work without a rule of their own.
 *
 * For a screen reader the drawing is nothing: MediaBadges.tsx writes the
 * fact's name and value beside it.
 */
import { ROOM, frameWidth, numberFits, type Mark, type SourceKind, type Speaker } from './factMarks';
import './marks.css';

export default function FactMark({ mark }: { mark: Mark }) {
  switch (mark.kind) {
    case 'resolution':
      return (
        <>
          <b className="mark-big">
            {mark.lines}
            {mark.scan && <span className="mark-tail">{mark.scan}</span>}
          </b>
          {mark.grade && <span className="mark-grade">{mark.grade}</span>}
        </>
      );
    case 'hdr':
      return (
        <>
          <Sun moving={mark.moving} />
          <Words name={mark.name} detail={mark.detail} />
        </>
      );
    case 'stereo':
      return (
        <>
          <Glasses />
          <Words name="3D" detail={mark.detail} />
        </>
      );
    case 'shape':
      return <Shape mark={mark} />;
    case 'rate':
      return (
        <>
          <FilmFrame />
          <b className="mark-number">{mark.frames}</b>
          <span className="mark-unit">fps</span>
        </>
      );
    case 'codec':
      return (
        <>
          <span className="mark-plate">{mark.name}</span>
          {(mark.depth || mark.chroma) && (
            <span className="mark-stack">
              {mark.depth && <span>{mark.depth}</span>}
              {mark.chroma && <span>{mark.chroma}</span>}
            </span>
          )}
        </>
      );
    case 'sound':
      return (
        <>
          {mark.speakers && <Room speakers={mark.speakers} above={mark.objects !== null} />}
          {mark.channels && <Channels text={mark.channels} />}
          <Words name={mark.objects ?? mark.name} detail={mark.objects ? mark.name : null} />
        </>
      );
    case 'source':
      return (
        <>
          <Source from={mark.from} />
          <Words name={mark.name} detail={mark.detail} />
        </>
      );
    case 'subtitles':
      return (
        <>
          <Subtitles />
          <b className="mark-number">{mark.count}</b>
          <Words name={null} detail={[mark.count === '1' ? 'subtitle' : 'subtitles', mark.detail].filter(Boolean).join(', ')} />
        </>
      );
    case 'bitrate':
      return (
        <>
          <b className="mark-number">{mark.amount}</b>
          <span className="mark-unit">{mark.unit}</span>
        </>
      );
    case 'written':
      return <Words name={mark.name} detail={null} />;
  }
}

/** `7.1`, or `6` and a small `ch` for channels whose places are not known. */
function Channels({ text }: { text: string }) {
  const [count, unit] = text.split(' ');
  return (
    <>
      <b className="mark-number">{count}</b>
      {unit && <span className="mark-unit">{unit}</span>}
    </>
  );
}

function Words({ name, detail }: { name: string | null; detail: string | null }) {
  return (
    <span className="mark-words">
      {name && <b>{name}</b>}
      {detail && <span>{detail}</span>}
    </span>
  );
}

/** Brightness. Even rays: one setting for the whole film; long and short: it changes from scene to scene. */
function Sun({ moving }: { moving: boolean }) {
  return (
    <svg className="mark-drawing" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="6.5" fill="currentColor" />
      {Array.from({ length: 8 }, (_, i) => (
        <line
          key={i}
          className={moving && i % 2 ? 'mark-quiet' : undefined}
          x1="16"
          y1="6"
          x2="16"
          y2={moving ? (i % 2 ? 4 : 0.5) : 2}
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          transform={`rotate(${i * 45} 16 16)`}
        />
      ))}
    </svg>
  );
}

/** Glasses with one lens of each tone, as the two pictures are two. */
function Glasses() {
  return (
    <svg className="mark-drawing" viewBox="0 2 44 28" aria-hidden="true">
      <path d="M2 9 H42 V20 a3 3 0 0 1 -3 3 H29 L24 16 H20 L15 23 H5 a3 3 0 0 1 -3 -3 Z" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M6 13 H17 L13 19 H6 Z" fill="currentColor" />
      <path className="mark-quiet" d="M38 13 H27 L31 19 H38 Z" fill="currentColor" />
    </svg>
  );
}

/** The picture's own proportions, with the number in it. */
function Shape({ mark }: { mark: Extract<Mark, { kind: 'shape' }> }) {
  const { ratio, text, other } = mark;
  const fits = numberFits(ratio);
  // Two shapes in one film: both at the same width, one frame inside the other.
  const tallest = other ? Math.min(ratio, other.ratio) : ratio;
  const widest = other ? Math.max(ratio, other.ratio) : ratio;
  return (
    <>
      <span className="mark-frame" style={{ width: `calc(var(--mark-height) * ${frameWidth(tallest)})` }}>
        {other && <i style={{ height: `${(tallest / widest) * 100}%` }} />}
        {fits && <b>{text}</b>}
      </span>
      <b className={fits ? 'mark-number mark-beside' : 'mark-number'}>{text}</b>
      {other ? (
        <span className="mark-stack">
          <span>and</span>
          <span>{other.text}:1</span>
        </span>
      ) : (
        <span className="mark-unit">:1</span>
      )}
    </>
  );
}

/** A frame of film between its two rows of holes. */
function FilmFrame() {
  const holes = [5, 13.5, 22].map((y) => `M4.5 ${y} h4 v5 h-4 Z M29.5 ${y} h4 v5 h-4 Z`).join(' ');
  return (
    <svg className="mark-drawing" viewBox="0 0 38 32" aria-hidden="true">
      <path fillRule="evenodd" fill="currentColor" d={`M1.5 2 H36.5 V30 H1.5 Z M11.5 5 H26.5 V14.7 H11.5 Z M11.5 17.3 H26.5 V27 H11.5 Z ${holes}`} />
    </svg>
  );
}

/**
 * The room from above, the screen's side at the top and the listener in the
 * middle. White blocks are the speakers the track is made for; the faint ones
 * are the rest of a 7.1 room, so 2.0, 5.1 and 7.1 differ at a glance. Small
 * rings are speakers in the ceiling. The ring round the listener is sound
 * placed overhead (Atmos, DTS:X) in a file that does not say how many
 * speakers that is, so none are drawn.
 */
function Room({ speakers, above }: { speakers: Speaker[]; above: boolean }) {
  const at = (s: Speaker) => ({ x: 4 + s.x * 38, y: 4 + s.y * 24 });
  const overhead = above && !speakers.some((s) => s.high);
  const block = (s: Speaker, key: string, className?: string) => {
    const { x, y } = at(s);
    return <rect key={key} className={className} x={x - 3.9} y={y - 3.9} width="7.8" height="7.8" rx="2" fill="currentColor" />;
  };
  const taken = (s: Speaker) => speakers.some((t) => !t.sub && !t.high && Math.hypot(t.x - s.x, t.y - s.y) < 0.2);
  return (
    <svg className="mark-drawing" viewBox="0 0 46 32" aria-hidden="true">
      {ROOM.filter((s) => !taken(s)).map((s, i) => block(s, `empty-${i}`, 'mark-faint'))}
      <circle className="mark-quiet" cx="23" cy="17" r="3.2" fill="currentColor" />
      {overhead && <circle cx="23" cy="17" r="7" fill="none" stroke="currentColor" strokeWidth="1.9" />}
      {speakers.map((s, i) => {
        const { x, y } = at(s);
        if (s.sub) return <circle key={i} className="mark-quiet" cx={x} cy={y} r="3" fill="currentColor" />;
        if (s.high) return <circle key={i} cx={x} cy={y} r="2" fill="none" stroke="currentColor" strokeWidth="1.6" />;
        return block(s, String(i));
      })}
    </svg>
  );
}

/** Lines of text at the foot of a picture. */
function Subtitles() {
  return (
    <svg className="mark-drawing" viewBox="0 0 38 32" aria-hidden="true">
      <rect x="2" y="3" width="34" height="26" rx="4" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <path d="M8 17.5 H20 M24 17.5 H30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <path className="mark-quiet" d="M8 23.5 H14 M18 23.5 H30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Where the file came from: a disc, a download, an aerial. Anything else is only written. */
function Source({ from }: { from: SourceKind }) {
  if (from === 'other') return null;
  return (
    <svg className="mark-drawing" viewBox="0 0 32 32" aria-hidden="true">
      {from === 'disc' && (
        <g fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
          <circle cx="16" cy="16" r="14" />
          <circle cx="16" cy="16" r="3.6" />
          <path className="mark-quiet" d="M16 7.2 A8.8 8.8 0 0 1 24.8 16 M16 24.8 A8.8 8.8 0 0 1 7.2 16" />
        </g>
      )}
      {from === 'web' && (
        <>
          <path d="M16 3 V19 M9 13 L16 20 L23 13" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          <path className="mark-quiet" d="M4 21 V28 H28 V21" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {from === 'broadcast' && (
        <>
          <path d="M16 14 L9 30 M16 14 L23 30 M11.6 24 H20.4" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="16" cy="11" r="3" fill="currentColor" />
          <path className="mark-quiet" d="M9.5 17 A9 9 0 0 1 9.5 5 M22.5 17 A9 9 0 0 0 22.5 5 M5 20.5 A15 15 0 0 1 5 1.5 M27 20.5 A15 15 0 0 0 27 1.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
