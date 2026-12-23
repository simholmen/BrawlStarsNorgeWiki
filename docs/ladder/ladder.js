// Ladder (index.html). Draws everything from data.json (all players, already added up per period) and
// players/<TAG>.json (one player's games from the last 30 days); both are built by
// ladder/page_data.py. No build step and no libraries.
//
// Every "stats" has a key per period ("week") and per period and trophy level ("week@1000": only
// games where the brawler had 1000 trophies or more), when there were games.
// player.stats[period]:  [climbed, games, wins, games with a winner, average Showdown place, last 10]
// brawler.stats[period]: [climbed, games, wins, games with a winner, players, highest trophies]
// mode.stats[period]:    [climbed, games, wins, games with a winner, players, average Showdown place, maps]
// a player's games, oldest first: [day, map number, trophies, "w"/"l"/"d" or Showdown place,
//                                  [[brawler, trophies before, trophies], ...]] (three in Duels)
"use strict";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const nf = (digits) => new Intl.NumberFormat("nb-NO", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const [N0, N1] = [nf(0), nf(1)];
const num = (v) => N0.format(v);
const dec = (v) => N1.format(v);
const signed = (v, format = num) => (v > 0 ? "+" : v < 0 ? "−" : "") + format(Math.abs(v));
const pct = (v) => num(v * 100) + " %";
const games = (n) => `${num(n)} ${n === 1 ? "kamp" : "kamper"}`;
const sum = (list, get) => list.reduce((total, x) => total + get(x), 0);
// Days are "2026-12-16": read and written as UTC, so no time zone can move them.
const date = (day, options) => new Date(day + "T00:00:00Z").toLocaleDateString("nb-NO", { timeZone: "UTC", ...options });
const shortDay = (day) => date(day, { day: "numeric", month: "short" });
const longDay = (day) => { const t = date(day, { weekday: "long", day: "numeric", month: "long" }); return t[0].toUpperCase() + t.slice(1); };

const ICONS = "/images/topplister/", MODE_ICONS = "/rankedstats/images/gamemodes/";
const TROPHY = ICONS + "trophy.png", TEAM = ICONS + "3v3.png", SHOWDOWN = ICONS + "showdown.png", STREAK = ICONS + "win_streak.png";
const PRESTIGE = ICONS + "prestige_3.png", STAR = MODE_ICONS + "bounty_icon.png";
const MODES = {
  gemGrab: "Gem Grab", brawlBall: "Brawl Ball", brawlBall5V5: "Brawl Ball 5v5", heist: "Heist", bounty: "Bounty", hotZone: "Hot Zone",
  hotZone2v2: "Hot Zone 2v2", knockout: "Knockout", knockout2v2: "Knockout 2v2", knockout5V5: "Knockout 5v5", soloShowdown: "Solo Showdown",
  duoShowdown: "Duo Showdown", trioShowdown: "Trio Showdown", megaShowdown: "Mega Showdown", megaDuoShowdown: "Mega Duo Showdown",
  brawlArena: "Brawl Arena", airHockey: "Brawl Hockey", superHockey: "Super Hockey", basketBrawl: "Basket Brawl", tagTeam: "Duels",
  deathmatch: "Wipeout", deathmatch5v5: "Wipeout 5v5", searchAndDestroy: "Search & Destroy",
};
// Brawlify's icon number for each mode (48000000 + n), by the Brawl Stars API's name in lower case.
// From api.brawlapi.com/v1/gamemodes; the API calls Brawl Hockey "airHockey", Duels "tagTeam" and
// Wipeout "deathmatch". Search & Destroy and Mega Showdown have no icon there.
const MODE_ICON = { airhockey: 45, basketbrawl: 22, basketbrawl2v2: 52, biggame: 7, bossfight: 10, botdrop: 27, bounty: 3, brawlarena: 48, brawlball: 5, brawlball2v2: 49, brawlball5v5: 32, brawlhockey: 45, brawlhockey2v2: 53, carrythegift: 21, cleaningduty: 41, combatcooking: 82, deathmatch: 25, deathmatch5v5: 31, dodgebrawl: 63, drumroll: 39, duels: 24, duomegaboss: 69, foodfight: 80, gemgrab: 0, gemgrab2v2: 46, gemgrab5v5: 33, godzillacitysmash: 36, heist: 2, hotzone: 17, hotzone2v2: 51, hunters: 28, knockout: 20, knockout2v2: 50, knockout5v5: 35, knockoutlimbo: 43, laststand: 29, loadedduoshowdown: 78, loadedshowdown: 72, lonestar: 15, lovebombing: 68, mechaguard: 81, paintbrawl: 37, payload: 26, presentplunder: 16, roborumble: 8, safeblast: 70, samuraismash: 60, shadowsmash: 73, soloshowdown: 6, soloshowdownlimbo: 42, soulcollector: 40, specialdelivery: 47, specialdelivery2v2: 54, spiritwars: 11, subwayrun: 64, superball: 76, supercityrampage: 18, superhockey: 79, tagteam: 24, takedown: 14, tokenrun: 55, treasurehunt: 56, triogemgrab: 65, trioshowdown: 38, triowipeout: 66, trophyescape: 34, viphunt: 58, volleybrawl: 23, wipeout: 25, wipeout5v5: 31 };
// A mode we don't know yet: "wipeOut5v5" becomes "Wipe Out 5v5".
const modeName = (m) => MODES[m] || (m === "unknown" ? "Ukjent" : null) || m.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([a-z])(\dv\d)/i, "$1 $2").replace(/^./, (c) => c.toUpperCase());
// Brawlify's Duo Showdown icon has three skulls, the same as Trio: ours has two.
const OWN_MODE_ICON = { duoshowdown: "/ladder/duo_showdown.svg" };
const modeIcon = (m) => {
  if (OWN_MODE_ICON[m.toLowerCase()]) return OWN_MODE_ICON[m.toLowerCase()];
  const n = MODE_ICON[m.toLowerCase()];
  if (n !== undefined) return `https://cdn.brawlify.com/game-modes/regular/${48000000 + n}.png`;
  return /showdown/i.test(m) ? SHOWDOWN : null;
};
const modeMap = (m, map) => modeName(m) + (map ? `, ${map}` : "");

