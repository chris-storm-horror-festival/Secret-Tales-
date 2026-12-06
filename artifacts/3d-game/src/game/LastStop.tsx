import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { BookOpen, Volume2, VolumeX } from "lucide-react";
import { euro } from "@/game/data";
import { MENU_POSTER } from "@/game/menuPoster";
import { gameAsset } from "@/game/assets";
import { startMusic, unlockAudio, playClip, preloadSfx, setMusicLevel, setSfxLevel, musicLevelNow, sfxLevelNow, setMuted, isMuted, playBootTone, followPadAudio, playTitleSting, preloadTitleSting, endTitleSting } from "@/game/audio";
import { NightEngine as Engine, GFX_LABEL, gfxLevel, storeGfx, DRAW_LABEL, drawLevel, storeDraw, MIST_LABEL, mistLevel, storeMist, type GfxLevel, type DrawLevel, type MistLevel, type Snapshot, type Difficulty, type NightEngine } from "@/game/ps1/engine";
import { prepareEpilog, prepareKatzenelnbogen } from "@/game/ps1/katzenelnbogen";
import { prepareMap } from "@/game/ps1/mapload";
import { installKikoCharacter } from "@/game/ps1/actors";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { Shelf } from "@/game/Shelf";
import DifficultySelection from "@/components/MapSelection";
import ChapterSelection from "@/components/ChapterSelection";
import type { MapId } from "@/components/MapSelection";

const EMPTY: Snapshot = {
  phase: "title",
  line: null,
  blurb: null,
  aside: null,
  reading: null,
  checked: [],
  nearSpiegel: false,
  nearMouth: false,
  nearId: false,
  ready: false,
  waiting: false,
  context: null,
  notice: null,
  customer: null,
  role: null,
  basket: 0,
  cash: 0,
  strikes: 0,
  night: 1,
  index: 0,
  total: 5,
  clock: "22:41",
  best: { bestStreak: 0, bestCash: 0 },
  note: false,
  portrait: null,
  muted: false,
  shot: "SÄULEN",
  gait: "idle",
  life: 100,
  look: null,
  lock: false,
  lockHint: "",
  seal: "",
  brief: false,
  popup: false,
  qte: 0,
  qteBar: 0,
  map: false,
  load: null,
  loadBar: 0,
  paused: false,
  padOn: false,
  padXbox: false,
  padSeq: 0,
  padEdge: "",
  inv: false,
  slots: [null, null, null],
  slot: 0,
};

function TitleMenu({
  error,
  onNewGame,
  padOn,
  controllerManagedByEngine,
}: {
  error: string | null;
  onNewGame: () => void;
  padOn: boolean;
  controllerManagedByEngine: boolean;
}) {
  const [panel, setPanel] = useState<"main" | "options" | "load" | "credits" | "exit">("main");
  const [index, setIndex] = useState(0);
  const [gamepadDetected, setGamepadDetected] = useState(false);
  const gamepadDetectedRef = useRef(false);
  const [music, setMusic] = useState(musicLevelNow);
  const [effects, setEffects] = useState(sfxLevelNow);
  const [quiet, setQuiet] = useState(isMuted);
  const [gfx, setGfx] = useState<GfxLevel>(gfxLevel);
  const [draw, setDraw] = useState<DrawLevel>(drawLevel);
  const [mist, setMist] = useState<MistLevel>(mistLevel);
  const menu = ["New Game", "Load", "Credits", "Options", "Exit"];

  const changeMusic = (value: number) => {
    const next = Math.min(1, Math.max(0, value));
    setMusic(next);
    setMusicLevel(next);
  };
  const changeEffects = (value: number) => {
    const next = Math.min(1, Math.max(0, value));
    setEffects(next);
    setSfxLevel(next);
  };
  const cycleGfx = (dir: 1 | -1) => {
    const order: GfxLevel[] = ["low", "mid", "high"];
    setGfx((current) => {
      const next = order[(order.indexOf(current) + dir + order.length) % order.length];
      storeGfx(next);
      return next;
    });
  };
  const cycleDraw = (dir: 1 | -1) => {
    const order: DrawLevel[] = ["low", "mid", "high"];
    setDraw((current) => {
      const next = order[(order.indexOf(current) + dir + order.length) % order.length];
      storeDraw(next);
      return next;
    });
  };
  const cycleMist = (dir: 1 | -1) => {
    const order: MistLevel[] = ["low", "normal", "high", "ultra"];
    setMist((current) => {
      const next = order[(order.indexOf(current) + dir + order.length) % order.length];
      storeMist(next);
      return next;
    });
  };
  const closePanel = () => {
    playClip("menuClose", 0.5);
    setPanel("main");
    setIndex(0);
  };
  const activate = (item: number) => {
    unlockAudio();
    playClip("menuClick", 0.55);
    setIndex(item);
    if (item === 0) {
      playClip("startGame", 0.5);
      onNewGame();
    } else if (item === 1) setPanel("load");
    else if (item === 2) setPanel("credits");
    else if (item === 3) {
      setPanel("options");
      setIndex(0);
    } else setPanel("exit");
  };

  useEffect(() => {
    preloadSfx();
    preloadTitleSting();
  }, []);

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
          up: pressed(12) || axis(1) < -0.6,
          down: pressed(13) || axis(1) > 0.6,
          left: pressed(14) || axis(0) < -0.6,
          right: pressed(15) || axis(0) > 0.6,
          a: pressed(0),
          b: pressed(1),
        };
        const dispatch = (code: string) => document.body.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true }));
        if (next.up && !previous.up) dispatch("ArrowUp");
        else if (next.down && !previous.down) dispatch("ArrowDown");
        if (next.left && !previous.left) dispatch("ArrowLeft");
        else if (next.right && !previous.right) dispatch("ArrowRight");
        if (next.a && !previous.a) dispatch("Enter");
        if (next.b && !previous.b) dispatch("Escape");
        previous = next;
      } else {
        previous = { up: false, down: false, left: false, right: false, a: false, b: false };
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
      previous = { up: false, down: false, left: false, right: false, a: false, b: false };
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
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const up = event.code === "ArrowUp" || event.code === "KeyW";
      const down = event.code === "ArrowDown" || event.code === "KeyS";
      const left = event.code === "ArrowLeft" || event.code === "KeyA";
      const right = event.code === "ArrowRight" || event.code === "KeyD";
      const ok = event.code === "Enter" || event.code === "Space";
      const back = event.code === "Escape";
      if (!up && !down && !left && !right && !ok && !back) return;
      event.preventDefault();
      unlockAudio();

      if (panel !== "main") {
        if (back) {
          closePanel();
          return;
        }
        if (panel === "options" && (left || right)) {
          playClip("menuClick", 0.35);
          const step = right ? 0.05 : -0.05;
          if (index === 0) changeMusic(music + step);
          else if (index === 1) changeEffects(effects + step);
          else if (index === 2) cycleGfx(right ? 1 : -1);
          else if (index === 3) cycleDraw(right ? 1 : -1);
          else if (index === 4) cycleMist(right ? 1 : -1);
          else if (index === 5) {
            const next = !quiet;
            setQuiet(next);
            setMuted(next);
          }
          return;
        }
        if (up || down) {
          const count = panel === "options" ? 7 : 1;
          setIndex((value) => (value + (down ? 1 : count - 1)) % count);
          playClip("menuClick", 0.35);
          return;
        }
        if (ok && panel === "options" && index === 5) {
          const next = !quiet;
          setQuiet(next);
          setMuted(next);
        } else if (ok && panel === "options" && index === 6) {
          if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
          else void document.exitFullscreen?.().catch(() => {});
        }
        return;
      }
      if (up || down) {
        setIndex((value) => (value + (down ? 1 : menu.length - 1)) % menu.length);
        playClip("menuClick", 0.35);
      } else if (ok) activate(index);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, index, music, effects, quiet, onNewGame]);

  const menuButton = (label: string, n: number) => (
    <button
      key={label}
      type="button"
      onMouseEnter={() => setIndex(n)}
      onFocus={() => setIndex(n)}
      onClick={() => activate(n)}
      className={`w-full appearance-none border-0 bg-transparent px-3 py-1.5 text-center font-serif text-[18px] uppercase tracking-[0.12em] text-[#d5c8bb] transition hover:scale-[1.035] hover:text-[#fff1df] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#ff7b32] sm:text-[22px] ${index === n ? "text-[#fff1df] [text-shadow:0_0_5px_#fff,0_0_13px_#ff5a1d,0_2px_4px_#000]" : "[text-shadow:0_2px_3px_#000,0_0_8px_#000]"}`}
    >
      {index === n ? "› " : ""}
      {label}
      {index === n ? <span className="mx-auto mt-1 block h-0.5 w-3/4 bg-gradient-to-r from-transparent via-[#ff7b32] to-transparent shadow-[0_0_9px_2px_rgba(255,77,22,.55)]" /> : null}
    </button>
  );

  const panelShell = (title: string, children: ReactNode) => (
    <div className="ps1-panel-overlay absolute inset-0 z-[70] flex items-center justify-center p-4">
      <section className="ps1-panel-box w-full max-w-[460px] px-5 py-5 text-center sm:px-7">
        <h2 className="mb-5 font-serif text-xl uppercase tracking-[0.18em] text-[#e4cdb9] [text-shadow:0_0_8px_rgba(255,91,32,.35)]">{title}</h2>
        {children}
        <button type="button" onClick={closePanel} className="ps1-panel-button mt-5 px-7 py-2 font-serif text-sm uppercase tracking-[0.16em]">Zurück</button>
      </section>
    </div>
  );

  return (
    <section className="ps1-menu-screen absolute inset-0 z-50 overflow-hidden bg-[#050505] text-[#d8c8b7]">
      <img
        src={gameAsset("/images/title-menu.webp?v=3")}
        alt=""
        aria-hidden="true"
        className="ps1-menu-background"
      />
      <div className="ps1-menu-vignette pointer-events-none absolute inset-0" />
      {panel === "main" ? (
        <>
          <nav className="absolute left-1/2 top-1/2 z-10 flex w-[min(92%,380px)] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 text-center" aria-label="Main menu">
            {menu.map(menuButton)}
          </nav>
          <p className="ps1-hud-text absolute bottom-[max(18px,env(safe-area-inset-bottom))] left-0 right-0 z-10 text-center font-serif text-[10px] tracking-[0.1em] text-[#dac5b2]/65">
            {error ?? (padOn || gamepadDetected ? "GAMEPAD ERKANNT · STICK / D-PAD · A BESTÄTIGEN" : "▲ / ▼ SELECT · ENTER CONFIRM")}
          </p>
        </>
      ) : null}
      {panel === "options" ? panelShell("Optionen", (
        <div className="ps1-options text-left font-serif text-[13px] uppercase tracking-[0.08em] text-[#d5c5b5]">
          <label className="ps1-option-row mb-1 flex items-center justify-between gap-4">Musik <strong>{Math.round(music * 100)}%</strong></label>
          <input aria-label="Musiklautstärke" className="ps1-range mb-4 w-full" type="range" min="0" max="100" step="1" value={Math.round(music * 100)} onChange={(event) => changeMusic(Number(event.currentTarget.value) / 100)} />
          <label className="ps1-option-row mb-1 flex items-center justify-between gap-4">Soundeffekte <strong>{Math.round(effects * 100)}%</strong></label>
          <input aria-label="Lautstärke der Soundeffekte" className="ps1-range mb-4 w-full" type="range" min="0" max="100" step="1" value={Math.round(effects * 100)} onChange={(event) => changeEffects(Number(event.currentTarget.value) / 100)} />
          <div className="ps1-option-row my-3 flex items-center justify-between"><span>Grafik</span><button type="button" onClick={() => cycleGfx(1)} className="ps1-option-value">{GFX_LABEL[gfx]}</button></div>
          <div className="ps1-option-row my-3 flex items-center justify-between"><span>Sichtweite</span><button type="button" onClick={() => cycleDraw(1)} className="ps1-option-value">{DRAW_LABEL[draw]}</button></div>
          <div className="ps1-option-row my-3 flex items-center justify-between"><span>Nebelschwaden</span><button type="button" onClick={() => cycleMist(1)} className="ps1-option-value">{MIST_LABEL[mist]}</button></div>
          <div className="ps1-option-row my-3 flex items-center justify-between"><span>Ton</span><button type="button" onClick={() => { const next = !quiet; setQuiet(next); setMuted(next); if (!next) unlockAudio(); }} className="ps1-option-value">{quiet ? "AUS" : "AN"}</button></div>
          <button type="button" onClick={() => { if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {}); else void document.exitFullscreen?.().catch(() => {}); }} className="ps1-panel-button mt-3 px-4 py-2 text-[11px]">Vollbild umschalten</button>
          <p className="mt-4 text-[10px] tracking-normal text-[#a99482]">Lautstärke und Einstellungen werden lokal gespeichert.</p>
        </div>
      )) : null}
      {panel === "load" ? panelShell("Load Game", (
        <p className="text-sm leading-relaxed text-[#c7b5a4]">No game save is connected yet. Start a new game and choose the Epilog test map or Chapter 1: Katzenelnbogen.</p>
      )) : null}
      {panel === "credits" ? panelShell("Credits", (
        <div className="space-y-2 text-sm leading-relaxed text-[#c7b5a4]">
          <p><strong className="text-[#e4cdb9]">SECRET TALES</strong></p>
          <p>An independent survival-horror adventure</p>
          <p>Created by Chris Storm</p>
          <p>© 2026</p>
        </div>
      )) : null}
      {panel === "exit" ? panelShell("Exit", (
        <p className="text-sm leading-relaxed text-[#c7b5a4]">You can close this browser tab to leave the game.</p>
      )) : null}
    </section>
  );
}

