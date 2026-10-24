#!/usr/bin/env bash
set -uo pipefail
phase="${1:?usage: scripts/check.sh <phase 1|2> <run>}"
run="${2:?usage: scripts/check.sh <phase 1|2> <run>}"
cd "$(dirname "$0")/.."
out="/tmp/mtg-player/run-${run}"
screenshots="test/browser/__screenshots__"
rm -rf "$out" "$screenshots"
mkdir -p "$out"
summary="$out/summary.txt"
count=0
step() {
    count=$((count + 1))
    name="$1"
    shift
    log="$out/$(printf '%02d' "$count")-${name}.log"
    if "$@" > "$log" 2>&1; then
        echo "PASS $name" >> "$summary"
    else
        echo "FAIL $name (see $(basename "$log"))" >> "$summary"
    fi
}
{
    echo "mtg-player run $run, phase $phase"
    date
    node --version
    pnpm --version
    git rev-parse --abbrev-ref HEAD 2>/dev/null
} > "$summary"
step install pnpm install
step typecheck pnpm typecheck
step lint pnpm lint
step test pnpm test:coverage
if [ "$phase" -ge 2 ]; then
    step build pnpm build
    step test-bundle pnpm test:bundle
    step browsers pnpm exec playwright install chromium
    step streams pnpm streams
    step test-browser pnpm test:browser
    step pack pnpm pack --pack-destination "$out"
fi
cp -R coverage "$out/coverage" 2>/dev/null
cp -R "$screenshots" "$out/screenshots" 2>/dev/null
cat "$summary"
echo "logs in $out"
