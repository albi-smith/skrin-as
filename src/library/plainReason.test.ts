import { describe, expect, it } from 'vitest';
import { kindOfId, otherKind, unclearKind } from '../metadata/idKind';
import { plainReason } from './plainReason';

describe('plainReason', () => {
  it('says a score and a runner-up in plain words', () => {
    expect(plainReason('title 52%, year exact; ambiguous vs "Beast"')).toBe(
      'The name is 52 % alike, the year is the same; “Beast” looked just as likely'
    );
  });

  it('says each year case', () => {
    expect(plainReason('title 80%, year ±1')).toBe('The name is 80 % alike, the year is one off');
    expect(plainReason('title 90%, year off by 3')).toBe(
      'The name is 90 % alike, the year is 3 years off'
    );
    expect(plainReason('title 90%, no candidate year, candidate has no episodes')).toBe(
      'The name is 90 % alike, it has no year to compare, it lists no episodes'
    );
  });

  it('says why a season is not known, without the stored prefix', () => {
    expect(plainReason('season not known: “Example Saga” has no episode 60 in its list')).toBe(
      '“Example Saga” has no episode 60 in its list'
    );
    expect(plainReason('season not known: its episodes are in two seasons')).toBe(
      'Its episodes are in two seasons'
    );
    expect(plainReason('episode not known: the name has no episode number')).toBe('The name has no episode number');
  });

  it('says whose id it is', () => {
    const plain = "The id tmdb:77 is a show's, but the file is named like a film";
    expect(plainReason(otherKind('the id tmdb:77', false))).toBe(plain);
    // Needs attention looks the files up as what the id is.
    expect(kindOfId(otherKind('the id tmdb:77', false))).toBe('show');
    expect(kindOfId(otherKind('the id tmdb:77', true))).toBe('film');
    expect(kindOfId(unclearKind('the id tmdb:77'))).toBeNull();
    expect(kindOfId('title 52%')).toBeNull();
  });

  it('says a different number at the end', () => {
    expect(plainReason('title 91%, ends in 3 not 2')).toBe(
      "The name is 91 % alike, its number is 3, this file's 2"
    );
  });

  it('keeps the searched-as note', () => {
    expect(plainReason('no candidates returned · searched as “X” from a .nfo')).toBe(
      'Nothing came back for this name · searched as “X” from a .nfo'
    );
    expect(plainReason('no candidates scored')).toBe('Nothing that came back was close');
  });

  it('passes other reasons through', () => {
    expect(plainReason('unlinked by hand')).toBe('unlinked by hand');
  });
});
