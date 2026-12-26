import { describe, expect, it } from 'vitest';
import { folderOf, joinPath, rootHolding, samePlace, separatorOf, spotAt, typedAddress } from './folders';

describe('paths in Library → Folders', () => {
  it('keeps the separator the place is written with', () => {
    expect(separatorOf('C:\\')).toBe('\\');
    expect(separatorOf('\\\\nas\\films')).toBe('\\');
    expect(separatorOf('/home/me')).toBe('/');
    expect(separatorOf('smb://nas/films')).toBe('/');
  });

  it('joins names below a drive, a folder and a share', () => {
    expect(joinPath('C:\\', ['Films', 'A film (2001)'])).toBe('C:\\Films\\A film (2001)');
    expect(joinPath('\\\\nas\\films', ['A film.mkv'])).toBe('\\\\nas\\films\\A film.mkv');
    expect(joinPath('/', ['mnt', 'tv'])).toBe('/mnt/tv');
    expect(joinPath('/storage/1A2B-3C4D', [])).toBe('/storage/1A2B-3C4D');
    expect(joinPath('smb://nas/tv', ['Show'])).toBe('smb://nas/tv/Show');
  });

  // First start joined every one of these with `/` (GitHub #88): `D:\/Movies`, `//mnt`.
  it('joins below every place first start lists, one and several levels down', () => {
    for (const [place, names, path] of [
      ['D:\\', [], 'D:\\'],
      ['D:\\', ['Movies'], 'D:\\Movies'],
      ['D:\\', ['Media', 'Movies', 'Old'], 'D:\\Media\\Movies\\Old'],
      ['C:\\Users\\me\\Videos', ['Phone', 'Summer'], 'C:\\Users\\me\\Videos\\Phone\\Summer'],
      ['\\\\nas\\films', ['New'], '\\\\nas\\films\\New'],
      ['/', [], '/'],
      ['/', ['mnt'], '/mnt'],
      ['/', ['mnt', 'films', 'New'], '/mnt/films/New'],
      ['/home/me', ['Films'], '/home/me/Films'],
      ['/storage/1A2B-3C4D', ['Films', 'New'], '/storage/1A2B-3C4D/Films/New'],
      ['smb://nas/films', ['New', 'A'], 'smb://nas/films/New/A'],
    ] as [string, string[], string][]) {
      expect(joinPath(place, names)).toBe(path);
      // And it is the path the library stores: nothing left to tidy.
      expect(typedAddress(path)).toBe(path);
    }
  });

  it('reads a typed network address as Windows does', () => {
    expect(typedAddress('  //nas/films/ ')).toBe('\\\\nas\\films');
    expect(typedAddress('\\\\nas\\films\\')).toBe('\\\\nas\\films');
    expect(typedAddress('/mnt/films')).toBe('/mnt/films');
    expect(typedAddress('   ')).toBe('');
  });

  // The same table as library.rs `a_windows_folder_is_written_one_way`.
  it('writes a typed Windows folder one way', () => {
    for (const [typed, stored] of [
      ['D:', 'D:\\'],
      ['d:Films', 'd:\\Films'],
      ['D:\\\\Films\\.\\New\\', 'D:\\Films\\New'],
      ['D:\\Films\\Old\\..\\New', 'D:\\Films\\New'],
      ['D:\\..\\Films', 'D:\\Films'],
      ['D:/Films/New', 'D:\\Films\\New'],
      ['\\\\?\\D:\\Films', 'D:\\Films'],
      ['\\\\?\\UNC\\nas\\films\\New', '\\\\nas\\films\\New'],
      ['//nas/films//New/', '\\\\nas\\films\\New'],
      ['\\\\nas\\films\\..\\..', '\\\\nas\\films'],
    ]) {
      expect(typedAddress(typed), typed).toBe(stored);
      expect(typedAddress(stored), stored).toBe(stored);
    }
    for (const other of ['/mnt//films/.', 'smb://nas/films', '\\\\?\\Volume{1}\\Films', '\\\\?\\D:\\Vol. 2.\\a', 'Films']) {
      expect(typedAddress(other), other).toBe(other);
    }
  });

  it('finds the library folder a folder is in, and no other', () => {
    const roots = [
      { path: 'D:/Videos', kind: 'videos' },
      { path: 'C:\\Films', kind: 'movies' },
      { path: '/srv/tv', kind: 'tv' },
    ];
    expect(rootHolding(roots, 'd:\\videos\\Summer')?.kind).toBe('videos');
    expect(rootHolding(roots, 'C:\\Films')?.kind).toBe('movies');
    expect(rootHolding(roots, 'C:\\Films 2')).toBeNull();
    expect(rootHolding(roots, 'C:\\')).toBeNull();
    expect(rootHolding(roots, '/srv/tv/Show')?.kind).toBe('tv');
    // Linux minds the case.
    expect(rootHolding(roots, '/srv/TV/Show')).toBeNull();
  });

  it('knows a folder first start stored with a separator too many', () => {
    const roots = [
      { path: 'D:\\/Movies', kind: 'movies' },
      { path: '//mnt/films', kind: 'tv' },
      { path: '\\\\nas\\films', kind: 'videos' },
    ];
    expect(rootHolding(roots, 'D:\\Movies')?.kind).toBe('movies');
    expect(rootHolding(roots, 'd:\\movies\\A film (2001)')?.kind).toBe('movies');
    expect(rootHolding(roots, 'D:\\Movies 2')).toBeNull();
    expect(rootHolding(roots, 'D:\\')).toBeNull();
    expect(rootHolding(roots, '/mnt/films/New')?.kind).toBe('tv');
    expect(rootHolding(roots, '/mnt/Films')).toBeNull();
    expect(rootHolding(roots, '\\\\nas\\films\\New')?.kind).toBe('videos');
    // On Linux `/nas/films` is a folder of this computer, not that share.
    expect(rootHolding(roots, '/nas/films')).toBeNull();
  });

  it('knows one file however its path is written', () => {
    expect(samePlace('D:\\/Films\\a.srt', 'd:/films/A.srt')).toBe(true);
    expect(samePlace('//mnt/films/a.srt', '/mnt/films/a.srt')).toBe(true);
    expect(samePlace('/mnt/a.srt', '/mnt/A.srt')).toBe(false);
  });

  it('starts choosing a file in the film’s own folder', () => {
    const place = (path: string) => ({ path, name: path, removable: false });
    const places = ['C:\\Users\\me\\Videos', 'C:\\', 'D:\\'].map(place);
    const at = (some: typeof places, film: string) => {
      const { place, trail } = spotAt(some, folderOf(film));
      return [place.path, ...trail];
    };
    expect(at(places, 'D:\\Films\\A film\\a.mkv')).toEqual(['D:\\', 'Films', 'A film']);
    expect(at(places, 'D:\\/Films\\a.mkv')).toEqual(['D:\\', 'Films']);
    expect(at(places, 'D:\\a.mkv')).toEqual(['D:\\']);
    // The nearest place, not the first.
    expect(at(places, 'c:\\users\\me\\videos\\Phone\\a.mp4')).toEqual(['C:\\Users\\me\\Videos', 'Phone']);
    // A share no drive letter stands for: Up stops at the share.
    expect(at(places, '\\\\nas\\films\\New\\a.mkv')).toEqual(['\\\\nas\\films', 'New']);
    expect(at([], 'E:\\Films\\a.mkv')).toEqual(['E:\\Films']);
    expect(at(['/', '/home/me'].map(place), '//home/me/Films/a.mkv')).toEqual(['/home/me', 'Films']);
    expect(at(['/'].map(place), '/a.mkv')).toEqual(['/']);
  });
});
