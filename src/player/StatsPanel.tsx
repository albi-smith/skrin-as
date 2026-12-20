/**
 * "Stats for nerds": what the pipeline is actually doing, as the engine says
 * it (mpv's properties, or Media3's own facts).
 *
 * Where mpv plays it is the wide panel across the bottom (statsView.ts, notes
 * STATS-PANEL.md): a sentence, the five output checks as one band, and tabs
 * by question. `i` goes full → compact (the sentence and the band) → closed.
 * Where Media3 plays (Android) it is still the list down the side, group by
 * group, until Android work resumes.
 */
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from 'react';
import FocusButton from '../ui/FocusButton';
import { FocusProvider } from '../ui/FocusGroup';
import { ALL_ARROWS, useFocusGroup, useFocusLeaf } from '../ui/focusGroups';
import CopyFactsButton from '../ui/CopyFactsButton';
import { TAB_EVENT } from '../ui/gamepad';
import type { StatGroup, StatRow } from './stats';
import { timingEvents, type GraphSample } from './statsGraph';
import StatsGraphs from './StatsGraphs';
import SoundObjects from './SoundObjects';
import { useDvLive } from './useDvLive';
import {
  extrasOf,
  OVERHEAD,
  forgetShownTabs,
  panelView,
  rowWhy,
  speakersOf,
  STATS_PAGE_EVENT,
  whyOf,
  type Column,
  type TabId,
} from './statsView';
import { areasOf, filmAndHere, shownRow, tie, type Area } from './statsShown';
import { FilmFrame, Sun } from '../ui/FactMark';
import '../ui/stats.css';
import { useLeaveMovement } from '../ui/movement';

/** Its close button, where the ring lands when it opens from Audio & subtitles. */
export const STATS_CLOSE_KEY = 'player-stats-close';

export type StatsMode = 'full' | 'compact';

export default function StatsPanel(props: {
  stats: StatGroup[];
  /** The graphs' samples where mpv plays; null where it does not (Android). */
  graph?: GraphSample[] | null;
  /** Opened from Audio & subtitles: the ring goes in. On `i` it stays where it was. */
  dialog: boolean;
  onClose: () => void;
  /** The wide panel (mpv); the list where Media3 plays. */
  wide?: boolean;
  mode?: StatsMode;
  tab?: TabId;
  onTab?: (tab: TabId) => void;
  /** Seconds since the drop count last rose while open; null if it has not (usePanels.ts). */
  lastDropAgo?: number | null;
}) {
  return props.wide ? <WidePanel {...props} /> : <ListPanel {...props} />;
}

// ---- the wide panel ---------------------------------------------------------

