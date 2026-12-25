---
name: verify
description: Install, build and open one example from this repo in a browser. Use after changing or upgrading an example, or to check whether an example still works.
---

# Verify an example

Each directory is a separate project with no lockfile, so installs pick up the newest versions its `package.json` allows. An example can break with no change here.

Needs Node 22 and bun (this repo's CI also uses bun). Run from the repo root.

```bash
bash .claude/skills/verify/run-example.sh blank "Universal React with Expo"
bash .claude/skills/verify/run-example.sh stickersmash
```

The script copies the example to `/tmp/expo-examples/<name>`, installs, exports for web, opens it in headless Chromium, and saves `/tmp/expo-examples/shots/<name>.png`. An example with server output is run with `expo serve`, which needs port 8081 free. It exits 1 on an install, build or page error. Pass text that must appear as the second argument. Look at the screenshot.

It needs Playwright with Chromium (preinstalled in Claude cloud sessions).

## Exceptions

The script cannot run some of these. Check those by hand: copy the example out, without `node_modules` or a lockfile, and start in the copy with the script's own steps.

```bash
export TMPDIR="$(mktemp -d)"          # its own Metro cache
CI=1 bun install --backend=copyfile   # its own files, not links to bun's shared cache
```

- `with-router` has no routes of its own, so it opens to "No routes found". `create-expo` adds them.
- `with-nextjs` uses Next.js: by hand, then `npx next build`. `npm install` fails on a React peer conflict.
- `with-yarn-workspaces` has its app in `apps/mobile`: by hand at its root, then `npx expo export --platform web` in `apps/mobile`.
- Any other example without `react-native-web` in its `package.json` is native only: by hand, then `npx expo export --platform ios` (bundle only), or on a device.
- Many examples need an account or key (Clerk, Supabase, Stripe, OpenAI). Read the example's README. Without the key, report only that it builds.

## Known failures (2026-12-24)

- `with-html` does not build: its code imports `@expo/vector-icons` and `@react-navigation/native`, and its `package.json` lists neither.
