import { describe, expect, it } from 'vitest';
import { waitingStart } from './waitingStart';

describe('the film waiting to start', () => {
  it('pressed twice opens once, for whichever answer comes first', () => {
    const waiting = waitingStart(() => 1);
    const first = waiting.begin('a');
    const again = waiting.begin('a');
    expect(again.take()).toBe(true);
    expect(first.take()).toBe(false);
    // Once it has opened, the same film is a new start.
    expect(waiting.begin('a').take()).toBe(true);
  });

  it('another film takes its place', () => {
    const waiting = waitingStart(() => 1);
    const first = waiting.begin('a');
    const second = waiting.begin('b');
    expect(first.wanted()).toBe(false);
    expect(first.take()).toBe(false);
    expect(second.take()).toBe(true);
  });

  it('leaving the page drops it, once, and an opened one is not dropped', () => {
    const waiting = waitingStart(() => 1);
    const start = waiting.begin('a');
    expect(waiting.drop()).toBe(true);
    expect(waiting.drop()).toBe(false);
    expect(start.take()).toBe(false);
    expect(waiting.begin('a').take()).toBe(true);
    expect(waiting.drop()).toBe(false);
  });

  it('is not started for another profile', () => {
    let who = 1;
    const waiting = waitingStart(() => who);
    const asked = waiting.begin('a');
    who = 2;
    expect(asked.wanted()).toBe(false);
    const theirs = waiting.begin('a');
    expect(asked.take()).toBe(false);
    expect(theirs.take()).toBe(true);
  });
});
