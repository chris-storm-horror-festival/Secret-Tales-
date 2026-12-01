import { gameAsset } from "@/game/assets";

export function Shelf({ onPlay }: { onPlay: () => void }) {
  return (
    <section className="fixed inset-0 z-[90] overflow-y-auto bg-[#100c0a] text-[#efe6d6]">
      <div className="mx-auto max-w-3xl px-5 py-8 sm:py-10">
        <p className="font-display text-[10px] tracking-[0.55em] text-[#b7aa96]">WINTERNACHT · HORROR</p>
        <h1 className="mt-3 font-display text-4xl font-black tracking-[0.14em] text-[#ff3b2f] [text-shadow:4px_4px_0_#4a0000] sm:text-6xl">
          SECRET OF
          <br />
          BERGHEIM
        </h1>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#d7cbb8]">
          Marius will nach Hause. Doch zwischen ihm und der Nacht liegen Bergheim, verlassene Straßen und ein neuer Ort: Katzenelnbogen.
        </p>

        <img
          src={gameAsset("/start-menu.jpg")}
          alt="Secret of Bergheim"
          className="mt-6 max-h-[36svh] w-full border border-[#3a2a22] object-cover sm:max-h-[46svh]"
        />

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onPlay}
            className="min-h-12 border border-[#f0d2a0] bg-[#f0d2a0] px-5 py-3 font-display text-xs font-bold tracking-[0.22em] text-black"
          >
            IM BROWSER SPIELEN
          </button>
          <span className="flex min-h-12 items-center border border-[#5a4536] px-4 py-3 font-display text-[10px] tracking-[0.2em] text-[#b7aa96]">
            PC · HANDY · GAMEPAD
          </span>
        </div>

        <dl className="mt-8 grid grid-cols-2 gap-px border border-[#3a2a22] bg-[#3a2a22] text-xs sm:grid-cols-4">
          {[
            ["Status", "Spielbar"],
            ["Hauptspiel", "Bergheim"],
            ["Zusatzkarte", "Katzenelnbogen"],
            ["Steuerung", "Tastatur, Touch"],
          ].map(([key, value]) => (
            <div key={key} className="bg-[#1a1411] px-3 py-3">
              <dt className="font-display text-[10px] tracking-[0.22em] text-[#8a7b6c]">{key}</dt>
              <dd className="mt-1 text-[#efe6d6]">{value}</dd>
            </div>
          ))}
        </dl>

        <h2 className="mt-8 font-display text-xs tracking-[0.35em] text-[#f0d2a0]">STEUERUNG</h2>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#d7cbb8]">
          Am Handy links bewegen und drehen, rechts die Kamera wischen. Auf dem Computer mit WASD laufen, mit Shift sprinten und mit der Maus schauen.
        </p>
      </div>
    </section>
  );
}
