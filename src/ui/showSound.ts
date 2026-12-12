/**
 * A show's sound, said honestly for the whole show: Audio & subtitles before
 * Play names one track per language, and the episodes need not be alike. From
 * what the probe read of every episode here (`season_facts`), the words of the
 * track each would play, and how far they agree.
 */
import { useEffect, useState } from 'react';
import { readLanguageDefaults, type LanguageDefaults } from '../player/trackChoice';
import { trackInWords } from '../player/tracks';
import type { MediaDetails } from './badges';
import { seasonFacts } from './seasonBadges';
import { audioOfLanguage, formatFirst } from './trackPick';

/** `Dolby Digital Plus, 5.1`, `… in most episodes`; null when nothing was read. */
export function showSoundWords(
  episodes: MediaDetails[],
  code: string,
  defaults: LanguageDefaults
): string | null {
  const said = episodes
    .map((details) => {
      const found = audioOfLanguage(details, code, defaults);
      return found ? formatFirst(trackInWords(found.track).detail) : null;
    })
    .filter((words): words is string => words !== null);
  if (said.length === 0) return null;
  const counts = new Map<string, number>();
  for (const words of said) counts.set(words, (counts.get(words) ?? 0) + 1);
  const [usual, count] = [...counts].sort((a, b) => b[1] - a[1])[0];
  const all = episodes.length;
  const share =
    count === all
      ? ''
      : count * 2 > all
        ? 'in most episodes'
        : said.length === all
          ? 'differs from episode to episode'
          : `in ${said.length} of ${all} episodes`;
  if (share === 'differs from episode to episode') return `The sound ${share}`;
  return [usual, share].filter(Boolean).join(' ');
}

/** The words per language code, for a show's seasons; empty until read, and for a film. */
export function useShowSound(
  titleId: number,
  seasons: number[],
  codes: string[]
): Map<string, string> {
  const [words, setWords] = useState<Map<string, string>>(new Map());
  const wanted = `${seasons.join()}|${codes.join()}`;
  useEffect(() => {
    if (seasons.length === 0 || codes.length === 0) return;
    let live = true;
    void Promise.all([
      Promise.all(seasons.map((season) => seasonFacts(titleId, season))),
      readLanguageDefaults(),
    ])
      .then(([found, defaults]) => {
        const episodes = found.flat().flatMap((f) => (f.details ? [f.details] : []));
        const next = new Map<string, string>();
        for (const code of codes) {
          const said = showSoundWords(episodes, code, defaults);
          if (said) next.set(code, said);
        }
        if (live) setWords(next);
      })
      .catch((e) => console.warn('season sound not read', e));
    return () => {
      live = false;
    };
    // `wanted` stands for the two lists, which are new at every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titleId, wanted]);
  return words;
}
