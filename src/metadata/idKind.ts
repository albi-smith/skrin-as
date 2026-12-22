/**
 * Whether an id names the kind of title a group of files is.
 *
 * TMDB and TheTVDB number films and shows separately, so film 77 and show 77
 * are two titles, and `[tmdbid-77]` does not say which it means. A file with
 * no episode number in a show's folder was taken for a film, and the show's
 * number linked it to whichever film has the same one (INBOX 41). An IMDb id
 * belongs to one title, but that title still has to be of the right kind.
 *
 * So an id is used only as the kind it is known to be. Known otherwise, or not
 * known at all, the files wait in Needs attention.
 */
import type { ProviderKeys } from './match';
import { MATCH_THRESHOLD, scoreCandidate, type Candidate } from './score';
import { tmdbEntry } from './providers';
import { wikidataEntryByTmdb } from './wikidata';

/** How a refusal for this starts: `adviceFor` and `plainReason` go by it. */
export const OTHER_KIND = 'id of another kind';

/** Whose id it is, for deciding what a bare number means. */
export interface IdOwner {
  /** What the files and the folder carrying the id are called. */
  names: string[];
  year: number | null;
  /**
   * Something says these files may not be what their numbering says: a file
   * with no episode number in a TV library, or with a `tvshow.nfo` above it.
   */
  doubtful: boolean;
}

export type IdVerdict = 'use' | 'unknown' | 'other' | 'unclear';

/** `what`: "the id tmdb:77", "the link in movie.nfo". */
export function otherKind(what: string, isSeries: boolean): string {
  const [is, looks] = isSeries ? ["a film's", 'a show'] : ["a show's", 'a film'];
  return `${OTHER_KIND}: ${what} is ${is}, but the file is named like ${looks}`;
}

/**
 * The kind a refusal says the id is, for looking the files up as that in Needs
 * attention: a file in a show's folder was offered films. Null when unknown.
 */
export function kindOfId(reason: string | null): 'film' | 'show' | null {
  if (!reason?.startsWith(OTHER_KIND)) return null;
  if (reason.includes(" is a show's, ")) return 'show';
  return reason.includes(" is a film's, ") ? 'film' : null;
}

export function unclearKind(what: string): string {
  return `${OTHER_KIND}: ${what} may be a film's or a show's, and the name fits neither`;
}

/**
 * Whether one of the owner's names is this entry's, by the bar any match has.
 * The year counts for a film only: a show's files carry the years they aired.
 */
export function fits(entry: Candidate, owner: IdOwner, useYear: boolean): boolean {
  return owner.names.some(
    (name) =>
      scoreCandidate(entry, { parsedTitle: name, parsedYear: useYear ? owner.year : null })
        .confidence >= MATCH_THRESHOLD
  );
}

/**
 * Which of TMDB's two titles with this number is meant: the one whose name
 * (in any language TMDB or Wikidata has) is on the files. A name that fits
 * neither is no proof against a tag somebody wrote, so it stands for files
 * that are plainly of this kind; for doubtful ones the answer is "unclear".
 * The second lookup is made only when the first does not settle it.
 */
export async function tmdbIdVerdict(
  id: string,
  isSeries: boolean,
  keys: ProviderKeys,
  owner: IdOwner
): Promise<{ verdict: IdVerdict; entry: Candidate | null }> {
  const key = keys.tmdb;
  const look = (series: boolean) =>
    key ? tmdbEntry(key, id, series) : wikidataEntryByTmdb(id, series);
  const entry = await look(isSeries);
  if (entry && fits(entry, owner, !isSeries)) return { verdict: 'use', entry };
  const other = await look(!isSeries);
  if (other && fits(other, owner, false)) return { verdict: 'other', entry: null };
  // Wikidata does not have every show, so its silence settles nothing.
  if (!entry) return { verdict: !key && owner.doubtful ? 'unclear' : 'unknown', entry: null };
  if (owner.doubtful || (!key && !other)) return { verdict: 'unclear', entry: null };
  return { verdict: 'use', entry };
}
