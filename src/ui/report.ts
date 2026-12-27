/**
 * Send a report (report.rs): every session's logs and the equipment check in
 * one zip, with names and addresses replaced. Skrin sends nothing itself.
 *
 * On a computer the zip goes to Downloads and the user attaches it to the
 * bug-report form. The press only saves it and says where it is — the form and
 * the file manager open on their own presses, because the browser opening at
 * once covered the note saying which file to attach (owner, 2026-10-24). On
 * Android there is no folder to show: the zip goes to the system's share sheet.
 */
import { invoke } from '@tauri-apps/api/core';
import { capabilitiesNow } from '../capabilities';
import { openLink } from './links';

export const BUG_REPORT_FORM = 'https://github.com/basswaves/skrin/issues/new?template=bug_report.yml';

const WHAT_GOES_IN =
  'It holds what Skrin wrote down this time and the last times it ran, so it can be sent after a ' +
  'fault even if Skrin has been restarted since, and the equipment check (screens, sound devices, ' +
  'graphics card). The names of your films, folders, servers and accounts, and network addresses, are ' +
  'replaced by stand-ins such as “name3”. Skrin sends nothing itself: ';

/** Said before the press: what goes in, and what does not happen. */
export const reportWords = (shares: boolean): string =>
  shares
    ? `Send a report packs one file for a bug report. ${WHAT_GOES_IN}you choose the app that takes the file, such as mail or a cloud drive.`
    : `Send a report saves one zip in your Downloads folder. ${WHAT_GOES_IN}it says where the file is, then you open the bug-report form and attach the file there.`;

export interface Report {
  path: string;
  files: string[];
}

/** Pack and save the zip. Opens nothing. */
export function makeReport(): Promise<Report> {
  return invoke<Report>('make_report');
}

/** Pack the report and, on Android, hand it to an app of the user's choice. */
export async function sendReport(): Promise<{ made: Report; text: string }> {
  const made = await makeReport();
  if (!capabilitiesNow()?.shares_files) return { made, text: reportSaved(made) };
  await invoke<void>('plugin:storage|share', { path: made.path, title: 'Skrin report' });
  return { made, text: 'The report is packed. Choose the app that should take it.' };
}

/** Select the saved zip in the file manager. */
export function showReport(path: string): Promise<void> {
  return invoke('show_report', { path });
}

export function openReportForm(): Promise<void> {
  return openLink(BUG_REPORT_FORM);
}

/** The file's name and the folder it is in, as the file manager shows them. */
export function splitReportPath(path: string): { name: string; folder: string } {
  const at = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
  return at < 0 ? { name: path, folder: '' } : { name: path.slice(at + 1), folder: path.slice(0, at) };
}

/** "this session and the 3 before it": how far back the report goes. */
export function sessions(files: string[]): string {
  const before = files.filter((f) => /^app\.previous/.test(f)).length;
  if (before === 0) return 'this session';
  return before === 1 ? 'this session and the one before it' : `this session and the ${before} before it`;
}

/** What is said once the zip is saved: which file, where, and what to do with it. */
export function reportSaved(made: Report): string {
  const { name, folder } = splitReportPath(made.path);
  return (
    `Saved ${name} in ${folder || 'Skrin’s data folder'} (${sessions(made.files)}). ` +
    'Open the report form, describe what happened, and attach this file to it.'
  );
}
