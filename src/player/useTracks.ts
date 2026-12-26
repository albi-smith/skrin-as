/**
 * The file's audio and subtitle tracks: reading them, putting this title's
 * remembered languages on (else the defaults in Settings — trackChoice.ts),
 * forced subtitles from OpenSubtitles where the file has none, and a choice
 * in the track panel, which is remembered for the whole title. Also how big
 * the subtitles are drawn on this screen (subtitleStyle.ts), and a second
 * subtitle track at the top, remembered for the title like the first. And a
 * subtitle file opened by hand (subtitleByHand.ts), remembered for the film.
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  getTitlePrefs,
  originalLanguageOf,
  setTitlePrefs,
  type PlaybackTarget,
  type TitlePrefs,
} from './api';
import { getVideoPrefs, setVideoPrefs } from '../library/videos';
import {
  addLateSubtitles,
  addOpenedSubtitle,
  chooseSecondTrack,
  chooseTrack as playTrack,
  hasMpv,
  openedByHand,
  openPath,
  readTracks,
  showSubtitles,
  subtitlesShown,
  type Track,
} from './engine';
import { canonicalLang, sameLanguage, systemLanguage } from './language';
import { forcedSubtitle, loadSubtitle } from './onlineSubtitles';
import { samePath } from './session';
import {
  askByHand,
  fileName,
  holdsSeveral,
  insteadOf,
  onlyByHand,
  pickSubtitle,
  readSubtitleFile,
  rememberSubtitle,
  trackIn,
  withoutPassed,
} from './subtitleByHand';
import { userError } from '../ui/errors';
import { screenHere } from './displaySwitch';
import { applySubStyle, DEFAULT_STYLE, readSubStyle, saveSubStyle, type SubStyle } from './subtitleStyle';
import { describeTrack, secondTrackFor } from './tracks';
import {
  chooseTracks,
  clearTrackReasons,
  currentTrackPrefs,
  forcedTrack,
  readLanguageDefaults,
  setTrackReason,
  spokenTrack,
  type LanguageDefaults,
  type TrackChoice,
} from './trackChoice';

/** What the stats panel says about the tracks playing now (their Why lines). */
function sayReasons(list: Track[], visible: boolean, why: TrackChoice['why']): void {
  const audio = list.find((t) => t.type === 'audio' && t.selected);
  const sub = list.find((t) => t.type === 'sub' && t.selected);
  setTrackReason(
    'audio',
    audio ? { track: describeTrack(audio), why: why?.audio ?? "the file's own" } : null
  );
  setTrackReason('sub', {
    track: visible && sub ? describeTrack(sub) : 'off',
    why: why?.sub ?? "the file's own",
  });
}

/**
 * Whose track choices apply: a title's, or for a video its folder's
 * (videos.ts); none for a trailer or a file outside the library.
 */
function prefsOf(titleId: number | null, videoFile: number | null): Promise<TitlePrefs | null> {
  if (videoFile !== null) return getVideoPrefs(videoFile);
  return titleId !== null ? getTitlePrefs(titleId) : Promise.resolve(null);
}

function storePrefs(titleId: number | null, videoFile: number | null, prefs: TitlePrefs) {
  if (videoFile !== null) return setVideoPrefs(videoFile, prefs);
  return titleId !== null ? setTitlePrefs(titleId, prefs) : Promise.resolve();
}

const OPENED_WHY = 'a subtitle file opened by hand for this film';

/** The language a file of several subtitles is shown in. */
function wantedLanguage(prefs: TitlePrefs | null, defaults: LanguageDefaults): string | null {
  if (prefs?.chosen && prefs.sub_enabled && prefs.sub_lang) return prefs.sub_lang;
  return defaults.subs.split(':')[1] ?? null;
}

/** Hand the open film each file; what went wrong with the first that failed. */
async function addAll(film: string, paths: string[]) {
  const added: string[] = [];
  let trouble: string | null = null;
  for (const path of paths) {
    try {
      const file = await readSubtitleFile(film, path);
      if (!(await addOpenedSubtitle(film, file))) return null;
      added.push(file.path);
    } catch (e) {
      trouble ??= userError(e);
    }
  }
  return { added, trouble };
}

