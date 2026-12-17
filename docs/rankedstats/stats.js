// Ranked Stats (stats.html). Everything is counted in the browser from data.json (this season) and
// older.json (earlier seasons, loaded when the chosen period needs it); both are built by
// rankedstats/page_data.py. No build step and no libraries.
//
// D.sets: [endedAt, map, winner (0/1, -1 draw), team0Wins, team1Wins,
//          [[player, team, brawler, rank] x6], [[seconds, winner, star player, stat lines or 0], ...]]
"use strict";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const nf = (digits) => new Intl.NumberFormat("nb-NO", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const [N0, N1, N2] = [nf(0), nf(1), nf(2)];
const num = (v) => (Math.abs(v) >= 100 ? N0 : Math.abs(v) >= 10 ? N1 : N2).format(v);
const pct = (v) => N0.format(v * 100) + " %";
const signed = (v) => (v > 0 ? "+" : "") + N0.format(v);
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
const DAY = 86400;

const MODES = {
  gemGrab: { name: "Gem Grab", icon: "gem_grab_icon", stat: "Gems holdt" },
  brawlBall: { name: "Brawl Ball", icon: "brawl_ball_icon", stat: "Mål" },
  bounty: { name: "Bounty", icon: "bounty_icon", stat: "Stjerner" },
  heist: { name: "Heist", icon: "heist_icon", stat: "Safe-skade" },
  hotZone: { name: "Hot Zone", icon: "hot_zone_icon", stat: "Sek. i sonen" },
  knockout: { name: "Knockout", icon: "knock_out_icon", stat: null },
};
// Positions in a stat line: [kills, deaths, damage, healing, taken, modeStat]
const BASE = { k: 0, d: 1, dmg: 2, heal: 3, taken: 4 };

// Per-game stats were added to the Brawl Stars API in late November 2026. A few earlier games were
// filled in from old battlelogs, but this is the first day with real coverage.
const STATS_FROM = Date.UTC(2026, 10, 30) / 1000;

let D, ROWS, BASELINE;
let older = null; // null: not asked for, then "loading", "done" or "failed"
const S = {
  period: "season", from: "", to: "", mode: "", rank: "", brawler: "", minis: false, pick: null, rankHow: "up",
  min: { spillere: 10, brawlere: 10, maps: 10, spiller: 3 },
  cols: "oversikt", rate: "game", scope: "ours", matchSort: "new", unit: "set", playerTab: "kamper",
  sort: {}, showLow: false, limit: 30, open: null, openGame: null,
};

/* ---------- Metrics ---------- */

const rated = (key) => (a) => {
  if (!a.g) return null;
  if (S.rate === "total") return a[key];
  if (S.rate === "min") return a[key] / (a.sec / 60);
  if (S.rate === "avg") return a.x[key] ? a[key] / a.x[key] - 1 : null;
  return a[key] / a.g;
};
const ratedFmt = (v) => (S.rate === "avg" ? (v > 0 ? "+" : "") + pct(v) : S.rate === "total" ? N0.format(v) : num(v));
const modeMetric = (mode) => ({
  label: MODES[mode].stat, stats: true, fmt: ratedFmt, rated: true,
  n: (a) => a.ms[mode]?.g || 0, unit: "kamper",
  get: (a) => {
    const m = a.ms[mode];
    if (!m) return null;
    if (S.rate === "total") return m.v;
    if (S.rate === "min") return m.v / (m.sec / 60);
    if (S.rate === "avg") return m.v / m.g / BASELINE[mode][5] - 1;
    return m.v / m.g;
  },
});
const M = {
  elo: { label: "Elo nå", only: "player", get: (a) => a.elo, fmt: (v) => N0.format(v) },
  eloDelta: { label: "Elo-endring", only: "player", get: (a) => a.eloDelta, fmt: signed, tip: "Endring i elo i valgt periode. Vises bare når perioden er innenfor én sesong, siden elo nullstilles mellom sesonger." },
  wr: { label: "Winrate", get: (a) => (a.w + a.l ? a.w / (a.w + a.l) : null), fmt: pct },
  sets: { label: "Sett", get: (a) => a.sets, fmt: N0.format },
  w: { label: "Seire", get: (a) => a.w, fmt: N0.format },
  l: { label: "Tap", get: (a) => a.l, fmt: N0.format, low: true },
  gwr: { label: "Kampwinrate", get: (a) => (a.gw + a.gl ? a.gw / (a.gw + a.gl) : null), fmt: pct, tip: "Andel enkeltkamper vunnet" },
  star: { label: "Star player", get: (a) => (a.starN ? a.star / a.starN : null), fmt: pct, tip: "Andel sett der spilleren ble star player. Spillet oppgir det bare for siste kamp i settet." },
  g: { label: "Kamper m/stats", stats: true, get: (a) => a.g || null, fmt: N0.format },
  kd: { label: "K/D", stats: true, get: (a) => (a.g ? a.k / Math.max(1, a.d) : null), fmt: N2.format, tip: "Kills delt på deaths" },
  k: { label: "Kills", stats: true, rated: true, get: rated("k"), fmt: ratedFmt },
  d: { label: "Deaths", stats: true, rated: true, low: true, get: rated("d"), fmt: ratedFmt },
  dmg: { label: "Skade", stats: true, rated: true, get: rated("dmg"), fmt: ratedFmt },
  taken: { label: "Skade tatt", stats: true, rated: true, get: rated("taken"), fmt: ratedFmt },
  heal: { label: "Healing", stats: true, rated: true, get: rated("heal"), fmt: ratedFmt },
  share: { label: "Skadeandel", stats: true, get: (a) => (a.teamDmg ? a.dmg / a.teamDmg : null), fmt: pct, tip: "Andel av lagets skade. 33 % er snittet." },
  kshare: { label: "Killandel", stats: true, get: (a) => (a.teamK ? a.k / a.teamK : null), fmt: pct, tip: "Andel av lagets kills. 33 % er snittet." },
  goals: modeMetric("brawlBall"), gems: modeMetric("gemGrab"), stars: modeMetric("bounty"),
  safe: modeMetric("heist"), zone: modeMetric("hotZone"),
  form: { label: "Siste 10", nosort: true },
};
const MODE_METRIC = { brawlBall: "goals", gemGrab: "gems", bounty: "stars", heist: "safe", hotZone: "zone" };
const COLSETS = {
  oversikt: ["Oversikt", ["elo", "wr", "sets", "kd", "k", "dmg", "share", "star", "form"]],
  kamp: ["Kampstats", ["g", "kd", "k", "d", "dmg", "taken", "heal", "share", "kshare"]],
  modus: ["Modus", ["goals", "gems", "stars", "safe", "zone"]],
  resultat: ["Resultater", ["elo", "eloDelta", "wr", "sets", "w", "l", "gwr", "star"]],
};
const RATES = { game: "Per kamp", min: "Per minutt", total: "Totalt", avg: "Mot snittet" };
const sampleOf = (m, a) => (m.n ? m.n(a) : m.stats ? a.statSets : a.sets);

/* ---------- Data ---------- */

const personOf = (p) => (S.minis && D.players[p]?.main != null ? D.players[p].main : p);
const isMini = (p) => D.players[p]?.main != null;
const nameOf = (p) => D.players[p]?.name ?? D.others[p - D.players.length];
const currentSeason = () => D.seasons.at(-1);
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s\-.&])\S/g, (c) => c.toUpperCase());
const brawlerName = (b) => titleCase(D.brawlers[b] || "?");

