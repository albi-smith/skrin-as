//! Where the picture is inside one frame's brightness plane: the black-bar rule.
//!
//! ffmpeg's `cropdetect` filter did this until 0.26.0, but it is one of
//! ffmpeg's GPL parts, and the ffmpeg Skrin ships is the LGPL build
//! (scripts/build-ffmpeg.sh). So the same rule is here, run on the frame's
//! brightness plane that ffmpeg hands over raw (`aspect::measure`). It works
//! the same with any ffmpeg a person points Settings at.
//!
//! The rule, as `cropdetect` has it with `round=2`, at the source's own bit
//! depth (8, or 10 for anything deeper): from each side inwards,
//! the first line (row or column) whose **average** brightness is above the
//! limit is picture; everything outside it is bar. An average, not any one
//! pixel, so film grain, a logo or a subtitle in the bar does not count as
//! picture on its own. The box's corner is rounded to even pixels and its
//! sides down to even lengths. Compared with `cropdetect` on the same frames
//! (2026-12-18): the same box on every frame.

/// Anything darker than this share of full brightness counts as bar: 24/255.
/// Limited-range black is 16/255, comfortably below it.
pub const LIMIT: f64 = 0.094;

/// The picture's `(width, height)` inside one frame's brightness plane:
/// `width` × `height` samples row by row, one byte each at a `depth` of 8,
/// two (little-endian) above it, as cropdetect reads them at the source's own
/// depth. `None` for a frame with no picture at all (a black frame) or one
/// too small to hold the frame it says it is.
pub fn picture_size(plane: &[u8], width: usize, height: usize, depth: u32) -> Option<(u32, u32)> {
    let bytes = if depth > 8 { 2 } else { 1 };
    if width < 2 || height < 2 || plane.len() < width * height * bytes {
        return None;
    }
    // As cropdetect: the limit scaled to the depth and rounded, compared with
    // each line's average rounded down.
    let limit = (LIMIT * ((1u64 << depth) - 1) as f64).round() as u64;
    let at = |x: usize, y: usize| -> u64 {
        let i = (y * width + x) * bytes;
        if bytes == 1 {
            plane[i] as u64
        } else {
            u16::from_le_bytes([plane[i], plane[i + 1]]) as u64
        }
    };
    let row = |y: usize| (0..width).map(|x| at(x, y)).sum::<u64>() / width as u64 > limit;
    let column = |x: usize| (0..height).map(|y| at(x, y)).sum::<u64>() / height as u64 > limit;

    let top = (0..height).find(|&y| row(y))?;
    let bottom = (top..height).rev().find(|&y| row(y))?;
    let left = (0..width).find(|&x| column(x))?;
    let right = (left..width).rev().find(|&x| column(x))?;

    // The corner rounded up to even pixels, the sides down to even lengths,
    // as cropdetect does with round=2.
    let x = (left + 1) & !1;
    let y = (top + 1) & !1;
    let w = (right + 1).checked_sub(x)? & !1;
    let h = (bottom + 1).checked_sub(y)? & !1;
    (w > 0 && h > 0).then_some((w as u32, h as u32))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// An 8-bit brightness plane: `value` inside the box `(x, y, w, h)`, black (16) outside.
    fn frame(width: usize, height: usize, picture: (usize, usize, usize, usize), value: u8) -> Vec<u8> {
        let (px, py, pw, ph) = picture;
        let mut f = vec![16u8; width * height];
        for y in py..py + ph {
            for x in px..px + pw {
                f[y * width + x] = value;
            }
        }
        f
    }

    #[test]
    fn a_scope_picture_in_a_16_9_frame() {
        let f = frame(1920, 1080, (0, 140, 1920, 800), 120);
        assert_eq!(picture_size(&f, 1920, 1080, 8), Some((1920, 800)));
    }

    #[test]
    fn a_full_frame_is_all_picture() {
        let f = frame(640, 360, (0, 0, 640, 360), 90);
        assert_eq!(picture_size(&f, 640, 360, 8), Some((640, 360)));
    }

    #[test]
    fn pillarbox_bars_at_the_sides() {
        let f = frame(1920, 1080, (240, 0, 1440, 1080), 100);
        assert_eq!(picture_size(&f, 1920, 1080, 8), Some((1440, 1080)));
    }

    #[test]
    fn odd_edges_round_as_cropdetect_does() {
        // Picture from row 141 to row 940: the corner rounds up to 142, and
        // the height (940 - 142 + 1 = 799) down to 798.
        let f = frame(1920, 1080, (0, 141, 1920, 800), 120);
        assert_eq!(picture_size(&f, 1920, 1080, 8), Some((1920, 798)));
    }

    #[test]
    fn a_black_frame_has_no_picture() {
        let f = vec![16u8; 320 * 180];
        assert_eq!(picture_size(&f, 320, 180, 8), None);
    }

    /// A small logo in the lower bar is a few bright pixels on a dark line:
    /// the line's average stays below the limit. (A wide line of burned-in
    /// subtitles does lift it, in cropdetect too: [`crate::aspect::shape`]'s
    /// vote is what keeps such a frame from deciding the shape.)
    #[test]
    fn a_small_logo_in_the_bar_is_not_picture() {
        let mut f = frame(1920, 1080, (0, 140, 1920, 800), 120);
        for y in 990..1020 {
            for x in 1800..1840 {
                f[y * 1920 + x] = 235;
            }
        }
        assert_eq!(picture_size(&f, 1920, 1080, 8), Some((1920, 800)));
    }

    /// One line just above the picture: at 24/255 it is bar, at 25 picture.
    #[test]
    fn the_limit_is_24_of_255() {
        let mut f = frame(320, 180, (0, 20, 320, 140), 120);
        f[18 * 320..19 * 320].fill(24);
        assert_eq!(picture_size(&f, 320, 180, 8), Some((320, 140)));
        f[18 * 320..19 * 320].fill(25);
        assert_eq!(picture_size(&f, 320, 180, 8), Some((320, 142)));
    }

    /// Ten bits, two bytes a sample: the limit is 96 of 1023.
    #[test]
    fn ten_bit_frames_are_read_at_ten_bits() {
        let eight = frame(320, 180, (0, 20, 320, 140), 120);
        let mut ten: Vec<u8> = eight.iter().flat_map(|&v| (v as u16 * 4).to_le_bytes()).collect();
        assert_eq!(picture_size(&ten, 320, 180, 10), Some((320, 140)));
        // Row 18 at 96 is bar, at 97 picture.
        for x in 0..320 {
            ten[(18 * 320 + x) * 2..(18 * 320 + x) * 2 + 2].copy_from_slice(&96u16.to_le_bytes());
        }
        assert_eq!(picture_size(&ten, 320, 180, 10), Some((320, 140)));
        for x in 0..320 {
            ten[(18 * 320 + x) * 2..(18 * 320 + x) * 2 + 2].copy_from_slice(&97u16.to_le_bytes());
        }
        assert_eq!(picture_size(&ten, 320, 180, 10), Some((320, 142)));
        // One byte short of a whole frame.
        assert_eq!(picture_size(&ten[1..], 320, 180, 10), None);
    }

    #[test]
    fn a_short_buffer_is_no_answer() {
        assert_eq!(picture_size(&[0u8; 10], 320, 180, 8), None);
    }
}
