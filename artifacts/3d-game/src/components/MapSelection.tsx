import { useEffect, useRef, useState } from "react";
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
  controllerManagedByEngine: boolean;
  padOn: boolean;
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

export default function MapSelection({ selectedMap, onSelect, onStart, onBack, error, controllerManagedByEngine, padOn }: MapSelectionProps) {
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const actionsRef = useRef({ onSelect, onStart, onBack });
  actionsRef.current = { onSelect, onStart, onBack };
  const [gamepadDetected, setGamepadDetected] = useState(false);
  const gamepadDetectedRef = useRef(false);
  const selected = maps.find((map) => map.id === selectedMap) ?? maps[0];

  useEffect(() => {
    if (controllerManagedByEngine) return;
    let raf = 0;
    let alive = true;
    let previous = { left: false, right: false, up: false, down: false, a: false, b: false };

    const tick = () => {
      if (!alive) return;
      let pad: Gamepad | null = null;
      try {
        const pads = navigator.getGamepads?.();
        const connected = pads ? Array.from(pads).filter((item): item is Gamepad => Boolean(item?.connected)) : [];
        pad =
          connected.find((item) => /xbox|xinput|045e|microsoft/i.test(item.id)) ??
          connected.find((item) => item.mapping === "standard") ??
          connected[0] ??
          null;
      } catch {
        pad = null;
      }

      const detected = Boolean(pad);
      if (gamepadDetectedRef.current !== detected) {
        gamepadDetectedRef.current = detected;
        setGamepadDetected(detected);
      }

      if (pad) {
        const pressed = (index: number) => {
          const button = pad?.buttons[index];
          return Boolean(button?.pressed) || (button?.value ?? 0) > 0.55;
        };
        const axis = (index: number) => pad?.axes[index] ?? 0;
        const next = {
          left: pressed(14) || axis(0) < -0.6,
          right: pressed(15) || axis(0) > 0.6,
          up: pressed(12) || axis(1) < -0.6,
          down: pressed(13) || axis(1) > 0.6,
          a: pressed(0),
          b: pressed(1),
        };
        if ((next.left && !previous.left) || (next.up && !previous.up)) actionsRef.current.onSelect("bergheim");
        else if ((next.right && !previous.right) || (next.down && !previous.down)) actionsRef.current.onSelect("katzenelnbogen");
        if (next.a && !previous.a) actionsRef.current.onStart();
        if (next.b && !previous.b) actionsRef.current.onBack();
        previous = next;
      } else {
        previous = { left: false, right: false, up: false, down: false, a: false, b: false };
      }
      raf = window.requestAnimationFrame(tick);
    };

    const onConnected = () => {
      if (!gamepadDetectedRef.current) {
        gamepadDetectedRef.current = true;
        setGamepadDetected(true);
      }
    };
    const onDisconnected = () => {
      previous = { left: false, right: false, up: false, down: false, a: false, b: false };
      gamepadDetectedRef.current = false;
      setGamepadDetected(false);
    };
    window.addEventListener("gamepadconnected", onConnected);
    window.addEventListener("gamepaddisconnected", onDisconnected);
    raf = window.requestAnimationFrame(tick);
    return () => {
      alive = false;
      window.cancelAnimationFrame(raf);
      window.removeEventListener("gamepadconnected", onConnected);
      window.removeEventListener("gamepaddisconnected", onDisconnected);
    };
  }, [controllerManagedByEngine]);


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
          <span className="map-select__controls">{padOn || gamepadDetected ? "GAMEPAD ERKANNT · STICK / D-PAD · A START · B ZURÜCK" : <><kbd>←</kbd><kbd>→</kbd> ODER TAB <b>·</b> ENTER START</>}</span>
          <span>WINTER ’98</span>
        </footer>
      </div>
    </section>
  );
}
