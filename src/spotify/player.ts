import { builtinCandidates } from '../game/builtinTracks';
import {
  BROWSER_PREFERENCE,
  findPreferredDevice,
  getDevices,
  getPlaybackState,
  isBrowserPreference,
  searchTrack,
  SpotifyApiError,
  spotifyFetch,
  type DevicePreference,
  type SpotifyDevice,
} from './api';
import { getAccessToken } from './auth';

export interface PlayerEvents {
  onPlayingChange: (playing: boolean) => void;
  onError: (message: string) => void;
  /** Laite, jolle kappaleet soitetaan. Ilmoitetaan aina, kun se vaihtuu. */
  onOutputChange: (name: string) => void;
  onProgressChange: (progress: Progress | null) => void;
}

/** Kappaleen kohta mittaushetkellä `at` (ms). Sen jälkeinen eteneminen lasketaan `progressAt`-funktiolla. */
export interface Progress {
  positionMs: number;
  /** 0, kun kappaleen kestoa ei vielä tiedetä. */
  durationMs: number;
  playing: boolean;
  at: number;
}

export function progressAt(progress: Progress, now: number): number {
  const position = progress.positionMs + (progress.playing ? now - progress.at : 0);
  return progress.durationMs > 0 ? Math.min(position, progress.durationMs) : position;
}

/** Tapahtumien vastaanottaja vaihtuu, kun sama soitin siirtyy etusivulta peliin. */
interface EventHub {
  events: PlayerEvents;
}

interface Output {
  id: string;
  name: string;
}

const SDK_DEVICE_NAME = 'Hitser (selain)';
const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';

