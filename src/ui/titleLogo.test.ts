import { describe, expect, it } from 'vitest';
import { tooDark } from './titleLogo';

const logo = (...parts: [count: number, rgba: [number, number, number, number]][]) =>
  new Uint8ClampedArray(parts.flatMap(([n, rgba]) => Array.from({ length: n }, () => rgba).flat()));

describe('tooDark', () => {
  it('a black logo, and a black one with a little red', () => {
    expect(tooDark(logo([100, [0, 0, 0, 255]], [300, [0, 0, 0, 0]]))).toBe(true);
    expect(tooDark(logo([80, [10, 10, 30, 255]], [20, [200, 20, 20, 255]]))).toBe(true);
  });
  it('not a white or gold one, nor a light one with a dark edge', () => {
    expect(tooDark(logo([100, [255, 255, 255, 255]]))).toBe(false);
    expect(tooDark(logo([100, [230, 170, 40, 255]]))).toBe(false);
    expect(tooDark(logo([50, [240, 240, 240, 255]], [50, [0, 0, 0, 255]]))).toBe(false);
  });
  it('not a picture with nothing solid in it', () => {
    expect(tooDark(logo([50, [0, 0, 0, 0]]))).toBe(false);
  });
});
