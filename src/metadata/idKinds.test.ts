/**
 * An id is used only as the kind of title it is: TMDB numbers films and shows
 * separately, so film 77 and show 77 are two titles (INBOX 41). The services
 * are a small made-up world answering at the HTTP level, with and without a
 * TMDB key; the names are invented.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Entry {
  tmdb: number;
  imdb: string;
  tvdb?: number;
  qid: string;
  name: string;
  also?: string;
  year: number;
}
/** Film 77 and show 77: one number, two titles. */
const FILMS: Entry[] = [
  { tmdb: 77, imdb: 'tt0000077', qid: 'Q77', name: 'Paper Lanterns', also: 'Papirlykter', year: 2002 },
];
const SHOWS: Entry[] = [
  { tmdb: 77, imdb: 'tt1000077', tvdb: 5077, qid: 'Q1077', name: 'Harbour Lights', also: 'Havnelys', year: 2013 },
];

const asked: string[] = [];
let down = false;
/** Items Wikidata does not have. */
let unknownItems: string[] = [];

vi.mock('../net/offline', () => ({ refuseOffline: async () => undefined }));
vi.mock('@tauri-apps/plugin-http', () => ({
  fetch: vi.fn(async (raw: string) => {
    const url = new URL(raw);
    asked.push(raw);
    const body = answer(url) as { status?: number };
    const status = down ? 500 : (body.status ?? 200);
    return { ok: status < 400, status, headers: { get: () => null }, json: async () => body };
  }),
}));

let nfo: unknown = null;
let showNfo: unknown = null;
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (cmd: string, args: { imdbId?: string }) => {
    if (cmd === 'read_nfo') return nfo;
    if (cmd === 'read_show_nfo') return showNfo;
    if (cmd === 'imdb_titles_get') {
      const film = FILMS.find((e) => e.imdb === args.imdbId);
      const show = SHOWS.find((e) => e.imdb === args.imdbId);
      return film || show ? { imdbId: args.imdbId, series: !film } : null;
    }
    if (cmd === 'imdb_titles_search') return [];
    return null;
  }),
}));

const statement = (value: unknown) => ({ mainsnak: { snaktype: 'value', datavalue: { value } } });
const notFound = { status: 404 };

function answer(url: URL): unknown {
  const p = url.searchParams;
  if (url.host.includes('themoviedb')) {
    const [, , what, id] = url.pathname.split('/');
    if (what === 'search') return { results: [] };
    if (what === 'find') {
      const field = p.get('external_source') === 'imdb_id' ? 'imdb' : 'tvdb';
      const hits = (list: Entry[]) =>
        list
          .filter((e) => String(e[field]) === id)
          .map((e) => ({ id: e.tmdb, title: e.name, name: e.name }));
      return { movie_results: hits(FILMS), tv_results: hits(SHOWS), tv_episode_results: [] };
    }
    const found = (what === 'tv' ? SHOWS : FILMS).find((e) => String(e.tmdb) === id);
    if (!found) return notFound;
    const names = [{ title: found.also }];
    return what === 'tv'
      ? { id: found.tmdb, name: found.name, first_air_date: `${found.year}-01-01`, alternative_titles: { results: names } }
      : { id: found.tmdb, title: found.name, release_date: `${found.year}-01-01`, alternative_titles: { titles: names } };
  }
  if (url.host.includes('tvmaze')) {
    if (url.pathname.startsWith('/search')) return [];
    const show = SHOWS.find(
      (e) => e.imdb === p.get('imdb') || String(e.tvdb) === p.get('thetvdb')
    );
    return show ? { id: 9000 + show.tmdb, name: show.name } : notFound;
  }
  if (url.host.includes('omdbapi')) {
    const id = p.get('i');
    if (!id) return { Response: 'False', Error: 'Movie not found!' };
    const film = FILMS.find((e) => e.imdb === id);
    const show = SHOWS.find((e) => e.imdb === id);
    const e = film ?? show;
    return e
      ? { Response: 'True', Title: e.name, Year: String(e.year), Type: film ? 'movie' : 'series' }
      : { Response: 'False', Error: 'Incorrect IMDb ID.' };
  }
  if (url.host.includes('wikidata')) {
    const all = [...FILMS, ...SHOWS].filter((e) => !unknownItems.includes(e.qid));
    if (p.get('action') === 'wbgetentities') {
      const entities = all
        .filter((e) => p.get('ids')?.split('|').includes(e.qid))
        .map((e) => [
          e.qid,
          {
            id: e.qid,
            labels: { en: { value: e.name }, nb: { value: e.also } },
            claims: {
              P345: [statement(e.imdb)],
              [FILMS.includes(e) ? 'P4947' : 'P4983']: [statement(String(e.tmdb))],
              P577: [statement({ time: `+${e.year}-01-01T00:00:00Z` })],
            },
          },
        ]);
      return { entities: Object.fromEntries(entities) };
    }
    const [, property, value] =
      /haswbstatement:(P\d+)=([\w-]+)$/.exec(p.get('srsearch') ?? '') ?? [];
    const hits = all.filter(
      (e) =>
        (property === 'P345' && e.imdb === value) ||
        (property === (FILMS.includes(e) ? 'P4947' : 'P4983') && String(e.tmdb) === value)
    );
    return { query: { search: hits.map((e) => ({ title: e.qid })) } };
  }
  throw new Error(`unexpected request: ${url.host}`);
}

