/**
 * Settings → Picture & sound → Sound: how the film's sound leaves the PC.
 *
 * Every control here describes the equipment, not a taste (CONTRIBUTING.md → "Settings
 * describe the hardware, never taste"): whether the receiver should get the
 * sound directly, which device is the receiver, and — only as an override of
 * what the equipment check found — which formats it takes. Each format
 * defaults to Auto, the detected answer, so the common case is one switch.
 *
 * Straight to the receiver applies to every device that takes a film's
 * formats untouched, only the devices listed, or none (`devicePolicy.ts`).
 *
 * The rules themselves are in `player/audioOutput.ts`; this only reads and
 * writes the settings it reads, and says in words what they will do with the
 * device that is actually connected. Which formats and how many channels a
 * receiver takes, where it reports them wrong, is corrected per device in
 * Your equipment (CorrectFacts.tsx); the summary here reads them again when
 * one changes.
 */
import { userError } from './errors';
import { useCallback, useEffect, useState } from 'react';
import ChoiceRow, { SetRow } from './ChoiceRow';
import FocusButton from './FocusButton';
import DeviceChoice from './DeviceChoice';
import { soundOptions } from './deviceOptions';
import { savePolicy, type DevicePolicy } from '../player/devicePolicy';
import { setSetting } from '../metadata/api';
import {
  DIALOGUE_KEY,
  LEVELLING_KEY,
  LEVELLINGS,
  readDefaultLevel,
  type Levelling,
  type SoundLevel,
} from '../player/soundLevel';
import { getEquipment, type AudioDevice, type Equipment } from '../player/equipment';
import {
  AUDIO_DEVICE_KEY,
  AUDIO_DIRECT_KEY,
  goesDirect,
  migrateAudioCorrections,
  planAudio,
  readAudioSettings,
  soundDeviceNow,
  targetDevice,
  type SoundDevice,
  type AudioSettings,
} from '../player/audioOutput';
import { CORRECTIONS_EVENT } from '../player/corrections';
import {
  DELAY_STEP_MS,
  delayLabel,
  describeDelay,
  readDelay,
  saveDelay,
} from '../player/audioDelay';


function formatLabel(device: AudioDevice | null, codec: string): string {
  return device?.bitstream.find((b) => b.codec === codec)?.label ?? codec;
}

/** `system` is for the wording only: "through Windows", "through Linux". */
/**
 * Levelling and the dialogue lift, as every title starts (soundLevel.ts);
 * the player's Audio & subtitles panel changes them per title. For the room
 * and the ears listening — night, speech lost under the music — and never on
 * sound that goes to the receiver untouched.
 */
function LevelRows({ onError }: { onError: (message: string) => void }) {
  const [level, setLevel] = useState<SoundLevel | null>(null);
  useEffect(() => {
    void readDefaultLevel().then(setLevel);
  }, []);
  if (!level) return null;
  return (
    <>
      <ChoiceRow
        label="Even out the volume"
        choices={LEVELLINGS.map((l) => ({ value: l.id, label: l.label }))}
        value={level.levelling}
        onChange={(v) => {
          setLevel({ ...level, levelling: v as Levelling });
          void setSetting(LEVELLING_KEY, v).catch((e) => onError(userError(e)));
        }}
        note="Brings quiet scenes up and loud ones down, so the whisper and the explosion are closer: for late at night, or speech that gets lost."
        hint="Volume levelling. Only on sound Skrin decodes: a track sent to the receiver untouched is never changed."
        more="Each step evens out more. The player's Audio & subtitles panel changes it for one title."
      />
      <ChoiceRow
        label="Clearer speech"
        choices={[
          { value: 'off', label: 'Off' },
          { value: 'on', label: 'On' },
        ]}
        value={level.dialogue ? 'on' : 'off'}
        onChange={(v) => {
          setLevel({ ...level, dialogue: v === 'on' });
          void setSetting(DIALOGUE_KEY, v).catch((e) => onError(userError(e)));
        }}
        note="Raises the centre channel, where films put the speech, and lowers the others by as much: clearer voices, no louder overall."
        hint="Dialogue lift. For surround tracks (5.1, 7.1); stereo has no centre channel to lift. Not on sound sent to the receiver untouched."
      />
    </>
  );
}

