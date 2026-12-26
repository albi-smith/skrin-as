/**
 * First start, three pages (round 19 H6): how Skrin looks (a TV or a
 * computer, asked only where there is a window), where the videos are (the
 * folder browser is the page), and what the equipment found can do, over the
 * first scan.
 *
 * Nothing else is asked. What is no longer asked keeps its default (Settings
 * has it all): a Skip button for intros and credits, both look-ups on, no
 * accounts.
 *
 * The same pages open for an empty library (Home.tsx) and from Settings →
 * Library → Run setup again (at the first page). After Scan, and at a launch
 * that finds setup unfinished, only the third page is left (`SETUP_PAGES_KEY`).
 */
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { onThisSystem, useCapabilities } from '../capabilities';
import {
  addLibraryRoot,
  listLibraryRoots,
  mergeLibraryRoots,
  removeLibraryRoot,
  rootsToMerge,
  type LibraryKind,
  type LibraryRoot,
} from '../library/api';
import { useScanStatus } from '../library/pipeline';
import { scanWords } from '../library/scanWords';
import { getSetting, setSetting } from '../metadata/api';
import { BUILTIN_TMDB_KEY } from '../metadata/builtinKey';
import { keepOnDevice, leaveDevice, useOffline } from '../net/offline';
import { AUDIO_DIRECT_KEY } from '../player/audioOutput';
import {
  devicesKey,
  parsePolicy,
  readPolicy,
  savePolicy,
  type DevicePolicy,
} from '../player/devicePolicy';
import { SWITCH_HDR_KEY, SWITCH_REFRESH_KEY } from '../player/displaySwitch';
import { getEquipment, type Equipment } from '../player/equipment';
import { listTitles, type Title } from './api';
import Art from './Art';
import DeviceChoice from './DeviceChoice';
import Dialog from './Dialog';
import {
  canShowHdr,
  filmRate,
  hdrOptions,
  refreshOptions,
  soundOptions,
  untouched,
} from './deviceOptions';
import { userError } from './errors';
import { Desk, Sofa } from './FirstStartArt';
import FocusButton from './FocusButton';
import FocusGroup, { FocusProvider } from './FocusGroup';
import FocusInput from './FocusInput';
import FolderBrowser, { PANE_KEY } from './FolderBrowser';
import { ALL_ARROWS, useNavGroup } from './focusGroups';
import { navFocus, useClaim, useLanding } from './focusStore';
import Icon, { type IconName } from './Icon';
import { openLink } from './links';
import MergeOffer, { type MergeOfferState } from './MergeOffer';
import { sizedPoster } from './poster';
import { setTvMode, TV_MODE_KEY } from './tv';
import WhatLeavesSection from './WhatLeavesSection';
import './firststart.css';

/** 'open' from Scan until the third page is answered, then 'done'. */
export const SETUP_PAGES_KEY = 'setup_pages';

export type FirstStartStep = 'look' | 'videos' | 'found';

/** Where TMDB hands out a free key. Linked rather than described. */
const TMDB_KEY_URL = 'https://www.themoviedb.org/settings/api';
/** Whether to ask for a TMDB key at all: only a build without one of its own. */
const ASK_FOR_KEY = !BUILTIN_TMDB_KEY;

const PAGE_KEY = 'first-start';
const SCAN_KEY = 'first-start-scan';
const YES_KEY = 'first-start-yes';
const GO_KEY = 'first-start-go';
const LEAVES_KEY = 'first-start-leaves';
const slotKey = (kind: LibraryKind) => `first-start-slot:${kind}`;
const seatKey = (seat: 'tv' | 'desk') => `first-start-seat:${seat}`;

interface Slot {
  kind: LibraryKind;
  icon: IconName;
  name: string;
  /** Under the name while no folder is chosen. */
  sub: string;
  /** "Choose your TV shows folder". */
  what: string;
  intro: string;
}

const INSIDE = 'Skrin also looks in the folders inside it.';