// Adds one file's sets to D. Each file numbers players and maps its own way, so translate.
function addSets(file) {
  const playerAt = file.tracked.map((tag) => D.players.findIndex((p) => p.tag === tag));
  const mapAt = file.maps.map(([mode, map]) => {
    const i = D.maps.findIndex((m) => m[0] === mode && m[1] === map);
    return i < 0 ? D.maps.push([mode, map]) - 1 : i;
  });
  const firstOther = D.players.length + D.others.length;
  for (const name of file.others) D.others.push(name);
  Object.assign(D.brawlers, file.brawlers);
  for (const set of file.sets) {
    const mode = file.maps[set[1]][0];
    if (!MODES[mode]) continue; // a mode this page doesn't know yet
    set[1] = mapAt[set[1]];
    D.sets.push(set);
    set[5].forEach((part, i) => {
      let p = part[0] < playerAt.length ? playerAt[part[0]] : firstOther + part[0] - playerAt.length;
      if (p < 0) p = D.players.length + D.others.push(file.tracked[part[0]]) - 1; // no longer followed
      part[0] = p;
      ROWS.push({ set, i, p, team: part[1], b: part[2], r: part[3], mode });
    });
  }
}

function start(file) {
  const ids = new Map(file.players.map((p, i) => [p.tag, i]));
  D = {
    generated: file.generated, tiers: file.tiers, seasons: file.seasons,
    players: file.players.map((p) => ({ ...p, main: ids.get(p.main) ?? null })),
    others: [], maps: [], brawlers: {}, sets: [],
  };
  // Live classes from BrawlAPI; brawler_classes.js covers the ones it doesn't know yet.
  Object.assign(BRAWLER_CLASSES, file.classes);
  BASELINE = file.baseline;
  ROWS = [];
  addSets(file);
}

const getJson = (name) => fetch(name, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`); return r.json(); });

function loadOlder() {
  older = "loading";
  getJson("older.json").then((file) => { addSets(file); older = "done"; }, (e) => { older = "failed"; console.error(e); }).then(render);
}

function periodRange() {
  const now = Date.now() / 1000;
  if (S.period === "season") return [currentSeason().start, Infinity];
  if (S.period === "7" || S.period === "30") return [now - S.period * DAY, Infinity];
  if (S.period === "stats") return [STATS_FROM, Infinity];
  if (S.period === "custom") {
    const local = (v) => new Date(v + "T00:00").getTime() / 1000;
    return [S.from ? local(S.from) : 0, S.to ? local(S.to) + DAY : Infinity];
  }
  if (S.period.startsWith("s")) {
    const i = D.seasons.findIndex((x) => "s" + x.id === S.period);
    return [D.seasons[i].start, D.seasons[i + 1]?.start ?? Infinity];
  }
  return [0, Infinity];
}

function filtered(extra) {
  const [from, to] = periodRange();
  const [rankMin, rankMax] = S.rank ? S.rank.split("-").map(Number) : [0, 99];
  const cls = S.brawler.startsWith("c:") ? S.brawler.slice(2) : null;
  const bid = S.brawler && !cls ? Number(S.brawler) : null;
  return ROWS.filter((r) =>
    r.set[0] >= from && r.set[0] < to && (!S.mode || r.mode === S.mode) &&
    r.r >= rankMin && r.r <= rankMax && (!bid || r.b === bid) &&
    (!cls || (BRAWLER_CLASSES[r.b] || "Unclassified") === cls) && (!extra || extra(r)));
}
// Minis count only when they are merged into the main account.
const ours = (r) => r.p < D.players.length && (S.minis || !isMini(r.p));
const belongsTo = (p) => (r) => r.p === p || (S.minis && D.players[r.p]?.main === p);
const resultOf = (r) => (r.set[2] < 0 ? 0 : r.set[2] === r.team ? 1 : -1);

function aggregate(rows, keyOf) {
  const groups = new Map();
  for (const r of rows) {
    const key = keyOf(r);
    let a = groups.get(key);
    if (!a) groups.set(key, (a = { key, sets: 0, w: 0, l: 0, gw: 0, gl: 0, star: 0, starN: 0, statSets: 0, g: 0, sec: 0, k: 0, d: 0, dmg: 0, heal: 0, taken: 0, teamDmg: 0, teamK: 0, x: { k: 0, d: 0, dmg: 0, heal: 0, taken: 0 }, ms: {}, form: [] }));
    const res = resultOf(r);
    a.sets++;
    if (res > 0) a.w++; else if (res < 0) a.l++;
    if (a.form.length < 10) a.form.push(res);
    let hasStats = false;
    for (const [dur, winner, star, lines] of r.set[6]) {
      if (winner >= 0) winner === r.team ? a.gw++ : a.gl++;
      if (star >= 0) { a.starN++; if (star === r.i) a.star++; }
      if (!lines) continue;
      hasStats = true;
      const me = lines[r.i];
      a.g++; a.sec += dur;
      for (const key in BASE) { a[key] += me[BASE[key]]; a.x[key] += BASELINE[r.mode][BASE[key]]; }
      lines.forEach((line, i) => { if (r.set[5][i][1] === r.team) { a.teamDmg += line[2]; a.teamK += line[0]; } });
      if (me[5] != null) { const m = (a.ms[r.mode] ||= { g: 0, v: 0, sec: 0 }); m.g++; m.v += me[5]; m.sec += dur; }
    }
    if (hasStats) a.statSets++;
  }
  return [...groups.values()];
}

function withElo(a) {
  const series = D.players[a.key].elo;
  a.elo = series.at(-1)?.[1] ?? null;
  return Object.assign(a, eloChange(D.players[a.key]));
}

// The one season the period lies in, or null when it spans a reset.
function eloSeason() {
  const [from, to] = periodRange();
  const season = D.seasons.findLast((s) => s.start < Math.min(to, Date.now() / 1000));
  return season && from >= season.start ? season : null;
}

// Players added mid-period have no known starting elo: they get eloPart (change since added), unranked.
function eloChange(player) {
  const season = eloSeason();
  if (!season) return { eloDelta: null };
  const [from, to] = periodRange();
  const pts = player.elo.filter((p) => p[2] === season.id && p[0] < to);
  if (!pts.length) return { eloDelta: null };
  const before = from === season.start ? null : pts.findLast((p) => p[0] <= from);
  const change = pts.at(-1)[1] - (before ?? pts[0])[1];
  return before || player.full.includes(season.id) ? { eloDelta: change } : { eloDelta: null, eloPart: [change, pts[0][0]] };
}
const playerAggs = () => aggregate(filtered(ours), (r) => personOf(r.p)).map(withElo);

/* ---------- Small pieces ---------- */

const img = (src, cls, alt = "") => `<img class="${cls}" src="${src}" alt="${esc(alt)}" title="${esc(alt)}" loading="lazy" onerror="this.style.visibility='hidden'">`;
const playerIcon = (p, cls = "ico") => {
  const id = D.players[p]?.icon;
  return id ? img(`https://cdn.brawlify.com/profile-icons/regular/${id}.png`, cls) : img("../images/rankedstats/fallback.png", cls);
};
const brawlerIcon = (b, cls = "ico") => img(`https://cdn.brawlify.com/brawlers/borders/${b}.png`, cls, brawlerName(b));
const modeIcon = (m, cls = "mode") => img(`images/gamemodes/${MODES[m].icon}.png`, cls, MODES[m].name);
const tierIcon = (rank) => { const t = D.tiers[rank - 1]; return t ? img(`images/ranks/icon_rank_sticker_${t.tier_name.toLowerCase()}.png`, "", t.label) : ""; };
const playerHref = (p) => `#/spiller/${D.players[p].tag.slice(1)}`;
const options = (entries, selected) => entries.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(selected) ? " selected" : ""}>${esc(t)}</option>`).join("");
const seg = (act, entries, selected, cls = "", label = "") => `<div class="seg ${cls}" role="group" aria-label="${label}">${entries.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === selected}">${t}</button>`).join("")}</div>`;
const date = (t, opt = { day: "numeric", month: "short" }) => new Date(t * 1000).toLocaleDateString("nb-NO", opt);
const kdText = (k, d) => `${k} ${k === 1 ? "kill" : "kills"}, ${d} ${d === 1 ? "death" : "deaths"}`;
const clock = (t) => new Date(t * 1000).toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" });

