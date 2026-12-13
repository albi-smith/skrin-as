/**
 * Settings → Home: the order of Home's rows and which show (owner's F5,
 * round 14, D3 option A). Each row is a line with Move up, Move down and
 * Shown, the same by mouse, keyboard and remote; "Put back as it was" when
 * anything differs. Home follows at once (homeLayout.ts).
 *
 * A button keeps its focus key when its row moves, so the ring goes with the
 * row: Move up pressed five times walks the row up five places.
 */
import FocusButton from './FocusButton';
import { SetRow, Tick } from './ChoiceRow';
import Icon from './Icon';
import {
  HOME_ROW_NAMES,
  DEFAULT_HOME_ROWS,
  isDefaultLayout,
  moveRow,
  setHomeLayout,
  showRow,
  useHomeLayout,
} from './homeLayout';

const WORDS =
  'The rows on Home, top to bottom. Move a row up or down, or hide it. A row with nothing in it stays out of sight anyway.';

export default function HomeLayoutSection() {
  const rows = useHomeLayout();
  return (
    <section className="settings-section">
      <h2>Home</h2>
      <div className="home-layout">
        {rows.map((row, i) => (
          <SetRow
            key={row.kind}
            label={HOME_ROW_NAMES[row.kind]}
            className={`home-layout-row ${row.hidden ? 'is-hidden' : ''}`}
            title="Home"
            note={WORDS}
          >
            <FocusButton
              focusKey={`home-row:${row.kind}:up`}
              label="Move up"
              title="Move up"
              className={`row-disc ${i === 0 ? 'at-end' : ''}`}
              onSelect={() => void setHomeLayout(moveRow(rows, row.kind, -1))}
            >
              <span className="disc">
                <Icon name="up" />
              </span>
            </FocusButton>
            <FocusButton
              focusKey={`home-row:${row.kind}:down`}
              label="Move down"
              title="Move down"
              className={`row-disc ${i === rows.length - 1 ? 'at-end' : ''}`}
              onSelect={() => void setHomeLayout(moveRow(rows, row.kind, 1))}
            >
              <span className="disc">
                <Icon name="down" />
              </span>
            </FocusButton>
            {/* One button, one press, drawn as the two it chooses between. */}
            <FocusButton
              focusKey={`home-row:${row.kind}:shown`}
              label={row.hidden ? 'Hidden' : 'Shown'}
              pressed={!row.hidden}
              className="set-switch"
              onSelect={() => void setHomeLayout(showRow(rows, row.kind, row.hidden))}
            >
              <span className={row.hidden ? '' : 'on'}>
                {!row.hidden && <Tick />}
                Shown
              </span>
              <span className={row.hidden ? 'on' : ''}>
                {row.hidden && <Tick />}
                Hidden
              </span>
            </FocusButton>
          </SetRow>
        ))}
      </div>
      {!isDefaultLayout(rows) && (
        <FocusButton
          focusKey="home-layout-reset"
          className="btn-secondary"
          onSelect={() => void setHomeLayout(DEFAULT_HOME_ROWS.map((kind) => ({ kind, hidden: false })))}
        >
          Put back as it was
        </FocusButton>
      )}
    </section>
  );
}
