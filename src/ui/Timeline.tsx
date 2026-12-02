import { Fragment, type CSSProperties } from 'react';
import type { Card } from '../game/types';
import { cardHue } from './colors';

export interface SlotMarker {
  label: string;
  color: string;
}

interface Props {
  cards: Card[];
  /** Kun annettu, slotit ovat klikattavia. */
  onSelect?: (slot: number) => void;
  selectedSlot?: number | null;
  disabledSlots?: number[];
  markers?: Record<number, SlotMarker[]>;
  /** Slotit, joihin kortti oikeasti kuuluu (paljastuksessa). */
  correctRange?: [number, number];
}

export function CardFace({ card, small }: { card: Card; small?: boolean }) {
  const style = { '--hue': cardHue(card.year) } as CSSProperties;
  return (
    <div className={`card${small ? ' small' : ''}`} style={style}>
      <div className="card-year">{card.year}</div>
      <div className="card-title">{card.title}</div>
      <div className="card-artist">{card.artist}</div>
    </div>
  );
}

export function Timeline({ cards, onSelect, selectedSlot, disabledSlots = [], markers = {}, correctRange }: Props) {
  const slot = (index: number) => {
    const slotMarkers = markers[index] ?? [];
    const correct = correctRange && index >= correctRange[0] && index <= correctRange[1];
    const classes = ['slot'];
    if (onSelect) classes.push('interactive');
    if (selectedSlot === index) classes.push('selected');
    if (correct) classes.push('correct');
    const content = (
      <>
        <span className="slot-plus">{correct ? '✓' : '+'}</span>
        {slotMarkers.map((m) => (
          <span key={m.label} className="slot-marker" style={{ background: m.color }}>
            {m.label}
          </span>
        ))}
      </>
    );

    if (!onSelect) return <div className={classes.join(' ')}>{content}</div>;
    const disabled = disabledSlots.includes(index);
    return (
      <button
        type="button"
        className={classes.join(' ')}
        disabled={disabled}
        aria-label={`Aseta kortti paikkaan ${index + 1}`}
        aria-pressed={selectedSlot === index}
        onClick={() => onSelect(index)}
      >
        {content}
      </button>
    );
  };

  return (
    <div className="timeline">
      {cards.map((card, i) => (
        <Fragment key={card.key + i}>
          {slot(i)}
          <CardFace card={card} />
        </Fragment>
      ))}
      {slot(cards.length)}
    </div>
  );
}