/* ---------- Filters ---------- */

// Rank tiers by name, best first: [{name, min, max}].
function tierList() {
  const by = {};
  for (const t of D.tiers) (by[t.tier_name] ||= { name: t.tier_name, min: t.value, max: t.value }).max = t.value;
  return Object.values(by).sort((a, b) => b.min - a.min);
}
const topRank = () => Math.max(...D.tiers.map((t) => t.value));
const tierImg = (name) => img(`images/ranks/icon_rank_sticker_${name.toLowerCase()}.png`, "", "");
const portrait = (b) => img(`https://cdn.brawlify.com/brawlers/borders/${b}.png`, "", "");

// The rank filter as {tier, how}; how is "up" (this tier and better) or "only".
function rankChoice() {
  if (!S.rank) return null;
  const [lo, hi] = S.rank.split("-").map(Number);
  const tier = tierList().find((t) => t.min === lo);
  if (!tier) return null;
  return { tier, how: hi === tier.max && (hi !== topRank() || S.rankHow === "only") ? "only" : "up" };
}
const rankValue = (tier, how) => `${tier.min}-${how === "only" ? tier.max : topRank()}`;
const rankText = (c) => !c ? "Alle ranks" : c.tier.max === topRank() ? c.tier.name : c.how === "only" ? `Bare ${c.tier.name}` : `${c.tier.name} og opp`;

function rankPanel() {
  const c = rankChoice(), how = c?.how ?? S.rankHow;
  return `<div class="pick-top">${seg("rankHow", [["up", "Og opp"], ["only", "Bare denne"]], how, "", "Hvilke ranks")}
      <button class="tile-all" data-act="rank" data-v="" aria-pressed="${!c}">Alle ranks</button></div>
    <div class="pick-grid ranks">${tierList().map((t) => `<button class="tile" data-act="rank" data-v="${rankValue(t, how)}" aria-pressed="${c?.tier.name === t.name}">${tierImg(t.name)}<span>${t.name}</span></button>`).join("")}</div>`;
}

function brawlerPanel() {
  const sections = BRAWLER_CLASS_ORDER.map((c) => {
    const ids = Object.keys(D.brawlers).filter((b) => (BRAWLER_CLASSES[b] || "Unclassified") === c)
      .sort((a, b) => brawlerName(a).localeCompare(brawlerName(b)));
    return ids.length ? `<section class="pick-sec"><div class="pick-head"><h3>${c}</h3><button class="link" data-act="brawler" data-v="c:${esc(c)}" aria-pressed="${S.brawler === "c:" + c}">Alle ${c}</button></div>
      <div class="pick-grid">${ids.map((b) => `<button class="tile" data-act="brawler" data-v="${b}" data-name="${esc(brawlerName(b).toLowerCase())}" aria-pressed="${S.brawler === b}">${portrait(b)}<span>${esc(brawlerName(b))}</span></button>`).join("")}</div></section>` : "";
  }).join("");
  return `<div class="pick-top"><input type="search" id="pick-q" placeholder="Søk etter brawler" aria-label="Søk etter brawler" autocomplete="off">
      <button class="tile-all" data-act="brawler" data-v="" aria-pressed="${!S.brawler}">Alle brawlere</button></div>
    <div class="pick-scroll">${sections}<p class="note" id="pick-none" hidden>Ingen brawlere med det navnet.</p></div>`;
}

function brawlerText() {
  if (!S.brawler) return "Alle brawlere";
  if (S.brawler.startsWith("c:")) return `Alle ${esc(S.brawler.slice(2))}`;
  return `${portrait(S.brawler)}${esc(brawlerName(S.brawler))}`;
}

const picker = (key, label, current, panel) => `<div class="field opt picker"><span id="pick-l-${key}">${label}</span>
  <button class="pick-btn" id="pick-${key}" data-act="pick" data-v="${key}" aria-expanded="${S.pick === key}" aria-labelledby="pick-l-${key} pick-${key}"><span class="cur">${current}</span><i aria-hidden="true">▾</i></button>
  ${S.pick === key ? `<div class="pick-panel ${key}" role="dialog" aria-label="Velg ${label.toLowerCase()}">${panel()}</div>` : ""}</div>`;

function renderFilters() {
  const page = route().page;
  const periods = [["season", "Denne sesongen"], ["7", "Siste 7 dager"], ["30", "Siste 30 dager"], ["stats", `Siden kampstats (${date(STATS_FROM)})`],
    ...D.seasons.slice(0, -1).reverse().map((s) => ["s" + s.id, `Sesong ${s.id} (fra ${date(s.start)})`]), ["all", "All time"], ["custom", "Egendefinert"]];
  const dirty = S.period !== "season" || S.mode || S.rank || S.brawler || S.minis;
  const rc = rankChoice();
  $("filters").innerHTML = `
    <div class="modes" role="group" aria-label="Modus">
      <button data-act="mode" data-v="" aria-pressed="${!S.mode}">Alle</button>
      ${Object.entries(MODES).map(([m, x]) => `<button data-act="mode" data-v="${m}" aria-pressed="${S.mode === m}" aria-label="${x.name}" title="${x.name}">${modeIcon(m, "")}</button>`).join("")}
    </div>
    <label class="field">Periode<select id="f-period" data-f="period">${options(periods, S.period)}</select></label>
    ${S.period === "custom" ? `<label class="field">Fra<input type="date" id="f-from" data-f="from" value="${S.from}"></label><label class="field">Til<input type="date" id="f-to" data-f="to" value="${S.to}"></label>` : ""}
    <button class="link filter-toggle" data-act="filters">Flere filtre</button>
    ${picker("rank", "Rank", `${rc ? tierImg(rc.tier.name) : ""}${rankText(rc)}`, rankPanel)}
    ${picker("brawler", "Brawler", brawlerText(), brawlerPanel)}
    ${page in S.min ? `<label class="field opt">Minimum<select id="f-min" data-f="min">${options([1, 3, 5, 10, 20, 50].map((n) => [n, `${n} sett`]), S.min[page])}</select></label>` : ""}
    <label class="check opt"><input type="checkbox" id="f-minis" data-f="minis"${S.minis ? " checked" : ""}>Slå sammen med minis</label>
    ${dirty ? `<button class="link" data-act="reset">Nullstill</button>` : ""}`;
  // Keep a desktop panel on screen when its button is far to the right.
  const panel = document.querySelector(".pick-panel");
  if (panel && getComputedStyle(panel).position === "absolute") {
    const over = panel.getBoundingClientRect().right - (innerWidth - 12);
    if (over > 0) panel.style.left = `${-over}px`;
  }
}

function closePicker(focusButton) {
  if (!S.pick) return;
  const key = S.pick;
  S.pick = null;
  renderFilters();
  if (focusButton) $("pick-" + key)?.focus({ preventScroll: true });
}

/* ---------- Sortable table ---------- */