function PauseMenu({
  onResume,
  onRestart,
  onMenu,
  padOn,
}: {
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  padOn: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [gfx, setGfx] = useState<GfxLevel>(gfxLevel);
  const [draw, setDraw] = useState<DrawLevel>(drawLevel);
  const [mist, setMist] = useState<MistLevel>(mistLevel);
  const items = [
    { label: "WEITER", run: onResume },
    { label: "NEU STARTEN", run: onRestart },
    { label: "ZURÜCK ZUM MENÜ", run: onMenu },
  ];
  const cycleGfx = (dir: 1 | -1) => {
    const order: GfxLevel[] = ["low", "mid", "high"];
    setGfx((current) => {
      const next = order[(order.indexOf(current) + dir + order.length) % order.length];
      storeGfx(next);
      return next;
    });
  };
  const cycleDraw = (dir: 1 | -1) => {
    const order: DrawLevel[] = ["low", "mid", "high"];
    setDraw((current) => {
      const next = order[(order.indexOf(current) + dir + order.length) % order.length];
      storeDraw(next);
      return next;
    });
  };
  const cycleMist = (dir: 1 | -1) => {
    const order: MistLevel[] = ["low", "normal", "high", "ultra"];
    setMist((current) => {
      const next = order[(order.indexOf(current) + dir + order.length) % order.length];
      storeMist(next);
      return next;
    });
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const up = event.code === "ArrowUp" || event.code === "KeyW";
      const down = event.code === "ArrowDown" || event.code === "KeyS";
      const left = event.code === "ArrowLeft" || event.code === "KeyA";
      const right = event.code === "ArrowRight" || event.code === "KeyD";
      const ok = event.code === "Enter" || event.code === "Space";
      if (!up && !down && !left && !right && !ok) return;
      event.preventDefault();
      unlockAudio();
      if (up || down) {
        playClip("menuClick", 0.5);
        setIndex((current) => (current + (down ? 1 : 6 - 1)) % 6);
        return;
      }
      if ((index === 3 || index === 4 || index === 5) && (left || right || ok)) {
        playClip("menuClick", 0.4);
        if (index === 3) cycleGfx(left ? -1 : 1);
        else if (index === 4) cycleDraw(left ? -1 : 1);
        else cycleMist(left ? -1 : 1);
        return;
      }
      if (ok) items[index]?.run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, onMenu, onRestart, onResume]);
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/70">
      <div className="flex w-64 flex-col items-center gap-3 border border-[#efe6d6]/60 bg-black/85 px-4 py-5 text-center">
        <p className="font-display text-xs tracking-[0.35em] text-[#efe6d6]">PAUSE</p>
        {items.map((item, n) => (
          <button
            key={item.label}
            type="button"
            onMouseEnter={() => setIndex(n)}
            onClick={() => {
              setIndex(n);
              item.run();
            }}
            className={`font-display text-xs font-bold tracking-[0.28em] ${index === n ? "text-[#f0d2a0]" : "text-[#efe6d6]"}`}
          >
            {index === n ? "► " : ""}
            {item.label}
          </button>
        ))}
        <button
          type="button"
          onMouseEnter={() => setIndex(3)}
          onClick={() => {
            setIndex(3);
            cycleGfx(1);
          }}
          className={`font-display text-xs font-bold tracking-[0.28em] ${index === 3 ? "text-[#f0d2a0]" : "text-[#efe6d6]"}`}
        >
          {index === 3 ? "► " : ""}
          GRAFIK {GFX_LABEL[gfx]}
        </button>
        <button
          type="button"
          onMouseEnter={() => setIndex(4)}
          onClick={() => {
            setIndex(4);
            cycleDraw(1);
          }}
          className={`font-display text-xs font-bold tracking-[0.28em] ${index === 4 ? "text-[#f0d2a0]" : "text-[#efe6d6]"}`}
        >
          {index === 4 ? "► " : ""}
          RENDER {DRAW_LABEL[draw]} {draw === "low" ? "20M" : draw === "mid" ? "30M" : "42M"}
        </button>
        <button
          type="button"
          onMouseEnter={() => setIndex(5)}
          onClick={() => {
            setIndex(5);
            cycleMist(1);
          }}
          className={`font-display text-xs font-bold tracking-[0.28em] ${index === 5 ? "text-[#f0d2a0]" : "text-[#efe6d6]"}`}
        >
          {index === 5 ? "► " : ""}
          NEBEL {MIST_LABEL[mist]}
        </button>
        <p className="font-display text-[10px] tracking-[0.2em] text-[#b7aa96]">{padOn ? "XBOX AKTIV · STICK · A · B" : "W S · ENTER · ESC"}</p>
      </div>
    </div>
  );
}


