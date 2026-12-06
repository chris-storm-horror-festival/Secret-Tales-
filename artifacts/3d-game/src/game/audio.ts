import { gameAsset } from "@/game/assets";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfx: GainNode | null = null;
let started = false;
let muted = false;
let bound = false;

let musicLevel = 0.8;
let sfxLevel = 0.8;

function loadLevels() {
  if (typeof window === "undefined") return;
  try {
    // Reset legacy zero-volume values once for the Secret Tales menu release.
    // From then on, keep the player's own slider choices.
    const defaultsVersion = localStorage.getItem("secret-tales-audio-defaults");
    if (defaultsVersion !== "4") {
      musicLevel = 0.8;
      sfxLevel = 0.8;
      localStorage.setItem("bergheim-music", "0.8");
      localStorage.setItem("bergheim-sfx", "0.8");
      localStorage.setItem("secret-tales-audio-defaults", "4");
      return;
    }
    const storedMusic = localStorage.getItem("bergheim-music");
    const storedEffects = localStorage.getItem("bergheim-sfx");
    musicLevel = storedMusic === null ? 0.8 : Math.min(1, Math.max(0, Number(storedMusic) || 0));
    sfxLevel = storedEffects === null ? 0.8 : Math.min(1, Math.max(0, Number(storedEffects) || 0));
  } catch {
    // Private mode can block storage. Keep the 80% defaults.
    musicLevel = 0.8;
    sfxLevel = 0.8;
  }
}

function ensure(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    loadLevels();
    ctx = new AudioContext({ latencyHint: "interactive" });
    master = ctx.createGain();
    sfx = ctx.createGain();
    master.gain.value = 0.9;
    sfx.gain.value = sfxLevel;
    sfx.connect(master);
    master.connect(ctx.destination);
    const audio = ctx;
    steps = [3, 4, 6, 7].map((step) => crunchBuffer(audio, step));
  }
  if (!bound) {
    bound = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && ctx?.state === "suspended") {
        void ctx.resume();
      }
    });
  }
  return ctx;
}

function crunchBuffer(audio: AudioContext, step: number) {
  const frames = Math.floor(audio.sampleRate * 0.11);
  const buffer = audio.createBuffer(1, frames, audio.sampleRate);
  const data = buffer.getChannelData(0);
  let hold = 0;
  for (let i = 0; i < frames; i++) {
    if (i % step === 0) hold = Math.random() * 2 - 1;
    const env = Math.exp(-i / (frames * 0.22));
    data[i] = hold * env * (0.65 + 0.35 * Math.sin(i * 0.37));
  }
  return buffer;
}

function noiseBuffer(audio: AudioContext, seconds: number, step: number) {
  const frames = Math.floor(audio.sampleRate * seconds);
  const buffer = audio.createBuffer(1, frames, audio.sampleRate);
  const data = buffer.getChannelData(0);
  let hold = 0;
  for (let i = 0; i < frames; i++) {
    if (i % step === 0) hold = Math.random() * 2 - 1;
    data[i] = hold;
  }
  return buffer;
}

function startBed() {
  const audio = ensure();
  if (!audio || !master || started) return;
  started = true;

  const windSrc = audio.createBufferSource();
  windSrc.buffer = noiseBuffer(audio, 2.4, 5);
  windSrc.loop = true;
  const windFilter = audio.createBiquadFilter();
  windFilter.type = "bandpass";
  windFilter.frequency.value = 520;
  windFilter.Q.value = 0.7;
  const windGain = audio.createGain();
  windGain.gain.value = 0;
  windSrc.connect(windFilter);
  windFilter.connect(windGain);
  windGain.connect(master);
  windSrc.start();
  windGain.gain.setTargetAtTime(0, audio.currentTime, 0.2);
  holdBed(windGain, 0.006);

  const gust = audio.createOscillator();
  const gustGain = audio.createGain();
  gust.type = "sine";
  gust.frequency.value = 0.09;
  gustGain.gain.value = 180;
  gust.connect(gustGain);
  gustGain.connect(windFilter.frequency);
  gust.start();

  const snowSrc = audio.createBufferSource();
  snowSrc.buffer = noiseBuffer(audio, 1.7, 11);
  snowSrc.loop = true;
  const snowFilter = audio.createBiquadFilter();
  snowFilter.type = "highpass";
  snowFilter.frequency.value = 1400;
  const snowGain = audio.createGain();
  snowGain.gain.value = 0;
  snowSrc.connect(snowFilter);
  snowFilter.connect(snowGain);
  snowGain.connect(master);
  snowSrc.start();
  snowGain.gain.setTargetAtTime(0, audio.currentTime, 0.2);
  holdBed(snowGain, 0.008);

  const rumble = audio.createOscillator();
  const rumble2 = audio.createOscillator();
  const rumbleGain = audio.createGain();
  rumble.type = "sine";
  rumble2.type = "triangle";
  rumble.frequency.value = 46;
  rumble2.frequency.value = 47.4;
  rumbleGain.gain.value = 0;
  rumble.connect(rumbleGain);
  rumble2.connect(rumbleGain);
  rumbleGain.connect(master);
  rumble.start();
  rumble2.start();
  rumbleGain.gain.setTargetAtTime(0, audio.currentTime, 0.2);
  holdBed(rumbleGain, 0.004);

  steps = [3, 4, 6, 7].map((step) => crunchBuffer(audio, step));
  void startWind(audio);
}

