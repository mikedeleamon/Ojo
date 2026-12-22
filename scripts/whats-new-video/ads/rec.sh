#!/usr/bin/env bash
# Simulator screen recording for the ad footage: rec.sh start <shot> | rec.sh stop
# Records outside the repo first so Metro doesn't see a growing file.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DEV="${SIM:-C78A253B-C2AC-4F11-B607-C49A32BC1E92}"
TMP="${TMPDIR:-/tmp}/ojo-ads-rec"
mkdir -p "$TMP" "$HERE/footage"
case "$1" in
  start)
    echo "$2" >"$TMP/shot"
    nohup xcrun simctl io "$DEV" recordVideo --codec=h264 --force "$TMP/$2.mov" >"$TMP/rec-$2.log" 2>&1 &
    echo $! >"$TMP/rec.pid"
    sleep 1.2 ;;
  stop)
    PID="$(cat "$TMP/rec.pid")"
    kill -INT "$PID"
    while kill -0 "$PID" 2>/dev/null; do sleep 0.2; done
    mv "$TMP/$(cat "$TMP/shot").mov" "$HERE/footage/"
    rm -f "$TMP/rec.pid"
    echo "saved footage/$(cat "$TMP/shot").mov" ;;
esac
