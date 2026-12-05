import { useEffect, useRef, useState } from "react";
import { gameAsset } from "@/game/assets";
import type { MapId } from "@/components/MapSelection";

const choices: Array<{ id: MapId; title: string; subtitle: string }> = [
  { id: "epilog", title: "EPILOG", subtitle: "DIE NEUE TESTKARTE" },
  { id: "katzenelnbogen", title: "KAPITEL 1", subtitle: "KATZENELNBOGEN" },
];

export default function ChapterSelection({
  selectedMap,
  onSelect,
  onConfirm,
  onBack,
  padOn,
  error,
}: {
  selectedMap: MapId;
  onSelect: (map: MapId) => void;
  onConfirm: () => void;
  onBack: () => void;
  padOn: boolean;
  error?: string | null;
}) {
  const [gamepadDetected, setGamepadDetected] = useState(false);
  const detectedRef = useRef(false);
  const actionsRef = useRef({ onSelect, onConfirm, onBack, selectedMap });
  actionsRef.current = { onSelect, onConfirm, onBack, selectedMap };

  useEffect(() => {
    let raf = 0;
    let alive = true;
    let previous = { up: false, down: false, left: false, right: false, a: false, b: false };
    const order: MapId[] = ["epilog", "katzenelnbogen"];
    const tick = () => {
      if (!alive) return;
      let pad: Gamepad | null = null;
      try {
        const pads = navigator.getGamepads?.();
        const connected = pads ? Array.from(pads).filter((item): item is Gamepad => Boolean(item?.connected)) : [];
        pad = connected.find((item) => /xbox|xinput|045e|microsoft/i.test(item.id)) ??
          connected.find((item) => item.mapping === "standard") ?? connected[0] ?? null;
      } catch { pad = null; }
      const detected = Boolean(pad);
      if (detectedRef.current !== detected) {
        detectedRef.current = detected;
        setGamepadDetected(detected);
      }
      if (pad) {
        const pressed = (index: number) => Boolean(pad?.buttons[index]?.pressed) || (pad?.buttons[index]?.value ?? 0) > 0.55;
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
          const index = order.indexOf(actionsRef.current.selectedMap);
          actionsRef.current.onSelect(order[Math.max(0, index - 1)]);
        } else if ((next.down && !previous.down) || (next.right && !previous.right)) {
          const index = order.indexOf(actionsRef.current.selectedMap);
          actionsRef.current.onSelect(order[Math.min(order.length - 1, index + 1)]);
        }
        if (next.a && !previous.a) actionsRef.current.onConfirm();
        if (next.b && !previous.b) actionsRef.current.onBack();
        previous = next;
      } else {
        previous = { up: false, down: false, left: false, right: false, a: false, b: false };
      }
      raf = window.requestAnimationFrame(tick);
    };
    const onConnected = () => { detectedRef.current = true; setGamepadDetected(true); };
    const onDisconnected = () => { detectedRef.current = false; setGamepadDetected(false); };
    window.addEventListener("gamepadconnected", onConnected);
    window.addEventListener("gamepaddisconnected", onDisconnected);
    raf = window.requestAnimationFrame(tick);
    return () => {
      alive = false;
      window.cancelAnimationFrame(raf);
      window.removeEventListener("gamepadconnected", onConnected);
      window.removeEventListener("gamepaddisconnected", onDisconnected);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      if (event.code === "ArrowUp" || event.code === "ArrowLeft") {
        event.preventDefault();
        const index = choices.findIndex((choice) => choice.id === selectedMap);
        onSelect(choices[Math.max(0, index - 1)].id);
      } else if (event.code === "ArrowDown" || event.code === "ArrowRight") {
        event.preventDefault();
        const index = choices.findIndex((choice) => choice.id === selectedMap);
        onSelect(choices[Math.min(choices.length - 1, index + 1)].id);
      } else if (event.code === "Enter" || event.code === "Space") {
        event.preventDefault();
        onConfirm();
      } else if (event.code === "Escape" || event.code === "Backspace") {
        event.preventDefault();
        onBack();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedMap, onSelect, onConfirm, onBack]);

  return (
    <section className="absolute inset-0 z-[60] overflow-hidden bg-black text-[#efe6d6]">
      <img src={gameAsset("/images/title-menu.webp?v=5")} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-contain opacity-75" />
      <div className="absolute inset-0 bg-black/55" />
      <header className="absolute inset-x-0 top-[15%] z-10 text-center">
        <p className="font-display text-[10px] tracking-[0.55em] text-[#b7aa96]">SECRET TALES</p>
        <h1 className="mt-2 font-serif text-2xl tracking-[0.28em] text-[#e2d5c7] [text-shadow:0_3px_8px_#000] sm:text-3xl">KAPITEL WÄHLEN</h1>
      </header>
      <main className="absolute inset-x-0 top-1/2 z-10 mx-auto flex w-[min(90%,420px)] -translate-y-1/2 flex-col items-center gap-4 text-center">
        {choices.map((choice) => {
          const active = selectedMap === choice.id;
          return (
            <button key={choice.id} type="button" onClick={() => onSelect(choice.id)}
              onDoubleClick={onConfirm}
              className={`w-full border-0 bg-transparent px-5 py-4 font-serif uppercase tracking-[0.2em] transition ${active ? "text-[#f6e8d9]" : "text-[#9e9388] hover:text-[#ddd0c2]"}`}>
              <span className="block text-xl sm:text-2xl">{active ? "› " : ""}{choice.title}</span>
              <span className="mt-2 block text-[9px] tracking-[0.28em] text-[#b6a28e]">{choice.subtitle}</span>
              {active ? <span className="mx-auto mt-3 block h-0.5 w-3/4 bg-gradient-to-r from-transparent via-[#ff7b32] to-transparent shadow-[0_0_9px_2px_rgba(255,77,22,.55)]" /> : null}
            </button>
          );
        })}
        <button type="button" onClick={onConfirm} className="ps1-menu-action mt-4 px-8 py-2 font-serif text-xs uppercase tracking-[0.18em]">KARTE LADEN</button>
        {error ? <p className="max-w-[90vw] font-serif text-[11px] tracking-wide text-[#ff9b80]" role="alert">{error}</p> : null}
      </main>
      <p className="ps1-hud-text absolute bottom-[max(18px,env(safe-area-inset-bottom))] left-0 right-0 z-10 px-3 text-center font-serif text-[10px] tracking-[0.1em] text-[#dac5b2]/70">
        {padOn || gamepadDetected ? "D-PAD / STICK WÄHLEN · A BESTÄTIGEN · B ZURÜCK" : "↑ / ↓ AUSWÄHLEN · ENTER BESTÄTIGEN · ESC ZURÜCK"}
      </p>
    </section>
  );
}
