/** Ids from names reach TMDB through resolveIds: exact, or nothing — never a guess. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const p = vi.hoisted(() => ({
  omdbTypeOf: vi.fn(),
  tmdbEntry: vi.fn(),
  tmdbExists: vi.fn(),
  tmdbFindAny: vi.fn(),
  tmdbFindByTvdb: vi.fn(),
  tvmazeLookupByImdb: vi.fn(),
  tvmazeLookupByTvdb: vi.fn(),
  tvmazeShowByTvdb: vi.fn(),
}));
vi.mock('./providers', () => p);
vi.mock('./wikidata', () => ({ wikidataFindByImdb: vi.fn(), wikidataEntryByTmdb: vi.fn() }));
vi.mock('./imdbOffline', () => ({ imdbGet: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

import { resolveIds } from './nfo';

const keys = { tmdb: 'k', omdb: null, offline: false } as never;
const owner = { names: ['Some Film'], year: null, doubtful: false };
const entry = (providerId: string, title: string) => ({ providerId, title, year: null });
const ids = (o: Partial<{ tmdb: string; imdb: string; tvdb: string }>) => ({
  tmdb: null,
  imdb: null,
  tvdb: null,
  ...o,
});

beforeEach(() => {
  Object.values(p).forEach((f) => f.mockReset());
  p.tmdbEntry.mockResolvedValue(null);
  p.tmdbFindAny.mockResolvedValue({ film: null, show: null, episode: false });
  p.tmdbFindByTvdb.mockResolvedValue(null);
  p.tvmazeLookupByImdb.mockResolvedValue(null);
  p.tvmazeLookupByTvdb.mockResolvedValue(null);
});

describe('resolveIds with name ids', () => {
  it('takes a TMDB id TMDB knows', async () => {
    p.tmdbEntry.mockResolvedValue(entry('603', 'Some Film'));
    expect(await resolveIds(ids({ tmdb: '603' }), false, keys, owner)).toMatchObject({
      provider: 'tmdb',
      providerId: '603',
    });
    expect(p.tmdbEntry).toHaveBeenCalledExactlyOnceWith('k', '603', false);
  });

  it('an unknown TMDB id is no answer (normal matching follows)', async () => {
    expect(await resolveIds(ids({ tmdb: '999999999' }), false, keys, owner)).toBeNull();
  });

  it('an unknown TMDB id falls to the IMDb id beside it', async () => {
    p.tmdbFindAny.mockResolvedValue({
      film: entry('603', 'Some Film'),
      show: null,
      episode: false,
    });
    expect(await resolveIds(ids({ tmdb: '1', imdb: 'tt0133093' }), false, keys, owner)).toMatchObject({
      providerId: '603',
      via: 'imdb:tt0133093',
    });
  });

  it('a show’s tvdb id is looked up on TMDB', async () => {
    p.tmdbFindByTvdb.mockResolvedValue('1396');
    expect(await resolveIds(ids({ tvdb: '81189' }), true, keys, owner)).toMatchObject({
      provider: 'tmdb',
      providerId: '1396',
      via: 'tvdb:81189',
    });
    expect(p.tmdbFindByTvdb).toHaveBeenCalledWith('k', '81189', true);
  });

  it('a tvdb id on a film never links it', async () => {
    p.tmdbFindAny.mockResolvedValue({ film: null, show: entry('9', 'Another'), episode: false });
    expect(await resolveIds(ids({ tvdb: '81189' }), false, keys, owner)).toBeNull();
    expect(p.tmdbFindByTvdb).not.toHaveBeenCalled();
  });
});
