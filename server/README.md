# Rechess sync server

Rechess can keep your settings (and, if the server allows it, your analyses) the same on every computer and browser.
For that it needs a sync server. Anyone can run one: this folder has everything for it. Hosts decide whether their
server stores **settings only** or **settings and analyses**.

## What the server sees

Nothing readable. The app makes up the account ID itself (`rechess-XXXX-XXXX-…`) and never sends it:

- it sends a token derived from the ID; the server stores only a hash of that token,
- every value is encrypted in the browser (AES-GCM) with a key that is also derived from the ID.

So the server holds encrypted data under anonymous keys. It cannot tell who an account belongs to or what is in it.
Because nothing depends on the server, one ID works on every server: switching servers means uploading to the new one.

## Run it

### With Node.js (Windows, Linux, macOS)

Needs Node.js 22.13 or newer, nothing else (SQLite is built into Node).

```sh
cd server
node --no-warnings=ExperimentalWarning node.js
```

The server listens on port 8787 and keeps its data in `./data/rechess-sync.db`. Settings are environment variables:

```sh
# Linux / macOS
RECHESS_NAME="My server" RECHESS_ANALYSES=1 PORT=8787 node node.js
```

```powershell
# Windows PowerShell
$env:RECHESS_NAME = "My server"; $env:RECHESS_ANALYSES = "1"; node node.js
```

Rechess talks to servers over **HTTPS only** (the web app runs on https and browsers block plain http from there).
Put the server behind a reverse proxy with a certificate (Caddy, nginx, IIS …) and set `RECHESS_TRUST_PROXY=1`,
so the rate limits see the visitors' addresses.

### With Docker (HTTPS included)

```sh
cd server
cp .env.example .env      # fill in your domain and the server's name
docker compose up -d
```

This starts the server and [Caddy](https://caddyserver.com/), which gets a certificate for your domain by itself.
The domain must point to the machine, ports 80 and 443 open. Data stays in the Docker volume `sync-data`.

Without Compose: `docker build -t rechess-sync . && docker run -d -p 8787:8787 -v rechess-sync:/data rechess-sync`
(then HTTPS is up to you).

### On Cloudflare Workers (free plan is enough)

```sh
cd server/cloudflare
npx wrangler d1 create my-rechess-sync          # put the printed database_id into wrangler.toml
npx wrangler d1 execute my-rechess-sync --remote --file schema.sql
npx wrangler deploy
```

Change `name`, `database_name`, `database_id` and the `[vars]` in `wrangler.toml` first.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `RECHESS_NAME` | Rechess sync server | Name shown in the app |
| `RECHESS_OPERATOR` | | Who runs it |
| `RECHESS_CONTACT` | | A link or address for questions |
| `RECHESS_LOCATION` | | Where it runs, e.g. "Germany" |
| `RECHESS_NOTE` | | A short note shown in the app |
| `RECHESS_ANALYSES` | 0 | `0` settings only, `1` settings and analyses |
| `RECHESS_SETTINGS_KB` | 256 | Largest settings upload per account (at least 64) |
| `RECHESS_ANALYSES_MB` | 50 | Storage for analyses per account (at least 25) |
| `RECHESS_MAX_ITEMS` | 5000 | Analyses per account (at least 2000) |
| `RECHESS_MAX_ACCOUNTS` | 0 | Accounts in total (0 = no limit) |
| `RECHESS_NEW_PER_IP_DAY` | 20 | New accounts per address and day |
| `RECHESS_DELETE_AFTER_DAYS` | 0 | Remove accounts unused for so many days (0 = keep, else at least 90) |
| `PORT`, `HOST` | 8787, 0.0.0.0 | Where the Node.js server listens |
| `RECHESS_DB` | ./data/rechess-sync.db | The database file |
| `RECHESS_TRUST_PROXY` | 0 | `1` behind a reverse proxy |

### Minimum limits

So Rechess works the same on every server, the limits cannot go below a floor: lower values are raised to it.
Settings take a few KB per account once packed and encrypted, one analysed game about 4 to 8 KB, so the floors
leave plenty of room: 64 KB for settings, 25 MB and 2000 games for analyses, and accounts are kept at least
90 days after their last use. The app shows each server's limits and how long it keeps unused accounts.

What fits: one account's settings are about 2 to 5 KB on the server. A free Cloudflare D1 database (500 MB) holds
the settings of roughly 100,000 accounts; the free plan's 100,000 writes a day allow tens of thousands of syncs.

## Get listed in the app

Rechess shows a list of servers to choose from. To add yours, open an issue with the form
[Add a sync server](https://github.com/wladermisch/rechess/issues/new?template=sync_server.yml), or a pull request
that adds it to [`docs/sync-servers.json`](../docs/sync-servers.json). Users can also enter any server address by hand.

## API

| Request | Meaning |
|---|---|
| `GET /api/info` | Name, operator, capabilities (`settings`, `analyses`), limits |
| `GET /api/v1/settings` | The account's encrypted settings `{ rev, updated, data }`, 404 if none |
| `PUT /api/v1/settings` | `{ rev, data }`; `rev` is the revision the upload builds on. 409 with the current value if another device was faster |
| `GET /api/v1/items?since=rev` | Analyses changed since that revision (500 at a time, `more` if there are more) |
| `PUT /api/v1/items` | `{ items: [{ item, data }] }`, `data: null` marks a deleted analysis |
| `DELETE /api/v1/account` | Removes the account and everything in it |

Every request but `/api/info` carries `Authorization: Bearer <token>` (64 hex characters derived from the account ID).
`data` is base64. The first upload creates the account.
