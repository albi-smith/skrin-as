/**
 * Settings for subtitles found online, and for forced subtitles.
 *
 * - `ForcedSubtitleRows`, in Language & subtitles: whether forced subtitles show with
 *   subtitles off (on by default), and whether Skrin fetches them from
 *   OpenSubtitles for a file with none (off by default) — decided 2026-09-30.
 * - `SubtitleStyleRows`, in Language & subtitles: how big subtitles are drawn
 *   and a dark box behind them, for the screen Skrin is on (subtitleStyle.ts);
 *   the player's subtitle panel has the same two.
 * - `OpenSubtitlesSection`, under them: an optional OpenSubtitles account,
 *   for 20 downloads a day instead of 5. OpenSubtitles has no phone approval,
 *   so this is the one place Skrin asks for a password; it is kept encrypted
 *   to the Windows user (opensubtitles.rs), so Skrin can sign in again when
 *   the day's sign-in runs out.
 */
import { useCallback, useEffect, useState } from 'react';
import ChoiceRow, { SetRow } from './ChoiceRow';
import ConfirmButton from './ConfirmButton';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import FocusInput from './FocusInput';
import { userError } from './errors';
import { useClaim } from './focusStore';
import { getSetting, setSetting } from '../metadata/api';
import { useCapabilities } from '../capabilities';
import { DESCRIPTION_KEY, FORCED_KEY, SDH_KEY } from '../player/trackChoice';
import { screenHere } from '../player/displaySwitch';
import {
  readSubStyle,
  saveSubStyle,
  SUB_SIZES,
  type SubSize,
  type SubStyle,
} from '../player/subtitleStyle';
import {
  AUTO_FORCED_KEY,
  signInOpenSubtitles,
  signOutOpenSubtitles,
  subtitleStatus,
  type SubtitleStatus,
} from '../player/onlineSubtitles';

/** A quiet picture of our own behind the made-up line: sky, hills, water. */
function Landscape() {
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="sub-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6f87a6" />
          <stop offset="1" stopColor="#e6cfae" />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#sub-sky)" />
      <circle cx="232" cy="74" r="15" fill="#f8e9c8" />
      <path d="M0 116 58 78l42 28 46-44 62 52 40-22 72 30v78H0z" fill="#8a7f86" />
      <path d="M0 138c52-24 92-26 140-6 60 24 118-20 180-6v74H0z" fill="#5c5b55" />
      <path d="M0 162c70-20 150 10 210 0s84-10 110-4v42H0z" fill="#3c3f38" />
    </svg>
  );
}

/**
 * Subtitle size and the box behind them, for the screen this window is on.
 * Readability — the distance to the screen and the eyes watching — never a
 * look to pick (HISTORY, round 5). Media3 draws Android's captions itself:
 * there the box only, for the device's one screen.
 */
export function SubtitleStyleRows({ onError }: { onError: (message: string) => void }) {
  const caps = useCapabilities();
  const [screen, setScreen] = useState<{ id: string | null; name: string | null } | null>(null);
  const [style, setStyle] = useState<SubStyle | null>(null);
  const desktop = caps?.engine !== 'media3';

  useEffect(() => {
    if (!caps) return;
    void (async () => {
      const here = desktop ? await screenHere() : { id: null, name: null };
      setScreen(here);
      setStyle(await readSubStyle(here.id));
    })();
  }, [caps, desktop]);

  if (!style || !screen) return null;
  const change = (next: SubStyle) => {
    setStyle(next);
    void saveSubStyle(screen.id, next).catch((e) => onError(userError(e)));
  };
  const where = screen.name ? `on ${screen.name}` : 'on this screen';
  // A made-up line drawn as these settings would draw it.
  const scale = SUB_SIZES.find((x) => x.id === style.size)?.scale ?? 1;
  const sample = (
    <div className="sub-sample" aria-hidden="true">
      <Landscape />
      <span
        className={`${style.box ? 'boxed' : ''} ${style.outline} ${style.shadow ? 'shadow' : ''} ${style.colour}`}
        style={{ fontSize: `${scale * 1.125}rem` }}
      >
        The ferry leaves at seven.
      </span>
    </div>
  );
  const box = (
    <ChoiceRow
      label="Dark box behind subtitles"
      facts={desktop ? sample : undefined}
      choices={[
        { value: 'off', label: 'Off' },
        { value: 'on', label: 'On' },
      ]}
      value={style.box ? 'on' : 'off'}
      onChange={(v) => change({ ...style, box: v === 'on' })}
      note="A dark box behind each line, so white text stays readable on a bright picture. Also for forced subtitles and those from OpenSubtitles."
      hint={
        desktop
          ? 'Text subtitles only: picture subtitles carry their own background, and subtitles with their own styling keep it.'
          : 'Text subtitles only: picture subtitles carry their own background.'
      }
    />
  );
  if (!desktop) {
    return (
      <>
        {box}
        <p className="settings-hint">Subtitle size, colour, outline and shadow are on computers only for now.</p>
      </>
    );
  }
  return (
    <>
      <ChoiceRow
        label="Subtitle size"
        choices={SUB_SIZES.map((s) => ({ value: s.id, label: s.label }))}
        value={style.size}
        onChange={(v) => change({ ...style, size: v as SubSize })}
        facts={sample}
        note={`How big subtitles are drawn ${where}, for the distance you sit from it and the eyes watching.`}
        more="Each screen keeps its own; the player's Audio & subtitles panel changes it too."
        hint="Picture subtitles (Blu-ray, DVD) are drawn pictures: they only change size. Subtitles with their own styling keep their look."
      />
      {box}
      {/* Readability, a written exception (CONTRIBUTING; round 14 D5, #38):
          for eyes and distance, never a look. No font, on purpose. */}
      <ChoiceRow
        label="Subtitle colour"
        facts={sample}
        choices={[
          { value: 'white', label: 'White' },
          { value: 'yellow', label: 'Yellow' },
        ]}
        value={style.colour}
        onChange={(v) => change({ ...style, colour: v })}
        note="Yellow stands out on a bright or white picture, and is easier for some eyes."
        hint="Text subtitles only. Subtitles with their own styling keep their colours; picture subtitles are drawn pictures."
      />
      <ChoiceRow
        label="Outline round the letters"
        facts={sample}
        choices={[
          { value: 'normal', label: 'Normal' },
          { value: 'strong', label: 'Strong' },
        ]}
        value={style.outline}
        onChange={(v) => change({ ...style, outline: v })}
        note="A thicker dark edge round each letter, so it reads on any picture without a box."
      />
      <ChoiceRow
        label="Shadow behind the letters"
        facts={sample}
        choices={[
          { value: 'off', label: 'Off' },
          { value: 'on', label: 'On' },
        ]}
        value={style.shadow ? 'on' : 'off'}
        onChange={(v) => change({ ...style, shadow: v === 'on' })}
        note="A soft shadow under the letters, for a little more depth on a busy picture."
        hint="There is no choice of font on purpose: a font without your language's letters would draw empty boxes, with nothing to say why."
      />
    </>
  );
}

