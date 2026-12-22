#!/usr/bin/env bash
# Start or stop a Simulator screen recording into footage/<shot>.mov
#   rec.sh start <shot> [device]     rec.sh stop
# Records outside the repo first: Metro watches the project folder, and a file
# growing inside it makes the dev client flash a "Refreshing..." banner mid-take.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DEV="${3:-C78A253B-C2AC-4F11-B607-C49A32BC1E92}"
TMP="${REC_TMP:-${TMPDIR:-/tmp}/ojo-whats-new-rec}"
mkdir -p "$TMP" "$HERE/footage"
case "$1" in
  start)
    echo "$2" >"$TMP/shot"
    nohup xcrun simctl io "$DEV" recordVideo --codec=h264 --force "$TMP/$2.mov" >"$TMP/rec-$2.log" 2>&1 &
    echo $! >"$TMP/rec.pid"
    sleep 1.5 ;;
  stop)
    PID="$(cat "$TMP/rec.pid")"
    kill -INT "$PID"
    while kill -0 "$PID" 2>/dev/null; do sleep 0.2; done
    mv "$TMP/$(cat "$TMP/shot").mov" "$HERE/footage/"
    rm -f "$TMP/rec.pid" ;;
esac