function loadSdk(): Promise<void> {
  if (window.Spotify) return Promise.resolve();
  return new Promise((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.onerror = () => reject(new Error('Spotify-soittimen lataus epäonnistui. Tarkista verkkoyhteys.'));
    document.head.appendChild(script);
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isDeviceGone = (e: unknown): boolean => e instanceof SpotifyApiError && e.status === 404;

const POLL_MS = 3000;
const VOLUME_DEBOUNCE_MS = 150;
const TEST_MS = 10_000;
const TEST_SEARCH_ATTEMPTS = 3;

/**
 * Selain toimii omana Spotify-laitteenaan, joten kappaleen tietoja ei näytetä missään muualla kuin pelissä.
 * Kappale soitetaan käyttäjän valitsemalle laitteelle (esim. ulkoiset kaiuttimet) tai selaimeen.
 * Ilman valintaa (automaattinen) soitto jatkuu laitteella, jolla Spotify soittaa juuri nyt, ja muuten laitteella, jolla peli soitti viimeksi.
 * Spotifyn pelkkää "aktiivista laitetta" ei käytetä, koska se vaihtuu tauon ja muiden Spotify-sovellusten mukana.
 */
export class SpotifyPlayer {
  /** Tosi, kun kappale soi muulla laitteella kuin selaimella. Silloin SDK ei näe soittoa, joten ohjaus ja tila kulkevat Web API:n kautta. */
  private remote = false;
  private playing = false;
  private hasTrack = false;
  private progress: Progress | null = null;
  private outputId: string;
  private outputName: string = BROWSER_PREFERENCE.name;
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private volumeTimer: ReturnType<typeof setTimeout> | undefined;
  private testTimer: ReturnType<typeof setTimeout> | undefined;

  private constructor(
    private readonly player: Spotify.Player,
    private deviceId: string,
    private readonly hub: EventHub,
    private preference: DevicePreference | null,
  ) {
    this.outputId = deviceId;
    this.events.onOutputChange(preference?.name ?? BROWSER_PREFERENCE.name);
  }

  private get events(): PlayerEvents {
    return this.hub.events;
  }

  static async create(initialEvents: PlayerEvents, preference: DevicePreference | null): Promise<SpotifyPlayer> {
    await loadSdk();
    const hub: EventHub = { events: initialEvents };
    let instance: SpotifyPlayer | undefined;
    const player = new Spotify.Player({
      name: SDK_DEVICE_NAME,
      getOAuthToken: (callback) => {
        getAccessToken().then(callback, (e) => hub.events.onError(String(e.message ?? e)));
      },
      volume: 0.8,
    });

    const deviceId = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Spotify-soitin ei vastannut. Lataa sivu uudelleen.')), 20_000);
      player.addListener('ready', ({ device_id }) => {
        clearTimeout(timeout);
        // SDK voi yhdistyä uudelleen uudella laite-id:llä.
        if (instance) instance.rebind(device_id);
        else resolve(device_id);
      });
      player.addListener('initialization_error', ({ message }) => {
        clearTimeout(timeout);
        reject(new Error(`Selain ei tue Spotify-soitinta: ${message}`));
      });
      player.addListener('authentication_error', ({ message }) => hub.events.onError(`Spotify-kirjautuminen: ${message}`));
      player.addListener('account_error', () => hub.events.onError('Spotify Premium -tili vaaditaan kappaleiden soittoon.'));
      player.addListener('playback_error', ({ message }) => {
        // SDK valittaa tästä, kun taukoa tai hakua pyydetään ennen ensimmäistä kappaletta. Se ei ole todellinen virhe.
        if (!/no list was loaded/i.test(message)) hub.events.onError(`Soitto epäonnistui: ${message}`);
      });
      player.addListener('player_state_changed', (state) => {
        if (!state || !instance || instance.remote) return;
        instance.setPlaying(!state.paused);
        instance.setProgress({
          positionMs: state.position,
          durationMs: state.duration,
          playing: !state.paused,
          at: Date.now(),
        });
      });
      player.connect().then((ok) => {
        if (!ok) {
          clearTimeout(timeout);
          reject(new Error('Yhteys Spotify-soittimeen epäonnistui.'));
        }
      });
    });

    instance = new SpotifyPlayer(player, deviceId, hub, preference);
    return instance;
  }

  /** Ottaa soittimen käyttöön uudessa näkymässä ja kertoo sille soittimen nykytilan. */
  attach(events: PlayerEvents): void {
    this.hub.events = events;
    events.onOutputChange(this.hasTrack ? this.outputName : (this.preference?.name ?? BROWSER_PREFERENCE.name));
    events.onPlayingChange(this.playing);
    events.onProgressChange(this.progress);
  }

  private rebind(deviceId: string): void {
    if (deviceId === this.deviceId) return;
    if (this.outputId === this.deviceId) this.outputId = deviceId;
    this.deviceId = deviceId;
  }

  /** Selaimet sallivat äänen vasta käyttäjän klikkauksen jälkeen, joten tämä kutsutaan napin painalluksessa. */
  activate(): void {
    void this.player.activateElement();
  }

  async play(uri: string): Promise<void> {
    clearTimeout(this.testTimer);
    this.testTimer = undefined;
    let output = await this.findOutput();
    if (!output) {
      this.events.onError(
        `Soittolaitetta "${this.preference?.name}" ei löytynyt tai Spotify ei salli sen ohjausta, joten kappale soi selaimessa.`,
      );
      output = this.browserOutput();
    }
    try {
      await this.startOn(output, uri);
    } catch (e) {
      if (!isDeviceGone(e) || output.id === this.deviceId) throw e;
      this.events.onError(`Laite "${output.name}" ei vastannut, joten kappale soi selaimessa.`);
      await this.startOn(this.browserOutput(), uri);
    }
    this.hasTrack = true;
    if (this.remote) {
      this.setProgress({ positionMs: 0, durationMs: 0, playing: true, at: Date.now() });
      this.setPlaying(true);
    }
  }

  private async startOn(output: Output, uri: string): Promise<void> {
    this.useOutput(output);
    const start = () =>
      this.command('play', {}, { method: 'PUT', body: JSON.stringify({ uris: [uri], position_ms: 0 }) });
    // Tuore selainlaite ei välttämättä näy Spotifyn rajapinnassa heti, joten sille yritetään useammin.
    const retryDelays = output.id === this.deviceId ? [600, 1500] : [600];
    let failure: unknown;
    for (const delay of [0, ...retryDelays]) {
      if (delay) {
        // Laite pitää joskus ensin siirtää aktiiviseksi. Virheen kertoo seuraava soittoyritys.
        await this.transfer(output.id, false).catch(() => undefined);
        await sleep(delay);
      }
      try {
        return await start();
      } catch (e) {
        if (!isDeviceGone(e)) throw e;
        failure = e;
      }
    }
    throw failure;
  }

  /** Soittaa lyhyen testikappaleen valitulle laitteelle, jotta äänen toimivuuden voi tarkistaa ennen peliä. */
  async playTest(): Promise<void> {
    const tracks = builtinCandidates();
    let uri: string | undefined;
    for (let i = 0; i < TEST_SEARCH_ATTEMPTS && !uri; i++) {
      const pick = tracks[Math.floor(Math.random() * tracks.length)];
      uri = (await searchTrack(pick.title, pick.artist))?.uri;
    }
    if (!uri) throw new Error('Testikappaletta ei löytynyt Spotifysta.');
    await this.play(uri);
    this.testTimer = setTimeout(() => {
      this.testTimer = undefined;
      this.pause().catch(() => undefined);
    }, TEST_MS);
  }

  /** Vaihtaa soittolaitetta. Kesken kappaleen soitto siirretään heti uudelle laitteelle. */
  async setOutput(preference: DevicePreference | null): Promise<void> {
    this.preference = preference;
    if (!this.hasTrack) {
      this.events.onOutputChange(preference?.name ?? BROWSER_PREFERENCE.name);
      return;
    }
    const output = await this.findOutput();
    if (!output) throw new Error(`Soittolaitetta "${preference?.name}" ei löytynyt tai Spotify ei salli sen ohjausta. Käynnistä laite ja päivitä lista.`);
    // Automaattisessa tilassa kappale soi jo löydetyllä laitteella, joten siirtoa ei tarvita.
    if (output.id !== this.outputId && !this.following) await this.transfer(output.id, this.playing);
    this.useOutput(output);
  }

  /** Kaikki Spotifyn palauttamat laitteet tämä selain pois lukien. Rajoitettuja ei voi valita, mutta ne näytetään, jotta puuttuvan laitteen syy näkyy. */
  async listDevices(): Promise<SpotifyDevice[]> {
    const devices = await getDevices();
    return devices.filter((d) => d.id !== this.deviceId);
  }

  async pause(): Promise<void> {
    clearTimeout(this.testTimer);
    this.testTimer = undefined;
    if (!this.remote) return this.hasTrack ? this.player.pause() : undefined;
    if (!this.playing) return;
    await this.command('pause');
    this.setPlaying(false);
  }

  async togglePlay(): Promise<void> {
    if (!this.remote) return this.hasTrack ? this.player.togglePlay() : undefined;
    if (this.playing) await this.pause();
    else await this.resume();
  }

  async restart(): Promise<void> {
    if (!this.remote) {
      if (!this.hasTrack) return;
      await this.player.seek(0);
      return this.player.resume();
    }
    await this.command('seek', { position_ms: '0' });
    if (this.progress) this.setProgress({ ...this.progress, positionMs: 0, at: Date.now() });
    if (!this.playing) await this.resume();
  }

  async setVolume(volume: number): Promise<void> {
    if (!this.remote) return this.player.setVolume(volume);
    // Liukusäädin lähettää tiheästi arvoja, joten pyyntöjä yhdistetään rajoituksen välttämiseksi.
    clearTimeout(this.volumeTimer);
    this.volumeTimer = setTimeout(() => {
      this.command('volume', { volume_percent: String(Math.round(volume * 100)) }).catch(() => undefined);
    }, VOLUME_DEBOUNCE_MS);
  }

  disconnect(): void {
    this.stopPolling();
    clearTimeout(this.volumeTimer);
    // Etälaite jatkaisi muuten testikappaleen soittoa, kun näkymä on jo vaihtunut.
    if (this.testTimer && this.remote) this.command('pause').catch(() => undefined);
    clearTimeout(this.testTimer);
    this.player.disconnect();
  }

  private browserOutput(): Output {
    return { id: this.deviceId, name: BROWSER_PREFERENCE.name };
  }

  private get following(): boolean {
    return this.preference === null;
  }

  /** Palauttaa null, jos valittua laitetta ei löydy. */
  private async findOutput(): Promise<Output | null> {
    if (!this.preference) return this.followOutput();
    if (isBrowserPreference(this.preference)) return this.browserOutput();
    const device = findPreferredDevice(await getDevices(), this.preference);
    return device?.id ? { id: device.id, name: device.name } : null;
  }

  /** Soitto jatkuu laitteella, jolla musiikki soi nyt. Jos mikään ei soi, käytetään laitetta, jolla peli soitti viimeksi (ensin selainta). */
  private async followOutput(): Promise<Output> {
    try {
      const state = await getPlaybackState();
      const device = state?.device;
      if (state?.is_playing && device?.id && !this.isStaleBrowser(device)) {
        if (!device.is_restricted) return { id: device.id, name: device.name };
        this.events.onError(
          `Laitteella "${device.name}" soi musiikkia, mutta Spotify ei salli sen ohjausta. Kappale soi laitteella ${this.outputName}.`,
        );
      }
    } catch {
      // Jatketaan viimeksi käytetyllä laitteella, jos soiton tilaa ei saatu.
    }
    return { id: this.outputId, name: this.outputName };
  }

  /** Aiemman sivun tai testin selainsoitin voi näkyä Spotifyn soittotilassa vielä sulkeutumisen jälkeen, mutta sille ei voi enää soittaa. */
  private isStaleBrowser(device: SpotifyDevice): boolean {
    return device.name === SDK_DEVICE_NAME && device.id !== this.deviceId;
  }

  private useOutput(output: Output): void {
    this.outputId = output.id;
    this.outputName = output.name;
    this.remote = output.id !== this.deviceId;
    this.events.onOutputChange(output.name);
    // Automaattisessa tilassa tilaa seurataan myös selaimessa, jotta soiton siirto toiselle laitteelle huomataan.
    if (this.remote || this.following) this.startPolling();
    else this.stopPolling();
  }

  private transfer(id: string, play: boolean): Promise<void> {
    return spotifyFetch('/me/player', { method: 'PUT', body: JSON.stringify({ device_ids: [id], play }) });
  }

  /** Komennot osoitetaan aina nimenomaan soittolaitteelle, jotta ne eivät päädy Spotifyn tällä hetkellä aktiiviselle laitteelle. */
  private command(path: string, params: Record<string, string> = {}, init: RequestInit = { method: 'PUT' }): Promise<void> {
    const query = new URLSearchParams({ ...params, device_id: this.outputId });
    return spotifyFetch(`/me/player/${path}?${query}`, init);
  }

  private setPlaying(playing: boolean): void {
    this.playing = playing;
    this.events.onPlayingChange(playing);
    const progress = this.progress;
    if (progress && progress.playing !== playing) {
      const now = Date.now();
      this.setProgress({ ...progress, positionMs: progressAt(progress, now), playing, at: now });
    }
  }

  private setProgress(progress: Progress | null): void {
    this.progress = progress;
    this.events.onProgressChange(progress);
  }

  private async resume(): Promise<void> {
    await this.command('play');
    this.setPlaying(true);
  }

  private startPolling(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => void this.syncState(), POLL_MS);
  }

  private stopPolling(): void {
    clearInterval(this.pollTimer);
    this.pollTimer = undefined;
  }

  /** SDK ei raportoi toisen laitteen soittoa, joten tila luetaan Web API:sta. */
  private async syncState(): Promise<void> {
    if (!this.hasTrack) return;
    try {
      const state = await getPlaybackState();
      const device = state?.device;
      if (!state || !device) return;
      // Käyttäjä siirsi soiton Spotifyssa toiselle laitteelle, joten peli seuraa perässä.
      if (
        this.following &&
        state.is_playing &&
        device.id &&
        device.id !== this.outputId &&
        !device.is_restricted &&
        !this.isStaleBrowser(device)
      ) {
        this.useOutput({ id: device.id, name: device.name });
      }
      if (this.remote && state.is_playing !== this.playing) this.setPlaying(state.is_playing);
      if (this.remote && device.id === this.outputId && state.item) {
        this.setProgress({
          positionMs: state.progress_ms ?? 0,
          durationMs: state.item.duration_ms,
          playing: state.is_playing,
          at: Date.now(),
        });
      }
    } catch {
      // Seuraava kysely korjaa tilan.
    }
  }
}
