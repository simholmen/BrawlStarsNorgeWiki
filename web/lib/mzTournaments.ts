import { playerPageHref } from "./playerPages";

// The MZ Turneringer (/diverse/mz-turneringer/): every tournament Midnight Zephyr has held, by hand.
// Add one here when it's played: the page, its tables and the MZ winner badges (lib/badges.ts) all
// read this list. The match stats come from Challonge instead (docs/_data/tournament_stats.yml,
// made by tournamentfetching/fetch_tournament_stats_once.py).

export type MzTournament = {
  number: number;
  /** "2022-01-30" */
  date: string;
  format: "3v3" | "1v1";
  participants: number;
  reserves: number | null;
  /** Kroner; null when nobody wrote it down. */
  prize: number | null;
  /** Names as they were in the tournament; linked through PLAYER_LINKS. */
  winners: string[];
  second: string[];
  third?: string[];
  /** Challonge tournament id, for the bracket. */
  challonge: string;
  /** Extra paragraphs, inline Markdown. */
  notes?: string[];
};

export const MZ_TOURNAMENTS: MzTournament[] = [
  {
    number: 1,
    date: "2022-01-30",
    format: "3v3",
    participants: 24,
    reserves: 7,
    prize: null,
    winners: ["Erik", "Emil05", "Skilpaddenub"],
    second: ["Nussi", "Mais", "Philraider"],
    challonge: "no/xi3ggjwr",
    notes: ["Den første turneringen [Midnight Zephyr](/klubber/midnight-zephyr/) arrangerte."],
  },
  {
    number: 2,
    date: "2022-04-17",
    format: "3v3",
    participants: 24,
    reserves: 5,
    prize: null,
    winners: ["JO", "Mantas", "Lord Fire"],
    second: ["Bindel", "Karan", "Noahgod"],
    challonge: "no/5dxtwzn1",
  },
  {
    number: 3,
    date: "2023-05-05",
    format: "3v3",
    participants: 30,
    reserves: 9,
    prize: null,
    winners: ["DarkFury", "Dennis", "Tigerboy"],
    second: ["Nussi", "Chris-Daniel", "++"],
    challonge: "no/ovea2dyg",
  },
  {
    number: 4,
    date: "2023-09-09",
    format: "3v3",
    participants: 24,
    reserves: 10,
    prize: null,
    winners: ["Erik", "Groven", "Sofie"],
    second: ["Wafels", "Brigg", "Molt"],
    challonge: "no/596c8m49",
  },
  {
    number: 5,
    date: "2024-02-11",
    format: "3v3",
    participants: 39,
    reserves: 17,
    prize: null,
    winners: ["Joss", "Tigerboy", "Aggron"],
    second: ["Jesper", "Gravity", "Bennyrash"],
    challonge: "no/s8i7hn4q",
  },
  {
    number: 6,
    date: "2024-05-19",
    format: "1v1",
    participants: 43,
    reserves: null,
    prize: null,
    winners: ["Daniel (Sjur)"],
    second: ["Lobb"],
    third: ["Waterflame"],
    challonge: "y22e8tgi",
    notes: ["MZ sin første 1v1-turnering, og den med flest deltakere så langt."],
  },
  {
    number: 7,
    date: "2025-03-16",
    format: "3v3",
    participants: 30,
    reserves: 10,
    prize: null,
    winners: ["Zimma", "Erik", "Dokulenteber69"],
    second: ["Trym Ivar", "Rey", "Midnight Zephyr"],
    challonge: "no/x86ogpg4",
  },
  {
    number: 8,
    date: "2025-07-04",
    format: "3v3",
    participants: 36,
    reserves: 10,
    prize: 1000,
    winners: ["Mantas", "Sam (dansk reserve)", "Tullemafiaen"],
    second: ["Trym Ivar", "Sus Ram", "Zlizy"],
    challonge: "cuvmteme",
  },
  {
    number: 9,
    date: "2026-03-15",
    format: "3v3",
    participants: 24,
    reserves: 10,
    prize: 500,
    winners: ["Zimma", "Scaresquad", "Ocean"],
    second: ["Movind", "Chris-Daniel", "Tullemafiaen"],
    challonge: "ckhdn55u",
    notes: [
      "[Trym Ivar](/personer/trym-ivar/) måtte steppe inn som reserve for [Scaresquad](/personer/scaresquad/) de to siste kampene, fordi Scaresquad gikk tom for strøm og ikke hadde lader.",
      "De to lagene som kom på første- og andreplass vant mot alle andre lag, og tapte bare mot hverandre.",
    ],
  },
  {
    number: 10,
    date: "2026-08-22",
    format: "3v3",
    participants: 24,
    reserves: 6,
    prize: 0,
    winners: ["Yaarrf", "Daniel (Sjur)", "Margarinius"],
    second: ["Soulzz", "Scaresquad", "Braganio"],
    challonge: "no/its989pb",
    notes: [
      "Laget til [Yaarrf](/personer/yaarrf/) vant hver eneste kamp. Flere mener laget hadde to tier 1-spillere, noe som ga dem en ganske stor fordel.",
    ],
  },
];

