import { describe, expect, it } from 'vitest';
import { moveWords } from './moving';

describe('moveWords', () => {
  it('says what came over and asks for a new sign-in', () => {
    const words = moveWords({
      history: 3,
      chosen: 0,
      hand_applied: 1,
      hand_waiting: 2,
      playlists: 1,
      settings: 9,
    });
    expect(words).toContain('3 watched or begun films and episodes');
    expect(words).toContain('1 playlist');
    expect(words).toContain('1 file set aside by hand');
    expect(words).toContain('2 matches made by hand wait for their files');
    expect(words).toContain('Sign in to SIMKL or Trakt again');
  });

  it('lists the folders of a child that are not here and so are not allowed', () => {
    const base = { history: 0, chosen: 0, hand_applied: 0, hand_waiting: 0, playlists: 0, settings: 0 };
    expect(moveWords(base)).not.toContain('a child may see');
    const words = moveWords({ ...base, folders_missing: ['/kids/Movies'] });
    expect(words).toContain('A folder a child may see is not here under the same path');
    expect(words).toContain('/kids/Movies');
  });
});
