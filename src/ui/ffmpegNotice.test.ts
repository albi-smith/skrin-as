import { describe, expect, it } from 'vitest';
import { ffmpegLacksWords, ffmpegProblemWords, ffmpegNoticeWanted } from './ffmpegNotice';

describe('ffmpegNoticeWanted', () => {
  it('speaks up only when ffmpeg is missing and was not waved away', () => {
    expect(ffmpegNoticeWanted(false, false)).toBe(true);
    expect(ffmpegNoticeWanted(true, false)).toBe(false);
    expect(ffmpegNoticeWanted(false, true)).toBe(false);
    expect(ffmpegNoticeWanted(true, true)).toBe(false);
  });
});

describe('ffmpegLacksWords', () => {
  it('says nothing for a build that lacks nothing Skrin uses', () => {
    expect(ffmpegLacksWords([])).toBeNull();
    expect(ffmpegLacksWords(['something-else'])).toBeNull();
  });

  it("names Fedora's ffmpeg-free gaps and what each one costs", () => {
    const words = ffmpegLacksWords(['hevc', 'eac3']) ?? '';
    expect(words).toContain('cannot decode HEVC video or E-AC-3 sound');
    expect(words).toContain('for HEVC video, the picture shape is not measured');
    expect(words).toContain('first sound track is E-AC-3, intros and credits are not found');
    // The player shares the system's codec libraries on Linux (review A3-01).
    expect(words).not.toContain('Everything else works');
    expect(words).toContain('the player says so');
  });

  it('only says the costs that follow from what is missing', () => {
    const sound = ffmpegLacksWords(['dts', 'truehd']) ?? '';
    expect(sound).toContain('DTS or TrueHD sound');
    expect(sound).not.toContain('picture shape');
    const video = ffmpegLacksWords(['hevc', 'h264']) ?? '';
    expect(video).toContain('HEVC or H.264 video');
    expect(video).not.toContain('listening');
  });
});

describe('ffmpegProblemWords', () => {
  const fine = { problem: null, version: '8.0', own_damaged: false } as const;

  it('says nothing for an ffmpeg that does everything', () => {
    expect(ffmpegProblemWords(fine)).toBeNull();
  });

  it('says an ffmpeg older than 5.1 is too old, with its version and what it costs', () => {
    const words = ffmpegProblemWords({ ...fine, problem: 'too_old', version: '4.4' });
    expect(words).toContain('version 4.4');
    expect(words).toContain('too old');
    expect(words).toContain('5.1');
    expect(words).toContain('picture shape is not measured');
  });

  it('reports a missing ffprobe and what it costs', () => {
    const words = ffmpegProblemWords({ ...fine, problem: 'no_ffprobe' });
    expect(words).toContain('ffprobe is missing');
    expect(words).toContain('end credits');
  });

  it('reports a damaged copy of Skrin’s own', () => {
    expect(ffmpegProblemWords({ ...fine, own_damaged: true })).toContain('damaged');
  });
});
