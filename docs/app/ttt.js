// Take Take Take (taketaketake.com) support. Games there are played on Lichess, on the players' Lichess accounts, so
// nothing new is needed to analyse them: a game link of Take Take Take is turned into the Lichess game, a profile link
// into the Lichess name. Take Take Take has no public API: its public game page names both players (as on Lichess) and
// the end of the game, which is enough to find the game on Lichess. The extension reads that page itself; the web app
// can't (the site does not allow it from other sites), so there it comes through Lookout's small Cloudflare worker.
window.KBTTT = (() => {
  const NAME = /^[A-Za-z0-9_-]{2,30}$/;
  const GAME = /taketaketake\.com\/games\/([a-z0-9]{32})/i, USER = /taketaketake\.com\/users\/([A-Za-z0-9_-]{2,30})/i;
  const PROXY = "https://kibitz-users.ermisch-wlad.workers.dev/ttt?p=";
  const direct = () => location.protocol === "chrome-extension:";
  async function page(path) {
    const r = await fetch(direct() ? "https://taketaketake.com/" + path : PROXY + encodeURIComponent(path));
    if (r.status === 404) throw new Error(t("Not found on Take Take Take."));
    if (!r.ok) throw new Error(t("Take Take Take answered with error {n}", { n: r.status }));
    return r.text();
  }
  // both players of a game page: the name on Lichess and the one on Take Take Take, plus the end of the game
  function gameInfo(html) {
    const side = (c) => {
      const id = new RegExp(c + "Identity:\\$R\\[\\d+\\]=\\{([^{}]*)\\}").exec(html), pl = new RegExp(c + 'Player:\\$R\\[\\d+\\]=\\{displayName:"([^"]+)"').exec(html);
      const tn = id && /displayName:"([^"]+)"/.exec(id[1]);
      // only a player of a game on Lichess has a Lichess name (games against the computer there have none)
      const onLichess = !!(id && /domain:"lichess"/.test(id[1])) && !!pl && NAME.test(pl[1]);
      return { lichess: onLichess ? pl[1] : "", ttt: tn ? tn[1] : pl ? pl[1] : "" };
    };
    const end = /endedTime:(\d+)/.exec(html);
    return { white: side("white"), black: side("black"), end: end ? +end[1] : 0 };
  }
  const lc = (s) => String(s || "").toLowerCase();
  // the Lichess id of a Take Take Take game link
  async function lichessGame(link) {
    const m = GAME.exec(link);
    if (!m) return null;
    const g = gameInfo(await page("games/" + m[1].toLowerCase()));
    if (!g.end) throw new Error(t("This Take Take Take game has not ended yet or could not be read."));
    if (!g.white.lichess || !g.black.lichess) throw new Error(t("This Take Take Take game was not played on Lichess (for example against the computer), so it can't be loaded."));
    const url = `https://lichess.org/api/games/user/${encodeURIComponent(g.white.lichess)}?since=${g.end - 900e3}&until=${g.end + 900e3}&max=40&moves=false`;
    const r = await fetch(url, { headers: { Accept: "application/x-ndjson" } });
    if (!r.ok) throw new Error(t("Lichess answered with error {n}", { n: r.status }));
    const want = [lc(g.white.lichess), lc(g.black.lichess)];
    const hit = (await r.text()).split("\n").map((l) => { try { return JSON.parse(l); } catch { return null; } })
      .filter((x) => x && x.players && lc(x.players.white.user && x.players.white.user.name) === want[0] && lc(x.players.black.user && x.players.black.user.name) === want[1])
      .sort((a, b) => Math.abs(a.lastMoveAt - g.end) - Math.abs(b.lastMoveAt - g.end))[0];
    if (!hit || Math.abs(hit.lastMoveAt - g.end) > 60e3) throw new Error(t("This Take Take Take game was not found on Lichess."));
    return hit.id;
  }
  // the Lichess name behind a Take Take Take profile link, read from one of that player's games
  async function lichessUser(link) {
    const m = USER.exec(link);
    if (!m) return null;
    const handle = m[1], html = await page("users/" + encodeURIComponent(handle));
    const ids = [...new Set([...html.matchAll(/\/games\/([a-z0-9]{32})/g)].map((x) => x[1]))].slice(0, 4);
    // the profile's own player: its display name may differ from the handle in the link ("Dina Belenkaya" for Dina_Belenkaya),
    // so names are compared without spaces and signs; failing that, the one player who is in every game of the profile
    const norm = (x) => lc(x).replace(/[^a-z0-9]/g, ""), seen = {};
    let n = 0;
    for (const id of ids) {
      const g = gameInfo(await page("games/" + id));
      n++;
      for (const s of [g.white, g.black]) {
        if (!s.lichess) continue;
        if (norm(s.ttt) === norm(handle) || norm(s.lichess) === norm(handle)) return s.lichess;
        seen[s.lichess] = (seen[s.lichess] || 0) + 1;
      }
    }
    const common = Object.keys(seen).filter((k) => seen[k] === n);
    if (n >= 2 && common.length === 1) return common[0];
    throw new Error(t("Take Take Take shows no games of “{u}”, so its Lichess name is unknown. Enter the Lichess name instead.", { u: handle }));
  }
  return { GAME, USER, lichessGame, lichessUser, isLink: (s) => GAME.test(s) || USER.test(s) };
})();
