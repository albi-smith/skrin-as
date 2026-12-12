import { describe, expect, it } from 'vitest';
import { frameWidth, numberFits, resolutionMark, ROOM, sourceMark, speakersOf } from './factMarks';

const count = (layout: string) => {
  const all = speakersOf(layout) ?? [];
  return [
    all.filter((s) => !s.sub && !s.high).length,
    all.filter((s) => s.sub).length,
    all.filter((s) => s.high).length,
  ];
};

describe('speakersOf', () => {
  it('draws as many speakers as the layout’s name says, odd ones too', () => {
    expect(count('mono')).toEqual([1, 0, 0]);
    expect(count('stereo')).toEqual([2, 0, 0]);
    expect(count('quad')).toEqual([4, 0, 0]);
    expect(count('hexagonal')).toEqual([6, 0, 0]);
    for (const [name, beds, subs, high = 0] of [
      ['2.1', 2, 1],
      ['4.1', 4, 1],
      ['5.0(side)', 5, 0],
      ['5.1', 5, 1],
      ['5.1(side)', 5, 1],
      ['6.1', 6, 1],
      ['7.1', 7, 1],
      ['7.1(wide)', 7, 1],
      ['5.1.2', 5, 1, 2],
      ['7.1.4', 7, 1, 4],
      ['9.1.4', 9, 1, 4],
    ] as const) {
      expect(count(name), name).toEqual([beds, subs, high]);
    }
  });

  it('puts 5.1’s surrounds at the sides or behind, as the file says', () => {
    const lowest = (layout: string) => Math.max(...speakersOf(layout)!.map((s) => s.y));
    expect(lowest('5.1')).toBe(1);
    expect(lowest('5.1(side)')).toBeLessThan(0.7);
  });

  it('draws no room when the file does not say where its channels go', () => {
    for (const layout of [null, undefined, '', 'unknown', '6 channels', '6 channels (FL+FR)']) {
      expect(speakersOf(layout)).toBeNull();
    }
  });

  it('keeps every speaker of a smaller track on the room’s own places', () => {
    const places = new Set(ROOM.map((s) => `${s.x},${s.y}`));
    for (const s of speakersOf('5.1(side)')!) if (!s.sub) expect(places).toContain(`${s.x},${s.y}`);
  });
});

describe('resolutionMark', () => {
  it('splits a resolution into what is written large and small', () => {
    expect(resolutionMark('4K UHD')).toMatchObject({ lines: '4K', scan: '', grade: 'UHD' });
    expect(resolutionMark('1080p')).toMatchObject({ lines: '1080', scan: 'p', grade: 'HD' });
    expect(resolutionMark('1080i')).toMatchObject({ lines: '1080', scan: 'i', grade: 'HD' });
    expect(resolutionMark('576i')).toMatchObject({ lines: '576', scan: 'i', grade: 'SD' });
  });
});

describe('sourceMark', () => {
  it('draws a disc, a download or an aerial, and only for one', () => {
    expect(sourceMark('UHD Blu-ray remux')).toMatchObject({ from: 'disc', name: 'UHD Blu-ray', detail: 'remux' });
    expect(sourceMark('DVD disc')).toMatchObject({ from: 'disc', name: 'DVD', detail: 'disc' });
    expect(sourceMark('WEB-DL')).toMatchObject({ from: 'web', name: 'WEB-DL', detail: null });
    expect(sourceMark('HDTV')).toMatchObject({ from: 'broadcast', name: 'HDTV' });
    expect(sourceMark('Screener')).toMatchObject({ from: 'other', name: 'Screener' });
  });
});

describe('the picture’s frame', () => {
  it('has the film’s own proportions, up to a limit', () => {
    expect(frameWidth(2.39)).toBe(2.39);
    expect(frameWidth(1.37)).toBe(1.37);
    expect(frameWidth(9)).toBe(4);
    expect(frameWidth(0.1)).toBe(0.5);
  });

  it('holds its number only where it fits', () => {
    expect(numberFits(1.78)).toBe(true);
    expect(numberFits(1.33)).toBe(false);
    expect(numberFits(1)).toBe(false);
    expect(numberFits(0.5625)).toBe(false);
  });
});
