/**
 * One fact, drawn. The facts a film is chosen by — resolution, frame rate,
 * HDR, 3D, the main sound — each stand in a thin box without colour, their
 * lettering coloured (`BoxMark`); the facts about the file stand in one line
 * of small drawings and words (`LineMark`). What is drawn is decided in
 * factMarks.ts. Names are written, the drawings beside them are ours: none is
 * a format's logo.
 *
 * For a screen reader the drawing is nothing: MediaBadges.tsx writes the
 * fact's name and value beside it.
 */
import { ROOM, frameWidth, type Mark, type SourceKind, type Speaker } from './factMarks';
import './marks.css';

/** Who the sound's format is from, by the colour of its drawing. */
function family(name: string): 'dolby' | 'dts' | 'other' {
  return name.startsWith('Dolby') ? 'dolby' : name.startsWith('DTS') ? 'dts' : 'other';
}

/** A format's name in two parts: the large word, and what goes before the channels. */
function soundName(name: string, channels: string | null): [string, string] {
  const count = channels === '2.0' ? 'Stereo' : channels === '1.0' ? 'Mono' : channels;
  const [big, rest] =
    name === 'Dolby TrueHD'
      ? ['DOLBY', 'TrueHD']
      : name.startsWith('Dolby Digital')
        ? ['DOLBY', name.endsWith('+') ? 'Digital+' : 'Digital']
        : name.startsWith('DTS-HD')
          ? ['DTS-HD', name.endsWith('HRA') ? 'High Resolution' : name.endsWith('MA') ? 'Master Audio' : '']
          : name.startsWith('DTS')
            ? ['DTS', name.slice(3).trim()]
            : [name, ''];
  return [big, [rest, count].filter(Boolean).join(' ')];
}

/** Words stacked beside the lettering. */
function Stack({ lines }: { lines: (string | null)[] }) {
  return (
    <span className="mk-stack">
      {lines.filter(Boolean).map((line) => (
        <span key={line}>{line}</span>
      ))}
    </span>
  );
}

/** What stands inside one box. */
export function BoxMark({ mark }: { mark: Mark }) {
  switch (mark.kind) {
    case 'resolution': {
      const { lines, scan, grade } = mark;
      if (!scan)
        return (
          <>
            <b className="mk-letters tone-gold">{lines}</b>
            <Stack lines={['ULTRA', 'HD']} />
          </>
        );
      const full = lines === '1080';
      return (
        <>
          {full && <span className="mk-word">FULL</span>}
          <b className={`mk-letters ${full ? 'tone-blue' : 'tone-silver'}`}>{grade}</b>
          <span className="mk-word">{lines + scan}</span>
        </>
      );
    }
    case 'rate': {
      const [whole, part] = mark.frames.split('.');
      return (
        <>
          <b className="mk-number">
            {whole}
            {part && <i>.{part}</i>}
          </b>
          <span className="mk-word">fps</span>
        </>
      );
    }
    case 'hdr': {
      if (mark.name === 'Dolby Vision')
        return (
          <>
            <span className="mk-stack mk-two">
              <span>DOLBY</span>
              <b className="mk-vision tone-vision">VISION</b>
            </span>
            {mark.detail && (
              <span className="mk-vision-profile">
                <Stack lines={mark.detail.replace('Profile ', '').split(' ')} />
              </span>
            )}
          </>
        );
      const ten = mark.name.match(/^HDR(10\+?)$/);
      const nits = mark.detail?.split(' ');
      return (
        <>
          <b className="mk-hdr tone-hdr">
            {ten ? 'HDR' : mark.name}
            {ten && <i>{ten[1]}</i>}
          </b>
          {nits && <Stack lines={nits} />}
        </>
      );
    }
    case 'sound': {
      const [big, small] = soundName(mark.name, mark.channels);
      // Atmos and DTS:X are the large word; the format they ride in the small one.
      const lines: [string, string] = mark.objects
        ? [
            mark.objects.toUpperCase(),
            mark.name.startsWith('DTS') ? (mark.channels ?? '') : small,
          ]
        : [big, small];
      return (
        <>
          {(mark.speakers || mark.objects) && (
            <span className={`mk-room sound-${family(mark.name)}`}>
              {/* The directions only: the bass box says nothing at this size. */}
              <Room
                speakers={mark.speakers?.filter((s) => !s.sub) ?? []}
                above={mark.objects !== null}
              />
            </span>
          )}
          <span className="mk-stack mk-two">
            <b>{lines[0]}</b>
            {lines[1] && <span>{lines[1]}</span>}
          </span>
        </>
      );
    }
    case 'stereo':
      return (
        <>
          <b className="mk-3d">3D</b>
          <span className="mk-word">{mark.detail}</span>
        </>
      );
    default:
      return <b className="mk-plain">{mark.kind === 'written' ? mark.name : ''}</b>;
  }
}

/** A fact about the file, on the line under the buttons. */
export function LineMark({ mark }: { mark: Mark }) {
  switch (mark.kind) {
    case 'source':
      return (
        <>
          <Source from={mark.from} />
          <b>{mark.name}</b>
          {mark.detail && <span>{mark.detail}</span>}
        </>
      );
    case 'codec':
      return (
        <>
          <b>{mark.name}</b>
          {mark.depth && <span>{mark.depth}</span>}
          {mark.chroma && <span>{mark.chroma}</span>}
        </>
      );
    case 'shape':
      return (
        <>
          <span
            className="mk-frame"
            style={{ width: `calc(var(--frame-height) * ${frameWidth(mark.ratio)})` }}
          />
          <b>{mark.text}:1</b>
          {mark.other && <span>and {mark.other.text}:1</span>}
        </>
      );
    case 'bitrate':
      return (
        <>
          <b>{mark.amount}</b>
          <span>{mark.unit}</span>
        </>
      );
    default:
      return <b>{mark.kind === 'written' ? mark.name : ''}</b>;
  }
}

/** Brightness. Even rays: one setting for the whole film; long and short: it changes from scene to scene. */
export function Sun({ moving }: { moving: boolean }) {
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

/** A frame of film between its two rows of holes. */
export function FilmFrame() {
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
export function Room({ speakers, above }: { speakers: Speaker[]; above: boolean }) {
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

/** Where the file came from: a disc, the web (a globe), an aerial. Anything else is only written. */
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
        <g fill="none" stroke="currentColor" strokeWidth="2.6">
          <circle cx="16" cy="16" r="13.5" />
          <ellipse className="mark-quiet" cx="16" cy="16" rx="6" ry="13.5" />
          <path className="mark-quiet" d="M2.5 16 H29.5" />
        </g>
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
