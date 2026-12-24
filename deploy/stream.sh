#!/usr/bin/env bash
# Menampilkan layar siaran di monitor virtual lalu merekam atau menyiarkannya dengan FFmpeg.
# Tanpa NFC_RTMP_URL, hasilnya berkas video lokal. Alamat RTMP dan stream key hanya dari
# variabel lingkungan; jangan pernah menulisnya di berkas ini.
#
#   NFC_OUT=uji.mp4 NFC_SECONDS=30 deploy/stream.sh
set -euo pipefail

W=${NFC_W:-720}
H=${NFC_H:-1280}
FPS=${NFC_FPS:-30}
URL=${NFC_URL:-http://127.0.0.1:4310/broadcast/?obs=1&quality=low}
DISPLAY_NO=${NFC_DISPLAY:-97}
BITRATE=${NFC_BITRATE:-3000k}
PRESET=${NFC_PRESET:-veryfast}
CHROME=${NFC_BROWSER:-$(command -v google-chrome || command -v chromium || command -v chromium-browser)}
PROFILE=$(mktemp -d)
PIDS=()

cleanup() {
  # Hanya proses yang dimulai skrip ini.
  for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null || true; done
  wait 2>/dev/null || true
  rm -rf "$PROFILE"
}
trap cleanup EXIT INT TERM

# Mesa llvmpipe lewat OpenGL jauh lebih cepat di Xvfb daripada SwiftShader (29 banding 3 FPS pada uji kami).
Xvfb ":$DISPLAY_NO" -screen 0 "${W}x${H}x24" -nolisten tcp &
PIDS+=($!)
export DISPLAY=":$DISPLAY_NO"
sleep 1

AUDIO=(-f lavfi -i anullsrc=r=44100:cl=stereo)
if [[ "${NFC_AUDIO:-0}" == 1 ]] && command -v pactl >/dev/null; then
  pactl load-module module-null-sink sink_name=nfc >/dev/null 2>&1 || true
  export PULSE_SINK=nfc
  AUDIO=(-f pulse -i nfc.monitor)
fi

SANDBOX=()
[[ $(id -u) == 0 ]] && SANDBOX=(--no-sandbox)
"$CHROME" --kiosk --window-position=0,0 --window-size="$W,$H" --user-data-dir="$PROFILE" --no-first-run --no-default-browser-check \
  --autoplay-policy=no-user-gesture-required --disable-infobars --disable-extensions --disable-background-timer-throttling --disable-renderer-backgrounding \
  --disable-backgrounding-occluded-windows --disable-features=Translate,TranslateUI --lang=id --force-device-scale-factor=1 \
  --use-gl=angle --use-angle=gl --ignore-gpu-blocklist --disable-gpu-vsync --disable-frame-rate-limit "${SANDBOX[@]}" "$URL" >/dev/null 2>&1 &
PIDS+=($!)
sleep "${NFC_WARMUP:-6}"

LIMIT=()
[[ -n "${NFC_SECONDS:-}" ]] && LIMIT=(-t "$NFC_SECONDS")
OUTPUT=(-movflags +faststart -y "${NFC_OUT:-siaran.mp4}")
[[ -n "${NFC_RTMP_URL:-}" ]] && OUTPUT=(-f flv "$NFC_RTMP_URL")

ffmpeg -hide_banner -loglevel "${NFC_LOG:-warning}" -stats \
  -thread_queue_size 512 -f x11grab -draw_mouse 0 -framerate "$FPS" -video_size "${W}x${H}" -i "$DISPLAY" "${AUDIO[@]}" "${LIMIT[@]}" \
  -c:v libx264 -preset "$PRESET" -tune zerolatency -pix_fmt yuv420p -r "$FPS" -g $((FPS * 2)) -b:v "$BITRATE" -maxrate "$BITRATE" -bufsize "$BITRATE" \
  -c:a aac -b:a 128k -ar 44100 "${OUTPUT[@]}"
