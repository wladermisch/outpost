# Changelog

## Unreleased
- Faster analysis: the engine search per position has a ceiling (3 million nodes at depth 14, more for deeper settings). About one position in a hundred used to take 25 to 70 times as long as the others and held the game at "53 / 54"; all other positions are searched as before.
- After the extension was updated or reloaded, "Review" on an open chess.com tab reloads the page and starts the review, instead of failing with "Extension context invalidated".
- New logo: a pawn inside a rewind arrow, for going through your game again. Extension icons, website, phone app and the buttons on chess.com and Lichess use it; one indigo accent everywhere.
- "Brilliant" also in clearly won positions (up to about +9.5), as on chess.com: a piece sacrifice at +7 or +8 was rated only "best" before.

## 2.0.1
- The 2.0 numbers on the website and in the phone app keep their chessboard pattern with browser extensions that recolour pages (Dark Reader).
- The "New in Rechess 2.0" card stays until you close it with ✕, so you can try one new feature after the other; the ones you looked at get a tick.

## 2.0.0
- Settings, reordered: "Accounts" (chess.com, Lichess, history) and "Sync & data" (sync, settings file, what is stored on this device) instead of "Account & data" and "Sync". The cards flow down two columns, so there are no gaps to scroll past. The player search is not shown on the settings page. The accounts button that loads games is called "Load new games", so it is not mixed up with the sync.
- Sync: the server list shows name, status, operator, address and limits without cutting anything off; less text above it, "What is synced?" folds out. The guided tour for new users ends with an offer to set up sync right away.
- A short "New in Rechess 2.0" card on the overview (once, for those who used Rechess before) and on the phone, with links to the new features. The website and the README show the 2.0 banner.
- Phone app: the overview has the widgets of the computer dashboard (now also accuracy trend, time of day, White and Black, frequent opponents, best wins, game length), a period for the whole overview (30 / 90 days, 12 months) and the same widget settings (⚙) with own periods. Customising works on the widgets themselves: hidden ones stay greyed out in place, each has move, hide and settings buttons, and they can be dragged by their bar with a finger or the mouse. Older games are loaded when a widget needs them.
- Sync servers have floors every host keeps: at least 64 KB for settings and, with analyses, 25 MB and 2000 games per account; unused accounts are kept at least 90 days. The app shows each server's limits and how long it keeps unused accounts, and does not offer servers below the floors. The official server removes accounts unused for six months.
- Security: settings from an imported file or from another device are checked value by value (names, the rating goal, the widget layout and settings, favourites, board and sound); anything malformed is dropped, so nothing in such a file can end up as page code. Review headers shared by the web app are cleaned too. The sync server sends nosniff headers and writes the last-used date only once a day.
- Sync between devices (Settings → Sync): pick a sync server, create an account and get an account ID (rechess-XXXX-…) with a text file to save; on other devices enter the ID or load the file. All settings go along: overview layout with widget settings, rating goal, favourites, board and sound, recently viewed players (performance settings stay per computer). Changes on one device reach the others within seconds; changes on two devices at once are merged per setting. Everything is encrypted in the browser, the server never sees the ID. Move to another server or delete the account at any time.
- Sync server for anyone to host (server/): Node.js 22.13+ on Windows or Linux without packages, Docker with automatic HTTPS, or Cloudflare Workers with D1. The host chooses settings only or settings and analyses, and the limits. The official server (settings only) runs on Cloudflare. Servers join the list in the app through the new issue form "Add a sync server" (docs/sync-servers.json).
- Moving widgets while customising works like on a phone home screen: the widget itself lifts off and follows the mouse at once (on a touch screen at once by its bar, after a short hold on its content), a hole keeps its place and moves as soon as the widget's middle is over another one. Nothing is drawn again and nothing fades in anew. Hiding, showing, width and the arrow buttons change only that widget.
- Widget settings (⚙ while customising): openings by count, sort (most played, win rate, accuracy) and colour; best wins by opponent rating, accuracy or rating gap; how many games the recent form, frequent opponents and favourites show; 13, 26 or 52 weeks of activity; a fixed mode for the rating history. Most widgets can have their own period (10 / 30 / 90 days, 12 months, all, or the last 20 / 50 / 100 games), shown as a label next to their title.
- A new overview starts with a new default layout: latest game, ratings, key figures, daily puzzle, rating goal, recent form, rating history, opponents, accuracy trend, activity, move quality, openings, endings and profile.
- Looking at another player on the computer: the profile shows as soon as it is loaded and the games fill in while they arrive, instead of a blank "Loading" until all of them were there. Lichess sends about 8–20 games a second, so the first 300 games used to take 15 seconds or more; the first page now asks for 100 and each "Load older games" for 200. A busy Lichess (error 429) is named as such.
- Right after a game against the coach, chess.com shows its own block below the moves (coach note, move tally, review button). With Rechess open, its tally and review button are hidden as on the other pages, and Rechess sits right below the move list instead of at the very bottom.
- Customising the overview happens on the widgets themselves: every widget shows in its place, the hidden ones greyed out with "Show", the others with move, width and hide buttons. Drag a widget onto another to move it. The separate list is gone.
- Favourite games: a star next to every game in the games list marks it. "★ Favourites" there shows only those, and a new overview widget lists the latest eight.
- Settings → Account & data → "Settings on all devices": export all settings to a file and import it on another computer or browser (language, board and sound, analysis depth, overview layout, rating goal, accounts, favourites, recent players). Performance settings stay per computer.

