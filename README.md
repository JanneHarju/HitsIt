# 🎵 Hitser – arvaa julkaisuvuosi

Tietokoneella pelattava moninpeli, jossa on Hitster-korttipelin ideat. Peliä pelataan yhdellä koneella, jonka kuva jaetaan isolle näytölle. Kappaleet soivat Spotifysta.

Vuorossa oleva pelaaja kuuntelee salaperäisen kappaleen ja valitsee omalta aikajanaltaan paikan, johon sen julkaisuvuosi sopii. Oikein sijoitettu kortti jää aikajanalle. Voittaja on se, jolla on ensimmäisenä 10 korttia (säädettävissä).

## Vaatimukset

- Node.js 22.12 tai uudempi
- **Spotify Premium** (soitto selaimessa vaatii sen)
- Chrome, Edge, Firefox tai Safari

## Käyttöönotto

```bash
npm install
npm run dev        # avaa http://127.0.0.1:5173
```

Avaa osoite täsmälleen `http://127.0.0.1:5173` (ei `localhost`). Spotify hyväksyy kirjautumisen paluuosoitteeksi vain 127.0.0.1:n. Sovellus siirtää `localhost`-osoitteen automaattisesti oikeaan.

### Spotify-sovelluksen luonti (kerran)

1. Mene osoitteeseen <https://developer.spotify.com/dashboard> ja luo sovellus. Sovelluksen omistajalla pitää olla Premium.
2. Lisää **Redirect URI** täsmälleen: `http://127.0.0.1:5173/`
3. Valitse käytettäviksi rajapinnoiksi **Web API** ja **Web Playback SDK**.
4. Kopioi **Client ID** sovelluksen ensimmäiseen osioon ja paina *Yhdistä Spotify*.

Client ID ei ole salaisuus. Kirjautuminen käyttää PKCE-vuota, joten Client Secretiä ei tarvita eikä sitä pidä käyttää.

## Pelin kulku

1. **Asetukset:** yhdistä Spotify, valitse kappalelähteet, lisää 2–10 pelaajaa ja säädä asetukset.
2. Jokainen saa yhden aloituskortin aikajanalleen.
3. **Vuoro:** paina *Aloita peli* / *Seuraava pelaaja*. Kappale alkaa soida heti. Kappaleen tietoja ei näytetä missään.
4. Pelaaja valitsee aikajanalta paikan (klikkaamalla tai nuolinäppäimillä) ja painaa *Lukitse valinta* (Enter).
5. **Haaste:** muut pelaajat voivat käyttää tokenin ja valita eri paikan. Jos vuorossa oleva on väärässä, vuorojärjestyksessä ensimmäinen oikein haastanut saa kortin.
6. **Paljastus:** kappaleen nimi, esittäjä ja vuosi tulevat näkyviin. Isäntä rastittaa, arvasiko pelaaja kappaleen nimen ja esittäjän. Kun molemmat ovat oikein, pelaaja saa tokenin (enintään 5).
7. Kun kaikki ovat pelanneet vuoronsa, näytetään **kierroksen tilanne**: sijoitukset, korttimäärät, tokenit ja kunkin kierroksen tulos.

Sama vuosi käy kortin kummallekin puolelle. Tokenilla voi myös ohittaa kappaleen (−1 🪙) ennen sijoitusta. Jos vuosi on selvästi väärin, sen voi korjata paljastusnäkymässä (*Vuosi väärin? Korjaa*).

Keskeneräinen peli tallentuu selaimeen, ja sen voi jatkaa sivun uudelleenlatauksen jälkeen.

## Soittolaite

Soittolaite valitaan etusivun *Soitin*-osion tai pelin soittimen *Soittolaite*-listasta. Etusivun *Testaa ääni* -nappi soittaa lyhyen testikappaleen, joten toimivuuden näkee ennen pelin aloitusta. Valinta muistetaan.

