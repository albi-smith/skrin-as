#!/usr/bin/env bash
# Skrin's own small ffmpeg + ffprobe: only the readers, decoders, filters and
# writers Skrin calls for, LGPL 2.1+ (no GPL part is enabled), shared libraries
# beside the two programs. It ships inside the Windows installer and ZIP and
# the Linux packages, so skipping intros and credits needs no set-up.
#
#   scripts/build-ffmpeg.sh fetch              download and check the sources
#   scripts/build-ffmpeg.sh <win|linux> [dest] build; dest: src-tauri/lib/ffmpeg
#
# Builds on Linux (Ubuntu, or WSL on Windows). `win` cross-compiles for
# Windows x64; `linux` builds for the machine it runs on. Needs:
#   gcc make pkg-config meson ninja-build nasm zlib1g-dev
#   + for win: gcc-mingw-w64-x86-64 g++-mingw-w64-x86-64 libz-mingw-w64-dev
#
# Sources only, pinned by SHA-256 (ffmpeg's tarball signature was checked when
# the pin was taken: key FCF986EA15E6E293A5644F10B4322F04D67658D8). The two
# tarballs and this script are the source offer for the LGPL (NOTICE.md); the
# release workflow attaches them to every release.
#
# Work folder: $SKRIN_FFMPEG_ROOT (default ~/skrin-ffmpeg), about 1 GB.
# Changing anything here changes the script's hash, which is CI's cache key.
set -euo pipefail

FFMPEG=9.0.2
FFMPEG_SHA=8c3850283eb25fa026482078a04051e0be17347b09ef81a0849bec15a96e002e
DAV1D=1.5.5
DAV1D_SHA=ca96b1d0ba3f01f55de7231d775892b64994ba061aaeeaaa4f662a390b3abf9e

repo="$(cd "$(dirname "$0")/.." && pwd)"
ROOT=${SKRIN_FFMPEG_ROOT:-$HOME/skrin-ffmpeg}
JOBS=${JOBS:-$(nproc)}
DL=$ROOT/dl

fetch() {
  mkdir -p "$DL"
  local f
  for f in "ffmpeg-$FFMPEG.tar.xz https://ffmpeg.org/releases/ffmpeg-$FFMPEG.tar.xz $FFMPEG_SHA" \
           "dav1d-$DAV1D.tar.xz https://downloads.videolan.org/pub/videolan/dav1d/$DAV1D/dav1d-$DAV1D.tar.xz $DAV1D_SHA"; do
    set -- $f
    if ! echo "$3  $DL/$1" | sha256sum -c --status 2>/dev/null; then
      curl -sSfL -o "$DL/$1.part" "$2"
      mv "$DL/$1.part" "$DL/$1"
    fi
    echo "$3  $DL/$1" | sha256sum -c --quiet || { rm -f "$DL/$1"; echo "checksum mismatch: $1" >&2; exit 1; }
  done
}

if [ "${1:-}" = fetch ]; then fetch; exit; fi
TARGET=${1:-}
case "$TARGET" in win|linux) ;; *) echo "usage: $0 fetch | <win|linux> [dest]" >&2; exit 2 ;; esac
DEST=${2:-$repo/src-tauri/lib/ffmpeg}
fetch

B=$ROOT/build/$TARGET
rm -rf "$B"; mkdir -p "$B/src"
tar xf "$DL/ffmpeg-$FFMPEG.tar.xz" -C "$B/src"

# ---- dav1d (AV1 decoding; static, inside avcodec) ----
DEPS=$B/deps
W=$B/dav1d
mkdir -p "$W"
tar xf "$DL/dav1d-$DAV1D.tar.xz" -C "$W"
CROSS=()
if [ "$TARGET" = win ]; then
  printf '%s\n' '[binaries]' "c = 'x86_64-w64-mingw32-gcc'" "ar = 'x86_64-w64-mingw32-ar'" \
    "strip = 'x86_64-w64-mingw32-strip'" "windres = 'x86_64-w64-mingw32-windres'" \
    '[host_machine]' "system = 'windows'" "cpu_family = 'x86_64'" "cpu = 'x86_64'" "endian = 'little'" > "$W/cross.txt"
  CROSS=(--cross-file "$W/cross.txt")