const SLOTS: Slot[] = [
  {
    kind: 'movies',
    icon: 'film',
    name: 'Movies',
    sub: '',
    what: 'movies',
    intro: `Choose the folder that holds all your movies. ${INSIDE}`,
  },
  {
    kind: 'tv',
    icon: 'tv',
    name: 'TV shows',
    sub: '',
    what: 'TV shows',
    intro: `Choose the folder that holds all your shows. ${INSIDE}`,
  },
  {
    kind: 'videos',
    icon: 'videos',
    name: 'Home videos and the rest',
    sub: 'Kept as they are, without posters from the internet',
    what: 'videos',
    intro: `Choose the folder that holds them. ${INSIDE}`,
  },
];

interface Props {
  start: FirstStartStep;
  /** Start the first scan; the third page takes over while it runs. */
  onScan: () => void;
  /** The third page answered: to the library. */
  onDone: () => void;
  /** Settings, for what is wanted before anything is scanned. */
  onSettings: () => void;
}

export default function FirstStart({ start, onScan, onDone, onSettings }: Props) {
  const can = useCapabilities();
  // Only a window can be at a desk (tv.ts); without one there is no question.
  const askSeat = can?.windowed !== false;
  const [step, setStep] = useState<FirstStartStep>(start);
  const shown: FirstStartStep = step === 'look' && !askSeat ? 'videos' : step;

  // A page of its own: Up from the first control is nothing, not the top bar,
  // which is not drawn either (firststart.css).
  const { ref, focusKey } = useNavGroup({ kind: 'column', hold: ALL_ARROWS }, { focusKey: PAGE_KEY });
  useLayoutEffect(() => {
    document.documentElement.dataset.firstStart = 'true';
    return () => {
      delete document.documentElement.dataset.firstStart;
    };
  }, []);
  useLayoutEffect(() => {
    // Each page starts at its top.
    ref.current?.scrollIntoView({ block: 'start' });
  }, [shown, ref]);

  const steps: [FirstStartStep, string][] = [
    ...(askSeat ? [['look', 'How it looks'] as [FirstStartStep, string]] : []),
    ['videos', 'Your movies and shows'],
    ['found', 'Picture & sound'],
  ];
  const at = steps.findIndex(([name]) => name === shown);

  return (
    <FocusProvider value={focusKey}>
      <div className="first-start" data-step={shown} ref={ref}>
        <header className="fs-top">
          <span className="brand">
            <img className="brand-icon" src="/icon.png" alt="" />
            Skrin
          </span>
          <ol className="fs-way">
            {steps.map(([name, label], i) => (
              <li key={name} className={i === at ? 'on' : i < at ? 'done' : ''}>
                {i < at && <Icon name="check" />}
                {label}
              </li>
            ))}
          </ol>
        </header>
        {shown === 'look' && <Look onNext={() => setStep('videos')} onSettings={onSettings} />}
        {shown === 'videos' && (
          <Videos
            onBack={askSeat ? () => setStep('look') : undefined}
            onScan={(running) => {
              // A scan already going is not started again.
              if (!running) onScan();
              setStep('found');
            }}
          />
        )}
        {shown === 'found' && <Found onDone={onDone} onBack={() => setStep('videos')} />}
      </div>
    </FocusProvider>
  );
}

/** Back one step: Escape, Backspace outside a text box, a remote's Back. */
function useBack(back: (() => void) | undefined) {
  useEffect(() => {
    if (!back) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'Backspace' && e.key !== 'BrowserBack') return;
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      // A window over the page takes it.
      if (e.defaultPrevented || document.querySelector('.leave-backdrop, .shortcuts')) return;
      e.preventDefault();
      e.stopPropagation();
      back();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [back]);
}

