# 🎵 HitsIt – arvaa julkaisuvuosi

[English version](README.md)

Tietokoneella pelattava moninpeli, jossa on Hitster-korttipelin ideat. Peliä pelataan yhdellä koneella, jonka kuva jaetaan isolle näytölle. Kappaleet soivat Spotifysta.

Vuorossa oleva pelaaja kuuntelee salaperäisen kappaleen ja valitsee omalta aikajanaltaan paikan, johon sen julkaisuvuosi sopii. Oikein sijoitettu kortti jää aikajanalle. Voittaja on se, jolla on ensimmäisenä 10 korttia (säädettävissä).

Käyttöliittymä on saatavilla suomeksi ja englanniksi. Kieli määräytyy oletuksena selaimen mukaan, ja sitä voi vaihtaa aloitus- ja asetusnäkymän yläreunasta; valinta muistetaan.

![HitsIt-pelinäkymä ja kymmenen kortin aikajana](example%20UI/GameScreenManyCards.png)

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
4. Kopioi **Client ID** **Asetukset**-sivulle (aukeaa automaattisesti ensimmäisellä kerralla tai aloitusnäkymän _Asetukset_-napista) ja paina _Yhdistä Spotify_.

Client ID ei ole salaisuus. Kirjautuminen käyttää PKCE-vuota, joten Client Secretiä ei tarvita eikä sitä pidä käyttää.

## Pelin kulku

1. **Asetukset:** yhdistä Spotify, valitse kappalelähteet, lisää 2–10 pelaajaa ja säädä asetukset.
2. Jokainen saa yhden aloituskortin aikajanalleen.
3. **Vuoro:** paina _Aloita peli_ / _Seuraava pelaaja_. Kappale alkaa soida heti. Kappaleen tietoja ei näytetä missään.
4. Pelaaja valitsee aikajanalta paikan (klikkaamalla tai nuolinäppäimillä) ja painaa _Lukitse valinta_ (Enter).
5. **Haaste:** muut pelaajat voivat käyttää kiven ja valita eri paikan. Jos vuorossa oleva on väärässä, vuorojärjestyksessä ensimmäinen oikein haastanut saa kortin.
6. **Paljastus:** kappaleen nimi, esittäjä ja vuosi tulevat näkyviin. Isäntä rastittaa, arvasiko pelaaja kappaleen nimen ja esittäjän. Kun molemmat ovat oikein, pelaaja saa kiven (enintään 5). Jos vain toinen on oikein, pelaaja saa pikkukiven (🪨). Tasatilanteessa voiton ratkaisevat ensin kivet ja sen jälkeen pikkukivet.
7. Kun kaikki ovat pelanneet vuoronsa, näytetään **kierroksen tilanne**: sijoitukset, korttimäärät, kivet ja kunkin kierroksen tulos.

Sama vuosi käy kortin kummallekin puolelle. Kivellä voi myös ohittaa kappaleen (−1 🪙) ennen sijoitusta. Jos vuosi on selvästi väärin, sen voi korjata paljastusnäkymässä (_Vuosi väärin? Korjaa_).

Keskeneräinen peli tallentuu selaimeen, ja sen voi jatkaa sivun uudelleenlatauksen jälkeen.

## Kuvakaappaukset

**Aloitusnäkymä** — valitse pohjalistat, omat Spotify-soittolistat, pelaajat ja peliasetukset:

![Aloitusnäkymä kappalelähteineen ja soittolistoineen](example%20UI/SetupScreen.png)

**Asetukset** — yhdistä Spotify, vaihda testitilaan ja valitse tai testaa soittolaite:

![Asetusnäkymä Spotify-yhteydellä ja soittolaitteen valinnalla](example%20UI/SettingsScreen.png)

**Tilannetaulu** — aloituskortit sekä kierrosten sijoitukset, korttimäärät ja kivet:

![Tilannetaulu pelaajien sijoituksilla, korttimäärillä ja kivillä](example%20UI/StandingScreen.png)

**Pelinäkymä** — kuuntele salaperäinen kappale, ohjaa toistoa ja sijoita kortti aikajanalle:

![Pelinäkymä kappaleen soidessa aikajanan ja soitto-ohjainten kanssa](example%20UI/GameScreenSongIsPlaying.png)

## Soittolaite

Soittolaite valitaan **Asetukset**-sivun _Soitin_-osiosta tai pelin soittimen _Soittolaite_-listasta. Asetusten _Testaa ääni_ -nappi soittaa lyhyen testikappaleen, joten toimivuuden näkee ennen pelin aloitusta. Valinta muistetaan.

- **Automaattinen (oletus):** kappale soi laitteella, jolla Spotify soittaa juuri nyt (esim. Sonos, Chromecast, älykaiutin tai TV). Aloita siis musiikki haluamallasi laitteella Spotify-sovelluksessa ennen peliä. Jos mikään ei soi, kappale soi laitteella, jolla peli soitti viimeksi, ja ensimmäisellä kerralla selaimessa. Jos siirrät soiton kesken pelin toiselle laitteelle Spotifyssa, peli seuraa perässä.
- **Tämä selain tai tietty laite:** kappale soi aina valitulla laitteella riippumatta siitä, mikä laite on Spotifyssa aktiivinen. Laite näkyy listassa, kun se on päällä ja Spotify listaa sen. Paina ↻, jos laite ei näy. Jos valittua laitetta ei löydy, peli ilmoittaa siitä ja soittaa kappaleen selaimessa.
- Tauko, jatko, alusta ja äänenvoimakkuus ohjaavat laitetta, jolla kappale soi, ja laitteen voi vaihtaa kesken kappaleen.
- Spotify antaa ulkopuolisille sovelluksille vain osan laitteista: Sonos- ja muut lähiverkon kaiuttimet puuttuvat listasta tai ovat harmaana (_Spotify ei salli ohjausta_), eikä niitä silloin voi ohjata. Tämä on Spotifyn rajoitus. Kiertotie on valita _Tämä selain_ ja asettaa kaiutin tietokoneen äänilähdöksi AirPlayllä (macOS: ohjauskeskus → Ääni).

