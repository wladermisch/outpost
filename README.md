<p align="center"><img src="extension/icons/logo.svg" width="96" alt="Rechess logo"></p>

<h1 align="center">Rechess</h1>

<p align="center">
Post-game analysis for chess.com that runs on your own machine, plus a dashboard for your account.<br>
<br>
<img alt="Web app users" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fkibitz-users.ermisch-wlad.workers.dev%2Fstats&query=%24.users&label=web%20app%20users&color=7a88ff"><br>
<a href="https://rechess.pages.dev/">Website</a> · <a href="https://rechess.pages.dev/app/">Web app</a> · <a href="README.de.md">Deutsche Version</a>
</p>

<p align="center"><a href="https://github.com/wladermisch/rechess/releases/tag/v2.0.0"><img src="docs/banner-2.0.svg" width="900" alt="Rechess 2.0: the same everywhere. Sync between devices, widgets you shape, phone overview, favourite games"></a></p>

<p align="center"><a href="https://ko-fi.com/wladermisch"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi"></a></p>

Rechess is a Chrome/Edge extension (Manifest V3). After a game it replaces the *Game Review* button on chess.com with its own, analyses the game locally with Stockfish and shows the result inside the normal chess.com page: classification badges on the board, best-move arrow, evaluation graph, accuracy and move categories. A separate dashboard shows statistics for your account.

> **Not affiliated with chess.com.** Rechess is an independent hobby project. "Chess.com" is a trademark of its owner. The extension only uses the public chess.com API and the pages you already have open.

## Why Rechess

