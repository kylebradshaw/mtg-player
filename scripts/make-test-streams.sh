#!/bin/sh
set -eu
root="$(cd "$(dirname "$0")/.." && pwd)/test/media"
clip="testsrc2=size=640x360:rate=25"
rm -rf "$root"
encode() {
    mkdir -p "$root/$1"
    ffmpeg -loglevel error -f lavfi -i "$3" -f lavfi -i "sine=frequency=440:sample_rate=48000" \
        -t "$2" -c:v libx264 -preset ultrafast -pix_fmt yuv420p -g "$4" -c:a aac \
        -f hls -hls_time 2 -hls_playlist_type vod ${5:-} -hls_segment_filename "$root/$1/seg%04d.mp2t" "$root/$1/index.m3u8"
}
encode vod 600 "$clip" 50
encode short 6 "$clip" 50
encode live 300 "$clip" 50
encode archive 1800 "testsrc2=size=320x240:rate=5" 10 "-hls_flags program_date_time"
encode filler 1800 "color=c=black:size=320x240:rate=5" 10
grep -v -e '#EXT-X-ENDLIST' -e '#EXT-X-PLAYLIST-TYPE' "$root/live/index.m3u8" > "$root/live/live.tmp"
mv "$root/live/live.tmp" "$root/live/index.m3u8"
echo "streams written to $root"