let steps: AudioBuffer[] = [];
let stepClock = 0;
let stepPick = 0;
let windReady = false;
const beds: { gain: GainNode; base: number }[] = [];
let ambienceOn = false;

function holdBed(gain: GainNode, base: number) {
  beds.push({ gain, base });
  const audio = ctx;
  if (!audio) return;
  gain.gain.setTargetAtTime(ambienceOn && !muted ? base : 0, audio.currentTime, 0.5);
}

export function setAmbience(active: boolean) {
  ambienceOn = active;
  const audio = ctx;
  if (!audio) return;
  for (const bed of beds) bed.gain.gain.setTargetAtTime(active && !muted ? bed.base : 0, audio.currentTime, 0.4);
}

async function startWind(audio: AudioContext) {
  if (windReady || !master) return;
  windReady = true;
  const files = ["/audio/wind-2.mp3", "/audio/wind-1.mp3", "/audio/wind-3.mp3"].map(gameAsset);
  const gains = [0.07, 0.028, 0.018];
  for (let i = 0; i < files.length; i++) {
    try {
      const res = await fetch(files[i]);
      if (!res.ok) continue;
      const buffer = await audio.decodeAudioData(await res.arrayBuffer());
      const src = audio.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = audio.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      gain.connect(master);
      src.start();
      holdBed(gain, gains[i]);
    } catch {
      // A missing wind loop must not stop the rest of the bed.
    }
  }
}

export type FootstepSurface = "default" | "grass" | "metal" | "wood" | "carpet" | "blood";

export function classifyFootstepSurface(label: string): FootstepSurface {
  const value = label.toLowerCase();
  if (/carpet|teppich|rug/.test(value)) return "carpet";
  if (/blood|blut|slime/.test(value)) return "blood";
  if (/grass|gras|lawn|meadow|wiese/.test(value)) return "grass";
  if (/metal|metall|steel|iron|grate|gitter|rail/.test(value)) return "metal";
  if (/wood|holz|plank|planke|timber|board/.test(value)) return "wood";
  // Snow, asphalt, concrete, stone, gravel and unlabelled floors use the
  // neutral hard-floor samples supplied in the pack.
  return "default";
}

export function stepFeet(
  gait: string,
  dt: number,
  getSurface: FootstepSurface | (() => FootstepSurface) = "default",
) {
  if (gait === "idle" || gait === "shove") {
    stepClock = Math.min(stepClock, 0.12);
    return;
  }
  const audio = ensure();
  if (!audio || !sfx || muted || steps.length === 0) return;
  const interval = gait === "run" ? 0.32 : gait === "sneak" ? 0.58 : gait === "back" ? 0.5 : 0.44;
  stepClock += dt;
  if (stepClock < interval) return;
  stepClock = 0;

  const surface = typeof getSurface === "function" ? getSurface() : getSurface;
  const variant = gait === "run" ? "hard" : "soft";
  const footstepClip = FOOTSTEP_SOUNDS[surface]?.[variant] ?? FOOTSTEP_SOUNDS.default[variant];
  const packedFootstep = clipCache.get(footstepClip.url);
  if (packedFootstep) {
    const src = audio.createBufferSource();
    const gain = audio.createGain();
    src.buffer = packedFootstep;
    src.playbackRate.value = (gait === "run" ? 1.08 : gait === "sneak" ? 0.84 : 0.96) + Math.random() * 0.05;
    gain.gain.value = gait === "sneak" ? 0.22 : gait === "run" ? 0.48 : 0.34;
    src.connect(gain);
    gain.connect(sfx);
    src.start(0, footstepClip.offset ?? 0, footstepClip.duration);
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
    };
    return;
  }

  // Keep the procedural crunch as a fallback while pack samples preload or
  // when a browser cannot decode an individual MP3.
  const src = audio.createBufferSource();
  src.buffer = steps[stepPick % steps.length];
  stepPick += 1;
  src.playbackRate.value = (gait === "run" ? 1.18 : gait === "sneak" ? 0.74 : 0.92) + Math.random() * 0.08;
  const filter = audio.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = gait === "run" ? 2800 : 2200;
  const gain = audio.createGain();
  gain.gain.value = gait === "sneak" ? 0.16 : gait === "run" ? 0.34 : 0.24;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(sfx);
  src.start();
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
}

