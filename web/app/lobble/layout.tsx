import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { Lilita_One } from "next/font/google";
import LobbleNav from "./LobbleNav";
import LobbleSeason from "./LobbleSeason";
import "./lobble.css";

// Lobble has its own look (Brawl Stars-flavoured, one big card), not the wiki's. It still sits
// under the root layout, so lobble.css hides the wiki header and page bar while a .lobble-root is
// on the page (body:has(...)) and styles only inside .lobble-root. Plan:
// notes/claude-specs/plans/lobble.md.

// Self-hosted by Next at build time: the browser never talks to Google.
const display = Lilita_One({ weight: "400", subsets: ["latin"], variable: "--lobble-display" });

export const metadata: Metadata = {
  title: { default: "Lobble – Brawl Stars Norge", template: "%s – Lobble" },
  description: "Dagens Brawl Stars-quiz på norske spillere: 5 runder, 500 poeng. Nytt hver dag.",
  openGraph: {
    title: "Lobble",
    description: "Dagens Brawl Stars-quiz på norske spillere: 5 runder, 500 poeng. Nytt hver dag.",
    siteName: "Brawl Stars Norge",
    images: [{ url: "https://brawlstarsnorge.com/images/lobble.png", width: 512, height: 512 }],
  },
  icons: { icon: { url: "/images/lobble.svg", type: "image/svg+xml" }, apple: "/images/lobble.png" },
};

export const viewport: Viewport = { themeColor: "#1d1a4f" };

export default function LobbleLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`lobble-root ${display.variable}`}>
      <LobbleSeason />
      <LobbleNav />
      <main className="lb-main">{children}</main>
      <footer className="lb-footer">
        <a href="/wiki/">brawlstarsnorge.com</a>
        <span aria-hidden> · </span>
        <a href="/hvem-er-med/">Hvem er med?</a>
        <span aria-hidden> · </span>
        <a href="/personvern/">Personvern</a>
      </footer>
    </div>
  );
}