function BrandBootSequence({ onComplete }: { onComplete: () => void }) {
  const [stage, setStage] = useState<"psx-enter" | "psx-exit" | "nexa-blank" | "nexa-enter" | "nexa-exit">("psx-enter");
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    let alive = true;
    const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    const run = async () => {
      // PSX 1 logo.
      await wait(3550);
      if (!alive) return;
      setStage("psx-exit");
      await wait(2150);
      if (!alive) return;

      // Clean white gap between the two independent brand cards.
      setStage("nexa-blank");
      await wait(360);
      if (!alive) return;

      // NEXA logo.
      setStage("nexa-enter");
      await wait(3550);
      if (!alive) return;
      setStage("nexa-exit");
      await wait(2150);
      if (!alive) return;

      onCompleteRef.current();
    };

    void run();
    return () => {
      alive = false;
    };
  }, []);

  const psxVisible = stage === "psx-enter" || stage === "psx-exit";
  const nexaVisible = stage === "nexa-enter" || stage === "nexa-exit";
  return (
    <div className="brand-boot-overlay" aria-label="Secret Tales – PSX 1 und NEXA">
      {psxVisible ? (
        <div className={`brand-boot-stage brand-boot-psx ${stage === "psx-enter" ? "brand-boot-enter" : "brand-boot-exit"}`}>
          <img
            src={gameAsset("/images/psx1-play-system-1.webp")}
            alt="PSX 1 – Play System 1"
            className="brand-boot-logo brand-boot-logo-psx"
            draggable={false}
          />
        </div>
      ) : nexaVisible ? (
        <div className={`brand-boot-stage brand-boot-nexa ${stage === "nexa-enter" ? "brand-boot-enter" : "brand-boot-exit"}`}>
          <img
            src={gameAsset("/images/nexa-nostalgic-entertainment.webp")}
            alt="NEXA Nostalgic Entertainment"
            className="brand-boot-logo brand-boot-logo-nexa"
            draggable={false}
          />
        </div>
      ) : (
        <div className="brand-boot-stage brand-boot-nexa" aria-hidden="true" />
      )}
    </div>
  );
}