/**
 * Names in the tournaments and the Challonge stats -> the player on the site: wiki slug ("erik") or
 * tag ("#20VJGQ0GJ"). Keys are folded with nameKey. Only names that are the same player; leave
 * a name out when unsure.
 */
const PLAYER_LINKS: Record<string, string> = {
  al3x: "#VRJ2R8G2",
  bella: "#PVG0JQY0Y",
  bennyrash: "#9G8QPUPR",
  bindel: "bindel",
  braganio: "#VG0YGYCY",
  brigg: "#QLYV0LPQ",
  brigg65: "#QLYV0LPQ",
  chrisdaniel: "chris-daniel",
  daniel: "daniel",
  danielsjur: "daniel",
  darkfury: "#2LLJYL099",
  deatho: "#8YLQ0UJUQ",
  dennis: "#9RPU8ULU",
  denniz: "#9RPU8ULU",
  dennizz: "#9RPU8ULU",
  dokuber69: "#9GG8U220L",
  dokulenteber: "#9GG8U220L",
  dokulenteber69: "#9GG8U220L",
  domii: "#8R2202CPY",
  duggesmugg: "#829080VUV",
  emil05: "#9YG2QYL0",
  erik: "erik",
  ez: "ez",
  frieren: "#PCUVUJ2QU",
  geddium: "#9QRR9RGCC",
  gravity: "gravity",
  groven: "groven",
  herribart: "herribart",
  hoz: "#C022QC80",
  jesper: "#9V2C9C8",
  jo: "jo",
  joss: "joss",
  lazerbrawl: "#GJJY20VJ",
  lobb: "lobb",
  lordfire: "lord-fire",
  lybx: "yaarrf",
  mais: "yaarrf",
  mantas: "mantas",
  margarinius: "#PPPPGU92L",
  midnightzephyr: "midnight-zephyr",
  molt: "#2RRGU00RC",
  movind: "movind",
  mrblack: "#CL9LQ29C",
  mzocean: "#2QQQ2YCJ9",
  noahgod: "#8RRLPQJ88",
  nono: "nono",
  nussi: "nussi",
  obdo: "obdo",
  ocean: "#2QQQ2YCJ9",
  ories: "ories",
  philraider: "#9GRQGRJ2",
  piralfen: "piralfen",
  rey: "rey",
  scaresquad: "scaresquad",
  sjur: "daniel",
  skilpaddenub: "#20VJGQ0GJ",
  sleepyhenn: "#U9QQYCUP",
  sofie: "#8L2QR9LYC",
  soulzz: "soulzz",
  susram: "sus-ram",
  svens: "#80V80VJL",
  theflash: "#ULVUYGU0",
  theo: "theo",
  tigerboy: "#C9R2U2G2",
  tigerboy2309: "#C9R2U2G2",
  trym: "trym-ivar",
  trymivar: "trym-ivar",
  tullemafiaen: "#2L98PGYUL",
  wafels: "wafels",
  waterflame: "waterflame",
  yaarrf: "yaarrf",
  zimma: "zimma",
  zlizy: "#9PPGVY0CQ",
  ådne: "yaarrf",
};

/** "Lord|Fire", "lord fire" -> "lordfire": how names are compared. */
export function nameKey(name: string): string {
  return name.toLocaleLowerCase("nb").replace(/[^a-z0-9æøå]/g, "");
}

/** The player a tournament name belongs to (wiki slug or tag), if they're on the site. */
export function playerIdOf(name: string): string | null {
  return PLAYER_LINKS[nameKey(name)] ?? null;
}

/** Where a tournament name links to, if anywhere. */
export function playerHrefOf(name: string): string | null {
  const id = playerIdOf(name);
  if (!id) return null;
  return id.startsWith("#") ? playerPageHref(id) : `/personer/${id}/`;
}

/** MZ winners for the badges: each tournament's winners who are on the site, by wiki slug or tag. */
export function mzWinnerIds(): Array<{ number: number; year: number; winners: string[] }> {
  return MZ_TOURNAMENTS.map((t) => ({
    number: t.number,
    year: Number(t.date.slice(0, 4)),
    winners: t.winners.map(playerIdOf).filter((id): id is string => id !== null),
  }));
}

export type TitleCount = { name: string; href: string | null; titles: number; finals: number };

/**
 * Titles (wins) and finals (first or second place) per player, most titles first. The same player
 * under two names ("Mais", "Yaarrf") counts once, under the newest one.
 */
export function titleCounts(tournaments: MzTournament[] = MZ_TOURNAMENTS): TitleCount[] {
  const byPlayer = new Map<string, TitleCount>();
  const add = (name: string, title: boolean) => {
    const key = playerIdOf(name) ?? nameKey(name);
    const row = byPlayer.get(key) ?? { name, href: playerHrefOf(name), titles: 0, finals: 0 };
    row.name = name; // the newest name they played under
    if (title) row.titles++;
    row.finals++;
    byPlayer.set(key, row);
  };
  for (const t of tournaments) {
    for (const n of t.winners) add(n, true);
    for (const n of t.second) add(n, false);
  }
  return [...byPlayer.values()].sort(
    (a, b) => b.titles - a.titles || b.finals - a.finals || a.name.localeCompare(b.name, "nb"),
  );
}

/** "30. januar 2022" */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("nb-NO", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}
