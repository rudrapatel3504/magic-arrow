# Arrow Spinner

[Open Arrow Spinner](https://rudrapatel3504.github.io/magic-arrow/) · [Performer guide](PERFORMER_GUIDE.md) · [Deployment runs](https://github.com/rudrapatel3504/magic-arrow/actions)

A mobile-first, offline double-headed spinner for a close-up card routine. Only the red **SPIN** button starts a spin. It stays upright while the arrow rotates. Read the performer guide before using the default controlled mode. For an unrestricted spinner, enable **Genuine Random Mode** in settings.

## Install on Android

1. Open [the live app](https://rudrapatel3504.github.io/magic-arrow/) in a normal Chrome tab with internet access.
2. Open Chrome's **⋮** menu. Choose **Install and create shortcut → Install**. Some versions show **Add to Home screen → Install** or **Install app**. Follow the [Chrome installation instructions](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en).
3. Launch **Spinner** from the home screen. Keep it online until **Offline ready** appears in performer settings. Open settings with three quick taps in the top-left corner followed by two in the bottom-right within four seconds.
4. Close the app, switch on airplane mode and reopen it. Rehearse in **Performance → Practice Mode**. Return with **Back**, then **Save and Return**.

The first load needs HTTPS and a connection. The service worker caches the app shell, code, styles, manifest, SVG and PNG icons. Sounds are generated on demand with Web Audio. Updates wait until all windows using the old version close. Close other tabs of the app before a performance.

Launch from the home-screen icon for fullscreen. The Android launch screen uses a dark background. The page applies your saved color before loading the spinner. The installed app checks the available screen height at launch and when returning to the foreground.

To pick up a new release, open it online, fully close all copies and launch it again. [Chrome updates the Android installation separately](https://web.dev/articles/manifest-updates#updates_on_chrome_for_android). If an older installation still shows system bars, leave the phone charging on Wi-Fi with the app closed so Chrome can update it. If Android requires a gesture, tap a blank part of the screen once to request fullscreen without spinning. Opening settings is unnecessary.

Each fresh launch keeps your last saved settings and starts at zero spins, even offline. **Save and Return** also resets all spins every time, even if you made no changes. Use **Close** to keep your progress. Refreshing the same tab or switching away and returning preserves the current performance.

After the final reveal, the arrow stays on the chosen pair until someone presses **SPIN**. Every further press chooses freely from all six pairs. This automatic switch to random spins lasts only for the current routine.

## Local setup

Use Node.js 24 and npm. From a terminal run

```sh
git clone https://github.com/rudrapatel3504/magic-arrow.git
cd magic-arrow
npm ci
npm run dev
```

Open [the development server](http://localhost:5173/magic-arrow/) or follow the URL Vite prints. Only a production build registers the service worker. For local PWA checks, run `npm run build`, then `npm run preview` and open the localhost URL with the trailing `/magic-arrow/`. Plain HTTP on a LAN address can prevent service workers and wake locks from working. Use the deployed HTTPS URL on a phone.

## Verification

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium --only-shell
npm run test:e2e
```

The browser suite starts its own preview server on port 47137. Set `SPINNER_URL` to the deployed URL with the trailing slash to test a live build. It uses isolated browser contexts. Screenshots and failure traces are written under `test-results/`. Run `npm run icons` after changing the SVG icon, using the same Playwright installation.

## Structure

| Path | Responsibility |
| --- | --- |
| `src/engine/` | Strict TypeScript configuration, randomized plans, monotonic clock, state transitions and rotation keyframes |
| `src/components/` | React arrow, performer settings, rehearsal and alignment |
| `src/hooks/` | Pointer gestures, Web Animations API, optional device features |
| `src/storage.ts` | Saved settings in local storage and per-tab progress for refresh recovery |
| `src/App.tsx`, `src/main.tsx`, `src/styles.css` | Performance view, lifecycle, service worker registration and CSS |
| `public/icons/`, `scripts/` | Install icons and generation script |
| `tests/unit/`, `tests/e2e/` | Vitest rules and Playwright browser checks |
| `vite.config.ts` | Vite, manifest and Workbox precache via vite-plugin-pwa |
| `.github/workflows/deploy.yml` | Automated checks and Pages publishing |

## Publishing

Set the repository's **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. Push to `main` or use **Run workflow**. The workflow installs locked dependencies, type-checks, runs unit tests, builds the PWA, runs browser tests, then publishes only `dist/`. For a renamed repository, adjust the Vite base path, test URLs and documentation together. See [GitHub's custom Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Compatibility and troubleshooting

- Android Chrome is the target. Modern desktop Chromium also supports mouse input. Browser menus, installation prompts, orientation locking, vibration, fullscreen and wake lock vary by device. Power saving or permission settings can override these features.
- If installation is missing, open the live HTTPS app directly in Chrome outside Incognito or an embedded browser. Check whether Spinner is already installed. Wait for the initial download, interact with the page and try Chrome's menu again.
- If the app won't reopen offline, reconnect and wait for **Offline ready**. Close all app tabs and relaunch. Clearing browser data or storage eviction can remove offline assets and saved settings.
- Wait for the arrow to stop and the short cooldown to finish before pressing **SPIN** again. The default cooldown is 250 ms. No long pause is required to keep spinning.
- Settings and performance data stay on the device. No login, analytics, remote fonts, camera, external APIs or application backend are used. The hidden gesture is for discretion. Anyone inspecting the public code or local storage can discover the controls.
- Browser emulation cannot verify a particular phone's touch handling, home-screen installation, system bars, lock screen or power policy. Test these on the actual phone before performing.
