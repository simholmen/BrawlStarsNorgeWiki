import { brawlerPlayers, formatNumber, formatPercent, type BrawlerPrompt } from "@/lib/lobble";

/** Gjett brawleren: the players, with their sets and win rate on the brawler. */
export default function BrawlerPlayers({ prompt }: { prompt: BrawlerPrompt }) {
  return (
    <table className="lb-table lb-brawler-players">
      <thead>
        <tr>
          <th>Spiller</th>
          <th>Sett</th>
          <th>Win rate</th>
        </tr>
      </thead>
      <tbody>
        {brawlerPlayers(prompt).map((p) => (
          <tr key={p.tag}>
            <td>
              {p.icon && (
                // eslint-disable-next-line @next/next/no-img-element -- Brawlify CDN
                <img src={p.icon} alt="" width={32} height={32} />
              )}
              {p.name}
            </td>
            <td>{formatNumber(p.sets)}</td>
            <td>{formatPercent(p.winrate)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