// kind: player | brawler | map | mate | mode
function table(id, kind, aggs, cell, detail) {
  const visible = (k) => (!M[k].only || M[k].only === kind) && (k !== "eloDelta" || eloSeason());
  const isMain = kind === "player" || kind === "brawler" || kind === "map";
  let cols = COLSETS[S.cols][1].filter(visible);
  if (S.mode && S.cols !== "resultat") {
    cols = cols.filter((k) => !Object.values(MODE_METRIC).includes(k) || k === MODE_METRIC[S.mode]);
    if (MODE_METRIC[S.mode] && !cols.includes(MODE_METRIC[S.mode])) cols.splice(cols.length - 1, 0, MODE_METRIC[S.mode]);
    if (S.cols === "modus") cols = ["g", "kd", ...cols];
  }
  const sort = (S.sort[id] ||= { key: kind === "player" ? "elo" : "sets", asc: false });
  if (!visible(sort.key)) Object.assign(sort, { key: "elo", asc: false });
  if (!cols.includes(sort.key)) cols.unshift(sort.key);
  const m = M[sort.key];
  // Phones only have room for the sorted column and one more.
  const onPhone = (k) => k === sort.key || k === (sort.key === "wr" ? "sets" : "wr");
  const min = kind === "mode" ? 1 : S.min[route().page] ?? 3;
  const val = (a) => m.get(a);
  aggs.sort((a, b) => {
    const [x, y] = [val(a), val(b)];
    if (x == null || y == null) return (x == null) - (y == null);
    return (sort.asc ? x - y : y - x) || b.sets - a.sets;
  });
  const ok = aggs.filter((a) => val(a) != null && sampleOf(m, a) >= min);
  const low = aggs.filter((a) => !ok.includes(a));
  const top = Math.max(...ok.map((a) => Math.abs(val(a))), 0);

  const row = (a, n) => {
    const key = `${id}:${a.key}`;
    const open = S.open === key;
    return `<tr class="row${n ? "" : " low"}" data-act="${kind === "player" ? "player" : detail ? "open" : ""}" data-v="${esc(kind === "player" ? a.key : key)}">
      <td class="who"><${kind === "player" ? `a href="${playerHref(a.key)}"` : detail ? `button aria-expanded="${open}"` : "div"} class="ent"><span class="n">${n || ""}</span>${cell(a)}</${kind === "player" ? "a" : detail ? "button" : "div"}></td>
      ${cols.map((k) => {
        const c = M[k], on = k === sort.key;
        if (k === "form") return `<td class="extra"><span class="form" role="img" aria-label="${a.form.filter((x) => x > 0).length} seire i siste ${a.form.length}">${a.form.slice().reverse().map((x) => `<i class="${x > 0 ? "w" : x < 0 ? "l" : ""}"></i>`).join("")}</span></td>`;
        const v = c.get(a);
        let text = v == null ? "–" : c.fmt(v);
        if (k === "eloDelta" && a.eloPart) text = `<span class="part">${signed(a.eloPart[0])} siden ${date(a.eloPart[1])}</span>`;
        if (k === "elo" && v != null) text = `<span class="elo">${tierIcon(D.players[a.key].rank)}${text}</span>`;
        return `<td class="${on ? "sorted" : onPhone(k) ? "" : "extra"}">${text}${on && v != null && top ? `<i class="mag" style="width:${Math.max(2, Math.abs(v) / top * 100)}%"></i>` : ""}</td>`;
      }).join("")}</tr>${open && detail ? `<tr><td class="detail" colspan="${cols.length + 1}">${detail(a)}</td></tr>` : ""}`;
  };
  const groups = { Resultater: [], Kampstats: [], Modus: [] };
  Object.entries(M).forEach(([k, x]) => { if (visible(k) && !x.nosort) groups[x.n ? "Modus" : x.stats ? "Kampstats" : "Resultater"].push([k, x.label]); });
  const head = { player: "Spiller", brawler: "Brawler", map: "Map", mate: "Lagkamerat", mode: "Modus" }[kind];
  return `<div class="bar">
      <label class="field">Sorter etter<select id="sort-${id}" data-f="sort" data-id="${id}">${Object.entries(groups).map(([g, e]) => `<optgroup label="${g}">${options(e, sort.key)}</optgroup>`).join("")}</select></label>
      ${seg("cols", Object.entries(COLSETS).map(([k, v]) => [k, v[0]]), S.cols, "cols", "Kolonner")}
      ${cols.some((k) => M[k].rated) ? seg("rate", Object.entries(RATES), S.rate, m.rated ? "" : "cols", "Visning") : ""}
    </div>
    ${S.rate === "avg" && cols.some((k) => M[k].rated) ? `<p class="note${m.rated ? "" : " cols"}">«Mot snittet» sammenligner med snittet i samme modus, så de som spiller mye Hot Zone ikke får flest kills gratis.</p>` : ""}
    <div class="scroll"><table class="${isMain ? "main" : "main sub"}"><thead><tr><th class="who"><span>${head}</span></th>
      ${cols.map((k) => `<th class="${onPhone(k) ? "" : "extra"}"${k === sort.key ? ` aria-sort="${sort.asc ? "ascending" : "descending"}"` : ""}${M[k].tip ? ` title="${esc(M[k].tip)}"` : ""}>${M[k].nosort ? `<span>${M[k].label}</span>` : `<button data-act="sort" data-id="${id}" data-v="${k}">${M[k].label}${k === sort.key ? (sort.asc ? " ↑" : " ↓") : ""}</button>`}</th>`).join("")}
    </tr></thead><tbody>${ok.map((a, i) => row(a, i + 1)).join("")}${S.showLow ? low.map((a) => row(a, 0)).join("") : ""}</tbody></table></div>
    ${!ok.length ? `<p class="note">Ingen har nok data for dette valget. Prøv lavere minimum eller en lengre periode.</p>` : ""}
    ${low.length ? `<button class="more" data-act="low">${S.showLow ? "Skjul" : "Vis"} ${low.length} ${sort.key === "eloDelta" ? "uten elo fra start, eller " : ""}under minimum (${min} ${m.n ? "kamper" : m.stats ? "sett med kampstats" : "sett"})</button>` : ""}`;
}

function coverage() {
  const [from] = periodRange();
  return from < STATS_FROM - DAY ? `<p class="note">Kills, skade og annen kampstats finnes fra ${date(STATS_FROM, { day: "numeric", month: "long" })}. Winrate og sett gjelder hele perioden.</p>` : "";
}

function miniList(title, aggs, cell, min = 5, asc = false) {
  const top = aggs.filter((a) => a.sets >= min && a.w + a.l).sort((a, b) => (asc ? 1 : -1) * (M.wr.get(a) - M.wr.get(b)) || b.sets - a.sets).slice(0, 5);
  return `<div><h3>${title}</h3>${top.length ? `<ol>${top.map((a) => `<li>${cell(a)}<b>${pct(M.wr.get(a))}</b><small>${a.sets} sett</small></li>`).join("")}</ol>` : `<p class="note">For få sett (minst ${min}).</p>`}</div>`;
}
const mapCell = (a) => `${modeIcon(D.maps[a.key][0], "ico s")}<span>${esc(D.maps[a.key][1])}</span>`;
const bCell = (a) => `${brawlerIcon(a.key, "ico s")}<span>${esc(brawlerName(a.key))}</span>`;
const pCell = (a) => `${playerIcon(a.key, "ico s")}<span>${esc(nameOf(a.key))}</span>`;

