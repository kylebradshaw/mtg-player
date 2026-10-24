#!/usr/bin/env bash
set -uo pipefail
usage="usage: scripts/e2e.sh <run> [--folders] [--e2e-only] [--no-wait]   env: CONSUMER_DIR E2E_DIR (required), E2E_ENV PROJECT GREP TESTS E2E_FOLDERS"
run="${1:?$usage}"
shift
wait_for_app=1
e2e_only=0
folders=0
for arg in "$@"; do
    case "$arg" in
        --no-wait) wait_for_app=0 ;;
        --e2e-only) e2e_only=1 ;;
        --folders) folders=1 ;;
        *) echo "$usage"; exit 2 ;;
    esac
done
cd "$(dirname "$0")/.."
player="$PWD"
CONSUMER_DIR="${CONSUMER_DIR:?$usage}"
E2E_DIR="${E2E_DIR:?$usage}"
E2E_ENV="${E2E_ENV:-local-en}"
PROJECT="${PROJECT:-chromium-headless}"
GREP="${GREP-@player}"
TESTS="${TESTS:-}"
if [ "$folders" = 1 ]; then
    GREP=""
    TESTS="${E2E_FOLDERS:?--folders needs E2E_FOLDERS, the test folders and files to run}"
fi
client="$CONSUMER_DIR"
vendor="$client/src/assets/vendor/mtg-player"
name="run-${run}"
out="/tmp/mtg-player/$name"
bundle="dist/mtg-player.min.js"
rm -rf "$out"
mkdir -p "$out"
summary="$out/summary.txt"
count=0
say() {
    echo "$*" | tee -a "$summary"
}
finish() {
    echo
    cat "$summary"
    echo
    echo "logs in $out"
    exit "$1"
}
must() {
    count=$((count + 1))
    local step="$1"
    shift
    local log
    log="$out/$(printf '%02d' "$count")-${step}.log"
    echo "-- $step"
    if "$@" > "$log" 2>&1; then
        say "PASS $step"
    else
        say "FAIL $step (see $(basename "$log"))"
        tail -20 "$log"
        finish 1
    fi
}
check() {
    if ! eval "$2"; then
        say "FAIL check: $1"
        finish 1
    fi
}
{
    echo "mtg-player e2e $name"
    date
    echo "player=$player"
    echo "consumer=$CONSUMER_DIR branch=$(git -C "$CONSUMER_DIR" rev-parse --abbrev-ref HEAD 2>/dev/null)"
    echo "e2e=$E2E_DIR env=$E2E_ENV project=$PROJECT grep=$GREP tests=$TESTS e2e-only=$e2e_only"
} > "$summary"
cat "$summary"
check "consumer app at $CONSUMER_DIR" '[ -d "$client" ]'
check "e2e suite at $E2E_DIR" '[ -d "$E2E_DIR" ]'
if [ "$e2e_only" = 0 ]; then
    check "consumer app has the mtgPlayer integration (@mtg/player in package.json), fix: switch $CONSUMER_DIR to the branch with the integration" 'grep -q "\"@mtg/player\"" "$client/package.json"'
    must player-install pnpm install
    must player-build pnpm build
    must player-pack pnpm pack --pack-destination "$out"
    tarball="$(ls "$out"/mtg-player-*.tgz)"
    mkdir -p "$vendor"
    must vendor-copy cp "$tarball" "$vendor/"
    installed_dir="$client/node_modules/@mtg/player"
    installed() {
        [ "$(shasum "$bundle" | cut -d" " -f1)" = "$(shasum "$installed_dir/$bundle" 2>/dev/null | cut -d" " -f1)" ]
    }
    lock="$client/pnpm-lock.yaml"
    without_player() {
        awk '
            skip && match($0, /^ */) && RLENGTH > depth { next }
            { skip = 0 }
            /mtg\/player/ { if (/:$/) { skip = 1; match($0, /^ */); depth = RLENGTH }; next }
            { print }
        ' "$1"
    }
    check "consumer lockfile at $lock" '[ -f "$lock" ]'
    cp "$lock" "$out/pnpm-lock.before.yaml"
    must consumer-update sh -c "cd '$client' && pnpm update @mtg/player"
    cp "$lock" "$out/pnpm-lock.after.yaml"
    if ! diff <(without_player "$out/pnpm-lock.before.yaml") <(without_player "$lock") > "$out/lockfile-other-changes.diff"; then
        cp "$out/pnpm-lock.before.yaml" "$lock"
        say "FAIL check: pnpm changed packages other than @mtg/player (see lockfile-other-changes.diff). The lockfile was put back; run pnpm install --frozen-lockfile in $client"
        finish 1
    fi
    say "PASS lockfile: only @mtg/player changed"
    if ! installed; then
        check "consumer app has @mtg/player installed, fix: run pnpm i in $client" '[ -d "$installed_dir" ]'
        echo "-- pnpm kept the old player, copying the new dist in place"
        must consumer-player sh -c "rm -rf '$installed_dir/dist' && cp -R dist '$installed_dir/dist'"
    fi
    check "consumer app has the player just built" installed
    say "player $(shasum "$bundle" | cut -d' ' -f1)"
    must angular-cache rm -rf "$client/.angular/cache"
fi
if [ "$wait_for_app" = 1 ]; then
    echo
    echo ">> Restart the consumer app now (stop it, start it again the way you normally do)."
    echo ">> Wait until it answers in the browser, then press Enter here."
    read -r _
fi
count=$((count + 1))
log="$out/$(printf '%02d' "$count")-e2e.log"
echo "-- e2e (grep=$GREP tests=$TESTS, $PROJECT, $E2E_ENV)"
filter=()
[ -n "$GREP" ] && filter+=(--grep "$GREP")
read -r -a paths <<< "$TESTS"
rm -rf "$E2E_DIR/test-results"
(cd "$E2E_DIR" && PW_TEST_HTML_REPORT_OPEN=never PLAYWRIGHT_JSON_OUTPUT_NAME="$out/e2e.json" npx cross-env TEST_ENV="$E2E_ENV" npx playwright test --config=playwright.mac-local.config.ts --project="$PROJECT" ${filter[@]+"${filter[@]}"} ${paths[@]+"${paths[@]}"} --reporter=line,json) 2>&1 | tee "$log"
[ -d "$E2E_DIR/test-results" ] && cp -R "$E2E_DIR/test-results" "$out/test-results"
say "e2e $(node -e 'const s=require(process.argv[1]).stats;console.log(`passed=${s.expected} failed=${s.unexpected} flaky=${s.flaky} skipped=${s.skipped}`)' "$out/e2e.json" 2>/dev/null || echo 'no e2e.json')"
finish 0
