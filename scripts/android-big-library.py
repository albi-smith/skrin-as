#!/usr/bin/env python3
"""A library of the size people have, made up: for starts on a device (GitHub #86).

    android-big-library.py DB OUT ROOT [ROOT ...]

DB is a library.db pulled from the device, made by the build under test, so the
tables are that build's own. It is filled in place: 139 films and 3,523 episodes
of 88 shows over the ROOT folders, matched, with descriptions, casts and pictures,
some watched. OUT gets `files-N.tar` (the empty video files of ROOT number N) and
`artwork/` (the pictures). Every name is made up.
"""
import io, json, os, sqlite3, subprocess, sys, tarfile, time

FILMS, SHOWS, EPISODES = 139, 88, 3523
db_path, out, roots = sys.argv[1], sys.argv[2], sys.argv[3:]
now = int(time.time())
old = now - 40 * 86400
db = sqlite3.connect(db_path)
db.execute('PRAGMA foreign_keys=OFF')
for table in ('library_roots', 'media_files', 'titles', 'episodes', 'people', 'artwork_cache', 'playback_state', 'media_probe'):
    db.execute(f'DELETE FROM {table}')


def put(table, row):
    names = ','.join(row)
    return db.execute(f"INSERT INTO {table} ({names}) VALUES ({','.join('?' * len(row))})", list(row.values())).lastrowid


os.makedirs(f'{out}/artwork', exist_ok=True)
for kind, size in (('poster', '1000x1500'), ('backdrop', '1920x1080')):
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', f'testsrc2=s={size}:d=1',
                    '-frames:v', '1', '-vf', 'noise=alls=20', '-q:v', '4', f'{out}/{kind}.jpg'], check=True)
pictures = {kind: open(f'{out}/{kind}.jpg', 'rb').read() for kind in ('poster', 'backdrop')}
tars = [tarfile.open(f'{out}/files-{n}.tar', 'w') for n in range(len(roots))]
root_ids = [put('library_roots', {'path': r, 'kind': 'movies' if n == 0 else 'tv', 'added_at': old}) for n, r in enumerate(roots)]


def title(n, kind, name, year):
    row = {'kind': kind, 'provider': 'tmdb', 'provider_id': str(9_000_000 + n), 'tmdb_id': str(9_000_000 + n),
           'title': name, 'year': year, 'overview': 'A made-up story, told at some length for the size of it. ' * 6,
           'genres': json.dumps(['Drama', ['Comedy', 'Crime', 'Western'][n % 3]]), 'runtime_mins': 100, 'rating': 5 + n % 5,
           'trailer_key': '', 'logo_url': '', 'certification': '', 'directors': '[]', 'certifications': '{}',
           'similar_ids': '[]', 'original_language': 'en', 'fetched_at': now - 86400}
    for which in pictures:
        url = f'https://example.invalid/{which}-{n}.jpg'
        row[f'{which}_url'] = url
        file = f'{which}-{n}.jpg'
        with open(f'{out}/artwork/{file}', 'wb') as f:
            f.write(pictures[which])
        put('artwork_cache', {'url': url, 'local_path': f'artwork/{file}', 'bytes': len(pictures[which]), 'fetched_at': now - 86400})
    ident = put('titles', row)
    for o in range(12):
        put('people', {'title_id': ident, 'name': f'Person {n} {o}', 'character': f'Part {o}', 'ord': o})
    return ident


def media(root, folder, name, ident, **parsed):
    info = tarfile.TarInfo(f'{folder}/{name}')
    info.mtime = old
    tars[root].addfile(info, io.BytesIO())
    ident = put('media_files', {'root_id': root_ids[root], 'path': f'{roots[root]}/{folder}/{name}', 'parent_dir': folder,
               'file_name': name, 'extension': 'mkv', 'size_bytes': 0, 'modified_at': old, 'first_seen_at': old, 'last_seen_at': now,
               'parsed_at': old, 'match_status': 'matched', 'match_confidence': 1.0, 'match_reason': 'exact', 'title_id': ident, **parsed})
    # Read already, so a start has nothing left to do, as in a library that has been in use.
    put('media_probe', {'file_id': ident, 'size_bytes': 0, 'modified_at': old, 'probe_version': 99, 'probed_at': old,
                        'details': json.dumps({'container': 'matroska', 'duration_secs': 3000, 'bit_rate': None, 'video': None,
                                               'audio': [], 'subtitles': []})})
    return ident


def watched(file, done):
    put('playback_state', {'file_id': file, 'profile_id': 1, 'position_secs': 0 if done else 900, 'duration_secs': 3000,
                           'completed': int(done), 'updated_at': now - file})


for n in range(FILMS):
    name, year = f'Hollow Film {n}', 1950 + n % 70
    file = media(0, f'{name} ({year})', f'{name} ({year}).mkv', title(n, 'movie', name, year),
                 parsed_title=name, parsed_year=year, parsed_kind='movie', parsed_from='file')
    if n % 4 == 0:
        watched(file, n % 8 == 0)
each = -(-EPISODES // SHOWS)
for n in range(EPISODES):
    show, e = divmod(n, each)
    name = f'Hollow Show {show}'
    season, episode = e // 10 + 1, e % 10 + 1
    if e == 0:
        ident = title(1000 + show, 'series', name, 2000 + show % 20)
    put('episodes', {'title_id': ident, 'season': season, 'episode': episode, 'name': f'Part {e}', 'overview': 'Something happens. ' * 8})
    root = 1 + show % (len(roots) - 1) if len(roots) > 1 else 0
    file = media(root, f'{name}/Season {season}', f'{name} S{season:02}E{episode:02}.mkv', ident, parsed_title=name,
                 parsed_season=season, parsed_episode=episode, parsed_kind='episode', parsed_from='file')
    if e < 12:
        watched(file, e < 11)
for t in tars:
    t.close()
db.commit()
db.execute('PRAGMA wal_checkpoint(TRUNCATE)')
print(f'{FILMS} films, {EPISODES} episodes of {SHOWS} shows, {2 * (FILMS + SHOWS)} pictures')
