/**
 * Send a report (report.rs): every session's logs and the equipment check in
 * one zip, with names and addresses replaced. Skrin sends nothing itself.
 *
 * On a computer the zip goes to Downloads and the user attaches it to the
 * bug-report form. The press only saves it and says where it is — the form and
 * the file manager open on their own presses, because the browser opening at
 * once covered the note saying which file to attach (owner, 2026-10-24). On
 * Android there is no folder to show. A TV seldom has an app that takes a file,
 * so a phone fetches it from Skrin over the home network (ReportFetch.tsx); on
 * a phone or a tablet it goes to the system's share sheet.
 */
import { invoke } from '@tauri-apps/api/core';
import { capabilitiesNow } from '../capabilities';
import { onTelevision, openLink } from './links';

export const BUG_REPORT_FORM = 'https://github.com/basswaves/skrin/issues/new?template=bug_report.yml';

const WHAT_GOES_IN =
  'It holds what Skrin wrote down this time and the last times it ran, so it can be sent after a ' +
  'fault even if Skrin has been restarted since, and the equipment check (screens, sound devices, ' +
  'graphics card). The names of your films, folders, servers and accounts, and network addresses, are ' +
  'replaced by stand-ins such as “name3”. Skrin sends nothing itself: ';

/** Said before the press: what goes in, and what does not happen. */
export const reportWords = (shares: boolean): string =>
  shares
    ? `Send a report packs one file for a bug report. ${WHAT_GOES_IN}on a TV you fetch the file with your phone, elsewhere you choose the app that takes it.`
    : `Send a report saves one zip in your Downloads folder. ${WHAT_GOES_IN}it says where the file is, then you open the bug-report form and attach the file there.`;

export interface Report {
  path: string;
  files: string[];
}

/** Pack and save the zip. Opens nothing. */
export function makeReport(): Promise<Report> {
  return invoke<Report>('make_report');
}

/** The system's share sheet, for an app of the user's choice to take the zip. */
export function shareReport(path: string): Promise<void> {
  return invoke<void>('plugin:storage|share', { path, title: 'Skrin report' });
}

/**
 * Pack the report and hand it on as this device can. `fetch`: a TV, where the
 * caller shows the card a phone fetches it by.
 */
export async function sendReport(): Promise<{ made: Report; text: string; fetch: boolean }> {
  const made = await makeReport();
  if (!capabilitiesNow()?.shares_files) return { made, text: reportSaved(made), fetch: false };
  if (await onTelevision()) return { made, text: 'The report is packed.', fetch: true };
  await shareReport(made.path);
  return { made, text: 'The report is packed. Choose the app that should take it.', fetch: false };
}

/** The report as it is handed out on the home network (report/serve.rs). */
export interface Handing {
  state: 'open' | 'locked' | 'expired' | 'stopped';
  url: string;
  visited: boolean;
  fetched: boolean;
}

/** This device's addresses at home, a VPN's left out (StoragePlugin.kt). */
export async function homeAddresses(): Promise<string[]> {
  return (await invoke<{ addresses: string[] }>('plugin:storage|home_addresses')).addresses;
}

/** Hand the zip out, with a new code. `null`: this device is on no network. */
export function serveReport(path: string, addresses: string[]): Promise<Handing | null> {
  return invoke<Handing | null>('report_serve_start', { path, addresses });
}

export function servingReport(): Promise<Handing | null> {
  return invoke<Handing | null>('report_serve_status');
}

export function stopServing(): Promise<void> {
  return invoke<void>('report_serve_stop');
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