function brawlerDetail(scope) {
  return (a) => {
    const rows = filtered((r) => r.b === a.key && scope(r));
    const versus = rows.flatMap((r) => r.set[5].filter((p) => p[1] !== r.team).map((p) => ({ ...r, foe: p[2] })));
    const foes = aggregate(versus, (r) => r.foe);
    return `<div class="lists">${route().page === "spiller" ? "" : miniList("Beste spillere", aggregate(rows.filter(ours), (r) => personOf(r.p)), pCell, 3)}
      ${miniList("Beste maps", aggregate(rows, (r) => r.set[1]), mapCell, 3)}${miniList("Best mot", foes, bCell)}${miniList("Dårligst mot", foes, bCell, 5, true)}</div>`;
  };
}
function mapDetail(scope) {
  return (a) => {
    const onMap = (r) => r.set[1] === a.key;
    const mine = aggregate(filtered((r) => onMap(r) && scope(r)), (r) => r.b);
    return `<div class="lists">${miniList(route().page === "spiller" ? "Spillerens beste brawlere" : "Beste brawlere (våre spillere)", mine, bCell, 3)}
      ${miniList("Beste brawlere (alle i kampene)", aggregate(filtered(onMap), (r) => r.b), bCell, 10)}
      ${route().page === "spiller" ? "" : miniList("Beste spillere", aggregate(filtered((r) => onMap(r) && ours(r)), (r) => personOf(r.p)), pCell, 3)}</div>`;
  };
}
const bigBrawler = (a) => `${brawlerIcon(a.key)}<span class="t">${esc(brawlerName(a.key))}<small>${BRAWLER_CLASSES[a.key] || ""}</small></span>`;
const bigMap = (a) => `${modeIcon(D.maps[a.key][0])}<span class="t">${esc(D.maps[a.key][1])}<small>${MODES[D.maps[a.key][0]].name}</small></span>`;

/* ---------- Matches ---------- */

const kdOf = (l) => l[0] / Math.max(1, l[1]);
const kdShow = (l) => `${l[0]}/${l[1]}`;
// [label, stat position or function, unit, mode, options]
const MATCH_SORTS = {
  new: ["Nyeste"], k: ["Flest kills", 0, "kills"],
  kd: ["Beste K/D", kdOf, "K/D", "", { tie: (l) => l[1], show: kdShow }],
  kdLow: ["Dårligste K/D", kdOf, "K/D", "", { low: true, tie: (l) => -l[1], show: kdShow }],
  dmg: ["Mest skade", 2, "skade"],
  // Safe damage is not part of "skade", and a 30-second game gives nobody time to do any.
  dmgLow: ["Minst skade", 2, "skade", "", { low: true, ok: (l, r, dur) => dur >= 60 && !(r.mode === "heist" && l[5]), note: () => `${S.unit === "set" ? "" : "Minst 1 min. "}Heist teller bare uten safe-skade.` }],
  d: ["Flest deaths", 1, "deaths"], heal: ["Mest healing", 3, "healing"],
  taken: ["Mest skade tatt", 4, "skade tatt"], gems: ["Flest gems holdt", 5, "gems", "gemGrab"],
  stars: ["Flest stjerner", 5, "stjerner", "bounty"], safe: ["Mest safe-skade", 5, "safe-skade", "heist"], zone: ["Lengst i sonen", 5, "sekunder", "hotZone"],
};

// One entry per set (all its games added up) or per game, following the "Per sett / Per kamp" switch.
function performances(rows, key) {
  const [, pos, , mode, opt = {}] = MATCH_SORTS[key];
  const out = [];
  const add = (r, gi, l, dur) => {
    if (opt.ok && !opt.ok(l, r, dur)) return;
    const v = typeof pos === "function" ? pos(l) : l[pos] || 0;
    if (opt.low || v > 0) out.push({ r, gi, line: l, v, text: opt.show ? opt.show(l) : N0.format(v), tie: opt.tie ? opt.tie(l) : 0 });
  };
  for (const r of rows) {
    if (mode && r.mode !== mode) continue;
    const games = r.set[6];
    if (S.unit === "game") {
      games.forEach((g, gi) => { if (g[3]) add(r, gi, g[3][r.i], g[0]); });
    } else if (games.length && games.every((g) => g[3]) && !(opt.low && games.length < 2)) {
      // One-game sets (the format below Mythic) would always win the "lowest" lists.
      add(r, null, [0, 1, 2, 3, 4, 5].map((j) => games.reduce((n, g) => n + (g[3][r.i][j] || 0), 0)), games.reduce((n, g) => n + g[0], 0));
    }
  }
  return out.sort((a, b) => (opt.low ? a.v - b.v : b.v - a.v) || a.tie - b.tie || b.r.set[0] - a.r.set[0]);
}
const unitSeg = () => seg("unit", [["set", "Per sett"], ["game", "Per kamp"]], S.unit, "", "Per sett eller kamp");

function scoreboard(set, team, highlight) {
  const games = set[6], gi = S.openGame;
  const mode = D.maps[set[1]][0];
  const withStats = games.filter((g) => g[3]);
  const shown = gi === null ? withStats : games[gi]?.[3] ? [games[gi]] : [];
  const heads = ["Kills", "Deaths", "Skade", "Tatt", "Healing", ...(MODES[mode].stat ? [MODES[mode].stat] : [])];
  const order = [0, 1, 2, 4, 3, 5].slice(0, heads.length);
  const totals = set[5].map((_, i) => order.map((pos) => shown.reduce((n, g) => n + (g[3][i][pos] || 0), 0)));
  const best = heads.map((_, c) => (c === 1 ? Math.min : Math.max)(...totals.map((t) => t[c])));
  const starOf = gi === null ? games.at(-1)?.[2] : games[gi]?.[2];
  const tabs = seg("game", [["all", "Hele settet"], ...games.map((g, i) => [String(i), `Kamp ${i + 1} <span class="${g[1] < 0 ? "" : g[1] === team ? "w" : "l"}">${g[1] < 0 ? "uavgjort" : g[1] === team ? "seier" : "tap"}</span> ${mmss(g[0])}`])], gi === null ? "all" : String(gi), "", "Kamp");
  return `<div class="board">${tabs}${shown.length ? "" : `<p class="note">Ingen kampstats lagret for ${gi === null ? "dette settet" : "denne kampen"}.</p>`}
    ${gi === null && shown.length && shown.length < games.length ? `<p class="note">Kampstats mangler for ${games.length - shown.length} av ${games.length} kamper.</p>` : ""}
    <table><thead><tr><th class="who">Spiller</th>${shown.length ? heads.map((h) => `<th>${h}</th>`).join("") : ""}</tr></thead><tbody>
    ${[team, 1 - team].map((t, n) => `<tr class="team"><td colspan="9">${n ? "Motstandere" : "Laget"}</td></tr>` + set[5].map((p, i) => p[1] !== t ? "" : `<tr class="${highlight(p[0]) ? "ours" : ""}"><td class="who"><${D.players[p[0]] ? `a href="${playerHref(p[0])}"` : "div"} class="ent">${brawlerIcon(p[2])}<span class="t">${esc(nameOf(p[0]))}<small>${esc(brawlerName(p[2]))}, ${D.tiers[p[3] - 1]?.label ?? "ukjent rank"}</small></span>${i === starOf ? '<span class="star">★ Star player</span>' : ""}</${D.players[p[0]] ? "a" : "div"}></td>
      ${shown.length ? totals[i].map((v, c) => `<td class="${v === best[c] ? "max" : ""}">${N0.format(v)}</td>`).join("") : ""}</tr>`).join("")).join("")}
    </tbody></table></div>`;
}