const PERIOD = { day: "I dag", week: "Siste 7 dager", thisMonth: "Denne måneden", month: "Siste 30 dager" };
const FEW = 10; // games before a win rate says much
const ROWS = 30, DAYS = 7;

const S = { level: 0, period: "week", sort: { players: ["trophies", false], brawlers: ["games", false], modes: ["games", false] }, all: false, find: "", days: DAYS, game: null };
let D = null, byTag = {};
const files = {}; // tag: the player's file, "loading" or "failed"

const getJson = (name) => fetch(name, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`); return r.json(); });

/* ---------- Small pieces ---------- */

const img = (src, size) => `<img src="${src}" alt="" width="${size}" height="${size}">`;
const ico = (src, cls) => `<img class="ico ${cls}" src="${src}" alt="" loading="lazy" onerror="this.onerror=null;this.src='/images/rankedstats/fallback.png'">`;
const playerIcon = (p, cls = "") => ico(p.icon ? `https://cdn.brawlify.com/profile-icons/regular/${p.icon}.png` : "/images/rankedstats/fallback.png", cls);
const brawlerIcon = (b, cls = "") => ico(`https://cdn.brawlify.com/brawlers/borders/${b}.png`, cls);
// The API writes "MR. P" and "JAE-YONG".
const brawlerName = (b) => (D.brawlers[b]?.name ?? "Ukjent").toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_, before, c) => before + c.toUpperCase());
const playerHref = (p) => `#/spiller/${p.tag.slice(1)}`;
const seg = (periods) => `<div class="seg" role="group" aria-label="Periode">${periods.map((p) => `<button data-act="period" data-v="${p}" aria-pressed="${p === S.period}">${PERIOD[p]}</button>`).join("")}</div>`;
// The stats key for the chosen period and trophy level.
const statsKey = () => (S.level ? `${S.period}@${S.level}` : S.period);
// A game's level: the brawler's trophies before it; in Duels, the highest of the three.
const gameLevel = (g) => Math.max(-1, ...g[4].map(([, before]) => before ?? -1));
// All games, or only those at 1000 or 2000 brawler trophies or more: on every page, kept when changing page.
const levelSeg = () => (D.levels?.length ? `<div class="seg" role="group" aria-label="Trofeer">${[0, ...D.levels].map((l) =>
  `<button data-act="level" data-v="${l}" aria-pressed="${l === S.level}">${l ? `${num(l)}+` : "Alle"}</button>`).join("")}</div>` : "");
const levelNote = () => (S.level ? ` Bare kamper der brawleren hadde minst ${num(S.level)} trofeer før kampen (i Duels: den høyeste av de tre).` : "");
const longDate = (day) => date(day, { day: "numeric", month: "long", year: "numeric" });
// `since`: a player's first day in Ladder, or Ladder's own first day.
const partly = (since = D.since) => `Kamper fra før ${longDate(since)} er bare delvis med.`;

/* ---------- Spillere and Brawlere ---------- */

