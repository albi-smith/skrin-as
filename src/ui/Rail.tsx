/**
 * A horizontally scrolling row of cards, as a focusable group so left/right
 * moves within the rail and up/down moves between rails.
 *
 * Rails are **capped**. Every card is a DOM subtree and a registered focusable,
 * and spatial navigation is configured to measure elements live at navigation
 * time — so an uncapped "Movies" rail on a large library puts hundreds of them
 * on the page, several times over once the genre rails repeat the same titles.
 * Nobody scrolls a rail of five hundred anyway; that is what the grid is for.
 */
import { memo, type ReactNode } from 'react';
import Card from './Card';
import FocusButton from './FocusButton';
import { FocusProvider } from './FocusGroup';
import { useNavGroup } from './focusGroups';
import RailTrack from './RailTrack';
import type { Title } from './api';

/** How many cards a rail shows before deferring to "See all". */
export const RAIL_LIMIT = 30;

interface Props {
  heading: string;
  /** The full list. The cap is applied here so it is applied once. */
  titles: Title[];
  onSelect: (title: Title) => void;
  /** Omitted for rails that cannot meaningfully be expanded. */
  onSeeAll?: (heading: string, titles: Title[]) => void;
  /** A kept collection's: its page is always one press away, short or not. */
  openLabel?: string;
  /** My list's own row: its covers carry no flag. */
  noFlag?: boolean;
  /**
   * What the row's focus keys are built from, when its name is not unique: a
   * collection or genre named "Playlists" would share keys with that row (R27-08).
   */
  focusId?: string;
}

/**
 * A row's heading, as a control for a mouse, a keyboard and a remote alike:
 * the one look (underline and an arrow on hover or the ring) in every row
 * that opens its list. Round 20 B: before, only rows holding more than they
 * show had it, so some names clicked and some did not.
 */
export function RailHeading({
  heading,
  count,
  shown,
  label,
  focusKey,
  onOpen,
}: {
  heading: string;
  count: number;
  shown: number;
  label: string;
  focusKey: string;
  onOpen: () => void;
}) {
  return (
    <h2 className="rail-heading">
      <FocusButton focusKey={focusKey} className="rail-heading-link" title={label} onSelect={onOpen}>
        {heading}
      </FocusButton>
      {count > shown && <span className="rail-count">{count}</span>}
    </h2>
  );
}

/** The cards of a row: a row of its own inside the rail, so the heading above is one Up away. */
export function RailCards({ children }: { children: ReactNode }) {
  const { ref, focusKey } = useNavGroup<HTMLDivElement>({ kind: 'row', remember: true });
  return (
    <FocusProvider value={focusKey}>
      <div ref={ref}>
        <RailTrack>{children}</RailTrack>
      </div>
    </FocusProvider>
  );
}

/** A rail's own area: its heading above its cards; arriving lands on the card last on. */
export function useRailArea(empty: boolean, firstCardKey: string | null) {
  return useNavGroup<HTMLElement>(
    { kind: 'column', remember: true, current: firstCardKey, disabled: empty },
    { focusable: !empty }
  );
}

/** One control's key in a row: the row's id, then the part. */
export const railKey = (id: string, part: string | number) => `rail:${id}:${part}`;

export default memo(function Rail({ heading, titles, onSelect, onSeeAll, openLabel, noFlag, focusId = heading }: Props) {
  // Not a place to move to while empty — see ContinueRail.tsx. A row that
  // comes back to the card last on (NAV-MAP, agreed 2026-10-11).
  const { ref, focusKey } = useRailArea(titles.length === 0, titles[0] ? railKey(focusId, titles[0].id) : null);

  // Empty, still its element, unseen: the focus area measures it once, at
  // mount ("Component added without a node reference" otherwise). Same shape
  // as below, so React keeps the one element when there is something to show.
  if (titles.length === 0) {
    return (
      <FocusProvider value={focusKey}>
        <section className="rail" ref={ref} style={{ display: 'none' }} />
      </FocusProvider>
    );
  }

  const shown = titles.slice(0, RAIL_LIMIT);
  const hasMore = Boolean(onSeeAll) && (titles.length > shown.length || Boolean(openLabel));
  const label = openLabel ?? `See all ${titles.length}`;
  const open = () => onSeeAll?.(heading, titles);

  return (
    <FocusProvider value={focusKey}>
      <section className="rail" ref={ref} aria-label={heading}>
        {/* Every row's heading opens its list but Continue watching's (no Rail). */}
        {onSeeAll ? (
          <RailHeading
            heading={heading}
            count={titles.length}
            shown={shown.length}
            label={label}
            focusKey={railKey(focusId, 'heading')}
            onOpen={open}
          />
        ) : (
          <h2 className="rail-heading">{heading}</h2>
        )}
        <RailCards>
          {shown.map((title) => (
            <Card
              key={title.id}
              title={title}
              onSelect={onSelect}
              noFlag={noFlag}
              focusKey={railKey(focusId, title.id)}
            />
          ))}
          {/* At the end of the row: where you arrive having scrolled to the
              end, and it keeps the rail one straight line for a D-pad. */}
          {hasMore && (
            <FocusButton focusKey={railKey(focusId, 'see-all')} className="see-all-card" onSelect={open}>
              <span className="see-all-arrow">→</span>
              <span className="see-all-label">{label}</span>
            </FocusButton>
          )}
        </RailCards>
      </section>
    </FocusProvider>
  );
});
