/**
 * A film's own logo on its page (TitleDetail.tsx) stands on a dark ground.
 * Most logos are made for that; one in black or dark blue would be a hole in
 * the page. Such a logo is shown in white, its shape kept, its colours given
 * up: a title that can be read before one in the right colour.
 */
import { convertFileSrc } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { logoPixels } from './logoCutOut';

/** Brighter than this, a part of a logo is seen on the page's dark side (about 3:1). */
const SEEN = 0.38;
/** At least this much of a logo must be seen, or it cannot be read. */
const ENOUGH = 0.3;

/** Is too little of the logo bright enough to be read on a dark page? `pixels` is RGBA. */
export function tooDark(pixels: Uint8ClampedArray): boolean {
  let solid = 0;
  let seen = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    solid++;
    if ((0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255 > SEEN) seen++;
  }
  return solid > 0 && seen / solid < ENOUGH;
}

/** One answer per logo, for as long as Skrin runs. */
const looked = new Map<string, Promise<boolean>>();

export function useTooDark(local: string | null, remote: string | null): boolean {
  const [dark, setDark] = useState<{ key: string; dark: boolean } | null>(null);
  const key = [local, remote].join('\n');
  useEffect(() => {
    const sources = [local ? convertFileSrc(local) : null, remote].filter((s): s is string => Boolean(s));
    if (sources.length === 0) return;
    let answer = looked.get(key);
    if (!answer) {
      answer = logoPixels(sources).then((found) => found !== null && tooDark(found.data.data));
      looked.set(key, answer);
    }
    let current = true;
    void answer.then((is) => current && setDark({ key, dark: is }));
    return () => {
      current = false;
    };
  }, [key, local, remote]);
  return dark?.key === key && dark.dark;
}
