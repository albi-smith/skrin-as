/**
 * Choosing the sound and subtitles on a title's page, before Play (round 15
 * B; PLAN "Choose sound and subtitles on the details page"). Only from what
 * the probe read in the file Play will start (badges.ts `MediaDetails`):
 * nothing read, nothing offered. A choice is stored where the player keeps
 * one made while watching (`TitlePrefs`, by language), so the file opens
 * with it as if chosen in the player (trackChoice.ts). Pure, so tested
 * without a page.
 */
import type { TitlePrefs } from '../player/api';
import type { Track } from '../player/engine';
import { trackInWords } from '../player/tracks';
import { speakersOf, type Speaker } from './factMarks';
import { chooseTracks, type LanguageDefaults } from '../player/trackChoice';
import { canonicalLang, languageBadge, languageName, sameLanguage } from '../player/language';
import type { MediaDetails } from './badges';

/** One language to choose: the code as the file spells it, and its name. */
export interface PickLang {
  code: string;
  name: string;
  badge: string;
}

/** A sound language, with the track of it that would be played, in words and drawn. */
export interface PickAudio extends PickLang {
  /** `Dolby Digital Plus, Atmos 5.1`; empty when the file says neither. */
  detail: string;
  /** Where its speakers stand, when the file says. */
  speakers: Speaker[] | null;
  /** Sound placed overhead (Atmos, DTS:X). */
  above: boolean;
}

export interface TrackPick {
  /** The file's sound languages; one alone is shown, with nothing to choose. */
  audio: PickAudio[];
  /** The file's subtitle languages (full ones, not only forced); empty when none. */
  subs: PickLang[];
  /** The sound language the file will open with, or null when it cannot be told. */
  audioNow: string | null;
  /** `'off'`, a subtitle language, or null when it cannot be told. */
  subNow: string | null;
  /** A choice for this title is stored (made here or while watching). */
  chosen: boolean;
}

function langs(codes: (string | null)[]): PickLang[] {
  const out: PickLang[] = [];
  for (const code of codes) {
    if (!code || !canonicalLang(code) || out.some((l) => sameLanguage(l.code, code))) continue;
    out.push({ code, name: languageName(code) ?? code, badge: languageBadge(code) ?? code });
  }
  return out;
}

/** The viewer's own languages first (Settings), then the rest by name. */
export function ownFirst<T extends PickLang>(langs: T[], defaults: LanguageDefaults): T[] {
  const own = [defaults.subs.split(':')[1], defaults.audio === 'original' ? undefined : defaults.audio];
  const at = (l: T) => {
    const i = own.findIndex((code) => code && sameLanguage(l.code, code));
    return i < 0 ? own.length : i;
  };
  return [...langs].sort((a, b) => at(a) - at(b) || a.name.localeCompare(b.name));
}

/** The track of a sound language that would be played, as if it were chosen. */
export function audioOfLanguage(
  details: MediaDetails,
  code: string,
  defaults: LanguageDefaults
): { track: Track; index: number } | null {
  const tracks = probeTracks(details);
  const { aid } = chooseTracks(
    tracks,
    { audio_lang: code, sub_lang: null, sub_enabled: false, sub2_lang: null, chosen: true },
    defaults
  );
  const track = tracks.find((t) => t.type === 'audio' && t.id === aid);
  return track && sameLanguage(track.lang, code) ? { track, index: track.id - 1 } : null;
}

/** `5.1, Dolby Digital Plus` the other way round: the format, then the channels. */
export const formatFirst = (detail: string) => detail.split(', ').reverse().join(', ');

function pickAudio(details: MediaDetails, lang: PickLang, defaults: LanguageDefaults): PickAudio {
  const found = audioOfLanguage(details, lang.code, defaults);
  if (!found) return { ...lang, detail: '', speakers: null, above: false };
  const words = trackInWords(found.track);
  const file = details.audio[found.index];
  return {
    ...lang,
    name: words.name.startsWith(lang.name) ? words.name : lang.name,
    detail: formatFirst(words.detail),
    speakers: speakersOf(file.layout),
    above: /Atmos|DTS:X/.test(file.profile ?? ''),
  };
}

/**
 * The probe's tracks in the player's shape, numbered as mpv numbers them
 * (from 1, per kind, in file order). The audio mpv starts on is the one the
 * file marks default, else the first — what chooseTracks reads as the file's
 * own choice.
 */
export function probeTracks(details: MediaDetails): Track[] {
  const own = Math.max(0, details.audio.findIndex((a) => a.default));
  return [
    ...details.audio.map(
      (a, i): Track => ({
        id: i + 1,
        type: 'audio',
        lang: a.language ?? undefined,
        title: a.title ?? undefined,
        codec: a.codec,
        selected: i === own,
        forced: false,
        external: false,
        default: a.default,
        channels: a.channels ?? undefined,
        profile: a.profile ?? undefined,
      })
    ),
    ...details.subtitles.map(
      (s, i): Track => ({
        id: i + 1,
        type: 'sub',
        lang: s.language ?? undefined,
        title: s.title ?? undefined,
        codec: s.codec,
        selected: false,
        forced: s.forced,
        external: false,
        default: s.default,
      })
    ),
  ];
}

