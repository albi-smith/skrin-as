import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

const never = () => new Promise<never>(() => undefined);
const child = { id: 2, name: 'Ben', is_child: true };
let answers: Record<string, () => unknown>;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  answers = {
    list_profiles: () => [{ id: 1, name: 'Ann', is_child: false }, child],
    current_profile: () => 2,
    profile_roots: () => [7],
  };
  invoke.mockImplementation(async (cmd: string) => answers[cmd]());
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it.each(['list_profiles', 'current_profile', 'profile_roots'])(
  '%s refused, then unanswered: nobody goes on until it is known that this is a child',
  async (cmd) => {
    const real = answers[cmd];
    answers[cmd] = () => Promise.reject(new Error('locked'));
    const { loadProfiles, currentProfile, profilesNow } = await import('./profiles');
    let went = false;
    void loadProfiles().then(() => (went = true));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(went).toBe(false);
    answers[cmd] = never;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(went).toBe(false);
    answers[cmd] = real;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(went).toBe(true);
    expect(currentProfile()?.is_child).toBe(true);
    expect(profilesNow().roots).toEqual([7]);
  }
);

it('a read held up by a lost answer does not undo a later one', async () => {
  const { loadProfiles, profilesNow } = await import('./profiles');
  let late: (v: unknown) => void = () => undefined;
  answers.profile_roots = () => new Promise((ok) => (late = ok));
  const old = loadProfiles();
  await vi.advanceTimersByTimeAsync(0);
  answers.current_profile = () => 1;
  await loadProfiles();
  late([7]);
  await old;
  expect(profilesNow().current).toBe(1);
});