const winrate = (s) => (s && s[3] ? s[2] / s[3] : null);
const TABLES = {
  players: {
    title: "Spillere", one: "Spiller", form: true,
    rows: () => D.players.map((p) => ({ name: p.name, stats: p.stats, trophies: p.trophies, icon: () => playerIcon(p), href: playerHref(p) })),
    cols: {
      trophies: { label: "Trofeer", icon: TROPHY, get: (s, r) => r.trophies, show: num },
      change: { label: "Klatret", get: (s) => s?.[0], show: signed },
      games: { label: "Kamper", get: (s) => s?.[1], show: num },
      winrate: { label: "Winrate", icon: TEAM, get: winrate, show: pct },
      place: { label: "Plass i Showdown", icon: SHOWDOWN, get: (s) => s?.[4], show: dec, low: true },
    },
    note: () => `Klatret er trofeer vunnet og tapt i perioden. Winrate teller ikke Showdown, og tall i grått er fra under ${FEW} kamper. De fleste får trofeene sine oppdatert én gang i døgnet. ${partly()}`,
  },
  brawlers: {
    title: "Brawlere", one: "Brawler", find: "brawler",
    rows: () => Object.entries(D.brawlers).map(([id, b]) => ({ name: brawlerName(id), stats: b.stats, icon: () => brawlerIcon(id) })),
    cols: {
      games: { label: "Kamper", get: (s) => s?.[1], show: num },
      average: { label: "Per kamp", icon: TROPHY, get: (s) => s && s[0] / s[1], show: (v) => signed(v, dec) },
      change: { label: "Klatret", get: (s) => s?.[0], show: signed },
      winrate: { label: "Winrate", icon: TEAM, get: winrate, show: pct },
      players: { label: "Spillere", get: (s) => s?.[4], show: num },
      highest: { label: "Høyeste", icon: PRESTIGE, get: (s) => s?.[5], show: num },
    },
    note: () => `Høyeste er det meste noen av spillerne våre har hatt på brawleren i perioden. Winrate teller ikke Showdown, og tall i grått er fra under ${FEW} kamper. ${partly()}`,
  },
  modes: {
    title: "Modes", one: "Mode", find: "mode",
    // data.json from before modes were added has none.
    rows: () => Object.entries(D.modes ?? {}).map(([m, x]) => ({ name: modeName(m), stats: x.stats, icon: () => ico(modeIcon(m) ?? TEAM, "mode") })),
    cols: {
      games: { label: "Kamper", get: (s) => s?.[1], show: num },
      average: { label: "Per kamp", icon: TROPHY, get: (s) => s && s[0] / s[1], show: (v) => signed(v, dec) },
      change: { label: "Klatret", get: (s) => s?.[0], show: signed },
      winrate: { label: "Winrate", icon: TEAM, get: winrate, show: pct },
      players: { label: "Spillere", get: (s) => s?.[4], show: num },
      place: { label: "Snittplass", icon: SHOWDOWN, get: (s) => s?.[5], show: dec, low: true },
      maps: { label: "Maps", get: (s) => s?.[6], show: num },
    },
    note: () => `Duels teller som én kamp, selv om den spilles med tre brawlere. Winrate teller ikke Showdown, snittplass er bare for Showdown, og tall i grått er fra under ${FEW} kamper. ${partly()}`,
  },
};
// The tables the search box filters, by page.
const FILTERED = { brawlere: "brawlers", modes: "modes" };

function table(kind) {
  const t = TABLES[kind], [key, ascending] = S.sort[kind], sorted = t.cols[key], keys = Object.keys(t.cols);
  const few = (r) => (r.stats[statsKey()]?.[3] ?? 0) < FEW;
  const rows = t.rows().map((r) => ({ ...r, value: sorted.get(r.stats[statsKey()], r) ?? null }))
    .sort((a, b) => (a.value === null) - (b.value === null)
      || (key === "winrate" ? few(a) - few(b) : 0)
      || (ascending ? a.value - b.value : b.value - a.value)
      || (b.trophies ?? 0) - (a.trophies ?? 0) || a.name.localeCompare(b.name, "nb"));
  const most = Math.max(1e-9, ...rows.map((r) => Math.abs(r.value ?? 0)));
  rows.forEach((r, i) => { r.n = i + 1; });
  const q = t.find ? S.find.trim().toLowerCase() : "";
  const found = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
  const shown = q || S.all ? found : found.slice(0, ROWS);
  // Phones show the sorted column and one more.
  const hide = (k) => (k === key || k === (key === keys[0] ? keys[1] : keys[0]) ? "" : "x");

  const head = keys.map((k) => {
    const c = t.cols[k], on = k === key;
    return `<th scope="col" class="${hide(k)}"${on ? ` aria-sort="${ascending ? "ascending" : "descending"}"` : ""}><button data-act="sort" data-v="${k}">${c.icon ? img(c.icon, 20) : ""}<span>${c.label}${on ? (ascending ? " ↑" : " ↓") : ""}</span></button></th>`;
  }).join("");
  const cell = (r, k) => {
    const c = t.cols[k], v = c.get(r.stats[statsKey()], r) ?? null, on = k === key;
    const dim = v === null || (k === "winrate" && few(r));
    const bar = on && v !== null ? `<span class="mag" style="width:${Math.max(2, (Math.abs(v) / most) * 60)}px"></span>` : "";
    return `<td class="${hide(k)}${on ? " sorted" : ""}${dim ? " dim" : ""}">${v === null ? "–" : c.show(v)}${bar}</td>`;
  };
  const form = (r) => `<td class="x formcol"><span class="form" aria-hidden="true">${[...(r.stats[statsKey()]?.[5] ?? "")].map((x) => `<i class="${x}"></i>`).join("")}</span></td>`;
  const name = (r) => (r.href ? `<a class="trunc" href="${r.href}">${esc(r.name)}</a>` : `<span class="trunc">${esc(r.name)}</span>`);

  return `<div class="bar"><h1>${t.title}</h1>
    <label class="sortby">Sorter etter<select data-act="sort">${keys.map((k) => `<option value="${k}"${k === key ? " selected" : ""}>${t.cols[k].label}</option>`).join("")}</select></label>
    ${seg(Object.keys(D.periods))}${levelSeg()}</div>
  ${shown.length ? `<div class="panel scroll"><table class="list"><thead><tr><th scope="col" class="who">${t.one}</th>${head}${t.form ? `<th scope="col" class="x formcol">Siste ${FEW}</th>` : ""}</tr></thead>
    <tbody>${shown.map((r) => `<tr${r.href ? ` data-href="${r.href}"` : ""}><th scope="row" class="who"><div><span class="n">${r.n}</span>${r.icon()}${name(r)}</div></th>${keys.map((k) => cell(r, k)).join("")}${t.form ? form(r) : ""}</tr>`).join("")}</tbody></table></div>`
    : `<p class="note">Fant ingen ${t.find ?? "brawler"} med det navnet.</p>`}
  ${found.length > shown.length ? `<button class="more" data-act="all">Vis alle ${found.length}</button>` : ""}
  <p class="note">${t.note()}${levelNote()}</p>`;
}