export async function unlockAudio(): Promise<void> {
  try {
    const audio = ensure();
    if (!audio) return;

    // Resume synchronously from the user's gesture, then start playback only
    // after the browser confirms that the AudioContext is actually running.
    if (audio.state !== "running") await audio.resume();
    if (audio.state !== "running") return;

    startBed();
    void preloadSfx();
    // Music is deliberately not started by the boot gesture. LastStop starts
    // the menu soundtrack only after the PSX/NEXA boot and title intro finish.
  } catch {
    // Autoplay may still be blocked. A later real user gesture can retry.
  }
}

let watchingPad = false;

export function followPadAudio() {
  if (watchingPad) return;
  watchingPad = true;
  const tick = () => {
    const pads = navigator.getGamepads?.();
    let down = false;
    if (pads) {
      for (const pad of pads) {
        if (pad?.connected && pad.buttons.some((button) => button.pressed || button.value > 0.4)) down = true;
      }
    }
    if (down) {
      const audio = ensure();
      if (audio?.state === "suspended") {
        void audio.resume().then(() => {
          if (audio.state === "running") unlockAudio();
        }).catch(() => {});
      } else unlockAudio();
    }
    if (!ctx || ctx.state !== "running") requestAnimationFrame(tick);
    else watchingPad = false;
  };
  requestAnimationFrame(tick);
}

export function setMuted(next: boolean) {
  muted = next;
  const audio = ctx;
  if (!audio || !master) return;
  master.gain.setTargetAtTime(next ? 0 : 0.9, audio.currentTime, 0.04);
  if (next) stopMusic();
  else if (musicReady) void (musicBoss ? playTrack(BOSS, true, ++musicGen) : nextRandom());
}

export function isMuted() {
  return muted;
}

const TITLE_STING = `${gameAsset("/audio/title-sound.mp3")}?v=3`;
let titleBuf: AudioBuffer | null = null;
let stingHold = false;

export function preloadTitleSting() {
  const audio = ensure();
  if (!audio || titleBuf) return;
  void fetch(TITLE_STING)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .then((raw) => (raw ? audio.decodeAudioData(raw) : null))
    .then((buf) => {
      if (buf) titleBuf = buf;
    })
    .catch(() => {});
}

export function playTitleSting(): Promise<void> {
  const audio = ensure();
  if (!audio || !master || muted) return Promise.resolve();
  void audio.resume().catch(() => {});
  stingHold = true;
  musicGen += 1;
  stopMusic();
  musicReady = false;
  const run = (buf: AudioBuffer) =>
    new Promise<void>((resolve) => {
      const src = audio.createBufferSource();
      const gain = audio.createGain();
      gain.gain.value = 1.4;
      src.buffer = buf;
      src.connect(gain);
      gain.connect(master!);
      src.onended = () => {
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // Already torn down.
        }
        resolve();
      };
      try {
        src.start();
      } catch {
        resolve();
      }
    });
  if (titleBuf) return run(titleBuf);
  return fetch(TITLE_STING)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .then((raw) => (raw ? audio.decodeAudioData(raw) : null))
    .then((buf) => {
      if (!buf) return;
      titleBuf = buf;
      return run(buf);
    })
    .catch(() => undefined);
}

export function endTitleSting() {
  stingHold = false;
}