/**
 * The sound delay kept for the device the sound will go to (audioDelay.ts),
 * read again whenever the chosen device changes.
 */
function SoundDelayRow({
  deviceId,
  onError,
}: {
  deviceId: string | null;
  onError: (message: string) => void;
}) {
  const [here, setHere] = useState<{ device: SoundDevice | null; ms: number } | null>(null);

  useEffect(() => {
    let live = true;
    void soundDeviceNow()
      .then(async (device) => ({ device, ms: await readDelay(device?.id ?? null) }))
      .then((next) => {
        if (live) setHere(next);
      })
      .catch((e) => console.warn('settings: sound delay not read', e));
    return () => {
      live = false;
    };
  }, [deviceId]);

  if (!here) return null;
  const change = (ms: number) => {
    void saveDelay(here.device?.id ?? null, ms)
      .then((kept) => setHere({ device: here.device, ms: kept }))
      .catch((e) => onError(userError(e)));
  };

  return (
    <SetRow
      label={`Sound delay${here.device ? ` for ${here.device.name}` : ''}`}
      title="Sound delay"
      note="A receiver or TV that works on the sound or the picture can put them out of step by the same amount on every film."
      hint={`${describeDelay(here.ms)}. Later if the sound comes before the lips, earlier if it comes after.`}
      more="Kept for each sound device, and also in the player's Audio and subtitles panel (Ctrl + and Ctrl − on a keyboard). This is the audio delay."
    >
      <FocusButton
        className="choice"
        label={`Sound ${DELAY_STEP_MS} ms earlier`}
        onSelect={() => change(here.ms - DELAY_STEP_MS)}
      >
        −
      </FocusButton>
      <span className="choice-value">{delayLabel(here.ms)}</span>
      <FocusButton
        className="choice"
        label={`Sound ${DELAY_STEP_MS} ms later`}
        onSelect={() => change(here.ms + DELAY_STEP_MS)}
      >
        +
      </FocusButton>
      {here.ms !== 0 && (
        <FocusButton className="choice" onSelect={() => change(0)}>
          Reset
        </FocusButton>
      )}
    </SetRow>
  );
}

