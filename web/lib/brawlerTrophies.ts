// The records on /diverse/brawler-trofeer/: first in Norway to rank 35 and highest trophies, per
// brawler. History from the old trophy system, so the numbers don't change. A player gets a link when their name is in PERSON_PAGES.

export type BrawlerRecord = {
  brawler: string;
  /** Brawl Stars' id, for the icon. */
  id: number;
  /** First in Norway to rank 35; null = nobody. */
  first: string | null;
  trophies: number;
  holder: string;
};

/** Name in RECORDS -> the player's wiki slug (/personer/<slug>/), or tag ("#9V2C9C8") for their player page. */
export const PERSON_PAGES: Record<string, string> = {
  Aambakk: "aambakk",
  Alex2: "#VRJ2R8G2",
  Angus: "angus",
  Cursed: "cursed",
  Daniel: "daniel",
  EZ: "ez",
  JO: "jo",
  Joss: "joss",
  Lobb: "lobb",
  Mantas: "mantas",
  Nussi: "nussi",
  "Star Virus": "star-virus",
  "Trym Ivar": "trym-ivar",
  Waterflame: "waterflame",
};

export const RECORDS: BrawlerRecord[] = [
  { brawler: "8-Bit", id: 16000027, first: "Cursed", trophies: 1254, holder: "Cursed" },
  { brawler: "Amber", id: 16000040, first: "Aambakk", trophies: 1262, holder: "Aambakk" },
  { brawler: "Angelo", id: 16000079, first: "Cursed", trophies: 1263, holder: "Cursed" },
  { brawler: "Ash", id: 16000051, first: null, trophies: 1052, holder: "Cursed" },
  { brawler: "Barley", id: 16000006, first: "Cursed", trophies: 1253, holder: "Cursed" },
  { brawler: "Bea", id: 16000029, first: "Cursed", trophies: 1251, holder: "Cursed" },
  { brawler: "Belle", id: 16000046, first: "Cursed", trophies: 1252, holder: "Daniel" },
  { brawler: "Berry", id: 16000082, first: null, trophies: 1012, holder: "Nussi" },
  { brawler: "Bibi", id: 16000026, first: "Cursed", trophies: 1374, holder: "Jesus" },
  { brawler: "Bo", id: 16000014, first: "Cursed", trophies: 1251, holder: "Joss" },
  { brawler: "Bonnie", id: 16000058, first: null, trophies: 1227, holder: "Lobb" },
  { brawler: "Brock", id: 16000003, first: "Cursed", trophies: 1256, holder: "Læreren din" },
  { brawler: "Bull", id: 16000002, first: "Cursed", trophies: 1254, holder: "Jesus" },
  { brawler: "Buster", id: 16000062, first: "JO", trophies: 1251, holder: "Alex2" },
  { brawler: "Buzz", id: 16000049, first: null, trophies: 1049, holder: "Lobb" },
  { brawler: "Byron", id: 16000042, first: "Cursed", trophies: 1302, holder: "Nussi" },
  { brawler: "Carl", id: 16000025, first: "Cursed", trophies: 1250, holder: "Cursed" },
  { brawler: "Charlie", id: 16000074, first: null, trophies: 1102, holder: "Lobb" },
  { brawler: "Chester", id: 16000063, first: null, trophies: 1014, holder: "Nussi" },
  { brawler: "Chuck", id: 16000073, first: null, trophies: 1032, holder: "Lobb" },
  { brawler: "Clancy", id: 16000083, first: null, trophies: 1030, holder: "Joss" },
  { brawler: "Colette", id: 16000039, first: "Cursed", trophies: 1251, holder: "Cursed" },
  { brawler: "Colt", id: 16000001, first: "Cursed", trophies: 1260, holder: "Cursed" },
  { brawler: "Cordelius", id: 16000070, first: null, trophies: 1213, holder: "LG | Aksel" },
  { brawler: "Crow", id: 16000012, first: "Cursed", trophies: 1254, holder: "Cursed" },
  { brawler: "Darryl", id: 16000018, first: "Cursed", trophies: 1257, holder: "EZ" },
  { brawler: "Doug", id: 16000071, first: "Mantas", trophies: 1252, holder: "Mantas" },
  { brawler: "Draco", id: 16000080, first: null, trophies: 1026, holder: "Nussi" },
  { brawler: "Dynamike", id: 16000009, first: "Cursed", trophies: 1274, holder: "Jesus" },
  { brawler: "Edgar", id: 16000043, first: null, trophies: 1085, holder: "The Flash" },
  { brawler: "El Primo", id: 16000010, first: null, trophies: 1173, holder: "LG | Aksel" },
  { brawler: "Emz", id: 16000030, first: "Cursed", trophies: 1251, holder: "Cursed" },
  { brawler: "Eve", id: 16000056, first: "LG | Aksel", trophies: 1253, holder: "LG | Aksel" },
  { brawler: "Fang", id: 16000054, first: "Daniel", trophies: 1250, holder: "Daniel" },
  { brawler: "Frank", id: 16000020, first: "Cursed", trophies: 1275, holder: "Jesus" },
  { brawler: "Gale", id: 16000035, first: "Cursed", trophies: 1264, holder: "Cursed" },
  { brawler: "Gene", id: 16000021, first: "Alex2", trophies: 1260, holder: "Cursed" },
  { brawler: "Gray", id: 16000064, first: null, trophies: 1105, holder: "Daniel" },
  { brawler: "Griff", id: 16000050, first: null, trophies: 1162, holder: "Cursed" },
  { brawler: "Grom", id: 16000048, first: null, trophies: 1162, holder: "Star Virus" },
  { brawler: "Gus", id: 16000061, first: null, trophies: 1048, holder: "Daniel" },
  { brawler: "Hank", id: 16000069, first: null, trophies: 1121, holder: "Jampo" },
  { brawler: "Jacky", id: 16000034, first: "Cursed", trophies: 1252, holder: "Cursed" },
  { brawler: "Janet", id: 16000057, first: "JO", trophies: 1256, holder: "JO" },
  { brawler: "Jessie", id: 16000007, first: "Cursed", trophies: 1254, holder: "Cursed" },
  { brawler: "Kit", id: 16000076, first: "Kongen", trophies: 1252, holder: "Kongen" },
  { brawler: "Larry & Lawrie", id: 16000077, first: "Angus", trophies: 1322, holder: "Trym Ivar" },
  { brawler: "Leon", id: 16000023, first: "Cursed", trophies: 1252, holder: "Cursed" },
  { brawler: "Lily", id: 16000081, first: "Nussi", trophies: 1252, holder: "Nussi" },
  { brawler: "Lola", id: 16000053, first: null, trophies: 1030, holder: "Waterflame" },
  { brawler: "Lou", id: 16000041, first: "Cursed", trophies: 1252, holder: "Cursed" },
  { brawler: "Maisie", id: 16000068, first: "Cursed", trophies: 1272, holder: "Trym Ivar" },
  { brawler: "Mandy", id: 16000065, first: "Waterflame", trophies: 1603, holder: "Waterflame" },
  { brawler: "Max", id: 16000032, first: "Cursed", trophies: 1253, holder: "Cursed" },
  { brawler: "Meg", id: 16000052, first: "Nussi", trophies: 1351, holder: "Nussi" },
  { brawler: "Melodie", id: 16000078, first: "Brigg", trophies: 1256, holder: "Brede08" },
  { brawler: "Mico", id: 16000075, first: null, trophies: 1031, holder: "Læreren din" },
  { brawler: "Mortis", id: 16000011, first: "Daniel", trophies: 1259, holder: "Daniel" },
  { brawler: "Mr. P", id: 16000031, first: "Cursed", trophies: 1254, holder: "Cursed" },
  { brawler: "Nani", id: 16000036, first: null, trophies: 1214, holder: "Daniel" },
  { brawler: "Nita", id: 16000008, first: "Daniel", trophies: 1250, holder: "Daniel" },
  { brawler: "Otis", id: 16000059, first: null, trophies: 1091, holder: "Daniel" },
  { brawler: "Pam", id: 16000016, first: "Cursed", trophies: 1251, holder: "Cursed" },
  { brawler: "Pearl", id: 16000072, first: "LG | Aksel", trophies: 1252, holder: "LG | Aksel" },
  { brawler: "Penny", id: 16000019, first: "Cursed", trophies: 1251, holder: "Daniel" },
  { brawler: "Piper", id: 16000015, first: "Cursed", trophies: 1276, holder: "Daniel" },
  { brawler: "Poco", id: 16000013, first: "EZ", trophies: 1296, holder: "Daniel" },
  { brawler: "R-T", id: 16000066, first: null, trophies: 1166, holder: "Nussi" },
  { brawler: "Rico", id: 16000004, first: "EZ", trophies: 1281, holder: "EZ" },
  { brawler: "Rosa", id: 16000024, first: "Cursed", trophies: 1275, holder: "Alex2" },
  { brawler: "Ruffs", id: 16000044, first: null, trophies: 1116, holder: "Cursed" },
  { brawler: "Sam", id: 16000060, first: null, trophies: 1010, holder: "Nussi" },
  { brawler: "Sandy", id: 16000028, first: "Cursed", trophies: 1256, holder: "Daniel" },
  { brawler: "Shelly", id: 16000000, first: "LG | Aksel", trophies: 1274, holder: "Daniel" },
  { brawler: "Spike", id: 16000005, first: "Cursed", trophies: 1252, holder: "Star Virus" },
  { brawler: "Sprout", id: 16000037, first: "Cursed", trophies: 1251, holder: "Joss" },
  { brawler: "Squeak", id: 16000047, first: null, trophies: 1087, holder: "Jotob" },
  { brawler: "Stu", id: 16000045, first: "Cursed", trophies: 1250, holder: "Cursed" },
  { brawler: "Surge", id: 16000038, first: "Cursed", trophies: 1260, holder: "Cursed" },
  { brawler: "Tara", id: 16000017, first: "Cursed", trophies: 1251, holder: "Cursed" },
  { brawler: "Tick", id: 16000022, first: "LG | Aksel", trophies: 1252, holder: "LG | Aksel" },
  { brawler: "Willow", id: 16000067, first: null, trophies: 1006, holder: "Hermanpingu09" },
];

