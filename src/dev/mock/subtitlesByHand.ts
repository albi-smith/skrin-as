/**
 * Subtitle files opened by hand, as the core remembers them
 * (subtitle_by_hand.rs): the file is the film's for everybody, passing it over
 * is one person's. `__subtitleFilesGone` (a list of paths) says which of them
 * are no longer there.
 */
import { files, live, samePlace, type Handler } from './state';

export const IS_SUBTITLE = /\.(srt|ass|ssa|vtt|sub|idx|sup|mks)$/i;

interface Kept {
  film: string;
  path: string;
  passed: Map<number, string>;
}
/** The newest first. */
let kept: Kept[] = [];

const gone = (path: string) =>
  ((window as unknown as { __subtitleFilesGone?: string[] }).__subtitleFilesGone ?? []).some((p) => samePlace(p, path));

const fileAt = (path: string) => ({
  path,
  language: /\.([a-z]{2})\.[a-z]+$/i.exec(path)?.[1]?.toLowerCase() ?? null,
  forced: false,
  hearing_impaired: false,
  lines: null,
  inside: [],
});
const nameOf = (path: string) => path.split(/[\\/]/).pop();
const pass = (some: Kept[], instead: string) => some.forEach((k) => k.passed.set(live.mockProfile, instead));
const of = (film: unknown) => kept.filter((k) => samePlace(k.film, String(film)));

export const subtitlesByHand: Record<string, Handler> = {
  subtitles_by_hand: async (a) => {
    // `__slowSubtitleFiles` (ms): a computer with much to do.
    const slow = (window as unknown as { __slowSubtitleFiles?: number }).__slowSubtitleFiles ?? 0;
    if (slow > 0) await new Promise((done) => setTimeout(done, slow));
    const mine = of(a.path);
    const shown = mine.find((k) => !k.passed.has(live.mockProfile));
    return {
      files: mine.filter((k) => !gone(k.path)).map((k) => ({ ...fileAt(k.path), chosen: k === shown })),
      instead: shown ? null : mine[0]?.passed.get(live.mockProfile) || null,
      late: false,
    };
  },
  subtitle_file_at: (a) => {
    const path = String(a.path);
    if (!IS_SUBTITLE.test(path)) throw new Error(`${nameOf(path)} is not a subtitle file Skrin can open.`);
    if (gone(path)) throw new Error(`${nameOf(path)} is not there any more.`);
    return fileAt(path);
  },
  remember_subtitle: (a) => {
    const [film, path] = [String(a.video), String(a.path)];
    kept = [{ film, path, passed: new Map() }, ...kept.filter((k) => !(samePlace(k.film, film) && samePlace(k.path, path)))];
    return null;
  },
  pick_subtitle: (a) => {
    for (const k of of(a.video)) {
      if (a.path && samePlace(k.path, String(a.path))) k.passed.delete(live.mockProfile);
      else pass([k], String(a.instead));
    }
    return null;
  },
  pass_over_subtitles: (a) => {
    pass(kept.filter((k) => files.some((f) => f.titleId === a.titleId && samePlace(f.path, k.film))), '');
    return null;
  },
};