function Look({ onNext, onSettings }: { onNext: () => void; onSettings: () => void }) {
  const [seat, setSeat] = useState<'tv' | 'desk' | null>(null);
  useEffect(() => {
    void getSetting(TV_MODE_KEY)
      .then((v) => setSeat(v === 'off' ? 'desk' : 'tv'))
      .catch(() => setSeat('tv'));
  }, []);
  useLanding(seat ? seatKey(seat) : null);
  const choose = (next: 'tv' | 'desk') => {
    setTvMode(next === 'tv');
    onNext();
  };
  return (
    <div className="fs-look">
      <h1>Welcome to Skrin</h1>
      <p className="fs-lead">
        Three short steps, then Skrin does the rest: posters, descriptions and all.
      </p>
      <h2>How should Skrin look?</h2>
      <FocusGroup kind="row" className="fs-seats">
        <FocusButton focusKey={seatKey('tv')} className="fs-seat" onSelect={() => choose('tv')}>
          <Sofa />
          <span className="fs-seat-words">
            <b>On a TV</b>
            <span>Full screen, with larger text to read from the sofa.</span>
          </span>
        </FocusButton>
        <FocusButton focusKey={seatKey('desk')} className="fs-seat" onSelect={() => choose('desk')}>
          <Desk />
          <span className="fs-seat-words">
            <b>On a computer</b>
            <span>A normal window, for a desk or a laptop.</span>
          </span>
        </FocusButton>
      </FocusGroup>
      <FocusGroup kind="row" className="fs-later">
        <span>You can change this later in</span>
        <FocusButton className="fs-link" onSelect={onSettings}>
          Settings
        </FocusButton>
      </FocusGroup>
    </div>
  );
}

