/** "31. desember 2026", Norwegian time. */
export function formatDay(iso: string): string {
  return new Intl.DateTimeFormat("nb-NO", { dateStyle: "long", timeZone: "Europe/Oslo" }).format(new Date(iso));
}