const { resolveGroup } = await import('./match');
type Group = Parameters<typeof resolveGroup>[0];

const group = (
  title: string,
  dir: string,
  over: { series?: boolean; tv?: boolean; year?: number; file?: string } = {}
): Group =>
  ({
    key: 'k',
    title,
    year: over.year ?? null,
    isSeries: over.series ?? false,
    maxSeason: over.series ? 1 : null,
    files: [
      {
        id: 1,
        path: `${dir}/x.mkv`,
        parent_dir: dir,
        file_name: over.file ?? `${title} - Reunion.mkv`,
        parsed_title: title,
        parsed_year: over.year ?? null,
        parsed_season: over.series ? 1 : null,
        parsed_episode: over.series ? 1 : null,
        parsed_kind: over.tv ? 'episode' : 'movie',
      },
    ],
  }) as unknown as Group;

const withKey = { tmdb: 'k', tmdbSource: 'own' as const, omdb: null, offline: false };
const withOmdb = { tmdb: null, tmdbSource: null, omdb: 'o', offline: false };
const noKey = { tmdb: null, tmdbSource: null, omdb: null, offline: false };
const offline = { ...noKey, offline: true };
const anyNfo = (kind: string, ids: object, of: string | null = null) => ({
  kind,
  of,
  title: null,
  year: null,
  source: 'D:/x/some.nfo',
  ids: { tmdb: null, imdb: null, tvdb: null, ...ids },
});

beforeEach(() => {
  asked.length = 0;
  down = false;
  unknownItems = [];
  nfo = null;
  showNfo = null;
});