fi
meson setup "$W/out" "$W/dav1d-$DAV1D" "${CROSS[@]}" --prefix="$DEPS" --libdir=lib \
  --default-library=static --buildtype=release -Denable_tools=false -Denable_tests=false >/dev/null
nice -n 15 ninja -C "$W/out" -j"$JOBS" install >/dev/null

# ---- the list: what Skrin calls for, nothing more ----
# ffprobe facts, raw PCM windows (intros by listening), blackdetect (credits),
# raw frames (black bars; Skrin's own rule in crop.rs, as cropdetect is
# GPL), one HEVC frame copied out (Dolby Vision / HDR10+), a Library picture.
DEMUXERS=matroska,mov,mpegts,mpegps,avi,flv,asf,ogg,rm,m4v,h264,hevc,av1,obu,ivf,vc1,mpegvideo,flac,mp3,aac,ac3,eac3,dts,dtshd,truehd,mlp,wav
VDEC=h264,hevc,vvc,av1,libdav1d,vp8,vp9,mpeg1video,mpeg2video,mpeg4,msmpeg4v1,msmpeg4v2,msmpeg4v3,h263,flv,wmv1,wmv2,wmv3,vc1,vp6,vp6f,rv10,rv20,rv30,rv40,theora,mjpeg,png,bmp,gif,prores,dnxhd,ffv1,rawvideo
ADEC=aac,aac_latm,ac3,eac3,dca,truehd,mlp,flac,alac,opus,vorbis,mp1,mp2,mp3,mp1float,mp2float,mp3float,wmav1,wmav2,wmapro,wmalossless,wmavoice,cook,ra_144,ra_288,sipr,atrac3,nellymoser,amrnb,amrwb,adpcm_ima_wav,adpcm_ms,adpcm_swf,adpcm_ima_qt,pcm_s16le,pcm_s16be,pcm_u8,pcm_s24le,pcm_s24be,pcm_s32le,pcm_f32le,pcm_bluray,pcm_dvd,pcm_alaw,pcm_mulaw
SDEC=ass,ssa,srt,subrip,movtext,pgssub,dvdsub,dvbsub,webvtt,ccaption
PARSERS=h264,hevc,vvc,av1,vp8,vp9,mpegvideo,mpeg4video,h263,vc1,mjpeg,png,aac,aac_latm,ac3,dca,mlp,flac,opus,vorbis,mpegaudio,dvbsub,dvdsub,rv34,cook,sipr
# hevc_metadata is never called, but without it filter_units cannot read HEVC,
# and the Dolby Vision / HDR10+ copy comes out empty with no word said.
BSFS=hevc_mp4toannexb,hevc_metadata,h264_mp4toannexb,filter_units,extract_extradata,vp9_superframe_split,av1_frame_split
# concat + trim: exactly one raw frame per black-bar sample point, in one pipe.
FILTERS=scale,aresample,format,aformat,null,anull,trim,atrim,concat,crop,hflip,vflip,transpose,rotate,setparams,blackdetect
ENCODERS=pcm_s16le,mjpeg,rawvideo,wrapped_avframe
MUXERS=pcm_s16le,null,image2,mjpeg,hevc,rawvideo
PROTOCOLS=file,pipe

