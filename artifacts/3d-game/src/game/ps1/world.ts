import * as THREE from "three";
import { box, cyl, ps1, ps1Repeat, ps1Tex } from "@/game/ps1/mat";
import { makeStationVisual, stationCollision } from "@/game/ps1/station";
import { makeSignVisual, signBlock } from "@/game/ps1/sign";
import { CAR_HOOD, carBlock, makeCarVisual } from "@/game/ps1/car";
import { asphalt, cinder, fascia, paver, priceBoard, shopSign, sky, tile } from "@/game/ps1/tex";

export type Block = { x: number; z: number; w: number; d: number };

export const SHELTERS = [
  { minX: -6.4, maxX: 6.4, minZ: -5.5, maxZ: 3.9, y: 4.5 },
  { minX: -5.4, maxX: 5.4, minZ: 5.5, maxZ: 12.4, y: 4.35 },
];

let snowImage: HTMLImageElement | null = null;

export function installSnowGround(image: HTMLImageElement | null) {
  snowImage = image;
}

function layGround(group: THREE.Object3D) {
  if (snowImage) {
    const mesh = new THREE.Mesh(box(72, 0.04, 84), ps1Repeat("snow-ground", snowImage, 14, 16));
    mesh.name = "Schnee";
    mesh.position.set(0, 0.02, 20);
    group.add(mesh);
  } else {
    tex(group, 72, 0.04, 84, "asphalt", asphalt(), 0, 0.02, 20, 0, 12, 14);
  }
  const floor = tex(group, 12.8, 0.04, 9.4, "shelter-shop", tile(), 0, 0.07, -0.8, 0, 6, 5);
  floor.name = "Boden_Laden";
  floor.material.polygonOffset = true;
  floor.material.polygonOffsetFactor = -2;
  floor.material.polygonOffsetUnits = -2;
  const apron = tex(group, 10.8, 0.04, 6.9, "shelter-pumps", tile(), 0, 0.07, 8.95, 0, 5, 4);
  apron.name = "Boden_Saeulen";
  apron.material.polygonOffset = true;
  apron.material.polygonOffsetFactor = -2;
  apron.material.polygonOffsetUnits = -2;
}

