# Contributing

Thanks for helping. Lookout is a small project, so keep changes focused.

Lookout's source code is public but not open source (see [LICENSE](LICENSE)): you may fork the repository on GitHub to work on a pull request, but not publish or host your own version. By sending a pull request, a patch or a translation, you agree that your contribution may be used, changed and published as part of Lookout under the project's license, now and later.

## Before you start

- Open an issue for larger changes so we can agree on the approach.
- Lookout must stay **post-game only**. Changes that show evaluations or suggestions during a live game will not be accepted.
- Everything runs locally. Please do not add network calls other than `chess.com` and `api.chess.com`, and no analytics.

## Setup

No build step is needed.

1. Clone the repository.
2. Load the `extension` folder as an unpacked extension (`chrome://extensions`, Developer mode).
3. Open a finished chess.com game and test.

## Checks

Run a syntax check on the files you changed:

```
node --check extension/inpage.js
```

Also describe in the pull request how you tested it (browser, game type, what you clicked).

## Code style

- Plain JavaScript, no framework, no build tooling.
- UI text is English. Every user-visible string goes through `t("English text")` (the English text is the key). Add the German translation to `extension/locales/de.js`.
- Keep the page unobtrusive: the extension adds to chess.com, it should not break it.

## Reporting bugs

Use the issue templates. Include the browser version, the extension version, and a game ID if the problem is game specific.

## Translations

The interface is English by default and can be switched in the Lookout settings. German is included. Other languages are welcome as pull requests.

1. Copy `extension/locales/de.js` to `extension/locales/<code>.js` (for example `fr.js`).
2. In the new file change `.de` to `.<code>` on the first line, set `_name` (the language's own name, e.g. "Français") and `_locale` (e.g. "fr-FR", used for dates), and translate the values. Keep the keys (the English text) and placeholders such as `{n}` or `{name}` unchanged. Tags like `{b}` and `{/b}` stand for bold markup.
3. Add the file to the `js` list of the first content script in `extension/manifest.json` (after `locales/de.js`) and to `extension/dashboard.html` (after `<script src="locales/de.js">`).
4. Load the extension unpacked, pick your language in the settings and click through the dashboard, the Performance tab and a finished game.
5. Open a pull request. Missing keys fall back to English, so a partial translation is fine.
