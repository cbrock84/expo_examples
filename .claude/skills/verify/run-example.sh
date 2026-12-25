#!/usr/bin/env bash
# Build one example for web in a scratch copy and open it.
#   bash .claude/skills/verify/run-example.sh <example> [text that must appear]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(git -C "$here" rev-parse --show-toplevel)"
name="${1:?usage: run-example.sh <example> [text]}"
case "$name" in */*|.*) echo "Pass a directory name, such as with-router-menus." >&2; exit 2;; esac
[ -f "$repo/$name/package.json" ] || { echo "No example named $name." >&2; exit 2; }
grep -q '"react-native-web"' "$repo/$name/package.json" || { echo "$name has no web build (no react-native-web)." >&2; exit 2; }
work="/tmp/expo-examples/$name"
rm -rf "$work"; mkdir -p "$work"
cp -R "$repo/$name/." "$work"
rm -rf "$work/node_modules" "$work/dist"
cd "$work"
# On Linux bun hard-links node_modules to its shared cache, so an edit there would reach other projects.
bun install --backend=copyfile
# Metro's cache is in the shared temp folder and misses some changes, such as a new EXPO_PUBLIC_ value.
TMPDIR="$(mktemp -d)"; export TMPDIR
trap 'rm -rf "$TMPDIR"' EXIT
npx expo export --platform web --output-dir dist
node "$here/open.cjs" /tmp/expo-examples/shots "$name=$work/dist${2:+::$2}"
