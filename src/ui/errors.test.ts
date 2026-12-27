import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeError, withoutQueries } from './errors';
import { count, endsAtLabel } from './format';

const system = vi.hoisted(() => ({ name: null as string | null }));
vi.mock('../capabilities', () => ({
  capabilitiesNow: () => (system.name ? { system: system.name } : null),
}));

describe('describeError', () => {
  afterEach(() => {
    system.name = null;
  });

  it('names a missing path without the Windows error number', () => {
    expect(describeError('The system cannot find the path specified. (os error 3)')).toMatch(
      /isn’t there/
    );
  });

  it('tells an unreachable network drive apart from a missing file', () => {
    expect(describeError('The network path was not found. (os error 53)')).toMatch(/network drive/);
  });

  it('reads Linux errors by their words, not the numbers Windows uses for other things', () => {
    // Linux's 5 is a failed read; on Windows 5 is "access denied".
    expect(describeError('Input/output error (os error 5)')).toMatch(/did not answer/);
    expect(describeError('Permission denied (os error 13)')).toMatch(/refused access/);
    expect(describeError('No such file or directory (os error 2)')).toMatch(/isn’t there/);
    expect(describeError('No route to host (os error 113)')).toMatch(/network drive/);
    // Windows, in another language: the number is what is matched.
    expect(describeError('Ingen tilgang. (os error 5)')).toMatch(/refused access/);
  });

  it('says which system refused access, in its own words', () => {
    // Not known yet: Windows, as everything was first written for it.
    expect(describeError('Ingen tilgang. (os error 5)')).toMatch(/^Windows .*File Explorer/);
    system.name = 'Linux';
    expect(describeError('Permission denied (os error 13)')).toMatch(/^Linux .*file manager/);
    // Android runs a Linux too, but its apps have permissions, not accounts.
    system.name = 'Android';
    const android = describeError('Permission denied (os error 13)');
    expect(android).toMatch(/^Android refused access/);
    expect(android).not.toMatch(/Windows|File Explorer|account/);
  });

  it('reads an HTTP status', () => {
    expect(describeError(new Error('TMDB /search/movie failed: HTTP 401'))).toMatch(/TMDB key/);
    expect(describeError(new Error('TVmaze search failed: HTTP 503'))).toMatch(/its end/);
  });

  it('names the host a connection failure was to, never "the internet"', () => {
    expect(describeError('error sending request for url (https://api.tvmaze.com/x?q=a)')).toBe(
      'Couldn’t reach api.tvmaze.com. Check the connection and try again.'
    );
    expect(describeError('dns error')).not.toMatch(/internet/);
  });

  it('never shows a query string, where keys travel', () => {
    const raw = 'Film: TMDB said (https://api.example.org/3/search/movie?api_key=SECRET&query=x) no';
    expect(withoutQueries(raw)).toBe('Film: TMDB said (https://api.example.org/3/search/movie) no');
    expect(describeError(raw)).not.toMatch(/SECRET/);
  });

  it('shows anything it does not recognise as it is, minus the prefix', () => {
    expect(describeError(new Error('Error: the moon is made of cheese'))).toBe(
      'the moon is made of cheese'
    );
    expect(describeError('')).toBe('Something went wrong.');
  });
});

describe('count', () => {
  it('uses the singular for one and the plural otherwise', () => {
    expect(count(1, 'file')).toBe('1 file');
    expect(count(0, 'file')).toBe('0 files');
    expect(count(3, 'episode')).toBe('3 episodes');
    expect(count(2, 'library', 'libraries')).toBe('2 libraries');
  });
});

describe('endsAtLabel', () => {
  it('adds what is left to the clock', () => {
    const now = new Date(2026, 8, 28, 21, 0, 0).getTime();
    const label = endsAtLabel(600, 600 + 100 * 60, now);
    // In the viewer's own clock format, so either "22:40" or "10:40 PM" —
    // GitHub's runners are set to US English, this PC to 24 hours.
    expect(label).toMatch(/^(22|10).40/);
  });

  it('says nothing until the length is known', () => {
    expect(endsAtLabel(null, 3600, 0)).toBeNull();
    expect(endsAtLabel(10, null, 0)).toBeNull();
  });
});

