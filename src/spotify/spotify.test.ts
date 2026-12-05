import { describe, expect, it } from "vitest";
import {
  findPreferredDevice,
  parsePlaylistId,
  pickBestMatch,
  trackToCandidate,
  yearFromReleaseDate,
  type RawTrack,
  type SpotifyDevice,
} from "./api";
import { codeChallenge, randomString } from "./auth";
import { parseFirstYear } from "./musicbrainz";

describe("PKCE", () => {
  it("muodostaa code challengen RFC 7636 -esimerkin mukaan", async () => {
    expect(await codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("luo vaatimusten mukaisen verifierin", () => {
    const verifier = randomString(96);
    expect(verifier).toHaveLength(96);
    expect(verifier).toMatch(/^[A-Za-z0-9\-._~]+$/);
  });
});

describe("soittolistan tunnistus", () => {
  const id = "37i9dQZF1DXcBWIGoYBM5M";
  it.each([
    [`https://open.spotify.com/playlist/${id}?si=abc123`, id],
    [`https://open.spotify.com/intl-fi/playlist/${id}`, id],
    [`spotify:playlist:${id}`, id],
    [id, id],
    ["https://open.spotify.com/album/abc", null],
    ["roskaa", null],
  ])("%s", (input, expected) => {
    expect(parsePlaylistId(input)).toBe(expected);
  });
});

describe("kappaleet", () => {
  const track: RawTrack = {
    type: "track",
    uri: "spotify:track:1",
    name: "Hey Jude - Remastered 2015",
    artists: [{ name: "The Beatles" }, { name: "Someone" }],
    album: { release_date: "2015-09-09" },
    external_ids: { isrc: "GBUM71505078" },
  };

  it("muuntaa kappaleen ehdokkaaksi", () => {
    expect(trackToCandidate(track)).toMatchObject({
      title: "Hey Jude - Remastered 2015",
      artist: "The Beatles, Someone",
      uri: "spotify:track:1",
      year: 2015,
      isrc: "GBUM71505078",
      key: "hey jude|the beatles",
    });
  });

  it("ohittaa jaksot, paikalliset tiedostot, puuttuvat ja soittokelvottomat kappaleet", () => {
    expect(trackToCandidate(null)).toBeNull();
    expect(trackToCandidate({ ...track, type: "episode" })).toBeNull();
    expect(trackToCandidate({ ...track, is_local: true })).toBeNull();
    expect(trackToCandidate({ ...track, is_playable: false })).toBeNull();
    expect(trackToCandidate({ ...track, uri: "spotify:local:a:b:c:1" })).toBeNull();
    expect(trackToCandidate({ ...track, album: {} })).toBeNull();
  });

  it("lukee vuoden eri tarkkuuksista", () => {
    expect(yearFromReleaseDate("1975")).toBe(1975);
    expect(yearFromReleaseDate("1975-11")).toBe(1975);
    expect(yearFromReleaseDate("1975-11-21")).toBe(1975);
    expect(yearFromReleaseDate(undefined)).toBeUndefined();
  });
});

describe("hakutuloksen valinta", () => {
  const t = (name: string, artist: string, uri = `spotify:track:${name}`): RawTrack => ({
    name,
    uri,
    artists: [{ name: artist }],
  });

  it("suosii alkuperäistä esittäjää ja ohittaa live- ja karaokeversiot", () => {
    const results = [
      t("Hey Jude - Karaoke Version", "Karaoke Band"),
      t("Hey Jude - Live", "The Beatles"),
      t("Hey Jude - Remastered 2015", "The Beatles", "spotify:track:good"),
    ];
    expect(pickBestMatch(results, "Hey Jude", "The Beatles")?.uri).toBe("spotify:track:good");
  });

  it("hyväksyy live-sanan, jos se kuuluu kappaleen nimeen", () => {
    expect(pickBestMatch([t("Live Forever", "Oasis")], "Live Forever", "Oasis")).not.toBeNull();
  });

  it("palauttaa null, kun esittäjä tai nimi ei täsmää", () => {
    expect(pickBestMatch([t("Hey Jude", "Joku Muu")], "Hey Jude", "The Beatles")).toBeNull();
    expect(pickBestMatch([t("Let It Be", "The Beatles")], "Hey Jude", "The Beatles")).toBeNull();
    expect(
      pickBestMatch(
        [{ ...t("Hey Jude", "The Beatles"), is_playable: false }],
        "Hey Jude",
        "The Beatles",
      ),
    ).toBeNull();
  });

  it("osaa suomalaiset ja erikoismerkit", () => {
    expect(pickBestMatch([t("Cha Cha Cha", "Käärijä")], "Cha Cha Cha", "Käärijä")).not.toBeNull();
    expect(
      pickBestMatch([t("Heroes - 2017 Remaster", "David Bowie")], '"Heroes"', "David Bowie"),
    ).not.toBeNull();
  });
});

describe("soittolaitteen valinta", () => {
  const device = (
    id: string | null,
    name: string,
    type = "Speaker",
    is_restricted = false,
  ): SpotifyDevice => ({
    id,
    name,
    type,
    is_active: false,
    is_restricted,
  });
  const sonos = { name: "Olohuone", type: "Speaker" };

  it("löytää valitun laitteen nimellä ja tyypillä, vaikka id on vaihtunut", () => {
    const devices = [device("a", "MacBook", "Computer"), device("new-id", "Olohuone")];
    expect(findPreferredDevice(devices, sonos)?.id).toBe("new-id");
  });

  it("ei valitse laitetta Spotifyn aktiivisuuslipun perusteella", () => {
    const devices = [{ ...device("mac", "MacBook", "Computer"), is_active: true }];
    expect(findPreferredDevice(devices, sonos)).toBeNull();
  });

  it("hyväksyy saman nimen, jos tyyppi on muuttunut", () => {
    expect(findPreferredDevice([device("x", "Olohuone", "CastAudio")], sonos)?.id).toBe("x");
  });

  it("ohittaa rajoitetun tai tunnisteettoman laitteen", () => {
    expect(
      findPreferredDevice(
        [device("tv", "Olohuone", "Speaker", true), device(null, "Olohuone")],
        sonos,
      ),
    ).toBeNull();
  });
});

describe("MusicBrainz", () => {
  it("valitsee varhaisimman vuoden", () => {
    expect(
      parseFirstYear({
        recordings: [
          { "first-release-date": "2024-10-29" },
          { "first-release-date": "1975-11-21" },
        ],
      }),
    ).toBe(1975);
  });

  it("palauttaa null, kun vuotta ei ole tai se on epäuskottava", () => {
    expect(parseFirstYear({})).toBeNull();
    expect(
      parseFirstYear({
        recordings: [{}, { "first-release-date": "" }, { "first-release-date": "0001" }],
      }),
    ).toBeNull();
  });
});