## 1.3.2
- Faster web app: on a computer it goes straight to the dashboard in the first script, instead of loading and briefly showing the whole phone app first (the flash of an empty page with two menus). Pages and code now open from the offline cache right away and are refreshed in the background; a new version shows on the next visit. The two fonts are preloaded.
- "Update now" runs in Settings → Extension now, with a progress bar: download in MB, the check, the files being written. The button in the update notice opens that tab and starts there.
- The updater checks that every file is still there after writing. A virus scanner (Windows Defender flagged updater.js as a false positive) can remove a file right away; the update then stops before the new version counts and says what happened.

## 1.3.1
- Fixed: "Update now" failed with "Failed to fetch". The download starts at api.github.com and is forwarded to GitHub's file server; the extension only had permission for the second, so Chrome blocked the answer. It now has permission for both (api.github.com and github.com), falls back to the plain download link and says clearly when a download is blocked.

## 1.3.0
- New: an "Extension" tab in the dashboard settings: the running version, the version in your folder and the newest release, "Check for updates" (asks GitHub right away), "Update now" or "Reload now" when there is something new, a switch for the update notice, the remembered folder (and "Forget the folder"), "Restart the extension", and the settings for chess.com and Lichess (moved here from General).
- Fixed: the update notice could stay away for up to 12 hours after a new release, because the last answer from GitHub was kept that long; it now asks at most once an hour. If the files in your folder are newer than the running extension (replaced by hand without reloading), the dashboard says so and offers "Reload now".

## 1.2.1
- New: checkmate is shown on the board, in games against the coach and in the review: the mated king tips over with a red glow and "#", the winning king gets a crown.
- New: after a game against the coach, "Review the game" goes through your moves; the weaker ones show your move (yellow) and the better one (green) with the coach's comment. Your mistakes and blunders from coach games also become exercises under Weaknesses.
- The move symbols (best, excellent, good, theory, miss) are drawn icons everywhere now instead of emoji such as the thumbs-up, which looked different on every system.
- Fixed: on a computer the web app shows the dashboard, and that page never talked to the extension, so analyses made with the extension were missing there (only the phone layout shared them). The web dashboard now shares analyses and the username with the extension both ways too, and its settings (Account) say whether the extension is connected. Needs the extension from 1.2.0 on.

## 1.2.0
- Outpost is now called **Rechess**, from review and chess (like Lichess): several other chess projects already went by Outpost. The website and the web app move to https://rechess.pages.dev/; the old addresses (outpostchess.pages.dev and GitHub Pages) forward every page and shared link and, the first time, carry settings, training progress and saved analyses over. The download is now called `rechess-extension.zip`, the repository is wladermisch/rechess. Saved data and settings stay as they are.
- New: Take Take Take support. Games there are played on Lichess, on your Lichess account, so they count like your other Lichess games. A Take Take Take profile link works wherever a Lichess name is asked (first start, settings, player search), and a Take Take Take game link can be pasted into "Analyse a PGN or a game link": Outpost finds the same game on Lichess. The extension reads Take Take Take's public pages directly; the web app gets them through Outpost's Cloudflare worker, which keeps nothing about who asked.

