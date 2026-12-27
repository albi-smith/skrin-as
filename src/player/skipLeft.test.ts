/** A skip that has not landed when its film is left goes no further (engine.ts, `forgetSkip`). */
import { beforeEach, expect, it, vi } from 'vitest';

const { sent, player } = vi.hoisted(() => ({
  sent: [] as string[],
  player: { event: (_: { event: string }) => undefined as void },
}));
vi.mock('@tauri-apps/api/core', async (original) => ({
  ...(await original<object>()),
  invoke: async (name: string) =>
    name === 'disc_source' ? { disc: false, languages: {}, log_mark: 0, other_size: false } : null,
}));
vi.mock('tauri-plugin-libmpv-api', () => ({
  listenEvents: async (handle: (event: { event: string }) => void) => {
    player.event = handle;
    return () => undefined;
  },
  observeProperties: async () => () => undefined,
  command: async (name: string, args: unknown[] = []) => {
    sent.push([name, ...args].join(' '));
  },
  // The new film stands at its start.
  getProperty: async () => 0,
}));

vi.stubGlobal('window', globalThis);

import { onPlaybackEvent, openFile, skipTo, stopPlayback } from './engine';

/** Everything that was waiting has gone on. */
const settled = () => new Promise((done) => setTimeout(done, 20));

beforeEach(async () => {
  sent.length = 0;
  await onPlaybackEvent(() => undefined);
});

it('a skip goes on when mpv lands short of it, in the same film', async () => {
  void skipTo(2410, 2400);
  await settled();
  player.event({ event: 'playback-restart' });
  await settled();
  expect(sent.filter((s) => s.startsWith('seek')).length).toBeGreaterThan(1);
});

for (const [way, leave] of [
  ['the next film opens over it', async () => undefined],
  ['the player closes first', () => stopPlayback()],
] as const) {
  it(`a skip still on its way never moves the next film: ${way}`, async () => {
    void skipTo(2410, 2400);
    await settled();
    await leave();
    await openFile('D:\\Films\\B.mkv', null);
    const before = sent.length;
    player.event({ event: 'playback-restart' });
    await settled();
    expect(sent.slice(before)).toEqual([]);
  });
}