export function playBootTone(kind: "mark" | "title") {
  const audio = ensure();
  if (!audio || !master || muted) return;
  if (audio.state === "suspended") return;
  const bus = master;
  const now = audio.currentTime;
  const notes = kind === "mark" ? [220, 277, 370] : [130, 196, 262];
  notes.forEach((freq, index) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = kind === "mark" ? "triangle" : "sine";
    osc.frequency.value = freq;
    const start = now + index * 0.11;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.07, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(start);
    osc.stop(start + 0.9);
  });
}

type PartialTone = {
  freq: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  delay?: number;
};

function tone(partials: PartialTone[]) {
  const audio = ensure();
  if (!audio || !sfx || muted) return;
  const now = audio.currentTime;
  for (const p of partials) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = p.type ?? "sine";
    osc.frequency.value = p.freq;
    const t = now + (p.delay ?? 0);
    const peak = p.gain ?? 0.06;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + p.dur);
    osc.connect(gain);
    gain.connect(sfx);
    osc.start(t);
    osc.stop(t + p.dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }
}

export function playChime() {
  tone([
    { freq: 784, dur: 0.18, gain: 0.045 },
    { freq: 1174, dur: 0.26, gain: 0.035, delay: 0.1 },
  ]);
}

export function playStamp() {
  tone([
    { freq: 180, dur: 0.08, type: "square", gain: 0.03 },
    { freq: 420, dur: 0.05, type: "triangle", gain: 0.04, delay: 0.01 },
  ]);
}

export function playRegister() {
  tone([
    { freq: 1568, dur: 0.09, gain: 0.04 },
    { freq: 2093, dur: 0.14, gain: 0.03, delay: 0.06 },
    { freq: 120, dur: 0.12, type: "triangle", gain: 0.04 },
  ]);
}

export function playThunk() {
  tone([
    { freq: 90, dur: 0.16, type: "sawtooth", gain: 0.03 },
    { freq: 140, dur: 0.1, type: "triangle", gain: 0.03, delay: 0.02 },
  ]);
}

export function playDread() {
  tone([
    { freq: 55, dur: 1.4, type: "sawtooth", gain: 0.04 },
    { freq: 82, dur: 1.2, type: "triangle", gain: 0.03, delay: 0.05 },
    { freq: 41, dur: 1.6, type: "sine", gain: 0.05, delay: 0.1 },
  ]);
}

const CLIPS = {
  menuOpen: gameAsset("/audio/sfx/menu-open.wav"),
  startGame: gameAsset("/audio/sfx/menu-open.wav"),
  menuClose: gameAsset("/audio/sfx/menu-close.wav"),
  menuClick: gameAsset("/audio/sfx/menu-click.wav"),
  pickup: gameAsset("/audio/sfx/pickup.wav"),
  wrong: gameAsset("/audio/sfx/wrong.wav"),
  solved: gameAsset("/audio/sfx/solved.wav"),
  phone: gameAsset("/audio/sfx/phone.wav"),
  impact: gameAsset("/audio/sfx/impact.wav"),
  blood: gameAsset("/audio/sfx/blood.wav"),
  blood2: gameAsset("/audio/sfx/blood2.wav"),
  door: gameAsset("/audio/sfx/door-open.wav"),
  slam: gameAsset("/audio/sfx/door-slam.wav"),
  key: gameAsset("/audio/sfx/door-key.wav"),
  breath: gameAsset("/audio/sfx/demon-breath.wav"),
} as const;

export type ClipName = keyof typeof CLIPS;

const packAsset = (name: string) => gameAsset(`/audio/soundpack/SH-Sound/${name}`);

type PackedAudioClip = {
  url: string;
  offset?: number;
  duration?: number;
};

const packClip = (name: string, offset: number, duration: number): PackedAudioClip => ({
  url: packAsset(name),
  offset,
  duration,
});