/**
 * Audio description and subtitles for the deaf and hard of hearing: needs of
 * the person watching, applied to every title as the languages are
 * (trackChoice.ts). Off by default — the plain track, as before.
 */
export function AccessibleTrackRows({ onError }: { onError: (message: string) => void }) {
  const [description, setDescription] = useState<boolean | null>(null);
  const [sdh, setSdh] = useState(false);

  useEffect(() => {
    void (async () => {
      setSdh((await getSetting(SDH_KEY).catch(() => null)) === 'on');
      setDescription((await getSetting(DESCRIPTION_KEY).catch(() => null)) === 'on');
    })();
  }, []);

  if (description === null) return null;
  const save = (key: string, on: boolean) =>
    void setSetting(key, on ? 'on' : 'off').catch((e) => onError(userError(e)));
  return (
    <>
      <ChoiceRow
        label="Audio description"
        choices={[
          { value: 'off', label: 'Off' },
          { value: 'on', label: 'When the file has it' },
        ]}
        value={description ? 'on' : 'off'}
        onChange={(v) => {
          setDescription(v === 'on');
          save(DESCRIPTION_KEY, v === 'on');
        }}
        note="A narrator saying what happens on screen, for people who cannot see it."
        hint="Off leaves it out even where a file opens with it."
        more="Chosen in the audio language you watch in, where the file has such a track: marked as one, or named Audio Description. A choice made in the player is kept for that title."
      />
      <ChoiceRow
        label="For the deaf and hard of hearing"
        choices={[
          { value: 'off', label: 'Plain ones first' },
          { value: 'on', label: 'These first' },
        ]}
        value={sdh ? 'on' : 'off'}
        onChange={(v) => {
          setSdh(v === 'on');
          save(SDH_KEY, v === 'on');
        }}
        note="Subtitles that also say who is speaking and what can be heard — [door slams], music. Where a file has both kinds in your language, these are chosen first."
        hint="Known as SDH or CC, marked so by the file or in its name."
      />
    </>
  );
}

export function ForcedSubtitleRows({ onError }: { onError: (message: string) => void }) {
  const [show, setShow] = useState<boolean | null>(null);
  const [fetch, setFetch] = useState(false);
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    void (async () => {
      setShow((await getSetting(FORCED_KEY).catch(() => null)) !== 'off');
      setFetch((await getSetting(AUTO_FORCED_KEY).catch(() => null)) === 'on');
      setAvailable((await subtitleStatus().catch(() => null))?.available ?? false);
    })();
  }, []);

  if (show === null) return null;
  return (
    <>
      <ChoiceRow
        label="Forced subtitles"
        choices={[
          { value: 'off', label: 'Off' },
          { value: 'on', label: 'Show them' },
        ]}
        value={show ? 'on' : 'off'}
        onChange={(v) => {
          setShow(v === 'on');
          void setSetting(FORCED_KEY, v).catch((e) => onError(userError(e)));
        }}
        note="The few lines for what is said in another language: an alien, a phone call abroad. Shown even with subtitles off, as on a disc."
        hint="When the file has a forced track. Full subtitles, when they are on, cover those lines anyway."
      />
      {available && (
        <ChoiceRow
          label="Find forced subtitles online"
          choices={[
            { value: 'off', label: 'Off' },
            { value: 'on', label: 'On' },
          ]}
          value={fetch ? 'on' : 'off'}
          onChange={(v) => {
            setFetch(v === 'on');
            void setSetting(AUTO_FORCED_KEY, v).catch((e) => onError(userError(e)));
          }}
          note="As a video starts with no forced subtitles in the file, Skrin asks OpenSubtitles for them."
          hint="Each one found uses one of the day's downloads: 5 without an account, 20 with one."
          more="A file is asked about once; what is found is kept. Most films have no forced parts, and those cost nothing."
        />
      )}
    </>
  );
}

