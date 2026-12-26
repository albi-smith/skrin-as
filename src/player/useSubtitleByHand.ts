/**
 * "Open a subtitle file" in Audio & subtitles, and subtitle files dropped on
 * the player: Skrin's own folder browser at the film's folder, then the file
 * on screen and remembered for the film (useTracks.ts `openFiles`,
 * subtitleByHand.ts). Not on Android, nor for a trailer or a child's profile:
 * files from outside are not a child's (PROFILES.md §3).
 */
import { useCallback, useEffect, useState } from 'react';
import { chooseSubtitleFile, dropSubtitleRequest, folderOf, useFolderRequest } from '../library/folders';
import { currentProfile, profilesNow } from '../profiles/profiles';
import { userError } from '../ui/errors';
import type { PlaybackTarget } from './api';
import { hasMpv } from './engine';
import { takeSubtitles, waitingFor } from './subtitleByHand';

/** The row in the track panel. */
export interface OpenSubtitle {
  onOpen: () => void;
  /** What came of the last file, in a sentence. */
  message: string | null;
}

export function useSubtitleByHand({
  target,
  ready,
  openFiles,
  say,
  mini,
}: {
  target: PlaybackTarget;
  /** The film whose tracks have been chosen (useTracks). */
  ready: string | null;
  openFiles: (paths: string[]) => Promise<string | null>;
  /** A notice over the film, for a drop: the panel may be closed. */
  say: (text: string) => void;
  mini: boolean;
}): { row: OpenSubtitle | null; choosing: boolean } {
  const film = target.path;
  const [message, setMessage] = useState<string | null>(null);
  const choosing = useFolderRequest()?.subtitlesFrom !== undefined;
  const isFilm = target.fileId !== null || target.resumeByPath === true;
  const isReady = ready === film;
  const isChild = currentProfile(profilesNow())?.is_child ?? false;

  // What is being chosen, and what was said, belong to the film they are for.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMessage(null);
    return dropSubtitleRequest;
  }, [film]);
  // The mini-player has no room for the browser.
  useEffect(() => {
    if (mini) dropSubtitleRequest();
  }, [mini]);

  const open = useCallback(
    (paths: string[], tell: (text: string) => void) =>
      void openFiles(paths)
        .catch((e) => userError(e))
        .then((said) => said && tell(said)),
    [openFiles]
  );

  const onOpen = useCallback(() => {
    setMessage(null);
    void chooseSubtitleFile(folderOf(film)).then((path) => {
      if (path) open([path], setMessage);
    });
  }, [film, open]);

  // A drop on the window (opened.ts) reaches the film here.
  useEffect(() => {
    const take = (paths: string[]) => {
      if (isChild) console.warn("profiles: a subtitle file from outside is not opened on a child's profile");
      else if (isFilm) open(paths, say);
      else say('A trailer takes no subtitle files.');
    };
    const stop = takeSubtitles(film, isReady, take);
    if (isReady) {
      const dropped = waitingFor(film);
      if (dropped.length > 0) take(dropped);
    }
    return stop;
  }, [film, isReady, isFilm, isChild, open, say]);

  const offered = hasMpv() && isFilm && isReady && !isChild;
  return { row: offered ? { onOpen, message } : null, choosing };
}