function Videos({ onBack, onScan }: { onBack?: () => void; onScan: (running: boolean) => void }) {
  const [roots, setRoots] = useState<LibraryRoot[] | null>(null);
  /** The kind whose folder is being chosen. */
  const [choosing, setChoosing] = useState<LibraryKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mergeOffer, setMergeOffer] = useState<MergeOfferState | null>(null);
  const [tmdbKey, setTmdbKey] = useState('');
  const [savedKey, setSavedKey] = useState(false);
  const [leaves, setLeaves] = useState(false);
  const offline = useOffline() === true;
  const scan = useScanStatus();

  useEffect(() => {
    void (async () => {
      try {
        const [list, key] = await Promise.all([listLibraryRoots(), getSetting('tmdb_api_key')]);
        setRoots(list);
        // With no folder yet, the first kind is being chosen as the page opens.
        if (list.length === 0) setChoosing('movies');
        if (key) {
          setTmdbKey(key);
          setSavedKey(true);
        }
      } catch (e) {
        setError(userError(e));
        setRoots([]);
      }
    })();
  }, []);

  const hasRoots = (roots?.length ?? 0) > 0;
  // With a browser open it puts the ring in itself.
  useLanding(roots && !choosing ? (hasRoots ? SCAN_KEY : slotKey('movies')) : null);
  // Come back to from another of these pages, the ring belongs on Scan.
  useClaim(SCAN_KEY, hasRoots && !choosing);

  /** The browser closed: the ring onto `to`, once it can take it. */
  const leavePane = useCallback((to: string) => {
    setChoosing(null);
    setTimeout(() => void navFocus(to), 0);
  }, []);

  const added = async () => {
    const list = await listLibraryRoots();
    setRoots(list);
    const next = SLOTS.find((s) => !list.some((r) => r.kind === s.kind));
    leavePane(next ? slotKey(next.kind) : SCAN_KEY);
  };

  const answer = async (kind: LibraryKind, path: string | null) => {
    setError(null);
    if (path === null) {
      leavePane(slotKey(kind));
      return;
    }
    try {
      const inside = await rootsToMerge(path, kind);
      if (inside.length > 0) {
        setChoosing(null);
        setMergeOffer({ path, kind, inside });
        return;
      }
      await addLibraryRoot(path, kind);
      await added();
    } catch (e) {
      setError(userError(e));
    }
  };

  const merge = async (offer: MergeOfferState) => {
    setMergeOffer(null);
    setError(null);
    try {
      await mergeLibraryRoots(offer.path, offer.kind);
      await added();
    } catch (e) {
      setError(userError(e));
    }
  };

  const remove = async (id: number) => {
    setError(null);
    try {
      await removeLibraryRoot(id);
      setRoots(await listLibraryRoots());
    } catch (e) {
      setError(userError(e));
    }
  };

  const toggleOffline = async () => {
    setError(null);
    try {
      if (offline) await leaveDevice();
      else await keepOnDevice();
    } catch (e) {
      setError(userError(e));
    }
  };

  const saveKey = async () => {
    setError(null);
    try {
      await setSetting('tmdb_api_key', tmdbKey.trim());
      setSavedKey(tmdbKey.trim().length > 0);
    } catch (e) {
      setError(userError(e));
    }
  };

  // Save a typed key first: pressing Scan without leaving the field is the
  // obvious way to use it.
  const scanNow = async () => {
    setError(null);
    if (tmdbKey.trim()) await saveKey();
    onScan(scan !== null);
  };

  const closeLeaves = () => {
    setLeaves(false);
    setTimeout(() => void navFocus(LEAVES_KEY), 0);
  };

  // Back with the browser open is the browser's.
  useBack(choosing ? undefined : onBack);

  const slot = SLOTS.find((s) => s.kind === choosing);
  const chosen = (kind: LibraryKind) => roots?.filter((r) => r.kind === kind) ?? [];

  return (
    <FocusGroup kind="row" className="fs-videos">
      <FocusGroup kind="panel" className="fs-left">
        <h1>Where are your videos?</h1>
        <p className="fs-lead">Add one kind or all three.</p>
        <FocusGroup kind="panel" className="fs-slots">
          {SLOTS.map((s) => {
            const mine = chosen(s.kind);
            const under =
              choosing === s.kind
                ? 'Choosing now'
                : mine.length > 0
                  ? mine.map((r) => r.path).join(', ')
                  : s.sub;
            return (
              <FocusButton
                key={s.kind}
                focusKey={slotKey(s.kind)}
                className={`fs-slot${choosing === s.kind ? ' choosing' : ''}`}
                onSelect={() => {
                  setMergeOffer(null);
                  // Open already: into it.
                  if (choosing === s.kind) void navFocus(PANE_KEY);
                  else setChoosing(s.kind);
                }}
              >
                <Icon name={s.icon} />
                <span className="fs-slot-words">
                  <b>{s.name}</b>
                  {under && <span>{under}</span>}
                </span>
                {choosing === s.kind ? (
                  <Icon name="right" className="fs-slot-go" />
                ) : (
                  mine.length > 0 && <Icon name="check" className="fs-slot-check" />
                )}
              </FocusButton>
            );
          })}
        </FocusGroup>

        {error && (
          <div className="settings-error" onClick={() => setError(null)}>
            {error}
          </div>
        )}

        <FocusGroup kind="row" className="fs-scan">
          <FocusButton
            focusKey={SCAN_KEY}
            className={choosing || !hasRoots ? 'btn-secondary' : 'btn-primary'}
            disabled={!hasRoots}
            onSelect={() => void scanNow()}
          >
            {scan ? 'Continue' : 'Scan my library'}
          </FocusButton>
        </FocusGroup>

        {ASK_FOR_KEY && !offline && (
          <section className="fs-key">
            <b>Posters and descriptions (optional)</b>
            <p>
              Everything is identified without it, but only a key from TMDB brings posters and
              artwork for movies. It is free.
            </p>
            <FocusGroup kind="row" className="settings-row">
              <FocusButton className="btn-secondary" onSelect={() => void openLink(TMDB_KEY_URL)}>
                Get a free key ↗
              </FocusButton>
              <FocusInput
                className="settings-input"
                value={tmdbKey}
                onChange={(v) => {
                  setTmdbKey(v);
                  setSavedKey(false);
                }}
                onEnter={() => void saveKey()}
                type="password"
                placeholder="TMDB API key"
              />
              <FocusButton className="btn-secondary" onSelect={() => void saveKey()}>
                Save key
              </FocusButton>
              {savedKey && <span className="muted">Saved.</span>}
            </FocusGroup>
          </section>
        )}

        <section className="fs-sent">
          <b>Your videos stay where they are.</b>
          <p>
            Skrin only reads them. To find posters and descriptions it sends the titles and years it
            reads from the names of your files and folders, never the video.
          </p>
          <FocusGroup kind="panel" className="fs-sent-acts">
            <FocusButton className="fs-check" pressed={offline} onSelect={() => void toggleOffline()}>
              <span className="fs-box">{offline && <Icon name="check" />}</span>
              <span>Send nothing about my videos. There will be no posters or descriptions.</span>
            </FocusButton>
            {offline && (
              <p className="fs-note">
                {onThisSystem(
                  'Names are then matched on this computer, against IMDb’s public list of titles (about ' +
                    '240 MB to download, 76 MB kept, monthly). Settings → Privacy calls this Keep ' +
                    'everything on this computer.'
                )}
              </p>
            )}
            <FocusButton focusKey={LEAVES_KEY} className="fs-link" onSelect={() => setLeaves(true)}>
              {onThisSystem('What leaves your computer')}
            </FocusButton>
          </FocusGroup>
        </section>
      </FocusGroup>

      <div className="fs-right">
        {slot ? (
          <FolderBrowser
            key={slot.kind}
            request={{ what: slot.what, answer: (path) => void answer(slot.kind, path) }}
            inline={{
              heading: `Choose your ${slot.what} folder`,
              intro: slot.intro,
              above: chosen(slot.kind).length > 0 && (
                <FocusGroup kind="panel" className="fs-chosen">
                  {chosen(slot.kind).map((r) => (
                    <FocusGroup kind="row" key={r.id} className="fs-chosen-row">
                      <Icon name="check" />
                      <span className="root-path">{r.path}</span>
                      <FocusButton
                        className="settings-remove"
                        label={`Remove ${r.path}`}
                        onSelect={() => void remove(r.id)}
                      >
                        Remove
                      </FocusButton>
                    </FocusGroup>
                  ))}
                </FocusGroup>
              ),
            }}
          />
        ) : mergeOffer ? (
          <MergeOffer
            offer={mergeOffer}
            onMerge={() => void merge(mergeOffer)}
            onCancel={() => {
              setMergeOffer(null);
              setTimeout(() => void navFocus(slotKey(mergeOffer.kind)), 0);
            }}
          />
        ) : (
          <p className="fs-hint">Press OK on a kind to choose its folder.</p>
        )}
      </div>

      {leaves && (
        <Dialog
          size="wide"
          title={onThisSystem('What leaves your computer')}
          className="fs-leaves"
          current="first-start-leaves-close"
          onClose={closeLeaves}
          foot={
            <FocusButton
              focusKey="first-start-leaves-close"
              className="btn-secondary"
              onSelect={closeLeaves}
            >
              Close
            </FocusButton>
          }
        >
          {/* No buttons to Settings from here: there is nothing to go to yet. */}
          <WhatLeavesSection sectionNames={{}} onGo={() => undefined} />
        </Dialog>
      )}
    </FocusGroup>
  );
}