const SIGN_OUT_KEY = 'opensubtitles-sign-out';
const SIGN_IN_KEY = 'opensubtitles-sign-in';
const USERNAME_KEY = 'opensubtitles-username';


export function OpenSubtitlesSection() {
  const can = useCapabilities();
  const [status, setStatus] = useState<SubtitleStatus | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The form is asked for: most people never sign in.
  const [open, setOpen] = useState(false);

  const refresh = useCallback(() => {
    subtitleStatus()
      .then(setStatus)
      .catch((e: unknown) => setError(userError(e)));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const signIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInOpenSubtitles(username, password);
      setPassword('');
      refresh();
    } catch (e) {
      setError(userError(e));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    try {
      await signOutOpenSubtitles();
      refresh();
    } catch (e) {
      setError(userError(e));
    } finally {
      setBusy(false);
    }
  };

  // The form and the Sign out button replace each other under the focus
  // ring; focus follows to whichever is there now.
  const signedIn = Boolean(status?.available && status.user);
  useClaim(SIGN_OUT_KEY, signedIn);
  useClaim(SIGN_IN_KEY, Boolean(status?.available) && !signedIn);
  useClaim(USERNAME_KEY, open && !signedIn);

  if (!status) return null;
  const left =
    status.remaining !== null
      ? `${status.remaining} download${status.remaining === 1 ? '' : 's'} left today`
      : null;
  const sub = !status.available
    ? 'This copy of Skrin was built without an OpenSubtitles app key, so it cannot search.'
    : status.user
      ? `Signed in as ${status.user}.${left ? ` ${left}.` : ''}`
      : `Without an account: ${left ?? '5 downloads a day'}. With a free one, 20 a day.`;

  const row = (
    <SetRow
      label="OpenSubtitles"
      sub={sub}
      note="Where Find subtitles online in the player looks, and where forced subtitles come from when Skrin is set to find them."
      hint={
        <>
          {/* Windows encrypts it to the user (DPAPI); elsewhere it sits in Skrin's
              data folder, which only the user's account can open (util.rs →
              keep_private). Said as it is (CLAUDE.md → OpenSubtitles). */}
          {can?.system === 'Windows' || !can
            ? 'Skrin keeps the password encrypted to your Windows user'
            : 'Skrin keeps the password in its own data folder, which only your account can open,'}{' '}
          and sends it only to OpenSubtitles, to sign in again each day.
        </>
      }
      more="OpenSubtitles has no way to approve Skrin from a phone, so the password is typed here."
      // Attribution they ask for.
      facts={<p className="choice-hint">Subtitles from OpenSubtitles.com.</p>}
      below={
        status.available &&
        !status.user &&
        (open || error) && (
          <>
            {error && <p className="settings-warn">{error}</p>}
            <label className="settings-field">
              <span>OpenSubtitles username</span>
              <FocusInput
                focusKey={USERNAME_KEY}
                className="settings-input"
                value={username}
                onChange={setUsername}
                placeholder="The username, not the email address"
              />
            </label>
            <label className="settings-field">
              <span>Password</span>
              {/* Masked: this screen is often on a TV in a room with people. */}
              <FocusInput
                className="settings-input"
                value={password}
                onChange={setPassword}
                type="password"
                placeholder="Your OpenSubtitles password"
              />
            </label>
            <FocusGroup kind="row" className="settings-row">
              <FocusButton
                className="btn-primary"
                onSelect={() => void signIn()}
                disabled={busy || !username.trim() || !password}
              >
                Sign in
              </FocusButton>
            </FocusGroup>
          </>
        )
      }
    >
      {status.available && status.user && (
        <ConfirmButton
          className="btn-secondary"
          confirmLabel="Sign out of OpenSubtitles"
          onConfirm={() => void signOut()}
          disabled={busy}
          focusKey={SIGN_OUT_KEY}
        >
          Sign out
        </ConfirmButton>
      )}
      {status.available && !status.user && (
        <FocusButton
          className="btn-secondary"
          focusKey={SIGN_IN_KEY}
          onSelect={() => setOpen((o) => !o)}
        >
          {open ? 'Not now' : 'Sign in…'}
        </FocusButton>
      )}
    </SetRow>
  );
  return row;
}