/* ---------- Rekorder ---------- */

// `face`: show the player, not the brawler.

const inGame = (r) => `${modeName(r.mode)}, ${shortDay(r.day)}`;
const withBrawler = (r) => `${r.brawler ? brawlerName(r.brawler) : "Duels"}, ${shortDay(r.day)}`;
const NO_ARENA = "Uten Brawl Arena, der tallene er mye høyere.";
const RECORDS = [
  ["Klatring", {
    dayClimb: { title: "Mest klatret på én dag", icon: TROPHY, value: (r) => signed(r.value), sub: (r) => `${games(r.n)}, ${shortDay(r.day)}` },
    winStreak: { title: "Lengste winstreak (totalt)", icon: STREAK, note: "Seiere på rad, også når du bytter brawler. I Showdown teller bare 1. plass.", face: true, sub: (r) => (r.mode ? `Mest ${modeName(r.mode)}, ` : "") + shortDay(r.day) },
    brawlerWinStreak: { title: "Lengste winstreak (en brawler)", icon: STREAK, note: "Seiere på rad med samme brawler, uten Duels. I Showdown teller bare 1. plass.", sub: withBrawler },
    topBrawler: { title: "Høyeste brawler", icon: PRESTIGE, sub: withBrawler },
    dayGames: { title: "Flest kamper på én dag", sub: (r) => `${signed(r.change)} trofeer, ${shortDay(r.day)}` },
    dayBrawlers: { title: "Flest brawlere på én dag", sub: (r) => `${games(r.n)}, ${shortDay(r.day)}` },
    dayFall: { title: "Størst fall på én dag", value: (r) => signed(r.value), sub: (r) => `${games(r.n)}, ${shortDay(r.day)}` },
  }],
  ["Enkeltkamper", {
    kills: { title: "Flest kills", sub: inGame },
    kd: { title: "Beste K/D", value: (r) => `${r.kills}/${r.deaths}`, sub: inGame },
    starStreak: { title: "Star player på rad", icon: STAR, note: "Showdown har ikke star player.", sub: withBrawler },
    damage: { title: "Mest skade", note: NO_ARENA, sub: inGame },
    healing: { title: "Mest healing", note: NO_ARENA, sub: inGame },
    deaths: { title: "Flest deaths", sub: inGame },
  }],
];

// The records for the chosen trophy level: all games, or only those at 1000 or 2000 brawler trophies or more.
const levelRecords = () => (S.level && D.recordsAt?.[S.level]) || D.records;

function recordCard(key, c) {
  const list = (levelRecords()[key] || []).filter((r) => byTag[r.tag]);
  return `<section class="panel card"><header>${c.icon ? img(c.icon, 28) : ""}<h3>${c.title}</h3></header>
    ${c.note ? `<p class="note">${c.note}</p>` : ""}
    ${list.length ? `<ol>${list.map((r, i) => {
      const p = byTag[r.tag], size = i ? "" : "l";
      return `<li data-href="${playerHref(p)}"><span class="pic">${r.brawler && !c.face ? brawlerIcon(r.brawler, size) : playerIcon(p, size)}</span>
        <div class="text"><a class="trunc" href="${playerHref(p)}">${esc(p.name)}</a><small class="trunc">${esc(c.sub(r))}</small></div>
        <strong>${c.value ? c.value(r) : num(r.value)}</strong></li>`;
    }).join("")}</ol>` : `<p class="note">Ingen ennå.</p>`}</section>`;
}

const recordsPage = () => `<div class="bar"><h1>Rekorder</h1>${levelSeg()}</div>
  <p class="note">Ladder startet ${date(D.since, { day: "numeric", month: "long", year: "numeric" })}, så kamper fra før det er bare delvis med.${levelNote()} <a class="link" href="/hvem-er-med/">Se om du er med, eller be om å bli lagt til</a>.</p>
  ${RECORDS.map(([title, cards]) => `<section class="group"><h2>${title}</h2><div class="cards">${Object.entries(cards).map(([key, c]) => recordCard(key, c)).join("")}</div></section>`).join("")}`;

/* ---------- One player ---------- */

function loadPlayer(tag) {
  if (files[tag]) return;
  files[tag] = "loading";
  getJson(`players/${tag.slice(1)}.json`).then((file) => { files[tag] = file; }, (e) => { files[tag] = "failed"; console.error(e); })
    .then(() => { if (route().tag === tag) render(); });
}

const resultText = (r) => (r === "w" ? "Seier" : r === "l" ? "Tap" : r === "d" ? "Uavgjort" : r ? `${r}. plass` : "");
const namesOf = (brawlers) => brawlers.map(([b]) => brawlerName(b)).join(", ").replace(/, ([^,]*)$/, " og $1");