function matches(rows, who) {
  const sort = S.matchSort, highlight = (p) => (who == null ? p < D.players.length : belongsTo(who)({ p }));
  const bar = `<div class="bar"><label class="field">Sorter etter<select id="sort-matches" data-f="matchSort">${options(Object.entries(MATCH_SORTS).map(([k, v]) => [k, v[0]]), sort)}</select></label>
    ${sort === "new" ? "" : `${unitSeg()}<p class="note">${MATCH_SORTS[sort][4]?.note?.() ?? ""} Klikk på en rad for hele scoreboardet.</p>`}</div>`;
  let list;
  if (sort === "new") {
    const seen = new Set();
    list = rows.filter((r) => !seen.has(r.set) && seen.add(r.set));
  } else list = performances(rows, sort);
  if (!list.length) return bar + `<p class="note">Ingen kamper med disse filtrene.</p>`;
  const html = list.slice(0, S.limit).map((x, n) => {
    const r = sort === "new" ? x : x.r, set = r.set, [mode, map] = D.maps[set[1]];
    const key = `m:${D.sets.indexOf(set)}:${sort === "new" ? "" : x.gi + ":" + r.i}`, open = S.open === key;
    const when = `<span class="end hide-s">${date(set[0])}<small>${clock(set[0])}</small></span>`;
    let body;
    if (sort === "new") {
      const res = resultOf(r), score = r.team ? [set[4], set[3]] : [set[3], set[4]];
      const side = (t) => set[5].filter((p) => p[1] === t).map((p) => brawlerIcon(p[2])).join("");
      const names = set[5].filter((p) => p[1] === r.team && highlight(p[0])).map((p) => nameOf(p[0])).join(", ");
      const a = aggregate([r], () => 0)[0];
      body = `${modeIcon(mode)}<span class="trunc">${esc(map)}<small>${MODES[mode].name}</small></span>
        <span class="vs">${side(r.team)}<b class="${res > 0 ? "w" : res < 0 ? "l" : ""}">${score.join("–")}</b>${side(1 - r.team)}</span>
        <span class="trunc wide">${esc(who == null ? names : brawlerName(r.b))}<small>${a.g ? `${who == null && names.includes(", ") ? esc(nameOf(r.p)) + ": " : ""}${kdText(a.k, a.d)}` : "Ingen kampstats"}</small></span>
        <span class="end hide-s">${a.g ? N0.format(a.dmg) + "<small>skade</small>" : ""}</span>${when}`;
    } else {
      const won = x.gi === null ? set[2] : set[6][x.gi][1];
      body = `<span class="n">${n + 1}</span><span class="ent">${brawlerIcon(r.b)}<span class="t">${esc(nameOf(r.p))}<small>${esc(brawlerName(r.b))}</small></span></span>
        <span class="end"><span class="big">${x.text}</span><small>${MATCH_SORTS[sort][2]}</small></span>
        <span class="ent wide">${modeIcon(mode)}<span class="t">${esc(map)}<small>${kdText(x.line[0], x.line[1])}</small></span></span>
        <span class="hide-s ${won < 0 ? "" : won === r.team ? "w" : "l"}">${won < 0 ? "Uavgjort" : won === r.team ? "Seier" : "Tap"}</span>${when}`;
    }
    return `<div class="set"><button class="${sort === "new" ? "" : "perf"}" data-act="match" data-v="${key}" data-g="${sort === "new" ? "" : x.gi ?? ""}" aria-expanded="${open}">${body}</button>${open ? scoreboard(set, r.team, highlight) : ""}</div>`;
  }).join("");
  return `${bar}<div class="sets">${html}</div>${list.length > S.limit ? `<button class="more" data-act="more">Vis flere (${N0.format(list.length - S.limit)} igjen)</button>` : ""}`;
}

/* ---------- Records ---------- */

const RECORDS = ["k", "kd", "dmg", "heal", "d", "kdLow", "dmgLow", "taken", "gems", "stars", "safe", "zone"];

function recordsPage() {
  const rows = filtered(ours);
  const cards = RECORDS.map((k) => {
    const top = performances(rows, k).slice(0, 5);
    if (!top.length) return "";
    const [label, , , mode, opt = {}] = MATCH_SORTS[k];
    return `<section class="rec"><h2>${mode ? modeIcon(mode, "ico s") : ""}${label}</h2>${opt.note ? `<p class="note">${opt.note()}</p>` : ""}<ol>${top.map((x, n) => {
      const [m, map] = D.maps[x.r.set[1]];
      return `<li><button data-act="record" data-v="${D.sets.indexOf(x.r.set)}:${x.gi ?? "all"}:${x.r.i}" class="${n ? "" : "first"}">
        ${brawlerIcon(x.r.b)}<span class="trunc">${esc(nameOf(x.r.p))}<small class="trunc">${esc(map)}, ${MODES[m].name}, ${date(x.r.set[0])}</small></span><strong>${x.text}</strong></button></li>`;
    }).join("")}</ol><button class="link" data-act="allrec" data-v="${k}">Se hele lista</button></section>`;
  }).join("");
  return cards ? `<div class="recs">${cards}</div>` : `<p class="note">Ingen kamper med kampstats for disse filtrene.</p>`;
}

function renderDialog() {
  const box = $("dialog");
  if (!S.dialog) { if (box.open) box.close(); return; }
  const [si, , i] = S.dialog.split(":").map(Number), set = D.sets[si], part = set[5][i], [mode, map] = D.maps[set[1]];
  box.innerHTML = `<header>${modeIcon(mode)}<h2 id="dialog-title">${esc(map)}<small>${MODES[mode].name}, ${date(set[0])} kl. ${clock(set[0])}</small></h2><button class="close" data-act="close" aria-label="Lukk">✕</button></header>${scoreboard(set, part[1], (p) => p === part[0])}`;
  if (!box.open) box.showModal();
}

/* ---------- Player page ---------- */

let chartPoints = [];
function eloChart(p) {
  const [from, to] = periodRange();
  // Whole season: go by the season tag, since elo resets a little before the first sets are played.
  const season = eloSeason(), whole = season?.start === from;
  const pts = D.players[p].elo.filter((x) => (whole ? x[2] === season.id : x[0] >= from) && x[0] < to);
  chartPoints = [];
  if (pts.length < 2) return `<div class="chart"><p class="note">For lite elo-historikk i perioden.</p></div>`;
  const ys = pts.map((x) => x[1]), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const x = (t) => ((t - pts[0][0]) / (pts.at(-1)[0] - pts[0][0])) * 100, y = (v) => 88 - ((v - lo) / span) * 76;
  chartPoints = pts.map((q) => ({ x: x(q[0]), y: y(q[1]), t: q[0], v: q[1] }));
  const line = (yy) => `<line x1="0" x2="100" y1="${yy}" y2="${yy}" stroke="#202b47" vector-effect="non-scaling-stroke"/>`;
  return `<div class="chart" id="chart" role="img" aria-label="Elo fra ${ys[0]} til ${ys.at(-1)}, høyest ${hi}">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none">${line(12)}${line(88)}<polyline points="${chartPoints.map((q, i) => `${i ? `${q.x},${chartPoints[i - 1].y} ` : ""}${q.x},${q.y}`).join(" ")}" fill="none" stroke="#ffd23d" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    <line id="cross" y1="0" y2="100" stroke="#8490ae" vector-effect="non-scaling-stroke" visibility="hidden"/></svg>
    <span class="ax" style="left:0;top:-8px">${N0.format(hi)} elo</span><span class="ax" style="left:0;top:90%">${N0.format(lo)} elo</span><span class="ax" style="left:0;top:calc(90% + 20px)">${date(pts[0][0])}</span><span class="ax" style="right:0;top:calc(90% + 20px)">${date(pts.at(-1)[0])}</span></div>`;
}