export default function SoundSection({
  onError,
  system,
}: {
  onError: (message: string) => void;
  system: string;
}) {
  const [settings, setSettings] = useState<AudioSettings | null>(null);
  const [equipment, setEquipment] = useState<Equipment | null>(null);

  useEffect(() => {
    let live = true;
    const read = () =>
      void Promise.all([readAudioSettings(), getEquipment().catch(() => null)])
        .then(async ([s, e]) => [await migrateAudioCorrections(s, targetDevice(e, s.deviceId)), e] as const)
        .then(([s, e]) => {
          if (!live) return;
          setSettings(s);
          setEquipment(e);
        });
    read();
    // A correction in Your equipment changes what this section says.
    window.addEventListener(CORRECTIONS_EVENT, read);
    return () => {
      live = false;
      window.removeEventListener(CORRECTIONS_EVENT, read);
    };
  }, []);

  const save = useCallback(
    (key: string, value: string, next: AudioSettings) => {
      setSettings(next);
      void setSetting(key, value).catch((e) => onError(userError(e)));
    },
    [onError]
  );

  const saveDirect = useCallback(
    (direct: DevicePolicy, next: AudioSettings) => {
      setSettings(next);
      void savePolicy(AUDIO_DIRECT_KEY, direct).catch((e) => onError(userError(e)));
    },
    [onError]
  );

  if (!settings) return null;

  const connected = equipment?.audio.filter((a) => a.connected) ?? [];
  const device = targetDevice(equipment, settings.deviceId);
  const plan = planAudio(settings, device);
  const direct = goesDirect(settings, device);
  const takesLossless = device?.bitstream.some(
    (b) => (b.codec === 'truehd' || b.codec === 'dts-hd') && b.result === 'yes'
  );

  // The system's default, then each connected device by name. The empty
  // string is how "default" is stored.
  const deviceChoices = [
    { value: '', label: `${system} default` },
    ...connected.map((a) => ({ value: a.id, label: a.name })),
  ];
  // Windows has a mixer setting and spatial sound that stop mattering; on
  // Linux what stops mattering is the desktop's volume.
  const onWindows = system === 'Windows';
  // What the chosen device gets with these settings, in words.
  let deviceWords = '';
  if (device) {
    const sent = plan.channels.split(',')[0];
    if (direct) {
      deviceWords =
        plan.spdif.length > 0
          ? `${device.name} gets these untouched: ${plan.spdif
              .map((c) => formatLabel(device, c))
              .join(', ')}. Anything else is decoded and sent as ${sent} sound.`
          : `${device.name} takes no compressed formats, so everything is decoded and sent as ${sent} sound.`;
    } else {
      deviceWords = takesLossless
        ? `${device.name} can take the lossless formats untouched. Turn this on to use that.`
        : `Sound goes through ${system} to ${device.name}${
            device.mix_layout ? `, mixed to ${device.mix_layout}` : ''
          }.`;
      if (device.spatial_objects) {
        deviceWords +=
          " Windows spatial sound is on for this device. The receiver may show Atmos, but that is Windows re-wrapping decoded 7.1: a movie's own Atmos or DTS:X height sound is lost unless this is on.";
      }
    }
  }

  return (
    <section className="settings-section">
      <h2>Sound</h2>

      <DeviceChoice
        label="Original sound to the receiver"
        allLabel="Every device that can"
        chosenLabel="Chosen devices"
        policy={settings.direct}
        devices={soundOptions(equipment)}
        onChange={(direct) => saveDirect(direct, { ...settings, direct })}
        note={`Sends the video's own soundtrack to your receiver untouched, as a disc player does, including Dolby TrueHD, Atmos, DTS-HD and DTS:X.`}
        hint={`Off: sound goes through ${system} like any other program, which mixes it to ${system}'s speaker setup and loses Atmos and DTS:X height sound.`}
        more={`This is bitstreaming, or passthrough. ${
          onWindows
            ? "While it plays, other sounds from this PC are silent, and Windows' speaker and spatial sound settings make no difference."
            : `While it plays, other sounds from this PC are silent, and ${system}'s own volume makes no difference: use Skrin's.`
        } Every device that can means one that takes some of a film's formats untouched; speakers that take none keep working as usual. Chosen devices is for a PC that is not always at the same receiver.${
          settings.direct.policy !== 'off'
            ? ` Auto uses what each receiver told ${system} it can play. If one reports a format or its channels wrong, Your equipment → Correct a fact, under that receiver, says what it really takes, for that receiver only.`
            : ''
        }`}
        facts={device && <p className="choice-hint">{deviceWords}</p>}
      />

      <ChoiceRow
        label="Play sound on"
        choices={deviceChoices}
        value={settings.deviceId ?? ''}
        onChange={(v) => save(AUDIO_DEVICE_KEY, v, { ...settings, deviceId: v || null })}
        note={
          onWindows
            ? 'Windows default follows whatever Windows is set to. If a device chosen here is unplugged, Skrin uses the Windows default until it is back.'
            : `${system} default plays wherever ${system} plays; sent straight to the receiver, it is the one device that takes surround formats. If a device chosen here is unplugged, Skrin uses the ${system} default until it is back.`
        }
        hint="The sound device, or audio output."
      />

      <SoundDelayRow deviceId={settings.deviceId} onError={onError} />
      <LevelRows onError={onError} />
    </section>
  );
}
