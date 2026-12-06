import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import type { Card } from "../game/types";
import { cardHue } from "./colors";

export interface SlotMarker {
  label: string;
  color: string;
}

interface Props {
  cards: Card[];
  /** When provided, slots are clickable. */
  onSelect?: (slot: number) => void;
  selectedSlot?: number | null;
  disabledSlots?: number[];
  markers?: Record<number, SlotMarker[]>;
  /** Slots where the card actually belongs (during reveal). */
  correctRange?: [number, number];
}

export function CardFace({
  card,
  small,
  style: extra,
}: {
  card: Card;
  small?: boolean;
  style?: CSSProperties;
}) {
  const style = { "--hue": cardHue(card.year), ...extra } as CSSProperties;
  return (
    <div className={`card${small ? " small" : ""}`} style={style}>
      <div className="card-year">{card.year}</div>
      <div className="card-title">{card.title}</div>
      <div className="card-artist">{card.artist}</div>
    </div>
  );
}

// Dimensions match the .card / .slot / .timeline values in styles.css.
const CARD_W = 158;
const SLOT_W = 46;
const GAP = 6;
const CROWDED_SLOT_W = 22;
const MAX_OVERLAP = CARD_W - 60;
const FAN_PAD = 48;
const MAX_STEP_DEG = 7;
const TOTAL_SPREAD_DEG = 45;
const DROOP_PX = 1.3;

/** Fan tilt and curve; position is 0 at the center of the timeline. */
function fanStyle(position: number, count: number): CSSProperties {
  const step = Math.min(MAX_STEP_DEG, TOTAL_SPREAD_DEG / Math.max(1, count - 1));
  return {
    "--rot": `${(position * step).toFixed(2)}deg`,
    "--dy": `${(position * position * DROOP_PX).toFixed(1)}px`,
  } as CSSProperties;
}

/** How many pixels cards overlap so they fit on a single row (0 = fit as-is). */
function overlapFor(count: number, width: number): number {
  if (count < 2 || width <= 0) return 0;
  const natural = count * CARD_W + (count + 1) * SLOT_W + 2 * count * GAP;
  if (natural <= width) return 0;
  const needed = (count * CARD_W + CROWDED_SLOT_W - (width - 2 * FAN_PAD)) / (count - 1);
  return Math.min(MAX_OVERLAP, Math.max(1, Math.ceil(needed)));
}

/** On narrow screens the timeline is vertical: oldest card at the top. Breakpoint matches the mobile media query in styles.css. */
const VERTICAL_QUERY = "(max-width: 700px)";

function useVertical(): boolean {
  const [vertical, setVertical] = useState(() => window.matchMedia(VERTICAL_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(VERTICAL_QUERY);
    const update = () => setVertical(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return vertical;
}

export function Timeline({
  cards,
  onSelect,
  selectedSlot,
  disabledSlots = [],
  markers = {},
  correctRange,
}: Props) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [fanOverlap, setOverlap] = useState(0);
  const vertical = useVertical();
  const overlap = vertical ? 0 : fanOverlap;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setOverlap(overlapFor(cards.length, el.clientWidth));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [cards.length]);

  const slot = (index: number) => {
    const slotMarkers = markers[index] ?? [];
    const correct = correctRange && index >= correctRange[0] && index <= correctRange[1];
    const style = overlap > 0 ? fanStyle(index - cards.length / 2, cards.length) : undefined;
    const classes = ["slot"];
    if (onSelect) classes.push("interactive");
    if (selectedSlot === index) classes.push("selected");
    if (correct) classes.push("correct");
    const direction =
      vertical && cards.length > 0
        ? index === 0
          ? t("timeline.older")
          : index === cards.length
            ? t("timeline.newer")
            : null
        : null;
    const content = (
      <>
        <span className="slot-plus">{correct ? "✓" : "+"}</span>
        {direction && (
          <span className="slot-dir" aria-hidden="true">
            {direction}
          </span>
        )}
        {slotMarkers.map((m) => (
          <span key={m.label} className="slot-marker" style={{ background: m.color }}>
            {m.label}
          </span>
        ))}
      </>
    );

    if (!onSelect)
      return (
        <div className={classes.join(" ")} style={style}>
          {content}
        </div>
      );
    const disabled = disabledSlots.includes(index);
    return (
      <button
        type="button"
        className={classes.join(" ")}
        style={style}
        disabled={disabled}
        aria-label={t("timeline.place", { n: index + 1 })}
        aria-pressed={selectedSlot === index}
        onClick={() => onSelect(index)}
      >
        {content}
      </button>
    );
  };

  return (
    <div
      ref={ref}
      className={`timeline${vertical ? " vertical" : overlap > 0 ? " crowded" : ""}`}
      style={{ "--overlap": `${overlap}px` } as CSSProperties}
    >
      {cards.map((card, i) => (
        <Fragment key={card.key + i}>
          {slot(i)}
          <CardFace
            card={card}
            style={overlap > 0 ? fanStyle(i - (cards.length - 1) / 2, cards.length) : undefined}
          />
        </Fragment>
      ))}
      {slot(cards.length)}
    </div>
  );
}
