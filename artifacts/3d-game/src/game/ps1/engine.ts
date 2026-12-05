import * as THREE from "three";
import { gameAsset } from "@/game/assets";
import {
  buildShift,
  clockLabel,
  readBest,
  readCopy,
  writeBest,
  type Best,
  type Encounter,
  type ReadKind,
  type TestId,
} from "@/game/data";
import { bossOn, classifyFootstepSurface, followPadAudio, isMuted, playChime, playClip, playDread, playRegister, playStamp, playThunk, setAmbience, setBossMusic, setMonsterBreath, setMuted, stepFeet, unlockAudio, type FootstepSurface } from "@/game/audio";
import { makeActor, stepMarius, swing, type Actor, type Gait } from "@/game/ps1/actors";
import { disposePs1, ps1, ps1Image, applyPs1, snapUniform } from "@/game/ps1/mat";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { buildStation, SHELTERS, stepSmoke, type Block } from "@/game/ps1/world";
import { areaOf, type Anchors, type AreaId, type MapPack } from "@/game/ps1/mapload";
import { BLEND_CAMS, BLEND_LIGHTS } from "@/game/ps1/blendcams";
import { FINDS, MEDKIT_SPOTS, SPOTS, type Spot } from "@/game/ps1/spots";
import { CombatSystem, EnemyBrain, EnemyPerception, EnvironmentController, type EnvironmentProfileId } from "@/game/engine2";

export type Phase = "title" | "brief" | "cine" | "intro" | "play" | "beat" | "dying" | "death" | "fired" | "dawn";
export type Difficulty = "easy" | "normal" | "hard";
const DAMAGE_MULTIPLIER: Record<Difficulty, number> = { easy: 0.65, normal: 1, hard: 1.65 };

export type GfxLevel = "low" | "mid" | "high";

const GFX_KEY = "secret-tales-ps1-gfx";
export type MistLevel = "low" | "normal" | "high" | "ultra";
const MIST_KEY = "secret-tales-mist";
const MIST_COUNTS: Record<MistLevel, number> = { low: 18, normal: 30, high: 44, ultra: 58 };
export const MIST_LABEL: Record<MistLevel, string> = {
  low: "WENIG",
  normal: "NORMAL",
  high: "STARK",
  ultra: "SEHR STARK",
};
const mistWatch = new Set<(level: MistLevel) => void>();
export function mistLevel(): MistLevel {
  try {
    const saved = localStorage.getItem(MIST_KEY);
    if (saved === "low" || saved === "normal" || saved === "high" || saved === "ultra") return saved;
  } catch {}
  return "high";
}
export function storeMist(level: MistLevel) {
  try { localStorage.setItem(MIST_KEY, level); } catch {}
  for (const fn of mistWatch) fn(level);
}
const GFX = {
  low: { w: 320, h: 240, fog: 14, far: 30, rain: 120 },
  mid: { w: 480, h: 360, fog: 24, far: 46, rain: 560 },
  high: { w: 640, h: 480, fog: 28, far: 58, rain: 700 },
} as const;
function isXboxGamepad(pad: Gamepad | null) {
  if (!pad) return false;
  const id = (pad.id ?? "").toLowerCase();
  return /xbox|xinput|045e|microsoft/.test(id) || (/xbox/i.test(navigator.userAgent) && pad.mapping === "standard");
}

const gfxWatch = new Set<(level: GfxLevel) => void>();

export function gfxLevel(): GfxLevel {
  try {
    const saved = localStorage.getItem(GFX_KEY);
    if (saved === "low" || saved === "mid" || saved === "high") return saved;
  } catch {
    // Private mode can block storage. Medium is the fallback.
  }
  return "low";
}

export function storeGfx(level: GfxLevel) {
  try {
    localStorage.setItem(GFX_KEY, level);
  } catch {
    // The running game still applies the choice.
  }
  for (const fn of gfxWatch) fn(level);
}

export const GFX_LABEL: Record<GfxLevel, string> = { 
  low: "(PlayStation 1)", 
  mid: "(PlayStation 2)", 
  high: "(Hacker PlayStation Jailbreak)" 
};

export type DrawLevel = "low" | "mid" | "high";
const DRAW_KEY = "bergheim-draw";
const DRAW_REACH: Record<DrawLevel, number> = { low: 20, mid: 30, high: 42 };
export const DRAW_LABEL: Record<DrawLevel, string> = { low: "LOW", mid: "STANDARD", high: "HOCH" };
const drawWatch = new Set<(meters: number) => void>();

export function drawLevel(): DrawLevel {
  try {
    const saved = localStorage.getItem(DRAW_KEY);
    if (saved === "low" || saved === "mid" || saved === "high") return saved;
  } catch {
    // Private mode can block storage.
  }
  return "mid";
}

export function storeDraw(level: DrawLevel) {
  try {
    localStorage.setItem(DRAW_KEY, level);
  } catch {
    // The running game still applies the choice.
  }
  for (const fn of drawWatch) fn(DRAW_REACH[level]);
}

export function watchDraw(fn: (meters: number) => void) {
  drawWatch.add(fn);
  return () => {
    drawWatch.delete(fn);
  };
}

export type Line = { speaker: string; text: string };

export type Snapshot = {
  phase: Phase;
  line: Line | null;
  blurb: Line | null;
  aside: string | null;
  reading: { title: string; body: string } | null;
  checked: TestId[];
  nearSpiegel: boolean;
  nearMouth: boolean;
  nearId: boolean;
  ready: boolean;
  waiting: boolean;
  context: "spiegel" | "mund" | "ausweis" | "note" | null;
  notice: string | null;
  customer: string | null;
  role: string | null;
  basket: number;
  cash: number;
  strikes: number;
  night: number;
  index: number;
  total: number;
  clock: string;
  best: Best;
  note: boolean;
  portrait: string | null;
  muted: boolean;
  shot: string;
  gait: Gait;
  life: number;
  look: string | null;
  lock: boolean;
  lockHint: string;
  seal: string;
  brief: boolean;
  popup: boolean;
  qte: number;
  qteBar: number;
  map: boolean;
  load: string | null;
  loadBar: number;
  paused: boolean;
  padOn: boolean;
  padXbox: boolean;
  padSeq: number;
  padEdge: string;
  inv: boolean;
  slots: (string | null)[];
  slot: number;
};

const RADIUS = 0.34;
const MAX_STEP_UP = 1.05;
const MAX_STEP_DOWN = 2.4;
const MIN_GROUND_NORMAL_Y = 0.42;

type Shot = {
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  at: [number, number, number];
  look: [number, number, number];
};

let SHOTS: Shot[] = [
  { name: "AUTO", minX: -12, maxX: 12, minZ: 37.5, maxZ: 49, at: [6.4, 2.5, 46.2], look: [0.2, 1.15, 39.5] },
  { name: "TUNNEL", minX: -12, maxX: 12, minZ: 29, maxZ: 37.5, at: [6.6, 2.6, 36.8], look: [0, 1.5, 30.6] },
  { name: "STRASSE", minX: -12, maxX: 12, minZ: 16, maxZ: 29, at: [-6.8, 3.2, 23.5], look: [0.4, 1.2, 17.2] },
  { name: "PREIS", minX: -9, maxX: -1.6, minZ: 8.5, maxZ: 16, at: [2.2, 2.2, 6.6], look: [-7.6, 6.1, 13.6] },
  { name: "HOF", minX: -1.6, maxX: 9, minZ: 8.5, maxZ: 16, at: [-6.8, 3.6, 12.8], look: [2.4, 1.15, 10.4] },
  { name: "SÄULEN", minX: -9, maxX: 9, minZ: 2.8, maxZ: 8.5, at: [-7.4, 3.4, 3.4], look: [2.6, 1.15, 6.2] },
  { name: "EINGANG", minX: -9, maxX: 9, minZ: -0.8, maxZ: 2.8, at: [-7.2, 3.05, 0.6], look: [2.2, 1.2, 0.8] },
  { name: "LADEN", minX: -9, maxX: 9, minZ: -9, maxZ: -0.8, at: [0.2, 2.4, -6.1], look: [2.6, 1.25, -2.1] },
];
const INSIDE = [
  { speaker: "MARIUS", text: "Wenigstens aus dem Schnee. Der Laden ist leer. Kein Mensch hinter der Theke." },
  { speaker: "MARIUS", text: "Ich ruf sie an, sobald ich weiß, ob der Wagen noch lebt." },
];
const AFTER_NOTE = [
  { speaker: "MARIUS", text: "Sie hat geschrieben: Komm heim. Der Tee steht. Das war vor der Macke." },
];
const GRUMBLE = [
  "Marius, leise: Sie wartet. Ich steh im Schnee.",
  "Marius, leise: Eine Macke. Natürlich heute.",
  "Marius, leise: Freakware hat Feierabend gesagt. Das Auto nicht.",
  "Marius, leise: Nach Hause. Nur nach Hause.",
];

type Mode = "none" | "in" | "wait" | "out";

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

function pushCircle(x: number, z: number, blocks: Block[]) {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of blocks) {
      const nx = clamp(x, b.x, b.x + b.w);
      const nz = clamp(z, b.z, b.z + b.d);
      let dx = x - nx;
      let dz = z - nz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= RADIUS * RADIUS) continue;
      if (d2 < 1e-8) {
        const left = x - b.x;
        const right = b.x + b.w - x;
        const up = z - b.z;
        const down = b.z + b.d - z;
        const m = Math.min(left, right, up, down);
        if (m === left) x = b.x - RADIUS;
        else if (m === right) x = b.x + b.w + RADIUS;
        else if (m === up) z = b.z - RADIUS;
        else z = b.z + b.d + RADIUS;
      } else {
        const d = Math.sqrt(d2);
        const push = (RADIUS - d) / d;
        x += dx * push;
        z += dz * push;
      }
    }
  }
  return { x, z };
}

function inBounds(x: number, z: number) {
  return { x: clamp(x, walk.minX, walk.maxX), z: clamp(z, walk.minZ, walk.maxZ) };
}

const walk = { minX: -8.4, maxX: 8.4, minZ: -8.4, maxZ: 47.2 };

function shotsFor(a: Anchors): Shot[] {
  const shots: Shot[] = [];
  const cx = a.car.x;
  const cz = a.car.z;
  const tx = a.tunnel.x;
  const tz = a.tunnel.z;
  const sx = a.station.x;
  const sz = a.station.z;
  shots.push({
    name: "AUTO",
    minX: cx - 20,
    maxX: cx + 20,
    minZ: cz - 4,
    maxZ: cz + 18,
    at: [cx + 6, 2.3, cz + 5],
    look: [cx, 0.9, cz],
  });
  shots.push({
    name: "TUNNEL",
    minX: -80,
    maxX: 80,
    minZ: tz - 8,
    maxZ: cz - 4,
    at: [tx + 8, 2.7, tz + 6],
    look: [tx, 1.5, tz - 2],
  });
  shots.push({
    name: "TANKE",
    minX: sx - 16,
    maxX: sx + 16,
    minZ: sz - 16,
    maxZ: sz + 14,
    at: [sx - 9, 3.4, sz + 8],
    look: [sx, 1.6, sz],
  });
  let top = tz - 8;
  const bottom = sz + 14;
  let n = 1;
  while (top > bottom + 3 && n < 8) {
    const low = Math.max(bottom, top - 16);
    const mid = (top + low) / 2;
    shots.push({
      name: n === 1 ? "STRASSE" : `STRASSE${n}`,
      minX: -80,
      maxX: 80,
      minZ: low,
      maxZ: top,
      at: [tx + 8, 3.2, mid + 5],
      look: [tx * 0.4 + sx * 0.6, 1.2, mid - 4],
    });
    top = low;
    n += 1;
  }
  return shots;
}

export class NightEngine {
  readonly probe: {
    getYaw: () => number;
    getSpeed: () => number;
    getPos: () => { x: number; z: number };
    setPos: (x: number, z: number, yaw?: number) => void;
    getInfo: () => {
      h: number;
      blocks: number;
      near: number;
      phase: string;
      talk: string | null;
      reaper: string;
      area: string;
      load: string | null;
      spots: number;
      streets: number;
      boss: boolean;
      foe: { x: number; z: number } | null;
    };
    solidAt: (x: number, z: number) => boolean;
    forcePlay: () => void;
    setKeys: (codes: string[]) => void;
  };

  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private timer = new THREE.Timer();
  private raf = 0;
  private keys = new Set<string>();
  private stickX = 0;
  private stickY = 0;
  private camYaw = 0;
  private bodyYaw = 0;
  private lookYaw = 0;
  private lookHold = 0;
  private padTurn = 0;
  private padForward = 0;
  private padSneak = false;
  private padRun = false;
  private padLookBack = false;
  private padDown = Array.from({ length: 16 }, () => false);
  private padOn = false;
  private padXbox = false;
  private padIndex = -1;
  private padSeq = 0;
  private padEdge = "";
  private padStick = { u: false, d: false, l: false, r: false };
  private pitch = 0.28;
  private shot = 0;
  private camAt = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private lookDir = new THREE.Vector3();
  private camSettled = false;
  private heading = 0;
  private speed = 0;
  private sneakHeld = false;
  private touchLook = false;
  private shoveLeft = 0;
  private shoveHit = false;
  private moveYaw = 0;
  private steering = false;
  private faceX = 0;
  private faceZ = -1;
  private gaitPhase = 0;
  private gait: Gait = "idle";
  private life = 100;
  private difficulty: Difficulty = "normal";
  private reduce: boolean;
  private blocks: Block[];
  private walkables: THREE.Object3D[] = [];
  private roadSurfaces: THREE.Object3D[] = [];
  private roadRaycaster = new THREE.Raycaster();
  private roadRayOrigin = new THREE.Vector3();
  private roadRayDown = new THREE.Vector3(0, -1, 0);
  private groundRaycaster = new THREE.Raycaster();
  private groundOrigin = new THREE.Vector3();
  private groundDown = new THREE.Vector3(0, -1, 0);
  private groundNormalMatrix = new THREE.Matrix3();
  private marius: Actor;
  private customer: Actor | null = null;
  private reflection: Actor | null = null;
  private player = new THREE.Vector3(0, 0, 6.6);
  private verticalVelocity = 0;
  private fluor: THREE.PointLight;
  private sodium: THREE.PointLight;
  private torch: THREE.SpotLight;
  private fog: THREE.Fog;
  private environment!: EnvironmentController;
  private ambientMist: {
    sprite: THREE.Sprite;
    offsetX: number;
    offsetZ: number;
    height: number;
    phase: number;
    speed: number;
    drift: number;
    width: number;
    depth: number;
    opacity: number;
  }[] = [];
  private ambientMistTexture: THREE.CanvasTexture | null = null;
  private activeMistLevel: MistLevel = "high";
  private unMist = () => {};
  private ambientLight!: THREE.AmbientLight;
  private worldLight!: THREE.DirectionalLight;
  private enemyPerception = new EnemyPerception();
  private enemyBrain = new EnemyBrain();
  private enemyObserver = new THREE.Vector3();
  private enemyTarget = new THREE.Vector3();
  private enemyOccluders: THREE.Object3D[] = [];
  private combat = new CombatSystem();
  private rain: THREE.Points;
  private rainPos: Float32Array;
  private gfx: GfxLevel = "mid";
  private viewW = 560;
  private viewH = 420;
  private reach = 30;
  private cullAcc = 0;
  private rainLive = 860;
  private props: Record<AreaId, {
    mesh: THREE.Object3D;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    targetOpacity: number;
    fadeMaterials: { material: THREE.Material; baseOpacity: number }[];
  }[]> = {
    tank: [],
    city: [],
    camp: [],
  };
  private snowSheet: THREE.Mesh | null = null;
  private snowParticleTexture: THREE.Texture | null = null;
  private groundFlakeTexture: THREE.Texture | null = null;
  private groundFlakeGeometry: THREE.BufferGeometry | null = null;
  private groundFlakes: { mesh: THREE.Mesh; life: number; duration: number }[] = [];
  private groundFlakeSpawnAcc = 0;
  private prints: { mesh: THREE.Mesh; life: number }[] = [];
  private stepAcc = 0;
  private stepSide = false;
  private unGfx = () => {};
  private listeners = new Set<() => void>();
  private snap: Snapshot;
  private lastKey = "";
  private uiWait = 0;
  private now = 0;
  private dragging = false;
  private lastPX = 0;
  private lastPY = 0;
  private shake = 0;
  private cine = 0;
  private deathTimer = 0;
  private deathDuration = 4.2;
  private disposed = false;
  private testMode = false;
  private touchRun = false;

  private phase: Phase = "title";
  private queue: Line[] = [];
  private line: Line | null = null;
  private blurb: Line | null = null;
  private aside: string | null = null;
  private asideUntil = 0;
  private reading: { title: string; body: string } | null = null;
  private checked: TestId[] = [];
  private note = false;
  private noteRead = false;
  private entered = false;
  private sawPumps = false;
  private sawCooler = false;
  private sawTunnel = false;
  private sawCity = false;
  private examined = new Set<string>();
  private worldSpots: Spot[] = SPOTS;
  private kits: { id: string; x: number; z: number; taken: boolean; root: THREE.Object3D | null }[] = [];
  private invOpen = false;
  private slots: (string | null)[] = [null, null, null];
  private slot = 0;
  private stationGate = 0;
  private sawCityReady = false;
  private briefOpen = false;
  private popup = false;
  private qte = 0;
  private qteBar = 0;
  private reaper: {
    root: THREE.Object3D;
    mixer: THREE.AnimationMixer | null;
    idle: THREE.AnimationAction | null;
    walk: THREE.AnimationAction | null;
    random: THREE.AnimationAction | null;
    clip: string;
    x: number;
    z: number;
    yaw: number;
    mode: "stalk" | "ambush" | "hunt" | "stun" | "away";
    wp: number;
    stuck: number;
    search: number;
    lastX: number;
    lastZ: number;
    noticed: boolean;
    hitWait: number;
    searchWait: number;
    lost: number;
    stun: number;
    scare: number;
    side: number;
  } | null = null;
  private safeSpots: { x: number; z: number }[] = [];
  private roadCells = new Set<string>();
  private streets: Block[] = [];
  private solidGrid = new Map<string, Block[]>();
  private areas: Record<AreaId, THREE.Object3D[]> | null = null;
  private area: AreaId = "tank";
  private loadName: string | null = null;
  private loadBar = 0;
  private loadQueue: THREE.Object3D[] = [];
  private loadHide: THREE.Object3D[] = [];
  private loadTotal = 1;
  private loadUntil = 0;
  private loadStart = 0;
  private loadShown = -1;
  private nextArea: AreaId = "tank";
  private mapOpen = false;
  private paused = false;
  private blocked = new Set<string>();
  private seal: string[] = [];
  private roadOpen = false;
  private lockOpen = false;
  private lockHint = "";
  private sawWay = false;
  private wayChain: THREE.Object3D | null = null;
  private waySign: THREE.Mesh | null = null;
  private wayLight: THREE.PointLight | null = null;
  private spawnX = -0.85;
  private spawnY = 0;
  private spawnZ = 41.2;
  private spawnYaw = Math.PI;
  private characterOffsetY = 0;
  private anchors: Anchors | null = null;
  private night = 1;
  private cash = 0;
  private strikes = 0;
  private shift: Encounter[] = [];
  private index = 0;
  private mode: Mode = "none";
  private target = new THREE.Vector3();
  private best: Best = { bestStreak: 0, bestCash: 0 };
  private muted = false;
  private mouthShown = false;
  private phoneCallHurt = false;