function WidePanel({
  stats,
  graph = null,
  dialog,
  onClose,
  mode = 'full',
  tab = 'overview',
  onTab = () => {},
  lastDropAgo = null,
}: {
  stats: StatGroup[];
  graph?: GraphSample[] | null;
  dialog: boolean;
  onClose: () => void;
  mode?: StatsMode;
  tab?: TabId;
  onTab?: (tab: TabId) => void;
  lastDropAgo?: number | null;
}) {
  // Why the newest drop happened, for the verdict while it is fresh (only
  // the cause: the whole event line made the verdict too long for its line
  // on a 1080p screen; Smoothness's graph says the rest).
  const lastDrop = useMemo(() => {
    const drops = graph ? timingEvents(graph).filter((e) => e.kind === 'dropped') : [];
    return drops.length > 0 ? drops[drops.length - 1].why : null;
  }, [graph]);
  const view = useMemo(() => panelView(stats, lastDropAgo, lastDrop), [stats, lastDropAgo, lastDrop]);
  // Closed: the next panel opens in the usual order (statsView.ts, inShownOrder).
  useEffect(() => forgetShownTabs, []);
  const compact = mode === 'compact' && !dialog;
  const current = view.tabs.find((t) => t.id === tab) ?? view.tabs[0];
  // The Dolby Vision tab's rows, read from the file only while it is open.
  const dvGroups = useDvLive(!compact && current.id === 'dv');
  const bodyRef = useRef<HTMLDivElement>(null);
  const more = useMoreToScroll(bodyRef, current.id);
  useKeptHeight(bodyRef, compact ? null : current.id);
  const number = view.tabs.findIndex((t) => t.id === current.id) + 1;

  // LB / RB on a game controller: the tab before or after (gamepad.ts).
  useEffect(() => {
    if (compact) return;
    const onPad = (e: Event) => {
      // Audio & subtitles open beside it takes LB / RB for its own tabs.
      if (document.querySelector('.track-panel:not(.leaving)')) return;
      const step = (e as CustomEvent<number>).detail;
      const at = view.tabs.findIndex((t) => t.id === current.id);
      const next = view.tabs[Math.min(view.tabs.length - 1, Math.max(0, at + step))];
      if (next) onTab(next.id);
    };
    window.addEventListener(TAB_EVENT, onPad);
    return () => window.removeEventListener(TAB_EVENT, onPad);
  }, [compact, view.tabs, current.id, onTab]);

  // What the part with the ring or the pointer says, under the tab's body.
  const [why, setWhy] = useState<Why>(null);
  const note = setWhy;

  const { ref, focusKey } = useFocusGroup<HTMLElement>('menu', {
    current: STATS_CLOSE_KEY,
    modal: dialog,
    passOver: dialog ? undefined : ALL_ARROWS,
  });
  useLeaveMovement(ref, 'slide');

  // How tall the panel is, for what stands above it (stats.css: Skip, Up next).
  useLayoutEffect(() => {
    const panel = ref.current;
    const player = panel?.closest<HTMLElement>('.player');
    if (!panel || !player) return;
    const say = () => player.style.setProperty('--stats-h', `${panel.offsetHeight}px`);
    say();
    const sizes = new ResizeObserver(say);
    sizes.observe(panel);
    return () => {
      sizes.disconnect();
      player.style.removeProperty('--stats-h');
    };
  }, [ref]);

  return (
    <FocusProvider value={focusKey}>
      <aside
        className={`stats-panel stats-wide ${compact ? 'compact' : ''} ${dialog ? 'dialog' : ''} ${
          compact || current.id === 'overview' ? 'answers' : ''
        }`}
        ref={ref}
        aria-label="Stats for nerds"
      >
        <div className="sw-head">
          <span className={`sw-state ${view.verdict.state}`} aria-hidden="true" />
          <span className="sw-verdict">
            {tie(view.verdict.text)}
            {view.verdict.detail && <span> {tie(view.verdict.detail)}</span>}
          </span>
          {!compact && (
            <TabRow
              tabs={view.tabs.map((t) => ({ id: t.id, name: t.name }))}
              current={current.id}
              onTab={onTab}
              stats={stats}
              onClose={onClose}
            />
          )}
        </div>
        <Band rows={view.band} speakers={view.speakers} soundTrack={trackOf(stats)} note={note} />
        {!compact && (
          <>
            <div
              ref={bodyRef}
              className={`sw-body ${more.above ? 'more-above' : ''} ${more.below ? 'more-below' : ''}`}
              data-tab={current.id}
            >
              {current.id === 'overview' ? (
                <Columns columns={view.columns} note={note} />
              ) : current.id === 'objects' ? (
                <SoundObjects />
              ) : current.id === 'dv' ? (
                <Groups groups={dvGroups} note={note} graph={null} />
              ) : (
                <Groups groups={current.groups} note={note} graph={current.graph ? graph : null} only={current.graph}>
                  {/* The band gives its drawing up on the other tabs: here it has the room to be large. */}
                  {current.id === 'sound' && view.speakers && (
                    <section className="sw-col sw-group sw-speakers">
                      <h3>Speakers</h3>
                      <Speakers facts={view.speakers} track={trackOf(stats)} />
                    </section>
                  )}
                </Groups>
              )}
            </div>
            <div className="sw-foot">
              <div className="sw-why" aria-live="off">
                {why?.text ? tie(why.text) : <span className="sw-why-hint">{hint(dialog, more.below, number)}</span>}
              </div>
              <Key />
            </div>
          </>
        )}
      </aside>
    </FocusProvider>
  );
}