/** What can be chosen on the page, and what the file opens with now. */
export function trackPick(
  details: MediaDetails | null,
  prefs: TitlePrefs | null,
  defaults: LanguageDefaults,
  original?: string | null
): TrackPick | null {
  if (!details) return null;
  const audio = ownFirst(
    langs(details.audio.map((a) => a.language)).map((l) => pickAudio(details, l, defaults)),
    defaults
  );
  const subs = ownFirst(
    langs(details.subtitles.filter((s) => !s.forced).map((s) => s.language)),
    defaults
  );
  if (audio.length < 2 && subs.length === 0) return null;
  const known = (code: string | null | undefined, among: PickLang[]) =>
    among.find((l) => sameLanguage(l.code, code ?? null))?.code ?? null;

  if (prefs?.chosen) {
    return {
      audio,
      subs,
      audioNow: known(prefs.audio_lang, audio),
      subNow: prefs.sub_enabled ? known(prefs.sub_lang, subs) : 'off',
      chosen: true,
    };
  }
  // Nothing stored: what the defaults in Settings pick from these tracks.
  // Subtitles beside the file are not read here, so a choice the file's
  // tracks alone do not settle is not marked (never a guess).
  const tracks = probeTracks(details);
  const pick = chooseTracks(tracks, null, defaults, original);
  const audioTrack =
    tracks.find((t) => t.type === 'audio' && t.id === pick.aid) ??
    tracks.find((t) => t.type === 'audio' && t.selected);
  const subTrack = tracks.find((t) => t.type === 'sub' && t.id === pick.sid);
  // Forced lines alone are subtitles off: off has never meant missing them.
  const subNow =
    pick.subVisible === false
      ? 'off'
      : pick.subVisible === true
        ? subTrack?.forced
          ? 'off'
          : known(subTrack?.lang, subs)
        : null;
  return {
    audio,
    subs,
    audioNow: known(audioTrack?.lang, audio),
    subNow,
    chosen: false,
  };
}

/**
 * The prefs to store for a choice made on the page. The other half keeps
 * what is stored, or — nothing stored yet — what the file opens with now,
 * as the player's second-subtitles choice does (useTracks.ts).
 */
export function pickedPrefs(
  pick: TrackPick,
  prefs: TitlePrefs | null,
  choice: { audio: string } | { sub: string }
): TitlePrefs {
  const base: TitlePrefs = prefs?.chosen
    ? prefs
    : {
        audio_lang: pick.audioNow,
        sub_lang: pick.subNow && pick.subNow !== 'off' ? pick.subNow : null,
        sub_enabled: pick.subNow !== 'off',
      };
  const next: TitlePrefs =
    'audio' in choice
      ? { ...base, audio_lang: choice.audio }
      : choice.sub === 'off'
        ? { ...base, sub_enabled: false }
        : { ...base, sub_lang: choice.sub, sub_enabled: true };
  return {
    audio_lang: next.audio_lang,
    sub_lang: next.sub_lang,
    sub_enabled: next.sub_enabled,
    sub2_lang: prefs?.sub2_lang ?? null,
  };
}

/** The button's words: the sound and the subtitles the file opens with. */
export function pickWords(pick: TrackPick): string {
  const name = (code: string | null, among: PickLang[]) =>
    among.find((l) => l.code === code)?.badge ?? null;
  const audio = pick.audio.length > 1 ? name(pick.audioNow, pick.audio) : null;
  const sub = pick.subNow === 'off' ? 'Off' : name(pick.subNow, pick.subs);
  const parts = [audio && `Audio ${audio}`, pick.subs.length > 0 && sub && `Subtitles ${sub}`].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'Audio & subtitles';
}

/** The same in as few words as fit under a button: `Korean, no subtitles`. */
export function pickShort(pick: TrackPick): string {
  // Only where there is a choice of sound is it worth saying which.
  const language = pick.audio.length > 1 ? pick.audio.find((l) => l.code === pick.audioNow) : null;
  const audio = language ? languageName(language.code) : null;
  const sub = pick.subs.find((l) => l.code === pick.subNow)?.name ?? null;
  const subs = pick.subs.length === 0 ? null : pick.subNow === 'off' ? 'no subtitles' : sub && `${sub} subtitles`;
  const words = [audio, subs].filter(Boolean).join(', ');
  return words ? words[0].toUpperCase() + words.slice(1) : 'Audio & subtitles';
}