describe('a network drive’s refusal', () => {
  it('distinguishes an incomplete sign-in from an unreachable drive or a rejected password', () => {
    const reason = 'Invalid state: SMB session setup succeeded before SSPI authentication completed.';
    for (const prefix of ['Could not reach nas', 'Skrin could not ask nas for its shares']) {
      const shown = describeError(`${prefix}: ${reason}`);
      expect(shown).toContain('answered, but Skrin couldn’t verify the sign-in');
      expect(shown).not.toMatch(/guest|password|SSPI|could not reach/i);
    }
  });

  const smb = (code: string, name = 'Some Status') =>
    `Server returned an error message with status: ${name} (0x${code}).`;

  it('names the shared folder that is not there, never the raw status', () => {
    const shown = describeError(
      `could not read smb://laptop/Users\\someone\\Downloads: ${smb('c00000cc', 'Bad Network Name')}`
    );
    expect(shown).toBe(
      'laptop has no shared folder called “Users”. Pick one of the folders it shares, or share the folder on laptop first.'
    );
    expect(shown).not.toMatch(/0xc|status/i);
  });

  it('says a wrong user name or password, a locked user and a closed connection in words', () => {
    expect(describeError(`Could not reach nas: ${smb('c000006d')}`)).toBe(
      'nas did not accept that user name and password.'
    );
    expect(describeError(`could not read smb://nas/films/A: ${smb('c0000234')}`)).toMatch(/locked on nas/);
    expect(describeError(`could not read smb://nas/films: ${smb('c000035c')}`)).toBe(
      'nas closed the connection. Try again.'
    );
    expect(describeError(`Skrin could not ask nas for its shares: ${smb('c000006e')}`)).toMatch(
      /^nas does not let that user sign in over the network/
    );
  });

  it('says a refused guest session as a wrong user name, never as the library’s text (#46)', () => {
    const raw =
      'Could not reach 192.168.1.1: Unexpected Message, Message not signed or encrypted, but signing is required for the session!';
    expect(describeError(raw)).toBe('192.168.1.1 did not accept that user name and password.');
    expect(describeError('192.168.1.1 needs a sign-in first: sign-in not accepted: the server offered only a guest session')).toBe(
      '192.168.1.1 did not accept that user name and password.'
    );
    expect(describeError(raw)).not.toMatch(/signed|signing|Unexpected/i);
  });

  it('never blames the password when the server signs nothing (INBOX 89)', () => {
    const why = 'sign-in stopped by Skrin: the server does not sign its replies';
    for (const [raw, server] of [
      [`Could not reach 192.168.1.20:4450: ${why}`, '192.168.1.20:4450'],
      [`Skrin could not ask nas for its shares: ${why}`, 'nas'],
      [`could not read smb://nas/films: ${why}`, 'nas'],
    ]) {
      const shown = describeError(raw);
      expect(shown.startsWith(`${server} answered, but it does not sign its replies`)).toBe(true);
      expect(shown).toContain('does not mean that your user name or password is wrong');
      expect(shown).not.toMatch(/did not accept|could not reach/i);
    }
  });

  it('does not call one unsigned reply during a read a wrong password (R27-03)', () => {
    const raw =
      'could not read smb://nas/films/x.mkv: Unexpected Message, Message not signed or encrypted, but signing is required for the session!';
    expect(describeError(raw)).not.toMatch(/did not accept that user name/);
  });

  it('tells a wrong password, a closed account and a refused list apart (INBOX 89)', () => {
    // As the library writes them: a name and the code, or the code alone.
    const named = { c000006d: 'Logon Failure', c0000234: 'User Account Locked Out', c0000022: 'Access Denied' };
    const signIn = (code: string) => {
      const name = named[code as keyof typeof named];
      const status = name ? `${name} (0x${code})` : `0x${code}`;
      return describeError(`nas:4450 refused the sign-in: Unexpected message status: ${status}.`);
    };
    expect(signIn('c000006d')).toBe('nas:4450 did not accept that user name and password.');
    expect(signIn('c0000072')).toBe('That user is switched off on nas:4450. Use another user, or switch it on there.');
    expect(signIn('c0000234')).toMatch(/^That user is locked on nas:4450/);
    expect(signIn('c0000224')).toMatch(/has to be changed first/);
    expect(signIn('c000006e')).toMatch(/^nas:4450 does not let that user sign in over the network/);
    expect(signIn('c0000022')).toMatch(/^nas:4450 does not let that user sign in\./);
    expect(
      describeError('nas:4450 refused the sign-in: sign-in not accepted: the server offered only a guest session')
    ).toBe('nas:4450 did not accept that user name and password.');
    for (const why of [smb('c0000022'), smb('c00000cc', 'Bad Network Name'), 'the server will not list its shares']) {
      const shown = describeError(`nas will not list its shares for this user: ${why}`);
      expect(shown).toMatch(/^nas let Skrin in, but does not show this user which folders it shares\./);
      expect(shown).not.toMatch(/password|status/i);
    }
  });

  it('keeps the code of one it has no words for, for a report', () => {
    expect(describeError(`could not read smb://nas/films: ${smb('c0000999')}`)).toBe(
      'nas refused with an error Skrin has no words for yet (code 0xc0000999). Try again, or send a report.'
    );
  });
});