/**
 * The body is as tall as its tab needs, and keeps the most it has needed while
 * the tab is open: a value that wraps in one second and not in the next must
 * not make the panel's top edge move.
 */
function useKeptHeight(body: RefObject<HTMLDivElement | null>, tab: string | null) {
  useLayoutEffect(() => {
    const el = body.current;
    if (!el || tab === null) return;
    let kept = 0;
    const keep = () => {
      if (el.offsetHeight <= kept) return;
      kept = el.offsetHeight;
      el.style.setProperty('min-height', `${kept}px`);
    };
    const again = () => {
      kept = 0;
      el.style.removeProperty('min-height');
      keep();
    };
    again();
    const sizes = new ResizeObserver(keep);
    sizes.observe(el);
    window.addEventListener('resize', again);
    return () => {
      sizes.disconnect();
      window.removeEventListener('resize', again);
      el.style.removeProperty('min-height');
    };
  }, [body, tab]);
}

/**
 * What the bottom line says when nothing is pointed at; first, when the tab
 * holds more than the body shows, that there is more and how to get to it.
 */
function hint(dialog: boolean, moreBelow = false, number = 0): string {
  if (dialog) {
    return `${moreBelow ? 'More below: Down goes on. ' : ''}Arrows move; the part with the ring says why here. Back closes.`;
  }
  return moreBelow
    ? `More below: scroll, or press ${number} again. Point at a part to read why here.`
    : 'Point at a part to read why here. Number keys change the tab.';
}

/**
 * Whether the tab's body holds more than it shows, above and below — for
 * the fade at that edge and the bottom line (owner's finding, round 17 F:
 * on All it was not plain that the body scrolls). Read on scrolling, on any
 * change of size (the rows are read again every second), and on a new tab;
 * the open tab's number again (STATS_PAGE_EVENT) moves a page down it.
 */
function useMoreToScroll(body: RefObject<HTMLDivElement | null>, tab: TabId) {
  const [more, setMore] = useState({ above: false, below: false });
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const read = () => {
      const above = el.scrollTop > 1;
      const below = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
      setMore((m) => (m.above === above && m.below === below ? m : { above, below }));
    };
    read();
    el.addEventListener('scroll', read, { passive: true });
    const sized = new ResizeObserver(read);
    sized.observe(el);
    for (const child of Array.from(el.children)) sized.observe(child);
    // Instant, not smooth: a starved page stretches an animated scroll (GOTCHAS).
    const page = () => {
      // At the end — or within a pixel or two of it, where a press would not
      // move it — back to the top.
      const end = el.scrollHeight - el.clientHeight;
      el.scrollTop = el.scrollTop >= end - 2 ? 0 : Math.min(end, el.scrollTop + Math.round(el.clientHeight * 0.85));
    };
    window.addEventListener(STATS_PAGE_EVENT, page);
    return () => {
      el.removeEventListener('scroll', read);
      sized.disconnect();
      window.removeEventListener(STATS_PAGE_EVENT, page);
    };
  }, [body, tab]);
  return more;
}

type Why = { key: string; text: string | null } | null;
type Note = Dispatch<SetStateAction<Why>>;

/**
 * A part's why line, shown while it has the ring or the pointer: `show` and
 * `hide` for the pointer; the ring is followed here, and the text follows
 * the rows as they are read again.
 */
function useWhy(note: Note, key: string, text: string | null, focused: boolean) {
  useEffect(() => {
    if (focused) note({ key, text });
  }, [note, key, text, focused]);
  return {
    show: () => note({ key, text }),
    hide: () => note((w) => (w?.key === key ? null : w)),
  };
}

