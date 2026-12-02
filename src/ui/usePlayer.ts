import { useCallback, useEffect, useRef, useState } from 'react';
import { loadOutputDevice, saveOutputDevice } from '../session';
import type { DevicePreference, SpotifyDevice } from '../spotify/api';
import { SpotifyPlayer, type PlayerEvents, type Progress } from '../spotify/player';

export type PlayerStatus = 'off' | 'connecting' | 'ready' | 'error';

export interface OutputControl {
  devices: SpotifyDevice[];
  preference: DevicePreference | null;
  /** Laite, jolla kappale soi tai soi viimeksi. */
  name: string | null;
  refresh: () => void;
  select: (preference: DevicePreference | null) => void;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

const CLOSE_DELAY_MS = 5000;

interface SharedPlayer {
  player: Promise<SpotifyPlayer>;
  users: number;
  closeTimer?: ReturnType<typeof setTimeout>;
}

let shared: SharedPlayer | null = null;

/**
 * Sama Spotify-soitin palvelee etusivua ja peliä. Jos edellinen soitin suljettaisiin ja uusi luotaisiin heti perään,
 * uusi selainlaite ei ehtisi rekisteröityä Spotifyssa ja ensimmäinen soitto epäonnistuisi ("Device not found").
 * Soitin suljetaan vasta, kun sitä ei ole käytetty hetkeen.
 */
function acquirePlayer(events: PlayerEvents): { player: Promise<SpotifyPlayer>; release: () => void } {
  let lease = shared;
  let player: Promise<SpotifyPlayer>;
  if (lease) {
    clearTimeout(lease.closeTimer);
    lease.closeTimer = undefined;
    lease.users++;
    player = lease.player.then((p) => {
      p.attach(events);
      return p;
    });
  } else {
    const created = SpotifyPlayer.create(events, loadOutputDevice());
    const fresh: SharedPlayer = { player: created, users: 1 };
    lease = fresh;
    shared = fresh;
    created.catch(() => {
      if (shared === fresh) shared = null;
    });
    player = created;
  }

  const held = lease;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    held.users--;
    if (held.users > 0) return;
    held.closeTimer = setTimeout(() => {
      if (shared === held) shared = null;
      held.player.then((p) => p.disconnect(), () => undefined);
    }, CLOSE_DELAY_MS);
  };
  return { player, release };
}

/** Ottaa käyttöön Spotify-soittimen (selain Spotify-laitteena), kun `enabled` on tosi, ja vapauttaa sen, kun näkymä poistuu. */
export function useSpotifyPlayer(enabled: boolean, onNotice: (message: string) => void) {
  const [player, setPlayer] = useState<SpotifyPlayer | null>(null);
  const [status, setStatus] = useState<PlayerStatus>(enabled ? 'connecting' : 'off');
  const [playing, setPlaying] = useState(false);
  const [outputName, setOutputName] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const notice = useRef(onNotice);
  useEffect(() => {
    notice.current = onNotice;
  });

  useEffect(() => {
    if (!enabled) {
      setPlayer(null);
      setStatus('off');
      setPlaying(false);
      setProgress(null);
      return;
    }
    setStatus('connecting');
    let cancelled = false;
    const lease = acquirePlayer({
      onPlayingChange: setPlaying,
      onError: (m) => notice.current(m),
      onOutputChange: setOutputName,
      onProgressChange: setProgress,
    });
    lease.player
      .then((p) => {
        if (cancelled) return;
        setPlayer(p);
        setStatus('ready');
      })
      .catch((e) => {
        if (cancelled) return;
        setStatus('error');
        notice.current(errorMessage(e));
      });
    return () => {
      cancelled = true;
      lease.release();
    };
  }, [enabled]);

  return { player, status, playing, outputName, progress };
}

/** Soittolaitteiden lista ja käyttäjän valinta. Valinta tallentuu, ja sitä käytetään sekä etusivulla että pelissä. */
export function useOutputControl(
  player: SpotifyPlayer | null,
  name: string | null,
  onNotice: (message: string) => void,
): OutputControl {
  const [devices, setDevices] = useState<SpotifyDevice[]>([]);
  const [preference, setPreference] = useState<DevicePreference | null>(loadOutputDevice);

  const refresh = useCallback(() => {
    player?.listDevices().then(setDevices).catch((e) => onNotice(errorMessage(e)));
  }, [player, onNotice]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const select = useCallback(
    (next: DevicePreference | null) => {
      saveOutputDevice(next);
      setPreference(next);
      player?.setOutput(next).catch((e) => onNotice(errorMessage(e)));
    },
    [player, onNotice],
  );

  return { devices, preference, name, refresh, select };
}