interface Point {
  key: string;
  icon: IconName;
  head: string;
  words: string;
}

/** What here can do, one point each; only what was really found. */
function pointsFor(e: Equipment, audio: boolean, switching: boolean, computer: boolean): Point[] {
  const out: Point[] = [];
  const screens = switching ? e.displays.filter((d) => d.connected) : [];
  if (screens.some((d) => filmRate(d) !== null)) {
    out.push({
      key: SWITCH_REFRESH_KEY,
      icon: 'screen',
      head: 'Smoother movement',
      words: `The screen follows the film’s own speed${computer ? ', in full screen' : ''}. It goes black for a second or two as it changes.`,
    });
  }
  if (screens.some(canShowHdr)) {
    out.push({
      key: SWITCH_HDR_KEY,
      icon: 'sun',
      head: 'Brighter highlights and richer colour',
      words: 'HDR is turned on for films made for it.',
    });
  }
  const taken = audio ? [...new Set(e.audio.filter((a) => a.connected).flatMap(untouched))] : [];
  if (taken.length > 0) {
    const both = taken.includes('TrueHD') && taken.includes('DTS-HD');
    out.push({
      key: AUDIO_DIRECT_KEY,
      icon: 'sound',
      head: 'The original sound',
      words: `The receiver gets ${both ? 'Dolby Atmos and DTS:X' : taken.join(', ')} untouched. Other sounds from the PC are silent meanwhile.`,
    });
  }
  return out;
}

