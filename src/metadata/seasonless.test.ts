/**
 * Episodes with no season in their name: the backend says how many of a group
 * stayed linked (lifecycle/counting.rs), and the rest are not counted as
 * matched. An id in the folder's name settles the show, so nothing is scored.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MediaFile } from '../library/api';

vi.mock('../net/offline', () => ({ refuseOffline: async () => undefined }));
vi.mock('@tauri-apps/plugin-http', () => ({
  fetch: vi.fn(async () => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => ({ id: 1, name: 'Lantern Harbor', seasons: [] }),
  })),
}));

const linked: unknown[] = [];
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
    if (command === 'save_title') return 7;
    if (command === 'record_match') {
      linked.push(args);
      return 2;
    }
    return null;
  }),
}));

const { matchFiles } = await import('./match');

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('counts as matched only what stayed linked', async () => {
  const files = [3, 30, 60].map(
    (n) =>
      ({
        id: n,
        path: `D:/TV/Lantern Harbor [tmdbid-1]/Lantern Harbor - ${n}.mkv`,
        parent_dir: 'D:/TV/Lantern Harbor [tmdbid-1]',
        file_name: `Lantern Harbor - ${n}.mkv`,
        parsed_title: 'Lantern Harbor',
        parsed_year: null,
        parsed_season: null,
        parsed_episode: n,
        parsed_kind: 'episode',
      }) as MediaFile
  );
  const run = matchFiles(files, { tmdb: 'own', tmdbSource: 'own', omdb: null }, () => undefined);
  await vi.runAllTimersAsync();
  expect(await run).toEqual({ matched: 2, unmatched: 1, errors: [] });
  expect(linked).toMatchObject([{ fileIds: [3, 30, 60], titleId: 7 }]);
});