function playerPage(p) {
  const P = D.players[p], rows = filtered(belongsTo(p));
  const everyone = playerAggs();
  const me = everyone.find((a) => a.key === p) ?? (rows.length ? withElo({ ...aggregate(rows, () => p)[0] }) : null);
  const minis = D.players.filter((x) => x.main === p).map((x) => x.name);
  const elo = P.elo.at(-1)?.[1];
  const kpi = (k) => {
    const m = M[k], v = me && m.get(me);
    const field = everyone.filter((a) => m.get(a) != null && sampleOf(m, a) >= S.min.spillere);
    const inField = field.includes(me);
    const place = inField ? 1 + field.filter((a) => (m.low ? m.get(a) < v : m.get(a) > v)).length : null;
    return `<button data-act="kpi" data-v="${k}" title="Se ledertavlen for ${m.label}"><span>${m.label}${m.rated ? " " + RATES[S.rate].toLowerCase() : ""}</span><strong>${v == null ? "–" : m.fmt(v)}</strong><em class="${place && place <= 3 ? "top3" : ""}">${place ? `nr. ${place} av ${field.length}` : isMini(p) && !S.minis ? "mini-konto" : "for få sett"}</em></button>`;
  };
  const best = ["k", "dmg", "heal", "safe"].map((k) => [k, performances(rows, k)[0]]).filter(([, x]) => x);
  const T = { kamper: "Kamper", brawlere: "Brawlere", maps: "Maps", modus: "Modus", lag: "Lagkamerater" };
  const mates = () => aggregate(rows.flatMap((r) => r.set[5].filter((q) => q[1] === r.team && personOf(q[0]) !== p && q[0] !== r.p).map((q) => ({ ...r, mate: q[0] }))), (r) => personOf(r.mate));
  const body = {
    kamper: () => matches(rows, p),
    brawlere: () => table("p-b", "brawler", aggregate(rows, (r) => r.b), bigBrawler, brawlerDetail(belongsTo(p))),
    maps: () => table("p-m", "map", aggregate(rows, (r) => r.set[1]), bigMap, mapDetail(belongsTo(p))),
    modus: () => table("p-mode", "mode", aggregate(rows, (r) => r.mode), (a) => `${modeIcon(a.key)}<span class="t">${MODES[a.key].name}</span>`),
    lag: () => `<p class="note">Tallene er ${esc(P.name)} sine når de spiller sammen.</p>` + table("p-l", "mate", mates(), (a) => `${playerIcon(a.key)}<span class="t">${esc(nameOf(a.key))}</span>`),
  }[S.playerTab];
  return `<section class="hero"><div class="id">${playerIcon(p, "")}<div><h1>${esc(P.name)}</h1>
      <span class="elo">${tierIcon(P.rank)}${D.tiers[P.rank - 1]?.label ?? "Ukjent rank"}${elo ? `, ${N0.format(elo)} elo` : ""}</span>
      <p>${P.tag}${P.main != null ? `, mini til <a class="link" href="${playerHref(P.main)}">${esc(nameOf(P.main))}</a>` : ` · <a class="link" href="/spiller/${P.tag.slice(1)}/">Spillerside og badges</a>`}${minis.length ? `<br>${S.minis ? "Inkluderer" : "Minis"}: ${esc(minis.join(", "))}` : ""}</p></div></div>${eloChart(p)}</section>
    <div class="kpis">${["wr", "sets", "kd", "k", "dmg", "heal", "share", "star"].map(kpi).join("")}</div>
    ${best.length ? `<div class="best"><h2>${S.unit === "set" ? "Beste sett" : "Beste enkeltkamper"}</h2>${best.map(([k, x]) => `<button data-act="best" data-v="${k}">${brawlerIcon(x.r.b)}<div><span>${MATCH_SORTS[k][0]}</span><strong>${N0.format(x.v)}</strong></div></button>`).join("")}</div>` : `<br>`}
    ${coverage()}
    <div class="bar">${seg("ptab", Object.entries(T), S.playerTab, "", "Statistikk")}</div>${body()}`;
}

/* ---------- Routing ---------- */

function route() {
  const [, page = "spillere", arg] = location.hash.split("/");
  return { page: ["spillere", "brawlere", "maps", "kamper", "rekorder", "spiller"].includes(page) ? page : "spillere", arg };
}

function render() {
  const focus = document.activeElement?.id;
  const { page, arg } = route();
  $("tabs").innerHTML = [["spillere", "Spillere"], ["brawlere", "Brawlere"], ["maps", "Maps"], ["kamper", "Kamper"], ["rekorder", "Rekorder"]]
    .map(([k, t]) => `<a href="#/${k}"${k === page || (k === "spillere" && page === "spiller") ? ' aria-current="page"' : ""}>${t}</a>`).join("");
  renderFilters();
  const scope = S.scope === "ours" ? ours : () => true;
  const pages = {
    spillere: () => `<div class="bar"><h1>Spillere</h1></div>${coverage()}` + table("players", "player", playerAggs(), (a) => `${playerIcon(a.key)}<span class="t">${esc(nameOf(a.key))}</span>`),
    brawlere: () => `<div class="bar"><h1>Brawlere</h1>${seg("scope", [["ours", "Våre spillere"], ["all", "Alle i kampene"]], S.scope, "", "Utvalg")}</div>${coverage()}` + table("brawlers", "brawler", aggregate(filtered(scope), (r) => r.b), bigBrawler, brawlerDetail(scope)),
    maps: () => `<div class="bar"><h1>Maps</h1></div>${coverage()}` + table("maps", "map", aggregate(filtered(ours), (r) => r.set[1]), bigMap, mapDetail(ours)),
    kamper: () => `<div class="bar"><h1>Kamper</h1></div>` + matches(filtered(ours), null),
    rekorder: () => `<div class="bar"><h1>Rekorder</h1>${unitSeg()}</div><p class="note">${S.unit === "set" ? "Hele sett, alle kampene lagt sammen." : "Enkeltkamper."} Kampstats finnes fra slutten av november. Klikk på en rekord for å se scoreboardet.</p>` + recordsPage(),
    spiller: () => { const p = D.players.findIndex((x) => x.tag === "#" + arg); return p < 0 ? `<p class="note">Vi følger ikke denne kontoen på ranked-siden. <a class="link" href="#/spillere">Se alle spillere</a></p>` : playerPage(p); },
  };
  if (periodRange()[0] < currentSeason().start && older !== "done") {
    if (!older) loadOlder();
    $("main").innerHTML = older === "failed" ? `<p class="note">Kunne ikke laste eldre sesonger. <button class="link" data-act="retry">Prøv igjen</button></p>` : `<p class="note">Laster eldre sesonger …</p>`;
    if (focus && focus !== "search") $(focus)?.focus();
    return;
  }
  $("main").innerHTML = pages[page]();
  $("updated").textContent = `Oppdatert ${date(D.generated)} kl. ${clock(D.generated)}. Nye kamper kommer hver halvtime.`;
  renderDialog();
  if (focus && focus !== "search") $(focus)?.focus();
}