# No --enable-gpl and no --enable-nonfree: the result is LGPL 2.1+ (checked below).
# The prefix is a fixed name, not the work folder: configure's options are
# printed by `ffmpeg -version`, and a work folder under someone's home would
# put their user name into every copy shipped. Installed with DESTDIR instead.
PREFIX=/opt/skrin-ffmpeg
OPTS=(--prefix="$PREFIX" --disable-everything --disable-autodetect --disable-doc --disable-debug
  --disable-network --disable-avdevice --disable-ffplay --enable-zlib --enable-libdav1d
  --enable-shared --disable-static
  --enable-demuxer=$DEMUXERS --enable-decoder=$VDEC,$ADEC,$SDEC --enable-parser=$PARSERS
  --enable-bsf=$BSFS --enable-filter=$FILTERS --enable-encoder=$ENCODERS --enable-muxer=$MUXERS
  --enable-protocol=$PROTOCOLS --extra-version=skrin)

if [ "$TARGET" = win ]; then
  # Only system DLLs and msvcrt are imported: libgcc and winpthreads are linked in.
  OPTS+=(--arch=x86_64 --target-os=mingw32 --cross-prefix=x86_64-w64-mingw32- --pkg-config=pkg-config
    --enable-w32threads --extra-ldflags="-static -static-libgcc")
  export PKG_CONFIG_LIBDIR=$DEPS/lib/pkgconfig:/usr/x86_64-w64-mingw32/lib/pkgconfig
else
  export PKG_CONFIG_PATH=$DEPS/lib/pkgconfig
fi

cd "$B/src/ffmpeg-$FFMPEG"
./configure "${OPTS[@]}" > "$B/configure.log" 2>&1 || { tail -20 ffbuild/config.log; exit 1; }
grep -qx 'License: LGPL version 2.1 or later' "$B/configure.log" \
  || { grep '^License' "$B/configure.log"; echo "not LGPL 2.1+: refusing" >&2; exit 1; }
# Linux: the libraries are found beside the programs and beside each other,
# wherever they are installed (/usr/lib/skrin/ffmpeg). Each library needs its
# own $ORIGIN: RUNPATH is not inherited, so libavformat looks for libavcodec
# by libavformat's RUNPATH, not the program's. configure mangles a $ORIGIN
# passed to it, so it is written into config.mak; make expands LDSOFLAGS
# twice (it sits inside SHFLAGS), hence $$$$ there and $$ for the programs.
# Checked after the build: every file must say exactly $ORIGIN.
if [ "$TARGET" = linux ]; then
  echo "LDEXEFLAGS+=-Wl,-rpath,'\$\$ORIGIN'" >> ffbuild/config.mak
  echo "LDSOFLAGS+=-Wl,-rpath,'\$\$\$\$ORIGIN'" >> ffbuild/config.mak
fi
nice -n 15 make -j"$JOBS" > "$B/make.log" 2>&1 || { grep -m5 -i error "$B/make.log"; exit 1; }
make install DESTDIR="$B/out" > /dev/null
O=$B/out$PREFIX

# What goes to the user: the two programs and their libraries, stripped.
rm -rf "$DEST"; mkdir -p "$DEST"
if [ "$TARGET" = win ]; then
  cp "$O"/bin/ffmpeg.exe "$O"/bin/ffprobe.exe "$O"/bin/*.dll "$DEST/"
  x86_64-w64-mingw32-strip "$DEST"/*
else
  cp "$O"/bin/ffmpeg "$O"/bin/ffprobe "$DEST/"
  # Under the soname the programs ask for (libavcodec.so.63), no symlinks.
  for l in "$O"/lib/*.so.*; do
    [ -L "$l" ] || cp "$l" "$DEST/$(basename "$l" | sed -E 's/(\.so\.[0-9]+).*/\1/')"
  done
  strip "$DEST"/*
  chmod 755 "$DEST"/*
  for f in "$DEST"/*; do
    readelf -d "$f" | grep -q 'Library runpath: \[\$ORIGIN\]' \
      || { echo "$f: RUNPATH is not \$ORIGIN" >&2; readelf -d "$f" | grep -i path >&2; exit 1; }
  done
fi
echo "ffmpeg $FFMPEG-skrin ($TARGET), LGPL 2.1+: $(du -cb "$DEST"/* | tail -1 | cut -f1) bytes in $DEST"
