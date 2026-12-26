/**
 * Subtitle files a person opened by hand for a film (subtitle_by_hand.rs): what
 * is remembered for the open film, which of its tracks that makes the one to
 * show, and the way a file dropped on the window finds the player.
 *
 * The file is the film's for everybody in the house; the one opened last is
 * shown until somebody picks another track, or Off, which is theirs alone.
 */
import { invoke } from '@tauri-apps/api/core';
import { samePlace } from '../library/folders';
import type { Track } from './engine';
import { canonicalLang } from './language';
import type { SubtitleFile } from './subtitlesBeside';
import { findTrackByLang } from './tracks';

/** One of them, as the core has it. */
export interface HandFile extends SubtitleFile {
  /** The one to show. */
  chosen: boolean;
}

/** What the core answers (`subtitles_by_hand`). */
export interface ByHand {
  files: HandFile[];
  /** What this person chose instead: `off`, or `always:<language>`. */
  instead: string | null;
  /** A drive had not answered when the film started. */
  late: boolean;
}

export const NONE: ByHand = { files: [], instead: null, late: false };

/** What was opened for the open film, and which of it lies beside it as well. */
export interface OpenedHere extends ByHand {
  film: string;
  /** Files that are also beside the film: its own, whoever opened them. */
  beside: string[];
}

export function askByHand(path: string, late: boolean): Promise<ByHand> {
  return invoke<ByHand>('subtitles_by_hand', { path, late }).catch((e) => {
    console.warn('subtitles opened by hand not looked for', e);
    return NONE;
  });
}

/** The files to hand mpv: those beside the film, and those not among them. */
export function withoutTwice(beside: SubtitleFile[], byHand: SubtitleFile[]): SubtitleFile[] {
  return [...beside, ...byHand.filter((h) => !beside.some((b) => samePlace(b.path, h.path)))];
}

/** The tracks mpv made of one file: several for an `.idx` or `.mks`. */
export function tracksOf(tracks: Track[], path: string): Track[] {
  return tracks.filter(
    (t) => t.type === 'sub' && t.external && !!t.externalFilename && samePlace(t.externalFilename, path)
  );
}

/** Of the tracks of one file, the one in `lang`; else its first. */
export function trackIn(tracks: Track[], path: string, lang: string | null | undefined): Track | null {
  const all = tracksOf(tracks, path);
  return (lang ? findTrackByLang(all, 'sub', lang) : null) ?? all[0] ?? null;
}

/** Whether a track is of a file opened by hand that is not beside the film. */
export function onlyByHand(track: Track | null | undefined, here: OpenedHere | null): boolean {
  const path = track?.external ? track.externalFilename : undefined;
  return (
    !!path &&
    !!here?.files.some((f) => samePlace(f.path, path)) &&
    !here.beside.some((b) => samePlace(b, path))
  );
}

/**
 * The tracks the remembered languages may choose among: not a file opened by
 * hand that this person passed over, or an older one that came before it. One
 * beside the film too stays, as it would without having been opened — except
 * for a film outside the library, where `instead` alone says what was chosen.
 */
export function withoutPassed(tracks: Track[], here: OpenedHere | null, inLibrary: boolean): Track[] {
  if (!here || here.files.length === 0) return tracks;
  return tracks.filter((t) => {
    if (inLibrary) return !onlyByHand(t, here);
    const path = t.external ? t.externalFilename : undefined;
    return !path || !here.files.some((f) => samePlace(f.path, path));
  });
}

/** Whether a file has more than one subtitle in it. */
export const holdsSeveral = (tracks: Track[], path: string): boolean => tracksOf(tracks, path).length > 1;

/** What a choice of `track` is remembered as, for `ByHand.instead`. */
export function insteadOf(track: Track | null): string {
  if (!track) return 'off';
  const lang = canonicalLang(track.lang);
  return lang ? `always:${lang}` : '';
}

export const readSubtitleFile = (video: string, path: string) =>
  invoke<SubtitleFile>('subtitle_file_at', { video, path });
export const rememberSubtitle = (video: string, path: string) =>
  invoke<void>('remember_subtitle', { video, path });
export const pickSubtitle = (video: string, path: string | null, instead: string) =>
  invoke<void>('pick_subtitle', { video, path, instead });
/** Subtitles were chosen on the title's own page: the later choice. */
export const passOverSubtitles = (titleId: number) => invoke<void>('pass_over_subtitles', { titleId });

export const fileName = (path: string): string => path.split(/[\\/]/).pop() || path;

// ---- a drop on the window ------------------------------------------------------

type Taker = (paths: string[]) => void;
let taker: { film: string; ready: boolean; take: Taker } | null = null;
/** Dropped together with a film, for when that film is open. */
let waiting: { film: string; paths: string[] } | null = null;

/** The player with its film; `ready` once that is open and its tracks chosen. */
export function takeSubtitles(film: string, ready: boolean, take: Taker): () => void {
  const mine = { film, ready, take };
  taker = mine;
  return () => {
    if (taker === mine) taker = null;
  };
}

/**
 * Give dropped subtitle files to the film that plays, or, dropped together
 * with a video, to that one. `given`: it has them; `waiting`: it will as it
 * opens; `none`: no film is playing.
 */
export function giveSubtitles(paths: string[], video: string | null): 'given' | 'waiting' | 'none' {
  const film = video ?? taker?.film;
  if (film === undefined) return 'none';
  if (taker?.ready && samePlace(taker.film, film)) {
    taker.take(paths);
    return 'given';
  }
  waiting = { film, paths };
  return 'waiting';
}

/** What was dropped for `film` before it was open, once. */
export function waitingFor(film: string): string[] {
  const mine = waiting && samePlace(waiting.film, film) ? waiting.paths : [];
  waiting = null;
  return mine;
}

/** Whether the player has this film already, whatever it is doing with it. */
export const playsNow = (film: string): boolean => taker !== null && samePlace(taker.film, film);
