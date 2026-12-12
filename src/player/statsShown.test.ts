import { describe, expect, it } from 'vitest';
import type { StatGroup } from './stats';
import { areasOf, filmAndHere, shownRow, whyName } from './statsShown';

describe('shownRow', () => {
  const say = (label: string, value: string, group?: string, note?: string) => {
    const s = shownRow({ label, value, note }, group);
    return [s.name, s.main, s.raw];
  };

  it('says the plain word first and the term after it', () => {
    expect(say('Pixel format', 'p010', 'Source', '10-bit · in a d3d11 surface')).toEqual(['Colour depth', '10-bit', 'p010']);
    expect(say('Video codec', 'hevc')).toEqual(['Video codec', 'HEVC (H.265)', 'hevc']);
    expect(say('Video codec', 'av1')).toEqual(['Video codec', 'AV1', null]);
    expect(say('Hardware decode', 'd3d11va')).toEqual(['Hardware decode', 'Graphics card', 'd3d11va']);
    expect(say('Cadence', '3:2 pulldown, uneven')).toEqual(['Cadence', 'uneven', '3:2 pulldown']);
    expect(say('Transfer', 'pq')).toEqual(['Brightness curve', 'HDR', 'pq']);
    expect(say('Luma scaling', 'downscale 0.667× · mitchell')).toEqual(['Luma scaling', 'Down to 0.667×', 'mitchell']);
  });

  it('answers a count with the count', () => {
    expect(say('Dropped frames', '3 output · 1 decoder')).toEqual(['Dropped frames', '4 frames', '3 at the output · 1 in the decoder']);
    expect(say('Dropped frames', '1 output · 0 decoder')).toEqual(['Dropped frames', '1 frame', 'all at the output']);
    expect(say('Dropped frames', '0 output · 2 decoder')[2]).toBe('all in the decoder');
    expect(say('Dropped frames', '0 output · 0 decoder')).toEqual(['Dropped frames', '0 frames', null]);
    expect(say('Late frames', '0 late · 2 mistimed')).toEqual(['Late frames', '0 frames', '2 mistimed']);
    expect(say('Queues', 'GPU 56 %')).toEqual(['GPU time', '56 %', 'of a refresh']);
  });

  it('gives each light level its unit', () => {
    expect(say('Picture now', 'peak 183 nits (57 % PQ) · average 10 nits (30 % PQ)')).toEqual([
      'Picture now',
      '183 nits peak · 10 nits average',
      '57 % PQ · 30 % PQ',
    ]);
    expect(say('Content light', 'MaxCLL 975 · MaxFALL 276 nits')[1]).toBe('975 nits at most');
    expect(say('Brightness (L1)', '0.01 · 10 · 183 nits')[1]).toBe('183 nits brightest');
  });

  it('leaves a value it does not know as it is', () => {
    expect(say('Pixel format', 'x2bgr10')).toEqual(['Colour depth', 'x2bgr10', null]);
    expect(say('Hardware decode', '—')).toEqual(['Hardware decode', '—', null]);
    expect(say('Video codec', 'prores')).toEqual(['Video codec', 'prores', null]);
    expect(say('Content light', '— not tagged in the file')[1]).toBe('— not tagged in the file');
    expect(say('Queues', 'not measured yet')[1]).toBe('not measured yet');
  });

  it('tells the two Paths apart', () => {
    expect(say('Path', 'gpu-next · d3d11', 'Rendering')[0]).toBe('Drawn by');
    expect(say('Path', 'decoded · through the Windows mixer', 'Audio')[0]).toBe('Sound path');
    expect(whyName({ label: 'Demuxer cache', value: '' })).toBe('Read ahead (demuxer cache)');
    expect(whyName({ label: 'Refresh', value: '' })).toBe('Refresh');
  });
});

describe('filmAndHere', () => {
  it('splits what the film has from what becomes of it, units on both', () => {
    expect(filmAndHere('8 → 2 channels')).toEqual({ film: '8 channels', here: '2 channels' });
    expect(filmAndHere('23.976 fps → 60 Hz')).toEqual({ film: '23.976 fps', here: '60 Hz' });
    expect(filmAndHere('HDR → HDR10 → SDR')).toEqual({ film: 'HDR', here: 'HDR10 → SDR' });
    expect(filmAndHere('RGB to the screen')).toBeNull();
    expect(filmAndHere(undefined)).toBeNull();
  });
});

describe('areasOf', () => {
  it('loses no row, also one no area names', () => {
    const groups: StatGroup[] = [
      { heading: 'Audio', rows: ['Sound track', 'Something new', 'Delay', 'Subtitles'].map((label) => ({ label, value: 'x' })) },
      { heading: 'Render passes (last frame)', rows: [{ label: 'All passes', value: '1 ms' }], wideLabels: true },
    ];
    const areas = areasOf(groups);
    expect(areas.map((a) => a.heading)).toEqual(['The track', 'Subtitles', 'To your speakers', 'Render passes (last frame)']);
    expect(areas[2].rows.map((r) => r.label)).toEqual(['Delay', 'Something new']);
    expect(areas.flatMap((a) => a.rows)).toHaveLength(5);
  });
});