/**
 * The facts are read anew every second, nearly always with the same words:
 * a row drawn again only when its words changed costs the panel less than its
 * plainer look adds.
 */
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const sameRow = (
  a: { row: StatRow; group?: string; note?: Note },
  b: { row: StatRow; group?: string; note?: Note }
) => a.group === b.group && a.note === b.note && same(a.row, b.row);
const sameFacts = (a: { facts: unknown; track: string | null }, b: { facts: unknown; track: string | null }) =>
  a.track === b.track && same(a.facts, b.facts);

function trackOf(stats: StatGroup[]): string | null {
  for (const g of stats) {
    const r = g.rows.find((x) => x.label === 'Sound track');
    if (r) return r.value;
  }
  return null;
}

function TabRow({
  tabs,
  current,
  onTab,
  stats,
  onClose,
}: {
  tabs: { id: TabId; name: string }[];
  current: TabId;
  onTab: (t: TabId) => void;
  stats: StatGroup[];
  onClose: () => void;
}) {
  const { ref, focusKey } = useFocusGroup<HTMLDivElement>('row', { current: STATS_CLOSE_KEY });
  return (
    <FocusProvider value={focusKey}>
      <div className="sw-tabs" ref={ref} role="tablist">
        <kbd className="sw-pad">LB</kbd>
        {tabs.map((t, i) => (
          <FocusButton
            key={t.id}
            className={`sw-tab ${t.id === current ? 'current' : ''}`}
            onSelect={() => onTab(t.id)}
            label={`${t.name} (${i + 1})`}
          >
            <span className="sw-num">{i + 1}</span>
            {t.name}
          </FocusButton>
        ))}
        <kbd className="sw-pad">RB</kbd>
        <CopyFactsButton groups={stats} className="sw-copy" />
        <FocusButton focusKey={STATS_CLOSE_KEY} onSelect={onClose} className="sw-close">
          close
        </FocusButton>
      </div>
    </FocusProvider>
  );
}

const ICON: Record<string, string> = {
  ok: 'M4 12.5 9.5 18 20 6.5',
  warn: 'M12 4v10M12 19.4v.2',
  info: 'M6 12h12',
};

function Band({
  rows,
  speakers,
  soundTrack,
  note,
}: {
  rows: StatRow[];
  speakers: ReturnType<typeof panelView>['speakers'];
  soundTrack: string | null;
  note: Note;
}) {
  // Drawn from the first render, empty until the checks are read: an area
  // whose element came later was left out of the menu's order, and Down from
  // the tabs went past it to the columns (e2e, 2026-11-28).
  const { ref, focusKey } = useFocusGroup<HTMLDivElement>('row', { focusable: rows.length > 0 });
  return (
    <FocusProvider value={focusKey}>
      <div className={`sw-band ${rows.length === 0 ? 'empty' : ''}`} ref={ref}>
        {rows.map((r) => (
          <Check key={r.label} row={r} note={note} />
        ))}
        {speakers && <Speakers facts={speakers} track={soundTrack} />}
      </div>
    </FocusProvider>
  );
}

/** What the three signs mean, always in view. */
const Key = memo(function Key() {
  return (
    <div className="sw-key" aria-hidden="true">
      {(['ok', 'info', 'warn'] as const).map((state) => (
        <span key={state}>
          <Sign state={state} />
          {SIGN[state]}
        </span>
      ))}
    </div>
  );
});

const SIGN = { ok: 'as made', info: 'differs here', warn: 'could be better' };

function Sign({ state }: { state: keyof typeof SIGN }) {
  return (
    <svg className={`sw-i ${state}`} viewBox="0 0 24 24" role="img" aria-label={SIGN[state]}>
      <path d={ICON[state]} />
    </svg>
  );
}

