#!/bin/bash
# Builds the media directory that seed_share_tour.sh and ShareInboxTour point
# at (MEDIA_BASE / TEST_RUNNER_CLIP_BASE): links clip1.mp4 … clip40.mp4 from a
# clips directory and generates the rest with the shapes the tour asserts —
# photo-portrait.jpg 900×1200, photo-landscape.jpg 1600×900,
# photo-square.png 800×800, chat-photo.jpg 1080×1350, avatar-priya.png, and
# wide-clip.mp4 640×360 (with sound, for the Send preview's B4 check).
# Then serve it with Range support:
#   ios/tools/make_share_media.sh <clips-dir> <out-dir>
#   python3 ios/tools/serve_clips.py <out-dir> 8766
# Needs ffmpeg (brew install ffmpeg).
set -e
CLIPS=$1
OUT=$2
if [ ! -d "$CLIPS" ] || [ -z "$OUT" ]; then
  echo "usage: $0 <clips-dir with clip1..clip40.mp4> <out-dir>" >&2
  exit 1
fi
command -v ffmpeg >/dev/null || { echo "needs ffmpeg (brew install ffmpeg)" >&2; exit 1; }
CLIPS=$(cd "$CLIPS" && pwd)
mkdir -p "$OUT"
for f in "$CLIPS"/clip*.mp4; do ln -sf "$f" "$OUT/"; done
img() { ffmpeg -loglevel error -y -f lavfi -i "testsrc2=size=$2:rate=1" -frames:v 1 "$OUT/$1"; }
img photo-portrait.jpg 900x1200
img photo-landscape.jpg 1600x900
img photo-square.png 800x800
img chat-photo.jpg 1080x1350
img avatar-priya.png 256x256
ffmpeg -loglevel error -y -f lavfi -i testsrc=size=640x360:rate=25:duration=4 \
  -f lavfi -i sine=frequency=440:duration=4 -c:v libx264 -pix_fmt yuv420p -c:a aac \
  -shortest -movflags +faststart "$OUT/wide-clip.mp4"
echo "share media in $OUT"