describe.each([
  ['with a TMDB key', withKey, 'tmdb', '77', '77'],
  ['without a key', noKey, 'wikidata', 'Q77', '9077'],
])('ids and kinds, %s', (_, keys, filmProvider, filmId, showId) => {
  const waits = async (g: Group) => {
    const r = await resolveGroup(g, keys);
    expect(r).toMatchObject({ matched: false, providerId: null });
    expect(r.reason).toMatch(/^id of another kind: /);
  };

  it('a show folder’s TMDB id never makes a numberless file a film', async () => {
    await waits(group('Harbour Lights', 'D:/TV/Harbour Lights [tmdbid-77]', { tv: true }));
    await waits(group('Harbour Lights', 'D:/Mixed/Harbour Lights (2013) [tmdbid-77]', { year: 2013 }));
  });

  it('nor when the folder has the show’s name in another language', async () => {
    await waits(group('Havnelys', 'D:/Mixed/Havnelys [tmdbid-77]'));
  });

  it('nor when the number is on the file itself', async () => {
    await waits(
      group('Harbour Lights', 'D:/Mixed', { file: 'Harbour Lights - Reunion [tmdbid-77].mkv' })
    );
  });

  it('nor when the show’s number is no film’s', async () => {
    FILMS[0].tmdb = 78;
    try {
      await waits(group('Harbour Lights', 'D:/TV/Harbour Lights [tmdbid-77]'));
    } finally {
      FILMS[0].tmdb = 77;
    }
  });

  it('a name that fits neither waits in a TV folder, and beside a tvshow.nfo', async () => {
    await waits(group('Something Else', 'D:/TV/Something Else [tmdbid-77]', { tv: true }));
    showNfo = anyNfo('tvshow', {});
    await waits(group('Something Else', 'D:/Mixed/Something Else [tmdbid-77]'));
  });

  it('a show’s IMDb or TheTVDB id waits too', async () => {
    await waits(group('Harbour Lights', 'D:/TV/Harbour Lights [imdbid-tt1000077]', { tv: true }));
    await waits(group('Harbour Lights', 'D:/TV/Harbour Lights [tvdbid-5077]', { tv: true }));
  });

  it('a film’s IMDb id does not make numbered files a show', async () => {
    await waits(group('Paper Lanterns', 'D:/TV/Paper Lanterns [imdbid-tt0000077]', { series: true }));
  });

  it('an NFO link to a show, or a show’s IMDb id in a film’s NFO, waits', async () => {
    nfo = anyNfo('url', { tmdb: '77' }, 'tvshow');
    await waits(group('Harbour Lights', 'D:/TV/Harbour Lights'));
    nfo = anyNfo('movie', { imdb: 'tt1000077' });
    await waits(group('Harbour Lights', 'D:/TV/Harbour Lights'));
  });

  it('a properly tagged film still matches', async () => {
    const film = { matched: true, provider: filmProvider, providerId: filmId };
    for (const g of [
      group('Paper Lanterns', 'D:/Films/Paper Lanterns (2002) [tmdbid-77]', { year: 2002 }),
      group('Papirlykter', 'D:/Films/Papirlykter [tmdbid-77]'),
      group('Paper Lanterns', 'D:/Films/Paper Lanterns [imdbid-tt0000077]'),
      group('Paper Lanterns', 'D:/TV/Paper Lanterns [tmdbid-77]', { tv: true }),
      // The tag is there because the name says little.
      group('My Holiday Pick', 'D:/Films/My Holiday Pick [tmdbid-77]'),
    ]) {
      expect(await resolveGroup(g, keys)).toMatchObject(film);
    }
    nfo = anyNfo('movie', { tmdb: '77' });
    expect(await resolveGroup(group('Anything', 'D:/Films'), keys)).toMatchObject(film);
    nfo = anyNfo('url', { tmdb: '77' }, 'movie');
    expect(await resolveGroup(group('Anything', 'D:/Films'), keys)).toMatchObject(film);
  });

  it('a properly tagged show still matches', async () => {
    for (const id of keys.tmdb ? ['tmdbid-77', 'imdbid-tt1000077', 'tvdbid-5077'] : ['imdbid-tt1000077', 'tvdbid-5077']) {
      const g = group('Harbour Lights', `D:/TV/Harbour Lights [${id}]/Season 1`, { series: true, tv: true });
      expect(await resolveGroup(g, keys)).toMatchObject({ matched: true, providerId: showId });
    }
  });

  it('a lookup that fails is an error to retry, not an answer', async () => {
    down = true;
    await expect(
      resolveGroup(group('Harbour Lights', 'D:/TV/Harbour Lights [tmdbid-77]'), keys)
    ).rejects.toThrow('HTTP 500');
  });
});

describe('ids and kinds, one route at a time', () => {
  it('with a key, a film’s TMDB id does not make numbered files a show', async () => {
    const g = group('Paper Lanterns', 'D:/TV/Paper Lanterns [tmdbid-77]', { series: true });
    expect(await resolveGroup(g, withKey)).toMatchObject({ matched: false, providerId: null });
  });

  it('with an OMDb key, a show’s IMDb id is not a film and a film’s is', async () => {
    const show = group('Harbour Lights', 'D:/TV/Harbour Lights [imdbid-tt1000077]');
    expect(await resolveGroup(show, withOmdb)).toMatchObject({ matched: false, providerId: null });
    const film = group('Paper Lanterns', 'D:/Films/Paper Lanterns [imdbid-tt0000077]');
    expect(await resolveGroup(film, withOmdb)).toMatchObject({ matched: true, provider: 'omdb' });
  });

  it('offline, a show’s IMDb id is not a film', async () => {
    const show = group('Harbour Lights', 'D:/TV/Harbour Lights [imdbid-tt1000077]');
    const r = await resolveGroup(show, offline);
    expect(r).toMatchObject({ matched: false, providerId: null });
    expect(r.reason).toMatch(/^id of another kind: /);
    expect(asked).toEqual([]);
  });

  it('without a key, a name that is not the film’s waits when the show is not on Wikidata', async () => {
    unknownItems = ['Q1077'];
    const g = group('Harbour Lights', 'D:/Mixed/Harbour Lights [tmdbid-77]');
    expect(await resolveGroup(g, noKey)).toMatchObject({ matched: false, providerId: null });
    // Neither title there: a film of the show's name is not searched for.
    unknownItems = ['Q77', 'Q1077'];
    const inTv = group('Harbour Lights', 'D:/TV/Harbour Lights [tmdbid-77]', { tv: true });
    expect((await resolveGroup(inTv, noKey)).reason).toMatch(/^id of another kind: /);
  });

  it('a film named right costs one lookup, not two', async () => {
    await resolveGroup(group('Paper Lanterns', 'D:/Films/Paper Lanterns [tmdbid-77]'), withKey);
    expect(asked).toHaveLength(1);
  });
});