// Pack clips are trimmed to their audible part. Many source MP3s contain
// several hundred milliseconds of leading/trailing silence.
const PACK_CLIPS: Partial<Record<ClipName, PackedAudioClip[]>> = {
  menuClick: [
    packClip("SH Menu Blip 01.mp3", 0.22, 0.13),
    packClip("SH Menu Blip 02.mp3", 0.29, 0.34),
    packClip("SH Menu Blip 03.mp3", 0.27, 0.13),
    packClip("SH Menu Blip 04.mp3", 0.05, 0.43),
    packClip("SH Menu Blip 05.mp3", 0.12, 0.14),
  ],
  startGame: [packClip("SH Start Game.mp3", 0.13, 2.7)],
  menuClose: [
    packClip("SH Map Open Close.mp3", 0.33, 0.56),
    packClip("SH Menu Blip 04.mp3", 0.05, 0.43),
  ],
  phone: [
    packClip("SH Phone Pick Up.mp3", 0.07, 2.65),
    packClip("SH Phone.mp3", 0.36, 2.67),
  ],
  door: [
    packClip("SH Door Open 01.mp3", 0.12, 1.16),
    packClip("SH Door Open 02.mp3", 0.08, 0.48),
    packClip("SH Door Open 03.mp3", 0.30, 1.2),
    packClip("SH Door Open 05.mp3", 0.18, 0.87),
  ],
  slam: [
    packClip("SH Door Close 01.mp3", 0.10, 0.72),
    packClip("SH Door Close 03.mp3", 0.05, 0.65),
    packClip("SH Door Close 05.mp3", 0.05, 0.74),
  ],
  key: [
    packClip("SH Door Unlock 01.mp3", 0.11, 0.37),
    packClip("SH Used Key 01.mp3", 0.22, 0.38),
    packClip("SH Used Key 02.mp3", 0.04, 0.66),
    packClip("SH Used Key 03.mp3", 0.30, 0.56),
  ],
  wrong: [
    { url: packAsset("SH Door Locked.mp3") },
    { url: packAsset("SH Door Jammed.mp3") },
  ],
  solved: [
    { url: packAsset("SH Door Unlock 02.mp3") },
    { url: packAsset("SH Insert Medallion Into Clocktower.mp3") },
  ],
  impact: [
    { url: packAsset("SH Harry Run Into Wall.mp3") },
    { url: packAsset("SH Crash 01.mp3") },
    { url: packAsset("SH Crash 02.mp3") },
  ],
  blood: [
    { url: packAsset("SH Harry Grunt.mp3") },
    { url: packAsset("SH Harry Fall Down.mp3") },
  ],
  blood2: [
    { url: packAsset("SH Harry Grunt.mp3") },
    { url: packAsset("SH Acid On the Hand.mp3") },
  ],
};

const FOOTSTEP_SOUNDS: Record<FootstepSurface, { soft: PackedAudioClip; hard: PackedAudioClip }> = {
  default: {
    soft: packClip("SH Footstep Soft.mp3", 0.10, 0.23),
    hard: packClip("SH Footstep Hard.mp3", 0.09, 0.20),
  },
  grass: {
    soft: packClip("SH Footstep Grass Soft.mp3", 0.20, 0.20),
    hard: packClip("SH Footstep Grass Hard.mp3", 0.23, 0.31),
  },
  metal: {
    soft: packClip("SH Footstep Metal Soft.mp3", 0.21, 0.34),
    hard: packClip("SH Footstep Metal Hard.mp3", 0.17, 0.40),
  },
  wood: {
    soft: packClip("SH Footstep Wood Soft.mp3", 0.13, 0.36),
    hard: packClip("SH Footstep Wood Hard.mp3", 0.10, 0.42),
  },
  carpet: {
    soft: packClip("SH Footstep Carpet Soft.mp3", 0.31, 0.21),
    hard: packClip("SH Footstep Carpet Hard.mp3", 0.16, 0.30),
  },
  blood: {
    soft: packClip("SH Footstep Blood Soft.mp3", 0.27, 0.25),
    hard: packClip("SH Footstep Blood Hard.mp3", 0.11, 0.46),
  },
};

const MENU: Partial<Record<ClipName, { offset: number; dur: number; gain: number }>> = {
  menuClick: { offset: 0.22, dur: 0.52, gain: 2.35 },
  menuOpen: { offset: 0.08, dur: 0.52, gain: 3.15 },
  menuClose: { offset: 0.4, dur: 0.58, gain: 2.55 },
};

const clipCache = new Map<string, AudioBuffer>();
let breathSrc: AudioBufferSourceNode | null = null;
let breathGain: GainNode | null = null;
let breathWant = 0;
let breathBusy = false;

function stopBreath() {
  breathWant = 0;
  const src = breathSrc;
  const gain = breathGain;
  breathSrc = null;
  breathGain = null;
  if (gain) {
    try {
      gain.gain.cancelScheduledValues(0);
      gain.gain.value = 0;
    } catch {
      // The node can already be closed.
    }
  }
  if (src) {
    try {
      src.stop();
    } catch {
      // Already stopped.
    }
    try {
      src.disconnect();
    } catch {
      // Already disconnected.
    }
  }
}