- **Automaattinen (oletus):** kappale soi laitteella, jolla Spotify soittaa juuri nyt (esim. Sonos, Chromecast, älykaiutin tai TV). Aloita siis musiikki haluamallasi laitteella Spotify-sovelluksessa ennen peliä. Jos mikään ei soi, kappale soi laitteella, jolla peli soitti viimeksi, ja ensimmäisellä kerralla selaimessa. Jos siirrät soiton kesken pelin toiselle laitteelle Spotifyssa, peli seuraa perässä.
- **Tämä selain tai tietty laite:** kappale soi aina valitulla laitteella riippumatta siitä, mikä laite on Spotifyssa aktiivinen. Laite näkyy listassa, kun se on päällä ja Spotify listaa sen. Paina ↻, jos laite ei näy. Jos valittua laitetta ei löydy, peli ilmoittaa siitä ja soittaa kappaleen selaimessa.
- Tauko, jatko, alusta ja äänenvoimakkuus ohjaavat laitetta, jolla kappale soi, ja laitteen voi vaihtaa kesken kappaleen.
- Spotify antaa ulkopuolisille sovelluksille vain osan laitteista: Sonos- ja muut lähiverkon kaiuttimet puuttuvat listasta tai ovat harmaana (*Spotify ei salli ohjausta*), eikä niitä silloin voi ohjata. Tämä on Spotifyn rajoitus. Kiertotie on valita *Tämä selain* ja asettaa kaiutin tietokoneen äänilähdöksi AirPlayllä (macOS: ohjauskeskus → Ääni).

## Kappalelähteet ja julkaisuvuosi

- **Sisäänrakennettu hittilista:** yli 200 kappaletta, joiden alkuperäiset julkaisuvuodet on tarkistettu. Kappaleet haetaan Spotifysta soitettaessa.
- **Omat soittolistat:** valitse omia tai yhteiskäyttöisiä soittolistoja tai liitä linkki. Spotify antaa kappaleet vain näistä, eikä toisen tekemää listaa voi lukea. Kopioi se ensin omaan kirjastoosi.
- **Alkuperäinen vuosi:** Spotifyn albumivuosi on usein kokoelman tai remasteroinnin vuosi. Sovellus tarkistaa siksi varhaisimman julkaisuvuoden [MusicBrainzista](https://musicbrainz.org) kappaleen ISRC-koodilla ja käyttää sitä, jos se on aikaisempi. Tarkistus on asetuksissa päällä oletuksena. Paljastusnäkymä kertoo, jos vuosi poikkeaa Spotifyn albumivuodesta.

## Testitila

*Testitila (ei ääntä)* pelaa sisäänrakennetulla listalla ilman Spotifya. Se sopii pelin kokeiluun ja kehitykseen.

## Komennot

```bash
npm run dev        # kehityspalvelin
npm test           # yksikkötestit (Vitest)
npm run typecheck  # TypeScript-tarkistus
npm run build      # tuotantobuild kansioon dist/
npm run preview    # tuotantobuildin esikatselu osoitteessa 127.0.0.1:5173
```

## Rakenne

| Polku | Sisältö |
| --- | --- |
| `src/game/` | Pelilogiikka: säännöt (`rules.ts`), tilakone (`reducer.ts`), pakka ja kortin nosto (`deck.ts`, `resolver.ts`), hittilista (`builtinTracks.ts`) |
| `src/spotify/` | PKCE-kirjautuminen, Web API, Web Playback SDK -soitin ja MusicBrainz-vuositarkistus |
| `src/ui/` | React-näkymät: asetukset, peli, aikajana, tilannetaulut |
| `src/session.ts` | Istunto, asetusten ja pelin tallennus |

## Vianetsintä

- **"Spotify Premium vaaditaan":** soitto selaimessa toimii vain Premium-tilillä, ja kehittäjätilassa myös sovelluksen omistajalla pitää olla Premium.
- **Kirjautuminen epäonnistuu (INVALID_CLIENT: Invalid redirect URI):** Redirect URI ei täsmää dashboardissa olevaan, joka on `http://127.0.0.1:5173/` loppukauttaviivoineen.
- **Ei ääntä:** paina peliä aloittaessasi sivun nappia, sillä selain sallii äänen vasta klikkauksen jälkeen. Tarkista myös äänenvoimakkuus pelinäkymän soittimesta.
- **Soittolista ei lataudu (403):** Spotify palauttaa kappaleet vain omista ja yhteiskäyttöisistä soittolistoista.