## 1.1.0
- New (phone app): the overview widgets of the computer dashboard on the home page: recent form, rating goal, key figures, rating history, results, stronger and weaker opponents, activity, win rate by weekday, most played openings and how games end, from your games of the last 90 days. "Customise" turns them on or off and changes their order.
- Fixed (phone app): tapping Forward or Back quickly in a row sometimes showed the button press but did not move. Every quick tap now steps a move.
- New: Outpost updates itself. When a new version is out, the notice in the dashboard has an **Update now** button: it downloads the release from GitHub, checks it against the release's SHA-256 checksum, replaces the files in the folder you loaded the extension from and restarts. The first time, Chrome asks you to choose that folder and allow editing; Outpost checks that it really is this extension before writing anything. Only for the unpacked version; a copy from a store updates on its own.

## 1.0.2
- New move label **Tricky** (!?, purple), like chess.com's: not the best move (a good one or an inaccuracy), but a sacrifice, fork or mate threat that leaves the opponent one single reply that holds, while the best move was no such threat. Retreats and plain recaptures never count, so it is very rare. Older analyses show it after a new analysis.

## 1.0.1
- The download is now called `outpost-extension.zip`.
- Kibitz is now called **Outpost**. Another chess app already went by Kibitz; Outpost is the chess word for a square where your piece is safe and no pawn can drive it away, like your engine on your own device. Saved data, settings and the link between extension and web app stay as they are.
- License: from this version on Outpost is source-available under the PolyForm Strict License 1.0.0 with additional permissions (see LICENSE). Anyone may use it, also for coaching or streaming, read the code and send pull requests or translations; publishing copies or changed versions, rebranding and selling are not allowed. Versions up to 1.0.0 stay under the GNU GPL v3. Bundled components such as Stockfish keep their own licenses.
- The website and the web app moved to Cloudflare Pages: https://outpostchess.pages.dev/. The old address forwards every page and shared link and, the first time, carries settings, training progress and saved analyses over. The extension connects to the web app at both addresses and links to the new one.
- Fixed: a game that just ended was missing from the dashboard until chess.com's public archive caught up, which can take a while. The dashboard in the extension now also reads chess.com's own game list and adds the newest games from there; it also refreshes after 5 minutes instead of 15.
- Fixed: on phones (Safari) two quick taps, such as picking a piece and its target square, could zoom the page in, with no way back out without reloading. Quick second taps no longer zoom, and if the page does get zoomed it snaps back.
- Fixed: the computer review showed the header twice; the active move stays visible in the move list; the dashboard no longer flashes an empty English page while it loads.

