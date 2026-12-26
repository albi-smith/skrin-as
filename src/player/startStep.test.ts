import { expect, it } from 'vitest';
import type { FilmStartPlayer } from './filmStart';
import { notingSteps, startStepNow } from './startStep';

it('names the step that has not answered, and none once it has or has failed', async () => {
  let answer: () => void = () => undefined;
  const player = notingSteps({
    startEngine: () => new Promise<void>((ok) => (answer = ok)),
    hintHdr: () => Promise.reject(new Error('no')),
    hasMpv: () => true,
  } as unknown as FilmStartPlayer);
  expect(player.hasMpv()).toBe(true);
  expect(startStepNow()).toBeNull();
  const engine = player.startEngine();
  expect(startStepNow()).toBe('startEngine');
  answer();
  await engine;
  expect(startStepNow()).toBeNull();
  await expect(player.hintHdr()).rejects.toThrow('no');
  expect(startStepNow()).toBeNull();
});

it('a step of the film before, answered late, leaves the new one named', async () => {
  const answers: (() => void)[] = [];
  const player = notingSteps({
    startEngine: () => new Promise<void>((ok) => answers.push(ok)),
    resetSpeed: () => new Promise<void>((ok) => answers.push(ok)),
  } as unknown as FilmStartPlayer);
  const old = player.startEngine();
  void player.resetSpeed();
  answers[0]();
  await old;
  expect(startStepNow()).toBe('resetSpeed');
});
