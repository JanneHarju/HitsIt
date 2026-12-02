import { DevicePicker } from './DevicePicker';
import type { OutputControl, PlayerStatus } from './usePlayer';

interface Props {
  status: PlayerStatus;
  playing: boolean;
  output: OutputControl;
  onToggle: () => void;
  onRestart: () => void;
  onVolume: (volume: number) => void;
}

/** Kappaleen tietoja ei näytetä: vain soiton tila ja hallintanapit. */
export function NowPlaying({ status, playing, output, onToggle, onRestart, onVolume }: Props) {
  const label =
    status === 'off'
      ? 'Testitila – ääntä ei soi'
      : status === 'connecting'
        ? 'Yhdistetään Spotify-soittimeen…'
        : status === 'error'
          ? 'Soitin ei ole käytettävissä'
          : playing
            ? `Kappale soi${output.name ? `: ${output.name}` : ''}`
            : 'Tauolla';

  return (
    <div className="now-playing">
      <div className={`mystery${playing ? ' playing' : ''}`} aria-hidden>
        <div className="eq">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <span className="question">?</span>
      </div>
      <div className="np-side">
        <span className="np-label">{label}</span>
        {status === 'ready' && (
          <div className="np-controls">
            <button type="button" className="icon-btn" onClick={onToggle} title="Tauko / jatka">
              {playing ? '⏸' : '▶'}
            </button>
            <button type="button" className="icon-btn" onClick={onRestart} title="Soita alusta">
              ↺
            </button>
            <input
              type="range"
              min={0}
              max={100}
              defaultValue={80}
              aria-label="Äänenvoimakkuus"
              onChange={(e) => onVolume(Number(e.target.value) / 100)}
            />
          </div>
        )}
        {status === 'ready' && (
          <div className="np-controls">
            <DevicePicker output={output} />
          </div>
        )}
      </div>
    </div>
  );
}