## 1.0.0
- New: look up any player. A search field (chess.com or Lichess, a name or a profile link) opens that player's profile, ratings, statistics and games, in the dashboard on its own page and in the phone app from the home screen. Their games can be analysed like yours, and in the dashboard every opponent name is a link to that player. Nothing of it is saved to your account; "Back to my overview" returns to your own data.
- New: share an analysis as a link. The Share button in the review (phone app and web dashboard) and in the Kibitz panel on chess.com copies a link (or opens the share sheet on phones); whoever opens it sees the whole review in the web app, at the same move and from the same side, without an account. The analysis travels in the link itself (moves and engine lines after the #), so it is never uploaded anywhere; labels, accuracy and key moments are computed again from it. Shared analyses can be saved to your own.
- New: a short guided tour on the first visit (dashboard and phone app) shows where to analyse, train, customise the overview and look up players. "Show the tour again" in the settings brings it back.
- New: copy a game as PGN from the review (web app), with the evaluation after every move ([%eval], read by chess.com, Lichess and ChessBase), the usual !!/!/?!/?/?? signs and the better move after each mistake.
- New: the players you looked at last are remembered: as quick links under the search in the phone app and as suggestions in the dashboard's search field.
- Changed: smoother pages. The dashboard cross-fades between pages, the phone app brings its pages in part by part, ratings count up, loading games shows placeholders, and the active tab is marked with a soft pill. All of it is off when your system asks for reduced motion.
- Fix: the switches in the dashboard settings (Support button, chess.com engine row, Kibitz on chess.com and Lichess) were invisible since 0.9.0 and squeezed their text into a narrow column.
- Fix: a batch analysis that was running while you opened another player's page skipped the remaining games, and that page then showed your own statistics.
- Fix: Lichess analyses made in the web app now reach the extension's dashboard too.
- Fix: the player page in the phone app shows 30 games at a time instead of all games of a month at once (hundreds for busy players), and an error while loading older games is shown.
- Docs: the FAQ said Kibitz does not work with Lichess; it does since 0.9.0. README and website list the new features.

## 0.9.0
- New: the overview is made of widgets. "Customise" shows them all with a short description; each has a switch, can be made wide or narrow, and is dragged into place (in the list or directly on the overview, where each widget gets a Hide button). New widgets: rating goal (pick a mode and a target rating, with a progress bar), recent form (your last ten games and your streaks), stronger and weaker opponents, accuracy trend, win rate by time of day, White and Black (results and favourite openings per colour), frequent opponents, best wins and game length. Your latest game is a widget now too. Widgets that are new start where they belong; the less common ones start hidden.
- New (extension): your own moves in the review on chess.com are rated now, like the game: label (best, mistake …), evaluation bar, "Better was …", the best move now as an arrow and in the text, and your line. Earlier the review said there was no evaluation for its own variation.
- New: Lichess. Connect a Lichess account in the settings (or on its own, without chess.com); Kibitz loads its games and counts them in the statistics, ratings, openings, weaknesses and training. With both accounts the overview gets a source filter (chess.com, Lichess or both); ratings stay apart, because they are not comparable. In the extension Lichess games open on Lichess, whose analysis is free; the web app reviews them itself, and Lichess links can be pasted there.
- New (phone app): sign in with chess.com or Lichess, and add the other account in the settings. With both, the games of both appear in one list (marked by site), both sets of ratings stay apart, and statistics, analyses and training count all of them.
- New (extension): a Kibitz button in the Lichess header opens the dashboard, and the signed-in Lichess name is detected and used without entering it (its games load right away, also into an open dashboard).

## 0.8.0
- Fix (extension): games against the chess.com coach or a bot could not be reviewed: Kibitz loaded a different live game with the same number and closed again. Their moves now come from the board on the page.
- Fix: the phone review did not fit in Safari with its address bar. The head is now one line (date, result, opening; the names stand at the board) and the board gets smaller when the screen is short, so the coach text and the button bar always fit. The coach bubble keeps the same height from move to move (room for the move and two lines of text); the result of the game stands beside the last move. Phones no longer show Maia's moves (no room), and nothing can push the page wider than the screen anymore (it moved sideways between moves).
- Phones: the button bar at the bottom no longer zooms on a quick double tap, and the settings explain that Maia plays in the coach while its move estimation needs a larger screen.
- Tablets held sideways (iPad) show the review like a computer: board as high as the screen, panel with Maia beside it.
- New: Coach in Training. Play a whole game against the computer at your chess.com rating, at a level you choose, or adaptively (good moves make the coach stronger, mistakes weaker; the level is kept). The coach comments on every move, names book openings, lets you take back moves as often as you like and, after some mistakes, asks whether you want to take the move back. With Maia downloaded it plays like a human of that rating, otherwise a held-back Stockfish.
- New: the coach has an engine choice. Maia (human-like) is the default and is downloaded once with a progress bar when the first game starts; Stockfish needs no download.
- New: a Back button in the trainer (also the left arrow key) takes your last move and the answer back, to look for a better one.
- New: after a wrong move the trainer plays the opponent's answer and the engine's follow-up on the board (up to four moves) and says what the line costs, e.g. "Qxg5+, after that hxg5, Bxc5: you lose material worth 3 pawns". "Show the answer again" replays it.
- Changed: after a good but not best move the trainer now always offers to look for the better one, also in endgames.

## 0.7.6
- Fix: opening names in the dashboard were cut from the chess.com link ("Petrovs Defense Three"); they now come from the moves and the Lichess opening list ("Petrov's Defense"). The history is loaded again once for this.
- Fix: long opponent names broke mid-word and could make the phone app wider than the screen.
- Changed: the Games tab of the phone app lists only saved analyses that are not already in "Your games" (imports, older games), so nothing appears twice.
- Changed: the review on computers has one scrolling list (the moves); move quality folds out, "Key moment" jumps to the next one.
- Changed: the web app's settings no longer show switches that only matter for the extension.
- New: the web app fades between pages, the options sheet slides up, toasts appear softly and buttons react to touch.
- Fix: the update time in the dashboard header no longer wraps onto two lines.
- Fix: changing pieces, colours or sounds in the settings no longer makes all pictures flicker (extension and web app).
- New: the phone web app can analyse several games at once (Games tab: latest 3 / 5 / 10 / 20 / 50 or all), one after the other; the screen stays on meanwhile.
- Changed: on phones the review no longer scrolls and a double tap on the board no longer zooms in.
- New: the options sheet of the phone review can play the game and jump to the start or the end.
- Fix: about 20 German texts of the web app (for example "Abspielen") were never used.
- Fix: after an update the web app could keep showing the old version for up to 10 minutes; it now asks the server for changed files every time it opens.
- New: in the web app review you can play your own moves on the board (drag or tap). Kibitz checks them with the engine and labels them like the game moves; "Back to game" or the arrows return to the game. Right-click arrows work there too.
- New: on computers the opening reached so far stands above the moves and changes with every move, like on chess.com.
- New: flipping the board in the review is animated.
- Fix: opening a key moment from "Performance" in the web app jumps to that move, and "Back" returns to "Performance" instead of the overview.
- Fix: the phone layout no longer flashes up for a moment when a review opens on a computer.
- Fix: the review controls showed up below the board on phones.
- New: the web app review shows the name of the opening (from the Lichess opening list), under the title for the whole game and in the coach bubble for theory moves. Transpositions are recognised.
- Changed: the browser language is used until you pick a language yourself (web app and extension).
- Fix: in the web app on computers the review did not fit in the window (your own name and the last line were cut off). Board and side panel now fit the window height exactly.
- Changed: review controls like on chess.com: big arrow buttons in one row, below them labelled switches for flip, best move and ideas.

## 0.7.5
- Fix: in Training on iPhones, moving pieces left thin streaks on the board.
- Fix: after the first good move in a weakness puzzle, the task still showed the move from your game. It now says "Find the next move" and which move your opponent played.
- Fix: the text after a wrong move sounded like the solution ("The best answer is …"). It now clearly says what your opponent answers, and the evaluation reads "before … now …".
- Fix: the engine's second-best move was sometimes called "good, but there is a better one" because of small differences between two searches.

## 0.7.4
- New: Training analyses more of your games in the background while you train. It keeps a small stock of open mistakes (on phones with one engine, to save battery), new ones appear in the list, and "Analyse 3 more games" asks for more. It pauses in a background tab and stops when you leave Training.
- New: in Training, touching an own piece that has no legal move makes it shake and says why (check, blocked or pinned) instead of doing nothing.
- Fix: in Training on phones the page behind could be scrolled and the panel ran off the bottom edge.
- Fix: sounds could stay silent on iPhones: the audio is now unlocked with the first tap, also after the app was in the background.
- New: yellow "idea" arrows in the web app review, like on chess.com: the check a move blocks, the piece it defends (and who attacks it), the piece it attacks (and who defends it). A short line in the coach bubble says the same in words. Can be switched off with "↗ Ideas".
- New: arrows for knight moves are drawn as an "L", on every board.
- Fix: on phones the review did not fit on the screen. The empty line under the title and the gaps are gone, so board, rating and buttons fit without scrolling (checked for the size of an iPhone 15 Pro).
- Fix: in the web app the best-move arrow came one move too late. It now shows the better move before the move is played, like on chess.com.

## 0.7.3
- New: in Training a decent move is no longer simply accepted when a clearly better one exists (at least 3% win chance, or a forced mate). Kibitz says the move is good and asks whether you want to look for the better one. In puzzles a good alternative no longer counts as a mistake.
- Changed: no back button in the settings of the phone layout.
- Fix: a game of another account was counted as yours (as White) in Performance and Training.
- Fix: a month that chess.com could not deliver was marked as loaded, its games were missing for good.
- Fix: deleted analyses came back after the next sync between phone layout, desktop layout and extension.
- Fix: a broken or missing engine left the analysis hanging forever. Now there is an error message and it can be started again. Batch analysis ends with a message as well.
- Fix: closing Kibitz while the engine was starting left engines running in the background.
- Fix: changing depth or performance in the panel could overwrite other settings. An odd depth (for example 13) was empty in the panel and turned into 0.
- Fix: results of Stockfish Lite were reused after switching to Full.
- Fix: a batch analysis could overwrite a game that another tab had just saved.
- Fix: "jump to the start" only uses the arrow buttons below the move list, never another button of the page.
- Faster: analysing a game again really needs no engine now (forced moves were always calculated again), less work on every move, less data when syncing with the web app.
- Security: the extension only loads the chess.com addresses it needs, checks everything it takes over from the web app, and the web app has a content security policy.
- Fix: on phones the text and buttons in Training were cut off and had to be scrolled. The panel now always has enough room, shows only what matters at the moment and keeps the buttons in one row.

## 0.7.2
- Fix: on chess.com's analysis page every symbol, rating and arrow appeared one move too late.
- Changed: Kibitz blue is the default board colour.
- Removed: the sound sets Felt and Piano (poor quality). Wood and Table stay.

## 0.7.1
- Fix: while the Kibitz review is open, chess.com's review button is hidden and Kibitz always sits above the buttons, also right after a game.
- Fix: on chess.com's analysis page Kibitz was attached below everything. It now sits between the move list and the buttons, like on the game page. The floating "Game review" button disappears while the review is open, and the starting position no longer shows the last move's rating.
- Fix: reloading a game you just played no longer searches for a new opponent ("matchmaking failed"). The leftover chess.com command is removed from the address once the game is over.
- Changed: the boards in the dashboard, Training and web app no longer load chess.com's piece pictures. Six free piece sets are bundled instead, so the boards also work offline.
- New: choose pieces, board colours (eight), sound set and volume in Settings > Board & sound.
- New: softer sounds: Wood, Felt, Table and Piano. The harsh buzz for wrong moves is gone.
- New: the analysis in the web app uses the same board as Training, with real pieces, animation and (with a mouse) arrows.
- Changed: the settings are split into tabs, in the dashboard and in the phone layout.

## 0.7.0
- New: Training, a full-screen view with board and sidebar. Move pieces by dragging or clicking, with animation and sounds; right-click and drag draws arrows. Four parts:
  - Daily puzzle: the same for everyone on the same date, with the last six days to catch up. Taken from the Lichess puzzle database and bundled, so it works offline.
  - Weaknesses: your own blunders, mistakes and misses. The trainer first plays the move from your game and takes it back, then you look for something better (up to three moves).
  - Openings: eleven openings, first with arrows and a short reason for every move, then from memory.
  - Endgames: nine basic endgames against the engine and 120 endgame puzzles.
- New: moves are written in words ("Knight takes on e5") next to the notation. Daily streak and a daily puzzle tile in the Overview. The Explanations tab is gone, Settings links to the online documentation.
- New: the phone layout of the web app has Training too, with the same progress as the desktop layout in that browser.
- Fix: the phone layout forgot the German language after a reload.
- Changed: Performance now shows only your biggest blunders and your best moves, plus move quality and accuracy trend; "Train" opens the puzzle in Training.
- Fix: chess.com's own engine row is now hidden on every game page when the setting is on, not only after the Kibitz panel was opened.

## 0.6.7
- Fix: "PGN not found in the archive" right after a game. The chess.com archive lags a few minutes behind, so Kibitz now rebuilds the game from the game data itself when the archive does not have it yet.

## 0.6.6
- "Counts as decided from" is much higher by default (±15) and in the computer setup (±12 to ±20, slider up to ±30), so mate scores (M3, M2 …) and accuracy near the end of a game are no longer cut short by the fast first pass.
- Computer setup now says honestly that browsers report at most 8 GB of memory and that the cores are logical threads.
- New: "Set up for this computer" button (Settings > Performance) picks preset, depth and fast first pass from the reported cores and memory.
- Maia setting renamed to "Enable Maia move estimation"; clearer explanation of the "decided from" threshold (advantage in pawns).

## 0.6.5
- Fix: "Extension context invalidated" errors on chess.com tabs that were open while the extension was reloaded or updated; the orphaned script now stops quietly (and a click on the Kibitz entry reloads the tab).
- Fix: console warnings "wasm streaming compile failed / Incorrect response MIME type" when starting Maia or Stockfish Full (downloaded wasm files are now served as `application/wasm`).
- Clearer wording for the Maia setting ("Show Maia move estimates").
- chess.com's light board veil is kept while you play your own moves (it marks a hypothetical position) and is removed again on the real game. Turning Maia off stops its calculations and frees its worker right away.

## 0.6.4
- Fix: after a test move on the chess.com analysis board the board no longer stays veiled (chess.com's `analysis-overlay`), and the arrow/symbols of the main line no longer stay over your own variation.
- Maia box keeps a fixed height and its last content while the next position is computed (no more jumping sidebar); the played move and Stockfish's best move are marked. Maia can be switched off in Settings without deleting the download.
- Option "Hide chess.com's own engine row" (on by default) while Kibitz is open.
- "Maximum speed" checkbox for batch analysis: all cores for this run only.

## 0.6.3
- New: engine models on demand. Settings > Engine can download Stockfish 19 Full (~95 MB, from the npm package via unpkg, SHA-256 checked, kept in the browser, removable). Lite stays bundled and is the fallback. Works in the extension and the web app on computers (`extension/engines.js`).
- New (web app): Maia 3 (human-like move predictions) as an optional download (~60 MB: the 23M network plus the ONNX Runtime wasm). The review shows the three most likely human moves at the player's rating and how likely the played move was. Runs locally in a worker (`extension/maia.js`). In the extension, the chess.com review panel shows the same box (runs in the offscreen document).

## 0.6.2
- Dashboard: "Your latest game" card with a button to analyse it (or view the analysis).
- New blue look: shared palette with the web app, slowly drifting gradient background, gradient cards for profile and latest game.
- Web app on computers: dedicated review layout (board in window height, side panel with moves, play/pause, keys: arrows, Space, F) with the dashboard header; analyses open in the same tab.

## 0.6.1
- Fix (fair play): the analysis now ends as soon as the page is no longer the analysed game, for example after a rematch or a new game. Before, arrows and symbols of the old game could stay over a live game.
- Fix: only one Kibitz review button in the game-over window.
- Dashboard shows a notice when a newer release is available on GitHub.
- Coach and bot game URLs (`/game/coach/ID`) are accepted.
- Web app on desktop browsers now shows the same dashboard as the extension (overview, performance, games, settings); analyses are made and stored in the web app (`dash.html`, generated by `scripts/sync-app.mjs`). A link switches to the phone layout and back.
- Web app: chess.com-style mobile review, move sounds and animation, badge on every move, statistics on the home screen.
- Web app: anonymous user counter (Cloudflare Worker, source in `worker/`), shown on the website and in the README.
- Extension: update notice in the dashboard (checks the latest GitHub release); Coach/bot game URLs (`/game/coach/ID`) are accepted.
- Web app: signed-in feel. Username is asked once, then the app opens on a dashboard (profile, ratings, "Your latest game" card, recent games) with tabs Home / Games / Settings. Data refreshes every time the app opens or comes back to the foreground; optional automatic analysis of the latest game.

## 0.6.0
- New: Kibitz web app at /app for phones and tablets (PWA): load games by username, analyse PGNs and game links, review with the same move categories, installable, works offline, Android Share target.
- The extension and the web app share analyses and the username when both are in the same browser (new content script `bridge.js` that only runs on the app page; full review data is stored per game under `rv:<id>`).
- The website shows the web-app instructions on phones and tablets, with a button for the extension instructions.
- `core.js` now returns the full analysis data so results can be saved and reopened; `i18n.js` also works outside the extension.

## 0.5.1
- Fix: dashboard no longer triggers a Content Security Policy error (inline image error handler removed).

## 0.5.0
- Settings: turn off the Support button in the dashboard header and the Kibitz entry in the chess.com sidebar.
- Batch analysis moved to Settings and the Performance tab. New option to analyse all games, with cancel. The page no longer re-renders after every game, only the progress panel updates.
- Project website on GitHub Pages (`docs/`), with a separate documentation page. Downloads come from the latest GitHub release.
- Interface is now **English by default**, with a language switch (English / German) in the settings. More languages can be added as pull requests.
- Ko-fi support links (settings, dashboard, README).
- Store description is in English.

## 0.4.2
- Category names and wording match chess.com (Theory, Best, Excellent, Inaccuracy â€¦).
- Only notable moves get a badge in the native move list.
- Own evaluation bar is hidden when chess.com's bar is visible.
- Clicking *Game Review* while the analysis is open flashes the card.
- Icons are available to the page (sidebar entry).

## 0.4.0
- Renamed to **Kibitz**, new logo and dashboard design.
- Analysis card integrated into the native sidebar.
- Performance tab with key moments, customisable overview, account switcher, *Kibitz* entry in the chess.com sidebar.

## 0.3.0
- Dashboard, account detection, history sync and batch analysis.

## 0.2.0
- Analysis on the native game page, parallel engine pool.

## 0.1.0
- First version.
