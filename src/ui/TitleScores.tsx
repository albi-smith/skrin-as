/**
 * A title's scores, each named by where it comes from: IMDb's from its own
 * ratings file, Rotten Tomatoes' through the user's key, TMDB's from its
 * users. Nothing known, nothing drawn.
 */
import type { Title } from './api';

export default function TitleScores({ title }: { title: Title }) {
  return (
    <>
      {title.imdb_rating ? (
        <span className="detail-score">
          <span className="detail-score-source imdb">IMDb</span>
          {title.imdb_rating.toFixed(1)}
        </span>
      ) : null}
      {title.tomatometer !== null && title.tomatometer !== undefined ? (
        <span className="detail-score">
          <span className="detail-score-source rt">Rotten Tomatoes</span>
          {title.tomatometer}%
        </span>
      ) : null}
      {title.rating ? (
        <span className="detail-score">
          <span className="detail-score-source tmdb">TMDB</span>
          {title.rating.toFixed(1)}
        </span>
      ) : null}
    </>
  );
}