function put(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
) {
  const mesh = new THREE.Mesh(box(w, h, d), ps1(color));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function tex(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  name: string,
  source: HTMLCanvasElement,
  x: number,
  y: number,
  z: number,
  glow = 0,
  rx = 1,
  ry = 1,
) {
  const mesh = new THREE.Mesh(box(w, h, d), ps1Tex(name, source, glow, rx, ry));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function tube(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  color: number,
  x: number,
  y: number,
  z: number,
  seg = 6,
) {
  const mesh = new THREE.Mesh(cyl(rt, rb, h, seg), ps1(color));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function bollard(parent: THREE.Object3D, x: number, z: number) {
  tube(parent, 0.055, 0.055, 0.72, 0x161616, x, 0.36, z, 5);
  put(parent, 0.12, 0.08, 0.12, 0xf2c14a, x, 0.28, z);
  put(parent, 0.12, 0.08, 0.12, 0xf2c14a, x, 0.52, z);
}

function pump(parent: THREE.Object3D, x: number, z: number) {
  put(parent, 1.15, 0.08, 1.55, 0x2a2a28, x, 0.06, z);
  put(parent, 0.52, 0.32, 0.4, 0xc44536, x, 0.28, z);
  put(parent, 0.52, 0.78, 0.4, 0xe2c84a, x, 0.82, z);
  put(parent, 0.4, 0.2, 0.04, 0x101014, x, 1.12, z + 0.21);
  put(parent, 0.28, 0.06, 0.02, 0x3dff6a, x, 1.16, z + 0.24);
  put(parent, 0.08, 0.08, 0.08, 0x222, x - 0.12, 0.7, z + 0.22);
  put(parent, 0.08, 0.08, 0.08, 0x222, x + 0.12, 0.7, z + 0.22);
  put(parent, 0.05, 0.42, 0.05, 0x1a1a1a, x + 0.32, 0.72, z);
  put(parent, 0.22, 0.05, 0.05, 0x1a1a1a, x + 0.2, 0.92, z);
  put(parent, 0.1, 0.08, 0.18, 0x111111, x + 0.32, 1.02, z + 0.08);
  bollard(parent, x - 0.48, z - 0.62);
  bollard(parent, x + 0.48, z - 0.62);
  bollard(parent, x - 0.48, z + 0.62);
  bollard(parent, x + 0.48, z + 0.62);
}

function cone(parent: THREE.Object3D, x: number, z: number) {
  tube(parent, 0.02, 0.16, 0.42, 0xe07a22, x, 0.22, z, 5);
  put(parent, 0.14, 0.06, 0.14, 0xf3ead8, x, 0.28, z);
}

let smokePos: Float32Array | null = null;
let smokeGeo: THREE.BufferGeometry | null = null;

export function stepSmoke(dt: number, now: number) {
  if (!smokePos || !smokeGeo) return;
  for (let i = 0; i < smokePos.length; i += 3) {
    smokePos[i + 1] += dt * (0.7 + (i % 5) * 0.12);
    smokePos[i] += Math.sin(now * 1.4 + i) * dt * 0.18;
    if (smokePos[i + 1] > 1.05) {
      smokePos[i] = ((i % 7) - 3) * 0.05;
      smokePos[i + 1] = 0.02;
      smokePos[i + 2] = ((i % 5) - 2) * 0.04;
    }
  }
  const attr = smokeGeo.getAttribute("position");
  attr.needsUpdate = true;
}

export function attachSmoke(parent: THREE.Object3D, x: number, y: number, z: number) {
  if (!smokeGeo) {
    const puff = document.createElement("canvas");
    puff.width = 4;
    puff.height = 4;
    const paint = puff.getContext("2d");
    if (paint) {
      paint.fillStyle = "#1a1a1a";
      paint.fillRect(0, 0, 4, 4);
    }
    const map = new THREE.CanvasTexture(puff);
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    const n = 28;
    smokePos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      smokePos[i * 3] = ((i % 7) - 3) * 0.05;
      smokePos[i * 3 + 1] = (i / n) * 0.85;
      smokePos[i * 3 + 2] = ((i % 5) - 2) * 0.04;
    }
    smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
    const smoke = new THREE.Points(
      smokeGeo,
      new THREE.PointsMaterial({
        map,
        color: 0x111111,
        size: 0.55,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        alphaTest: 0.3,
      }),
    );
    smoke.name = "RauchLive";
    parent.add(smoke);
  }
  const live = parent.getObjectByName("RauchLive");
  if (live) live.position.set(x, y, z);
}

function buildApproach(group: THREE.Group) {
  const road = put(group, 7.2, 0.05, 34, 0x2a2c30, 0, 0.055, 32);
  road.name = "Strasse";
  for (let i = 0; i < 10; i++) {
    const dash = put(group, 0.18, 0.02, 1.1, 0xd8d2c4, 0, 0.09, 16.8 + i * 3.1);
    dash.name = `Markierung_${i + 1}`;
  }

  const wallL = put(group, 1.35, 3.3, 8.4, 0x3a3e44, -2.7, 1.65, 31.4);
  const wallR = put(group, 1.35, 3.3, 8.4, 0x3a3e44, 2.7, 1.65, 31.4);
  const roof = put(group, 6.8, 0.55, 8.4, 0x2e3238, 0, 3.45, 31.4);
  const postL = put(group, 1.7, 3.6, 0.7, 0x4a5058, -2.55, 1.8, 35.5);
  const postR = put(group, 1.7, 3.6, 0.7, 0x4a5058, 2.55, 1.8, 35.5);
  const lintel = put(group, 6.6, 0.7, 0.7, 0x4a5058, 0, 3.7, 35.5);
  const dark = put(group, 5.2, 2.6, 0.08, 0x121418, 0, 1.5, 27.35);
  wallL.name = "Tunnel_Wand_Links";
  wallR.name = "Tunnel_Wand_Rechts";
  roof.name = "Tunnel_Decke";
  postL.name = "Tunnel_Pfosten_Links";
  postR.name = "Tunnel_Pfosten_Rechts";
  lintel.name = "Tunnel_Sturz";
  dark.name = "Tunnel_Schatten";

  const count = 46;
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.18, 0.8, 5), ps1(0x2a2218), count);
  const leaf = new THREE.InstancedMesh(new THREE.ConeGeometry(0.95, 2.3, 5), ps1(0x243028), count);
  const cap = new THREE.InstancedMesh(new THREE.ConeGeometry(0.48, 0.6, 5), ps1(0xd7e0e8), count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const z = 15 + (row % 16) * 2.15;
    const x = side * (5.6 + (i % 3) * 1.15);
    const h = 0.85 + (i % 4) * 0.18;
    dummy.position.set(x, 0.4, z);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    trunk.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 1.55 * h, z);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    leaf.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 2.45 * h, z);
    dummy.updateMatrix();
    cap.setMatrixAt(i, dummy.matrix);
  }
  trunk.name = "Baumstamm";
  leaf.name = "Baumkrone";
  cap.name = "Baumschnee";
  trunk.frustumCulled = false;
  leaf.frustumCulled = false;
  cap.frustumCulled = false;
  group.add(trunk, leaf, cap);

  const ridges: [number, number, number, number][] = [
    [-18, 8, 22, 10],
    [18, 10, 30, 12],
    [-16, 9, 46, 11],
    [17, 8, 50, 9],
    [0, 13, 62, 16],
    [-14, 8, -14, 9],
  ];
  ridges.forEach(([x, radius, z, height], index) => {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 5), ps1(0xc5ced6));
    hill.name = `Berg_${index + 1}`;
    hill.position.set(x, height * 0.35, z);
    group.add(hill);
  });

  const puff = document.createElement("canvas");
  puff.width = 4;
  puff.height = 4;
  const paint = puff.getContext("2d");
  if (paint) {
    paint.fillStyle = "#1a1a1a";
    paint.fillRect(0, 0, 4, 4);
  }
  const map = new THREE.CanvasTexture(puff);
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  const n = 28;
  smokePos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    smokePos[i * 3] = ((i % 7) - 3) * 0.05;
    smokePos[i * 3 + 1] = (i / n) * 0.85;
    smokePos[i * 3 + 2] = ((i % 5) - 2) * 0.04;
  }
  smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
  const smoke = new THREE.Points(
    smokeGeo,
    new THREE.PointsMaterial({
      map,
      color: 0x111111,
      size: 0.55,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      alphaTest: 0.3,
    }),
  );
  smoke.name = "Rauch";
  smoke.position.set(CAR_HOOD.x, CAR_HOOD.y, CAR_HOOD.z);
  group.add(smoke);
}