  private onKeyDown: (e: KeyboardEvent) => void;
  private onKeyUp: (e: KeyboardEvent) => void;
  private onBlur: () => void;
  private onDown: (e: PointerEvent) => void;
  private onMove: (e: PointerEvent) => void;
  private onMouse: (e: MouseEvent) => void;
  private onUp: () => void;
  private onPadConnected: (event: GamepadEvent) => void;
  private onPadDisconnected: (event: GamepadEvent) => void;
  private performanceLocked = false;
  private fogBoundaryNotice = 0;
  private boundaryFog: THREE.Group | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    pack?: MapPack,
    options: { characterId?: string; testMode?: boolean; difficulty?: Difficulty } = {},
  ) {
    this.canvas = canvas;
    this.testMode = options.testMode ?? false;
    this.difficulty = options.difficulty ?? "normal";
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    this.performanceLocked =
      /Xbox/i.test(navigator.userAgent) ||
      (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) ||
      memory <= 4;
    this.reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches || this.performanceLocked;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
      failIfMajorPerformanceCaveat: false,
      stencil: false,
      depth: true,
    });
    this.renderer.setPixelRatio(1);
    // Subtle Secret Tales horror-film grade: keep almost all natural colour,
    // with only 20% desaturation, a little extra contrast and slightly darker exposure.
    // Applied to the WebGL canvas only, leaving menus and HUD untouched.
    this.renderer.domElement.style.filter =
      "grayscale(0.20) saturate(1.02) contrast(1.06) brightness(0.92)";
    this.renderer.shadowMap.enabled = false;
    this.renderer.setClearColor(this.testMode ? 0x514d55 : 0xc8d2dc);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(68, 4 / 3, 0.12, 22);
    this.fog = new THREE.Fog(this.testMode ? 0x514d55 : 0xc8d2dc, this.testMode ? 24 : 3.5, this.testMode ? 86 : 18);
    this.scene.fog = this.fog;
    this.ambientLight = new THREE.AmbientLight(
      this.testMode ? 0x716d79 : 0x4a4048,
      this.testMode ? 0.82 : 0.22,
    );
    this.scene.add(this.ambientLight);
    this.worldLight = new THREE.DirectionalLight(0xc45a38, 0.42);
    this.worldLight.position.set(26, 2.2, -10);
    if (this.testMode) {
      this.worldLight.color.setHex(0xd5c7b0);
      this.worldLight.intensity = 0.78;
    }
    this.scene.add(this.worldLight);
    this.fluor = new THREE.PointLight(0xe7eef2, 7, 16, 1.6);
    this.fluor.position.set(0, 2.9, -0.6);
    this.scene.add(this.fluor);
    this.sodium = new THREE.PointLight(0xe2a23a, 11, 20, 1.4);
    this.sodium.position.set(0, 3.1, 8.4);
    this.scene.add(this.sodium);
    this.environment = new EnvironmentController(
      this.fog,
      this.ambientLight,
      this.worldLight,
      this.testMode ? "katzenelnbogen" : "station",
    );

    if (pack) {
      this.blocks = pack.blocks;
      this.streets = pack.streets;
      this.walkables = pack.walkables;
      this.roadSurfaces = pack.roadSurfaces ?? [];
      this.enemyOccluders = pack.occluders ?? [];
      this.areas = pack.areas;
      this.indexProps();
      this.scene.add(pack.group);
      if (this.testMode) this.buildChapterBoundaryFog(pack.bounds);
      SHOTS = shotsFor(pack.anchors);
      walk.minX = pack.bounds.minX;
      walk.maxX = pack.bounds.maxX;
      walk.minZ = pack.bounds.minZ;
      walk.maxZ = pack.bounds.maxZ;
      this.spawnX = pack.spawn.x;
      this.spawnY = pack.spawn.y ?? 0;
      this.spawnZ = pack.spawn.z;
      this.spawnYaw = pack.spawn.yaw;
      this.characterOffsetY = pack.characterOffsetY ?? 0;
      this.anchors = pack.anchors;
      this.fluor.position.set(BLEND_LIGHTS[0].x, BLEND_LIGHTS[0].y, BLEND_LIGHTS[0].z);
      this.fluor.color.setHex(BLEND_LIGHTS[0].color);
      this.fluor.intensity = BLEND_LIGHTS[0].intensity;
      this.fluor.distance = BLEND_LIGHTS[0].distance;
      this.sodium.position.set(BLEND_LIGHTS[1].x, BLEND_LIGHTS[1].y, BLEND_LIGHTS[1].z);
      this.sodium.color.setHex(BLEND_LIGHTS[1].color);
      this.sodium.intensity = BLEND_LIGHTS[1].intensity;
      this.sodium.distance = BLEND_LIGHTS[1].distance;
      if (!this.testMode) {
        SHOTS = BLEND_CAMS.map((cam) => ({
          name: cam.name,
          minX: -999,
          maxX: 999,
          minZ: -999,
          maxZ: 999,
          at: cam.at,
          look: cam.look,
        }));
      }
    } else {
      const station = buildStation();
      this.blocks = station.blocks;
      this.scene.add(station.group);
    }
    if (!this.testMode) this.buildWayfinder();
    this.indexSolids();
    // Both chapters need the same collision-aware navigation grid. Chapter 2
    // uses that grid for monster spawn/teleport points and its own medkit layout.
    this.learnMap();
    if (!this.testMode) {
      this.seedFinds();
    } else {
      this.worldSpots = [];
      this.seedChapterMedkits();
    }

    this.marius = makeActor(options.characterId ?? "marius");
    this.scene.add(this.marius.root);
    this.torch = new THREE.SpotLight(0xffe6c2, 9, 10, 0.48, 0.62, 1.4);
    this.torch.position.set(0.15, 1.45, 0.25);
    this.torch.target.position.set(0.15, 1.05, 5);
    this.marius.root.add(this.torch);
    this.marius.root.add(this.torch.target);
    this.place(this.marius, this.spawnX, this.spawnZ, this.spawnYaw);
    this.player.set(this.spawnX, this.spawnY, this.spawnZ);
    this.verticalVelocity = 0;
    this.marius.root.position.set(this.player.x, this.player.y + this.characterOffsetY, this.player.z);
    this.bodyYaw = this.spawnYaw;
    this.cullFog();

    const count = 900;
    this.rainPos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.rainPos[i * 3] = (Math.random() - 0.5) * 18;
      this.rainPos[i * 3 + 1] = 2 + Math.random() * 12;
      this.rainPos[i * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    // Use the two authored transparent WebP snowflakes: 10x10 for falling
    // particles and 64x64 for detailed flakes that briefly settle on surfaces.
    this.snowParticleTexture = new THREE.TextureLoader().load(gameAsset("/images/snowflake-10x10.webp"));
    this.snowParticleTexture.colorSpace = THREE.SRGBColorSpace;
    this.snowParticleTexture.magFilter = THREE.NearestFilter;
    this.snowParticleTexture.minFilter = THREE.NearestFilter;
    this.snowParticleTexture.generateMipmaps = false;
    this.groundFlakeTexture = new THREE.TextureLoader().load(gameAsset("/images/snowflake-64x64.webp"));
    this.groundFlakeTexture.colorSpace = THREE.SRGBColorSpace;
    this.groundFlakeTexture.magFilter = THREE.NearestFilter;
    this.groundFlakeTexture.minFilter = THREE.NearestFilter;
    this.groundFlakeTexture.generateMipmaps = false;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        map: this.snowParticleTexture,
        color: 0xffffff,
        size: 0.16,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        fog: false,
      }),
    );
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 3;
    this.scene.add(this.rain);
    this.bootSnow();
    if (this.testMode) {
      this.activeMistLevel = mistLevel();
      this.buildAmbientMist();
      const mistListener = (level: MistLevel) => this.applyMistLevel(level);
      mistWatch.add(mistListener);
      this.unMist = () => mistWatch.delete(mistListener);
    }

    this.best = readBest();
    this.muted = isMuted();
    this.snap = this.build();
    this.timer.connect(document);

    this.onKeyDown = (e) => {
      const tag = e.target;
      if (tag instanceof HTMLInputElement || tag instanceof HTMLTextAreaElement) return;
      if (this.invOpen && this.phase !== "title") {
        if (e.repeat) return;
        if (e.code === "Escape" || e.code === "KeyI") {
          this.invOpen = false;
          playClip("menuClose", 0.45);
          this.emit();
          return;
        }
        if (e.code === "ArrowLeft" || e.code === "KeyA") {
          this.slot = (this.slot + 2) % 3;
          playClip("menuClick", 0.4);
          this.emit();
          return;
        }
        if (e.code === "ArrowRight" || e.code === "KeyD") {
          this.slot = (this.slot + 1) % 3;
          playClip("menuClick", 0.4);
          this.emit();
          return;
        }
        if (e.code === "Enter" || e.code === "Space" || e.code === "KeyE") this.useItem();
        return;
      }
      if (e.code === "Escape") {
        if (this.paused) {
          this.resume();
          return;
        }
        if (this.mapOpen) {
          this.mapOpen = false;
          playClip("menuClose", 0.5);
          this.emit();
          return;
        }
        if (this.note) {
          this.closeNote();
          return;
        }
        if (this.lockOpen) {
          this.closeLock();
          return;
        }
        if (this.phase === "intro" || this.phase === "play" || this.phase === "beat") {
          this.paused = true;
          this.keys.clear();
          document.exitPointerLock?.();
          setMonsterBreath(0);
          playClip("menuOpen", 0.5);
          this.emit();
        }
        return;
      }
      if (this.paused) return;
      this.keys.add(e.code);
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      if (this.phase === "title") return;
      if (this.note) return;
      if (e.code === "Enter" || e.code === "Space") this.advance();
      if (e.code === "KeyA" && this.qte > 0) {
        this.qteBar = Math.min(1, this.qteBar + 0.08);
        this.emit();
        return;
      }
      if (e.code === "KeyE") this.context();
      if (e.code === "Digit1") this.inspect("spiegel");
      if (e.code === "Digit2") this.inspect("mund");
      if (e.code === "Digit3") this.inspect("ausweis");
      if (e.code === "Digit4") this.inspect("ask");
      if (e.code === "KeyF") this.decide(true);
      if (e.code === "KeyG") this.decide(false);
      if (e.code === "KeyX") this.shove();
      if (e.code === "KeyM") {
        if (this.phase === "brief" || this.phase === "cine" || this.phase === "dying" || this.phase === "death") return;
        this.mapOpen = !this.mapOpen;
        this.emit();
        return;
      }
      if (e.code === "KeyI" && !e.repeat && (this.phase === "intro" || this.phase === "play")) {
        this.toggleInv();
      }
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onBlur = () => {
      this.keys.clear();
      this.stickX = 0;
      this.stickY = 0;
      this.touchRun = false;
    };
    this.onDown = (e) => {
      if (e.button !== 0 || this.phase === "title") return;
      if (e.pointerType === "touch") {
        const rect = this.canvas.getBoundingClientRect();
        if (e.clientX < rect.left + rect.width * 0.48) return;
      }
      this.dragging = true;
      this.lastPX = e.clientX;
      this.lastPY = e.clientY;
      if (e.pointerType !== "touch") this.canvas.requestPointerLock?.();
    };
    this.onMove = (e) => {
      if (!this.dragging || this.phase === "title" || document.pointerLockElement === this.canvas) return;
      const dx = e.clientX - this.lastPX;
      const dy = e.clientY - this.lastPY;
      this.lastPX = e.clientX;
      this.lastPY = e.clientY;
      this.nudgeLook(dx, dy);
    };
    this.onMouse = (e) => {
      if (this.phase === "title" || document.pointerLockElement !== this.canvas) return;
      this.nudgeLook(e.movementX, e.movementY);
    };
    this.onUp = () => {
      this.dragging = false;
    };
    this.onPadConnected = (event) => {
      this.padIndex = event.gamepad.index;
      this.padOn = true;
      this.padXbox = isXboxGamepad(event.gamepad);
      this.padDown.fill(false);
      this.padStick = { u: false, d: false, l: false, r: false };
      this.emit();
    };
    this.onPadDisconnected = (event) => {
      if (this.padIndex !== event.gamepad.index) return;
      this.padIndex = -1;
      this.padOn = false;
      this.padXbox = false;
      this.padDown.fill(false);
      this.padStick = { u: false, d: false, l: false, r: false };
      this.emit();
    };

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    canvas.addEventListener("pointerdown", this.onDown);
    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("mousemove", this.onMouse);
    window.addEventListener("gamepadconnected", this.onPadConnected);
    window.addEventListener("gamepaddisconnected", this.onPadDisconnected);

    this.probe = {
      getYaw: () => this.heading,
      getSpeed: () => this.speed,
      getPos: () => ({ x: this.player.x, z: this.player.z }),
      setPos: (x: number, z: number, yaw = this.bodyYaw) => {
        this.setPlayerPosition(x, z, this.player.y);
        this.bodyYaw = yaw;
        this.marius.root.rotation.y = yaw;
        this.camSettled = false;
      },
      getInfo: () => {
        const box = new THREE.Box3().setFromObject(this.marius.root);
        const size = box.getSize(new THREE.Vector3());
        let near = 0;
        for (const block of this.blocks) {
          if (Math.abs(block.x + block.w * 0.5 - this.player.x) < 6 && Math.abs(block.z + block.d * 0.5 - this.player.z) < 6) near += 1;
        }
        return {
          h: size.y,
          blocks: this.blocks.length,
          near,
          phase: this.phase,
          talk: this.line?.text ?? this.aside ?? this.blurb?.text ?? null,
          reaper: this.reaper ? (this.reaper.root.visible ? this.reaper.mode : "hidden") : "none",
          area: this.area,
          load: this.loadName,
          shown: this.props[this.area].filter((prop) => prop.mesh.visible).length,
          props: this.props[this.area].length,
          spots: this.safeSpots.length,
          streets: this.streets.length,
          boss: bossOn(),
          foe: this.reaper?.root.visible ? { x: this.reaper.x, z: this.reaper.z } : null,
        };
      },
      solidAt: (x: number, z: number) => {
        const p = this.collide(x, z);
        return Math.hypot(p.x - x, p.z - z) > 0.04;
      },
      setKeys: (codes) => {
        this.keys.clear();
        for (const code of codes) this.keys.add(code);
        this.stickX = 0;
        this.stickY = 0;
      },
      forcePlay: () => {
        if (this.phase === "cine" || this.phase === "brief") this.phase = "play";
      },
    };
    this.resize();
    this.applyGfx(this.performanceLocked ? "low" : gfxLevel());
    this.setReach(this.performanceLocked ? 18 : this.testMode ? 90 : DRAW_REACH[drawLevel()]);
    this.unGfx = () => {};
    const watch = (level: GfxLevel) => this.applyGfx(this.performanceLocked ? "low" : level);
    const draw = (meters: number) => this.setReach(this.performanceLocked ? 18 : meters);
    gfxWatch.add(watch);
    drawWatch.add(draw);
    this.unGfx = () => {
      gfxWatch.delete(watch);
      drawWatch.delete(draw);
    };
  }

  start() {
    let last = performance.now();
    let acc = 0;
    const frame = 1 / 30;
    const loop = (now: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      acc += dt;
      if (acc < frame) return;
      const stepDt = Math.min(acc, frame * 2);
      acc = 0;
      this.now += stepDt;
      this.step(stepDt);
    };
    this.raf = requestAnimationFrame(loop);
    try {
      unlockAudio();
    } catch {
      // Title screen music starts on the first click if the browser blocks it.
    }
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  snapshot() {
    return this.snap;
  }

  setStick(x: number, y: number) {
    this.stickX = x;
    this.stickY = y;
  }

  setMobileRun(on: boolean) {
    this.touchRun = on;
  }

  begin(keep: boolean, difficulty: Difficulty = this.difficulty) {
    this.difficulty = difficulty;
    this.deathTimer = 0;
    this.deathDuration = 4.2;
    try {
      unlockAudio();
    } catch {
      // Some phones throw if audio is created off a tap. The shift still starts.
    }
    if (isMuted()) setMuted(true);
    this.muted = isMuted();
    if (this.testMode) {
      this.paused = false;
      this.night = 1;
      this.cash = 0;
      this.strikes = 0;
      this.life = 100;
      this.slots = [null, null, null];
      this.slot = 0;
      this.invOpen = false;
      this.shift = [];
      this.index = 0;
      this.checked = [];
      this.reading = null;
      this.note = false;
      this.noteRead = false;
      this.entered = false;
      this.examined.clear();
      this.mode = "none";
      this.clearCustomer();
      if (this.reaper) this.reaper.root.visible = false;
      this.phase = "play";
      this.setPlayerPosition(this.spawnX, this.spawnZ, this.spawnY);
      this.marius.root.position.set(this.player.x, this.player.y + this.characterOffsetY, this.player.z);
      this.marius.root.rotation.set(0, this.spawnYaw, 0);
      this.bodyYaw = this.spawnYaw;
      this.heading = this.spawnYaw + Math.PI;
      this.lookYaw = 0;
      this.lookHold = 0;
      this.stickX = 0;
      this.stickY = 0;
      this.touchRun = false;
      this.speed = 0;
      this.gait = "idle";
      this.shot = 0;
      this.camSettled = false;
      this.pitch = 0.32;
      this.cine = 0;
      this.queue = [];
      this.line = null;
      this.blurb = null;
      this.aside = null;
      this.popup = false;
      this.mapOpen = false;
      this.emit();
      return;
    }
    this.paused = false;
    this.night = keep ? this.night + 1 : 1;
    this.cash = keep ? this.cash : 0;
    this.strikes = 0;
    this.life = 100;
    this.slots = [null, null, null];
    this.slot = 0;
    this.invOpen = false;
    for (const kit of this.kits) {
      kit.taken = false;
      if (kit.root) kit.root.visible = true;
    }
    this.shift = buildShift();
    this.index = 0;
    this.checked = [];
    this.reading = null;
    this.note = false;
    this.noteRead = keep;
    this.entered = false;
    this.sawPumps = false;
    this.sawCooler = false;
    this.sawTunnel = false;
    this.sawCity = false;
    this.examined.clear();
    this.stationGate = 0;
    this.sawCityReady = false;
    this.briefOpen = false;
    this.popup = false;
    this.qte = 0;
    this.qteBar = 0;
    this.sawWay = false;
    this.seal = [];
    this.roadOpen = false;
    this.lockOpen = false;
    this.lockHint = "";
    this.paintWay(true);
    if (this.wayChain) this.wayChain.visible = false;
    if (this.reaper) this.reaper.root.visible = false;
    this.mode = "none";
    this.clearCustomer();
    this.phase = keep ? "play" : "brief";
    this.setPlayerPosition(this.spawnX, this.spawnZ, this.spawnY);
    this.marius.root.position.set(this.player.x, this.player.y + this.characterOffsetY, this.player.z);
    this.marius.root.rotation.set(0, this.spawnYaw, 0);
    this.bodyYaw = this.spawnYaw;
    this.lookYaw = 0;
    this.lookHold = 0;
    this.heading = this.spawnYaw + Math.PI;
    this.shot = 0;
    this.camSettled = false;
    this.camYaw = this.spawnYaw + Math.PI;
    this.pitch = 0.32;
    this.cine = 0;
    this.queue = keep
      ? [{ speaker: "MARIUS", text: "Dieselbe Macke. Dieselbe Nacht. Sie wartet immer noch." }]
      : [];
    this.line = null;
    this.blurb = null;
    this.aside = null;
    this.asideUntil = 0;
    this.shake = 0;
    if (keep) this.nextLine();
    this.emit();
  }

  advance() {
    if (this.phase === "title" || this.phase === "dying" || this.phase === "death" || this.phase === "fired" || this.phase === "dawn") return;
    if (this.lockOpen) return;
    if (this.phase === "brief") {
      this.phase = "cine";
      this.cine = 0;
      this.camSettled = false;
      this.emit();
      return;
    }
    if (this.reading) {
      this.reading = null;
      this.briefOpen = false;
      this.emit();
      return;
    }
    if (this.phase === "beat") {
      this.finishBeat();
      return;
    }
    if (this.line || this.queue.length) {
      this.phoneCallHurt = false;
      this.nextLine();
      this.trySpawn();
      this.briefOpen = false;
      this.popup = false;
      this.emit();
      return;
    }
    if (this.blurb) {
      this.blurb = null;
      this.emit();
      return;
    }
    if (this.aside) {
      this.aside = null;
      this.emit();
    }
  }

  context() {
    if (this.line || this.reading) {
      this.advance();
      return;
    }
    if (this.blurb || this.aside) {
      this.advance();
      return;
    }
    if (!this.noteRead && this.nearId() && (this.phase === "intro" || this.phase === "play")) {
      this.openNote();
      return;
    }
    if (this.takeNearestKit()) return;
    const next = this.nearestAction();
    if (next === "spiegel") this.inspect("spiegel");
    else if (next === "mund") this.inspect("mund");
    else if (next === "ausweis") this.inspect("ausweis");
    else this.examine();
  }

  examine() {
    if (this.line || this.reading || this.blurb || this.aside || this.note) return;
    const spot = this.nearestSpot();
    if (!spot) return;
    unlockAudio();
    const heard =
      spot.id === "phone" ? "phone" : spot.id === "wc" || spot.id === "stall" ? "door" : spot.id === "car" ? "key" : "pickup";
    playClip(heard);
    this.phoneCallHurt = spot.id === "phone";
    const text =
      spot.id === "way"
        ? "Der Pfeil zeigt die Straße runter. Bergheim. Keine Kette mehr. Ich geh einfach weiter."
        : spot.text;
    this.line = { speaker: "MARIUS", text };
    if (!this.examined.has(spot.id)) this.examined.add(spot.id);
    if (spot.id === "bin") this.briefOpen = true;
    if (this.stationReady() && !this.sawCityReady) {
      this.sawCityReady = true;
      this.line = {
        speaker: "MARIUS",
        text: "Hier ist nichts. Keiner. Wo sind sie alle? Ich sollte in die Stadt.",
      };
      this.popup = true;
    }
    this.emit();
  }

  pressSeal(mark: "mond" | "herz" | "haus") {
    if (!this.lockOpen || this.roadOpen) return;
    const order = ["mond", "herz", "haus"];
    this.seal = [...this.seal, mark];
    const right = this.seal.every((part, index) => part === order[index]);
    if (!right) {
      this.seal = [];
      this.lockHint = "Falsch. Das Schloss springt zurück.";
      playClip("wrong");
      this.emit();
      return;
    }
    if (this.seal.length < order.length) {
      this.lockHint = "";
      playClip("key");
      this.emit();
      return;
    }
    this.roadOpen = true;
    this.lockOpen = false;
    this.seal = [];
    this.lockHint = "";
    this.paintWay(true);
    playClip("solved");
    this.line = {
      speaker: "MARIUS",
      text: "Die Kette fällt. Der Pfeil schwingt ein: BERGHEIM. Die Straße runter, hinter dem Tunnel. Abschnitt 2. Die Stadt. Du musst zurückkommen. Also geh ich.",
    };
    this.emit();
  }

  closeLock() {
    this.lockOpen = false;
    this.seal = [];
    this.lockHint = "";
    this.emit();
  }

  attachReaper(model: THREE.Object3D, idleBuf: ArrayBuffer, walkBuf: ArrayBuffer, hitBuf?: ArrayBuffer, randomBuf?: ArrayBuffer) {
    if (this.reaper) return;
    const root = new THREE.Group();
    root.add(model);
    model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh && !(mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
      mesh.frustumCulled = false;
      const skinned = mesh as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh) skinned.skeleton?.update();
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of list) {
        if (!mat) continue;
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map) {
          std.map.colorSpace = THREE.SRGBColorSpace;
          std.map.magFilter = THREE.NearestFilter;
          std.map.minFilter = THREE.NearestFilter;
          std.map.needsUpdate = true;
        }
        std.fog = true;
        std.side = THREE.DoubleSide;
        applyPs1(mat);
      }
    });
    root.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(root);
    const height = Math.max(0.01, box.max.y - box.min.y);
    const scale = 2.15 / height;
    root.scale.setScalar(scale);
    root.updateWorldMatrix(true, true);
    const fitted = new THREE.Box3().setFromObject(root);
    root.position.y = -fitted.min.y + 0.02;
    if (fitted.max.y - fitted.min.y < 1.2) {
      root.scale.multiplyScalar(2.1 / Math.max(0.01, fitted.max.y - fitted.min.y));
      root.updateWorldMatrix(true, true);
      const refit = new THREE.Box3().setFromObject(root);
      root.position.y = -refit.min.y + 0.02;
    }
    const lamp = new THREE.PointLight(0xffb48a, 1.4, 7, 1.6);
    lamp.position.set(0, 1.6, 0.2);
    root.add(lamp);
    root.visible = false;
    this.scene.add(root);

    const mixer = new THREE.AnimationMixer(model);
    const take = (buffer: ArrayBuffer, name: string) => {
      try {
        const clip = new FBXLoader().parse(buffer, "").animations[0];
        if (!clip) return null;
        clip.name = name;
        const track = clip.tracks.find((item) => item.name === "mixamorigHips.position");
        if (track) {
          const values = track.values;
          const x = values[0];
          const z = values[2];
          for (let i = 0; i < values.length; i += 3) {
            values[i] = x;
            values[i + 2] = z;
          }
        }
        const action = mixer.clipAction(clip);
        action.loop = THREE.LoopRepeat;
        return action;
      } catch (err) {
        console.error(err);
        return null;
      }
    };
    const idle = take(idleBuf, "idle");
    const walk = take(walkBuf, "walk");
    const hit = hitBuf ? take(hitBuf, "hit") : null;
    const random = randomBuf ? take(randomBuf, "random") : null;
    if (idle) {
      idle.timeScale = 0.08;
      idle.play();
    }
    if (walk) walk.timeScale = 1;
    if (hit) hit.timeScale = 1;
    if (random) random.timeScale = 1;
    this.enemyPerception.reset();
    this.enemyBrain.reset();
    this.combat.reset();
    const initialX = this.testMode ? this.spawnX : -9.8;
    const initialZ = this.testMode ? this.spawnZ : -186.2;
    this.reaper = {
      root,
      mixer,
      idle,
      walk,
      random,
      clip: "idle",
      x: initialX,
      z: initialZ,
      yaw: 0,
      // In Chapter 2 the monster starts hidden and uses the map's safe,
      // collision-tested flank points to enter and reappear around the player.
      mode: this.testMode ? "away" : "ambush",
      wp: 0,
      stuck: 0,
      search: 0,
      lastX: initialX,
      lastZ: initialZ,
      noticed: false,
      hitWait: 0,
      searchWait: 0,
      lost: 0,
      stun: 0,
      scare: this.testMode ? 7 : 8,
      side: 1,
    };
  }

  private learnMap() {
    this.blocked.clear();
    const street = new Set<string>();
    const fill = (list: Block[], into: Set<string>) => {
      for (const b of list) {
        const x0 = Math.floor(b.x);
        const x1 = Math.floor(b.x + b.w);
        const z0 = Math.floor(b.z);
        const z1 = Math.floor(b.z + b.d);
        for (let z = z0; z <= z1; z++) {
          for (let x = x0; x <= x1; x++) into.add(`${x},${z}`);
        }
      }
    };
    fill(this.blocks, this.blocked);
    fill(this.streets, street);
    this.roadCells = street;
    const spots: { x: number; z: number }[] = [];
    const minX = Math.max(walk.minX, -240);
    const maxX = Math.min(walk.maxX, 140);
    const minZ = Math.max(walk.minZ, -500);
    const maxZ = Math.min(walk.maxZ, 80);
    for (let z = minZ; z <= maxZ; z += 6) {
      for (let x = minX; x <= maxX; x += 6) {
        const key = `${Math.floor(x)},${Math.floor(z)}`;
        if (this.blocked.has(key) || street.has(key)) continue;
        let near = false;
        for (let dz = -8; dz <= 8 && !near; dz += 4) {
          for (let dx = -8; dx <= 8; dx += 4) {
            if (dx === 0 && dz === 0) continue;
            const around = `${Math.floor(x + dx)},${Math.floor(z + dz)}`;
            if (street.has(around) || this.blocked.has(around)) {
              near = true;
              break;
            }
          }
        }
        if (near) spots.push({ x, z });
      }
    }
    this.safeSpots = spots;
  }

  private indexSolids() {
    this.solidGrid.clear();
    const cell = 6;
    for (const block of this.blocks) {
      const x0 = Math.floor(block.x / cell);
      const x1 = Math.floor((block.x + block.w) / cell);
      const z0 = Math.floor(block.z / cell);
      const z1 = Math.floor((block.z + block.d) / cell);
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const key = `${x},${z}`;
          const list = this.solidGrid.get(key);
          if (list) list.push(block);
          else this.solidGrid.set(key, [block]);
        }
      }
    }
  }

  private isOnAuthoredRoad(x: number, z: number) {
    if (!this.roadSurfaces.length) return false;

    // Test against the actual triangulated GLB road, not its broad bounding box.
    this.roadRaycaster.near = 0;
    this.roadRaycaster.far = 6;
    this.roadRaycaster.set(
      this.roadRayOrigin.set(x, this.player.y + 3.5, z),
      this.roadRayDown,
    );
    const hits = this.roadRaycaster.intersectObjects(this.roadSurfaces, false);
    for (const hit of hits) {
      if (!hit.face) continue;
      const normal = hit.face.normal
        .clone()
        .applyMatrix3(this.groundNormalMatrix.getNormalMatrix(hit.object.matrixWorld))
        .normalize();
      if (Math.abs(normal.y) < 0.72) continue;
      if (Math.abs(hit.point.y - this.player.y) > 1.05) continue;
      return true;
    }
    return false;
  }

  private collide(x: number, z: number) {
    const cell = 6;
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    const near = this.nearSolids;
    near.length = 0;
    const onRoad = this.isOnAuthoredRoad(x, z);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.solidGrid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const block of list) {
          // A facade's AABB can spill across the lane even when its actual
          // triangles sit off-road. Do not let oversized rectangles seal a
          // confirmed road surface; small props keep their normal collision.
          if (onRoad && (Math.max(block.w, block.d) > 4.5 || block.w * block.d > 16)) continue;
          near.push(block);
        }
      }
    }
    return pushCircle(x, z, near);
  }

  private groundHeightAt(x: number, z: number, currentY: number) {
    if (!this.walkables.length) return currentY;

    this.groundRaycaster.near = 0;
    // Imported maps may place their spawn marker above the actual road surface.
    // A small ray margin avoids missing a floor exactly at the step-down boundary.
    const groundTolerance = 0.25;
    this.groundRaycaster.far = MAX_STEP_UP + MAX_STEP_DOWN + groundTolerance;
    this.groundRaycaster.set(this.groundOrigin.set(x, currentY + MAX_STEP_UP, z), this.groundDown);

    // Road meshes are the authoritative walking surface for streets and
    // driveways. Prefer them over any underlying terrain/floor mesh so Kiko
    // steps up onto a raised road and down off its edge without sinking.
    const roadHits = this.roadSurfaces.length
      ? this.groundRaycaster.intersectObjects(this.roadSurfaces, false)
      : [];
    for (const hit of roadHits) {
      if (!hit.face) continue;
      const normal = hit.face.normal.clone()
        .applyMatrix3(this.groundNormalMatrix.getNormalMatrix(hit.object.matrixWorld))
        .normalize();
      const delta = hit.point.y - currentY;
      if (normal.y < MIN_GROUND_NORMAL_Y || delta > MAX_STEP_UP || delta < -(MAX_STEP_DOWN + groundTolerance)) continue;
      return hit.point.y;
    }

    const hits = this.groundRaycaster.intersectObjects(this.walkables, false);
    let bestY = currentY;
    let bestDistance = Infinity;
    let climbY: number | null = null;
    const climbablePattern = /treppe|treppen|stair|step|ramp|platform|podest|anhöhe|anhohe/i;

    for (const hit of hits) {
      if (!hit.face) continue;
      const normal = hit.face.normal
        .clone()
        .applyMatrix3(this.groundNormalMatrix.getNormalMatrix(hit.object.matrixWorld))
        .normalize();
      if (Math.abs(normal.y) < MIN_GROUND_NORMAL_Y) continue;

      const delta = hit.point.y - currentY;
      // Roads and marked stairs/platforms are authored walking surfaces.
      // Allow a higher step-up threshold for these surfaces so Kiko can climb
      // the V5 stairs and raised ground rather than passing through their treads.
      if (delta > MAX_STEP_UP || delta < -(MAX_STEP_DOWN + groundTolerance)) continue;

      const geometryName = (hit.object as THREE.Mesh).geometry?.name ?? "";
      const authoredClimbable = climbablePattern.test(`${hit.object.name} ${geometryName}`);
      if (authoredClimbable && delta > 0.04) {
        climbY = climbY === null ? hit.point.y : Math.max(climbY, hit.point.y);
        continue;
      }

      const distance = Math.abs(delta);
      if (distance >= bestDistance) continue;
      bestDistance = distance;
      bestY = hit.point.y;
    }

    // Prefer the next tread/raised platform when one is directly underneath
    // Kiko; otherwise retain the nearest valid floor below or at his feet.
    return climbY === null ? bestY : Math.max(climbY, bestY);
  }

  private groundSurfaceYAt(x: number, z: number, fromY: number): number | null {
    if (!this.walkables.length && !this.roadSurfaces.length) return null;

    // Gravity needs to see a floor farther below the player than the normal
    // step-down limit. This lets Kiko fall from ledges or a raised spawn marker
    // instead of being held at the previous Y position.
    const maxDrop = 12;
    this.groundRaycaster.near = 0;
    this.groundRaycaster.far = MAX_STEP_UP + maxDrop;
    this.groundRaycaster.set(this.groundOrigin.set(x, fromY + MAX_STEP_UP, z), this.groundDown);

    let bestY = -Infinity;
    const inspect = (surfaces: THREE.Object3D[]) => {
      if (!surfaces.length) return;
      const hits = this.groundRaycaster.intersectObjects(surfaces, false);
      for (const hit of hits) {
        if (!hit.face) continue;
        const normal = hit.face.normal
          .clone()
          .applyMatrix3(this.groundNormalMatrix.getNormalMatrix(hit.object.matrixWorld))
          .normalize();
        if (Math.abs(normal.y) < MIN_GROUND_NORMAL_Y) continue;
        if (hit.point.y > fromY + MAX_STEP_UP || hit.point.y < fromY - maxDrop) continue;
        bestY = Math.max(bestY, hit.point.y);
      }
    };
    inspect(this.roadSurfaces);
    inspect(this.walkables);
    return Number.isFinite(bestY) ? bestY : null;
  }

  private updatePlayerGravity(dt: number) {
    if (!this.walkables.length && !this.roadSurfaces.length) {
      this.verticalVelocity = 0;
      return;
    }

    const groundY = this.groundSurfaceYAt(this.player.x, this.player.z, this.player.y);
    if (groundY === null) {
      this.verticalVelocity = Math.max(this.verticalVelocity - 18 * dt, -24);
      this.player.y += this.verticalVelocity * dt;
    } else {
      const gap = this.player.y - groundY;
      if (gap <= 0.025) {
        // Ground contact: resolve tiny numerical gaps and stop falling.
        this.player.y = groundY;
        this.verticalVelocity = 0;
      } else {
        this.verticalVelocity = Math.max(this.verticalVelocity - 18 * dt, -24);
        const nextY = this.player.y + this.verticalVelocity * dt;
        if (nextY <= groundY) {
          this.player.y = groundY;
          this.verticalVelocity = 0;
        } else {
          this.player.y = nextY;
        }
      }
    }

    this.marius.root.position.set(
      this.player.x,
      this.player.y + this.characterOffsetY,
      this.player.z,
    );
  }

  private footstepSurfaceAtPlayer(): FootstepSurface {
    this.groundRaycaster.near = 0;
    this.groundRaycaster.far = 1.6;
    this.groundRaycaster.set(
      this.groundOrigin.set(this.player.x, this.player.y + 0.85, this.player.z),
      this.groundDown,
    );

    // Road surfaces are tested first, matching the engine's ground-height
    // priority. Other walkable meshes provide material-specific terrain hits.
    for (const surfaces of [this.roadSurfaces, this.walkables]) {
      if (!surfaces.length) continue;
      const hits = this.groundRaycaster.intersectObjects(surfaces, false);
      for (const hit of hits) {
        if (!hit.face) continue;
        const normal = hit.face.normal
          .clone()
          .applyMatrix3(this.groundNormalMatrix.getNormalMatrix(hit.object.matrixWorld))
          .normalize();
        if (Math.abs(normal.y) < 0.48) continue;

        const labels: string[] = [];
        let object: THREE.Object3D | null = hit.object;
        while (object) {
          if (object.name) labels.push(object.name);
          object = object.parent;
        }

        const mesh = hit.object as THREE.Mesh;
        if (mesh.geometry?.name) labels.push(mesh.geometry.name);
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const material = (materials[hit.face.materialIndex] ?? materials[0]) as
          | THREE.MeshStandardMaterial
          | undefined;
        if (material) {
          if (material.name) labels.push(material.name);
          if (material.map?.name) labels.push(material.map.name);
        }
        return classifyFootstepSurface(labels.join(" "));
      }
    }
    return "default";
  }

  private setPlayerPosition(x: number, z: number, currentY = this.player.y) {
    const groundY = this.groundHeightAt(x, z, currentY);
    this.player.x = x;
    this.player.z = z;
    if (groundY >= currentY - 0.025) {
      // Keep authored step-ups and level ground responsive.
      this.player.y = groundY;
      this.verticalVelocity = 0;
    } else {
      // Do not snap downward at ledges; let updatePlayerGravity resolve the fall.
      this.player.y = currentY;
    }
    this.marius.root.position.set(this.player.x, this.player.y + this.characterOffsetY, this.player.z);
  }

  private nearSolids: Block[] = [];

  private spotFree(x: number, z: number) {
    return !this.blocked.has(`${Math.floor(x)},${Math.floor(z)}`);
  }

  private offRoad(x: number, z: number) {
    const key = `${Math.floor(x)},${Math.floor(z)}`;
    return !this.blocked.has(key) && !this.roadCells.has(key);
  }

  private seesFoe(x: number, z: number, _dist: number) {
    this.camera.updateMatrixWorld();
    const dir = this.camera.getWorldDirection(this.lookDir);
    const mx = x - this.camera.position.x;
    const mz = z - this.camera.position.z;
    const mlen = Math.hypot(mx, mz) || 1;
    return (mx * dir.x + mz * dir.z) / mlen > 0.62;
  }

  private flankSpot(biasX: number, biasZ: number, hidden = false) {
    const px = this.player.x;
    const pz = this.player.z;
    const picks: { x: number; z: number; score: number }[] = [];
    const consider = (x: number, z: number, score: number) => {
      if (!this.offRoad(x, z)) return;
      const pushed = this.collide(x, z);
      if (Math.hypot(pushed.x - x, pushed.z - z) > 0.04) return;
      const dist = Math.hypot(x - px, z - pz);
      if (hidden && this.seesFoe(x, z, dist)) return;
      picks.push({ x, z, score });
    };
    const preset = this.nearestSafe(px, pz, 3.6, 9, biasX, biasZ);
    if (preset) consider(preset.x, preset.z, Math.hypot(preset.x - (px + biasX), preset.z - (pz + biasZ)));
    const base = Math.atan2(biasX, biasZ || 0.001);
    for (const dist of [4.2, 5.5, 7, 8.5]) {
      for (const turn of [0.7, -0.7, 1.3, -1.3, 1.9, -1.9, 0.35, -0.35]) {
        const yaw = base + turn;
        const x = px + Math.sin(yaw) * dist;
        const z = pz + Math.cos(yaw) * dist;
        consider(x, z, Math.hypot(x - (px + biasX), z - (pz + biasZ)) + dist * 0.05);
      }
    }
    picks.sort((a, b) => a.score - b.score);
    return picks[0] ?? null;
  }

  private dropReaper(hidden: boolean) {
    const foe = this.reaper;
    if (!foe) return false;
    const pfx = Math.sin(this.bodyYaw);
    const pfz = Math.cos(this.bodyYaw);
    let spot: { x: number; z: number; score?: number } | null =
      this.flankSpot(-pfx * 5.5, -pfz * 5.5, true);
    if (!spot) spot = this.flankSpot(-pfx * 4.2, -pfz * 4.2, false);

    // V5 may have wider authored collision footprints than the previous map.
    // The old off-road-only search could therefore reject every spawn point,
    // leaving the Reaper hidden forever. First retry nearby learned safe spots
    // without requiring them to be off-road, while still checking collisions.
    if (!spot) {
      const px = this.player.x;
      const pz = this.player.z;
      const candidates = this.safeSpots
        .map((candidate) => ({
          x: candidate.x,
          z: candidate.z,
          distance: Math.hypot(candidate.x - px, candidate.z - pz),
        }))
        .filter((candidate) => candidate.distance >= 4 && candidate.distance <= 12)
        .sort((a, b) => a.distance - b.distance);
      for (const candidate of candidates) {
        const resolved = this.collide(candidate.x, candidate.z);
        if (Math.hypot(resolved.x - candidate.x, resolved.z - candidate.z) <= 0.6) {
          spot = { x: resolved.x, z: resolved.z };
          break;
        }
      }
    }

    // Final fallback: scan a ring around Kiko. Unlike flankSpot, this also
    // accepts a clear road position. The monster must never remain invisible
    // just because a map's road/collision labels differ from the old version.
    if (!spot) {
      const base = Math.atan2(-pfx, -pfz);
      for (const distance of [4.8, 6.2, 7.8, 9.5, 11]) {
        for (let i = 0; i < 32; i++) {
          const angle = base + (i / 32) * Math.PI * 2;
          const x = this.player.x + Math.sin(angle) * distance;
          const z = this.player.z + Math.cos(angle) * distance;
          const resolved = this.collide(x, z);
          if (
            Math.hypot(resolved.x - x, resolved.z - z) <= 0.55 &&
            Math.hypot(resolved.x - this.player.x, resolved.z - this.player.z) >= 3.8
          ) {
            spot = { x: resolved.x, z: resolved.z };
            break;
          }
        }
        if (spot) break;
      }
    }

    // Keep a last-resort spawn so a bad collision layout cannot permanently
    // suppress the enemy. collide() pushes it out of any nearby blocker.
    if (!spot) {
      const x = this.player.x - pfx * 5.5;
      const z = this.player.z - pfz * 5.5;
      const resolved = this.collide(x, z);
      spot = { x: resolved.x, z: resolved.z };
    }

    this.enemyPerception.reset();
    this.enemyBrain.reset();
    this.combat.reset();
    foe.x = spot.x;
    foe.z = spot.z;
    foe.yaw = Math.atan2(this.player.x - spot.x, this.player.z - spot.z);
    foe.root.visible = !hidden;
    const groundY = this.groundHeightAt(spot.x, spot.z, this.player.y);
    foe.root.position.set(spot.x, groundY + 0.02, spot.z);
    foe.root.rotation.y = foe.yaw;
    foe.mode = "hunt";
    foe.stuck = 0;
    foe.lost = 0;
    foe.search = 0;
    foe.noticed = false;
    foe.side = -foe.side || 1;
    return true;
  }

  private hideReaper(wait: number) {
    const foe = this.reaper;
    if (!foe) return;
    foe.root.visible = false;
    this.enemyPerception.reset();
    this.enemyBrain.reset();
    this.combat.reset();
    foe.mode = "away";
    foe.scare = wait;
    foe.search = 0;
    foe.lost = 0;
    foe.noticed = false;
    setMonsterBreath(0);
    setBossMusic(false);
  }

  private nearestSafe(x: number, z: number, minD: number, maxD: number, biasX = 0, biasZ = 0) {
    let best: { x: number; z: number } | null = null;
    let bestScore = Infinity;
    const tx = x + biasX;
    const tz = z + biasZ;
    for (const s of this.safeSpots) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < minD || d > maxD) continue;
      const score = Math.hypot(s.x - tx, s.z - tz);
      if (score < bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  private playReaper(name: "idle" | "walk" | "random") {
    const foe = this.reaper;
    if (!foe || foe.clip === name) return;
    const next = name === "walk" ? foe.walk : name === "random" ? foe.random : foe.idle;
    const prev = foe.clip === "walk" ? foe.walk : foe.clip === "random" ? foe.random : foe.idle;
    if (!next) {
      if (name !== "idle") this.playReaper("idle");
      return;
    }
    next.reset().fadeIn(0.12).play();
    prev?.fadeOut(0.12);
    foe.clip = name;
  }

  private stepReaper(dt: number) {
    const foe = this.reaper;
    if (this.phase === "dying" || this.phase === "death") {
      setBossMusic(false);
      setMonsterBreath(0);
      if (foe?.root.visible) foe.mixer?.update(Math.min(dt, 0.05));
      return;
    }
    if (!foe || !foe.root.visible) {
      setBossMusic(false);
      setMonsterBreath(0);
      if (foe && foe.mode === "away" && (this.phase === "intro" || this.phase === "play") && !this.line && !this.loadName) {
        foe.scare -= dt;
        if (foe.scare <= 0 && !this.dropReaper(false)) foe.scare = 4.5 + Math.random() * 3;
      }
      return;
    }
    const sneaking = this.gait === "sneak";
    const dx = this.player.x - foe.x;
    const dz = this.player.z - foe.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    foe.scare = Math.max(0, foe.scare - dt);
    const playerLookingAtEnemy = dist < 10 && this.seesFoe(foe.x, foe.z, dist);
    const targetGait =
      this.gait === "run" ? "run" :
      this.gait === "sneak" ? "sneak" :
      this.gait === "idle" ? "idle" : "walk";
    const perception = this.enemyPerception.update(dt, {
      observer: this.enemyObserver.set(foe.x, foe.root.position.y, foe.z),
      observerYaw: foe.yaw,
      observerEyeHeight: 1.42,
      target: this.enemyTarget.set(this.player.x, this.player.y + this.characterOffsetY, this.player.z),
      targetEyeHeight: 1.18,
      targetYaw: this.bodyYaw,
      targetGait,
      targetSpeed: this.speed,
      flashlightIntensity: this.torch.intensity,
      sightRange: this.environment.getVisionRange(this.reach),
      occluders: this.enemyOccluders,
    });
    const brain = this.enemyBrain.update(
      dt,
      perception,
      { x: foe.x, z: foe.z },
      { x: this.player.x, z: this.player.z },
    );
    if (perception.detected && perception.lastKnown) {
      foe.lastX = perception.lastKnown.x;
      foe.lastZ = perception.lastKnown.z;
      foe.lost = 0;
    } else {
      foe.lost += dt;
    }
    if (foe.mode !== "stun") {
      foe.mode = brain.state === "hunt" ? "hunt" : "stalk";
    }

    // Breathing/music still respond to what the player can see; enemy detection
    // is calculated independently using its own forward cone and world geometry.
    const close = dist < 2.2;
    const looking = playerLookingAtEnemy;
    const breath = (looking || close) ? (dist <= 1.8 ? 1 : dist < 4 ? (4 - dist) / 2.2 : 0.15) : 0;
    setMonsterBreath(breath);
    if (playerLookingAtEnemy && foe.search === 0 && dist < 8) {
      foe.search = 1;
      playClip("impact", 0.82);
      this.shake = 0.48;
    }

    if (foe.mode === "stun") {
      foe.stun -= dt;
      this.playReaper(foe.random ? "random" : "idle");
      foe.root.position.set(foe.x, foe.root.position.y, foe.z);
      foe.root.rotation.y = foe.yaw;
      foe.mixer?.update(dt);
      setBossMusic(false);
      if (foe.stun <= 0) this.hideReaper(10);
      return;
    }

    if (this.qte > 0) {
      setMonsterBreath(0);
      setBossMusic(dist <= 6 && playerLookingAtEnemy);
      this.playReaper("idle");
      foe.root.position.set(foe.x, foe.root.position.y, foe.z);
      foe.yaw = Math.atan2(dx, dz);
      foe.root.rotation.y = foe.yaw;
      foe.mixer?.update(dt);
      if (this.combat.canResolveContact(this.now)) {
        this.life = Math.max(0, this.life - 7 * 0.42 * DAMAGE_MULTIPLIER[this.difficulty]);
        foe.hitWait = this.now;
        playClip("blood2", 0.55);
      }
      this.shake = 0.16;
      if (this.qteBar >= 1) {
        this.qte = 0;
        this.qteBar = 0;
        this.combat.reset();
        const away = this.collide(this.player.x - (dx / dist) * 1.8, this.player.z - (dz / dist) * 1.8);
        this.setPlayerPosition(away.x, away.z);
        foe.mode = "stun";
        foe.stun = 2.8;
        this.playReaper(foe.random ? "random" : "idle");
        setBossMusic(false);
        this.emit();
      } else if (this.life <= 0) {
        playClip("slam", 0.8);
        this.startDeath();
      }
      return;
    }

    if (this.line || this.loadName || this.invOpen) {
      setBossMusic(false);
      this.playReaper("idle");
      foe.root.position.set(foe.x, foe.root.position.y, foe.z);
      foe.mixer?.update(dt);
      return;
    }

    const target = brain.goal;
    const speed = brain.speed;
    if (brain.state === "stalk" && perception.memoryAge > 7.5 && dist > 14) {
      this.hideReaper(18 + Math.random() * 14);
      return;
    }
    if (brain.state === "hunt") {
      foe.mode = "hunt";
    } else {
      foe.mode = "stalk";
    }
    setBossMusic((playerLookingAtEnemy || perception.visible) && dist < 12);

    const tx = target?.x ?? foe.x;
    const tz = target?.z ?? foe.z;
    const toX = tx - foe.x;
    const toZ = tz - foe.z;
    const to = Math.hypot(toX, toZ) || 0.001;
    const want = Math.atan2(toX, toZ);
    let turn = want - foe.yaw;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    foe.yaw += clamp(turn, -dt * 4.2, dt * 4.2);
    if (speed > 0) {
      const step = Math.min(speed * dt, to) * (Math.abs(turn) < 0.8 ? 1 : 0.55);
      let nx = foe.x + Math.sin(foe.yaw) * step;
      let nz = foe.z + Math.cos(foe.yaw) * step;
      if (!this.spotFree(nx, nz)) {
        foe.yaw += foe.side * 0.9;
        nx = foe.x + Math.sin(foe.yaw) * step;
        nz = foe.z + Math.cos(foe.yaw) * step;
      }
      const pushed = this.collide(nx, nz);
      const moved = Math.hypot(pushed.x - foe.x, pushed.z - foe.z);
      if (moved < step * 0.3) {
        foe.stuck += dt;
        if (foe.stuck > 0.28) {
          foe.side = -foe.side || 1;
          foe.yaw += foe.side * 0.85;
        }
        if (foe.stuck > 0.7 && !perception.visible) foe.scare = 0;
      } else foe.stuck = 0;
      foe.x = pushed.x;
      foe.z = pushed.z;
      this.playReaper("walk");
    } else {
      this.playReaper("idle");
    }
    foe.root.position.set(foe.x, foe.root.position.y, foe.z);
    foe.root.rotation.y = foe.yaw;
    foe.mixer?.update(dt);

    if (!sneaking && brain.canAttack && foe.mode === "hunt" && (this.phase === "intro" || this.phase === "play")) {
      this.qte = 1;
      this.qteBar = 0;
      this.combat.begin(
        { id: "reaper-grab", startup: 0, active: 90, recovery: 0, cooldown: 0.42 },
        this.now,
      );
      this.shake = 0.22;
      playClip("blood", 0.8);
      this.emit();
    }
  }

  private buildWayfinder() {
    const group = new THREE.Group();
    group.position.set(9.6, 0, 15.9);
    const wood = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ps1(0x6b4a2c));
      mesh.position.set(x, y, z);
      group.add(mesh);
    };
    wood(0.28, 3.1, 0.28, 0, 1.55, 0);
    wood(0.7, 0.08, 0.7, 0, 0.06, 0);
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 128;
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.userData.board = canvas;
    const boardMat = ps1Image(texture);
    boardMat.emissive = new THREE.Color(0xffe7a0);
    boardMat.emissiveMap = texture;
    boardMat.emissiveIntensity = 0.65;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 0.08), boardMat);
    sign.position.set(1.05, 2.45, 0);
    group.add(sign);
    this.waySign = sign;
    const chain = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 4, 6), ps1(0xd8d2c4));
      link.position.set(0.15, 1.72 - i * 0.11, 0.2);
      link.rotation.x = Math.PI / 2;
      chain.add(link);
    }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.16), ps1(0xf2c14a));
    lock.position.set(0.15, 1.02, 0.22);
    chain.add(lock);
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.025, 4, 8), ps1(0xf2c14a));
    shackle.position.set(0.15, 1.26, 0.22);
    chain.add(shackle);
    const plates: Array<[string, number, number]> = [
      ["MOND", 0x9ec6e6, -0.34],
      ["HERZ", 0xc44536, 0],
      ["HAUS", 0xe2c84a, 0.34],
    ];
    for (const [word, color, x] of plates) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.06), ps1(color));
      plate.position.set(0.15 + x, 0.72, 0.24);
      chain.add(plate);
      const label = document.createElement("canvas");
      label.width = 64;
      label.height = 32;
      const pen = label.getContext("2d");
      if (pen) {
        pen.fillStyle = "#111";
        pen.fillRect(0, 0, 64, 32);
        pen.fillStyle = "#f3ead8";
        pen.font = "bold 14px sans-serif";
        pen.fillText(word, 4, 21);
      }
      const map = new THREE.CanvasTexture(label);
      map.magFilter = THREE.NearestFilter;
      map.colorSpace = THREE.SRGBColorSpace;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.14), ps1Image(map));
      face.position.set(0.15 + x, 0.72, 0.28);
      chain.add(face);
    }
    group.add(chain);
    this.wayChain = chain;
    const lamp = new THREE.PointLight(0xffc44a, 14, 16, 1.2);
    lamp.position.set(0.8, 2.6, 0.6);
    group.add(lamp);
    this.wayLight = lamp;
    this.scene.add(group);
    this.paintWay(true);
    if (this.wayChain) this.wayChain.visible = false;
  }

  private paintWay(open: boolean) {
    const sign = this.waySign;
    const material = sign?.material as THREE.MeshLambertMaterial | undefined;
    const map = material && !Array.isArray(material) ? material.map : null;
    const canvas = map?.userData.board as HTMLCanvasElement | undefined;
    if (canvas && map) {
      const pen = canvas.getContext("2d");
      if (pen) {
        pen.fillStyle = open ? "#f2c14a" : "#e2b43a";
        pen.fillRect(0, 0, 256, 128);
        pen.strokeStyle = "#1a120c";
        pen.lineWidth = 8;
        pen.strokeRect(6, 6, 244, 116);
        pen.fillStyle = "#1a120c";
        pen.font = "bold 36px sans-serif";
        pen.fillText("BERGHEIM", 16, 52);
        pen.font = "bold 28px sans-serif";
        pen.fillText(open ? "→  OFFEN" : "→  SCHLOSS", 16, 98);
        map.needsUpdate = true;
      }
    }
    if (this.wayChain) this.wayChain.visible = !open;
    if (this.wayLight) {
      this.wayLight.color.setHex(open ? 0xffe7a8 : 0xffc44a);
      this.wayLight.intensity = open ? 6 : 14;
    }
  }

  private nearestSpot(): Spot | null {
    if (this.phase !== "intro" && this.phase !== "play") return null;
    if (this.lockOpen || this.line || this.reading || this.note || this.nearestAction()) return null;
    let best: Spot | null = null;
    let bestD = Infinity;
    for (const spot of this.worldSpots) {
      const d = (this.player.x - spot.x) ** 2 + (this.player.z - spot.z) ** 2;
      if (d < spot.r * spot.r && d < bestD) {
        best = spot;
        bestD = d;
      }
    }
    return best;
  }

  private settle(x: number, z: number) {
    const open = (px: number, pz: number) => {
      const pushed = this.collide(px, pz);
      if (Math.hypot(pushed.x - px, pushed.z - pz) > 0.25) return null;
      if (this.blocked.has(`${Math.floor(px)},${Math.floor(pz)}`)) return null;
      return pushed;
    };
    const here = open(x, z);
    if (here) return here;
    for (let ring = 1.4; ring <= 7; ring += 1.4) {
      for (let turn = 0; turn < 8; turn++) {
        const yaw = (turn / 8) * Math.PI * 2;
        const hit = open(x + Math.sin(yaw) * ring, z + Math.cos(yaw) * ring);
        if (hit) return hit;
      }
    }
    return { x, z };
  }

  private seedFinds() {
    const paper = new THREE.MeshBasicMaterial({ color: 0xe4d3ae });
    const slip = new THREE.BoxGeometry(0.46, 0.025, 0.3);
    this.worldSpots = SPOTS.concat(
      FINDS.map((spot) => {
        const at = this.settle(spot.x, spot.z);
        const note = new THREE.Mesh(slip, paper);
        note.position.set(at.x, 0.06, at.z);
        note.rotation.y = ((spot.x * 13) % 7) * 0.15;
        this.scene.add(note);
        return { ...spot, x: at.x, z: at.z };
      }),
    );
    this.kits = MEDKIT_SPOTS.map((spot) => {
      const at = this.settle(spot.x, spot.z);
      return { id: spot.id, x: at.x, z: at.z, taken: false, root: null };
    });
  }

  private seedChapterMedkits() {
    const candidates = this.safeSpots.filter(
      (spot) => Math.hypot(spot.x - this.spawnX, spot.z - this.spawnZ) > 14,
    );
    const selected: { x: number; z: number }[] = [];
    const remaining = candidates.slice();
    while (selected.length < 6 && remaining.length) {
      let bestIndex = -1;
      let bestScore = -Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const candidate = remaining[i];
        const distances = [
          Math.hypot(candidate.x - this.spawnX, candidate.z - this.spawnZ),
          ...selected.map((spot) => Math.hypot(candidate.x - spot.x, candidate.z - spot.z)),
        ];
        const score = Math.min(...distances);
        if (score > bestScore) {
          bestScore = score;
          bestIndex = i;
        }
      }
      if (bestIndex < 0) break;
      selected.push(remaining.splice(bestIndex, 1)[0]);
    }
    this.kits = selected.map((spot, index) => ({
      id: `chapter2-kit-${index + 1}`,
      x: spot.x,
      z: spot.z,
      taken: false,
      root: null,
    }));
  }

  attachMedkits(source: THREE.Object3D) {
    source.position.set(0, 0, 0);
    source.rotation.set(0, 0, 0);
    source.scale.set(1, 1, 1);
    source.updateWorldMatrix(true, true);
    const stand = new THREE.Box3().setFromObject(source);
    const tall = Math.max(0.01, stand.max.y - stand.min.y);
    const scale = 0.42 / tall;
    for (const kit of this.kits) {
      const clone = source.clone(true);
      clone.scale.setScalar(scale);
      clone.rotation.x = -Math.PI / 2;
      clone.position.set(kit.x, 0, kit.z);
      clone.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(clone);
      clone.position.y += -box.min.y + 0.02;
      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.frustumCulled = false;
      });
      clone.visible = !kit.taken;
      this.scene.add(clone);
      kit.root = clone;
    }
  }

  private nearestKit() {
    if (this.phase !== "intro" && this.phase !== "play") return null;
    let best: (typeof this.kits)[number] | null = null;
    let bestD = 2.4 * 2.4;
    for (const kit of this.kits) {
      if (kit.taken) continue;
      const d = (this.player.x - kit.x) ** 2 + (this.player.z - kit.z) ** 2;
      if (d < bestD) {
        best = kit;
        bestD = d;
      }
    }
    return best;
  }

  private takeNearestKit() {
    const kit = this.nearestKit();
    if (!kit || this.line || this.note || this.invOpen) return false;
    const free = this.slots.findIndex((item) => !item);
    if (free < 0) {
      this.line = { speaker: "MARIUS", text: "Drei Sachen. Mehr passt nicht in die Tasche." };
      playClip("wrong");
      this.emit();
      return true;
    }
    kit.taken = true;
    if (kit.root) kit.root.visible = false;
    this.slots[free] = "med";
    this.slot = free;
    playClip("pickup");
    this.line = { speaker: "MARIUS", text: "Ein Medikit. Das kommt in die Tasche. Dreißig Prozent, wenn ich es aufmache. Danach ist es weg." };
    this.emit();
    return true;
  }

  toggleInv() {
    if (this.phase === "title" || this.paused) return;
    this.invOpen = !this.invOpen;
    playClip(this.invOpen ? "menuOpen" : "menuClose", 0.45);
    this.emit();
  }

  pickSlot(index: number) {
    this.slot = (index + 3) % 3;
    playClip("menuClick", 0.35);
    this.emit();
  }

  useItem() {
    const item = this.slots[this.slot];
    if (item !== "med") {
      playClip("wrong");
      return;
    }
    this.slots[this.slot] = null;
    this.life = Math.min(100, this.life + 30);
    this.invOpen = false;
    playClip("pickup");
    this.line = { speaker: "MARIUS", text: "Verband. Es brennt kurz, dann sind dreißig Prozent wieder da. Die Packung ist leer." };
    this.emit();
  }

  inspect(kind: ReadKind) {
    const encounter = this.encounter();
    if (!encounter || this.phase !== "play" || this.mode !== "wait") return;
    if (kind === "spiegel" && !this.nearSpiegel()) return;
    if ((kind === "mund" || kind === "look" || kind === "ask") && !this.nearMouth()) return;
    if (kind === "ausweis" && !this.nearId()) return;
    unlockAudio();
    playStamp();
    this.reading = readCopy(encounter, kind);
    if (kind === "spiegel" || kind === "mund" || kind === "ausweis") {
      if (!this.checked.includes(kind)) this.checked = [...this.checked, kind];
    }
    this.mouthShown = kind === "mund" && encounter.monster && encounter.cleanTest !== "mund";
    if (this.customer) this.customer.teeth.visible = this.mouthShown;
    this.emit();
  }

  private startDeath() {
    if (this.phase === "dying" || this.phase === "death") return;
    this.phase = "dying";
    this.deathTimer = 0;
    const animationDuration = this.marius.actions?.die?.getClip().duration ?? 0;
    this.deathDuration = Math.max(
      3.8,
      Math.min(5.8, (Number.isFinite(animationDuration) && animationDuration > 0 ? animationDuration : 3.8) + 0.2),
    );
    this.speed = 0;
    this.gait = "die";
    this.qte = 0;
    this.qteBar = 0;
    this.combat.reset();
    this.paused = false;
    this.invOpen = false;
    this.mapOpen = false;
    this.line = null;
    this.blurb = null;
    this.aside = null;
    this.reading = null;
    this.shake = 0.48;
    setBossMusic(false);
    setMonsterBreath(0);
    this.commitBest(false);
    // Start the non-looping Dying clip immediately; movePlayer keeps it advancing
    // while the camera plays the three death shots.
    stepMarius(this.marius, "die", 0, this.life);
    this.emit();
  }

  decide(serve: boolean) {
    const encounter = this.encounter();
    if (!encounter || this.phase !== "play" || this.mode !== "wait" || this.checked.length === 0) return;
    unlockAudio();
    this.reading = null;
    const person = encounter.person;
    if (serve && encounter.monster) {
      playDread();
      this.shake = 0.55;
      this.life = 0;
      this.mouthShown = true;
      if (this.customer) {
        this.customer.teeth.visible = true;
        this.customer.spare.visible = true;
      }
      this.startDeath();
      return;
    }
    if (serve) {
      playRegister();
      this.cash += person.basket;
      this.line = { speaker: "KASSE", text: person.served };
    } else if (encounter.monster) {
      playThunk();
      this.shake = 0.22;
      this.line = { speaker: person.name, text: person.refusedMonster };
    } else {
      playThunk();
      this.shake = 0.28;
      this.strikes += 1;
      this.line = { speaker: person.name, text: person.refused };
    }
    this.phase = "beat";
    this.queue = [];
    this.emit();
  }

  openNote() {
    this.note = true;
    this.emit();
  }

  closeNote() {
    this.note = false;
    if (!this.noteRead && this.phase === "intro") {
      this.noteRead = true;
      this.queue = [...AFTER_NOTE];
      this.line = null;
      this.nextLine();
    }
    this.emit();
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    playClip("menuClose", 0.5);
    this.emit();
  }

  togglePause() {
    if (this.paused) {
      this.resume();
      return;
    }
    if (this.phase !== "intro" && this.phase !== "play" && this.phase !== "beat") return;
    this.paused = true;
    this.keys.clear();
    this.stickX = 0;
    this.stickY = 0;
    this.touchRun = false;
    document.exitPointerLock?.();
    setMonsterBreath(0);
    playClip("menuOpen", 0.5);
    this.emit();
  }

  restartRun() {
    this.paused = false;
    playClip("menuClick", 0.55);
    this.begin(false);
  }

  quitToMenu() {
    this.paused = false;
    playClip("menuClose", 0.5);
    this.toTitle();
  }

  toTitle() {
    this.paused = false;
    this.phase = "title";
    this.mode = "none";
    this.clearCustomer();
    this.line = null;
    this.blurb = null;
    this.reading = null;
    this.note = false;
    this.setPlayerPosition(this.testMode ? this.spawnX : 0, this.testMode ? this.spawnZ : 6.6, this.testMode ? this.spawnY : 0);
    this.marius.root.position.set(this.player.x, this.player.y + this.characterOffsetY, this.player.z);
    this.marius.root.rotation.set(0, this.testMode ? this.spawnYaw : 0, 0);
    this.camYaw = this.testMode ? this.spawnYaw + Math.PI : 0;
    this.bodyYaw = this.testMode ? this.spawnYaw : 0;
    this.pitch = 0.42;
    this.heading = 0;
    this.shake = 0;
    swing(this.marius, 0);
    this.emit();
  }

  toggleMute() {
    this.muted = !this.muted;
    setMuted(this.muted);
    this.emit();
  }

  toggleMap() {
    if (this.phase === "title" || this.phase === "brief" || this.phase === "cine" || this.phase === "dying" || this.phase === "death") return;
    this.mapOpen = !this.mapOpen;
    playClip(this.mapOpen ? "menuOpen" : "menuClose", 0.5);
    this.emit();
  }

  dispose() {
    this.disposed = true;
    this.unGfx();
    this.unMist();
    cancelAnimationFrame(this.raf);
    this.timer.disconnect();
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    this.canvas.removeEventListener("pointerdown", this.onDown);
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("mousemove", this.onMouse);
    window.removeEventListener("gamepadconnected", this.onPadConnected);
    window.removeEventListener("gamepaddisconnected", this.onPadDisconnected);
    this.renderer.dispose();
    disposePs1();
    this.rain.geometry.dispose();
    (this.rain.material as THREE.Material).dispose();
    this.snowSheet?.geometry.dispose();
    (this.snowSheet?.material as THREE.Material | undefined)?.dispose();
    for (const flake of this.groundFlakes) {
      this.scene.remove(flake.mesh);
      (flake.mesh.material as THREE.Material).dispose();
    }
    this.groundFlakeGeometry?.dispose();
    this.groundFlakeTexture?.dispose();
    this.snowParticleTexture?.dispose();
    this.groundFlakes.length = 0;
    for (const print of this.prints) {
      print.mesh.geometry.dispose();
      (print.mesh.material as THREE.Material).dispose();
    }
    for (const mist of this.ambientMist) {
      this.scene.remove(mist.sprite);
      mist.sprite.material.dispose();
    }
    this.ambientMist.length = 0;
    this.ambientMistTexture?.dispose();
    this.ambientMistTexture = null;
  }

  private encounter() {
    return this.shift[this.index];
  }

  private finishBeat() {
    this.commitBest(false);
    if (this.strikes >= 2) {
      this.phase = "fired";
      this.line = null;
      this.emit();
      return;
    }
    if (this.index >= this.shift.length - 1) {
      this.phase = "dawn";
      this.line = null;
      this.commitBest(true);
      this.emit();
      return;
    }
    this.reading = null;
    this.mouthShown = false;
    this.blurb = null;
    this.line = null;
    this.phase = "play";
    this.mode = "out";
    this.target.set(0, 0, 6.8);
    this.emit();
  }

  private trySpawn() {
    return;
  }

  private spawn() {
    const encounter = this.encounter();
    if (!encounter) return;
    this.clearCustomer();
    this.customer = makeActor(encounter.person.id);
    this.reflection = makeActor(encounter.person.id, true);
    this.scene.add(this.customer.root);
    this.scene.add(this.reflection.root);
    this.place(this.customer, 3.4, 5.6, 0);
    this.mode = "in";
    this.target.set(3.4, 0, -3.2);
    this.blurb = null;
    this.mouthShown = false;
    playChime();
    this.emit();
  }

  private clearCustomer() {
    if (this.customer) {
      this.scene.remove(this.customer.root);
      this.customer = null;
    }
    if (this.reflection) {
      this.scene.remove(this.reflection.root);
      this.reflection = null;
    }
    this.mode = "none";
  }

  private place(actor: Actor, x: number, z: number, rotY: number) {
    actor.root.position.set(x, 0, z);
    actor.root.rotation.set(0, rotY, 0);
  }

  private nextLine() {
    this.line = this.queue.shift() ?? null;
  }

  private nearSpiegel() {
    const dx = this.player.x + 4.2;
    const dz = this.player.z - 0.2;
    return dx * dx + dz * dz < 2.55 * 2.55;
  }

  private nearMouth() {
    if (!this.customer || this.mode !== "wait") return false;
    const dx = this.player.x - this.customer.root.position.x;
    const dz = this.player.z - this.customer.root.position.z;
    return dx * dx + dz * dz < 1.9 * 1.9;
  }

  private nearId() {
    const x = Math.abs(this.player.x);
    const z = this.player.z;
    const front = x < 2.4 && z < -0.8 && z > -2.45;
    const back = x < 2.7 && z < -3.2 && z > -4.75;
    return front || back;
  }

  private nearestAction(): "spiegel" | "mund" | "ausweis" | null {
    if (this.phase !== "play" || this.mode !== "wait") return null;
    const options: { id: "spiegel" | "mund" | "ausweis"; d: number }[] = [];
    if (this.nearSpiegel()) {
      const dx = this.player.x + 4.2;
      const dz = this.player.z - 0.2;
      options.push({ id: "spiegel", d: dx * dx + dz * dz });
    }
    if (this.nearMouth() && this.customer) {
      const dx = this.player.x - this.customer.root.position.x;
      const dz = this.player.z - this.customer.root.position.z;
      options.push({ id: "mund", d: dx * dx + dz * dz });
    }
    if (this.nearId()) {
      const front = (this.player.z + 1.7) ** 2;
      const back = (this.player.z + 3.95) ** 2;
      options.push({ id: "ausweis", d: this.player.x ** 2 + Math.min(front, back) });
    }
    options.sort((a, b) => a.d - b.d);
    return options[0]?.id ?? null;
  }

  private hint(text: string) {
    this.aside = text;
    this.asideUntil = this.now + 8;
  }

  private movePlayer(dt: number) {
    if (this.phase === "title" || this.phase === "brief" || this.phase === "cine" || this.phase === "dying" || this.phase === "death" || this.phase === "fired" || this.phase === "dawn") {
      this.speed = 0;
      this.gait = "idle";
      if (this.phase === "dying" || this.phase === "death") stepMarius(this.marius, "die", dt, this.life);
      else if (this.phase === "title" || this.phase === "brief" || this.phase === "cine") stepMarius(this.marius, "idle", dt, this.life);
      return;
    }
    if (this.note || this.line || this.blurb || this.aside || this.lockOpen || this.qte > 0 || this.mapOpen || this.loadName || this.invOpen) {
      this.speed = 0;
      this.gait = this.phoneCallHurt ? "hurt" : "idle";
      // Keep the phone-call injured-idle clip advancing and looping until the
      // player dismisses the call dialogue.
      stepMarius(this.marius, this.phoneCallHurt ? "hurt" : "idle", dt, this.life);
      return;
    }
    if (this.shoveLeft > 0) {
      this.shoveLeft = Math.max(0, this.shoveLeft - dt);
      const t = 1 - this.shoveLeft / 1.45;
      if (!this.shoveHit && t > 0.42) {
        this.shoveHit = true;
        this.shoveTouch();
      }
      if (t > 0.18 && t < 0.5) this.slide(this.faceX * 2.4 * dt, this.faceZ * 2.4 * dt);
      this.turnToward(this.faceX, this.faceZ, dt);
      this.gait = "shove";
      this.speed = 4.4;
      this.marius.phase = t;
      stepMarius(this.marius, "shove", dt, this.life);
      return;
    }
    const turn =
      (this.keys.has("KeyA") || this.keys.has("ArrowLeft") ? 1 : 0) +
      (this.keys.has("KeyD") || this.keys.has("ArrowRight") ? -1 : 0) +
      this.padTurn -
      this.stickX;
    this.bodyYaw += clamp(turn, -1, 1) * dt * 2.4;
    this.marius.root.rotation.y = this.bodyYaw;
    let forward = this.padForward + this.stickY;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) forward += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) forward -= 1;
    forward = clamp(forward, -1, 1);
    const sneak = this.sneakHeld || this.padSneak || this.keys.has("ControlLeft") || this.keys.has("ControlRight");
    const hurt = this.life < 20;
    const run =
      !hurt &&
      !sneak &&
      forward > 0.2 &&
      (this.padRun || this.touchRun || this.stickY > 0.72 || this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"));
    const moving = Math.abs(forward) > 0.08;
    const gait: Gait =
      !moving ? "idle" : sneak ? "sneak" : forward < 0 ? "back" : run ? "run" : "walk";
    const pace = gait === "run" ? 5.1 : gait === "sneak" ? 1.05 : gait === "back" ? 1.45 : gait === "walk" ? 1.7 : 0;
    this.gait = gait;
    this.speed = moving ? pace : 0;
    if (moving) this.gaitPhase += dt * (gait === "run" ? 1.45 : gait === "sneak" ? 0.7 : 0.95);
    const fx = Math.sin(this.bodyYaw);
    const fz = Math.cos(this.bodyYaw);
    this.faceX = fx;
    this.faceZ = fz;
    this.heading = this.bodyYaw + Math.PI;
    if (!moving) {
      stepMarius(this.marius, gait, dt, this.life);
      return;
    }
    this.slide(fx * forward * pace * dt, fz * forward * pace * dt);
    this.blockStationExit();
    stepMarius(this.marius, gait, dt, this.life);
  }

  private buildChapterBoundaryFog(bounds: { minX: number; maxX: number; minZ: number; maxZ: number }) {
    const group = new THREE.Group();
    group.name = "chapter2-boundary-fog";
    const width = Math.max(12, bounds.maxX - bounds.minX);
    const depth = Math.max(12, bounds.maxZ - bounds.minZ);
    const height = 13;
    const material = new THREE.MeshBasicMaterial({
      color: 0x777783,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    const addWall = (w: number, x: number, z: number, alongZ = false) => {
      for (let layer = 0; layer < 3; layer++) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, height), material.clone());
        mesh.position.set(x, height * 0.5, z);
        mesh.rotation.y = alongZ ? Math.PI / 2 : 0;
        mesh.position.x += alongZ ? (layer - 1) * 1.2 : 0;
        mesh.position.z += alongZ ? 0 : (layer - 1) * 1.2;
        (mesh.material as THREE.MeshBasicMaterial).opacity = 0.24 + layer * 0.06;
        mesh.renderOrder = 3 + layer;
        mesh.frustumCulled = false;
        group.add(mesh);
      }
    };
    addWall(width, (bounds.minX + bounds.maxX) / 2, bounds.minZ);
    addWall(width, (bounds.minX + bounds.maxX) / 2, bounds.maxZ);
    addWall(depth, bounds.minX, (bounds.minZ + bounds.maxZ) / 2, true);
    addWall(depth, bounds.maxX, (bounds.minZ + bounds.maxZ) / 2, true);
    this.scene.add(group);
    this.boundaryFog = group;
  }

  private turnToward(mx: number, mz: number, dt: number) {
    if (mx * mx + mz * mz < 1e-6) return;
    const want = Math.atan2(mx, mz);
    let delta = want - this.marius.root.rotation.y;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    this.marius.root.rotation.y += delta * Math.min(1, dt * 8);
  }

  private stationReady() {
    return this.examined.has("bin") && this.examined.has("sink");
  }

  private blockStationExit() {
    if (this.testMode) return false;
    if (this.stationReady()) return false;
    if (this.player.z > -28) return false;
    this.setPlayerPosition(this.player.x, -26.5);
    if (this.now - this.stationGate > 2.4 && !this.line) {
      this.stationGate = this.now;
      this.line = {
        speaker: "MARIUS",
        text: "Ich kann noch nicht weiter, ohne in der Tankstelle nach einem Telefon zu suchen.",
      };
      this.emit();
    }
    return true;
  }

  private slide(dx: number, dz: number) {
    let x = this.player.x + dx;
    let z = this.player.z + dz;
    const pushed = this.collide(x, z);
    let px = pushed.x;
    let pz = pushed.z;
    if (this.customer && this.mode !== "none") {
      const cx = this.customer.root.position.x;
      const cz = this.customer.root.position.z;
      const ox = px - cx;
      const oz = pz - cz;
      const d2 = ox * ox + oz * oz;
      const min = 0.62;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        px = cx + (ox / d) * min;
        pz = cz + (oz / d) * min;
      }
    }
    const solid = this.collide(px, pz);
    if (this.testMode) {
      const margin = 1.6;
      const bx = clamp(solid.x, walk.minX + margin, walk.maxX - margin);
      const bz = clamp(solid.z, walk.minZ + margin, walk.maxZ - margin);
      const hitBoundary = Math.abs(bx - solid.x) > 0.001 || Math.abs(bz - solid.z) > 0.001;
      if (hitBoundary && this.now >= this.fogBoundaryNotice) {
        this.fogBoundaryNotice = this.now + 3.5;
        this.hint("Hier fühle ich mich unwohl. Der Nebel ist zu dicht – ich komme nicht hindurch. Ich sollte umkehren.");
        this.emit();
      }
      this.setPlayerPosition(bx, bz);
      return;
    }
    const bounded = inBounds(solid.x, solid.z);
    this.setPlayerPosition(bounded.x, bounded.z);
  }

  private shoveTouch() {
    const actor = this.customer;
    if (!actor) return;
    const dx = actor.root.position.x - this.player.x;
    const dz = actor.root.position.z - this.player.z;
    const fx = -Math.sin(this.heading);
    const fz = -Math.cos(this.heading);
    const along = dx * fx + dz * fz;
    const side = dx * fz - dz * fx;
    if (along > 0.15 && along < 1.3 && Math.abs(side) < 0.75) {
      actor.root.position.x += fx * 1.1;
      actor.root.position.z += fz * 1.1;
      playClip("impact", 0.6);
    }
  }

  private moveCustomer(dt: number) {
    const actor = this.customer;
    if (!actor || this.mode === "none" || this.mode === "wait") {
      if (actor && this.mode === "wait") {
        swing(actor, Math.sin(this.now * 1.6) * 0.05);
        actor.root.lookAt(0, 0, -4);
      }
      return;
    }
    const pos = actor.root.position;
    const dx = this.target.x - pos.x;
    const dz = this.target.z - pos.z;
    const dist = Math.hypot(dx, dz);
    const step = 1.55 * dt;
    if (dist <= step) {
      pos.x = this.target.x;
      pos.z = this.target.z;
      swing(actor, 0);
      if (this.mode === "in") {
        this.mode = "wait";
        const encounter = this.encounter();
        if (encounter) {
          this.blurb = { speaker: encounter.person.name, text: encounter.person.greeting };
          this.hint(GRUMBLE[this.index % GRUMBLE.length]);
        }
        this.emit();
      } else if (this.mode === "out") {
        this.index += 1;
        this.checked = [];
        this.mouthShown = false;
        this.blurb = null;
        this.spawn();
      }
      return;
    }
    const mx = dx / dist;
    const mz = dz / dist;
    pos.x += mx * step;
    pos.z += mz * step;
    actor.root.lookAt(pos.x + mx, 0, pos.z + mz);
    swing(actor, Math.sin(this.now * 8) * 0.5);
  }

  private updateReflection() {
    const src = this.customer;
    const dst = this.reflection;
    if (!src || !dst) return;
    const show = this.mode === "wait" || this.mode === "in";
    dst.root.visible = show;
    if (!show) return;
    const encounter = this.encounter();
    const lie = !!encounter && encounter.monster && encounter.cleanTest !== "spiegel";
    const z = clamp(src.root.position.z, -0.85, 1.35);
    dst.root.position.set(-5.28, 0, lie ? z + 0.32 : z);
    const fit = (LOOK_SCALE[encounter?.person.id ?? "hank"] ?? 1) * 0.7;
    dst.root.scale.setScalar(fit);
    dst.root.rotation.set(0, Math.PI / 2, 0);
    if (lie) {
      dst.spare.visible = true;
      dst.teeth.visible = true;
      swing(dst, 0.4);
    } else {
      dst.spare.visible = false;
      dst.teeth.visible = false;
      dst.arms[0].rotation.x = src.arms[1].rotation.x;
      dst.arms[1].rotation.x = src.arms[0].rotation.x;
      dst.legs[0].rotation.x = src.legs[1].rotation.x;
      dst.legs[1].rotation.x = src.legs[0].rotation.x;
    }
  }

  setSneak(on: boolean) {
    this.sneakHeld = on;
  }

  setLookBack(on: boolean) {
    this.touchLook = on;
  }

  shove() {
    if (this.shoveLeft > 0 || this.note || this.line || this.blurb || this.aside || this.lockOpen) return;
    if (this.phase === "title" || this.phase === "dying" || this.phase === "death" || this.phase === "fired" || this.phase === "dawn") return;
    this.shoveLeft = 1.45;
    this.shoveHit = false;
  }

  private aimShot() {
    const x = this.player.x;
    const z = this.player.z;
    let best = this.shot;
    let bestScore = Infinity;
    for (let i = 0; i < SHOTS.length; i++) {
      const shot = SHOTS[i];
      const dx = x - shot.at[0];
      const dz = z - shot.at[2];
      const dist = Math.hypot(dx, dz) || 0.001;
      const vx = shot.look[0] - shot.at[0];
      const vz = shot.look[2] - shot.at[2];
      const span = Math.hypot(vx, vz) || 1;
      const facing = (dx * vx + dz * vz) / (dist * span);
      let score = (x - shot.look[0]) ** 2 + (z - shot.look[2]) ** 2;
      if (facing < -0.15) score += 30;
      if (i === this.shot) score *= 0.84;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    this.shot = best;
    const shot = SHOTS[this.shot];
    const vx = shot.look[0] - shot.at[0];
    const vz = shot.look[2] - shot.at[2];
    this.camYaw = Math.atan2(-vx, -vz);
  }

  private updateDeathCamera() {
    const px = this.player.x;
    const pz = this.player.z;
    const baseY = this.player.y + this.characterOffsetY;
    const forwardX = Math.sin(this.bodyYaw);
    const forwardZ = Math.cos(this.bodyYaw);
    const rightX = Math.cos(this.bodyYaw);
    const rightZ = -Math.sin(this.bodyYaw);
    const shots = [
      {
        position: new THREE.Vector3(
          px - forwardX * 3.5 - rightX * 0.9,
          baseY + 1.8,
          pz - forwardZ * 3.5 - rightZ * 0.9,
        ),
        look: new THREE.Vector3(px, baseY + 1.0, pz),
        fov: 47,
      },
      {
        position: new THREE.Vector3(
          px + rightX * 2.7 + forwardX * 0.25,
          baseY + 0.82,
          pz + rightZ * 2.7 + forwardZ * 0.25,
        ),
        look: new THREE.Vector3(px, baseY + 0.58, pz),
        fov: 41,
      },
      {
        position: new THREE.Vector3(
          px + forwardX * 0.5 - rightX * 2.8,
          baseY + 4.6,
          pz + forwardZ * 0.5 - rightZ * 2.8,
        ),
        look: new THREE.Vector3(px, baseY + 0.3, pz),
        fov: 49,
      },
    ];
    const segmentDuration = this.deathDuration / shots.length;
    const shotIndex = Math.min(shots.length - 1, Math.floor(this.deathTimer / segmentDuration));
    const previous = shots[Math.max(0, shotIndex - 1)];
    const current = shots[shotIndex];
    const elapsedInShot = this.deathTimer - shotIndex * segmentDuration;
    const rawBlend = shotIndex === 0 ? 1 : Math.max(0, Math.min(1, elapsedInShot / 0.28));
    const blend = rawBlend * rawBlend * (3 - 2 * rawBlend);
    const position = previous.position.clone().lerp(current.position, blend);
    const look = previous.look.clone().lerp(current.look, blend);
    const fov = previous.fov + (current.fov - previous.fov) * blend;
    if (Math.abs(this.camera.fov - fov) > 0.1) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.copy(position);
    this.camera.lookAt(look);
  }

  private updateCamera(dt: number) {
    if (this.phase === "dying" || this.phase === "death") {
      this.updateDeathCamera();
      return;
    }
    if (this.phase === "title") {
      this.cine += dt * (this.reduce ? 0 : 0.12);
      const car = this.anchors?.car;
      const tunnel = this.anchors?.tunnel;
      const px = car?.x ?? this.spawnX;
      const pz = car?.z ?? this.spawnZ;
      const shots = [
        { x: px + 6.4, y: 2.35, z: pz + 2.4, lx: px, ly: 1.15, lz: pz },
        { x: px - 1.6, y: 1.7, z: pz - 7.2, lx: px + 0.4, ly: 1.05, lz: pz - 0.6 },
        { x: (tunnel?.x ?? px) + 4.8, y: 2.5, z: (tunnel?.z ?? pz) + 16, lx: tunnel?.x ?? px, ly: 1.3, lz: tunnel?.z ?? pz },
      ];
      const span = 6.5;
      const u = (this.cine % (shots.length * span)) / span;
      const i = Math.floor(u) % shots.length;
      const next = shots[(i + 1) % shots.length];
      const t = u - Math.floor(u);
      const k = t * t * (3 - 2 * t);
      const a = shots[i];
      const mix = (p: number, q: number) => p + (q - p) * k;
      if (Math.abs(this.camera.fov - 52) > 0.1) {
        this.camera.fov = 52;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.set(mix(a.x, next.x), mix(a.y, next.y), mix(a.z, next.z));
      this.camera.lookAt(mix(a.lx, next.lx), mix(a.ly, next.ly), mix(a.lz, next.lz));
      return;
    }
    if (this.phase === "cine") {
      this.cine += dt;
      const dur = 4.4;
      const t = Math.min(1, this.cine / dur);
      const k = t * t * (3 - 2 * t);
      const px = this.player.x;
      const pz = this.player.z;
      const yaw = this.bodyYaw;
      const fromX = px - Math.sin(yaw) * 1.2;
      const fromZ = pz - Math.cos(yaw) * 4.5;
      const horiz = 3.4 * Math.cos(this.pitch);
      const orbit = yaw + Math.PI;
      const toX = px + Math.sin(orbit) * horiz + Math.cos(yaw) * 0.48;
      const toY = 1.67 + 1.55 * Math.sin(this.pitch);
      const toZ = pz + Math.cos(orbit) * horiz - Math.sin(yaw) * 0.48;
      this.camera.position.set(fromX + (toX - fromX) * k, 16 + (toY - 16) * k, fromZ + (toZ - fromZ) * k);
      this.camera.lookAt(px, 1.27, pz);
      if (t >= 1) {
        this.phase = "play";
        this.camSettled = false;
        this.emit();
      }
      return;
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 0.6);
    this.lookHold = Math.max(0, this.lookHold - dt);
    const behind = this.keys.has("KeyQ") || this.padLookBack || this.touchLook;
    if (behind) {
      this.lookHold = 0.25;
      this.lookYaw += (Math.PI - this.lookYaw) * Math.min(1, dt * 9);
    } else if (this.lookHold <= 0) {
      this.lookYaw += (0 - this.lookYaw) * Math.min(1, dt * 0.85);
    }
    const shake = this.reduce ? 0 : this.shake;
    if (Math.abs(this.camera.fov - 52) > 0.1) {
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
    }
    const orbit = this.bodyYaw + Math.PI + this.lookYaw;
    const side = this.bodyYaw + this.lookYaw;
    // Give the full 2.2 m Kiko model room in the 4:3 mobile viewport.
    // The old 3.4 m boom cropped the head on iPhone landscape/embedded Safari.
    const horiz = 4.2 * Math.cos(this.pitch);
    const actorBaseY = this.player.y + this.characterOffsetY;
    const targetHeight = actorBaseY + 1.74;
    const aimed = this.clipCamera(
      this.player.x,
      this.player.z,
      this.player.x + Math.sin(orbit) * horiz + Math.cos(side) * 0.48,
      this.player.z + Math.cos(orbit) * horiz - Math.sin(side) * 0.48,
    );
    const cameraGap = Math.hypot(aimed.x - this.player.x, aimed.z - this.player.z);
    const normalCameraHeight = actorBaseY + 2.40 + 1.55 * Math.sin(this.pitch);
    // In a narrow corridor the only clear camera point may be close to a wall.
    // Raise it above waist-height props, and never allow it to sit inside Kiko.
    const vert = cameraGap < 1.55 ? actorBaseY + 3.15 : normalCameraHeight;
    // Always track the player's torso, not a point far in front of him.
    // The camera solver may move to either shoulder or the front in tight areas.
    const lookX = this.player.x;
    const lookZ = this.player.z;
    if (!this.camSettled) {
      this.camAt.set(aimed.x, vert, aimed.z);
      this.camLook.set(lookX, targetHeight, lookZ);
      this.camSettled = true;
    } else {
      const k = 1 - Math.exp(-dt * 6.5);
      this.camAt.x += (aimed.x - this.camAt.x) * k;
      this.camAt.y += (vert - this.camAt.y) * k;
      this.camAt.z += (aimed.z - this.camAt.z) * k;
      this.camLook.x += (lookX - this.camLook.x) * k;
      this.camLook.y += (targetHeight - this.camLook.y) * k;
      this.camLook.z += (lookZ - this.camLook.z) * k;
    }
    this.camera.position.set(
      this.camAt.x + (shake ? (Math.random() - 0.5) * shake : 0),
      this.camAt.y,
      this.camAt.z,
    );
    this.camera.lookAt(this.camLook.x, this.camLook.y, this.camLook.z);
  }

  private nudgeLook(dx: number, dy: number) {
    this.lookYaw = clamp(this.lookYaw - dx * 0.0026, -1.25, 1.25);
    this.pitch = clamp(this.pitch + dy * 0.0018, 0.16, 0.58);
    this.lookHold = 0.45;
  }

  private clipCamera(px: number, pz: number, cx: number, cz: number) {
    const dx = cx - px;
    const dz = cz - pz;
    const max = Math.hypot(dx, dz);
    if (max < 0.2) return { x: cx, z: cz };

    const baseAngle = Math.atan2(dz, dx);
    // Keep the camera outside the player's body. In narrow streets or indoors,
    // a straight rear boom may hit a wall; choose the clearest shoulder angle
    // instead of collapsing the camera to 20 cm behind Kiko (first-person view).
    const offsets = [0, 0.65, -0.65, 1.3, -1.3, 1.95, -1.95, 2.6, -2.6, Math.PI];
    const minimumBodyClearance = 1.55;
    let best = { x: cx, z: cz };
    let bestScore = -Infinity;
    let bestDistance = -1;

    for (const offset of offsets) {
      const angle = baseAngle + offset;
      const ux = Math.cos(angle);
      const uz = Math.sin(angle);
      let limit = max;

      for (const block of this.blocks) {
        const minX = block.x - 0.15;
        const maxX = block.x + block.w + 0.15;
        const minZ = block.z - 0.15;
        const maxZ = block.z + block.d + 0.15;
        const invX = 1 / (Math.abs(ux) < 1e-6 ? 1e-6 * (ux < 0 ? -1 : 1) : ux);
        const invZ = 1 / (Math.abs(uz) < 1e-6 ? 1e-6 * (uz < 0 ? -1 : 1) : uz);
        let tmin = 0;
        let tmax = limit;
        const tx1 = (minX - px) * invX;
        const tx2 = (maxX - px) * invX;
        tmin = Math.max(tmin, Math.min(tx1, tx2));
        tmax = Math.min(tmax, Math.max(tx1, tx2));
        const tz1 = (minZ - pz) * invZ;
        const tz2 = (maxZ - pz) * invZ;
        tmin = Math.max(tmin, Math.min(tz1, tz2));
        tmax = Math.min(tmax, Math.max(tz1, tz2));
        if (tmax >= tmin && tmin > 0.05 && tmin < limit) {
          limit = Math.max(0, tmin - 0.14);
        }
      }

      const distance = Math.max(0, limit);
      // Strongly prefer a camera point beyond the character capsule; among
      // those, prefer the longest unobstructed view and the smallest orbit shift.
      const clearanceBonus = distance >= minimumBodyClearance ? 100 : distance * 10;
      const score = clearanceBonus + distance - Math.abs(offset) * 0.45;
      if (score > bestScore || (score === bestScore && distance > bestDistance)) {
        bestScore = score;
        bestDistance = distance;
        best = { x: px + ux * distance, z: pz + uz * distance };
      }
    }

    // If every horizontal route is blocked, retain the least-obstructed
    // point; updateCamera raises the boom above the nearby collision instead
    // of placing the near plane inside the player.
    return best;
  }

  private pollPad(dt: number) {
    let connected: Gamepad[] = [];
    try {
      const pads = navigator.getGamepads?.();
      connected = pads ? Array.from(pads).filter((item): item is Gamepad => Boolean(item?.connected)) : [];
    } catch {
      connected = [];
    }
    const pad =
      connected.find((item) => item.index === this.padIndex) ??
      connected.find((item) => isXboxGamepad(item)) ??
      connected.find((item) => item.mapping === "standard") ??
      connected[0] ??
      null;
    const xbox = isXboxGamepad(pad);
    if (Boolean(pad) !== this.padOn || xbox !== this.padXbox || (pad?.index ?? -1) !== this.padIndex) {
      this.padOn = Boolean(pad);
      this.padXbox = xbox;
      this.padIndex = pad?.index ?? -1;
      this.padDown.fill(false);
      this.padStick = { u: false, d: false, l: false, r: false };
      this.emit();
    }
    this.padTurn = 0;
    this.padForward = 0;
    this.padSneak = false;
    this.padRun = false;
    this.padLookBack = false;
    if (!pad) return;
    const dead = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
    const lx = dead(pad.axes[0] ?? 0);
    const ly = dead(pad.axes[1] ?? 0);
    const rx = dead(pad.axes[2] ?? 0);
    const ry = dead(pad.axes[3] ?? 0);
    const down = pad.buttons.map((button) => Boolean(button?.pressed) || (button?.value ?? 0) > 0.45);
    const edge = (index: number) => Boolean(down[index]) && !this.padDown[index];
    if (down.some(Boolean)) followPadAudio();
    if (this.invOpen) {
      const stick = { u: ly < -0.55, d: ly > 0.55, l: lx < -0.55, r: lx > 0.55 };
      if (edge(14) || (stick.l && !this.padStick.l)) this.pickSlot(this.slot - 1);
      else if (edge(15) || (stick.r && !this.padStick.r)) this.pickSlot(this.slot + 1);
      else if (edge(0)) this.useItem();
      else if (edge(1) || edge(11)) this.toggleInv();
      this.padStick = stick;
      for (let i = 0; i < this.padDown.length; i++) this.padDown[i] = Boolean(down[i]);
      return;
    }
    if (edge(11) && (this.phase === "intro" || this.phase === "play")) {
      this.toggleInv();
      for (let i = 0; i < this.padDown.length; i++) this.padDown[i] = Boolean(down[i]);
      return;
    }
    const menu = this.phase === "title" || this.paused;
    if (menu) {
      const stick = {
        u: ly < -0.55,
        d: ly > 0.55,
        l: lx < -0.55,
        r: lx > 0.55,
      };
      let name = "";
      if (edge(12) || (stick.u && !this.padStick.u)) name = "up";
      else if (edge(13) || (stick.d && !this.padStick.d)) name = "down";
      else if (edge(14) || (stick.l && !this.padStick.l)) name = "left";
      else if (edge(15) || (stick.r && !this.padStick.r)) name = "right";
      else if (edge(0)) name = "a";
      else if (edge(1)) name = "b";
      this.padStick = stick;
      if (name) {
        this.padEdge = name;
        this.padSeq += 1;
        this.emit();
      }
      if (edge(9) && this.paused) this.resume();
      for (let i = 0; i < this.padDown.length; i++) this.padDown[i] = Boolean(down[i]);
      return;
    }
    this.padTurn = clamp(-lx, -1, 1);
    this.padForward = clamp(-ly, -1, 1);
    if (down[12]) this.padForward = 1;
    if (down[13]) this.padForward = -1;
    if (down[14]) this.padTurn = 1;
    if (down[15]) this.padTurn = -1;
    if (rx !== 0 || ry !== 0) {
      this.lookYaw = clamp(this.lookYaw - rx * dt * 2.2, -1.25, 1.25);
      this.pitch = clamp(this.pitch + ry * dt * 1.3, 0.16, 0.52);
      this.lookHold = 0.6;
    }
    this.padSneak = Boolean(down[4] || down[6]);
    this.padRun = Boolean(down[5] || down[7]);
    this.padLookBack = Boolean(down[3]);
    if (this.qte > 0 && down[0]) {
      this.qteBar = Math.min(1, this.qteBar + dt * 0.85);
      this.emit();
    } else if (edge(0)) {
      if (this.note) this.closeNote();
      else if (this.line || this.blurb || this.aside) this.advance();
      else this.context();
    }
    if (edge(1)) {
      if (this.note) this.closeNote();
      else if (this.lockOpen) this.closeLock();
      else if (this.mapOpen) this.toggleMap();
    }
    if (edge(2) && this.qte <= 0) this.shove();
    if (edge(8)) this.toggleMap();
    if (edge(9) && (this.phase === "intro" || this.phase === "play" || this.phase === "beat")) {
      this.paused = true;
      this.keys.clear();
      document.exitPointerLock?.();
      setMonsterBreath(0);
      playClip("menuOpen", 0.5);
      this.emit();
    }
    for (let i = 0; i < this.padDown.length; i++) this.padDown[i] = Boolean(down[i]);
  }

  private ambience() {
    if (this.testMode) return;
    const nearStation =
      this.anchors != null &&
      Math.hypot(this.player.x - this.anchors.station.x, this.player.z - this.anchors.station.z) < 7;
    if (!this.entered && (nearStation || (!this.anchors && this.player.z < 3.55)) && (this.phase === "intro" || this.phase === "play")) {
      this.entered = true;
      if (!this.noteRead) {
        this.queue.push(...INSIDE);
        if (!this.line) this.nextLine();
      }
      this.trySpawn();
      this.emit();
    }
    const nearSign =
      this.anchors != null && Math.hypot(this.player.x - this.anchors.sign.x, this.player.z - this.anchors.sign.z) < 8;
    if (!this.sawPumps && (nearSign || (!this.anchors && this.player.z > 7.4 && this.player.z < 16)) && this.phase !== "title") {
      this.sawPumps = true;
      this.hint("Schnee auf den Säulen. Hier tankt heute niemand. Ich auch nicht. Ich will nur, dass der Wagen anspringt.");
    }
    const nearTunnel =
      this.anchors != null &&
      Math.hypot(this.player.x - this.anchors.tunnel.x, this.player.z - this.anchors.tunnel.z) < 8;
    if (!this.sawTunnel && (nearTunnel || (!this.anchors && this.player.z > 29 && this.player.z < 36)) && this.phase !== "title") {
      this.sawTunnel = true;
      this.hint("Leer. Kein Licht im Tunnel. Normalerweise ist da keiner. Heute auch nicht.");
    }
    if (!this.sawCooler && this.nearSpiegel() && this.phase !== "title") {
      this.sawCooler = true;
      this.hint("Die Kühltruhe brummt gegen die Kälte. Mich geht das nichts an.");
    }
    if ((this.phase === "intro" || this.phase === "play") && this.player.z < -145) {
      if (!this.sawCity) {
        this.sawCity = true;
        this.line = {
          speaker: "MARIUS",
          text: "Ich erkenne Bergheim nicht mehr wieder. Wo bin ich?",
        };
        this.emit();
      }
      const foe = this.reaper;
      if (foe && foe.mode !== "away" && foe.mode !== "hunt" && foe.mode !== "stun" && !foe.root.visible) {
        foe.mode = "away";
        foe.scare = 7 + Math.random() * 5;
        foe.search = 0;
        foe.lost = 0;
        foe.noticed = false;
        foe.root.visible = false;
        setBossMusic(false);
        setMonsterBreath(0);
      }
    }
    if (this.aside && this.line) this.aside = null;
  }

  private zoneAt(x: number, z: number): AreaId {
    return areaOf(x, z, this.area);
  }

  private considerArea() {
    if (this.testMode) return;
    if (!this.areas || this.loadName) return;
    if (this.phase !== "intro" && this.phase !== "play") return;
    const next = this.zoneAt(this.player.x, this.player.z);
    if (next !== this.area) this.beginArea(next);
  }

  private beginArea(next: AreaId) {
    this.area = next;
    this.nextArea = next;
  }

  private pumpLoad() {
    if (!this.loadName) return;
    this.cullFog();
    const paced = Math.min(1, (this.now - this.loadStart) / 0.55);
    this.loadBar = Math.max(0.15, paced);
    if (paced < 1) {
      const shown = Math.round(this.loadBar * 20);
      if (shown !== this.loadShown) {
        this.loadShown = shown;
        this.emit();
      }
      return;
    }
    this.loadName = null;
    this.loadBar = 1;
    this.emit();
  }

  private indexProps() {
    if (!this.areas) return;
    const corner = new THREE.Vector3();
    for (const id of ["tank", "city", "camp"] as const) {
      const list = this.props[id];
      list.length = 0;
      for (const mesh of this.areas[id]) {
        const geo = (mesh as THREE.Mesh).geometry;
        if (!geo) continue;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const box = geo.boundingBox;
        if (!box) continue;
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        const m = mesh.matrixWorld;
        for (const x of [box.min.x, box.max.x]) {
          for (const y of [box.min.y, box.max.y]) {
            for (const z of [box.min.z, box.max.z]) {
              corner.set(x, y, z).applyMatrix4(m);
              if (corner.x < minX) minX = corner.x;
              if (corner.x > maxX) maxX = corner.x;
              if (corner.z < minZ) minZ = corner.z;
              if (corner.z > maxZ) maxZ = corner.z;
            }
          }
        }
        // Clone materials per prop so fading one building never changes another
        // object that shares the same GLTF material.
        const fadeMaterials: { material: THREE.Material; baseOpacity: number }[] = [];
        mesh.traverse((node) => {
          const part = node as THREE.Mesh;
          if (!part.isMesh || !part.material) return;
          const source = Array.isArray(part.material) ? part.material : [part.material];
          const clones = source.map((material) => {
            const clone = material.clone();
            const baseOpacity = "opacity" in clone ? Number((clone as THREE.Material & { opacity: number }).opacity) : 1;
            if ("transparent" in clone) {
              const standard = clone as THREE.Material & { transparent: boolean; opacity: number; depthWrite: boolean };
              standard.transparent = true;
              standard.opacity = 0;
              standard.depthWrite = false;
            }
            fadeMaterials.push({ material: clone, baseOpacity });
            return clone;
          });
          part.material = Array.isArray(part.material) ? clones : clones[0];
        });
        mesh.visible = false;
        list.push({ mesh, minX, maxX, minZ, maxZ, targetOpacity: 0, fadeMaterials });
      }
    }
  }

  private cullFog() {
    const px = this.player.x;
    const pz = this.player.z;
    const show = Math.max(8, this.reach - 7);
    const hide = this.reach + 3;
    for (const id of ["tank", "city", "camp"] as const) {
      const list = this.props[id];
      for (const prop of list) {
        const dx = px < prop.minX ? prop.minX - px : px > prop.maxX ? px - prop.maxX : 0;
        const dz = pz < prop.minZ ? prop.minZ - pz : pz > prop.maxZ ? pz - prop.maxZ : 0;
        const near = dx * dx + dz * dz;
        // Start fading buildings in well before the hard fog edge; fade them out
        // again only after they have moved safely behind it.
        if (near <= show * show) {
          prop.targetOpacity = 1;
          prop.mesh.visible = true;
        } else if (near >= hide * hide) {
          prop.targetOpacity = 0;
          prop.mesh.visible = true;
        }
      }
    }
  }

  private fadeAreaProps(dt: number) {
    const fadeSpeed = 0.48; // seconds to dissolve through the fog, not pop in
    for (const id of ["tank", "city", "camp"] as const) {
      for (const prop of this.props[id]) {
        const current = prop.fadeMaterials[0]?.material
          ? Number((prop.fadeMaterials[0].material as THREE.Material & { opacity: number }).opacity) /
            Math.max(0.001, prop.fadeMaterials[0].baseOpacity)
          : (prop.mesh.visible ? 1 : 0);
        const next = prop.targetOpacity > current
          ? Math.min(prop.targetOpacity, current + dt / fadeSpeed)
          : Math.max(prop.targetOpacity, current - dt / fadeSpeed);
        for (const entry of prop.fadeMaterials) {
          const material = entry.material as THREE.Material & { opacity: number; depthWrite: boolean };
          material.opacity = entry.baseOpacity * next;
          material.depthWrite = next >= 0.98 && entry.baseOpacity >= 0.999;
        }
        if (next <= 0.001 && prop.targetOpacity === 0) prop.mesh.visible = false;
        else if (next > 0.001) prop.mesh.visible = true;
      }
    }
  }

  /**
   * Soft moving street mist for the Katzenelnbogen chapter.
   * Sprite count is deliberately small and each sprite uses one shared
   * procedural texture to keep the effect inexpensive on mobile GPUs.
   */
  private buildAmbientMist() {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (!context) return;

    context.clearRect(0, 0, 128, 128);
    context.globalCompositeOperation = "lighter";
    context.filter = "blur(9px)";
    const clouds = [
      [34, 46, 31, 18, 0.56],
      [68, 34, 34, 20, 0.44],
      [91, 67, 25, 22, 0.42],
      [57, 82, 39, 19, 0.38],
      [23, 91, 24, 17, 0.34],
      [75, 105, 25, 13, 0.28],
    ] as const;
    for (const [x, y, rx, ry, alpha] of clouds) {
      const gradient = context.createRadialGradient(x, y, 2, x, y, Math.max(rx, ry));
      gradient.addColorStop(0, `rgba(255,255,255,${alpha})`);
      gradient.addColorStop(0.48, `rgba(255,255,255,${alpha * 0.52})`);
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      context.fillStyle = gradient;
      context.beginPath();
      context.ellipse(x, y, rx, ry, (x + y) * 0.013, 0, Math.PI * 2);
      context.fill();
    }
    context.filter = "none";
    context.globalCompositeOperation = "source-over";

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    this.ambientMistTexture = texture;

    const count = MIST_COUNTS.ultra;
    for (let i = 0; i < count; i++) {
      const width = 4.2 + Math.random() * 4.8;
      const depth = 1.35 + Math.random() * 1.7;
      const opacity = 0.12 + Math.random() * 0.075;
      const material = new THREE.SpriteMaterial({
        map: texture,
        color: 0xbfc8d2,
        transparent: true,
        opacity,
        depthWrite: false,
        depthTest: true,
        fog: true,
        blending: THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(material);
      sprite.scale.set(width, depth, 1);
      sprite.frustumCulled = false;
      sprite.renderOrder = 0;
      this.scene.add(sprite);

      this.ambientMist.push({
        sprite,
        offsetX: (Math.random() - 0.5) * 21,
        offsetZ: (Math.random() - 0.5) * 18,
        height: 0.16 + Math.random() * 1.15,
        phase: Math.random() * Math.PI * 2,
        speed: 0.13 + Math.random() * 0.16,
        drift: 0.55 + Math.random() * 1.25,
        width,
        depth,
        opacity,
      });
    }
    this.applyMistLevel(this.activeMistLevel);
    this.updateAmbientMist(0);
  }

  private applyMistLevel(level: MistLevel) {
    this.activeMistLevel = level;
    const requested = MIST_COUNTS[level];
    // Keep a useful mist presence even on mobile; low-memory devices cap
    // the maximum number of active sprites rather than disabling the effect.
    const active = this.performanceLocked ? Math.min(requested, 30) : requested;
    this.ambientMist.forEach((mist, index) => {
      const enabled = index < active;
      mist.sprite.visible = enabled;
      (mist.sprite.material as THREE.SpriteMaterial).opacity = enabled ? mist.opacity : 0;
    });
  }

  private updateAmbientMist(dt: number) {
    if (!this.ambientMist.length) return;
    const px = this.player.x;
    const py = this.player.y;
    const pz = this.player.z;
    for (const mist of this.ambientMist) {
      const t = this.now * mist.speed + mist.phase;
      const slowWave = Math.sin(t * 0.62);
      mist.sprite.position.set(
        px + mist.offsetX + Math.sin(t) * mist.drift + Math.sin(t * 0.43) * 0.34,
        py + mist.height + slowWave * 0.12,
        pz + mist.offsetZ + Math.cos(t * 0.78) * mist.drift * 0.72,
      );
      const swell = 1 + Math.sin(t * 0.54 + mist.phase) * 0.045;
      mist.sprite.scale.set(mist.width * swell, mist.depth * (1 + slowWave * 0.04), 1);
      (mist.sprite.material as THREE.SpriteMaterial).opacity = mist.opacity * (0.88 + (slowWave + 1) * 0.06);
    }
  }

  private bootSnow() {
    const sheet = new THREE.MeshBasicMaterial({
      color: 0xd5dbe3,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const snow = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), sheet);
    snow.rotation.x = -Math.PI / 2;
    snow.position.y = 0.04;
    snow.frustumCulled = false;
    snow.renderOrder = 1;
    this.scene.add(snow);
    this.snowSheet = snow;

    // A small rolling pool of ground flakes is scattered around the player.
    // Each flake gets an independent lifetime and fades only as it disappears.
    this.groundFlakeGeometry = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 32; i++) {
      const material = new THREE.MeshBasicMaterial({
        map: this.groundFlakeTexture,
        color: 0xe7edf5,
        transparent: true,
        opacity: 0,
        alphaTest: 0.025,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        fog: false,
      });
      const flake = new THREE.Mesh(this.groundFlakeGeometry, material);
      flake.rotation.x = -Math.PI / 2;
      flake.visible = false;
      flake.frustumCulled = false;
      flake.renderOrder = 4;
      this.scene.add(flake);
      this.groundFlakes.push({ mesh: flake, life: 0, duration: 1.5 });
    }

    for (let i = 0; i < 4; i++) {
      const mark = new THREE.Mesh(
        new THREE.PlaneGeometry(0.22, 0.48),
        new THREE.MeshBasicMaterial({
          color: 0x2e3136,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        }),
      );
      mark.rotation.x = -Math.PI / 2;
      mark.visible = false;
      mark.frustumCulled = false;
      mark.renderOrder = 2;
      this.scene.add(mark);
      this.prints.push({ mesh: mark, life: 0 });
    }
  }

  private snowGroundHeightAt(x: number, z: number): number | null {
    if (!this.walkables.length) return null;
    this.groundRaycaster.near = 0;
    this.groundRaycaster.far = 38;
    this.groundRaycaster.set(this.groundOrigin.set(x, this.player.y + 16, z), this.groundDown);
    const hits = this.groundRaycaster.intersectObjects(this.walkables, false);
    for (const hit of hits) {
      if (!hit.face) continue;
      const normal = hit.face.normal
        .clone()
        .applyMatrix3(this.groundNormalMatrix.getNormalMatrix(hit.object.matrixWorld))
        .normalize();
      if (Math.abs(normal.y) < 0.58) continue;
      if (hit.point.y > this.player.y + 7 || hit.point.y < this.player.y - 20) continue;
      return hit.point.y;
    }
    return null;
  }

  private spawnGroundFlake() {
    if (!this.groundFlakeTexture || !this.groundFlakes.length || !this.walkables.length) return;
    const slot = this.groundFlakes.find((flake) => flake.life <= 0);
    if (!slot) return;

    // Sample all around Kiko, not only along his footprints. This also lays
    // flakes over sidewalks, roads, plazas and other registered walkable mesh.
    for (let attempt = 0; attempt < 5; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = 3 + Math.random() * 14;
      const x = this.player.x + Math.cos(angle) * distance;
      const z = this.player.z + Math.sin(angle) * distance;
      const y = this.snowGroundHeightAt(x, z);
      if (y === null) continue;

      slot.duration = 1 + Math.random();
      slot.life = slot.duration;
      slot.mesh.position.set(x, y + 0.035, z);
      slot.mesh.rotation.set(-Math.PI / 2, Math.random() * Math.PI * 2, 0);
      const size = 0.18 + Math.random() * 0.28;
      slot.mesh.scale.set(size, size, 1);
      (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.82;
      slot.mesh.visible = true;
      return;
    }
  }

  private updateGroundFlakes(dt: number) {
    this.groundFlakeSpawnAcc += dt;
    while (this.groundFlakeSpawnAcc >= 0.13) {
      this.groundFlakeSpawnAcc -= 0.13;
      this.spawnGroundFlake();
    }

    for (const flake of this.groundFlakes) {
      if (flake.life <= 0) continue;
      flake.life = Math.max(0, flake.life - dt);
      const fadeTime = 0.24;
      const fade = flake.life < fadeTime ? flake.life / fadeTime : 1;
      (flake.mesh.material as THREE.MeshBasicMaterial).opacity = fade * 0.82;
      if (flake.life <= 0) flake.mesh.visible = false;
    }
  }

  private stampFoot() {
    let slot = this.prints[0];
    for (const print of this.prints) if (print.life < slot.life) slot = print;
    const side = this.stepSide ? 1 : -1;
    this.stepSide = !this.stepSide;
    const yaw = this.bodyYaw;
    slot.mesh.position.set(
      this.player.x + Math.cos(yaw) * side * 0.13,
      0.055,
      this.player.z - Math.sin(yaw) * side * 0.13,
    );
    slot.mesh.rotation.z = -yaw;
    slot.mesh.visible = true;
    slot.life = 1;
    (slot.mesh.material as THREE.MeshBasicMaterial).opacity = 0.82;
  }

  private fadePrints(dt: number) {
    if (this.speed > 0.2 && this.gait !== "idle" && this.gait !== "shove") {
      this.stepAcc += dt;
      const gap = this.gait === "run" ? 0.32 : this.gait === "sneak" ? 0.58 : 0.44;
      if (this.stepAcc >= gap) {
        this.stepAcc = 0;
        this.stampFoot();
      }
    } else {
      this.stepAcc = 0;
    }
    for (const print of this.prints) {
      if (!print.mesh.visible) continue;
      print.life -= dt / 1.55;
      const mat = print.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, print.life) * 0.82;
      if (print.life <= 0) print.mesh.visible = false;
    }
    if (this.snowSheet) this.snowSheet.position.set(this.player.x, 0.04, this.player.z);
  }

  private step(dt: number) {
    setAmbience(this.phase !== "title" && !this.paused);
    this.pollPad(dt);
    if (this.paused) {
      this.resize();
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.resize();
    this.pumpLoad();
    this.movePlayer(dt);
    if (this.phase === "dying") {
      this.deathTimer = Math.min(this.deathDuration, this.deathTimer + dt);
      if (this.deathTimer >= this.deathDuration) {
        this.phase = "death";
        this.emit();
      }
    }
    this.updatePlayerGravity(dt);
    if ((this.phase === "intro" || this.phase === "play") && this.qte <= 0 && this.life > 0 && this.life < 20) {
      this.life = Math.min(20, this.life + dt * 0.7);
    }
    this.considerArea();
    if ((this.phase === "intro" || this.phase === "play") && !this.loadName) {
      this.cullAcc += dt;
      if (this.cullAcc > 0.2) {
        this.cullAcc = 0;
        this.cullFog();
      }
    }
    this.fadeAreaProps(dt);
    this.fadePrints(dt);
    this.updateGroundFlakes(dt);
    stepFeet(this.gait, dt, () => this.footstepSurfaceAtPlayer());
    this.moveCustomer(dt);
    this.stepReaper(dt);
    this.updateReflection();
    this.ambience();
    let environmentProfile: EnvironmentProfileId;
    if (this.phase === "dying" || this.phase === "death") {
      environmentProfile = "death";
      setBossMusic(false);
      if (this.customer) {
        const pos = this.customer.root.position;
        pos.x += (this.player.x - pos.x) * Math.min(1, dt * 1.4);
        pos.z += (this.player.z - pos.z) * Math.min(1, dt * 1.4);
        this.customer.root.lookAt(this.player.x, 0, this.player.z);
      }
      this.fluor.intensity = 0.4 + Math.random() * 0.3;
    } else if (this.phase === "dawn") {
      environmentProfile = "dawn";
      this.fluor.intensity = 2.2;
    } else {
      environmentProfile = this.testMode
        ? "katzenelnbogen"
        : this.area === "city"
          ? "dense-street"
          : this.area === "camp"
            ? "open-camp"
            : "station";
      const flicker = this.reduce ? 1 : 0.82 + Math.abs(Math.sin(this.now * 13.7)) * 0.18;
      this.fluor.intensity = 4.2 * flicker;
      let torch = 8;
      if (!this.reduce) {
        const beat = this.now % 5.2;
        if (beat > 4.75) torch = Math.random() > 0.45 ? 1.2 : 4;
        else if (Math.sin(this.now * 19) > 0.985) torch = 2.4;
      }
      this.torch.intensity = torch;
    }
    this.environment.setProfile(environmentProfile, 2.4);
    this.environment.update(dt, {
      visibilityLimit: this.reach,
      flashlightIntensity: this.torch.intensity,
    });
    const pos = this.rainPos;
    const live = this.rainLive;
    this.rain.visible = live > 0;
    if (live > 0) {
      const px = this.player.x;
      const pz = this.player.z;
      const wind = Math.sin(this.now * 0.5) * dt * 0.25;
      const n = Math.min(live, this.rainPos.length / 3) * 3;
      for (let i = 0; i < n; i += 3) {
        pos[i + 1] -= dt * (3.1 + (i % 5) * 0.4);
        pos[i] += wind;
        if (pos[i + 1] < 0.35) pos[i + 1] = 11 + (i % 7) * 0.35;
        if (pos[i] < px - 9) pos[i] += 18;
        else if (pos[i] > px + 9) pos[i] -= 18;
        if (pos[i + 2] < pz - 9) pos[i + 2] += 18;
        else if (pos[i + 2] > pz + 9) pos[i + 2] -= 18;
      }
      this.rain.geometry.setDrawRange(0, live);
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    this.updateAmbientMist(dt);
    stepSmoke(dt, this.now);
    if (this.wayLight && !this.roadOpen) this.wayLight.intensity = 12 + Math.sin(this.now * 4) * 5;
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
    this.uiWait += dt;
    if (this.uiWait > 0.12) {
      this.uiWait = 0;
      this.maybeEmit();
    }
  }

  private sheltered(x: number, y: number, z: number) {
    return SHELTERS.some((roof) => x >= roof.minX && x <= roof.maxX && z >= roof.minZ && z <= roof.maxZ && y < roof.y);
  }

  private openSky(px: number, pz: number, salt: number) {
    for (let n = 0; n < 6; n++) {
      const x = px + ((((salt + n * 53) * 17) % 160) - 80) / 10;
      const z = pz + ((((salt + n * 29) * 13) % 160) - 80) / 10;
      if (!SHELTERS.some((roof) => x >= roof.minX && x <= roof.maxX && z >= roof.minZ && z <= roof.maxZ)) return { x, z };
    }
    return { x: px + (px > 0 ? 9 : -9), z: pz };
  }

  private setReach(meters: number) {
    this.reach = this.performanceLocked ? Math.min(meters, 18) : meters;
    this.fog.far = Math.max(12, meters - 4);
    this.camera.far = meters + 12;
    this.camera.updateProjectionMatrix();
    this.cullAcc = 1;
  }

  private applyGfx(level: GfxLevel) {
    const effectiveLevel = this.performanceLocked ? "low" : level;
    this.gfx = effectiveLevel;
    const preset = GFX[effectiveLevel];
    this.viewW = preset.w;
    this.viewH = preset.h;
    this.rainLive = preset.rain;
    this.camera.far = this.reach + 12;
    this.camera.updateProjectionMatrix();
    this.cssW = 0;
    this.cssH = 0;
    if (this.rain) {
      this.rain.visible = preset.rain > 0;
      this.rain.geometry.setDrawRange(0, preset.rain);
    }
    this.resize();
  }

  private cssW = 0;
  private cssH = 0;

  private resize() {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    if (w === this.cssW && h === this.cssH && this.renderer.domElement.width === this.viewW) return;
    this.cssW = w;
    this.cssH = h;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.viewW, this.viewH, false);
    this.camera.aspect = 4 / 3;
    this.camera.updateProjectionMatrix();
    snapUniform.value.set(this.viewW, this.viewH);
  }

  private commitBest(cleared: boolean) {
    const streak = cleared ? this.night : Math.max(0, this.night - 1);
    const next = {
      bestStreak: Math.max(this.best.bestStreak, streak),
      bestCash: Math.max(this.best.bestCash, this.cash),
    };
    if (next.bestStreak === this.best.bestStreak && next.bestCash === this.best.bestCash) return;
    this.best = next;
    writeBest(next);
  }

  private maybeEmit() {
    const key = [
      this.phase,
      this.nearSpiegel(),
      this.nearMouth(),
      this.nearId(),
      this.nearestAction() ?? "",
      this.checked.join(""),
      this.line?.text ?? "",
      this.reading?.title ?? "",
      this.blurb?.text ?? "",
      this.aside ?? "",
      this.nearestSpot()?.id ?? "",
      this.lockOpen ? "1" : "",
      this.roadOpen ? "1" : "",
      this.seal.join(""),
      this.lockHint,
      this.cash,
      this.strikes,
      this.mode,
      this.note,
      this.index,
      this.gait,
      this.life,
      SHOTS[this.shot].name,
    ].join("|");
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.emit();
  }

  private emit() {
    this.snap = this.build();
    this.listeners.forEach((fn) => fn());
  }

  private build(): Snapshot {
    const encounter = this.mode === "none" ? undefined : this.encounter();
    return {
      phase: this.phase,
      line: this.line,
      blurb: this.line || this.reading || this.mode !== "wait" ? null : this.blurb,
      aside: this.aside,
      reading: this.line ? null : this.reading,
      checked: this.checked,
      nearSpiegel: this.nearSpiegel(),
      nearMouth: this.nearMouth(),
      nearId: this.nearId(),
      ready: this.checked.length > 0 && this.phase === "play" && this.mode === "wait",
      waiting: this.phase === "play" && this.mode === "wait",
      context:
        !this.noteRead && this.nearId() && (this.phase === "intro" || this.phase === "play")
          ? "note"
          : this.nearestAction(),
      notice: this.mode === "in" ? "Jemand kommt durch die Tür." : this.mode === "out" ? "Die Tür geht wieder auf." : null,
      customer: encounter?.person.name ?? null,
      role: encounter?.person.role ?? null,
      basket: encounter?.person.basket ?? 0,
      cash: this.cash,
      strikes: this.strikes,
      night: this.night,
      index: this.index,
      total: this.shift.length,
      clock: clockLabel(this.index),
      best: this.best,
      note: this.note,
      portrait: encounter?.person.image ?? null,
      muted: this.muted,
      shot: SHOTS[this.shot].name,
      gait: this.gait,
      life: this.life,
      look: this.nearestKit() ? "Medikit" : this.nearestSpot()?.label ?? null,
      lock: this.lockOpen,
      lockHint: this.lockHint,
      seal: this.seal.map((mark) => (mark === "mond" ? "Mond" : mark === "herz" ? "Herz" : "Haus")).join(" · "),
      brief: this.briefOpen,
      popup: this.popup,
      qte: this.qte,
      qteBar: this.qteBar,
      map: this.mapOpen,
      load: this.loadName,
      loadBar: this.loadBar,
      paused: this.paused,
      padOn: this.padOn,
      padXbox: this.padXbox,
      padSeq: this.padSeq,
      padEdge: this.padEdge,
      inv: this.invOpen,
      slots: [...this.slots],
      slot: this.slot,
    };
  }
}

const LOOK_SCALE: Record<string, number> = {
  marius: 1,
  hank: 1.02,
  mira: 0.86,
  elsa: 0.9,
  jonas: 1,
  idris: 1.04,
  leah: 0.98,
  pavel: 1.08,
};
