import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { askUntilAnswered, atMost } from './askAgain';

const never = () => new Promise<never>(() => undefined);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('asks again after a lost answer, and the first one to come counts', async () => {
  const ask = vi.fn<() => Promise<string>>().mockImplementationOnce(never).mockResolvedValue('yes');
  const answer = askUntilAnswered('it', ask);
  await vi.advanceTimersByTimeAsync(2_000);
  await expect(answer).resolves.toBe('yes');
  await vi.advanceTimersByTimeAsync(300_000);
  expect(ask).toHaveBeenCalledTimes(2);
});

it('a slow device is asked five times in the first minute or so, then once a minute', async () => {
  const ask = vi.fn(never);
  void askUntilAnswered('it', ask);
  await vi.advanceTimersByTimeAsync(62_000);
  expect(ask).toHaveBeenCalledTimes(6);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(ask).toHaveBeenCalledTimes(16);
});

it('a refusal is an answer', async () => {
  const ask = vi.fn(() => Promise.reject(new Error('no')));
  await expect(askUntilAnswered('it', ask)).rejects.toThrow('no');
  await vi.advanceTimersByTimeAsync(300_000);
  expect(ask).toHaveBeenCalledTimes(1);
});

it('atMost goes on when nothing comes, at once when it does, and passes a refusal on', async () => {
  let gone = false;
  void atMost(5_000, 'it', never()).then(() => (gone = true));
  await vi.advanceTimersByTimeAsync(4_999);
  expect(gone).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(gone).toBe(true);
  await atMost(5_000, 'it', Promise.resolve());
  await expect(atMost(5_000, 'it', Promise.reject(new Error('no')))).rejects.toThrow('no');
});