const ACTIONS = {
  retry: () => { older = null; },
  mode: (v) => { S.mode = v; S.limit = 30; S.open = null; },
  reset: () => Object.assign(S, { period: "season", mode: "", rank: "", brawler: "", minis: false, from: "", to: "", pick: null }),
  pick: (v) => { S.pick = S.pick === v ? null : v; },
  rank: (v) => { S.rank = v; S.pick = null; S.limit = 30; S.open = null; },
  rankHow: (v) => { S.rankHow = v; const c = rankChoice(); if (c) S.rank = rankValue(c.tier, v); S.limit = 30; S.open = null; },
  brawler: (v) => { S.brawler = v; S.pick = null; S.limit = 30; S.open = null; },
  cols: (v) => { S.cols = v; }, rate: (v) => { S.rate = v; }, scope: (v) => { S.scope = v; },
  low: () => { S.showLow = !S.showLow; }, more: () => { S.limit += 30; },
  open: (v) => { S.open = S.open === v ? null : v; },
  ptab: (v) => { S.playerTab = v; S.open = null; S.limit = 30; },
  sort: (v, el) => { const s = S.sort[el.dataset.id]; S.sort[el.dataset.id] = { key: v, asc: s.key === v ? !s.asc : !!M[v].low }; },
  match: (v, el) => { S.open = S.open === v ? null : v; S.openGame = el.dataset.g === "" ? null : Number(el.dataset.g); },
  game: (v) => { S.openGame = v === "all" ? null : Number(v); },
  best: (v) => { S.playerTab = "kamper"; S.matchSort = v; S.open = null; S.limit = 30; },
  unit: (v) => { S.unit = v; S.open = null; S.limit = 30; },
  record: (v) => { S.dialog = v; const g = v.split(":")[1]; S.openGame = g === "all" ? null : Number(g); },
  close: () => { $("dialog").close(); return false; },
  allrec: (v) => { S.nextSort = v; location.hash = "#/kamper"; return false; },
  kpi: (v) => { S.sort.players = { key: v, asc: !!M[v].low }; location.hash = "#/spillere"; return false; },
  player: (v) => { location.hash = playerHref(v); return false; },
};

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || !D || e.target.closest("a")) return;
  const { act, v } = el.dataset;
  if (act === "filters") return $("filters").classList.toggle("open");
  if (!ACTIONS[act] || ACTIONS[act](v, el) === false) return;
  const again = el.matches("button") ? `[data-act="${act}"][data-v="${CSS.escape(v ?? "")}"]` : null;
  render();
  if (act === "rank" || act === "brawler") $("pick-" + act)?.focus({ preventScroll: true });
  else if (act === "pick" && S.pick === "brawler" && matchMedia("(hover: hover)").matches) $("pick-q")?.focus();
  else if (again && act !== "record") document.querySelector(again)?.focus({ preventScroll: true });
});

// Brawler picker search: hides tiles in place, so typing keeps focus.
document.addEventListener("input", (e) => {
  if (e.target.id !== "pick-q") return;
  const q = e.target.value.trim().toLowerCase();
  let any = false;
  for (const sec of document.querySelectorAll(".pick-sec")) {
    let n = 0;
    for (const t of sec.querySelectorAll(".tile")) { const hit = t.dataset.name.includes(q); t.hidden = !hit; n += hit; }
    sec.querySelector(".pick-head").hidden = !!q;
    sec.hidden = !n; any ||= !!n;
  }
  $("pick-none").hidden = any;
});
document.addEventListener("keydown", (e) => {
  if (!S.pick) return;
  if (e.key === "Escape") { e.preventDefault(); closePicker(true); }
  if (e.key === "Enter" && e.target.id === "pick-q") document.querySelector(".pick-sec .tile:not([hidden])")?.click();
});
document.addEventListener("pointerdown", (e) => { if (S.pick && !e.target.closest(".picker")) closePicker(false); });

document.addEventListener("change", (e) => {
  const { f, id } = e.target.dataset;
  if (!f) return;
  const v = e.target.value;
  if (f === "minis") S.minis = e.target.checked;
  else if (f === "min") S.min[route().page] = Number(v);
  else if (f === "sort") S.sort[id] = { key: v, asc: !!M[v].low };
  else S[f] = v;
  S.limit = 30; S.open = null;
  render();
});

document.addEventListener("pointermove", (e) => {
  const box = e.target.closest?.("#chart"), tip = $("tip");
  if (!box || !chartPoints.length) { tip.hidden = true; $("cross")?.setAttribute("visibility", "hidden"); return; }
  const b = box.getBoundingClientRect(), at = ((e.clientX - b.left) / b.width) * 100;
  const q = chartPoints.reduce((a, c) => (Math.abs(c.x - at) < Math.abs(a.x - at) ? c : a));
  const cross = $("cross");
  cross.setAttribute("x1", q.x); cross.setAttribute("x2", q.x); cross.setAttribute("visibility", "visible");
  tip.hidden = false;
  tip.textContent = `${N0.format(q.v)} elo, ${date(q.t)} kl. ${clock(q.t)}`;
  tip.style.left = Math.min(e.clientX + 12, innerWidth - 210) + "px";
  tip.style.top = e.clientY - 40 + "px";
});

/* ---------- Search ---------- */

let hit = 0;
function search() {
  const q = $("search").value.trim().toLowerCase(), box = $("search-results");
  const found = D.players.map((p, i) => ({ p, i })).filter(({ p }) => !q || [p.name, p.alias, p.tag].some((x) => x?.toLowerCase().includes(q)))
    .sort((a, b) => (b.p.elo.at(-1)?.[1] || 0) - (a.p.elo.at(-1)?.[1] || 0));
  hit = Math.max(0, Math.min(hit, found.length - 1));
  box.hidden = false;
  box.innerHTML = found.map(({ p, i }, n) => `<a href="${playerHref(i)}" class="${n === hit ? "on" : ""}">${playerIcon(i, "ico s")}<span class="trunc">${esc(p.name)} <small>${esc(p.alias && p.alias !== p.name ? p.alias : "")}${p.main != null ? " (mini)" : ""}</small></span></a>`).join("") || `<p class="note">Ingen treff. <a class="link" href="/hvem-er-med/">Hvem er med?</a></p>`;
  box.querySelector(".on")?.scrollIntoView({ block: "nearest" });
}
$("search").addEventListener("input", () => { hit = 0; if (D) search(); });
$("search").addEventListener("focus", () => D && search());
$("search").addEventListener("keydown", (e) => {
  if (!D) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); hit += e.key === "ArrowDown" ? 1 : -1; search(); }
  if (e.key === "Enter") $("search-results").querySelector(".on")?.click();
  if (e.key === "Escape") $("search-results").hidden = true;
});
document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".search")) $("search-results").hidden = true; });

$("dialog").addEventListener("close", () => {
  const from = S.dialog;
  S.dialog = null;
  if (from) document.querySelector(`[data-act="record"][data-v="${from}"]`)?.focus({ preventScroll: true });
});
$("dialog").addEventListener("click", (e) => { if (e.target === $("dialog")) $("dialog").close(); });

window.addEventListener("hashchange", () => {
  $("search-results").hidden = true; $("search").value = ""; $("search").blur();
  Object.assign(S, { open: null, limit: 30, showLow: false, matchSort: S.nextSort || "new", nextSort: null, dialog: null });
  render();
  scrollTo(0, 0);
});

// Links from the wiki and Lobble use ?player=#TAG.
const linked = new URLSearchParams(location.search).get("player");
if (linked) history.replaceState(null, "", location.pathname + (location.hash || `#/spiller/${linked.replace("#", "").toUpperCase()}`));

getJson("data.json").then((file) => { start(file); render(); })
  .catch((e) => { $("main").innerHTML = `<p class="note">Statistikken er ikke tilgjengelig akkurat nå. Prøv igjen om noen minutter.</p>`; console.error(e); });

// Brawlers newer than brawler_classes.js get their class from BrawlAPI; without it they are "Unclassified".
fetch("https://api.brawlapi.com/v1/brawlers").then((r) => r.json()).then(({ list }) => {
  let added = false;
  for (const b of list || []) {
    if (!BRAWLER_CLASSES[b.id] && BRAWLER_CLASS_ORDER.includes(b.class?.name)) { BRAWLER_CLASSES[b.id] = b.class.name; added = true; }
  }
  if (added && D) render();
}).catch(() => {});
