import { useEffect, useRef } from "react";
import { ArrowLeft, ArrowRight, MapPin } from "lucide-react";
import { gameAsset } from "@/game/assets";
import "./map-selection.css";

export type MapId = "bergheim" | "katzenelnbogen";

type MapSelectionProps = {
  selectedMap: MapId;
  onSelect: (mapId: MapId) => void;
  onStart: () => void;
  onBack: () => void;
  error?: string | null;
};

const maps: Array<{
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  status: string;
  image?: string;
}> = [
  {
    id: "bergheim",
    name: "Bergheim",
    subtitle: "HAUPTSPIEL · DEUTSCHLAND",
    description: "Ein verschneites Dorf. Verlassene Wege. Etwas ist nicht, was es scheint.",
    status: "VERFÜGBAR",
    image: gameAsset("/images/bergheim-map.jpg"),
  },
  {
    id: "katzenelnbogen",
    name: "Katzenelnbogen",
    subtitle: "DLC · TESTGEBIET",
    description: "Ein neuer Ort wartet in der Dunkelheit. Erkunde das Testgebiet.",
    status: "DLC TESTKARTE",
  },
];

export default function MapSelection({ selectedMap, onSelect, onStart, onBack, error }: MapSelectionProps) {
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selected = maps.find((map) => map.id === selectedMap) ?? maps[0];

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
        event.preventDefault();
        const next = selectedMap === "bergheim" ? "katzenelnbogen" : "bergheim";
        onSelect(next);
        cardRefs.current[next === "bergheim" ? 0 : 1]?.focus();
      } else if (event.code === "Enter" && target === document.body) {
        event.preventDefault();
        onStart();
      } else if (event.code === "Escape") {
        event.preventDefault();
        onBack();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onBack, onSelect, onStart, selectedMap]);

  return (
    <section className="map-select" aria-labelledby="map-select-title">
      <div
        className="map-select__backdrop"
        style={{
          backgroundImage: `linear-gradient(90deg, rgba(11, 10, 9, .93), rgba(14, 13, 11, .83) 44%, rgba(10, 9, 8, .94)), url("${gameAsset("/images/background-secret-tales.webp?v=2")}")`,
        }}
        aria-hidden="true"
      />
      <div className="map-select__scanlines" aria-hidden="true" />

      <div className="map-select__shell">
        <header className="map-select__header">
          <button className="map-select__back" type="button" onClick={onBack}>
            <ArrowLeft size={17} strokeWidth={1.8} aria-hidden="true" />
            <span>ZURÜCK</span>
          </button>
          <div className="map-select__brand">
            <span className="map-select__brand-kicker">SECRET</span>
            <span className="map-select__brand-title">TALES</span>
          </div>
          <span className="map-select__chapter">KAPITEL 01 <i aria-hidden="true" /></span>
        </header>

        <main className="map-select__main">
          <div className="map-select__intro">
            <p className="map-select__eyebrow"><span /> EINSATZGEBIET WÄHLEN</p>
            <h1 id="map-select-title">Wohin führt<br className="map-select__mobile-break" /> die Nacht?</h1>
            <p className="map-select__hint">WÄHLE DEINEN ORT, UM FORTZUFAHREN</p>
          </div>

          <div className="map-select__cards" role="group" aria-label="Karte auswählen">
            {maps.map((map, index) => {
              const isSelected = selectedMap === map.id;
              return (
                <button
                  key={map.id}
                  ref={(node) => { cardRefs.current[index] = node; }}
                  type="button"
                  className={`map-card${isSelected ? " is-selected" : ""}${map.id === "katzenelnbogen" ? " map-card--dlc" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => onSelect(map.id)}
                >
                  <span className="map-card__image-wrap">
                    {map.image ? (
                      <img className="map-card__image" src={map.image} alt={`Handgezeichnete Karte von ${map.name}`} />
                    ) : (
                      <span className="map-card__unmapped" aria-hidden="true">
                        <span className="map-card__contour map-card__contour--one" />
                        <span className="map-card__contour map-card__contour--two" />
                        <span className="map-card__crosshair">+</span>
                        <span className="map-card__coordinates">50°16′ N&nbsp; · &nbsp;7°58′ O</span>
                      </span>
                    )}
                    <span className="map-card__image-shade" />
                    <span className="map-card__number">0{index + 1}</span>
                    <span className="map-card__pin"><MapPin size={15} aria-hidden="true" /> {map.status}</span>
                    <span className="map-card__selected-mark" aria-hidden="true">AUSGEWÄHLT</span>
                  </span>
                  <span className="map-card__body">
                    <span className="map-card__meta">{map.subtitle}</span>
                    <span className="map-card__name">{map.name}</span>
                    <span className="map-card__description">{map.description}</span>
                    <span className="map-card__choose">
                      {isSelected ? "EINSATZGEBIET GEWÄHLT" : "EINSATZGEBIET WÄHLEN"}
                      <span aria-hidden="true">{isSelected ? "—" : "→"}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="map-select__footer">
            <div className="map-select__selected-note" aria-live="polite">
              <span className="map-select__signal" />
              <span>AKTUELLE KARTE <strong>{selected.name.toUpperCase()}</strong></span>
            </div>
            <div className="map-select__actions">
              <button className="map-select__start" type="button" onClick={onStart}>
                <span>SPIEL STARTEN</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
          {error ? <p className="map-select__error" role="alert">{error}</p> : null}
        </main>

        <footer className="map-select__bottom">
          <span>SECRET TALES · DEUTSCHLAND</span>
          <span className="map-select__controls"><kbd>←</kbd><kbd>→</kbd> OR TAB TO SELECT <b>·</b> ENTER TO START</span>
          <span>WINTER ’98</span>
        </footer>
      </div>
    </section>
  );
}