function BootScreen({
  gate,
  progress,
  label,
  error,
  onIntroEnd,
  onPress,
}: {
  gate: "brand" | "shelf" | "select" | "chapter" | "intro" | "press" | "load" | "menu";
  progress: number;
  label: string;
  error: string | null;
  onIntroEnd: () => void;
  onPress: () => void;
}) {
  const [frame, setFrame] = useState<"white" | "loading" | "title">("white");
  const loadingQuotes = [
    {
      text: "„Ziehet an die ganze Waffenrüstung Gottes, damit ihr zu bestehen vermöget wider die Listen des Teufels. Denn unser Kampf ist nicht wider Fleisch und Blut, sondern wider die Fürstentümer, wider die Gewalten, wider die Weltbeherrscher dieser Finsternis, wider die geistlichen Mächte der Bosheit in den himmlischen Örtern. Deshalb nehmet die ganze Waffenrüstung Gottes, auf daß ihr an dem bösen Tage zu widerstehen und, nachdem ihr alles ausgerichtet habt, zu stehen vermöget.“",
      ref: "Epheser 6,11–13",
    },
    {
      text: "„Und es entstand ein Kampf in dem Himmel: Michael und seine Engel kämpften mit dem Drachen. Und der Drache kämpfte und seine Engel; und sie siegten nicht ob, auch wurde ihre Stätte nicht mehr gefunden in dem Himmel. Und es wurde geworfen der große Drache, die alte Schlange, welcher Teufel und Satan genannt wird, der den ganzen Erdkreis verführt, auf die Erde.“",
      ref: "Offenbarung 12,7–9",
    },
    {
      text: "„Seid nüchtern, wachet; euer Widersacher, der Teufel, geht umher wie ein brüllender Löwe und sucht, wen er verschlinge. Dem widerstehet standhaft im Glauben, da ihr wisset, daß dieselben Leiden sich an eurer Brüderschaft in der Welt vollziehen. Der Gott aller Gnade aber, der euch berufen hat zu seiner ewigen Herrlichkeit in Christo Jesu, er selbst wird euch, nachdem ihr eine kleine Zeit gelitten, vollkommen machen, befestigen, stärken, gründen.“",
      ref: "1. Petrus 5,8–10",
    },
    {
      text: "„Wer im Schirm des Höchsten sitzt, wird bleiben im Schatten des Allmächtigen. Ich sage von Jehova: Meine Zuflucht und meine Burg; mein Gott, auf ihn will ich vertrauen. Denn er wird dich erretten von der Schlinge des Vogelstellers, von der verderblichen Pest. Mit seinen Fittichen wird er dich decken, und du wirst Zuflucht finden unter seinen Flügeln; Schild und Tartsche ist seine Wahrheit.“",
      ref: "Psalm 91,1–4",
    },
  ];
  const quote = loadingQuotes[Math.min(loadingQuotes.length - 1, Math.floor(progress / 26))];

  useEffect(() => {
    if (gate !== "intro") return;
    setFrame("white");
    const timers = [
      window.setTimeout(() => setFrame("loading"), 2500),
      window.setTimeout(() => setFrame("title"), 6000),
      window.setTimeout(onIntroEnd, 7200),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [gate, onIntroEnd]);

  useEffect(() => {
    if (gate !== "press") return;
    const go = (event: KeyboardEvent) => {
      if (event.repeat) return;
      event.preventDefault();
      onPress();
    };
    window.addEventListener("keydown", go);
    let raf = 0;
    let held = false;
    const tick = () => {
      const pads = navigator.getGamepads?.();
      let down = false;
      if (pads) {
        for (const pad of pads) {
          if (pad?.connected && pad.buttons.some((button) => button.pressed || button.value > 0.5)) down = true;
        }
      }
      if (down && !held) onPress();
      held = down;
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("keydown", go);
      window.cancelAnimationFrame(raf);
    };
  }, [gate, onPress]);

  if (gate === "brand" || gate === "menu" || gate === "shelf" || gate === "select" || gate === "chapter") return null;

  return (
    <div className={`absolute inset-0 z-[80] ${gate === "intro" ? "bg-white" : "bg-black"} text-[#efe6d6]`}>
      {gate === "intro" ? (
        <div className="absolute inset-0 overflow-hidden bg-white">
          <img
            src={gameAsset("/images/intro-loadscreen.webp?v=3")}
            alt=""
            aria-hidden="true"
            className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-[1200ms] ease-in-out ${frame === "loading" ? "opacity-100" : "opacity-0"}`}
          />
          <img
            src={gameAsset("/images/title-menu.webp?v=3")}
            alt=""
            aria-hidden="true"
            className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-[1200ms] ease-in-out ${frame === "title" ? "opacity-100" : "opacity-0"}`}
          />
        </div>
      ) : null}
      {gate === "press" ? (
        <div className="boot-start-screen absolute inset-0 flex flex-col items-center justify-center gap-5 bg-black px-6 text-center">
          <div className="boot-start-mark" aria-hidden="true">PSX 1</div>
          <button type="button" className="boot-start-button" onClick={onPress}>
            START BOOTEN
          </button>
          <p className="boot-start-hint">KLICKEN · ENTER / SPACE · GAMEPAD A</p>
        </div>
      ) : null}
      {gate === "load" ? (
        <div className="relative h-full w-full">
          <div className="absolute inset-x-5 bottom-[18%] text-center sm:bottom-[20%]">
            <p className="font-display text-sm tracking-[0.08em] text-[#d8d1c8] sm:text-base">{quote.text}</p>
            <p className="mt-3 font-display text-[10px] tracking-[0.22em] text-[#918a82]">({quote.ref} · ELBERFELDER 1871)</p>
            {error ? <p className="mt-4 font-display text-xs text-[#b7aa96]">{error}</p> : null}
          </div>
          <div className="absolute inset-x-0 bottom-0 h-[5px] bg-[#292725]">
            <div className="h-full bg-[#d8d1c8] transition-[width] duration-300 ease-out" style={{ width: `${Math.max(2, Math.min(100, progress))}%` }} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function LastStop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<NightEngine | null>(null);
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const [ready, setReady] = useState(false);
  // Bergheim remains legacy/internal only. The playable Chapter 1 is Katzenelnbogen.
  const [selectedMap, setSelectedMap] = useState<MapId>("epilog");
  const [selectedDifficulty, setSelectedDifficulty] = useState<Difficulty>("normal");
  const [loadedMap, setLoadedMap] = useState<MapId | null>(null);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [boot, setBoot] = useState("Dateien");
  const [bootError, setBootError] = useState<string | null>(null);
  const [gate, setGate] = useState<"brand" | "shelf" | "select" | "chapter" | "intro" | "press" | "load" | "menu">("press");
  const bootSoundRef = useRef<HTMLAudioElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [loadRequest, setLoadRequest] = useState<{ id: number; map: MapId; difficulty: Difficulty } | null>(null);
  const loadSequence = useRef(0);
  const wantsStart = useRef<boolean | null>(null);
  const endIntro = useCallback(() => setGate((current) => (current === "intro" ? "menu" : current)), []);
  const pressBoot = useCallback(() => {
    // This handler runs directly from the START BOOTEN click/key gesture.
    // Start the supplied PSX ident here so Safari can authorize audible playback.
    unlockAudio();
    playClip("menuClick", 0.22);

    const previous = bootSoundRef.current;
    if (previous) previous.pause();

    const sound = new Audio(gameAsset("/audio/psx1-boot-ident.mp3"));
    let wavFallback = false;
    sound.preload = "auto";
    sound.volume = 1;
    sound.addEventListener("error", () => {
      if (wavFallback) return;
      wavFallback = true;
      sound.src = gameAsset("/audio/psx1-boot-ident.wav");
      sound.load();
      void sound.play().catch(() => {});
    });
    bootSoundRef.current = sound;
    void sound.play().catch(() => {
      // The audio element also has a normalized PCM WAV fallback.
    });

    setGate("brand");
  }, []);

  useEffect(() => {
    followPadAudio();
  }, []);

  useEffect(() => {
    // Keep audio unlocked during the intro, but do not start menu music
    // while the PSX/NEXA boot ident and title intro are still playing.
    if (gate === "intro") {
      const unlockOnIntroGesture = () => {
        unlockAudio();
      };
      window.addEventListener("pointerdown", unlockOnIntroGesture, { once: true });
      window.addEventListener("keydown", unlockOnIntroGesture, { once: true });
      return () => {
        window.removeEventListener("pointerdown", unlockOnIntroGesture);
        window.removeEventListener("keydown", unlockOnIntroGesture);
      };
    }
    if (gate !== "menu") return;
    // The title menu is now visible. Resume the audio context first, then
    // begin the looping/random menu soundtrack at this exact transition.
    let active = true;
    void unlockAudio().then(() => {
      if (active) void startMusic();
    });
    return () => {
      active = false;
    };
  }, [gate]);

  useEffect(() => {
    if (!snap.padSeq || !snap.padEdge) return;
    if (snap.phase !== "title" && !snap.paused) return;
    const code =
      snap.padEdge === "up" ? "ArrowUp" :
      snap.padEdge === "down" ? "ArrowDown" :
      snap.padEdge === "left" ? "ArrowLeft" :
      snap.padEdge === "right" ? "ArrowRight" :
      snap.padEdge === "a" ? "Enter" :
      snap.padEdge === "b" ? "Escape" :
      "";
    if (!code) return;
    window.dispatchEvent(new KeyboardEvent("keydown", { code }));
  }, [snap.padSeq]);

  useEffect(() => {
    const request = loadRequest;
    if (!request) return;
    // Bergheim stays in the repository as an internal legacy archive only.
    // Reject stale or manually injected selections before the legacy loader branch.
    if ((request.map as string) === "bergheim") {
      setBootError("Bergheim ist archiviert und nicht spielbar.");
      setGate("chapter");
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;

    let dead = false;
    let completed = false;
    const loadAbort = new AbortController();
    let engine: NightEngine | null = null;
    let unsubscribe = () => {};
    let draco: import("three/addons/loaders/DRACOLoader.js").DRACOLoader | null = null;

    const paint = (label: string, percent: number) =>
      new Promise<void>((resolve) => {
        if (!dead) {
          setBoot(label);
          setProgress(percent);
        }
        window.setTimeout(resolve, 40);
      });
    const loadImage = (path: string) =>
      new Promise<HTMLImageElement | null>((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = gameAsset(path);
      });
    const loadKikoTexture = async () => {
      const image = await loadImage("/models/kiko-v5-albedo.jpg");
      if (!image) {
        console.warn("[KIKO] Standalone albedo not available; using embedded GLB texture");
        return null;
      }
      const THREE = await import("three");
      const texture = new THREE.Texture(image);
      texture.flipY = false; // Match GLTFLoader's glTF UV convention.
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      console.info("[KIKO] Standalone original Meshy albedo loaded", {
        width: image.naturalWidth,
        height: image.naturalHeight,
      });
      return texture;
    };
    const loadBuffer = async (path: string, optional = false) => {
      const response = await fetch(gameAsset(path));
      if (!response.ok) {
        if (optional) return null;
        throw new Error(`Datei fehlt: ${path}`);
      }
      return response.arrayBuffer();
    };

    const loadModel = async (
      loader: import("three/addons/loaders/GLTFLoader.js").GLTFLoader,
      path: string,
      start: number,
      span: number,
    ): Promise<import("three/addons/loaders/GLTFLoader.js").GLTF> => {
      const isGzipAsset = path.toLowerCase().endsWith(".gz");
      let data: ArrayBuffer;

      // GitHub Pages serves the V6 map as small static pieces; the manifest records their exact byte lengths.
      if (path === "/models/katzenelnbogen-v6-ultra-web.glb.gz") {
        const manifestPath = `${path}.manifest.json`;
        const manifestResponse = await fetch(gameAsset(manifestPath), {
          cache: "force-cache",
          signal: loadAbort.signal,
        });
        if (!manifestResponse.ok) {
          throw new Error(`Kartenmanifest fehlt oder nicht erreichbar (${manifestResponse.status}): ${manifestPath}`);
        }
        const manifest = await manifestResponse.json() as { parts?: number[] };
        const partLengths = manifest.parts ?? [];
        if (!Array.isArray(partLengths) || partLengths.length === 0 ||
          partLengths.some((size) => !Number.isSafeInteger(size) || size <= 0)) {
          throw new Error("Das V6-Kartenmanifest enthält keine gültigen Kartenteile.");
        }
        const totalBytes = partLengths.reduce((sum, size) => sum + size, 0);
        const assembled = new Uint8Array(totalBytes);
        let received = 0;

        for (let index = 0; index < partLengths.length; index += 1) {
          const partPath = `${path}.part${String(index).padStart(2, "0")}`;
          const response = await fetch(gameAsset(partPath), {
            cache: "force-cache",
            signal: loadAbort.signal,
          });
          if (!response.ok) {
            throw new Error(`Kartenteil fehlt oder nicht erreichbar (${response.status}): ${partPath}`);
          }
          const part = await response.arrayBuffer();
          if (part.byteLength !== partLengths[index]) {
            throw new Error(`Kartenteil unvollständig (${part.byteLength}/${partLengths[index]} Byte): ${partPath}`);
          }
          assembled.set(new Uint8Array(part), received);
          received += part.byteLength;
          if (!dead) setProgress(start + Math.min(span, Math.round((span * received) / totalBytes)));
        }

        data = assembled.buffer;
      } else {
        const response = await fetch(gameAsset(path), {
          // Kiko is replaced in-place on GitHub Pages; bypass Safari's old
          // cached GLB so the embedded Meshy image and corrected mesh arrive.
          cache: path === "/models/kiko-v5.glb" ? "no-store" : "force-cache",
          signal: loadAbort.signal,
        });
        if (!response.ok) throw new Error(`Datei fehlt oder nicht erreichbar (${response.status}): ${path}`);

        const contentLength = Number(response.headers.get("content-length") ?? 0);
        const contentEncoding = response.headers.get("content-encoding");
        // Browsers transparently decode HTTP Content-Encoding: gzip. Some hosts
        // retain the compressed Content-Length while fetch() exposes decoded bytes.
        const canStreamIntoBuffer =
          !isGzipAsset &&
          Boolean(response.body) &&
          Number.isSafeInteger(contentLength) &&
          contentLength > 0 &&
          (!contentEncoding || contentEncoding === "identity");

        if (canStreamIntoBuffer && response.body) {
          const bytes = new Uint8Array(contentLength);
          const reader = response.body.getReader();
          let received = 0;
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (received + value.byteLength > contentLength) {
                throw new Error(`Die Modelldatei ist größer als angekündigt: ${path}`);
              }
              bytes.set(value, received);
              received += value.byteLength;
              if (!dead) {
                setProgress(start + Math.min(span, Math.round((span * received) / contentLength)));
              }
            }
          } finally {
            reader.releaseLock();
          }
          if (received !== contentLength) {
            throw new Error(`Die Modelldatei wurde unvollständig geladen (${received}/${contentLength} Byte): ${path}`);
          }
          data = bytes.buffer;
        } else {
          data = await response.arrayBuffer();
          if (!dead) setProgress(start + span);
        }
      }

      // GitHub Pages or the browser may transparently decode HTTP gzip.
      // Only run our own gzip decompressor when the downloaded bytes still carry
      // the gzip signature. If the response is already a GLB, keep it as-is.
      if (isGzipAsset) {
        const bytes = new Uint8Array(data);
        const isGzip = bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
        const isGlb = bytes.byteLength >= 4 &&
          bytes[0] === 0x67 && bytes[1] === 0x6c &&
          bytes[2] === 0x54 && bytes[3] === 0x46;

        if (isGzip) {
          if (typeof DecompressionStream === "undefined") {
            throw new Error("Dieser Browser unterstützt keine gzip-Dekomprimierung.");
          }
          const decompressed = new Blob([data])
            .stream()
            .pipeThrough(new DecompressionStream("gzip"));
          data = await new Response(decompressed).arrayBuffer();
        } else if (!isGlb) {
          throw new Error("Die Kartendatei ist weder eine gültige GZIP-Datei noch ein GLB.");
        }
      }

      if (dead) throw new Error("Ladevorgang abgebrochen.");
      return new Promise((resolve, reject) => {
        loader.parse(data, gameAsset("/models/"), resolve, reject);
      });
    };


    void (async () => {
      try {
        draco = new DRACOLoader();
        draco.setDecoderPath(gameAsset("/draco/"));
        const loader = new GLTFLoader();
        loader.setDRACOLoader(draco);

        if (request.map === "epilog") {
          await paint("Epilog – Testkarte laden", 6);
          const map = await loadModel(loader, "/models/epilog-map-demo.glb", 8, 48);
          if (dead) return;
          await paint("Kiko v5 mit Mixamo-Animationen laden", 58);
          const character = await loadModel(loader, "/models/kiko-v5.glb", 60, 34);
          if (dead) return;
          const kikoTexture = await loadKikoTexture();
          if (dead) return;
          const mapPack = prepareEpilog(map.scene);
          installKikoCharacter(character.scene, character.animations, mapPack.characterHeight, kikoTexture ?? undefined);
          await paint("Epilog-Welt vorbereiten", 96);
          engine = new Engine(canvas, mapPack, {
            characterId: "kiko",
            testMode: true,
            difficulty: request.difficulty,
          });
        } else if (request.map === "katzenelnbogen") {
          await paint("Karte Katzenelnbogen", 6);
          await paint("Neue Karte Katzenelnbogen V6", 6);
          const map = await loadModel(
            loader,
            "/models/katzenelnbogen-v6-ultra-web.glb.gz",
            8,
            42,
          );
          if (dead) return;
          await paint("Neue Kiko-Figur und Bewegungen laden", 54);
          const character = await loadModel(loader, "/models/kiko-v5.glb", 56, 36);
          if (dead) return;
          const kikoTexture = await loadKikoTexture();
          if (dead) return;
          const mapPack = prepareKatzenelnbogen(map.scene);
          installKikoCharacter(character.scene, character.animations, mapPack.characterHeight, kikoTexture ?? undefined);
          await paint("Welt wird vorbereitet", 96);
          engine = new Engine(canvas, mapPack, {
            characterId: "kiko",
            testMode: true,
            difficulty: request.difficulty,
          });
          await paint("Monster aus Kapitel 1 laden", 96);
          try {
            const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
            const [modelBuf, idleBuf, walkBuf, hitBuf, randomBuf] = await Promise.all([
              loadBuffer("/models/monster.fbx"),
              loadBuffer("/models/monster-idle.fbx"),
              loadBuffer("/models/monster-walk.fbx"),
              loadBuffer("/models/monster-hit.fbx"),
              loadBuffer("/models/monster-random.fbx"),
            ]);
            if (modelBuf && idleBuf && walkBuf && hitBuf && randomBuf && engine) {
              const monster = new FBXLoader().parse(modelBuf, gameAsset("/models/"));
              const texture = await loadImage("/models/MonsterPSX_Diffuse.png");
              if (texture) {
                const { Texture, SRGBColorSpace, NearestFilter } = await import("three");
                const mapTexture = new Texture(texture);
                mapTexture.needsUpdate = true;
                mapTexture.colorSpace = SRGBColorSpace;
                mapTexture.magFilter = NearestFilter;
                mapTexture.minFilter = NearestFilter;
                monster.traverse((object) => {
                  const mesh = object as import("three").Mesh;
                  if (!mesh.isMesh) return;
                  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                  for (const material of materials) {
                    if (!material) continue;
                    const standard = material as import("three").MeshStandardMaterial;
                    standard.map = mapTexture;
                    standard.needsUpdate = true;
                  }
                });
              }
              engine.attachReaper(monster, idleBuf, walkBuf, hitBuf, randomBuf);
            }
          } catch (error) {
            console.error("Kapitel-2-Monster konnte nicht geladen werden:", error);
          }
          try {
            const kit = await loadModel(loader, "/models/medkit.glb", 96, 0);
            if (engine) engine.attachMedkits(kit.scene);
          } catch (error) {
            console.error("Kapitel-2-Medipacks konnten nicht geladen werden:", error);
          }
        } else {
          await paint("Bergheim laden", 4);
          const [
            buffer,
            station,
            image,
            stationImage,
            sign,
            signImage,
            signGlow,
            car,
            carImage,
            snow,
          ] = await Promise.all([
            loadBuffer("/models/marius.bin"),
            loadBuffer("/models/station.bin", true),
            loadImage("/models/marius-tex.jpg"),
            loadImage("/models/station-tex.jpg"),
            loadBuffer("/models/sign.bin", true),
            loadImage("/models/sign-tex.jpg"),
            loadImage("/models/sign-glow.png"),
            loadBuffer("/models/car.bin", true),
            loadImage("/models/car-tex.jpg"),
            loadImage("/art/snow-ground.jpg"),
          ]);
          if (dead || !buffer) return;
          const [
            { installMariusMesh, installMariusClips, addMariusClip },
            { installStationMesh },
            { installSignMesh },
            { installCarMesh },
            { installSnowGround },
          ] = await Promise.all([
            import("@/game/ps1/actors"),
            import("@/game/ps1/station"),
            import("@/game/ps1/sign"),
            import("@/game/ps1/car"),
            import("@/game/ps1/world"),
          ]);
          installMariusMesh(buffer, image);
          await paint("Bewegung laden", 18);
          const [idle, walk, back, sprint, sneak, shove, hurt, body, face] = await Promise.all([
            loadBuffer("/models/marius-idle.fbx"),
            loadBuffer("/models/marius-walk.fbx"),
            loadBuffer("/models/marius-back.fbx"),
            loadBuffer("/models/marius-sprint.fbx"),
            loadBuffer("/models/marius-sneak.fbx"),
            loadBuffer("/models/marius-shove.fbx"),
            loadBuffer("/models/marius-hurt.fbx", true),
            loadImage("/models/marius-body.png"),
            loadImage("/models/marius-face.png"),
          ]);
          if (dead || !idle || !walk || !back || !sprint || !sneak || !shove) return;
          await paint("Figur vorbereiten", 34);
          installMariusClips(idle, body, face);
          addMariusClip("walk", walk);
          addMariusClip("back", back);
          addMariusClip("run", sprint);
          addMariusClip("sneak", sneak);
          addMariusClip("shove", shove);
          if (hurt) addMariusClip("hurt", hurt);
          if (station) installStationMesh(station, stationImage);
          if (sign) installSignMesh(sign, signImage, signGlow);
          if (car) installCarMesh(car, carImage);
          installSnowGround(snow);

          await paint("Karte Bergheim", 40);
          const map = await loadModel(loader, "/models/bergheim.bin?v=14", 42, 46);
          if (dead) return;
          await paint("Welt wird vorbereitet", 92);
          engine = new Engine(canvas, prepareMap(map.scene));
          await paint("Gegner laden", 96);
          try {
            const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
            const [modelBuf, idleBuf, walkBuf, hitBuf, randomBuf] = await Promise.all([
              loadBuffer("/models/monster.fbx"),
              loadBuffer("/models/monster-idle.fbx"),
              loadBuffer("/models/monster-walk.fbx"),
              loadBuffer("/models/monster-hit.fbx"),
              loadBuffer("/models/monster-random.fbx"),
            ]);
            if (modelBuf && idleBuf && walkBuf && hitBuf && randomBuf && engine) {
              const monster = new FBXLoader().parse(modelBuf, gameAsset("/models/"));
              const texture = await loadImage("/models/MonsterPSX_Diffuse.png");
              if (texture) {
                const { Texture, SRGBColorSpace, NearestFilter } = await import("three");
                const mapTexture = new Texture(texture);
                mapTexture.needsUpdate = true;
                mapTexture.colorSpace = SRGBColorSpace;
                mapTexture.magFilter = NearestFilter;
                mapTexture.minFilter = NearestFilter;
                monster.traverse((object) => {
                  const mesh = object as import("three").Mesh;
                  if (!mesh.isMesh) return;
                  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                  for (const material of materials) {
                    if (!material) continue;
                    const standard = material as import("three").MeshStandardMaterial;
                    standard.map = mapTexture;
                    standard.needsUpdate = true;
                  }
                });
              }
              engine.attachReaper(monster, idleBuf, walkBuf, hitBuf, randomBuf);
            }
          } catch (error) {
            console.error("Gegner konnten nicht geladen werden:", error);
          }
          try {
            const kit = await loadModel(loader, "/models/medkit.glb", 96, 0);
            if (engine) engine.attachMedkits(kit.scene);
          } catch (error) {
            console.error("Medikits konnten nicht geladen werden:", error);
          }
        }

        if (!engine || dead) {
          engine?.dispose();
          return;
        }
        engineRef.current = engine;
        window.__controlsTest = engine.probe;
        setSnap(engine.snapshot());
        setProgress(100);
        setReady(true);
        setLoadedMap(request.map);
        setBootError(null);
        const activeEngine = engine;
        unsubscribe = activeEngine.subscribe(() => setSnap(activeEngine.snapshot()));
        engine.start();
        completed = true;
        setGate("menu");
        if (wantsStart.current !== null) {
          const keep = wantsStart.current;
          wantsStart.current = null;
          engine.begin(keep, request.difficulty);
        }
        setBoot("Start");
      } catch (error) {
        const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        console.error("Das Spiel konnte nicht geladen werden:", error);
        if (!dead) {
          setBootError(`Laden fehlgeschlagen: ${detail.slice(0, 220)}`);
          setBoot("Laden fehlgeschlagen");
          // Keep the chapter picker open so the failed map can be retried directly.
          setGate("chapter");
        }
      }
    })();

    return () => {
      dead = true;
      loadAbort.abort();
      unsubscribe();
      if (!completed) engine?.dispose();
      draco?.dispose();
    };
  }, [loadRequest?.id]);

  useEffect(() => () => {
    engineRef.current?.dispose();
    engineRef.current = null;
    delete window.__controlsTest;
  }, []);

  const eng = engineRef.current;
  const playing = snap.phase === "intro" || snap.phase === "play" || snap.phase === "beat";
  const rawSpoken = snap.line ?? (snap.reading ? { speaker: snap.reading.title, text: snap.reading.body } : null) ?? snap.blurb ?? (snap.aside ? { speaker: "KIKO", text: snap.aside } : null);
  const spoken = rawSpoken && loadedMap === "katzenelnbogen" && rawSpoken.speaker === "MARIUS"
    ? { ...rawSpoken, speaker: "KIKO" }
    : rawSpoken;

  function startSelectedMap() {
    // Difficulty is selected first; the next screen chooses Epilog or Chapter 1.
    unlockAudio();
    setMapPickerOpen(false);
    setGate("chapter");
  }

  function loadSelectedMap(mapToLoad: MapId) {
    if ((mapToLoad as string) === "bergheim") {
      setBootError("Bergheim ist archiviert und nicht spielbar.");
      setGate("chapter");
      return;
    }
    unlockAudio();
    setSelectedMap(mapToLoad);
    const engine = engineRef.current;
    if (engine && loadedMap === mapToLoad) {
      setBootError(null);
      engine.begin(false, selectedDifficulty);
      setGate("menu");
      return;
    }
    engine?.dispose();
    engineRef.current = null;
    delete window.__controlsTest;
    wantsStart.current = false;
    setReady(false);
    setBootError(null);
    setProgress(2);
    setGate("load");
    setLoadRequest({ id: ++loadSequence.current, map: mapToLoad, difficulty: selectedDifficulty });
  }

  function backFromMapPicker() {
    if (gate === "chapter") {
      setGate("select");
    } else if (gate === "select") {
      setGate("shelf");
      setMapPickerOpen(false);
    } else {
      setMapPickerOpen(false);
    }
  }

  function armStart(keep: boolean) {
    const engine = engineRef.current;
    if (!engine) {
      wantsStart.current = keep;
      setBoot("Gleich, die Karte kommt");
      return;
    }
    engine.begin(keep);
  }

  return (
    <main className="relative flex h-svh w-full items-center justify-center overflow-hidden bg-black text-paper">
      <div className="game-stage relative overflow-hidden bg-asphalt">
      {gate === "brand" ? (
        <BrandBootSequence
          onComplete={() => {
            bootSoundRef.current?.pause();
            bootSoundRef.current = null;
            setGate("intro");
          }}
        />
      ) : null}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none [image-rendering:pixelated]"
      />
      {gate === "shelf" ? <Shelf onPlay={() => setGate("select")} /> : null}
      {gate === "select" || mapPickerOpen ? (
        <DifficultySelection
          selectedDifficulty={selectedDifficulty}
          onSelect={setSelectedDifficulty}
          onStart={startSelectedMap}
          onBack={backFromMapPicker}
          error={bootError}
          controllerManagedByEngine={ready}
          padOn={snap.padOn}
        />
      ) : null}
      {gate === "chapter" ? (
        <ChapterSelection
          selectedMap={selectedMap}
          onSelect={setSelectedMap}
          onConfirm={() => loadSelectedMap(selectedMap)}
          onBack={backFromMapPicker}
          padOn={snap.padOn}
          error={bootError}
        />
      ) : null}

      <header className={`pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-3 ${snap.phase === "title" || snap.phase === "brief" || snap.phase === "cine" || snap.phase === "dying" || snap.phase === "death" ? "hidden" : ""}`}>
        {loadedMap === "katzenelnbogen" || loadedMap === "epilog" ? (
          <Life life={snap.life} />
        ) : (
          <>
            <div className="flex items-center gap-2 bg-asphalt/75 pr-3">
              <img src={gameAsset("/art/marius.jpg")} alt="" className="size-11 object-cover object-top" />
              <div>
                <p className="font-display text-lg font-bold leading-none tracking-widest text-amber">MARIUS</p>
                <p className="font-display text-xs tracking-widest text-muted tabular-nums">
                  {playing || snap.phase === "beat" ? `SA ${snap.clock} · ${GAIT_LABEL[snap.gait]}` : "SECRET TALES"}
                  {playing && snap.customer ? ` · ${snap.index + 1}/${snap.total || 5}` : ""}
                </p>
                <Life life={snap.life} />
              </div>
            </div>
            <div className="pointer-events-auto flex items-center gap-2 bg-asphalt/75 px-2 py-1">
              <IconButton label="Notiz" onClick={() => eng?.openNote()}>
                <BookOpen aria-hidden />
              </IconButton>
              <IconButton label="Inventar" onClick={() => eng?.toggleInv()}>
                <span className="font-display text-[11px] font-bold tracking-widest">I</span>
              </IconButton>
              <IconButton label="Karte" onClick={() => eng?.toggleMap()}>
                <span className="font-display text-[11px] font-bold tracking-widest">M</span>
              </IconButton>
              <IconButton label={snap.muted ? "Ton an" : "Ton aus"} onClick={() => eng?.toggleMute()}>
                {snap.muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
              </IconButton>
            </div>
          </>
        )}
      </header>

      {snap.phase === "title" && gate === "menu" && !mapPickerOpen ? (
        <TitleMenu
          error={bootError}
          onNewGame={() => setMapPickerOpen(true)}
          padOn={snap.padOn}
          controllerManagedByEngine={ready}
        />
      ) : null}

      <BootScreen gate={gate} progress={progress} label={boot} error={bootError} onIntroEnd={endIntro} onPress={pressBoot} />
      <MobileControls engine={eng} active={playing && !snap.paused} testMode={loadedMap === "katzenelnbogen" || loadedMap === "epilog"} />

      {snap.inv && snap.phase !== "title" ? (
        <div className="ps1-hud-text absolute inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
          <div className="relative w-[min(96vw,1000px)] aspect-[16/9] max-h-[88svh]">
            <img src={gameAsset("/images/inventory-panel.webp?v=4")} alt="Inventory" className="absolute inset-0 h-full w-full object-contain [image-rendering:pixelated]" />
            <div className="absolute left-[15.3%] right-[14.8%] top-[26.3%] grid h-[35.7%] grid-cols-3 gap-[1.7%]">
              {snap.slots.map((item, index) => (
                <button
                  key={index}
                  type="button"
                  aria-label={`Inventory slot ${index + 1}`}
                  onClick={() => eng?.pickSlot(index)}
                  className={`relative flex min-w-0 items-center justify-center rounded-sm p-1 text-center font-serif text-[clamp(9px,1.5vw,14px)] text-[#e0e8f2] [text-shadow:0_2px_4px_#000] ${index === snap.slot ? "outline outline-2 outline-offset-[-5px] outline-[#c9d6e8] bg-sky-100/5 shadow-[inset_0_0_18px_rgba(190,210,235,.16),0_0_12px_rgba(170,195,225,.35)]" : "bg-transparent"}`}
                >
                  {item === "med" ? (
                    <span className="border border-[#aebed0]/70 bg-[#101a29]/90 px-2 py-1 font-display text-sm font-bold">+ MEDIKIT</span>
                  ) : null}
                  <span className="absolute -bottom-[1.45rem] left-0 right-0 text-center font-serif text-[clamp(9px,1.3vw,13px)] text-[#bdc9d8] [text-shadow:0_2px_4px_#000]">
                    {item === "med" ? "MEDIKIT" : "EMPTY"}
                  </span>
                </button>
              ))}
            </div>
            <div className="absolute left-[13%] right-[11%] top-[78%] flex h-[14%] items-center justify-center px-3 text-center font-serif text-[clamp(10px,1.7vw,16px)] leading-relaxed text-[#d5dfec] [text-shadow:0_2px_4px_#000]">
              {snap.slots[snap.slot] === "med" ? (
                <div>
                  <p className="font-bold tracking-widest text-[#ffb47d]">MEDIKIT</p>
                  <p>Bandage kit. Restores 30% health. The item is consumed after use.</p>
                  <button type="button" onClick={() => eng?.useItem()} className="mt-2 border border-[#aebed0]/70 bg-[#101a29]/90 px-5 py-1.5 text-xs tracking-widest text-[#e0e8f2]">USE ITEM</button>
                </div>
              ) : (
                <p>Empty inventory slot.</p>
              )}
            </div>
            <button type="button" aria-label="Close inventory" onClick={() => eng?.toggleInv()} className="absolute right-[5%] top-[7%] h-[9%] w-[7%] cursor-pointer bg-transparent text-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c9d6e8]">Close</button>
            <p className="absolute inset-x-0 bottom-[-22px] text-center font-serif text-[10px] tracking-widest text-[#d5dfec]">LEFT / RIGHT SELECT · ENTER / E USE · ESC / I CLOSE</p>
          </div>
        </div>
      ) : null}

      {snap.paused && snap.phase !== "title" ? (
        <PauseMenu
          onResume={() => engineRef.current?.resume()}
          onRestart={() => engineRef.current?.restartRun()}
          onMenu={() => engineRef.current?.quitToMenu()}
          padOn={snap.padOn}
        />
      ) : null}

      {snap.phase === "brief" ? (
        <button
          type="button"
          onClick={() => eng?.advance()}
          className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black px-8 text-center text-[#d7cbb8]"
        >
          <p className="max-w-md font-display text-sm leading-relaxed tracking-wide sm:text-base">
            Marius kommt gerade von der Schicht. Sein Auto hat eine Macke. Aus der Haube kommt schwarzer Qualm.
            So kommt er nicht nach Hause. Er muss zur nächsten Tankstelle laufen.
          </p>
          <p className="mt-8 font-display text-xs tracking-[0.35em] text-[#efe6d6]">WEITER</p>
        </button>
      ) : null}

      {snap.phase === "death" || snap.phase === "fired" || snap.phase === "dawn" ? (
        <End snap={snap} onAgain={() => armStart(snap.phase === "dawn")} onStop={() => eng?.toTitle()} />
      ) : null}

      {playing && snap.lock ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-paper/70 bg-black px-4 py-5 text-center">
            <p className="font-display text-xs tracking-[0.35em] text-amber">SCHLOSS</p>
            <p className="mt-3 text-sm leading-relaxed text-[#d7cbb8]">Mond, Herz, Haus. Die richtige Folge. Sonst springt es zurück.</p>
            <p className="mt-3 min-h-6 font-display text-sm tracking-widest text-paper">{snap.seal || "—"}</p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {(
                [
                  ["mond", "MOND"],
                  ["herz", "HERZ"],
                  ["haus", "HAUS"],
                ] as const
              ).map(([mark, label]) => (
                <button
                  key={mark}
                  type="button"
                  onClick={() => eng?.pressSeal(mark)}
                  className="h-14 touch-manipulation border border-paper/80 font-display text-sm font-bold tracking-widest text-paper"
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-3 min-h-5 text-xs tracking-widest text-amber">{snap.lockHint}</p>
            <button
              type="button"
              onClick={() => eng?.closeLock()}
              className="mt-2 font-display text-xs tracking-[0.28em] text-[#b7aa96]"
            >
              ZURÜCK
            </button>
          </div>
        </div>
      ) : null}

      {playing && snap.load ? (
        <div className="absolute inset-0 z-[60] flex flex-col items-center justify-center bg-black px-6 text-center">
          <p className="font-display text-sm font-bold tracking-[0.28em] text-[#efe6d6] sm:text-base">{snap.load}</p>
          <div className="mt-5 h-3 w-56 border border-[#efe6d6]/70 bg-black sm:w-72">
            <div className="h-full bg-[#8d2a2a]" style={{ width: `${Math.max(4, Math.round(snap.loadBar * 100))}%` }} />
          </div>
        </div>
      ) : null}

      {playing && snap.map ? (
        <button
          type="button"
          onClick={() => eng?.toggleMap()}
          className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#1a1814] p-3"
        >
          <img src={gameAsset("/images/bergheim-map.jpg")} alt="Karte von Bergheim" className="max-h-[88%] max-w-full object-contain" />
          <p className="mt-2 font-display text-[10px] tracking-[0.28em] text-[#d7cbb8]">{snap.padOn ? "B ODER VIEW SCHLIESST" : "M ODER ESC SCHLIESST"}</p>
        </button>
      ) : null}

      {playing && snap.qte > 0 ? (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/55 p-6">
          <div className="w-72 border-2 border-blood bg-black px-4 py-4 text-center">
            <p className="font-display text-sm font-bold tracking-widest text-blood">{snap.padOn ? "A GEDRÜCKT HALTEN" : "A SPAMMEN"}</p>
            <div className="mt-3 h-4 border border-paper/40 bg-black">
              <div className="h-full bg-blood" style={{ width: `${Math.round(snap.qteBar * 100)}%` }} />
            </div>
            <p className="mt-2 font-display text-[10px] tracking-widest text-muted">Wegkommen</p>
          </div>
        </div>
      ) : null}

      {playing && spoken && snap.popup ? (
        <div className="absolute inset-0 z-50 flex items-center justify-center p-6">
          <button
            type="button"
            onClick={() => eng?.advance()}
            className="pointer-events-auto w-full max-w-xl border-2 border-amber bg-black px-6 py-6 text-center"
          >
            <p className="font-display text-xs font-bold tracking-[0.35em] text-amber">{spoken.speaker}</p>
            <p className="mt-4 text-xl leading-relaxed text-paper">{spoken.text}</p>
            <p className="mt-4 font-display text-[10px] tracking-widest text-muted">{snap.padOn ? "A ODER KLICK" : "Leertaste oder Klick"}</p>
          </button>
        </div>
      ) : null}

      {playing && spoken && !snap.popup ? (
        <div className="absolute inset-x-0 bottom-16 z-50 flex justify-center px-4">
          <button
            type="button"
            onClick={() => eng?.advance()}
            className="pointer-events-auto w-full max-w-xl border-2 border-paper/80 bg-black px-5 py-4 text-center shadow-lg"
          >
            <p className="font-display text-xs font-bold tracking-[0.3em] text-amber">{spoken.speaker}</p>
            <p className="mt-2 text-lg leading-relaxed text-paper">{spoken.text}</p>
            <p className="mt-3 font-display text-[10px] tracking-widest text-muted">{snap.padOn ? "A ODER KLICK" : "Leertaste oder Klick"}</p>
          </button>
        </div>
      ) : null}

      {playing && snap.brief ? (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-6" onClick={() => eng?.advance()}>
          <img src={gameAsset("/art/brief.jpg")} alt="Brief" className="max-h-[70%] max-w-md shadow-2xl" />
        </div>
      ) : null}

      {playing && snap.look && !spoken ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-16 z-40 flex justify-center">
          <p className="bg-black/80 px-4 py-2 font-display text-sm font-bold tracking-[0.28em] text-amber">
            {snap.look === "Medikit" ? (snap.padOn ? "A · AUFHEBEN" : "E · AUFHEBEN") : snap.padOn ? "A · UNTERSUCHEN" : "E · UNTERSUCHEN"}
          </p>
        </div>
      ) : null}

      {playing && loadedMap !== "katzenelnbogen" ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col gap-2 p-3">
          <p className="bg-asphalt/75 px-3 py-2 font-display text-[10px] leading-relaxed tracking-widest text-muted sm:text-xs">
            {snap.padOn
              ? `${snap.padXbox ? "XBOX AKTIV" : "CONTROLLER AKTIV"} · LS LAUFEN UND DREHEN · RS GUCKEN · A AKTION · B ZU · X SCHUBSEN · Y HINTEN · RT LAUFEN · LT SCHLEICHEN · VIEW KARTE · RS-KLICK INVENTAR · MENU PAUSE`
              : "W VOR · S ZURÜCK · A D DREHEN · MAUS GUCKEN · M KARTE · I INVENTAR · Q NACH HINTEN · E UNTERSUCHEN · SHIFT LAUFEN · STRG SCHLEICHEN · X SCHUBSEN"}
          </p>
          {snap.customer && snap.phase === "play" && !spoken ? (
            <p className="font-display text-sm tracking-widest text-amber">
              {snap.customer}
              <span className="text-muted"> · {snap.role} · {euro(snap.basket)}</span>
            </p>
          ) : null}
        </div>
      ) : null}

      {snap.note ? <Note portrait={snap.portrait} onClose={() => eng?.closeNote()} /> : null}
      </div>
    </main>
  );
}

const GAIT_LABEL = {
  idle: "STEHEN",
  sneak: "SCHLEICHEN",
  walk: "GEHEN",
  back: "ZURÜCK",
  run: "SPRINT",
  hurt: "VERLETZT",
  shove: "SCHUBSEN",
  die: "STERBEN",
} as const;

function lifeColor(life: number) {
  const p = Math.max(0, Math.min(100, life)) / 100;
  const mix = (a: [number, number, number], b: [number, number, number], t: number) =>
    a.map((v, i) => Math.round(v + (b[i] - v) * t)) as [number, number, number];
  const green: [number, number, number] = [34, 204, 78];
  const yellow: [number, number, number] = [232, 196, 48];
  const red: [number, number, number] = [196, 42, 36];
  const rgb = p >= 0.5 ? mix(yellow, green, (p - 0.5) / 0.5) : mix(red, yellow, p / 0.5);
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function MobileControls({
  engine,
  active,
  testMode,
}: {
  engine: NightEngine | null;
  active: boolean;
  testMode: boolean;
}) {
  const stickRef = useRef<HTMLDivElement>(null);
  const pointerId = useRef<number | null>(null);
  const [thumb, setThumb] = useState({ x: 0, y: 0 });

  useEffect(() => () => {
    engine?.setStick(0, 0);
    engine?.setMobileRun(false);
  }, [engine]);

  const updateStick = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = stickRef.current?.getBoundingClientRect();
    if (!rect) return;
    const radius = rect.width * 0.34;
    const dx = (event.clientX - rect.left - rect.width / 2) / radius;
    const dy = (event.clientY - rect.top - rect.height / 2) / radius;
    const length = Math.max(1, Math.hypot(dx, dy));
    const x = dx / length;
    const y = -dy / length;
    engine?.setStick(x, y);
    setThumb({ x: x * radius * 0.72, y: -y * radius * 0.72 });
  };

  const endStick = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerId.current !== event.pointerId) return;
    pointerId.current = null;
    engine?.setStick(0, 0);
    setThumb({ x: 0, y: 0 });
  };

  const setRun = (event: ReactPointerEvent<HTMLButtonElement>, on: boolean) => {
    event.preventDefault();
    event.stopPropagation();
    if (on) event.currentTarget.setPointerCapture(event.pointerId);
    engine?.setMobileRun(on);
  };

  if (!active || !engine) return null;

  return (
    <div className="mobile-controls" aria-label="Touch-Steuerung">
      <div className="mobile-controls__move">
        <div
          ref={stickRef}
          className="mobile-controls__stick"
          role="group"
          aria-label="Bewegen und drehen"
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            pointerId.current = event.pointerId;
            event.currentTarget.setPointerCapture(event.pointerId);
            updateStick(event);
          }}
          onPointerMove={(event) => {
            if (pointerId.current === event.pointerId) updateStick(event);
          }}
          onPointerUp={endStick}
          onPointerCancel={endStick}
        >
          <span className="mobile-controls__stick-ring" />
          <span
            className="mobile-controls__thumb"
            style={{ transform: `translate(calc(-50% + ${thumb.x}px), calc(-50% + ${thumb.y}px))` }}
          />
        </div>
        <span className="mobile-controls__hint">LINKS BEWEGEN · RECHTS SCHAUEN</span>
      </div>
      <div className="mobile-controls__actions">
        <button
          type="button"
          className="mobile-controls__button mobile-controls__button--run"
          onPointerDown={(event) => setRun(event, true)}
          onPointerUp={(event) => setRun(event, false)}
          onPointerCancel={(event) => setRun(event, false)}
          onLostPointerCapture={() => engine.setMobileRun(false)}
          aria-label="Laufen"
        >
          LAUFEN
        </button>
        {!testMode ? (
          <button type="button" className="mobile-controls__button" onClick={() => engine.context()}>
            AKTION
          </button>
        ) : null}
        <button type="button" className="mobile-controls__button" onClick={() => engine.togglePause()}>
          PAUSE
        </button>
      </div>
    </div>
  );
}

function Life({ life }: { life: number }) {
  const shown = Math.round(Math.max(0, Math.min(100, life)));
  return (
    <div className="mt-1.5 w-52 max-w-[52vw] sm:w-56 md:w-60">
      <div className="relative w-full">
        <img src={gameAsset("/images/health-bar.webp?v=4")} alt="Health" className="block h-auto w-full [image-rendering:pixelated]" />
        <div className="absolute left-[25%] right-[3.5%] top-[45%] h-[34%] overflow-hidden">
          <div className="absolute inset-y-0 right-0 bg-[#05080d]/90" style={{ width: `${100 - shown}%` }} />
        </div>
      </div>
      <span className="mt-[-2px] block text-right font-display text-[11px] font-bold tracking-widest text-[#cbd5e1] tabular-nums">{shown}%</span>
    </div>
  );
}

function Act({
  label,
  hint,
  disabled,
  done,
  useE,
  onClick,
}: {
  label: string;
  hint: string;
  disabled: boolean;
  done?: boolean;
  useE?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`pointer-events-auto min-h-11 shrink-0 touch-manipulation border px-3 py-1 text-left font-display text-sm font-bold tracking-widest disabled:opacity-35 ${done ? "border-amber text-amber" : "border-line bg-counter text-paper"}`}
    >
      {label}
      <span className="mt-0.5 block text-[10px] font-normal tracking-widest text-muted">
        {useE ? `E · ${hint}` : hint}
      </span>
    </button>
  );
}