/** The three settings as Settings → Picture & sound has them. */
const CHOICES = [
  {
    key: AUDIO_DIRECT_KEY,
    label: 'Original sound to the receiver',
    all: 'Every device that can',
    these: 'Chosen devices',
    options: soundOptions,
    note: 'The video’s own soundtrack to your receiver untouched, including Dolby Atmos and DTS:X. Other sounds from this PC are silent meanwhile.',
    can: 'audio_direct',
  },
  {
    key: SWITCH_REFRESH_KEY,
    label: 'Match the screen to the video',
    all: 'Every screen that can',
    these: 'Chosen screens',
    options: refreshOptions,
    note: 'The screen runs at the video’s own frame rate, in full screen. It goes black for a second or two as it changes.',
    can: 'display_switching',
  },
  {
    key: SWITCH_HDR_KEY,
    label: 'Automatic HDR',
    all: 'Every screen that can',
    these: 'Chosen screens',
    options: hdrOptions,
    note: 'HDR is turned on for HDR videos, and off again afterwards.',
    can: 'display_switching',
  },
] as const;

function Found({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const can = useCapabilities();
  /** Null until the check answers; a check that failed asks nothing. */
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [one, setOne] = useState(false);
  const [policies, setPolicies] = useState<Record<string, DevicePolicy>>({});
  const [computer, setComputer] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getSetting(TV_MODE_KEY)
      .then((v) => setComputer(v !== 'on' && can?.windowed !== false))
      .catch(() => undefined);
    void getEquipment()
      .then(setEquipment)
      .catch(() => setEquipment({ gpus: [], displays: [], audio: [], problems: [], checked_at: 0 }));
    void Promise.all(
      CHOICES.map(async ({ key }) => {
        const [v, list] = await Promise.all([getSetting(key), getSetting(devicesKey(key))]);
        return [key, parsePolicy(v, list)] as const;
      })
    )
      .then((all) => setPolicies(Object.fromEntries(all)))
      .catch((e) => setError(userError(e)));
  }, [can]);

  const known = can !== null && equipment !== null;
  const points = known
    ? pointsFor(equipment, can.audio_direct, can.display_switching, computer)
    : [];
  const ask = points.length > 0;
  useLanding(known ? (ask && !one ? YES_KEY : GO_KEY) : null);
  // After the pages before it the ring has to be brought here.
  useClaim(ask && !one ? YES_KEY : GO_KEY, known);
  useBack(one ? () => setOne(false) : onBack);

  const finishWith = async (write: (key: string) => Promise<void>) => {
    setError(null);
    try {
      for (const point of points) await write(point.key);
      onDone();
    } catch (e) {
      setError(userError(e));
    }
  };
  const yes = () =>
    finishWith(async (key) => savePolicy(key, { ...(await readPolicy(key)), policy: 'all' }));
  // What was answered before stays as it is; unanswered is off.
  const leave = () =>
    finishWith(async (key) => {
      if ((await getSetting(key)) === null) await savePolicy(key, { policy: 'off', devices: [] });
    });

  const screen = points.some((p) => p.key !== AUDIO_DIRECT_KEY);
  const sound = points.some((p) => p.key === AUDIO_DIRECT_KEY);
  const what = computer ? 'screen' : 'TV';
  const names = known
    ? [
        ...(screen ? equipment.displays.filter((d) => d.connected) : []),
        ...(sound ? equipment.audio.filter((a) => a.connected && untouched(a).length > 0) : []),
      ].map((d) => d.name)
    : [];

  const go = (
    <FocusGroup kind="row" className="fs-acts">
      <FocusButton focusKey={GO_KEY} className="btn-primary" onSelect={onDone}>
        Go to my library
      </FocusButton>
    </FocusGroup>
  );

  return (
    <div className="fs-found">
      {error && <div className="settings-error">{error}</div>}
      {!known ? null : one ? (
        <>
          <h1>Choose one by one</h1>
          <p className="fs-lead">All of it is in Settings → Picture &amp; sound at any time.</p>
          <FocusGroup kind="panel" className="fs-choices">
            {CHOICES.filter((k) => can[k.can]).map((k) => (
              <DeviceChoice
                key={k.key}
                label={k.label}
                allLabel={k.all}
                chosenLabel={k.these}
                policy={policies[k.key] ?? { policy: 'off', devices: [] }}
                devices={k.options(equipment)}
                note={k.note}
                onChange={(next) => {
                  setPolicies((all) => ({ ...all, [k.key]: next }));
                  void savePolicy(k.key, next).catch((e) => setError(userError(e)));
                }}
              />
            ))}
          </FocusGroup>
          {go}
        </>
      ) : ask ? (
        <>
          <h1>
            Skrin found your {screen && sound ? `${what} and receiver` : screen ? what : 'receiver'}
          </h1>
          <p className="fs-lead">
            Shall Skrin use all {names.length > 1 ? 'they' : 'it'} can do? It sets{' '}
            {names.length > 1 ? 'them' : 'it'} when a film starts, and puts everything back
            afterwards.
          </p>
          <p className="fs-names">{names.join(' · ')}</p>
          <ul className="fs-points">
            {points.map((p) => (
              <li key={p.key}>
                <Icon name={p.icon} />
                <div>
                  <b>{p.head}</b>
                  <span>{p.words}</span>
                </div>
              </li>
            ))}
          </ul>
          <FocusGroup kind="row" className="fs-acts" current={YES_KEY}>
            <FocusButton focusKey={YES_KEY} className="btn-primary" onSelect={() => void yes()}>
              Yes, use them
            </FocusButton>
            <FocusButton className="btn-secondary" onSelect={() => void leave()}>
              Leave them as they are
            </FocusButton>
            <FocusButton className="fs-link" onSelect={() => setOne(true)}>
              Choose one by one
            </FocusButton>
          </FocusGroup>
        </>
      ) : (
        <>
          <h1>Skrin does the rest</h1>
          {go}
        </>
      )}
      <ScanPanel onGo={known && ask && !one ? () => void leave() : undefined} />
    </div>
  );
}