## Kappalelähteet ja julkaisuvuosi

- **Pohjalistat:** noin 4 500 sisäänrakennettua kappaletta (suomi, englanti ja muut kielet), jotka voi valita yhdeksi tai useammaksi listaksi: _Sekalainen_, _Suomalainen_, _Englanninkielinen_, _Muut kielet_, _Rock_, _Pop_, _Disco ja tanssi_, _Hip hop ja R&B_, _Iskelmä_ ja _Klassikot_. Listoissa on tarkoituksella päällekkäisyyksiä, ja samat kappaleet yhdistetään.
- **Uusi pakka joka pelille:** peli poimii pohjalistoista (ja valituista omista soittolistoista) satunnaisesti pakan, jossa on reilusti enemmän kappaleita kuin peliin tarvitaan (3 × pelaajat × voittoraja, vähintään 60). Pakka poimitaan niin, että julkaisuvuodet jakautuvat mahdollisimman tasaisesti, joten kaikki vuosikymmenet tulevat mukaan ja kappaleet vaihtelevat pelistä toiseen. Kappaleet haetaan Spotifysta soitettaessa.
- **Klassikot:** alkuperäinen yli 200 kappaleen lista, jonka julkaisuvuodet on tarkistettu. Sen kappaleet pitävät myös sekalaisen listan vuodet oikeina.
- **Omat soittolistat:** valitse omia tai yhteiskäyttöisiä soittolistoja tai liitä linkki. Spotify antaa kappaleet vain näistä, eikä toisen tekemää listaa voi lukea. Kopioi se ensin omaan kirjastoosi.
- **Alkuperäinen vuosi:** pohjalistojen vuodet on koottu muistinvaraisesti, joten ne eivät ole luotettuja. Spotifyn albumivuosi on lisäksi usein kokoelman tai remasteroinnin vuosi. Sovellus tarkistaa siksi varhaisimman julkaisuvuoden [MusicBrainzista](https://musicbrainz.org) kappaleen ISRC-koodilla ja käyttää sitä, jos se on aikaisempi. Tarkistus on asetuksissa päällä oletuksena. Paljastusnäkymä kertoo, jos vuosi poikkeaa Spotifyn albumivuodesta.

### Pohjalistojen muokkaus

Pohjalistat ovat tekstitiedostoja kansiossa `src/game/catalog/`, ja jokainen rivi on muotoa `Kappale | Esittäjä | Alkuperäinen julkaisuvuosi`. Uuden kappaleen voi lisätä sopivaan tiedostoon (`fi-rock.txt`, `en-pop.txt` jne.), ja listat kootaan tiedostoista tiedostossa `src/game/catalog/index.ts`.

## Testitila

_Testitila (ei ääntä)_ pelaa pohjalistojen kappaleilla ilman Spotifya. Se sopii pelin kokeiluun ja kehitykseen.

## Komennot

```bash
npm run dev        # kehityspalvelin
npm test           # yksikkötestit (Vitest)
npm run typecheck  # TypeScript-tarkistus
npm run build      # tuotantobuild kansioon dist/
npm run preview    # tuotantobuildin esikatselu osoitteessa 127.0.0.1:5173
```

## Rakenne

| Polku            | Sisältö                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/game/`      | Pelilogiikka: säännöt (`rules.ts`), tilakone (`reducer.ts`), pakka ja kortin nosto (`deck.ts`, `resolver.ts`), klassikkolista (`builtinTracks.ts`) ja pohjalistat (`catalog/`) |
| `src/spotify/`   | PKCE-kirjautuminen, Web API, Web Playback SDK -soitin ja MusicBrainz-vuositarkistus                                                                                            |
| `src/ui/`        | React-näkymät: aloitus, asetukset, peli, aikajana, tilannetaulut                                                                                                               |
| `src/i18n/`      | Kieliversiot (suomi ja englanti)                                                                                                                                               |
| `src/session.ts` | Istunto, asetusten ja pelin tallennus                                                                                                                                          |

## Vianetsintä

- **"Spotify Premium vaaditaan":** soitto selaimessa toimii vain Premium-tilillä, ja kehittäjätilassa myös sovelluksen omistajalla pitää olla Premium.
- **Kirjautuminen epäonnistuu (INVALID_CLIENT: Invalid redirect URI):** Redirect URI ei täsmää dashboardissa olevaan, joka on `http://127.0.0.1:5173/` loppukauttaviivoineen.
- **Ei ääntä:** paina peliä aloittaessasi sivun nappia, sillä selain sallii äänen vasta klikkauksen jälkeen. Tarkista myös äänenvoimakkuus pelinäkymän soittimesta.
- **Soittolista ei lataudu (403):** Spotify palauttaa kappaleet vain omista ja yhteiskäyttöisistä soittolistoista.