- **Free, with no subscription.** Unlimited game reviews, no daily limit, no paid tier that unlocks the good parts.
- **No ads and no upsell.** Nothing interrupts your review. The only support link is an optional Ko-fi button you can hide.
- **No account and no sign-up.** Rechess only needs your public chess.com username.
- **Private by design.** The engine runs on your own device. Your games and analyses are not uploaded and stay in your browser.
- **Public source code.** The whole code is in this repository: anyone can read it, check that nothing is uploaded, and help improve it with a pull request. It may not be copied, rebranded or sold (see [License](#license-and-credits)).
- **Works on the real game page.** No separate site to copy games into: the review appears right inside chess.com, and the web app covers phones and tablets.
- **Your choice of engine.** Stockfish 19 Lite is built in. Stockfish 19 Full and the human-like Maia 3 are optional downloads.
- **Fair play.** Only finished games are analysed, never a live one.

## Features

- **Analysis on the real game page.** The native board, sounds and animations stay. Rechess adds a card to the sidebar and a small overlay on the board.
- **Local engine.** Stockfish 19 Lite (WebAssembly) runs in your browser. Nothing is uploaded.
- **Move categories** modelled on chess.com: Brilliant, Great, Theory, Best, Excellent, Good, Inaccuracy, Mistake, Miss, Blunder, with accuracy per player.
- **Fast on laptops.** A pool of single-thread engines analyses positions in parallel. Three presets (Eco, Balanced, Maximum), a quick shallow pass and a position cache keep it quick.
- **Dashboard** (click the toolbar icon or the *Rechess* entry in the chess.com sidebar):
  - Overview of your account: ratings, results, activity, openings, weekdays, how games end, a rating goal, your form and more. Each widget can be turned on or off, dragged into place and made wide or narrow.
  - **Performance** tab: your blunders, mistakes, misses and brilliant moves as board diagrams, accuracy per game phase, jump straight to the move in the game.
  - **Training** tab: a daily puzzle, puzzles from your own mistakes, openings and endgames, with a daily streak.
  - Games table, batch analysis of your latest games, settings (engine, depth, presets), explanations.
  - Quick switch between several chess.com accounts, and a Lichess account alone or next to chess.com.
  - **Take Take Take** works too: games there are played on Lichess. Enter your Lichess name or paste your Take Take Take profile link; Take Take Take game links can be analysed directly.
  - **Look up any player** on chess.com or Lichess: profile, ratings, statistics and games, which you can analyse like your own.
  - A short guided tour on the first visit.
- **Your own moves are rated.** Move the pieces yourself during a review and Rechess rates your line like the game: label, evaluation, the better move and the best move now.
- **Share an analysis as a link.** Whoever opens it sees the whole review in the web app, no account needed. The analysis travels inside the link, so nothing is uploaded.
- **PGN export** with the evaluation of every move, the usual !/?/?? signs and the better move after mistakes.
- **English and German interface.** English is the default, switch to German in the settings. More languages are welcome as pull requests, see [Translations](CONTRIBUTING.md#translations).
- **Fair play by design.** Rechess only works on finished games. It never shows evaluations or suggestions during a live game.

## Web app

No extension needed on phones and tablets: **[rechess.pages.dev/app](https://rechess.pages.dev/app/)**. Enter your chess.com name, pick a game (or paste a PGN or game link), and Stockfish runs on your device. It can be installed to the home screen, works offline, and on Android appears in the Share menu. The source is in [`docs/app`](docs/app); code shared with the extension (`core.js`, `i18n.js`, the translations and Stockfish) is copied from `extension/` by `node scripts/sync-app.mjs`, so run that after changing those files.

## Sync between devices

Settings → Sync keeps your settings the same on every computer and browser: all settings, the overview layout with the widget settings, rating goal, favourites, board and sound. Pick a sync server from the list (or enter your own) and create an account; you get an account ID (`rechess-XXXX-…`) to save as a text file and enter on your other devices. Everything is encrypted in the browser with a key derived from that ID, and the server only sees an anonymous token, so it cannot read what it stores and the same ID works on every server. Anyone can run a server (Node.js on Windows or Linux, Docker, or Cloudflare Workers): see [`server/`](server/README.md), and the issue form *Add a sync server* to get it listed.

## Install

There is no store listing yet, so you load it as an unpacked extension.

1. Download [`rechess-extension.zip`](https://github.com/wladermisch/rechess/releases/latest/download/rechess-extension.zip) from the [latest release](https://github.com/wladermisch/rechess/releases/latest) and unpack it into a folder of its own.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unpacked folder (the one that contains `manifest.json`).
4. Open chess.com and sign in. Rechess picks up your username automatically.

**Updates:** when a new version is out, the dashboard shows a notice with **Update now**. The first time, choose the unpacked folder and allow editing; Rechess then downloads the release, checks its checksum, replaces the files and restarts itself. You can also replace the files by hand and click the reload icon on the extension card.

## How it works

1. On a finished game, Rechess fetches the PGN from the public chess.com game archive.
2. A background (offscreen) document runs a pool of Stockfish workers and evaluates every position with two lines.
3. Moves are classified from the change in win probability. Accuracy uses a formula fitted to real chess.com values.
4. The result is drawn into the page and stored locally for the dashboard.

Details and limits:

- Categories and accuracy are **approximations**. In tests against real chess.com reviews the mean accuracy difference was about 5 points. Brilliant and Great moves are the least reliable categories.
- Only finished games can be analysed.
- The interface is available in English and German.

## Privacy

- Settings, game statistics, analyses and an engine cache are stored in `chrome.storage.local` on your machine.
- The extension talks only to `chess.com` and `api.chess.com`.
- The extension: no analytics, no accounts, no server of its own.
- Sync (optional, off until you set it up): your settings go to the sync server you pick, encrypted on your device. The server stores them under an anonymous token and cannot read them.
- The web app counts users anonymously: once a day it sends a SHA-256 hash of your chess.com name with a timestamp to a small Cloudflare Worker (source in `worker/`). No clear-text names, IP addresses or games are stored.
- Take Take Take links: the web app can't read Take Take Take pages itself, so the same worker fetches the public game or profile page for it (kept 5 minutes, nothing stored about who asked). The extension reads them directly.
- Your username is read from the chess.com page you are signed in to. You can also enter it by hand in the settings.

## Support the project

Rechess is free, its source code is public, and I build it in my spare time. If it helps you, you can support it on Ko-fi:

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/wladermisch)

**Goal: $5.** Publishing in the Chrome Web Store costs a one-time registration fee of $5. As soon as $5 in donations has been collected, I will pay it and publish Rechess there, so everyone can install it directly from the store instead of loading it unpacked.

## Development

There is no build step. The code is plain JavaScript.

```
extension/
  manifest.json      MV3 manifest
  background.js      service worker (offscreen document, API proxy, dashboard)
  offscreen.*        Stockfish worker pool
  content.js/css     button replacement, sidebar entry, auto-start
  inpage.js          analysis card and board overlay
  core.js            classification, accuracy, key moments (shared with dashboard)
  dashboard.*        dashboard page
  detect-main.js     reads the signed-in username from the page
  lib/               Stockfish 19 Lite, chess.js
  fonts/ icons/
  i18n.js            tiny translation helper (English strings are the keys)
  locales/           translations, one file per language (de.js)
```

Syntax check: `node --check extension/inpage.js` (repeat for the other files). For manual testing load the folder as an unpacked extension and open a finished game.

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to help, including how to add a language.

## License and credits

Since version 1.0.1 Rechess is **source-available** under the [PolyForm Strict License 1.0.0](https://polyformproject.org/licenses/strict/1.0.0) with additional permissions, see [LICENSE](LICENSE). In short: use it for anything (also coaching or streaming), read the code, and send pull requests or translations, but do not publish copies or changed versions, rebrand it, or sell it or put it behind a paywall. Versions up to 1.0.0 were released under the GNU GPL v3 and stay under it.

Bundled components keep their own licenses, among them Stockfish (GNU GPL v3), which runs as a separate engine: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Built with [Stockfish](https://stockfishchess.org/), [chess.js](https://github.com/jhlywa/chess.js), Bricolage Grotesque and Geist.