function Strikes({ n }: { n: number }) {
  return (
    <p className="font-display text-sm tracking-widest text-blood" aria-label={`${n} von 2 Beschwerden`}>
      {"●".repeat(n)}
      {"○".repeat(Math.max(0, 2 - n))}
    </p>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-11 touch-manipulation items-center justify-center border border-line bg-counter text-paper [&_svg]:size-5"
    >
      {children}
    </button>
  );
}

function End({ snap, onAgain, onStop }: { snap: Snapshot; onAgain: () => void; onStop: () => void }) {
  const dawn = snap.phase === "dawn";
  const fired = snap.phase === "fired";
  const dead = snap.phase === "death";
  if (dead) {
    return (
      <section className="absolute inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#190204] px-6 text-center">
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ background: "radial-gradient(ellipse at center, rgba(174, 0, 14, 0.82) 0%, rgba(73, 0, 8, 0.96) 58%, #080102 100%)" }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-30"
          style={{ backgroundImage: "repeating-linear-gradient(0deg, transparent 0 3px, rgba(0,0,0,.42) 4px 5px)" }}
        />
        <div className="absolute inset-x-0 top-0 h-px bg-[#ff3948]/70 shadow-[0_0_24px_8px_rgba(210,0,20,.18)]" />
        <div className="relative z-10 flex flex-col items-center">
          <p className="font-display text-xs font-bold tracking-[0.55em] text-[#ff7a83]">SECRET TALES · SIGNAL VERLOREN</p>
          <h2 className="mt-5 max-w-3xl font-display text-4xl font-black uppercase tracking-[0.12em] text-[#fff0f0] [text-shadow:0_3px_0_#6b0009,0_0_28px_rgba(255,0,28,.55)] sm:text-6xl">
            Du bist gestorben
          </h2>
          <p className="mt-5 font-display text-xs tracking-[0.38em] text-[#ffb2b7]">DIE NACHT IST VORBEI</p>
          <div className="mt-10 flex w-full max-w-sm flex-col gap-3">
            <button
              type="button"
              onClick={onAgain}
              className="h-14 border border-[#ff9098] bg-[#c00d20] px-7 font-display text-lg font-bold tracking-[0.28em] text-white shadow-[0_0_28px_rgba(205,0,25,.35)] transition-colors hover:bg-[#e21a30]"
            >
              NEU STARTEN
            </button>
            <button
              type="button"
              onClick={onStop}
              className="h-12 border border-[#ef737d]/50 bg-black/25 px-7 font-display text-sm tracking-[0.28em] text-[#ffe0e2] transition-colors hover:bg-black/50"
            >
              ZUM MENÜ
            </button>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section className="absolute inset-x-0 bottom-0 z-30 flex flex-col gap-3 bg-gradient-to-t from-asphalt via-asphalt/92 to-transparent p-4 pb-[max(2.25rem,env(safe-area-inset-bottom))] sm:p-8">
      <p className="font-display text-sm font-bold tracking-widest text-blood">
        {dawn ? "MORGEN GRAUT" : fired ? "ZWEITE BESCHWERDE" : "SCHICHTENDE"}
      </p>
      <h2 className="font-display text-4xl font-bold tracking-widest">
        {dawn ? "Er ist noch da." : fired ? "Marius ist raus." : snap.customer}
      </h2>
      <p className="max-w-xl text-lg leading-relaxed">
        {dawn
          ? "Marius dreht den Schlüssel. Auf dem Konto ist immer noch nichts. Aber er atmet, und die Röhre auch."
          : fired
            ? `Zwei Beschwerden, noch vor dem Morgengrauen. Nacht ${snap.night}, in der Lade ${euro(snap.cash)}. Freakware hat ihn schon. Die Tankstelle nicht mehr.`
            : snap.line?.text}
      </p>
      {dawn ? (
        <p className="text-base text-muted">
          Kasse {euro(snap.cash)}. Die anderen waren nur nass, müde oder seltsam.
        </p>
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          data-testid={dawn ? "next-night" : "retry"}
          onClick={onAgain}
          className="h-14 w-full touch-manipulation bg-amber px-6 font-display text-lg font-bold tracking-widest text-amber-ink sm:h-12 sm:w-auto"
        >
          {dawn ? "Nächste Nacht" : "Nochmal"}
        </button>
        <button
          type="button"
          onClick={onStop}
          className="h-14 w-full touch-manipulation border border-line bg-counter px-6 font-display text-lg tracking-widest sm:h-12 sm:w-auto"
        >
          Band aus
        </button>
      </div>
    </section>
  );
}

function Note({ onClose, portrait }: { onClose: () => void; portrait: string | null }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-asphalt/75 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="note-title"
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto border border-line bg-counter px-5 py-5"
      >
        <p className="font-display text-sm tracking-widest text-muted">In der Tasche. Kalte Finger.</p>
        <h2 id="note-title" className="mt-1 font-display text-3xl font-bold tracking-widest">
          Nach Hause
        </h2>
        {portrait ? <img src={portrait} alt="" className="mt-4 h-36 w-full object-cover object-top" /> : null}
        <div className="mt-4 flex flex-col gap-3 text-base leading-relaxed">
          <p>Freakware-Schicht ist aus. Marius will zu seiner Frau. Winternacht, und das Auto hat eine Macke.</p>
          <p>Die Tankstelle hat noch Licht. Er geht hin, weil der Wagen sonst liegen bleibt.</p>
          <p className="text-muted">Sie hat geschrieben: Komm heim. Der Tee steht.</p>
        </div>
        <button
          type="button"
          data-testid="note-close"
          onClick={onClose}
          className="mt-5 h-12 w-full bg-amber font-display text-lg font-bold tracking-widest text-amber-ink"
        >
          Gelesen
        </button>
      </div>
    </div>
  );
}

declare global {
  interface Window {
    __controlsTest?: {
      getYaw: () => number;
      getSpeed: () => number;
      setKeys: (codes: string[]) => void;
    };
  }
}
