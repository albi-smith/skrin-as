import { describe, expect, it, vi } from 'vitest';
import type { Track } from './engine';
import {
  giveSubtitles,
  insteadOf,
  NONE,
  onlyByHand,
  playsNow,
  takeSubtitles,
  trackIn,
  tracksOf,
  waitingFor,
  withoutPassed,
  withoutTwice,
  type OpenedHere,
} from './subtitleByHand';

const file = (path: string, chosen = false) => ({
  path,
  language: null,
  forced: false,
  hearing_impaired: false,
  chosen,
});
const sub = (id: number, lang: string, externalFilename?: string) =>
  ({ type: 'sub', id, lang, external: !!externalFilename, externalFilename, selected: false, forced: false }) as Track;

const here: OpenedHere = {
  ...NONE,
  film: 'D:\\Films\\Film.mkv',
  files: [file('E:\\words.da.srt'), file('D:\\Films\\Film.en.srt')],
  beside: ['D:\\Films\\Film.en.srt'],
};
const tracks = [sub(1, 'eng'), sub(2, 'en', 'D:\\Films\\Film.en.srt'), sub(3, 'da', 'E:\\words.da.srt')];
const ids = (some: Track[]) => some.map((t) => t.id);

describe('files opened by hand', () => {
  it('are handed to mpv once, however the two paths are written', () => {
    const beside = [file('D:\\Films\\Film.en.srt')];
    expect(withoutTwice(beside, [file('d:/films/FILM.en.srt'), file('E:\\a.srt')]).map((f) => f.path)).toEqual([
      'D:\\Films\\Film.en.srt',
      'E:\\a.srt',
    ]);
    expect(withoutTwice([file('/f/a.srt')], [file('/f/A.srt')])).toHaveLength(2);
  });

  it('are told from those beside the film', () => {
    expect(onlyByHand(tracks[2], here)).toBe(true);
    expect(onlyByHand(tracks[1], here)).toBe(false);
    expect(onlyByHand(tracks[0], here)).toBe(false);
    expect(onlyByHand(tracks[2], null)).toBe(false);
  });

  it('leave the remembered languages to the others, once passed over', () => {
    expect(ids(withoutPassed(tracks, here, true))).toEqual([1, 2]);
    // Outside the library the file beside it was passed over as well.
    expect(ids(withoutPassed(tracks, here, false))).toEqual([1]);
    expect(withoutPassed(tracks, null, true)).toBe(tracks);
  });

  it('of several subtitles show the wanted language, else the first', () => {
    const several = [sub(4, 'en', 'E:\\a.idx'), sub(5, 'fr', 'E:\\a.idx'), sub(6, 'fr', 'E:\\b.srt')];
    expect(ids(tracksOf(several, 'e:/a.idx'))).toEqual([4, 5]);
    expect(trackIn(several, 'E:\\a.idx', 'fra')?.id).toBe(5);
    expect(trackIn(several, 'E:\\a.idx', 'da')?.id).toBe(4);
    expect(trackIn(several, 'E:\\gone.srt', 'fr')).toBeNull();
  });

  it('are passed over for off, or for a language', () => {
    expect(insteadOf(null)).toBe('off');
    expect(insteadOf(sub(1, 'eng'))).toBe('always:en');
    expect(insteadOf(sub(1, 'und'))).toBe('');
  });
});

describe('a drop on the window', () => {
  const FILM = 'D:\\Films\\Film.mkv';

  it('is given to the film that plays, and to none on Home', () => {
    expect(giveSubtitles(['a.srt'], null)).toBe('none');
    const take = vi.fn();
    const stop = takeSubtitles(FILM, true, take);
    expect(giveSubtitles(['a.srt'], null)).toBe('given');
    expect(take).toHaveBeenCalledWith(['a.srt']);
    // Together with the film that plays already: that one.
    expect(giveSubtitles(['b.srt'], 'd:/films/film.mkv')).toBe('given');
    expect(playsNow('d:/films/film.mkv')).toBe(true);
    stop();
    expect(giveSubtitles(['a.srt'], null)).toBe('none');
    expect(playsNow(FILM)).toBe(false);
  });

  it('waits for the film it came with, and for one that is starting', () => {
    const take = vi.fn();
    const stop = takeSubtitles(FILM, true, take);
    expect(giveSubtitles(['a.srt'], 'D:\\Films\\Other.mkv')).toBe('waiting');
    stop();
    expect(waitingFor('D:\\Films\\Other.mkv')).toEqual(['a.srt']);
    expect(waitingFor('D:\\Films\\Other.mkv')).toEqual([]);

    const stopStarting = takeSubtitles(FILM, false, take);
    expect(giveSubtitles(['b.srt'], null)).toBe('waiting');
    expect(take).not.toHaveBeenCalled();
    // Another film came first: they were not for it.
    expect(waitingFor('D:\\Films\\Other.mkv')).toEqual([]);
    expect(waitingFor(FILM)).toEqual([]);
    stopStarting();
  });
});
