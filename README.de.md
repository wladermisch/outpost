<p align="center"><img src="extension/icons/logo.svg" width="96" alt="Rechess Logo"></p>

<h1 align="center">Rechess</h1>

<p align="center">
Partieanalyse für chess.com, die auf deinem eigenen Rechner läuft, plus Dashboard für dein Konto.<br>
<img alt="Web-App-Nutzer" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fkibitz-users.ermisch-wlad.workers.dev%2Fstats&query=%24.users&label=Web-App-Nutzer&color=7a88ff"><br>
<a href="https://rechess.pages.dev/">Webseite</a> · <a href="https://rechess.pages.dev/app/">Web-App</a> · <a href="README.md">English version</a>
</p>

<p align="center"><a href="https://github.com/wladermisch/rechess/releases/tag/v2.0.0"><img src="docs/banner-2.0-de.svg" width="900" alt="Rechess 2.0: überall gleich. Sync zwischen Geräten, eigene Widgets, Handy-Übersicht, Lieblingspartien"></a></p>

<p align="center"><a href="https://ko-fi.com/wladermisch"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Unterstütze mich auf Ko-fi"></a></p>

Rechess ist eine Chrome-/Edge-Erweiterung (Manifest V3). Nach einer Partie ersetzt sie den Button *Partieanalyse* auf chess.com durch einen eigenen, analysiert die Partie lokal mit Stockfish und zeigt das Ergebnis direkt auf der normalen chess.com-Seite: Bewertungssymbole auf dem Brett, Pfeil für den besten Zug, Verlauf, Genauigkeit und Zugkategorien. Ein eigenes Dashboard zeigt Statistiken zu deinem Konto.

> **Nicht mit chess.com verbunden.** Rechess ist ein unabhängiges Hobbyprojekt. „Chess.com“ ist eine Marke des jeweiligen Inhabers. Die Erweiterung nutzt nur die öffentliche chess.com-API und die Seiten, die du ohnehin geöffnet hast.

## Warum Rechess

