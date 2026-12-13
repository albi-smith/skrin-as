/**
 * The notices between the hero and the rails.
 *
 * Two things Home used to keep quiet about:
 *
 *  - **Videos Skrin could not identify.** They were absent from Home and
 *    listed only halfway down Settings, so a library with twenty refusals
 *    looked like a library missing twenty films. Refusing to guess is only
 *    fair if the refusals are in plain sight.
 *  - **Equipment that could do better** than the current settings let it —
 *    see `qualityNotice.ts`.
 *
 * And one that should never appear: TMDB refusing the key Skrin came with
 * (builtinKey.ts), which leaves new movies to Wikidata — no posters — until an
 * update or a key of the user's own.
 *
 * Each is a short line and one short explanation; the rest (which devices, what
 * an install does) is said where the press leads, before anything is done.
 *
 * Quiet on purpose (notice-1, notice-3): one line under a thin rule however
 * many wait, an orange dot each, in the flow of the page and reached with one
 * press of Down from the hero — never a dialog in front of what you came for.
 * A startup notice with three or more buttons has a line of its own.
 */
import { useEffect, useState } from 'react';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { useCapabilities } from '../capabilities';
import { listWorthALook } from '../library/worthALook';
import FocusGroup, { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import FocusButton from './FocusButton';
import Dialog from './Dialog';
import { FfmpegInstallButton, FfmpegInstallStatus } from './FfmpegInstall';
import { FFMPEG_INSTALL_WORDS, ffmpegInstalled, useFfmpegInstall } from './ffmpegInstallState';
import { count } from './format';
import { upgradeNoticeWords, type Upgrade } from './qualityNotice';
import type { ScanTrouble } from './scanTrouble';

/** The startup scan notice's OK, so OK by remote can tell it was pressed there. */
export const SCAN_OK_KEY = 'notice-scan-ok';
export const SCAN_IGNORE_KEY = 'notice-scan-ignore';
export const SCAN_REMOVE_KEY = 'notice-scan-remove';
export const SCAN_SHOW_FILE_KEY = 'notice-scan-show-file';

interface Props {
  /** The startup scan's problems, in words (scanTrouble.ts); null when none. */
  scanTrouble: ScanTrouble | null;
  onDismissScanTrouble: () => void;
  /** The scan's emptied-folder line (GitHub #33): not again for those folders. */
  onIgnoreEmptied: () => void;
  /** …or the videos the library held there taken out. */
  onRemoveEmptied: () => void;
  reviewCount: number;
  onReview: () => void;
  keyRejected: boolean;
  onAddKey: () => void;
  upgrades: Upgrade[];
  /** Add each device to its "only these" list. */
  onApply: () => void;
  /** Open Settings → Picture & sound, for questions never answered. */
  onChoose: () => void;
  onDismiss: () => void;
  ffmpegMissing: boolean;
  /** Settings' ffmpeg section, where it cannot be installed from Home. */
  onFfmpeg: () => void;
  onDismissFfmpeg: () => void;
}

/**
 * What the review notice says. Worth a look counts in the number but is not
 * unidentified: those files are matched and on Home, only a second look is
 * asked for. Say each for what it is.
 */
export function reviewNoticeWords(total: number, worth: number): { head: string; tail: string } {
  const w = Math.min(Math.max(worth, 0), total);
  const unidentified = total - w;
  if (unidentified === 0) {
    return {
      head: `${count(w, 'match', 'matches')} worth a second look`,
      tail: 'Made by Skrin before an update, and on Home as matched.',
    };
  }
  const more = w === 0 ? '' : ` ${count(w, 'other match', 'other matches')} worth a second look.`;
  return {
    head: `${count(unidentified, 'video')} could not be identified`,
    tail: `Not on Home until you pick ${unidentified === 1 ? 'its title' : 'their titles'}.${more}`,
  };
}

export default function HomeNotices({
  scanTrouble,
  onDismissScanTrouble,
  onIgnoreEmptied,
  onRemoveEmptied,
  reviewCount,
  onReview,
  keyRejected,
  onAddKey,
  upgrades,
  onApply,
  onChoose,
  onDismiss,
  ffmpegMissing,
  onFfmpeg,
  onDismissFfmpeg,
}: Props) {
  // How many of the count are Worth a look: matched, and on Home.
  const [worth, setWorth] = useState(0);
  useEffect(() => {
    let live = true;
    if (reviewCount === 0) return;
    listWorthALook()
      .then((l) => live && setWorth(l.length))
      .catch(() => live && setWorth(0));
    return () => {
      live = false;
    };
  }, [reviewCount]);
  const words = reviewNoticeWords(reviewCount, reviewCount === 0 ? 0 : worth);
  const empty =
    !scanTrouble && reviewCount === 0 && upgrades.length === 0 && !keyRejected && !ffmpegMissing;
  // Not a place to move to while empty — see ContinueRail.tsx.
  // Windows installs ffmpeg from the notice itself (FfmpegInstall.tsx).
  const can = useCapabilities();
  const installs = Boolean(can?.installs_ffmpeg);
  const opensFolders = Boolean(can?.opens_folders);
  // Install asks first: what is downloaded, and from where, is read before the
  // press that does it.
  const [asking, setAsking] = useState(false);
  const { report } = useFfmpegInstall();
  const installed = report !== null && ffmpegInstalled(report);
  const installWindow = asking && (
    <Dialog
      title="Install ffmpeg?"
      size="medium"
      current="notice-ffmpeg-install"
      onClose={() => setAsking(false)}
      foot={
        <FocusGroup kind="row" className="settings-row">
          {!installed && <FfmpegInstallButton focusKey="notice-ffmpeg-install" />}
          <FocusButton className="btn-secondary" onSelect={() => setAsking(false)}>
            Close
          </FocusButton>
        </FocusGroup>
      }
    >
      <p>ffmpeg is a free program. {FFMPEG_INSTALL_WORDS}</p>
      <FfmpegInstallStatus />
    </Dialog>
  );
  // One row for all of them, and a line above it for a startup notice with
  // three buttons: Left and Right go through the buttons, Down from the hero
  // and Up from the rails come in and go out (NAV-MAP).
  const { ref, focusKey } = useNavGroup<HTMLElement>(
    { kind: 'column', disabled: empty },
    { focusable: !empty }
  );
  // Empty, still its element, unseen: the focus area measures it once, at
  // mount ("Component added without a node reference" otherwise). Same shape
  // as below, so React keeps the one element when there is something to show.
  if (empty) {
    return (
      <FocusProvider value={focusKey}>
        <section className="home-notices" ref={ref} style={{ display: 'none' }} />
        {installWindow}
      </FocusProvider>
    );
  }
  // Only additions to an "only these" list can be done here in a press; a
  // question never answered is answered where all three answers are.
  const onlyAdds = upgrades.every((u) => u.action === 'add');
  const equipment = upgradeNoticeWords(upgrades);

  // Three buttons or more do not fit beside the others' words.
  const ownLine = Boolean(scanTrouble?.emptied);
  const alongside =
    (scanTrouble !== null && !ownLine) ||
    keyRejected ||
    reviewCount > 0 ||
    upgrades.length > 0 ||
    ffmpegMissing;
  const scanNotice = scanTrouble && (
    <FocusGroup kind="row" className="home-notice home-notice-scan">
      <span className="home-notice-dot" aria-hidden="true" />
      <div className="home-notice-text">
        <strong>
                {scanTrouble.text}
                {scanTrouble.note && '. '}
              </strong>
        {scanTrouble.note && <span className="muted">{scanTrouble.note}</span>}
      </div>
      <div className="home-notice-actions">
        {/* A folder emptied where it held videos (GitHub #33): emptied on
                purpose, it can be left unsaid, or its videos taken out. */}
        {scanTrouble.emptied && (
          <>
            <FocusButton
              focusKey={SCAN_REMOVE_KEY}
              className="notice-pill"
              onSelect={onRemoveEmptied}
            >
              Remove these from the library
            </FocusButton>
            <FocusButton
              focusKey={SCAN_IGNORE_KEY}
              className="notice-pill"
              onSelect={onIgnoreEmptied}
            >
              Don’t show again
            </FocusButton>
          </>
        )}
        {/* A file whose details could not be read (owner, 2026-12-04): the
                first one, in its folder, where a folder can be opened. */}
        {scanTrouble.unreadable?.[0] && opensFolders && (
          <FocusButton
            focusKey={SCAN_SHOW_FILE_KEY}
            className="notice-pill"
            onSelect={() => {
              const path = scanTrouble.unreadable?.[0];
              if (path)
                void revealItemInDir(path).catch((e: unknown) => console.warn('show the file:', e));
            }}
          >
            Show the file
          </FocusButton>
        )}
        <FocusButton focusKey={SCAN_OK_KEY} className="notice-pill" onSelect={onDismissScanTrouble}>
          OK
        </FocusButton>
      </div>
    </FocusGroup>
  );

  return (
    <FocusProvider value={focusKey}>
      <section className="home-notices" ref={ref}>
        {/* The startup scan's line, here on Home rather than above the page,
            so a remote can put it away: OK, as the other notices are left
            (owner, 2026-10-11). */}
        {ownLine && scanNotice}
        {/* A row to the keys as to the eye: Left and Right go through every
            button on it. */}
        {alongside && (
          <FocusGroup kind="row" className="home-notice-line">
            {!ownLine && scanNotice}
            {keyRejected && (
              <FocusGroup kind="row" className="home-notice">
                <span className="home-notice-dot" aria-hidden="true" />
                <div className="home-notice-text">
                  <strong>TMDB no longer accepts the key Skrin came with.</strong>
                  <span className="muted">
                    New movies are identified through Wikidata, without posters, until an update or
                    a free key of your own.
                  </span>
                </div>
                <div className="home-notice-actions">
                  <FocusButton
                    focusKey="notice-tmdb-key"
                    className="notice-pill"
                    onSelect={onAddKey}
                  >
                    Add a key
                  </FocusButton>
                </div>
              </FocusGroup>
            )}

            {reviewCount > 0 && (
              <FocusGroup kind="row" className="home-notice">
                <span className="home-notice-dot" aria-hidden="true" />
                <div className="home-notice-text">
                  <strong>{words.head}</strong>
                  <span className="muted">{words.tail}</span>
                </div>
                {/* Stable keys on these, so Back from the review queue lands on
                Review again — docs/GOTCHAS.md, "Back can only return to a
                control with a stable key". */}
                <div className="home-notice-actions">
                  <FocusButton focusKey="notice-review" className="notice-pill" onSelect={onReview}>
                    Review
                  </FocusButton>
                </div>
              </FocusGroup>
            )}

            {upgrades.length > 0 && (
              <FocusGroup kind="row" className="home-notice">
                <span className="home-notice-dot" aria-hidden="true" />
                <div className="home-notice-text">
                  <strong>{equipment.head}</strong>
                  <span className="muted">{equipment.tail}</span>
                </div>
                <div className="home-notice-actions">
                  <FocusButton
                    focusKey="notice-apply"
                    className="notice-pill"
                    onSelect={onlyAdds ? onApply : onChoose}
                  >
                    {onlyAdds ? 'Use it too' : 'Choose'}
                  </FocusButton>
                  <FocusButton focusKey="notice-dismiss" className="notice-no" onSelect={onDismiss}>
                    Not now
                  </FocusButton>
                </div>
              </FocusGroup>
            )}

            {ffmpegMissing && (
              <FocusGroup kind="row" className="home-notice">
                <span className="home-notice-dot" aria-hidden="true" />
                <div className="home-notice-text">
                  <strong>ffmpeg is missing</strong>
                  <span className="muted">No file details, no intros found</span>
                </div>
                <div className="home-notice-actions">
                  <FocusButton
                    focusKey="notice-ffmpeg"
                    className="notice-pill"
                    onSelect={installs ? () => setAsking(true) : onFfmpeg}
                  >
                    {installs ? 'Install' : 'How to add it'}
                  </FocusButton>
                  <FocusButton
                    focusKey="notice-ffmpeg-dismiss"
                    className="notice-no"
                    onSelect={onDismissFfmpeg}
                  >
                    Not now
                  </FocusButton>
                </div>
              </FocusGroup>
            )}
          </FocusGroup>
        )}
        {installWindow}
      </section>
    </FocusProvider>
  );
}
