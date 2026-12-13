/**
 * Settings → Picture & sound → Screen: whether Skrin may change the screen's mode to suit a
 * video. Each switch describes the equipment (can this TV show 24 Hz, does it
 * or a video processor upscale better than Skrin, does it want HDR switched),
 * not a taste. The rules are `player/displayMode.ts`; the timing, including
 * "only in fullscreen", is `player/displaySwitch.ts`.
 *
 * The words must match those rules exactly, because they are what someone
 * reads to decide whether to switch this on: any frame rate, not only film's;
 * only modes the screen itself offers; never a lower resolution for a better
 * rate.
 *
 * Refresh matching and HDR each apply to every screen, only the screens
 * listed, or none (`devicePolicy.ts`) — for a PC that is not always at the
 * same screen.
 */
import { useCallback, useEffect, useState } from 'react';
import { setSetting } from '../metadata/api';
import { savePolicy, type DevicePolicy } from '../player/devicePolicy';
import { userError } from './errors';
import ChoiceRow from './ChoiceRow';
import DeviceChoice from './DeviceChoice';
import { hdrOptions, refreshOptions } from './deviceOptions';
import { getEquipment, type Equipment } from '../player/equipment';
import type { ResolutionMode } from '../player/displayMode';
import { getSetting } from '../metadata/api';
import {
  parseStereoSetting,
  screens3DRead,
  STEREO_OUTPUT_KEY,
  type StereoSetting,
} from '../player/stereoOutput';
import {
  readSwitchPolicies,
  SWITCH_HDR_KEY,
  SWITCH_REFRESH_KEY,
  SWITCH_RESOLUTION_KEY,
  type SwitchPolicies,
} from '../player/displaySwitch';

const STEREO_CHOICES: { value: StereoSetting; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'sbs', label: 'Side by side' },
  { value: 'tab', label: 'Top and bottom' },
];

const RESOLUTION_CHOICES: { value: ResolutionMode; label: string }[] = [
  { value: 'off', label: 'Keep it' },
  { value: 'auto', label: 'Auto' },
  { value: 'match', label: 'As the video' },
];

/** `system` is for the wording only: "switched off in Windows". */
export default function ScreenSection({
  onError,
  system,
  stereoOutput,
  inWindow,
}: {
  onError: (message: string) => void;
  system: string;
  /**
   * A video can play in a window here (Windows at a desk): then matching
   * waits for full screen, and the text says so (GitHub #42).
   */
  inWindow: boolean;
  /** 3D can be sent to a screen here (`stereo_output`, capabilities.ts). */
  stereoOutput: boolean;
}) {
  const [settings, setSettings] = useState<SwitchPolicies | null>(null);
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [stereo, setStereo] = useState<StereoSetting>('auto');

  useEffect(() => {
    let live = true;
    void readSwitchPolicies().then((s) => live && setSettings(s));
    void getSetting(STEREO_OUTPUT_KEY)
      .then((v) => live && setStereo(parseStereoSetting(v)))
      .catch(() => undefined);
    void getEquipment()
      .then((e) => live && setEquipment(e))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const save = useCallback(
    (key: string, value: string, next: SwitchPolicies) => {
      setSettings(next);
      void setSetting(key, value).catch((e) => onError(userError(e)));
    },
    [onError]
  );

  const savePolicyOf = useCallback(
    (key: string, p: DevicePolicy, next: SwitchPolicies) => {
      setSettings(next);
      void savePolicy(key, p).catch((e) => onError(userError(e)));
    },
    [onError]
  );

  if (!settings) return null;

  return (
    <section className="settings-section">
      <h2>Screen</h2>

      <DeviceChoice
        label="Match the screen to the video"
        allLabel="Every screen that can"
        chosenLabel="Chosen screens"
        policy={settings.refresh}
        devices={refreshOptions(equipment)}
        onChange={(refresh) => savePolicyOf(SWITCH_REFRESH_KEY, refresh, { ...settings, refresh })}
        note="Switches the screen to a refresh rate that fits the video's frame rate, so camera pans move smoothly instead of juddering."
        hint={`Only rates the screen offers count, and Skrin never lowers the resolution to get one. The screen goes black for a second or two while it switches, and the video waits.${
          inWindow
            ? ' In a window, this waits until the video goes full screen (F).'
            : ''
        }`}
        more={`23.976 Hz suits most movies, for example, and 50 Hz a show made for European TV. This is refresh rate matching. It only applies while a video plays fullscreen, and the screen is set back when it stops.${
          inWindow
            ? ' A new refresh rate changes the whole desktop, which is why a window waits; Start videos in full screen, under Playback, matches it as the video starts.'
            : ''
        }`}
      />

      <ChoiceRow
        label="Screen resolution"
        choices={RESOLUTION_CHOICES}
        value={settings.resolution}
        onChange={(v) => save(SWITCH_RESOLUTION_KEY, v, { ...settings, resolution: v })}
        note="Auto raises the resolution only when the desktop is set lower than both the video and the screen, such as a 4K movie on a 4K TV with the desktop at 1080p."
        hint="As the video is for a TV or video processor that should do the upscaling instead of Skrin."
        more="Never past the screen’s own resolution. As the video always uses the video's own resolution, for a video processor such as a madVR Envy. The screen goes black for a second or two while it switches, and again when the video stops."
      />

      <DeviceChoice
        label="Automatic HDR"
        allLabel="Every screen that can"
        chosenLabel="Chosen screens"
        policy={settings.hdr}
        devices={hdrOptions(equipment)}
        onChange={(hdr) => savePolicyOf(SWITCH_HDR_KEY, hdr, { ...settings, hdr })}
        note="Skrin turns HDR on when an HDR video plays in full screen, and puts the screen back afterwards."
        hint={`Off: HDR videos are shown in ordinary colours on a screen where ${system} has HDR switched off.`}
        more={`Chosen screens is for a PC that is not always at the same screen: a screen not on the list is left as it is.${
          inWindow
            ? ' While a video plays in a window, HDR waits until it goes full screen (F); Start videos in full screen, under Playback, turns it on as the video starts.'
            : ''
        }`}
      />

      {stereoOutput ? (
        <ChoiceRow
          label="3D"
          choices={STEREO_CHOICES}
          value={stereo}
          onChange={(v) => {
            setStereo(v);
            void setSetting(STEREO_OUTPUT_KEY, v).catch((e) => onError(userError(e)));
          }}
          note="Auto plays a 3D film in full HD 3D when the screen is in a frame-packing mode, 1920×2205 (or 1280×1470), and in 2D otherwise, the left eye."
          hint="Side by side and Top and bottom are for a screen set to show 3D that way. 3D is shown full screen only."
          more="Skrin never makes the frame-packing mode: it is made once in the graphics card's control panel as a custom resolution, or with CRU (Custom Resolution Utility); many projectors and TVs switch to 3D on it by themselves. A screen showing 3D side by side or top and bottom is a 3D TV or projector with that format chosen in its own menu, or a VR headset showing the desktop in 3D; each eye then has half the resolution."
          facts={
            equipment &&
            screens3DRead(equipment.displays.filter((d) => d.connected)).map((line) => (
              <p key={line} className="choice-hint">
                {line}
              </p>
            ))
          }
        />
      ) : (
        // Said, not offered: a choice that does nothing is worse than none.
        <div className="choice-row">
          <div className="choice-label">3D</div>
          <p className="set-sub">Not yet on {system}: 3D files play in 2D, the left eye.</p>
        </div>
      )}
    </section>
  );
}
