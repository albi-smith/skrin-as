/**
 * Handing a TV's report out to a phone while something is on the screen
 * (ReportFetch.tsx draws it, report/serve.rs hands it out).
 */
import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { rawError, userError } from './errors';
import { isBehindScreen } from '../library/playback';
import { qrSource } from '../metadata/tracking';
import { homeAddresses, serveReport, servingReport, stopServing, type Handing } from './report';

/** How long without a visit before the card says what may be wrong. */
const NOTHING_YET_MS = 60_000;
/** The screen is held a little past the ten minutes the report is handed out. */
const SCREEN_MS = 11 * 60_000;

export interface Fetching {
  /** `null` before the first answer; `none` when this device is on no network. */
  state: Handing['state'] | 'none' | 'failed' | null;
  title: string;
  lines: string[];
  url: string | null;
  qr: string | null;
  /** A new code, once the last one is over. */
  again: (() => void) | null;
}

function words(state: Fetching['state'], now: Handing | null, slow: boolean, error: string): string[] {
  if (now?.fetched) return ['You can close this. Until you do, the code still works, if the file has to be fetched again.'];
  switch (state) {
    case null:
      return ['One moment…'];
    case 'failed':
      return [error];
    case 'none':
      return ['This device is not on a home network, so a phone cannot reach it.'];
    case 'locked':
      return ['Three wrong codes were typed, so Skrin stopped handing the report out.'];
    case 'expired':
      return ['The code was open for ten minutes and has ended.'];
    case 'stopped':
      return ['Skrin was left, so the code has ended.'];
    case 'open':
      if (now?.visited) return ['The page is open on the other device. Save the report there.'];
      return [
        'Scan the code with a phone on the same network as this device, or type the address on a computer.',
        slow
          ? 'Nothing yet? The phone must be on the same Wi-Fi: not on mobile data, and not on a guest network.'
          : 'It works only while this is open, and goes nowhere but to the device that opens it.',
      ];
  }
}

export function useReportFetch(path: string): Fetching {
  const [round, setRound] = useState(0);
  const [now, setNow] = useState<Handing | null>(null);
  const [state, setState] = useState<Fetching['state']>(null);
  const [error, setError] = useState('');
  const [qr, setQr] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let over = false;
    let timer = 0;
    const hold = (on: boolean) =>
      void invoke('plugin:media3|hold_screen', { on, forMs: on ? SCREEN_MS : 0 }).catch(() => undefined);
    const show = (h: Handing | null) => {
      if (over || !h) return;
      setNow(h);
      setState(h.state);
      if (h.state !== 'open') {
        window.clearInterval(timer);
        hold(false);
      }
    };
    const look = () => {
      // Skrin left the screen: the promise is "only while this is open".
      if (isBehindScreen()) {
        window.clearInterval(timer);
        hold(false);
        setState('stopped');
        void stopServing().catch(() => undefined);
        return;
      }
      void servingReport().then(show).catch(() => undefined);
    };
    const late = window.setTimeout(() => setSlow(true), NOTHING_YET_MS);

    void homeAddresses()
      .then(async (addresses) => {
        // Closed meanwhile: nothing to start. Once asked for, the stop below comes after it.
        if (over) return;
        const h = await serveReport(path, addresses);
        if (over) return;
        if (!h) return setState('none');
        hold(true);
        timer = window.setInterval(look, 1000);
        show(h);
        const svg = await invoke<string | null>('link_qr', { url: h.url }).catch(() => null);
        if (!over) setQr(qrSource(svg));
      })
      .catch((e: unknown) => {
        if (over) return;
        console.error('the report could not be handed out:', rawError(e));
        setError(userError(e));
        setState('failed');
      });

    return () => {
      over = true;
      window.clearInterval(timer);
      window.clearTimeout(late);
      hold(false);
      void stopServing().catch(() => undefined);
    };
  }, [path, round]);

  const again = useCallback(() => {
    setNow(null);
    setQr(null);
    setSlow(false);
    setState(null);
    setRound((r) => r + 1);
  }, []);

  const ended = state === 'locked' || state === 'expired' || state === 'stopped';
  return {
    state,
    title: now?.fetched ? 'The report was fetched' : ended ? 'The code has ended' : 'Get the report on your phone',
    lines: words(state, now, slow, error),
    url: state === 'open' ? (now?.url ?? null) : null,
    qr,
    again: ended || state === 'none' || state === 'failed' ? again : null,
  };
}