- **Kostenlos, ohne Abo.** Unbegrenzt viele Partieanalysen, kein Tageslimit, keine Bezahlstufe, hinter der die guten Funktionen stecken.
- **Keine Werbung, kein Upselling.** Nichts unterbricht deine Analyse. Der einzige Unterstützen-Link ist ein freiwilliger Ko-fi-Button, den du ausblenden kannst.
- **Kein Konto, keine Anmeldung.** Rechess braucht nur deinen öffentlichen chess.com-Namen.
- **Privat von Grund auf.** Die Engine läuft auf deinem eigenen Gerät. Deine Partien und Analysen werden nicht hochgeladen und bleiben im Browser.
- **Offener Quellcode.** Der gesamte Code liegt in diesem Repository: Jeder kann ihn lesen, prüfen, dass nichts hochgeladen wird, und ihn per Pull Request verbessern. Kopieren, umbenennen oder verkaufen ist nicht erlaubt (siehe [Lizenz](#lizenz-und-danksagung)).
- **Direkt auf der echten Partieseite.** Keine zweite Seite, in die du Partien kopieren musst: Die Analyse erscheint mitten in chess.com, und die Web-App deckt Handy und Tablet ab.
- **Engine nach Wahl.** Stockfish 19 Lite ist eingebaut. Stockfish 19 Full und das menschenähnliche Maia 3 sind optionale Downloads.
- **Fair Play.** Es werden nur beendete Partien analysiert, nie eine laufende.

## Funktionen

- **Analyse auf der echten Partieseite.** Brett, Sounds und Animationen bleiben original. Rechess ergänzt eine Karte in der Seitenleiste und ein kleines Overlay auf dem Brett.
- **Lokale Engine.** Stockfish 19 Lite (WebAssembly) läuft in deinem Browser. Es wird nichts hochgeladen.
- **Zugkategorien** nach dem Vorbild von chess.com: Brillant, Großartig, Theorie, Am besten, Exzellent, Gut, Ungenau, Fehler, Verpasst, Patzer, dazu die Genauigkeit je Spieler.
- **Schnell auf Laptops.** Mehrere Single-Thread-Engines rechnen verschiedene Stellungen parallel. Drei Stufen (Sparsam, Ausgewogen, Maximal), ein flacher Vorab-Durchgang und ein Stellungs-Cache halten es zügig.
- **Dashboard** (Klick auf das Symbol in der Leiste oder auf den Eintrag *Rechess* in der chess.com-Seitenleiste):
  - Übersicht deines Kontos: Wertungen, Ergebnisse, Aktivität, Eröffnungen, Wochentage, Spielende, Wertungsziel, aktuelle Form und mehr. Jedes Widget lässt sich ein- und ausschalten, verschieben und breit oder schmal stellen.
  - Tab **Leistung**: deine Patzer, Fehler, verpassten und brillanten Züge als Brettbilder, Genauigkeit je Spielphase, Sprung direkt zum Zug in der Partie.
  - Tab **Training**: Tagesaufgabe, Aufgaben aus deinen eigenen Fehlern, Eröffnungen und Endspiele, mit täglicher Serie.
  - Partientabelle, automatische Analyse der letzten Partien, Einstellungen (Engine, Tiefe, Stufen), Erklärungen.
  - Schneller Wechsel zwischen mehreren chess.com-Konten, dazu ein Lichess-Konto allein oder neben chess.com.
  - **Take Take Take** geht auch: Partien dort laufen über Lichess. Lichess-Namen eingeben oder den Link zum Take-Take-Take-Profil einfügen; Partielinks von Take Take Take lassen sich direkt analysieren.
  - **Andere Spieler ansehen** auf chess.com oder Lichess: Profil, Wertungen, Statistiken und Partien, die du analysieren kannst wie deine eigenen.
  - Eine kurze geführte Tour beim ersten Besuch.
- **Eigene Züge werden bewertet.** Zieh in der Analyse selbst, und Rechess bewertet deine Variante wie die Partie: Einstufung, Bewertung, besserer Zug und der jetzt beste Zug.
- **Analysen als Link teilen.** Wer den Link öffnet, sieht die komplette Analyse in der Web-App, ganz ohne Konto. Die Analyse steckt im Link selbst, es wird nichts hochgeladen.
- **PGN-Export** mit der Bewertung jedes Zuges, den üblichen Zeichen !/?/?? und dem besseren Zug nach Fehlern.
- **Oberfläche auf Englisch und Deutsch.** Standard ist Englisch, in den Einstellungen wechselst du auf Deutsch. Weitere Sprachen sind als Pull Request willkommen, siehe [Übersetzungen](CONTRIBUTING.md#translations) (auf Englisch).
- **Fair Play von Anfang an.** Rechess funktioniert nur bei beendeten Partien und zeigt nie Bewertungen oder Vorschläge während einer laufenden Partie.

## Web-App

Auf Handy und Tablet brauchst du keine Erweiterung: **[rechess.pages.dev/app](https://rechess.pages.dev/app/)**. Chess.com-Namen eingeben, Partie wählen (oder PGN bzw. Partie-Link einfügen), und Stockfish rechnet auf deinem Gerät. Sie lässt sich zum Startbildschirm hinzufügen, läuft offline und erscheint auf Android im Teilen-Menü. Der Quellcode liegt in [`docs/app`](docs/app); gemeinsamer Code mit der Erweiterung (`core.js`, `i18n.js`, die Übersetzungen und Stockfish) wird mit `node scripts/sync-app.mjs` aus `extension/` kopiert. Führe das nach Änderungen an diesen Dateien aus.

## Sync zwischen Geräten

Einstellungen → Sync hält deine Einstellungen auf jedem Rechner und Browser gleich: alle Einstellungen, der Aufbau der Übersicht mit den Widget-Einstellungen, Wertungsziel, Favoriten, Brett und Ton. Wähle einen Sync-Server aus der Liste (oder trag deinen eigenen ein) und leg ein Konto an; du bekommst eine Konto-ID (`rechess-XXXX-…`), die du als Textdatei speicherst und auf deinen anderen Geräten eingibst. Alles wird im Browser mit einem Schlüssel aus dieser ID verschlüsselt, und der Server sieht nur einen anonymen Token: Er kann nicht lesen, was er speichert, und dieselbe ID funktioniert auf jedem Server. Jeder kann einen Server betreiben (Node.js auf Windows oder Linux, Docker oder Cloudflare Workers): siehe [`server/`](server/README.md), und mit dem Issue-Formular *Add a sync server* kommt er in die Liste.

## Installation

Es gibt noch keinen Store-Eintrag, die Erweiterung wird entpackt geladen.

1. [`rechess-extension.zip`](https://github.com/wladermisch/rechess/releases/latest/download/rechess-extension.zip) aus dem [neuesten Release](https://github.com/wladermisch/rechess/releases/latest) herunterladen und in einen eigenen Ordner entpacken.
2. `chrome://extensions` (oder `edge://extensions`) öffnen und den **Entwicklermodus** einschalten.
3. **Entpackte Erweiterung laden** wählen und den entpackten Ordner auswählen (darin liegt `manifest.json`).
4. chess.com öffnen und anmelden. Rechess erkennt deinen Benutzernamen automatisch.

**Updates:** Gibt es eine neue Version, zeigt das Dashboard einen Hinweis mit **Jetzt aktualisieren**. Beim ersten Mal den entpackten Ordner auswählen und das Bearbeiten erlauben; Rechess lädt dann das Release, prüft die Prüfsumme, ersetzt die Dateien und startet sich neu. Alternativ die Dateien von Hand ersetzen und auf der Erweiterungskarte auf „Neu laden“ klicken.

## So funktioniert es

1. Bei einer beendeten Partie holt Rechess das PGN aus dem öffentlichen chess.com-Archiv.
2. Ein Hintergrunddokument (Offscreen) betreibt mehrere Stockfish-Worker und bewertet jede Stellung mit zwei Varianten.
3. Züge werden anhand der Änderung der Gewinnwahrscheinlichkeit eingeordnet. Die Genauigkeit nutzt eine an echten chess.com-Werten angepasste Formel.
4. Das Ergebnis wird in die Seite gezeichnet und lokal für das Dashboard gespeichert.

Grenzen:

- Kategorien und Genauigkeit sind **Näherungen**. Im Vergleich mit echten chess.com-Analysen lag die mittlere Abweichung der Genauigkeit bei etwa 5 Punkten. Brillant und Großartig sind am unsichersten.
- Nur beendete Partien lassen sich analysieren.
- Die Oberfläche gibt es auf Englisch und Deutsch.

## Datenschutz

- Einstellungen, Partiestatistiken, Analysen und ein Engine-Cache liegen in `chrome.storage.local` auf deinem Rechner.
- Die Erweiterung spricht nur mit `chess.com` und `api.chess.com`.
- Die Erweiterung: keine Analytik, keine Konten, kein eigener Server.
- Sync (freiwillig, aus, bis du ihn einrichtest): Deine Einstellungen gehen an den Sync-Server, den du wählst, auf deinem Gerät verschlüsselt. Der Server speichert sie unter einem anonymen Token und kann sie nicht lesen.
- Die Web-App zählt Nutzer anonym: Einmal am Tag wird ein SHA-256-Hash deines chess.com-Namens mit Zeitstempel an einen kleinen Cloudflare-Worker gesendet (Quelltext in `worker/`). Keine Klartext-Namen, IP-Adressen oder Partien werden gespeichert.
- Take-Take-Take-Links: Die Web-App kann Seiten von Take Take Take nicht selbst lesen, deshalb holt derselbe Worker die öffentliche Partie- oder Profilseite für sie (5 Minuten zwischengespeichert, nichts darüber, wer gefragt hat). Die Erweiterung liest sie direkt.
- Dein Benutzername wird von der chess.com-Seite gelesen, auf der du angemeldet bist. Du kannst ihn auch in den Einstellungen eintragen.

## Das Projekt unterstützen

Rechess ist kostenlos, sein Quellcode ist offen, und ich baue es in meiner Freizeit. Wenn es dir hilft, kannst du es auf Ko-fi unterstützen:

[![Unterstütze mich auf Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/wladermisch)

**Ziel: 5 $.** Die Veröffentlichung im Chrome Web Store kostet einmalig 5 $ Registrierungsgebühr. Sobald 5 $ an Spenden zusammengekommen sind, bezahle ich sie und veröffentliche Rechess dort, damit jeder es direkt aus dem Store installieren kann, statt es entpackt zu laden.

## Entwicklung

Es gibt keinen Build-Schritt, der Code ist reines JavaScript. Die Ordnerstruktur steht in der [englischen README](README.md#development). Syntaxprüfung: `node --check extension/inpage.js` (für die anderen Dateien wiederholen). Zum Testen den Ordner entpackt laden und eine beendete Partie öffnen.

Mithelfen: siehe [CONTRIBUTING.md](CONTRIBUTING.md).

## Lizenz und Danksagung

Seit Version 1.0.1 ist der Quellcode von Rechess **offen einsehbar** unter der [PolyForm Strict License 1.0.0](https://polyformproject.org/licenses/strict/1.0.0) mit zusätzlichen Erlaubnissen, siehe [LICENSE](LICENSE) (auf Englisch). Kurz: Du darfst Rechess für alles nutzen (auch als Trainer oder Streamer), den Code lesen und Pull Requests oder Übersetzungen schicken. Nicht erlaubt ist, Kopien oder veränderte Versionen zu veröffentlichen, Rechess umzubenennen, zu verkaufen oder hinter eine Bezahlschranke zu stellen. Versionen bis 1.0.0 stehen unter der GNU GPL v3 und bleiben es.

Mitgelieferte Komponenten behalten ihre eigenen Lizenzen, darunter Stockfish (GNU GPL v3), das als eigenständige Engine läuft: siehe [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
