import type { Metadata } from "next";
import { SITE_TITLE } from "@/lib/slug";

// What the site collects and why. Keep in sync with docs/analytics.js (the PostHog setup) and the
// login flow (Supabase + Discord).

export const metadata: Metadata = { title: `Personvern - ${SITE_TITLE}` };

export default function PrivacyPage() {
  return (
    <div className="auth-panel">
      <h2>Personvern</h2>

      <h3>Besøksstatistikk</h3>
      <p>
        Vi bruker PostHog for å se hvordan siden brukes, så vi kan gjøre den bedre. Vi ser hvilke sider
        som besøkes, hvor lenge man blir på hver side, hva man klikker på, hvilken side man kom fra og
        hva slags nettleser og enhet som brukes.
      </p>
      <ul>
        <li>
          <strong>Ingen informasjonskapsler (cookies).</strong> Statistikken lagrer ingenting i
          nettleseren din, så den kan ikke kjenne deg igjen fra dag til dag eller på andre nettsider.
        </li>
        <li>
          <strong>Ingen opptak.</strong> Vi tar ikke opp skjermen din og lagrer ikke hva du skriver.
        </li>
        <li>
          <strong>IP-adressen lagres ikke.</strong> Den brukes bare til å telle unike besøk og fjernes
          før noe lagres.
        </li>
        <li>
          <strong>Lagres i EU.</strong> Dataene ligger hos PostHog i Frankfurt, og sendes via vår egen
          server.
        </li>
      </ul>

      <h3>Innlogging</h3>
      <p>
        Logger du inn med Discord, får vi Discord-brukernavnet, visningsnavnet og profilbildet ditt,
        ikke e-post eller meldinger. Da lagres en informasjonskapsel som holder deg innlogget. Endringer
        du gjør på wikien lagres i sidehistorikken sammen med navnet ditt.
      </p>
      <p>
        Statistikken vet bare om du er innlogget, redaktør eller admin, ikke hvem du er. Slik kan vi
        holde redaktørenes egne besøk utenfor tallene.
      </p>

      <h3>Ladder</h3>
      <p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a static page from docs/ */}
        <a href="/ladder/">Ladder</a> lagrer trofékampene til alle på <a href="/topplister/">Topplister</a>, hentet fra
        Brawl Stars sitt åpne API. Siden viser hvilken dag en kamp ble spilt, men ikke klokkeslettet.
      </p>

      <h3>Lobble</h3>
      <p>
        Spiller du <a href="/lobble/">Lobble</a> uten å logge inn, lagres en informasjonskapsel (
        <code>lobble_anon</code>) med en tilfeldig id, så vi vet hvilke runder du har spilt i dag og at du bare
        spiller én gang. Den sier ingenting om hvem du er. Streaken din lagres da bare i nettleseren. Skriver du
        inn et navn etter at du har spilt, lagres det sammen med dagens resultat og vises på dagens toppliste.
      </p>
      <p>
        Spiller du innlogget, lagres resultatene dine sammen med kontoen, og Discord-visningsnavnet og
        profilbildet ditt vises på Lobble-topplista sammen med poengene dine. Du får også en Lobble-profil som alle
        kan åpne fra topplista, med statistikken din og poengene fra de siste 30 dagene du har spilt (bare poeng,
        ikke hva du svarte). Adressen til profilen inneholder Discord-id-en din.
      </p>
      <p>
        Innloggede resultater blir også lagt ut i Discord: i kanalen #lobble på servere der Lobble-boten er med og
        du selv er medlem. For å vite om du er medlem, spør boten Discord om din Discord-bruker er med i serveren,
        ut fra Discord-id-en vi får når du logger inn. Meldingen viser visningsnavnet og profilbildet ditt,
        poengene, en rute per runde og streaken din, aldri svarene dine. Ved midnatt legger boten også ut
        gårsdagens topp 5 blant medlemmene i serveren. Vil du ikke bli delt, kan du spille uten å logge inn.
      </p>

      <h3>Spørsmål</h3>
      <p>Lurer du på noe, eller vil du ha slettet kontoen din? Ta kontakt med <strong>Zimma2832</strong> på Discord.</p>
    </div>
  );
}
