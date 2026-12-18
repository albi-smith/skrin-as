/**
 * Beside "Found ffmpeg at …" in Settings: the formats this ffmpeg cannot
 * decode and what that costs (Fedora's ffmpeg-free, for one), or nothing.
 * Skrin's own ffmpeg lacks none of them; this is for a path set in Settings
 * or one found on PATH. Asked once each time the ffmpeg in use changes.
 */
import { useEffect, useState } from 'react';
import { ffmpegLacks } from '../library/api';
import { ffmpegLacksWords } from './ffmpegNotice';

export function FfmpegLacks({ resolved }: { resolved: string | null }) {
  const [lacks, setLacks] = useState<{ for: string; words: string | null } | null>(null);
  useEffect(() => {
    if (resolved === null) return;
    let live = true;
    // The resolved path itself: a bare "ffmpeg" is asked of PATH, as found.
    void ffmpegLacks(resolved)
      .then((found) => live && setLacks({ for: resolved, words: ffmpegLacksWords(found) }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [resolved]);
  // An answer about another ffmpeg than the one now in use says nothing.
  if (!lacks?.words || lacks.for !== resolved) return null;
  return <p className="settings-warn">{lacks.words}</p>;
}
