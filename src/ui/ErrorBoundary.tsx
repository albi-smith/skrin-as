/**
 * What is on screen when the screen itself fails.
 *
 * A drawing error in React unmounts the whole tree. Skrin's window is
 * transparent so mpv can render behind it, which means an empty tree is not a
 * blank window but the desktop showing through, with nothing to say what
 * happened or how to leave. This catches the error, writes it to `app.log`, and
 * puts an opaque screen up in its place with three ways out.
 *
 * The buttons here are deliberately plain `<button>`s, the one place in the app
 * where that is right. The spatial navigation that `FocusButton` depends on
 * lives inside the tree that has just failed; a control that needed it could be
 * dead for exactly the reason this screen exists. Native focus, Enter, and the
 * arrow keys handled below work whatever went wrong above.
 */
import {
  Component,
  Fragment,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
  type RefObject,
} from 'react';
import { openLogFolder } from '../metadata/api';
import { powerAction } from './api';
import { capabilitiesNow } from '../capabilities';
import { openReportForm, sendReport, shareReport, showReport, type Report } from './report';
import { ReportFetchBody } from './ReportFetch';
import { useReportFetch } from './useReportFetch';
import { rawError } from './errors';
import { startDrawn } from '../starting';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
  /** Bumped by Try again, so the children are built from scratch. */
  attempt: number;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // console.error is forwarded to app.log by devlog.ts.
    console.error('the screen failed to draw:', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) {
      return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
    }
    return (
      <CrashScreen
        onRetry={() => this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }))}
      />
    );
  }
}

/** Arrow keys step between a row's buttons, so a remote can use them. */
function useArrowKeys(row: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const buttons = Array.from(row.current?.querySelectorAll('button') ?? []);
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const step =
        e.key === 'ArrowRight' || e.key === 'ArrowDown'
          ? 1
          : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
            ? -1
            : 0;
      if (step === 0 || buttons.length === 0) return;
      e.preventDefault();
      buttons[(at + step + buttons.length) % buttons.length].focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [row]);
}

/** The report a phone fetches from a TV (ReportFetch.tsx), with buttons that need nothing. */
function CrashFetch({ path, onClose }: { path: string; onClose: () => void }) {
  const row = useRef<HTMLDivElement>(null);
  const at = useReportFetch(path);
  const [note, setNote] = useState<string | null>(null);
  useArrowKeys(row);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'Backspace' && e.key !== 'BrowserBack') return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  return (
    <div className="crash-screen" role="alert">
      <h1>{at.title}</h1>
      <ReportFetchBody at={at} />
      <div className="crash-actions" ref={row}>
        <button type="button" className="btn-primary" autoFocus onClick={onClose}>
          Back
        </button>
        {at.again && (
          <button type="button" className="btn-secondary" onClick={at.again}>
            {at.state === 'none' || at.state === 'failed' ? 'Try again' : 'New code'}
          </button>
        )}
        <button
          type="button"
          className="btn-secondary"
          onClick={() =>
            void shareReport(path).catch((e: unknown) => setNote(`No app could be asked: ${rawError(e)}`))
          }
        >
          Other ways
        </button>
      </div>
      {note && <p className="crash-report">{note}</p>}
    </div>
  );
}

function CrashScreen({ onRetry }: { onRetry: () => void }) {
  const row = useRef<HTMLDivElement>(null);
  // Android has no folder to show, nor a place for the form: a phone fetches the
  // report from a TV, and elsewhere its share sheet does it all.
  const folders = capabilitiesNow()?.opens_folders;
  /** Send a report's outcome, said on this screen: it used to fail without a word. */
  const [report, setReport] = useState<{ made?: Report; text: string; fetch?: boolean } | null>(null);
  const pack = () => {
    setReport({ text: 'Packing the report…' });
    sendReport().then(setReport,
      (e: unknown) => {
        console.error('Send a report from the crash screen failed:', e);
        setReport({ text: `The report could not be made: ${rawError(e)}.${folders ? ' Open log folder has the logs; the report form can still be sent without them.' : ''}` });
      }
    );
  };

  // A start that failed is over too: "starting" must not lie over this.
  useEffect(() => startDrawn(), []);

  useArrowKeys(row);

  if (report?.fetch && report.made) {
    return <CrashFetch path={report.made.path} onClose={() => setReport(null)} />;
  }
  return (
    <div className="crash-screen" role="alert">
      <h1>Something went wrong</h1>
      <p>
        Skrin could not draw this screen. Nothing in your library was changed, and what went wrong
        is written to the log.
      </p>
      <div className="crash-actions" ref={row}>
        <button type="button" className="btn-primary" autoFocus onClick={onRetry}>
          Try again
        </button>
        {(folders || capabilitiesNow()?.shares_files) && (
          <button type="button" className="btn-secondary" onClick={pack}>
            Send a report
          </button>
        )}
        {folders && report && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void openReportForm().catch(() => undefined)}
          >
            Open the report form
          </button>
        )}
        {folders && report?.made && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void showReport(report.made!.path).catch(() => undefined)}
          >
            Show the file
          </button>
        )}
        {folders && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void openLogFolder().catch(() => undefined)}
          >
            Open log folder
          </button>
        )}
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void powerAction('close').catch(() => undefined)}
        >
          Close Skrin
        </button>
      </div>
      {report && <p className="crash-report">{report.text}</p>}
    </div>
  );
}