/** Remember them for the film, `shown` as the one opened last. */
async function rememberAll(film: string, added: string[], shown: string): Promise<string> {
  try {
    for (const path of [...added.filter((p) => p !== shown), shown]) await rememberSubtitle(film, path);
  } catch (e) {
    console.warn('subtitle file not remembered', e);
    return `Showing ${fileName(shown)}, this time only: it could not be kept for the film.`;
  }
  const more = added.length > 1 ? ` All ${added.length} files are kept for this film.` : ' Kept for this film.';
  return `Showing ${fileName(shown)}.${more}`;
}

export function useTracks({
  target,
  fail,
}: {
  target: PlaybackTarget;
  fail: (e: unknown) => void;
}) {
  const [tracks, setTracks] = useState<Track[]>([]);
  /** A video's file, whose folder keeps its track choices. */
  const videoFile = target.video ? target.fileId : null;
  /** The subtitle language from Settings, or Windows' when subtitles are off. */
  const [wantedSubLang, setWantedSubLang] = useState<string | null>(null);
  const [sid, setSid] = useState<number | null>(null);
  const [aid, setAid] = useState<number | null>(null);
  const [subVisible, setSubVisible] = useState(true);
  /** The second subtitles, drawn at the top (mpv only); null: none. */
  const [sid2, setSid2] = useState<number | null>(null);
  const secondId = useRef<number | null>(null);
  useLayoutEffect(() => {
    secondId.current = sid2;
  }, [sid2]);
  /** Subtitle size and box for the screen the picture is on; on Android the box only. */
  const [subStyle, setSubStyle] = useState<SubStyle>(DEFAULT_STYLE);
  const styleScreen = useRef<string | null>(null);
  /**
   * The last audio track that was playing. mpv deselects the track when its
   * output fails to open, so this is what the fallback puts back.
   */
  const lastAid = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (aid !== null) lastAid.current = aid;
  }, [aid]);

  /** Counted up at every file and every choice of subtitles: what was asked
   * before the last one no longer decides. */
  const turn = useRef(0);
  /** What subtitles there would be without a file opened by hand over them. */
  const under = useRef<{ sid: number | null; visible: boolean }>({ sid: null, visible: false });
  /** The film whose tracks have been chosen. */
  const [ready, setReady] = useState<string | null>(null);

  /** Show a track of a file opened by hand, over whatever shows now. */
  const showOpened = useCallback(async (list: Track[], track: Track) => {
    await playTrack('sub', track.id);
    await showSubtitles(true);
    if (list.some((t) => t.id === track.id && t.type === 'sub')) setTracks(list);
    setSid(track.id);
    setSubVisible(true);
    // The first cannot be the second as well (`chooseTrack` below).
    if (secondId.current === track.id) {
      await chooseSecondTrack(null);
      setSid2(null);
    }
    setTrackReason('sub', { track: describeTrack(track), why: OPENED_WHY });
  }, []);

  /** Apply this title's remembered languages to the freshly loaded file. */
  const applyPrefs = useCallback(async () => {
    const mine = ++turn.current;
    // The size first, so the first line is drawn at it. Read per file: the
    // window may have moved to another screen since the last one.
    try {
      styleScreen.current = hasMpv() ? (await screenHere()).id : null;
      const style = await readSubStyle(styleScreen.current);
      setSubStyle(style);
      await applySubStyle(style);
    } catch (e) {
      console.warn('could not apply the subtitle size', e);
    }

    const list = await readTracks();
    setTracks(list);

    // This title's own choice if there is one, else the defaults in Settings
    // — see trackChoice.ts. A trailer (no title) takes the defaults too.
    let showForced = true;
    let sub2Lang: string | null = null;
    let why: TrackChoice['why'];
    const here = openedByHand(target.path);
    let opened: Track | null = null;
    let wanted: string | null = null;
    clearTrackReasons();
    try {
      const [prefs, defaults, original] = await Promise.all([
        prefsOf(target.titleId, videoFile),
        readLanguageDefaults(),
        target.titleId !== null && videoFile === null
          ? originalLanguageOf(target.titleId).catch(() => null)
          : null,
      ]);
      showForced = defaults.forced;
      sub2Lang = prefs?.sub2_lang ?? null;
      const [mode, lang] = defaults.subs.split(':');
      setWantedSubLang(mode !== 'off' && lang ? lang : systemLanguage());
      wanted = wantedLanguage(prefs, defaults);
      // Outside the library nothing but this remembers a choice of subtitles.
      const instead = target.fileId === null ? (here?.instead ?? null) : null;
      const choice = chooseTracks(
        withoutPassed(list, here, target.fileId !== null),
        prefs,
        instead ? { ...defaults, subs: instead } : defaults,
        original
      );
      why = choice.why;
      if (why && instead) why = { ...why, sub: 'your choice for this film, made while watching it' };
      under.current = {
        sid: choice.sid ?? list.find((t) => t.type === 'sub' && t.selected)?.id ?? null,
        visible: choice.subVisible ?? true,
      };
      const file = here?.files.find((f) => f.chosen);
      opened = file ? trackIn(list, file.path, wanted) : null;
      if (opened) {
        choice.sid = opened.id;
        choice.subVisible = true;
        if (why) why = { ...why, sub: OPENED_WHY };
      }
      if (choice.aid !== null) await playTrack('audio', choice.aid);
      if (choice.sid !== null) await playTrack('sub', choice.sid);
      if (choice.subVisible !== null) await showSubtitles(choice.subVisible);
    } catch (e) {
      console.warn('could not apply track preferences', e);
    }

    // Selected track ids come from the track list's own `selected` flags.
    // Reading `sid`/`aid` directly fails with "unsupported format": they are
    // choice properties ("auto" / "no" / an integer), not plain integers.
    const updated = await readTracks();
    setTracks(updated);
    setAid(updated.find((t) => t.type === 'audio' && t.selected)?.id ?? null);
    setSid(updated.find((t) => t.type === 'sub' && t.selected)?.id ?? null);

    const visible = await subtitlesShown();
    setSubVisible(visible);
    sayReasons(updated, visible, why);

    // The second subtitles in the remembered language, or none — set either
    // way, since mpv would keep the last file's number (engine.ts).
    if (hasMpv()) {
      const firstId = updated.find((t) => t.type === 'sub' && t.selected)?.id ?? null;
      const second = secondTrackFor(updated, sub2Lang, firstId);
      try {
        await chooseSecondTrack(second?.id ?? null);
        setSid2(second?.id ?? null);
      } catch (e) {
        console.warn('could not show the second subtitles', e);
        setSid2(null);
      }
    }

    setReady(target.path);

    // On a drive that slept as the film started: shown when it answers, unless
    // subtitles were chosen meanwhile. The film never waits for it.
    if (here?.late) {
      void (async () => {
        try {
          const late = await askByHand(target.path, true);
          if (late.files.length === 0 || !(await addLateSubtitles(target.path, late))) return;
          const now = await readTracks();
          const file = late.files.find((f) => f.chosen);
          const track = file ? trackIn(now, file.path, wanted) : null;
          if (track && turn.current === mine) await showOpened(now, track);
          else if (samePath(await openPath(), target.path)) setTracks(now);
        } catch (e) {
          console.warn('subtitles opened by hand not shown', e);
        }
      })();
    }

    // Forced subtitles from OpenSubtitles, for a file with none of its own —
    // only when switched on (Rust checks), never over full subtitles, and in
    // the language being spoken. After the film has started: nothing waits
    // for it.
    const fileId = target.fileId;
    const spoken = canonicalLang(spokenTrack(updated, null)?.lang);
    const selectedSub = updated.find((t) => t.type === 'sub' && t.selected);
    const fullSubsShowing = visible && selectedSub !== undefined && !selectedSub.forced;
    if (fileId !== null && spoken && showForced && !opened && !fullSubsShowing && !forcedTrack(updated, spoken)) {
      void (async () => {
        try {
          const path = await forcedSubtitle(fileId, target.path, spoken);
          if (!path) return;
          // The same file still playing, or the subtitle would land on the next.
          const playing = await openPath();
          if (!playing || !samePath(playing, target.path)) return;
          await loadSubtitle(path, spoken, true);
          const now = await readTracks();
          setTracks(now);
          setSid(now.find((t) => t.type === 'sub' && t.selected)?.id ?? null);
          setSubVisible(true);
          const forced = now.find((t) => t.type === 'sub' && t.selected);
          setTrackReason('sub', {
            track: forced ? describeTrack(forced) : 'forced',
            why: 'forced lines from OpenSubtitles: the file has none for the language spoken',
          });
          console.log(`forced ${spoken} subtitles from OpenSubtitles for ${target.path}`);
        } catch (e) {
          // Never fatal: the film plays on without them.
          console.warn('forced subtitles unavailable', e);
        }
      })();
    }
  }, [target.titleId, target.fileId, target.path, videoFile, showOpened]);

  /** A choice of subtitles is the last one: over a file opened by hand too. */
  const passOver = useCallback(
    async (track: Track | null) => {
      turn.current += 1;
      if (!hasMpv()) return;
      const path = track?.external ? (track.externalFilename ?? null) : null;
      await pickSubtitle(target.path, path, insteadOf(track)).catch((e) =>
        console.warn('choice of subtitles not kept for this film', e)
      );
    },
    [target.path]
  );

  /** Put a fetched subtitle on screen and bring the track list up to date. */
  const showFetched = useCallback(
    async (path: string, language: string, release?: string) => {
      await loadSubtitle(path, language, false, release);
      const now = await readTracks();
      setTracks(now);
      const fetched = now.find((t) => t.type === 'sub' && t.selected);
      setSid(fetched?.id ?? null);
      setSubVisible(true);
      setTrackReason('sub', {
        track: fetched ? describeTrack(fetched) : language,
        why: 'found online at your request (OpenSubtitles)',
      });
      await passOver(fetched ?? null);
    },
    [passOver]
  );

  /**
   * The subtitles a title's first choice is stored with: not a file opened by
   * hand for this film alone, but what there would be without it.
   */
  const ordinary = useCallback(
    () =>
      onlyByHand(tracks.find((t) => t.type === 'sub' && t.id === sid), openedByHand(target.path))
        ? under.current
        : { sid, visible: subVisible },
    [tracks, sid, subVisible, target.path]
  );

  /** Changing a track also records the language for this whole title. */
  const chooseTrack = useCallback(
    async (kind: 'audio' | 'sub', track: Track | null) => {
      try {
        // The second subtitles cannot be the first as well: chosen as the
        // first, it stops being the second.
        const clearsSecond = kind === 'sub' && track !== null && track.id === sid2;
        if (clearsSecond) {
          await chooseSecondTrack(null);
          setSid2(null);
        }
        const mine = 'your choice, made while watching; kept for this title';
        setTrackReason(kind, track ? { track: describeTrack(track), why: mine } : { track: 'off', why: mine });
        if (kind === 'sub' && track === null) {
          await showSubtitles(false);
          setSubVisible(false);
        } else if (track) {
          await playTrack(kind, track.id);
          if (kind === 'sub') {
            await showSubtitles(true);
            setSubVisible(true);
            setSid(track.id);
          } else {
            setAid(track.id);
          }
        }

        if (kind === 'sub') {
          await passOver(track);
          // Opened for this film alone, it says nothing of the title's others.
          const path = track?.externalFilename;
          if (path && onlyByHand(track, openedByHand(target.path)) && !holdsSeveral(tracks, path)) return;
        }
        const current = await prefsOf(target.titleId, videoFile);
        if (current) {
          const shown = ordinary();
          const first = currentTrackPrefs(current, tracks, aid, shown.sid, shown.visible);
          await storePrefs(target.titleId, videoFile, {
            audio_lang: kind === 'audio' ? (track?.lang ?? null) : first.audio_lang,
            sub_lang: kind === 'sub' ? (track?.lang ?? null) : first.sub_lang,
            sub_enabled: kind === 'sub' ? track !== null : first.sub_enabled,
            sub2_lang: clearsSecond ? null : (current.sub2_lang ?? null),
          });
        }
      } catch (e) {
        fail(e);
      }
    },
    [target.titleId, target.path, videoFile, fail, sid2, tracks, aid, ordinary, passOver]
  );

  /**
   * Subtitle files somebody chose or dropped: given to the film, the one in
   * the wanted language (else the first) shown, all remembered. A file the
   * film already has is that track, not another. What to say of it; null when
   * another film is open by now.
   */
  const openFiles = useCallback(
    async (paths: string[]): Promise<string | null> => {
      const film = target.path;
      const mine = ++turn.current;
      const got = await addAll(film, paths);
      if (!got) return null;
      if (got.added.length === 0) return got.trouble;
      const [now, prefs, defaults] = await Promise.all([
        readTracks(),
        prefsOf(target.titleId, videoFile),
        readLanguageDefaults(),
      ]);
      const wanted = wantedLanguage(prefs, defaults);
      const found = got.added
        .map((path) => ({ path, track: trackIn(now, path, wanted) }))
        .filter((f): f is { path: string; track: Track } => f.track !== null);
      if (found.length === 0) return `Skrin could not read ${fileName(got.added[0])} as subtitles.`;
      const shown = found.find((f) => sameLanguage(f.track.lang, wanted)) ?? found[0];
      const kept = found.map((f) => f.path);
      // Another choice was made while a drive was asked: that one stays.
      if (turn.current !== mine) {
        setTracks(now);
        return null;
      }
      if (!onlyByHand(tracks.find((t) => t.type === 'sub' && t.id === sid), openedByHand(film))) {
        under.current = { sid, visible: subVisible };
      }
      await showOpened(now, shown.track);
      // Beside the film as well: a choice for the title, as from the list.
      if (prefs && !onlyByHand(shown.track, openedByHand(film))) {
        await storePrefs(target.titleId, videoFile, {
          ...currentTrackPrefs(prefs, now, aid, sid, subVisible),
          sub_lang: shown.track.lang ?? null,
          sub_enabled: true,
          sub2_lang: prefs.sub2_lang ?? null,
        });
      }
      const said = await rememberAll(film, kept, shown.path);
      return got.trouble ? `${said} ${got.trouble}` : said;
    },
    [target.path, target.titleId, videoFile, tracks, aid, sid, subVisible, showOpened]
  );

  /** The second subtitles, or none; remembered for the whole title. */
  const chooseSecond = useCallback(
    async (track: Track | null) => {
      try {
        await chooseSecondTrack(track?.id ?? null);
        setSid2(track?.id ?? null);
        const current = await prefsOf(target.titleId, videoFile);
        if (current) {
          const shown = ordinary();
          const first = currentTrackPrefs(current, tracks, aid, shown.sid, shown.visible);
          await storePrefs(target.titleId, videoFile, {
            audio_lang: first.audio_lang,
            sub_lang: first.sub_lang,
            sub_enabled: first.sub_enabled,
            sub2_lang: track?.lang ?? null,
          });
        }
      } catch (e) {
        fail(e);
      }
    },
    [target.titleId, videoFile, fail, tracks, aid, ordinary]
  );

  /** A new size or box, for this screen from now on. */
  const changeSubStyle = useCallback(
    async (style: SubStyle) => {
      setSubStyle(style);
      try {
        await applySubStyle(style);
        await saveSubStyle(styleScreen.current, style);
      } catch (e) {
        fail(e);
      }
    },
    [fail]
  );

  /** Read the list again, for the track panel as it opens. */
  const refreshTracks = useCallback(() => readTracks().then(setTracks), []);

  return {
    tracks,
    aid,
    sid,
    subVisible,
    wantedSubLang,
    lastAid,
    applyPrefs,
    showFetched,
    chooseTrack,
    refreshTracks,
    subStyle,
    changeSubStyle,
    sid2,
    chooseSecond,
    openFiles,
    ready,
  };
}
