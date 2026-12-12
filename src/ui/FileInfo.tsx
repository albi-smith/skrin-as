/**
 * The file's details on a title's page, folded away until asked for: the
 * button and the list it opens, which a page may put in two places (a film's
 * button stands beside the File heading, the list under all the marks). Its name,
 * folder, size, container, bitrate and languages (aboutTitle.ts), from what
 * the scan and the probe read. The text can be selected and copied.
 */
import { useEffect, useState, type ReactNode } from 'react';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import type { Arrow } from './focusModel';
import Icon from './Icon';
import { fileFacts } from './badges';
import { fileInfoRows, type FileInfoRow } from './aboutTitle';

interface Props {
  /** The page's area key (TitleDetail.tsx). */
  focusKey: string;
  /** The file Play would start; nothing is shown without one. */
  fileId: number | null;
  /** "film" or "episode": what the button names. */
  what: string;
  /** Arrows that go past the button (a show's: Down goes on to the seasons). */
  passOver?: Arrow[];
  /** What the page's marks leave out, listed after the file's own rows. */
  more?: FileInfoRow[];
}

export function useFileInfo({ focusKey, fileId, what, passOver, more = [] }: Props): { button: ReactNode; list: ReactNode } {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<{ fileId: number; rows: FileInfoRow[] } | null>(null);

  useEffect(() => {
    if (!open || fileId === null) return;
    let cancelled = false;
    fileFacts(fileId)
      .then((facts) => !cancelled && facts && setRows({ fileId, rows: fileInfoRows(facts) }))
      .catch((e) => console.warn('file details not read', e));
    return () => {
      cancelled = true;
    };
  }, [open, fileId]);

  if (fileId === null) return { button: null, list: null };
  const shown = rows?.fileId === fileId ? rows.rows : null;
  return {
    button: (
      <FocusGroup kind="row" focusKey={focusKey} passOver={passOver}>
        <FocusButton
          className="file-info-button"
          label={`${open ? 'Hide' : 'Show'} the ${what}'s file details`}
          onSelect={() => setOpen(!open)}
        >
          File details
          <Icon name={open ? 'up' : 'down'} />
        </FocusButton>
      </FocusGroup>
    ),
    list: open && shown && (
      <dl className="file-info-list">
        {[...shown, ...more].map((row) => (
          <div className="file-info-row" key={row.heading}>
            <dt>{row.heading}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    ),
  };
}
