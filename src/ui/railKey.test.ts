import { describe, expect, it } from 'vitest';
import { railKey } from './Rail';

describe('row focus keys (R27-08)', () => {
  it('a collection or genre named like another row shares none of its keys', () => {
    const rows = ['Playlists', 'collection:7', 'genre:Playlists', 'ready:Playlists', 'Movies', 'genre:Movies'];
    const keys = rows.flatMap((id) => ['heading', 'see-all', 3].map((part) => railKey(id, part)));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