export type SortKey = "trophies" | "brawler" | "first";

const collator = new Intl.Collator("nb", { sensitivity: "base", numeric: true });

/** Place by trophies; equal trophies share a place. */
export function placeOf(record: BrawlerRecord, records: BrawlerRecord[] = RECORDS): number {
  return 1 + records.filter((r) => r.trophies > record.trophies).length;
}

/** Sorted copy. Brawlers nobody has taken to rank 35 are last under "first", both ways. */
export function sortRecords(records: BrawlerRecord[], key: SortKey, descending: boolean): BrawlerRecord[] {
  const way = descending ? -1 : 1;
  return [...records].sort((a, b) => {
    const byName = collator.compare(a.brawler, b.brawler);
    if (key === "brawler") return way * byName;
    if (key === "trophies") return way * (a.trophies - b.trophies) || byName;
    if (a.first === null || b.first === null) return Number(a.first === null) - Number(b.first === null) || byName;
    return way * collator.compare(a.first, b.first) || byName;
  });
}

/** Records whose brawler or players contain the search text. */
export function searchRecords(records: BrawlerRecord[], query: string): BrawlerRecord[] {
  const q = query.trim().toLocaleLowerCase("nb");
  if (!q) return records;
  return records.filter((r) =>
    [r.brawler, r.first, r.holder].some((text) => text?.toLocaleLowerCase("nb").includes(q)),
  );
}

export type PlayerCount = { name: string; count: number };

/** Who has the most of a column, most first. */
export function countBy(records: BrawlerRecord[], column: "first" | "holder"): PlayerCount[] {
  const counts = new Map<string, number>();
  for (const r of records) {
    const name = r[column];
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || collator.compare(a.name, b.name));
}