/** The scan going on under the question: how far, and the covers found. */
function ScanPanel({ onGo }: { onGo?: () => void }) {
  const scan = useScanStatus();
  const [seen, setSeen] = useState(false);
  if (scan && !seen) setSeen(true);
  const [titles, setTitles] = useState<Title[] | null>(null);
  const running = scan !== null;
  useEffect(() => {
    let live = true;
    const read = () =>
      void listTitles()
        .then((t) => live && setTitles(t))
        .catch(() => undefined);
    read();
    const id = running ? window.setInterval(read, 3000) : undefined;
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [running]);

  const count = /^(\d+)\s*(?:\/|of)\s*(\d+)/.exec(scan?.detail ?? '');
  const posters = (titles ?? []).filter((t) => t.poster_path || t.poster_url).slice(0, 8);

  return (
    <div className="fs-scanning" role="status">
      <div className="fs-scanning-head">
        <b>{scan ? 'Scanning your library' : seen ? 'Your library is ready.' : 'Your library'}</b>
        {scan && count && (
          <>
            <span className="fs-bar">
              <i style={{ width: `${(100 * Number(count[1])) / Number(count[2])}%` }} />
            </span>
            <span>
              {count[1]} of {count[2]}
            </span>
          </>
        )}
        {scan && !count && <span>{scanWords(scan)}</span>}
      </div>
      {posters.length > 0 && (
        <div className="fs-covers">
          {posters.map((t) => (
            <Art
              key={t.id}
              local={t.poster_path}
              remote={sizedPoster(t.poster_url, 'w500')}
              thumbRem={5}
            />
          ))}
        </div>
      )}
      {!scan && titles?.length === 0 && <p>No movies or shows have been found yet.</p>}
      {scan && <p>You can start watching as soon as titles appear, while Skrin goes on.</p>}
      {/* The question above need not be answered to get in: this leaves things
          as they are. */}
      {onGo && (
        <FocusGroup kind="row" className="fs-acts">
          <FocusButton className="btn-secondary" onSelect={onGo}>
            Go to my library
          </FocusButton>
        </FocusGroup>
      )}
    </div>
  );
}
