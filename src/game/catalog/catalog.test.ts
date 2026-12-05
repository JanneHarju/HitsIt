import { describe, expect, it } from "vitest";
import { BASE_LISTS, catalogCandidates, parseTracks } from "./index";

describe("pohjalistat", () => {
  it("jäsentää rivit ja ohittaa tyhjät rivit sekä kommentit", () => {
    const tracks = parseTracks(
      "# kommentti\n\nHey Jude | The Beatles | 1968\nDon't Stop Believin' | Journey | 1981\n",
    );
    expect(tracks.map((t) => [t.title, t.artist, t.year])).toEqual([
      ["Hey Jude", "The Beatles", 1968],
      ["Don't Stop Believin'", "Journey", 1981],
    ]);
    expect(tracks[0].key).toBe("hey jude|the beatles");
    expect(tracks[0].trusted).toBeUndefined();
  });

  it("hylkää virheelliset rivit", () => {
    expect(() => parseTracks("Hey Jude | The Beatles")).toThrow(/line 1/);
    expect(() => parseTracks("Hey Jude | The Beatles | 68")).toThrow();
    expect(() => parseTracks("Hey Jude | The Beatles | 1968 | extra")).toThrow();
  });

  it("listojen tunnisteet ovat uniikkeja ja kappaleet ilman duplikaatteja", () => {
    expect(new Set(BASE_LISTS.map((l) => l.id)).size).toBe(BASE_LISTS.length);
    for (const list of BASE_LISTS) {
      expect(new Set(list.tracks.map((c) => c.key)).size, list.id).toBe(list.tracks.length);
      expect(
        list.tracks.every((c) => c.year! >= 1940 && c.year! <= 2026),
        list.id,
      ).toBe(true);
    }
  });

  it("sekalaisessa listassa on riittävästi kappaleita jokaiselta vuodelta pakan arpomiseen", () => {
    const mixed = catalogCandidates(["mixed"]);
    expect(mixed.length).toBeGreaterThan(3000);
    const perYear = new Map<number, number>();
    for (const c of mixed) perYear.set(c.year!, (perYear.get(c.year!) ?? 0) + 1);
    for (let year = 1966; year <= 2023; year++)
      expect(perYear.get(year) ?? 0, String(year)).toBeGreaterThanOrEqual(20);
  });

  it("suomi-, englanti- ja genrelistat ovat osajoukkoja sekalaisesta listasta", () => {
    const mixed = new Set(catalogCandidates(["mixed"]).map((c) => c.key));
    for (const id of [
      "fi",
      "en",
      "other",
      "rock",
      "pop",
      "dance",
      "hiphop",
      "iskelma",
      "classic",
    ]) {
      const list = catalogCandidates([id]);
      expect(list.length, id).toBeGreaterThan(50);
      expect(
        list.every((c) => mixed.has(c.key)),
        id,
      ).toBe(true);
    }
  });

  it("joululista sisältää riittävästi kappaleita ja kaikki vaaditut joululaulut", () => {
    const christmas = catalogCandidates(["christmas"]);
    expect(christmas.length).toBeGreaterThan(50);
    const titles = new Set(christmas.map((c) => c.title));
    for (const required of [
      "Maa on niin kaunis",
      "Varpunen jouluaamuna",
      "Sylvian joululaulu",
      "Jouluyö, juhlayö",
      "Heinillä härkien kaukalon",
      "Enkeli taivaan",
      "Arkihuolesi kaikki heitä",
      "En etsi valtaa loistoa",
      "Me käymme joulun viettohon",
      "Kilisee, kilisee kulkunen",
      "Sydämeeni joulun teen",
      "Taivas sylissäni",
      "Tulkoon joulu",
      "Joulumaa",
      "Jossain on kai vielä joulu",
      "Joulun kanssas jaan",
      "Tonttujen jouluyö",
      "Tonttupolkka",
      "Pikkuinen tonttu",
      "Joulupukki matkaan jo käy",
      "Kun joulupukki suukon sai",
      "Hei kuuraparta",
      "Petteri Punakuono",
      "Joulu on taas",
      "Joulupuu on rakennettu",
      "Reippahasti käypi askeleet",
      "No onkos tullut kesä",
      "Jollei jouluna ole lunta",
      "Sinivuorten yö",
      "All I Want for Christmas Is You",
      "Last Christmas",
      "Santa Tell Me",
      "Underneath the Tree",
      "Rockin' Around the Christmas Tree",
      "Jingle Bell Rock",
      "White Christmas",
      "Let It Snow! Let It Snow! Let It Snow!",
      "It's Beginning to Look a Lot Like Christmas",
      "Jingle Bells",
      "Silent Night",
      "We Wish You a Merry Christmas",
      "Deck the Halls",
      "O Holy Night",
    ]) {
      expect(titles.has(required), required).toBe(true);
    }
  });

  it("yhdistää päällekkäiset listat ja ohittaa tuntemattomat tunnisteet", () => {
    const fi = catalogCandidates(["fi"]).length;
    const rock = catalogCandidates(["rock"]).length;
    const both = catalogCandidates(["fi", "rock", "unknown"]);
    expect(new Set(both.map((c) => c.key)).size).toBe(both.length);
    expect(both.length).toBeGreaterThan(fi);
    expect(both.length).toBeLessThan(fi + rock);
    expect(catalogCandidates([])).toEqual([]);
  });

  it("palautettuja kappaleita voi muokata vaikuttamatta pohjalistaan", () => {
    const [first] = catalogCandidates(["classic"]);
    first.uri = "spotify:track:x";
    expect(BASE_LISTS.find((l) => l.id === "classic")!.tracks[0].uri).toBeUndefined();
  });
});