// The trophies after each game, counted from 0, and where that lands in the chart (per cent).
function stairs(list) {
  const total = [0];
  for (const g of list) total.push(total.at(-1) + g[2]);
  const low = Math.min(...total), high = Math.max(...total);
  const step = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((s) => (high - low) / s <= 6) ?? 10000;
  const from = low, to = (Math.floor(high / step) + 1) * step;
  const y = (v) => 100 - ((v - from) / (to - from)) * 100, x = (i) => (i / list.length) * 1000;
  let line = `M0 ${y(0)}`, drops = "";
  list.forEach((g, i) => {
    line += `V${y(total[i + 1])}H${x(i + 1)}`;
    if (g[2] < 0) drops += `M${x(i)} ${y(total[i])}V${y(total[i + 1])}H${x(i + 1)}`;
  });
  const ticks = [];
  for (let v = Math.ceil(low / step) * step; v <= to; v += step) ticks.push(`<div class="tick" style="top:${y(v)}%"><span>${signed(v + 0)}</span></div>`);
  return { total, y, line, drops, ticks: ticks.join("") };
}

let chart = null; // what the open chart shows: { list, maps, total, y }

// The line above the chart, and the dot: the game at S.game.
function showGame() {
  const { list, maps, total, y } = chart, i = Math.max(0, Math.min(S.game ?? list.length - 1, list.length - 1));
  const [, m, change, result, brawlers] = list[i], [mode, map] = maps[m];
  const [first, before] = brawlers[0];
  const title = brawlers.length > 1 ? namesOf(brawlers) : `${brawlerName(first)}${before === null ? "" : ` ${num(before)} → ${num(before + change)}`}`;
  const sub = [resultText(result), modeMap(mode, map)].filter(Boolean).join(" i ");
  $("now").innerHTML = `${brawlerIcon(first, "l")}<div><b>${esc(title)} <span>(${signed(change)})</span></b><small>${esc(sub)}</small></div><span class="no">Kamp ${i + 1} av ${list.length}</span>`;
  const dot = $("dot"), box = $("chart");
  dot.style.left = `${((i + 0.5) / list.length) * 100}%`;
  dot.style.top = `${y(total[i + 1])}%`;
  box.setAttribute("aria-valuenow", i + 1);
  box.setAttribute("aria-valuetext", `Kamp ${i + 1}: ${title}, ${sub}, ${signed(change)} trofeer`);
}

function gameDays(list, maps) {
  const days = [];
  for (const g of list) {
    if (days.at(-1)?.day !== g[0]) days.push({ day: g[0], list: [], runs: [] });
    const day = days.at(-1), key = `${g[1]} ${g[4].map(([b]) => b)}`;
    day.list.push(g);
    if (day.runs.at(-1)?.key !== key) day.runs.push({ key, map: maps[g[1]], brawlers: g[4], list: [] });
    day.runs.at(-1).list.push(g);
  }
  days.reverse();
  const run = (r) => {
    const icon = modeIcon(r.map[0]);
    return `<div class="run">${r.brawlers.length > 1 ? `<span class="trio">${r.brawlers.map(([b]) => brawlerIcon(b)).join("")}</span>` : brawlerIcon(r.brawlers[0][0], "m")}
      <div class="name">${esc(namesOf(r.brawlers))}<small>${icon ? img(icon, 18) : ""}<span>${esc(modeMap(...r.map))}</span></small></div>
      <div class="chips">${r.list.map((g) => `<span class="${g[2] < 0 ? "l" : ""}">${signed(g[2])}${typeof g[3] === "number" ? `<small>${g[3]}. plass</small>` : ""}</span>`).join("")}</div>
      <strong>${signed(sum(r.list, (g) => g[2]))}</strong></div>`;
  };
  return days.slice(0, S.days).map((d) => `<section><div class="dayhead"><h3>${longDay(d.day)}</h3><span>${games(d.list.length)}</span><strong>${signed(sum(d.list, (g) => g[2]))}</strong></div>${d.runs.reverse().map(run).join("")}</section>`).join("")
    + (days.length > S.days ? `<button class="more" data-act="days">Vis eldre dager</button>` : "");
}

// Per brawler and per mode in `list`: games, climbed, wins of the games with a winner, Showdown places,
// and (brawlers) the trophies after the last game. Most played first. A Duels game counts for all three brawlers.
function tally(list, maps) {
  const brawlers = new Map(), modes = new Map();
  const add = (into, key, change, g) => {
    const r = into.get(key) ?? { key, n: 0, change: 0, wins: 0, decided: 0, places: [], now: null };
    r.n++; r.change += change; r.wins += g[3] === "w"; r.decided += typeof g[3] === "string";
    if (typeof g[3] === "number") r.places.push(g[3]);
    into.set(key, r);
    return r;
  };
  for (const g of list) {
    for (const [b, before, change] of g[4]) {
      const r = add(brawlers, b, change, g);
      if (before !== null) r.now = before + change;
    }
    add(modes, maps[g[1]][0] || "unknown", g[2], g);
  }
  const order = (a, b) => b.n - a.n || b.change - a.change;
  return { brawlers: [...brawlers.values()].sort(order), modes: [...modes.values()].sort(order) };
}
const rateOf = (r) => (r.decided ? r.wins / r.decided : null);
const placeOf = (r) => (r.places.length ? sum(r.places, (x) => x) / r.places.length : null);

// Win rate as a ring; Showdown only: the average place.
function ring(r) {
  const rate = rateOf(r), place = placeOf(r);
  if (rate === null && place === null) return "";
  if (rate === null) return `<div class="ring sd"><b>${dec(place)}</b><small>snittplass</small></div>`;
  return `<div class="ring${r.decided < FEW ? " few" : ""}" style="--p:${Math.round(rate * 100)}"><b>${pct(rate)}</b><small>winrate</small></div>`;
}

