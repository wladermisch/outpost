# Third-party notices

Rechess bundles the following components.

| Component | Where | License |
|-----------|-------|---------|
| [Stockfish 19](https://stockfishchess.org/) (npm `stockfish@19.0.2`, Lite single-thread build) | `extension/lib/stockfish-19-lite-single.*` | GPL-3.0 (see `extension/lib/STOCKFISH-LICENSE-GPLv3.txt`) |
| Stockfish 19 Full (worker script `extension/lib/stockfish-19-single.js` bundled; the ~95 MB `.wasm` is downloaded by the user on request from the same npm package) | `extension/lib/stockfish-19-single.js` | GPL-3.0 |
| [chess.js](https://github.com/jhlywa/chess.js) (converted to a classic script) | `extension/lib/chess.global.js` | BSD-2-Clause |
| [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) (variable) | `extension/fonts/display.woff2` | SIL OFL 1.1 (`extension/fonts/LICENSE-bricolage.txt`) |
| [Geist](https://github.com/vercel/geist-font) (variable) | `extension/fonts/body.woff2` | SIL OFL 1.1 (`extension/fonts/LICENSE-geist.txt`) |
| Six chess piece sets (mpchess, cburnett, merida, papercut, rhosgfx, fantasy) | `extension/pieces/` | GPL-3.0+, GPL-2.0+, CC BY 4.0, CC0, MIT (authors and details in `extension/pieces/LICENSES.txt`) |
| Sound sets (Kenney, OpenGameArt) | `extension/sounds/` | CC0 1.0 (details in `extension/sounds/LICENSES.txt`) |
| [Lichess opening list](https://github.com/lichess-org/chess-openings) (opening names) | `extension/openings.js` | CC0 1.0 (public domain) |
| [Lichess puzzle database](https://database.lichess.org/#puzzles) (850 selected puzzles) | `extension/puzzles.js` | CC0 1.0 (public domain) |

The Stockfish source code is available from the Stockfish project and from the npm package above.

The project website in `docs/` reuses the same two fonts (Bricolage Grotesque and Geist, SIL OFL 1.1; licenses in `docs/fonts/`).

Optional downloads and the runtime they use:

| Component | Files | License |
|---|---|---|
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) 1.31.1 (`ort.wasm.min.js`, `ort-wasm-simd-threaded.mjs` bundled; the `.wasm` is downloaded on request from jsDelivr) | `extension/lib/ort/*` | MIT |
| [Maia 3](https://github.com/CSSLab/maia3) 23M network, ONNX export by bqrio (downloaded by the user on request from Hugging Face, not bundled); tokenization and move vocabulary re-implemented from the upstream description in `extension/maia.js` | – | AGPL-3.0 |
