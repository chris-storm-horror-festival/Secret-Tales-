import { useEffect, useRef, useState } from "react";
import { gameAsset } from "@/game/assets";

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

const chapters: Array<{ id: MapId; label: string; subtitle: string }> = [
  { id: "bergheim", label: "KAPITEL 1 — MARIUS", subtitle: "BERGHEIM" },
  { id: "katzenelnbogen", label: "KAPITEL 2 — KIKO", subtitle: "KATZENELNBOGEN" },
];

export default function MapSelection({
  selectedMap,
  onSelect,
  onStart,
  onBack,
  error,
  controllerManagedByEngine,
  padOn,
}: MapSelectionProps) {
  const [gamepadDetected, setGamepadDetected] = useState(false);
  const detectedRef = useRef(false);
  const actionsRef = useRef({ onSelect, onStart, onBack, selectedMap });
  actionsRef.current = { onSelect, onStart, onBack, selectedMap };

  useEffect(() => {
    if (controllerManagedByEngine) return;
    let raf = 0;
    let alive = true;
    let previous = { up: false, down: false, left: false, right: false, a: false, b: false };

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
      if (detectedRef.current !== detected) {
        detectedRef.current = detected;
        setGamepadDetected(detected);
      }

      if (pad) {
        const pressed = (index: number) => {
          const button = pad?.buttons[index];
          return Boolean(button?.pressed) || (button?.value ?? 0) > 0.55;
        };
        const axis = (index: number) => pad?.axes[index] ?? 0;
        const next = {
          up: pressed(12) || axis(1) < -0.6,
          down: pressed(13) || axis(1) > 0.6,
          left: pressed(14) || axis(0) < -0.6,
          right: pressed(15) || axis(0) > 0.6,
          a: pressed(0),
          b: pressed(1),
        };
        if ((next.up && !previous.up) || (next.left && !previous.left)) {
          actionsRef.current.onSelect("bergheim");
        } else if ((next.down && !previous.down) || (next.right && !previous.right)) {
          actionsRef.current.onSelect("katzenelnbogen");
        }
        if (next.a && !previous.a) actionsRef.current.onStart();
        if (next.b && !previous.b) actionsRef.current.onBack();
        previous = next;
      } else {
        previous = { up: false, down: false, left: false, right: false, a: false, b: false };
      }
      raf = window.requestAnimationFrame(tick);
    };

    const onConnected = () => {
      detectedRef.current = true;
      setGamepadDetected(true);
    };
    const onDisconnected = () => {
      detectedRef.current = false;
      setGamepadDetected(false);
      previous = { up: false, down: false, left: false, right: false, a: false, b: false };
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
      if (event.code === "ArrowLeft" || event.code === "ArrowUp") {
        event.preventDefault();
        actionsRef.current.onSelect("bergheim");
      } else if (event.code === "ArrowRight" || event.code === "ArrowDown") {
        event.preventDefault();
        actionsRef.current.onSelect("katzenelnbogen");
      } else if (event.code === "Enter" || event.code === "Space") {
        event.preventDefault();
        actionsRef.current.onStart();
      } else if (event.code === "Escape") {
        event.preventDefault();
        actionsRef.current.onBack();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <section className="ps1-menu-screen absolute inset-0 z-50 overflow-hidden bg-[#050505] text-[#d8c8b7]" aria-labelledby="chapter-select-title">
      <img
        src={gameAsset("/images/background-secret-tales.webp?v=3")}
        alt=""
        aria-hidden="true"
        className="ps1-menu-background"
      />
      <div className="ps1-menu-vignette pointer-events-none absolute inset-0" />
      <div className="ps1-menu-scanlines pointer-events-none absolute inset-0" />

      <button
        type="button"
        onClick={onBack}
        className="ps1-back-link absolute left-5 top-5 z-10 px-2 py-1 font-serif text-xs uppercase tracking-[0.16em] sm:left-8 sm:top-8"
      >
        ← ZURÜCK
      </button>

      <header className="absolute left-0 right-0 top-[10%] z-10 text-center">
        <p className="font-display text-[10px] tracking-[0.55em] text-[#b7aa96]">SECRET</p>
        <p className="mt-1 font-display text-4xl font-black tracking-[0.16em] text-[#ff3b2f] [text-shadow:4px_4px_0_#4a0000] sm:text-5xl">
          TALES
        </p>
      </header>

      <main className="absolute inset-x-0 top-[29%] z-10 flex flex-col items-center px-4 text-center">
        <h1 id="chapter-select-title" className="mb-7 font-serif text-lg uppercase tracking-[0.2em] text-[#e2d3c5] [text-shadow:0_2px_4px_#000] sm:mb-9 sm:text-xl">
          KAPITEL AUSWAHL
        </h1>

        <nav className="flex w-[min(92vw,520px)] flex-col items-center gap-3" aria-label="Kapitel auswählen">
          {chapters.map((chapter) => {
            const active = selectedMap === chapter.id;
            return (
              <button
                key={chapter.id}
                type="button"
                aria-pressed={active}
                onMouseEnter={() => onSelect(chapter.id)}
                onFocus={() => onSelect(chapter.id)}
                onClick={() => onSelect(chapter.id)}
                className={`ps1-chapter-choice w-full border-0 bg-transparent px-3 py-2 text-center font-serif text-[18px] uppercase tracking-[0.12em] transition sm:text-[22px] ${active ? "is-selected" : ""}`}
              >
                <span className="block">{active ? "› " : ""}{chapter.label}</span>
                <span className="mt-1 block text-[9px] tracking-[0.24em] text-[#a99482] sm:text-[10px]">{chapter.subtitle}</span>
                {active ? <span className="mx-auto mt-2 block h-0.5 w-3/4 bg-gradient-to-r from-transparent via-[#ff7b32] to-transparent shadow-[0_0_9px_2px_rgba(255,77,22,.55)]" /> : null}
              </button>
            );
          })}
        </nav>

        <button type="button" onClick={onStart} className="ps1-menu-action mt-7 px-7 py-2 font-serif text-xs uppercase tracking-[0.18em] sm:mt-9">
          KAPITEL STARTEN
        </button>
        {error ? <p className="mt-4 max-w-[90vw] font-serif text-[11px] tracking-wide text-[#ff9b80]" role="alert">{error}</p> : null}
      </main>

      <p className="ps1-hud-text absolute bottom-[max(18px,env(safe-area-inset-bottom))] left-0 right-0 z-10 px-3 text-center font-serif text-[10px] tracking-[0.1em] text-[#dac5b2]/70">
        {padOn || gamepadDetected
          ? "GAMEPAD ERKANNT · STICK / D-PAD · A START · B ZURÜCK"
          : "↑ / ↓ KAPITEL WÄHLEN · ENTER START · ESC ZURÜCK"}
      </p>
    </section>
  );
}