function favourite(kind, r, total) {
  if (!r) return "";
  const brawler = kind === "brawler";
  const icon = brawler ? brawlerIcon(r.key, "xl") : ico(modeIcon(r.key) ?? TEAM, "xl mode");
  const facts = [`${games(r.n)} <span>(${pct(r.n / total)})</span>`, `${signed(r.change)} trofeer`];
  if (brawler && r.now !== null) facts.push(`${num(r.now)} nå`);
  if (rateOf(r) !== null && placeOf(r) !== null) facts.push(`${dec(placeOf(r))}. plass i snitt i Showdown`);
  return `<section class="panel fav"><div class="fav-pic">${icon}</div><div class="fav-text">
      <p class="eyebrow">Mest spilte ${brawler ? "brawler" : "mode"}</p><h2>${esc(brawler ? brawlerName(r.key) : modeName(r.key))}</h2>
      <p class="facts">${facts.map((f) => `<span>${f}</span>`).join("")}</p></div>${ring(r)}</section>`;
}

// Win rate, or for Showdown the average place; grey from under FEW games.
const resultCell = (r) => {
  const rate = rateOf(r), place = placeOf(r);
  if (rate === null && place === null) return `<td class="dim">–</td>`;
  const main = rate === null ? `${dec(place)}.` : pct(rate);
  const extra = rate !== null && place !== null ? `<small>SD ${dec(place)}.</small>` : "";
  const bar = rate === null ? "" : `<span class="rate"><i style="width:${Math.round(rate * 100)}%"></i></span>`;
  return `<td class="${(rate === null ? r.places.length : r.decided) < FEW ? "dim" : ""}">${main}${bar}${extra}</td>`;
};

function brawlerTable(rows) {
  return `<table class="mini"><thead><tr><th scope="col">Brawler</th><th scope="col">Kamper</th><th scope="col">Winrate</th><th scope="col">Klatret</th><th scope="col">Trofeer</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><th scope="row"><div>${brawlerIcon(r.key)}<span>${esc(brawlerName(r.key))}</span></div></th><td>${num(r.n)}</td>${resultCell(r)}<td class="${r.change < 0 ? "neg" : ""}">${signed(r.change)}</td><td>${r.now === null ? "–" : num(r.now)}</td></tr>`).join("")}
  </tbody></table>`;
}

function modeTable(rows) {
  return `<table class="mini"><thead><tr><th scope="col">Mode</th><th scope="col">Kamper</th><th scope="col">Winrate</th><th scope="col">Klatret</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><th scope="row"><div>${ico(modeIcon(r.key) ?? TEAM, "mode")}<span>${esc(modeName(r.key))}</span></div></th><td>${num(r.n)}</td>${resultCell(r)}<td class="${r.change < 0 ? "neg" : ""}">${signed(r.change)}</td></tr>`).join("")}
  </tbody></table>`;
}

// The numbers at the top: for the chosen period and trophy level.
function tiles(list) {
  const decided = list.filter((g) => typeof g[3] === "string"), places = list.filter((g) => typeof g[3] === "number");
  let streak = 0, best = 0;
  for (const g of list) { streak = g[3] === "w" || g[3] === 1 ? streak + 1 : 0; best = Math.max(best, streak); }
  const days = new Map();
  for (const g of list) days.set(g[0], (days.get(g[0]) ?? 0) + g[2]);
  const [bestDay, bestChange] = [...days].sort((a, b) => b[1] - a[1])[0];
  const climbed = sum(list, (g) => g[2]);
  const items = [
    ["Klatret", signed(climbed), TROPHY, climbed < 0 ? "neg" : "pos"],
    ["Kamper", num(list.length), null, "", `${num(days.size)} ${days.size === 1 ? "dag" : "dager"}`],
  ];
  if (decided.length) items.push(["Winrate", pct(decided.filter((g) => g[3] === "w").length / decided.length), TEAM, "", `${num(decided.filter((g) => g[3] === "w").length)} av ${num(decided.length)} seiere`]);
  if (places.length) items.push(["Snittplass i Showdown", dec(sum(places, (g) => g[3]) / places.length), SHOWDOWN, "", games(places.length)]);
  items.push(["Lengste winstreak", num(best), STREAK, ""]);
  if (days.size > 1) items.push(["Beste dag", signed(bestChange), null, bestChange < 0 ? "neg" : "pos", shortDay(bestDay)]);
  return `<div class="tiles">${items.map(([k, v, icon, cls, sub]) => `<div class="panel tile"><p>${icon ? img(icon, 18) : ""}${k}</p><strong class="${cls}">${v}</strong>${sub ? `<small>${esc(sub)}</small>` : ""}</div>`).join("")}</div>`;
}