export function buildStation() {
  const group = new THREE.Group();
  const blocks: Block[] = [
    { x: -6.3, z: -5.35, w: 12.6, d: 0.5 },
    { x: -6.3, z: 3.85, w: 5.15, d: 0.55 },
    { x: 1.15, z: 3.85, w: 5.15, d: 0.55 },
    { x: -6.3, z: -5.35, w: 0.55, d: 9.75 },
    { x: 5.8, z: -5.35, w: 0.55, d: 9.75 },
    { x: -2.4, z: -3.4, w: 4.8, d: 1.2 },
    { x: -5.9, z: -1.35, w: 1.05, d: 3.2 },
    { x: 3.35, z: -1.1, w: 1.15, d: 2.8 },
    { x: -2.5, z: 8.15, w: 1.15, d: 1.7 },
    { x: 1.15, z: 8.15, w: 1.15, d: 1.7 },
    { x: 4.3, z: 11.1, w: 1.8, d: 3.4 },
    { x: -4.85, z: 5.95, w: 0.5, d: 0.5 },
    { x: 4.35, z: 5.95, w: 0.5, d: 0.5 },
    { x: -4.85, z: 10.55, w: 0.5, d: 0.5 },
    { x: 4.35, z: 10.55, w: 0.5, d: 0.5 },
    { x: -6.15, z: 10.15, w: 0.7, d: 0.55 },
    { x: 5.7, z: 5.15, w: 0.7, d: 0.85 },
  ];

  const ground = asphalt();
  const yard = paver();
  const floor = tile();
  const wall = cinder();
  const band = fascia();
  const sign = shopSign();
  const prices = priceBoard();
  const night = sky();
  const imported = makeStationVisual();
  if (imported) {
    layGround(group);
    group.add(imported);
    const totem = makeSignVisual();
    if (totem) group.add(totem);
    const car = makeCarVisual();
    if (car) group.add(car);
    const lamp = new THREE.PointLight(0xfff1d2, 6, 18, 1.4);
    lamp.position.set(0, 4.2, 4);
    group.add(lamp);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(78, 18, 12), ps1Tex("sky", night, 0.15));
    dome.name = "Himmel";
    dome.material.side = THREE.BackSide;
    dome.material.fog = true;
    dome.position.set(0, 0, 18);
    group.add(dome);
    buildApproach(group);
    const solid = stationCollision() ?? blocks;
    const pole = signBlock();
    if (pole) solid.push(pole);
    const parked = carBlock();
    if (parked) solid.push(parked);
    solid.push({ x: -3.35, z: 27.3, w: 1.3, d: 8.2 }, { x: 2.05, z: 27.3, w: 1.3, d: 8.2 });
    return { group, blocks: solid };
  }

  tex(group, 30, 0.16, 30, "asphalt", ground, 0, -0.12, 4, 0, 10, 10);
  tex(group, 13.2, 0.08, 9.4, "paver", yard, 0, 0.0, 8.4, 0, 8, 6);
  tex(group, 11.4, 0.06, 8.6, "tile", floor, 0, 0.02, -0.7, 0, 8, 6);
  put(group, 0.9, 0.02, 1.7, 0x2e2820, 0, 0.05, 3.15);
  put(group, 16, 0.02, 0.14, 0xf2c14a, 0, 0.02, 13.2);
  put(group, 16, 0.02, 0.08, 0xf3ead8, -2.2, 0.03, 13.2);

  tex(group, 12.2, 2.6, 0.2, "wall-n", wall, 0, 1.5, -5.2, 0, 6, 2);
  tex(group, 0.2, 2.6, 4.6, "wall-w", wall, -6.1, 1.5, 1.4, 0, 3, 2);
  tex(group, 0.2, 2.6, 4.6, "wall-e", wall, 6.1, 1.5, 1.4, 0, 3, 2);
  tex(group, 5, 2.6, 0.2, "wall-sl", wall, -3.7, 1.5, 4.05, 0, 3, 2);
  tex(group, 5, 2.6, 0.2, "wall-sr", wall, 3.7, 1.5, 4.05, 0, 3, 2);
  tex(group, 12.4, 0.28, 0.16, "stripe", band, 0, 2.72, 4.16, 0.35, 4, 1);
  tex(group, 2.6, 0.42, 0.08, "last-stop", sign, 0, 2.35, 4.2, 0.45);
  put(group, 2.2, 0.55, 0.12, 0x1a100c, 0, 2.55, 4.12);

  put(group, 1.55, 1.15, 0.08, 0x142028, -4.15, 1.45, 4.12);
  put(group, 1.55, 1.15, 0.08, 0x142028, 4.15, 1.45, 4.12);
  put(group, 1.7, 0.06, 0.08, 0xe2a23a, -4.15, 2.05, 4.16);
  put(group, 1.7, 0.06, 0.08, 0xe2a23a, 4.15, 2.05, 4.16);
  for (let i = 0; i < 4; i++) {
    put(group, 0.16, 0.22, 0.16, i % 2 ? 0xc44536 : 0xe2c84a, -4.55 + (i % 2) * 0.28, 1.15 + Math.floor(i / 2) * 0.32, 3.72);
    put(group, 0.16, 0.28, 0.16, i % 2 ? 0x2a4a38 : 0xf3ead8, 3.9 + (i % 2) * 0.28, 1.05 + Math.floor(i / 2) * 0.36, 3.72);
  }

  const glass = new THREE.Mesh(
    box(1.6, 2.1, 0.06),
    new THREE.MeshLambertMaterial({ color: 0x203038, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  glass.position.set(0, 1.15, 4.12);
  group.add(glass);

  put(group, 11.6, 0.1, 9.2, 0x2a241c, 0, 3.22, -0.6);
  put(group, 1.6, 0.06, 0.4, 0xf3ead8, -2.4, 3.14, -1.4);
  put(group, 1.6, 0.06, 0.4, 0xf3ead8, 2.2, 3.14, -0.2);
  put(group, 1.4, 0.06, 0.4, 0xf3ead8, 0, 3.14, 1.6);
  put(group, 0.08, 0.45, 0.08, 0xc44536, 0.4, 3.0, 3.55);

  put(group, 4.6, 0.9, 1.05, 0x1c1814, 0, 0.5, -2.8);
  put(group, 4.4, 0.08, 0.9, 0x4a4036, 0, 0.98, -2.8);
  put(group, 0.36, 0.18, 0.3, 0x100e0c, 1.45, 1.12, -2.42);
  put(group, 0.22, 0.08, 0.16, 0x3dff6a, 1.45, 1.24, -2.26);
  put(group, 0.45, 0.32, 0.32, 0x2a241c, -1.5, 1.2, -2.38);
  for (let i = 0; i < 6; i++) put(group, 0.1, 0.22, 0.1, i % 2 ? 0xc44536 : 0xe2c84a, -1.7 + i * 0.22, 1.2, -3.55);
  put(group, 3.2, 0.08, 0.35, 0x1a100c, 0, 1.55, -3.85);

  put(group, 0.18, 1.7, 2.9, 0x14181c, -5.75, 0.9, 0.25);
  put(group, 0.7, 0.12, 2.9, 0x14181c, -5.35, 0.12, 0.25);
  put(group, 0.7, 0.1, 2.9, 0x1c2428, -5.35, 1.7, 0.25);
  put(group, 0.7, 1.6, 0.1, 0x14181c, -5.35, 0.9, -1.2);
  put(group, 0.7, 1.6, 0.1, 0x14181c, -5.35, 0.9, 1.7);
  put(group, 0.06, 1.5, 2.55, 0x9eb4bc, -4.95, 0.95, 0.25);
  const drinks = [0xc44536, 0xe2a23a, 0xf3ead8, 0x2a4a38, 0x3a6ea5, 0xc44536];
  drinks.forEach((color, i) => put(group, 0.16, 0.28, 0.16, color, -5.55, 0.32 + (i % 2) * 0.42, -0.85 + i * 0.32));

  put(group, 1, 1.5, 2.4, 0x241f1b, 3.9, 0.8, 0.3);
  for (let i = 0; i < 5; i++) {
    put(group, 0.2, 0.2, 0.2, i % 2 ? 0x8c3a32 : 0xe2a23a, 3.52, 0.35 + (i % 3) * 0.32, -0.6 + i * 0.32);
  }
  put(group, 0.45, 0.7, 0.4, 0x1a100c, 2.3, 0.4, 1.6);
  put(group, 0.55, 0.45, 0.4, 0xc44536, -2.2, 0.28, 2.4);
  put(group, 0.42, 0.55, 0.08, 0xf2c14a, 1.35, 0.4, 2.55);
  put(group, 0.08, 0.28, 0.08, 0x111, 1.35, 0.7, 2.55);

  const deckY = 3.42;
  put(group, 12.4, 0.18, 8.2, 0x2a2c30, 0, deckY, 8.5);
  tex(group, 12.5, 0.28, 0.18, "fascia-s", band, 0, 3.22, 4.42, 0.55, 6, 1);
  tex(group, 12.5, 0.28, 0.18, "fascia-n", band, 0, 3.22, 12.58, 0.55, 6, 1);
  tex(group, 0.18, 0.28, 8.2, "fascia-w", band, -6.2, 3.22, 8.5, 0.55, 4, 1);
  tex(group, 0.18, 0.28, 8.2, "fascia-e", band, 6.2, 3.22, 8.5, 0.55, 4, 1);
  for (const [x, z] of [
    [-4.6, 6.2],
    [4.6, 6.2],
    [-4.6, 10.8],
    [4.6, 10.8],
  ] as const) {
    tube(group, 0.16, 0.18, 1.7, 0xc44536, x, 0.85, z, 6);
    tube(group, 0.16, 0.16, 1.35, 0xe2c84a, x, 2.35, z, 6);
  }
  for (let i = 0; i < 3; i++) put(group, 2.2, 0.05, 0.55, 0xfff1d2, -3.2 + i * 3.2, 3.28, 8.5);

  pump(group, -1.9, 9);
  pump(group, 1.7, 9);
  put(group, 0.28, 0.22, 0.18, 0xc44536, -1.15, 0.16, 8.15);

  put(group, 0.55, 2.15, 0.28, 0x101014, -5.8, 1.15, 10.45);
  tex(group, 0.5, 0.95, 0.04, "prices", prices, -5.8, 1.35, 10.62, 0.85);
  put(group, 0.7, 0.08, 0.45, 0x1a1a1a, -5.8, 0.08, 10.45);

  tube(group, 0.06, 0.06, 4.3, 0x1a1a1a, -6.6, 2.15, 7.2, 5);
  put(group, 0.55, 0.08, 0.28, 0xf3ead8, -6.6, 4.2, 7.2);
  const lamp = new THREE.PointLight(0xfff1d2, 4, 10, 2);
  lamp.position.set(-6.6, 4.0, 7.2);
  group.add(lamp);
  const canopy = new THREE.PointLight(0xffc878, 7, 16, 1.6);
  canopy.position.set(0, 3.15, 8.4);
  group.add(canopy);

  put(group, 0.55, 1.35, 0.4, 0xd8d2c8, 6.15, 0.72, 5.55);
  put(group, 0.42, 0.7, 0.06, 0x1a2838, 6.15, 0.85, 5.78);
  for (let i = 0; i < 3; i++) put(group, 0.12, 0.18, 0.08, i === 1 ? 0xc44536 : 0xe2c84a, 6.05, 0.55 + i * 0.28, 5.78);

  put(group, 0.16, 0.55, 0.16, 0xc44536, 5.4, 0.35, 4.7);
  put(group, 0.1, 0.1, 0.1, 0x111, 5.4, 0.66, 4.7);

  cone(group, 3.4, 11.3);
  cone(group, 3.7, 12.4);
  cone(group, -3.2, 11.6);

  put(group, 1.7, 0.45, 3.1, 0x243044, 5.2, 0.4, 12.5);
  put(group, 1.55, 0.4, 1.35, 0x1a2430, 5.2, 0.85, 11.85);
  put(group, 0.45, 0.28, 0.08, 0x8aa0aa, 4.4, 0.28, 11.15);
  put(group, 0.45, 0.28, 0.08, 0x8aa0aa, 4.4, 0.28, 13.7);
  put(group, 0.08, 0.12, 0.5, 0xf2c14a, 4.35, 0.7, 11.2);
  put(group, 0.08, 0.12, 0.5, 0xc44536, 4.35, 0.7, 13.55);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(42, 18, 12),
    ps1Tex("sky", night, 0.15),
  );
  dome.material.side = THREE.BackSide;
  dome.material.fog = false;
  group.add(dome);

  return { group, blocks };
}
