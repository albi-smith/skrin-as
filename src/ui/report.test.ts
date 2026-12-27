/** Send a report says which file to attach, and opens nothing by itself. */
import { describe, expect, it, vi } from 'vitest';

const opened: string[] = [];
const asked: { command: string; args: unknown }[] = [];
let shares = false;
vi.mock('../capabilities', () => ({ capabilitiesNow: () => ({ shares_files: shares, opens_folders: !shares }) }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string, args: unknown) => {
    asked.push({ command, args });
    return command === 'make_report'
      ? { path: 'C:\\Users\\you\\Downloads\\skrin-report-1.zip', files: ['app.log', 'mpv.log'] }
      : null;
  }),
}));
let tv = false;
vi.mock('./links', () => ({
  openLink: vi.fn(async (url: string) => void opened.push(url)),
  onTelevision: vi.fn(async () => tv),
}));

const { reportSaved, reportWords, sendReport, sessions, splitReportPath } = await import('./report');

describe('Send a report', () => {
  it('saves the zip without opening the form', async () => {
    const { made, text } = await sendReport();
    expect(made.path).toMatch(/skrin-report-1\.zip$/);
    expect(text).toMatch(/^Saved /);
    expect(opened).toEqual([]);
    expect(asked.map((a) => a.command)).toEqual(['make_report']);
  });

  it('goes to the share sheet where there is no folder to show', async () => {
    shares = true;
    asked.length = 0;
    const { made, text } = await sendReport();
    shares = false;
    expect(asked.map((a) => a.command)).toEqual(['make_report', 'plugin:storage|share']);
    expect(asked[1].args).toMatchObject({ path: made.path });
    expect(text).not.toMatch(/Downloads|attach/);
  });

  it('waits for a phone to fetch it on a TV, and asks no app', async () => {
    shares = tv = true;
    asked.length = 0;
    const { fetch } = await sendReport();
    shares = tv = false;
    expect(fetch).toBe(true);
    expect(asked.map((a) => a.command)).toEqual(['make_report']);
  });

  it('says before the press that earlier sessions are in it and names are not', () => {
    for (const words of [reportWords(true), reportWords(false)]) {
      expect(words).toMatch(/even if Skrin has been restarted since/);
      expect(words).toMatch(/replaced by stand-ins/);
      expect(words).toMatch(/Skrin sends nothing itself/);
    }
    expect(reportWords(true)).not.toMatch(/Downloads/);
  });

  it('says how many sessions it holds, not a list of files', () => {
    expect(sessions(['app.log', 'mpv.log', 'summary.txt'])).toBe('this session');
    expect(sessions(['app.log', 'app.previous.log', 'mpv.previous.log'])).toBe('this session and the one before it');
    expect(sessions(['app.log', 'app.previous.log', 'app.previous-2.log'])).toBe('this session and the 2 before it');
  });

  it('names the file and its folder, and says to attach it', () => {
    const said = reportSaved({
      path: 'C:\\Users\\you\\Downloads\\skrin-report-1.zip',
      files: ['app.log', 'mpv.log'],
    });
    expect(said).toMatch(/^Saved skrin-report-1\.zip in C:\\Users\\you\\Downloads \(this session\)/);
    expect(said).toMatch(/attach this file/);
  });

  it('splits a Linux path too', () => {
    expect(splitReportPath('/home/you/Downloads/r.zip')).toEqual({
      name: 'r.zip',
      folder: '/home/you/Downloads',
    });
  });
});