// The player's own best in each record, over all their games since Ladder started, and where that
// puts them among all players.
const RECORD = Object.assign({}, ...RECORDS.map(([, cards]) => cards));
const PERSONAL = ["dayClimb", "winStreak", "brawlerWinStreak", "topBrawler", "dayGames", "dayBrawlers", "kills", "kd", "starStreak", "damage", "healing", "dayFall"];
function personalRecords(records) {
  const shown = PERSONAL.filter((k) => records?.[k]);
  if (!shown.length) return "";
  return `<section class="panel records"><header><h2>Personlige rekorder</h2><p class="note">Det beste fra alle kampene siden Ladder startet ${date(D.since, { day: "numeric", month: "long" })}, og plassen blant alle spillerne.</p></header>
    <div class="precs">${shown.map((k) => {
      const c = RECORD[k], r = records[k];
      const pic = r.brawler ? brawlerIcon(r.brawler) : c.icon ? `<span class="ico plain">${img(c.icon, 26)}</span>` : "";
      const top = r.rank <= 3 ? ` top${r.rank}` : "";
      return `<div class="prec${top}"><span class="place" title="Plass ${r.rank} av ${r.of} spillere">#${r.rank}<small> av ${r.of}</small></span>
        ${pic}<div><p>${c.title}</p><strong>${c.value ? c.value(r) : num(r.value)}</strong><small>${esc(c.sub(r))}</small></div></div>`;
    }).join("")}</div></section>`;
}

function playerPage(tag) {
  const p = byTag[tag];
  if (!p) return `<h1>Fant ikke spilleren</h1><p class="note">Ladder følger alle på <a class="link" href="/topplister/">Topplister</a>.</p>`;
  loadPlayer(tag);
  const file = files[tag], ready = typeof file === "object", from = D.periods[S.period];
  const list = ready ? file.games.filter((g) => g[0] >= from && (!S.level || gameLevel(g) >= S.level)) : [];
  const climbed = sum(list, (g) => g[2]);
  const hero = `<div class="hero"><div class="id">${playerIcon(p, "xl")}<div><p class="eyebrow">Ladder-profil</p><h1>${esc(p.name)}</h1>
      ${p.ingame ? `<p class="ingame">${esc(p.ingame)} i spillet</p>` : ""}
      <p>${p.trophies === null ? "" : `${img(TROPHY, 22)}<span>${num(p.trophies)} trofeer totalt</span>`}<span class="tag">${esc(tag)}</span></p>
      ${p.since ? `<p class="since">Ladder har fulgt kampene siden ${longDate(p.since)}</p>` : ""}
      <p class="links"><a href="/spiller/${tag.slice(1)}/">Spillerside</a>${p.ranked ? `<a href="/rankedstats/stats.html?player=${encodeURIComponent(tag)}">Ranked</a>` : ""}</p></div></div>
    ${list.length ? `<div class="sum"><strong class="${climbed < 0 ? "neg" : ""}">${signed(climbed)}</strong><p>${PERIOD[S.period].toLowerCase()}</p></div>` : ""}</div>`;
  const periods = `<div class="bar">${seg(Object.keys(D.periods))}${levelSeg()}</div>`;
  const records = ready ? personalRecords(file.records) : "";
  if (!list.length) {
    const text = file === "failed" ? "Kampene er ikke tilgjengelige akkurat nå. Prøv igjen om noen minutter." : !ready ? "Laster kamper …"
      : `Ingen trofékamper ${PERIOD[S.period].toLowerCase()}${S.level ? ` på ${num(S.level)}+ trofeer` : ""}.${p.last ? ` Den siste vi har er fra ${date(p.last, { day: "numeric", month: "long", year: "numeric" })}.` : ""}`;
    return `<div class="player">${hero}${periods}<p class="panel note">${text}</p>${records}</div>`;
  }
  const s = stairs(list), t = tally(list, file.maps);
  chart = { list, maps: file.maps, ...s };
  return `<div class="player">${hero}${periods}
    ${tiles(list)}
    <div class="favs">${favourite("brawler", t.brawlers[0], list.length)}${favourite("mode", t.modes[0], list.length)}</div>
    <section class="panel" aria-label="Trofeer, kamp for kamp"><div class="now" id="now"></div>
      <div class="chart" id="chart" tabindex="0" role="slider" aria-label="Velg kamp" aria-valuemin="1" aria-valuemax="${list.length}">${s.ticks}
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d="${s.line}"/><path class="drop" d="${s.drops || "M0 0"}"/></svg><div class="dot" id="dot"></div></div></section>
    ${records}
    <div class="split"><section class="panel games"><h2>Kamper</h2>${gameDays(list, file.maps)}</section>
      <div class="side"><section class="panel tablebox"><h2>Brawlere <span>${num(t.brawlers.length)}</span></h2>${brawlerTable(t.brawlers)}</section>
      <section class="panel tablebox"><h2>Modes <span>${num(t.modes.length)}</span></h2>${modeTable(t.modes)}</section></div></div>
    <p class="note">Winrate teller ikke Showdown, og tall i grått er fra under ${FEW} kamper. ${partly(p.since)}${levelNote()}</p></div>`;
}

/* ---------- Pages ---------- */

const TABS = { spillere: "Spillere", brawlere: "Brawlere", modes: "Modes", rekorder: "Rekorder" };
function route() {
  const [, page, tag] = location.hash.split("/");
  if (page === "spiller" && tag) return { page, tag: "#" + decodeURIComponent(tag).toUpperCase() };
  return { page: TABS[page] ? page : "spillere" };
}

