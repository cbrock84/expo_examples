#!/usr/bin/env bash
# Build one example for web in a scratch copy and open it.
#   bash .claude/skills/verify/run-example.sh <example> [text that must appear]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(git -C "$here" rev-parse --show-toplevel)"
name="${1:?usage: run-example.sh <example> [text]}"
case "$name" in */*|.*) echo "Pass a directory name, such as with-router-menus." >&2; exit 2;; esac
[ -f "$repo/$name/package.json" ] || { echo "No example named $name." >&2; exit 2; }
grep -q '"react-native-web"' "$repo/$name/package.json" || { echo "$name has no react-native-web in its package.json. See Exceptions in SKILL.md." >&2; exit 2; }
work="/tmp/expo-examples/$name"
rm -rf "$work" "/tmp/expo-examples/shots/$name.png"; mkdir -p "$work"
cp -R "$repo/$name/." "$work"
# Git ignores lockfiles in this repo, so one left by an earlier install would pin old versions unseen.
rm -rf "$work"/{node_modules,dist,bun.lock,bun.lockb,yarn.lock,package-lock.json}
cd "$work"
# On Linux bun hard-links node_modules to its shared cache, so an edit there would reach other projects.
# CI=1 because patch-package otherwise exits 0 when a patch does not apply.
CI=1 bun install --backend=copyfile
# Metro's cache is in the shared temp folder and misses some changes, such as a new EXPO_PUBLIC_ value.
TMPDIR="$(mktemp -d)"; export TMPDIR
trap 'rm -rf "$TMPDIR"' EXIT
npx expo export --platform web --output-dir dist
page="$work/dist"
if [ -f dist/server/_expo/routes.json ]; then
  # Server output has no dist/index.html: Expo's own server runs its pages and API routes, on port 8081.
  log="$TMPDIR/serve.log"
  node_modules/.bin/expo serve dist > "$log" 2>&1 & server=$!
  trap 'kill "$server" 2>/dev/null || true; rm -rf "$TMPDIR"' EXIT
  for _ in {1..150}; do
    if grep -q 'Server running at' "$log" || ! kill -0 "$server" 2>/dev/null; then break; fi
    sleep 0.2
  done
  page="$(sed -n 's/.*Server running at //p' "$log")"
  [ -n "$page" ] || { cat "$log" >&2; exit 1; }
fi
node "$here/open.cjs" /tmp/expo-examples/shots "$name=$page${2:+::$2}"