export function musicLevelNow() {
  return musicLevel;
}

export function sfxLevelNow() {
  return sfxLevel;
}

export function setMusicLevel(value: number) {
  musicLevel = Math.min(1, Math.max(0, value));
  try {
    localStorage.setItem("bergheim-music", String(musicLevel));
  } catch {
    // Ignore storage failures.
  }
  applyMusicGain();
}

export function setSfxLevel(value: number) {
  sfxLevel = Math.min(1, Math.max(0, value));
  try {
    localStorage.setItem("bergheim-sfx", String(sfxLevel));
  } catch {
    // Ignore storage failures.
  }
  if (sfx) sfx.gain.value = sfxLevel;
}

function applyMusicGain() {
  if (!musicGain) return;
  musicGain.gain.value = (musicBoss ? 1.85 : 1.15) * musicLevel;
}

export function playClip(name: ClipName, peak = 0.72) {
  const audio = ensure();
  if (!audio || !sfx || muted) return;
  if (audio.state === "suspended") void audio.resume().catch(() => {});
  const choices = PACK_CLIPS[name];
  const packedChoice = choices?.[Math.floor(Math.random() * choices.length)];
  const url = packedChoice?.url ?? CLIPS[name];
  const fallbackUrl = CLIPS[name];
  const now = audio.currentTime;
  const play = (buf: AudioBuffer) => {
    if (!sfx || muted) return;
    const src = audio.createBufferSource();
    src.buffer = buf;
    const gain = audio.createGain();
    const spec = packedChoice ? undefined : MENU[name];
    const usable = Boolean(spec && buf.duration > spec.offset + 0.2);
    const loud = usable && spec ? spec.gain : spec ? 1.15 : peak;
    gain.gain.setValueAtTime(loud, now);
    if (usable && spec) {
      gain.gain.setValueAtTime(loud, now + Math.max(0, spec.dur - 0.05));
      gain.gain.linearRampToValueAtTime(0.0001, now + spec.dur);
    }
    src.connect(gain);
    gain.connect(sfx);
    const menuSound = name === "menuClick" || name === "menuOpen" || name === "menuClose";
    if (menuSound && menuVoice) {
      try { menuVoice.stop(); } catch { /* already stopped */ }
    }
    if (packedChoice?.duration !== undefined) {
      src.start(now, packedChoice.offset ?? 0, packedChoice.duration);
    } else if (usable && spec) {
      src.start(now, spec.offset, spec.dur);
    } else {
      src.start(now);
    }
    if (menuSound) menuVoice = src;
    src.onended = () => {
      if (menuVoice === src) menuVoice = null;
      src.disconnect();
      gain.disconnect();
    };
  };
  const hit = clipCache.get(url);
  if (hit) {
    play(hit);
    return;
  }
  play(uiClick(audio));
  void loadClip(audio, url).then((buf) => {
    if (buf) {
      play(buf);
      return;
    }
    if (url !== fallbackUrl) {
      void loadClip(audio, fallbackUrl).then((fallback) => {
        if (fallback) play(fallback);
      });
    }
  });
}

let menuVoice: AudioBufferSourceNode | null = null;

function uiClick(audio: AudioContext) {
  if (clickBuf) return clickBuf;
  const frames = Math.floor(audio.sampleRate * 0.045);
  const buffer = audio.createBuffer(1, frames, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) {
    const env = Math.exp(-i / (frames * 0.18));
    data[i] = (Math.random() * 2 - 1) * env * 0.85;
  }
  clickBuf = buffer;
  return buffer;
}

let clickBuf: AudioBuffer | null = null;

export function preloadSfx() {
  const audio = ensure();
  if (!audio) return;
  const packClips = Object.values(PACK_CLIPS).flat().map((clip) => clip.url);
  const footsteps = Object.values(FOOTSTEP_SOUNDS).flatMap((surface) => [surface.soft.url, surface.hard.url]);
  for (const url of new Set([...Object.values(CLIPS), ...packClips, ...footsteps])) {
    void loadClip(audio, url);
  }
}

async function loadClip(audio: AudioContext, url: string) {
  const hit = clipCache.get(url);
  if (hit) return hit;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await audio.decodeAudioData(await res.arrayBuffer());
    clipCache.set(url, buf);
    return buf;
  } catch {
    return null;
  }
}