function render() {
  if (!D) return;
  const { page, tag } = route();
  const name = tag ? byTag[tag]?.name ?? "Spiller" : TABS[page];
  document.title = `${name} – Ladder`;
  $("tabs").innerHTML = Object.entries(TABS).map(([id, label]) => `<a href="#/${id}"${id === page || (tag && id === "spillere") ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  $("search").placeholder = FILTERED[page] && !tag ? `Finn ${TABLES[FILTERED[page]].find}` : "Finn spiller";
  $("search").setAttribute("aria-label", $("search").placeholder);
  chart = null;
  $("main").innerHTML = tag ? playerPage(tag) : page === "rekorder" ? recordsPage() : table(FILTERED[page] ?? "players");
  if (chart) showGame();
}

// Redraw after a click, keeping the keyboard on the button that was used.
function redraw(act, value) {
  render();
  const buttons = [...document.querySelectorAll(`[data-act="${act}"]`)].filter((b) => b.offsetParent);
  (buttons.find((b) => b.dataset.v === value) ?? buttons[0])?.focus({ preventScroll: true });
}

function sortBy(key) {
  const kind = FILTERED[route().page] ?? "players", [old, ascending] = S.sort[kind];
  S.sort[kind] = [key, key === old ? !ascending : !!TABLES[kind].cols[key].low];
}

$("main").addEventListener("click", (e) => {
  // A whole player row or record opens the player, not just the name (its link handles itself).
  const row = e.target.closest("[data-href]");
  if (row && !e.target.closest("a, button") && !getSelection().toString()) location.href = row.dataset.href;
  const button = e.target.closest("button[data-act]");
  if (!button) return;
  const { act, v } = button.dataset;
  if (act === "period") { S.period = v; S.game = null; S.days = DAYS; }
  if (act === "level") { S.level = Number(v); S.game = null; S.days = DAYS; }
  if (act === "sort") sortBy(v);
  if (act === "all") S.all = true;
  if (act === "days") S.days += DAYS;
  redraw(act, v);
});
$("main").addEventListener("change", (e) => { if (e.target.matches("select[data-act]")) { sortBy(e.target.value); redraw("sort"); } });

// The chart: the game under the pointer, or the arrow keys.
for (const type of ["pointermove", "pointerdown"]) {
  $("main").addEventListener(type, (e) => {
    const box = e.target.closest("#chart");
    if (!box) return;
    const r = box.getBoundingClientRect(), i = Math.floor(((e.clientX - r.left) / r.width) * chart.list.length);
    const game = Math.max(0, Math.min(i, chart.list.length - 1));
    if (game !== S.game) { S.game = game; showGame(); }
  });
}
$("main").addEventListener("keydown", (e) => {
  if (e.target.id !== "chart") return;
  const last = chart.list.length - 1, now = S.game ?? last;
  const to = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, PageDown: now - 10, PageUp: now + 10, Home: 0, End: last }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  S.game = Math.max(0, Math.min(to, last));
  showGame();
});

/* ---------- Search: finds a player, or filters the brawler or mode table ---------- */

let hit = 0;
function search() {
  const q = $("search").value.trim().toLowerCase(), box = $("search-results");
  if (FILTERED[route().page]) { S.find = q; render(); return; }
  const found = D.players.filter((p) => !q || [p.name, p.ingame, p.tag].some((x) => x?.toLowerCase().includes(q)))
    .sort((a, b) => (b.trophies ?? 0) - (a.trophies ?? 0));
  hit = Math.max(0, Math.min(hit, found.length - 1));
  box.hidden = false;
  box.innerHTML = found.slice(0, 50).map((p, i) => `<a href="${playerHref(p)}" class="${i === hit ? "on" : ""}">${playerIcon(p)}<span class="trunc">${esc(p.name)} <small>${esc(p.ingame)}</small></span></a>`).join("") || `<p class="note">Ingen treff. <a class="link" href="/hvem-er-med/">Hvem er med?</a></p>`;
  box.querySelector(".on")?.scrollIntoView({ block: "nearest" });
}
$("search").addEventListener("input", () => { hit = 0; if (D) search(); });
$("search").addEventListener("focus", () => { if (D && !FILTERED[route().page]) search(); });
$("search").addEventListener("keydown", (e) => {
  if (!D || FILTERED[route().page]) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); hit += e.key === "ArrowDown" ? 1 : -1; search(); }
  if (e.key === "Enter") $("search-results").querySelector(".on")?.click();
  if (e.key === "Escape") $("search-results").hidden = true;
});
document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".search")) $("search-results").hidden = true; });

/* ---------- Start ---------- */

window.addEventListener("hashchange", () => {
  $("search-results").hidden = true; $("search").value = ""; $("search").blur();
  Object.assign(S, { all: false, find: "", days: DAYS, game: null });
  render();
  scrollTo(0, 0);
});

// Links from the wiki use ?player=#TAG.
const linked = new URLSearchParams(location.search).get("player");
if (linked) history.replaceState(null, "", location.pathname + (location.hash || `#/spiller/${linked.replace("#", "").toUpperCase()}`));

getJson("data.json").then((data) => {
  D = data;
  byTag = Object.fromEntries(D.players.map((p) => [p.tag, p]));
  $("updated").textContent = `Oppdatert ${new Date(D.generated * 1000).toLocaleString("nb-NO", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}. Nye kamper hentes hvert kvarter.`;
  render();
}).catch((e) => { $("main").innerHTML = `<p class="note">Ladder er ikke tilgjengelig akkurat nå. Prøv igjen om noen minutter.</p>`; console.error(e); });
