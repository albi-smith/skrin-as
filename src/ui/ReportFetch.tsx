/**
 * A TV's report, fetched by a phone (report/serve.rs): a QR code and an address
 * short enough to type, handed out while this is on the screen and never else.
 *
 * Two places show it. In Settings it is a card on the focus engine
 * (`ReportCard`). The crash screen draws the same words with buttons of its own
 * (ErrorBoundary.tsx): the engine lives in the tree that has just failed.
 */
import { useState } from 'react';
import Dialog from './Dialog';
import FocusButton from './FocusButton';
import FocusGroup from './FocusGroup';
import { userError } from './errors';
import { shareReport } from './report';
import { useReportFetch, type Fetching } from './useReportFetch';

/** The code, the address and the words, without buttons. */
export function ReportFetchBody({ at }: { at: Fetching }) {
  return (
    <div className="report-fetch">
      {at.url && (
        <div className="link-card-body">
          {at.qr && <img className="simkl-qr" src={at.qr} alt="QR code for the address" />}
          <p className="link-card-url">{at.url}</p>
        </div>
      )}
      <div role="status">
        {at.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </div>
  );
}

const CLOSE = 'report-close';

export default function ReportCard({ path, onClose }: { path: string; onClose: () => void }) {
  const at = useReportFetch(path);
  const [note, setNote] = useState<string | null>(null);
  const other = () =>
    void shareReport(path).catch((e: unknown) => setNote(`No app could be asked: ${userError(e)}`));
  return (
    <Dialog
      title={at.title}
      label="Get the report on your phone"
      size="medium"
      className="report-card"
      current={CLOSE}
      onClose={onClose}
      foot={
        <FocusGroup kind="row" className="dialog-buttons">
          <FocusButton focusKey={CLOSE} className="btn-primary" onSelect={onClose}>
            Close
          </FocusButton>
          {at.again && (
            <FocusButton focusKey="report-again" className="btn-secondary" onSelect={at.again}>
              {at.state === 'none' || at.state === 'failed' ? 'Try again' : 'New code'}
            </FocusButton>
          )}
          <FocusButton focusKey="report-other" className="btn-secondary" onSelect={other}>
            Other ways
          </FocusButton>
        </FocusGroup>
      }
    >
      <ReportFetchBody at={at} />
      {note && <p className="settings-warn">{note}</p>}
    </Dialog>
  );
}