export function setMonsterBreath(amount: number) {
  const audio = ensure();
  if (!audio || !sfx) return;
  const loud = muted ? 0 : Math.min(1, Math.max(0, amount));
  breathWant = loud;
  if (loud <= 0.02) {
    stopBreath();
    return;
  }
  if (breathSrc && breathGain) {
    breathGain.gain.setTargetAtTime(loud * 0.5, audio.currentTime, 0.06);
    return;
  }
  if (breathBusy) return;
  breathBusy = true;
  void loadClip(audio, CLIPS.breath).then((buf) => {
    breathBusy = false;
    if (!buf || breathSrc || !sfx || muted || breathWant <= 0.02) return;
    breathGain = audio.createGain();
    breathGain.gain.value = 0.0001;
    breathGain.connect(sfx);
    const src = audio.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(breathGain);
    src.start();
    breathSrc = src;
    breathGain.gain.setTargetAtTime(breathWant * 0.5, audio.currentTime, 0.08);
  });
}

const TRACKS = [1, 2, 3, 4, 5, 6].map((track) => gameAsset(`/audio/music/${track}.mp3`));
const BOSS = gameAsset("/audio/music/boss.mp3");
let musicGain: GainNode | null = null;
let musicSrc: AudioBufferSourceNode | null = null;
let musicBoss = false;
let musicReady = false;
let musicGen = 0;
const musicCache = new Map<string, AudioBuffer>();
let musicStartTask: Promise<void> | null = null;

async function loadTrack(audio: AudioContext, url: string): Promise<AudioBuffer | null> {
  const hit = musicCache.get(url);
  if (hit) return hit;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await audio.decodeAudioData(await res.arrayBuffer());
    musicCache.set(url, buf);
    return buf;
  } catch {
    return null;
  }
}

function stopMusic() {
  if (musicSrc) {
    try { musicSrc.stop(); } catch { /* already stopped */ }
    musicSrc.disconnect();
    musicSrc = null;
  }
}

async function playTrack(url: string, loop: boolean, gen: number) {
  const audio = ensure();
  if (!audio || !master || muted) return;
  if (!musicGain) {
    musicGain = audio.createGain();
    musicGain.gain.value = 1.15 * musicLevel;
    musicGain.connect(master);
  }
  const buf = await loadTrack(audio, url);
  // Intro preloading is allowed while autoplay is locked, but do not schedule
  // a source until the first gesture has successfully resumed the context.
  if (audio.state !== "running") return;
  if (gen !== musicGen || !buf || muted || stingHold || loop !== musicBoss) return;
  stopMusic();
  const src = audio.createBufferSource();
  src.buffer = buf;
  src.loop = loop;
  src.connect(musicGain);
  src.start();
  musicSrc = src;
  if (!loop) {
    src.onended = () => {
      if (musicSrc === src && !musicBoss) void nextRandom();
    };
  }
}

async function nextRandom(gen?: number) {
  if (stingHold || musicBoss || muted) return;
  const ticket = gen ?? ++musicGen;
  if (ticket !== musicGen) return;
  const url = TRACKS[Math.floor(Math.random() * TRACKS.length)];
  await playTrack(url, false, ticket);
}

export async function startMusic() {
  if (stingHold) return;
  musicReady = true;
  musicBoss = false;
  if (musicSrc) return;
  // Make startMusic idempotent. The intro, first user gesture and engine boot
  // can all request music in quick succession; they must share one track load.
  if (musicStartTask) return musicStartTask;

  const gen = ++musicGen;
  musicStartTask = (async () => {
    await nextRandom(gen);
    if (!musicSrc && !musicBoss && !muted && !stingHold) {
      // Retry once if the selected asset could not be decoded or fetched.
      await nextRandom(++musicGen);
    }
  })().finally(() => {
    musicStartTask = null;
  });
  return musicStartTask;
}

export function bossOn() {
  return musicBoss;
}

export function setBossMusic(on: boolean) {
  if (on === musicBoss) {
    if (on && musicReady && !musicSrc) void playTrack(BOSS, true, ++musicGen);
    return;
  }
  musicBoss = on;
  const gen = ++musicGen;
  applyMusicGain();
  stopMusic();
  if (!musicReady) return;
  if (on) void playTrack(BOSS, true, gen);
  else void nextRandom(gen);
}
