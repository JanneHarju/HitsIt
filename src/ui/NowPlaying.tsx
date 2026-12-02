import { useEffect, useState } from 'react';
import { progressAt, type Progress } from '../spotify/player';
import { DevicePicker } from './DevicePicker';
import type { OutputControl, PlayerStatus } from './usePlayer';

interface Props {
  status: PlayerStatus;
  playing: boolean;
  progress: Progress | null;
  output: OutputControl;
  onToggle: () => void;
  onRestart: () => void;
  onVolume: (volume: number) => void;
}

const formatTime = (ms: number) => {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

/** Kappaleen etenemispalkki ja ajat. Se on vain näyttö, eikä sitä voi kelata. */
function ProgressBar({ progress }: { progress: Progress }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!progress.playing) return;
    let frame = requestAnimationFrame(function tick() {
      setNow(Date.now());
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [progress]);

  const position = progressAt(progress, now);
  const ratio = progress.durationMs > 0 ? position / progress.durationMs : 0;
  return (
    <div className="np-progress-wrap">
      <div
        className="np-progress"
        role="progressbar"
        aria-label="Kappaleen eteneminen"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratio * 100)}
      >
        <div className="np-progress-fill" style={{ width: `${ratio * 100}%` }} />
      </div>
      <div className="np-times">
        <span>{formatTime(position)}</span>
        <span>{progress.durationMs > 0 ? formatTime(progress.durationMs) : '–:––'}</span>
      </div>
    </div>
  );
}

/** Kappaleen tietoja ei näytetä: vain soiton tila ja hallintanapit. */
export function NowPlaying({ status, playing, progress, output, onToggle, onRestart, onVolume }: Props) {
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
        {status === 'ready' && progress && <ProgressBar progress={progress} />}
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