/** Each check's own drawing, the fact marks' where they say the same (FactMark.tsx). */
const CheckDrawing = memo(function CheckDrawing({ label }: { label: string }) {
  switch (label) {
    case 'HDR':
      return <Sun moving={false} />;
    case 'Motion':
      return <FilmFrame />;
    case 'Picture size':
      return (
        <svg className="mark-drawing" viewBox="0 0 32 32" aria-hidden="true">
          <rect x="2" y="5" width="28" height="22" rx="3" fill="none" stroke="currentColor" strokeWidth="2.6" />
          <path className="mark-quiet" d="M8 15v-5h6M24 17v5h-6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'Colour depth':
      return (
        <svg className="mark-drawing" viewBox="0 0 32 32" aria-hidden="true">
          {[0.3, 0.5, 0.75, 1].map((o, i) => (
            <rect key={o} x={2 + i * 7.2} y="6" width="6.4" height="20" rx="1.4" fill="currentColor" opacity={o} />
          ))}
        </svg>
      );
    case 'Sound':
      return (
        <svg className="mark-drawing" viewBox="0 0 32 32" aria-hidden="true">
          <path d="M4 12h6l8-7v22l-8-7H4z" fill="currentColor" />
          <path className="mark-quiet" d="M22.5 11.5a6.5 6.5 0 0 1 0 9M26 7.5a12 12 0 0 1 0 17" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
});

const Check = memo(function Check({ row, note }: { row: StatRow; note: Note }) {
  const { ref, focused, navProps } = useFocusLeaf<HTMLDivElement>({});
  const n = useWhy(note, `check:${row.label}`, row.note ? `${row.label}: ${row.note}` : null, focused);
  const state = row.state ?? (row.warn ? 'warn' : 'info');
  const pair = filmAndHere(row.io);
  return (
    <div
      ref={ref}
      {...navProps}
      className={`sw-check ${state} ${focused ? 'focused' : ''}`}
      onMouseEnter={n.show}
      onMouseLeave={n.hide}
      title={row.value}
    >
      <span className="sw-k">
        <CheckDrawing label={row.label} />
        {row.label}
        <Sign state={state} />
      </span>
      <span className="sw-v">
        <span>{tie(row.word ?? row.value)}</span>
      </span>
      {pair ? (
        <dl className="sw-io">
          <dt>Film</dt>
          <dd>{tie(pair.film)}</dd>
          <dt>You get</dt>
          <dd>{tie(pair.here)}</dd>
        </dl>
      ) : (
        row.io && <span className="sw-io">{tie(row.io)}</span>
      )}
    </div>
  );
}, sameRow);

/**
 * Speakers on a plan of the room seen from above, the listener in the middle:
 * boxes on the floor, circles overhead (TC, the "voice of god", right above
 * the seat). Lit where sound reaches them; outlined when the sound goes
 * untouched to a receiver, which places it. Atmos and DTS:X objects are no
 * speakers: a dashed dome over the bed says they are there.
 */
const SPK: Record<string, [number, number]> = {
  FL: [46, 17], FLC: [63, 12], C: [80, 11], FRC: [97, 12], FR: [114, 17],
  LFE: [139, 11], LFE2: [21, 11],
  WL: [26, 26], WR: [134, 26], SL: [20, 46], SR: [140, 46],
  BL: [42, 72], BC: [80, 76], BR: [118, 72],
  TFL: [60, 30], TFC: [80, 27], TFR: [100, 30], TSL: [50, 46], TSR: [110, 46],
  TC: [80, 46], TBL: [60, 62], TBC: [80, 65], TBR: [100, 62],
};

/** Each speaker's short name, as it stands in its place on the plan. */
const SPK_NAME: Record<string, string> = {
  FL: 'L', FLC: 'Lc', C: 'C', FRC: 'Rc', FR: 'R',
  LFE: 'Sub', LFE2: 'Sub2',
  WL: 'Lw', WR: 'Rw', SL: 'Ls', SR: 'Rs',
  BL: 'Lb', BC: 'Cb', BR: 'Rb',
  TFL: 'Ltf', TFC: 'Ctf', TFR: 'Rtf', TSL: 'Lts', TSR: 'Rts',
  TC: 'Top', TBL: 'Ltb', TBC: 'Ctb', TBR: 'Rtb',
};

const Speakers = memo(function Speakers({
  facts,
  track,
}: {
  facts: NonNullable<ReturnType<typeof panelView>['speakers']>;
  track: string | null;
}) {
  const has = speakersOf(facts.source);
  if (!has) return null;
  const extras = extrasOf(track);
  const out = facts.untouched ? [] : (speakersOf(facts.out) ?? []);
  // A mono track comes out of whatever speakers there are: its one channel lit.
  const gets = has.length === 1 && out.length > 0 ? has : out;
  const kept = has.filter((x) => gets.includes(x)).length;
  // What is counted: the speakers of the track's own layout that the layout
  // Skrin sends on still has.
  const count =
    kept === has.length ? `All ${has.length}` : `${kept} of ${has.length}`;
  const counted = has.length === 1 ? 'speaker gets' : 'speakers get';
  const words = facts.untouched ? 'the receiver places each sound' : `${count} ${counted} sound`;
  const extra = extras.objects
    ? `${extras.objects} objects above`
    : extras.auroByName
      ? 'named Auro-3D: Sound objects reads the track itself'
      : null;
  // The room as deep as its rearmost speaker, so the plan has no empty end.
  const plan = Math.max(extras.objects ? 68 : 56, ...has.map((n) => (SPK[n]?.[1] ?? 46) + 9));
  const title = [`${facts.source ?? ''} → ${facts.untouched ? 'untouched' : (facts.out ?? '')}`, extra]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="sw-room" title={title}>
      <svg viewBox={`3 1 154 ${plan + 2}`} role="img" aria-label={`Speakers: ${[words, extra].filter(Boolean).join('; ')}`}>
        <rect
          x="4"
          y="2"
          width="152"
          height={plan}
          rx="9"
          className="sw-room-wall"
        />
        {extras.objects && <ellipse cx="80" cy="44" rx="40" ry="20" className="sw-objects" />}
        <circle cx="80" cy="46" r="3" className="sw-room-seat" />
        {has.map((name) => {
          const [x, y] = SPK[name] ?? [80, 46];
          const cls = `sw-spk ${facts.untouched ? 'untouched' : gets.includes(name) ? 'gets' : ''}`;
          const label = SPK_NAME[name] ?? name;
          const wide = label.length > 2 ? 22 : 17;
          return (
            <g key={name} className={`${cls} ${OVERHEAD.has(name) ? 'overhead' : ''}`}>
              <rect x={x - wide / 2} y={y - 7} width={wide} height="14" rx={OVERHEAD.has(name) ? 7 : 3} />
              <text x={x} y={y}>
                {label}
              </text>
            </g>
          );
        })}
      </svg>
      <span className="sw-room-note">
        <b>{facts.untouched ? 'Untouched' : count}</b>{' '}
        {facts.untouched ? 'the receiver places it' : `${counted} sound`}
        {(extras.objects || extras.auroByName) && (
          <span className="sw-room-extra">
            {extras.objects ? `Also ${extras.objects} objects` : 'Auro-3D by name only'}
          </span>
        )}
      </span>
    </div>
  );
}, sameFacts);

function Columns({ columns, note }: { columns: Column[]; note: Note }) {
  const { ref, focusKey } = useFocusGroup<HTMLDivElement>('row', {});
  return (
    <FocusProvider value={focusKey}>
      <div className="sw-cols" ref={ref}>
        {columns.map((c) => (
          <FactColumn key={c.heading} heading={c.heading} rows={c.rows} note={note} />
        ))}
      </div>
    </FocusProvider>
  );
}

/** Where a column's rows come from, for the names two groups share (statsShown.ts). */
const OVERVIEW_GROUP: Record<string, string> = { Sound: 'Audio', Picture: 'Source' };

function FactColumn({ heading, rows, note }: { heading: string; rows: StatRow[]; note: Note }) {
  const { ref, focused, navProps } = useFocusLeaf<HTMLElement>({});
  const n = useWhy(note, `col:${heading}`, whyOf(rows, OVERVIEW_GROUP[heading]), focused);
  return (
    <section
      ref={ref}
      {...navProps}
      className={`sw-col ${focused ? 'focused' : ''}`}
      onMouseEnter={n.show}
      onMouseLeave={n.hide}
    >
      <h3>{heading}</h3>
      <dl>
        {rows.map((r) => (
          <FactRow key={r.label} row={r} group={OVERVIEW_GROUP[heading]} />
        ))}
      </dl>
    </section>
  );
}

/**
 * A row's name and value, never cut (they wrap); its note is said elsewhere.
 * The plain word first, the engine's own term quieter after it.
 */
const FactRow = memo(function FactRow({ row, group }: { row: StatRow; group?: string }) {
  const { name, main, raw, term, second } = shownRow(row, group);
  return (
    <>
      <dt>{name}</dt>
      <dd
        className={`${row.warn ? 'warn' : ''} ${term ? 'term' : ''}`.trim()}
        title={[row.value, row.note].filter(Boolean).join(' — ')}
      >
        <b>{tie(main)}</b>
        {second && <b className="sw-second">{tie(second)}</b>}
        {raw && <span className="sw-raw"> {tie(raw)}</span>}
        {row.fill !== undefined && (
          <span className="sw-bar" aria-hidden="true">
            <i style={{ width: `${Math.round(Math.max(0, Math.min(1, row.fill)) * 100)}%` }} />
          </span>
        )}
      </dd>
    </>
  );
}, sameRow);

function Groups({
  groups,
  note,
  graph,
  only,
  children,
}: {
  groups: StatGroup[];
  note: Note;
  graph: GraphSample[] | null;
  only?: 'bitrate' | 'brightness' | 'timing';
  children?: ReactNode;
}) {
  const { ref, focusKey } = useFocusGroup<HTMLDivElement>('row', {});
  return (
    <FocusProvider value={focusKey}>
      <div className="sw-groups" ref={ref}>
        {groups.map((g) => (
          <GroupAreas key={g.heading} areas={areasOf([g])} note={note} />
        ))}
        {children}
        {graph && <StatsGraphs samples={graph} only={only} />}
      </div>
    </FocusProvider>
  );
}

/**
 * One of the engine's groups as its areas. To the arrows it is one column:
 * Down goes on from an area to the one after it, Left and Right to the next
 * group, so the parts a group is drawn in cost no extra presses.
 */
function GroupAreas({ areas, note }: { areas: Area[]; note: Note }) {
  const { ref, focusKey } = useFocusGroup<HTMLDivElement>('panel', {});
  return (
    <FocusProvider value={focusKey}>
      <div ref={ref}>
        {areas.map((a) => (
          <GroupColumn key={a.heading} area={a} note={note} />
        ))}
      </div>
    </FocusProvider>
  );
}

/**
 * An area of a tab, one subject (statsShown.ts): kept whole, the areas flow
 * through the body's columns (stats.css, `.sw-groups`), so no column stands
 * empty and a tab fits without scrolling. Each row is a stop of its own — Up and Down within the group,
 * Left and Right to the next — and the one with the ring or the pointer has
 * its note in full on the line under the body (owner, 2026-11-28: notes in
 * the rows either were cut or made every tab scroll).
 */
function GroupColumn({ area, note }: { area: Area; note: Note }) {
  const { ref, focusKey } = useFocusGroup<HTMLElement>('panel', {});
  return (
    <FocusProvider value={focusKey}>
      <section ref={ref} className={`sw-col sw-group ${area.wideLabels ? 'wide-labels' : ''}`}>
        <h3>{area.heading}</h3>
        <dl>
          {area.rows.map((r) => (
            <GroupRow key={r.label} group={area.from} row={r} note={note} />
          ))}
        </dl>
      </section>
    </FocusProvider>
  );
}

const GroupRow = memo(function GroupRow({ group, row, note }: { group: string; row: StatRow; note: Note }) {
  const { ref, focused, navProps } = useFocusLeaf<HTMLDivElement>({});
  const n = useWhy(note, `row:${group}:${row.label}`, rowWhy(row, group), focused);
  return (
    <div
      ref={ref}
      {...navProps}
      className={`sw-row ${focused ? 'focused' : ''}`}
      onMouseEnter={n.show}
      onMouseLeave={n.hide}
    >
      <FactRow row={row} group={group} />
    </div>
  );
}, sameRow);

// ---- the list (Android, Media3) --------------------------------------------

function ListPanel({
  stats,
  graph = null,
  dialog,
  onClose,
}: {
  stats: StatGroup[];
  graph?: GraphSample[] | null;
  dialog: boolean;
  onClose: () => void;
}) {
  // A closed menu, like Audio & subtitles: Down from a group reaches the next
  // group, never the player's controls. Left open to them, the next group and
  // Pause were both "below", and while the panel was still scrolling the last
  // group into view Pause could be the nearer one (CI's WebKit, 2026-10-16).
  // On `i` it is beside the film, not a dialog, and arrows from the
  // controls pass it by.
  const { ref, focusKey } = useFocusGroup<HTMLElement>('menu', {
    current: STATS_CLOSE_KEY,
    modal: dialog,
    passOver: dialog ? undefined : ALL_ARROWS,
  });
  useLeaveMovement(ref, 'slide');
  return (
    <FocusProvider value={focusKey}>
      <aside className="stats-panel" ref={ref}>
        <div className="stats-head">
          <span>Stats for nerds</span>
          <FocusButton focusKey={STATS_CLOSE_KEY} onSelect={onClose}>
            close
          </FocusButton>
        </div>
        {/* Under the head, not beside close: this is a menu, whose ring goes up and down. */}
        <div className="stats-copy">
          <CopyFactsButton groups={stats} />
        </div>
        {stats.length === 0 && <div className="stats-empty">reading…</div>}
        {stats.map((group) => (
          <Group key={group.heading} group={group} />
        ))}
        {/* Last, so no row above it moves as it fills (StatsGraphs.tsx). */}
        {graph && stats.length > 0 && <StatsGraphs samples={graph} />}
      </aside>
    </FocusProvider>
  );
}

/**
 * One group, a stop for a remote's ring. The panel is taller than a TV's
 * screen leaves it (the old box showed it cut off after Frames, 2026-10-05),
 * and with only the close button to land on a remote could not scroll to the
 * rest — so Down goes group by group, each brought into view (the player's
 * `nearest` scroll, focusScroll.ts). Nothing happens on OK: it is there to be
 * read. A mouse scrolls the panel as before. Each row's Why line (why Skrin
 * chose it) unfolds while the group has the ring or the pointer.
 */
function Group({ group }: { group: StatGroup }) {
  const { ref, focused, navProps } = useFocusLeaf<HTMLElement>({});
  return (
    <section
      ref={ref}
      {...navProps}
      className={`stats-group ${group.wideLabels ? 'wide-labels' : ''} ${focused ? 'focused' : ''}`}
    >
      <h3>{group.heading}</h3>
      {group.rows.map((row) => (
        <div key={row.label}>
          <div className={`stats-row ${row.warn ? 'warn' : ''}`}>
            <span className="stats-label">{row.label}</span>
            <span className="stats-value">
              {row.value}
              {row.note && <em className="stats-note">{row.note}</em>}
            </span>
          </div>
          {/* Folded until this group has the ring or the pointer (ui.css). */}
          {row.why && <div className="stats-why">Why: {row.why}</div>}
        </div>
      ))}
    </section>
  );
}
