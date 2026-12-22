import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Om Lobble" };

// How Lobble works and how the score is calculated. Keep in sync with the scoring functions in
// supabase/migrations/026_lobble.sql and rankedstats/lobble_generate.py.

export default function LobbleAboutPage() {
  return (
    <div className="lb-stage">
      <article className="lb-card lb-prose">
        <h1 className="lb-h1">Om Lobble</h1>
        <p>
          Lobble er en daglig quiz om norske Brawl Stars-spillere, laget av tallene på{" "}
          <a href="/rankedstats/stats.html">Ranked stats</a> og <a href="/topplister/">Topplister</a>. Alle får de
          samme fem rundene hver dag, og hver runde gir 0–100 poeng, til sammen opptil 500. En ny Lobble kommer
          hver natt kl. 00.00.
        </p>
        <p>
          Du svarer alltid med en spiller eller en brawler, aldri med et tall. Klokka starter når spørsmålet vises,
          og den stopper ikke selv om du laster inn siden på nytt. Bare ditt første forsøk hver dag teller.
        </p>

        <h2>Hvem er best?</h2>
        <p>
          Du får en brawler, og skal nevne den spilleren som har best win rate (eller flest sett) med den i ranked. Du
          har 45 sekunder. Bare spillere med minst 10 sett med brawleren er med. Poengene avhenger av
          hvor høyt spilleren din er på lista:
        </p>
        <p className="lb-formula">poeng = 100 × (1 − (plass − 1) / antall)</p>
        <p>
          Med 5 spillere på lista gir det 100, 80, 60, 40 og 20 poeng. Med 15 spillere gir plass 5 fortsatt 73
          poeng. Like win rate: den med flest sett er foran.
        </p>
        <p>
          Nevner du en spiller som ikke er på lista (under 10 sett med brawleren), kan du prøve igjen med ny klokke, men
          makspoengene synker med 20 for hvert bom: 100, 80, 60, 40, 20. Poengene for plassen ganges med det, så nr. 2
          av 5 gir 80 poeng på første forsøk og 64 etter ett bom. Fem bom, og runden er over med 0 poeng.
        </p>

        <h2>Nærmest</h2>
        <p>
          Du får et tall, for eksempel 5 000 solo-seiere, og skal nevne en spiller fra Topplister som har så nær det
          tallet som mulig. Du har 45 sekunder. Poengene regnes på forholdet mellom tallene, ikke differansen, så
          10 % feil er like mye verdt enten det gjelder trofeer eller XP-nivå:
        </p>
        <p className="lb-formula">feil = |ln((spillerens tall + 1) / (målet + 1))| · poeng = 100 × (1 − feil / ln k)</p>
        <p>
          <em>k</em> er hvor romslig runden er, og regnes ut for hvert tall ut fra hvor spredt spillerne er: tall der
          nesten alle ligger nær hverandre (trofeer, XP-nivå) er strengere enn tall som sprer seg mye
          (seire). Er du <em>k</em> ganger unna eller mer, blir det 0.
        </p>

        <h2>Gjett brawleren</h2>
        <p>
          Du får tre spillere som har spilt den samme brawleren i ranked, med antall sett og win rate for hver.
          Hvilken brawler er det? Du har fem forsøk og 45 sekunder på hvert. Du ser brawlerens mest spilte mode
          fra start (flest sett for alle spillerne samlet). For hvert feil svar, eller hver gang tiden går ut, får
          du et nytt hint: class, så rarity og til slutt mest spilte map. Brawlere som ikke passer med det du vet,
          blir grået ut. Riktig på første forsøk gir 100 poeng, så 80, 60, 40 og 20.
        </p>

        <h2>Topplista og streak</h2>
        <p>
          Alle kan spille uten å logge inn. Logger du inn med Discord (samme innlogging som wikien), kommer
          resultatet ditt på <Link href="/lobble/topplister/">topplista</Link> med Discord-navnet og profilbildet
          ditt, og streaken din blir lagret. Du får også en profil med statistikken og de siste resultatene dine,
          og kan trykke på andre på topplista for å se deres. Spiller du først uten å logge inn og logger inn etterpå samme dag,
          teller den runden for kontoen din, så lenge du ikke allerede har spilt på kontoen.
        </p>
        <p>
          Uten innlogging husker nettleseren deg med en informasjonskapsel (<code>lobble_anon</code>, en tilfeldig
          id), og streaken lagres bare i nettleseren. Etter at du har spilt kan du skrive inn et navn og komme på
          dagens toppliste som gjest, men ukes- og månedslista, streak og profil krever at du logger inn. Se <a href="/personvern/">personvern</a>.
        </p>

        <h2 id="discord">Lobble i Discord</h2>
        <p>
          Spiller du innlogget, blir resultatet ditt lagt ut på Discord-servere der Lobble-boten
          er med, men bare servere du selv er medlem av. Meldingen viser Discord-navnet og profilbildet ditt,
          poengsummen, en rute per runde og streaken din, med en lenke så andre kan spille. Svarene og hva du
          gjettet blir aldri delt, og ingen blir pinget.
        </p>
        <p>
          Når en ny Lobble kommer ut ved midnatt, legger boten ut gårsdagens topp 5 blant medlemmene i hver server.
          Spiller du uten å logge inn, blir ingenting delt.
        </p>

        <h2>Hvor kommer tallene fra?</h2>
        <p>
          Ranked-tallene er alle fullførte sett siden september 2026 for spillerne som følges på Ranked stats.
          Topplister-tallene er fra den daglige oppdateringen. Dagens Lobble lages kvelden før, så svarene endrer
          seg ikke i løpet av dagen.
        </p>
      </article>
    </div>
  );
}
