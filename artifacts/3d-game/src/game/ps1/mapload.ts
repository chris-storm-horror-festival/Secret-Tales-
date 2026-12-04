import * as THREE from "three";
import { applyPs1 } from "@/game/ps1/mat";
import { attachSmoke, SHELTERS, type Block } from "@/game/ps1/world";
import { gameAsset } from "@/game/assets";

export type Anchors = {
  car: THREE.Vector3;
  tunnel: THREE.Vector3;
  station: THREE.Vector3;
  sign: THREE.Vector3;
};

export type AreaId = "tank" | "city" | "camp";

export function areaOf(x: number, z: number, here: AreaId = "tank"): AreaId {
  const campZ = here === "camp" ? -318 : -340;
  const campX = here === "camp" ? 240 : 262;
  if (z < campZ || x > campX) return "camp";
  const east = x > (here === "city" ? 50 : 62) && z < (here === "city" ? 30 : 16) && z > -55;
  if (east) return "city";
  if (z < (here === "city" ? -26 : -40)) return "city";
  return "tank";
}

export type MapPack = {
  group: THREE.Group;
  blocks: Block[];
  streets: Block[];
  walkables: THREE.Object3D[];
  /** Exact GLB road surfaces used to prevent oversized AABB blockers from sealing roads. */
  roadSurfaces?: THREE.Object3D[];
  /** Rendered static meshes used by enemy vision raycasts. */
  occluders?: THREE.Object3D[];
  areas: Record<AreaId, THREE.Object3D[]>;
  anchors: Anchors;
  spawn: { x: number; y?: number; z: number; yaw: number };
  characterHeight?: number;
  characterOffsetY?: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  roof: { minX: number; maxX: number; minZ: number; maxZ: number; y: number } | null;
};

const WALKABLE_SURFACE =
  /road|straße|strasse|asphalt|fahrbahn|sidewalk|gehweg|boden|ground|plane|grass|gras|wiese|schotter|gravel|parkplatz|snow|floor|woodplank|stair|step|treppe|stufe|ramp|platform|podest/i;
const WALKABLE_MARKER = /\([^)]*(?:begehbar|begebar|beegbat)[^)]*\)/i;
const COLLISION_MARKER = /\([^)]*(?:kollision|wand|grenze)[^)]*\)/i;
const WALL_MARKER = /\([^)]*(?:wand|grenze)[^)]*\)/i;
const STAIR_SURFACE = /stair|step|treppe|stufe|ramp/i;

function materialsOf(obj: THREE.Object3D) {
  const mesh = obj as THREE.Mesh;
  if (!mesh.material) return [];
  const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return list as THREE.MeshStandardMaterial[];
}

function bakeWall(mesh: THREE.Mesh): Block[] {
  const geo = mesh.geometry;
  const pos = geo.getAttribute("position");
  if (!pos) return [];
  const index = geo.getIndex();
  const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
  const cell = 0.55;
  const occupied = new Set<string>();
  const stamp = (x: number, z: number) => occupied.add(`${Math.floor(x / cell)},${Math.floor(z / cell)}`);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const at = (slot: number, target: THREE.Vector3) => {
    const i = index ? index.getX(slot) : slot;
    target.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(mesh.matrixWorld);
  };
  const stride = Math.max(1, Math.ceil(triCount / 5000));
  for (let t = 0; t < triCount; t += stride) {
    at(t * 3, a);
    at(t * 3 + 1, b);
    at(t * 3 + 2, c);
    const e1x = b.x - a.x;
    const e1y = b.y - a.y;
    const e1z = b.z - a.z;
    const e2x = c.x - a.x;
    const e2y = c.y - a.y;
    const e2z = c.z - a.z;
    const ny = e1z * e2x - e1x * e2z;
    const len = Math.hypot(e1y * e2z - e1z * e2y, ny, e1x * e2y - e1y * e2x) || 1;
    if (Math.abs(ny) / len > 0.72) continue;
    const edge = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      const steps = Math.min(12, Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (cell * 0.45))));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = y0 + (y1 - y0) * t;
        if (y < 0.35 || y > 2.4) continue;
        stamp(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
      }
    };
    edge(a.x, a.y, a.z, b.x, b.y, b.z);
    edge(b.x, b.y, b.z, c.x, c.y, c.z);
    edge(c.x, c.y, c.z, a.x, a.y, a.z);
  }
  const out: Block[] = [];
  for (const key of occupied) {
    const [gx, gz] = key.split(",").map(Number);
    out.push({ x: gx * cell, z: gz * cell, w: cell, d: cell });
  }
  return out;
}

function fastBox(mesh: THREE.Mesh) {
  const geo = mesh.geometry;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const box = geo.boundingBox;
  if (!box) return null;
  return box.clone().applyMatrix4(mesh.matrixWorld);
}

function foot(box: THREE.Box3, inset = 0.2): Block {
  return {
    x: box.min.x + inset,
    z: box.min.z + inset,
    w: Math.max(0.3, box.max.x - box.min.x - inset * 2),
    d: Math.max(0.3, box.max.z - box.min.z - inset * 2),
  };
}

function punchFence(map: THREE.Texture) {
  const image = map.image as CanvasImageSource & { width?: number; height?: number };
  if (!image?.width || !image.height) return;
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(image, 0, 0);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a < 180 || (r < 24 && g < 24 && b < 24)) data[i + 3] = 0;
  }
  ctx.putImageData(img, 0, 0);
  map.image = canvas;
  map.needsUpdate = true;
  map.premultiplyAlpha = false;
}

function liftMap(map: THREE.Texture) {
  const image = map.image as CanvasImageSource & { width?: number; height?: number };
  if (!image?.width || !image.height) return;
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.filter = "contrast(1.75) brightness(1.55)";
  ctx.drawImage(image, 0, 0);
  map.image = canvas;
  map.needsUpdate = true;
}

export function prepareMap(root: THREE.Object3D): MapPack {
  root.updateWorldMatrix(true, true);
  const frame = root.getObjectByName("Frame_04");
  const door = root.getObjectByName("Door_01");
  if (frame && door) {
    frame.updateWorldMatrix(true, true);
    door.updateWorldMatrix(true, true);
    const doorBox = new THREE.Box3().setFromObject(door);
    const frameBox = new THREE.Box3().setFromObject(frame);
    const doorWide = doorBox.max.x - doorBox.min.x >= doorBox.max.z - doorBox.min.z;
    const frameWide = frameBox.max.x - frameBox.min.x >= frameBox.max.z - frameBox.min.z;
    if (doorWide !== frameWide) door.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    door.updateWorldMatrix(true, true);
    const fitted = new THREE.Box3().setFromObject(door);
    const from = fitted.getCenter(new THREE.Vector3());
    const to = frameBox.getCenter(new THREE.Vector3());
    const shift = new THREE.Vector3(to.x - from.x, 0, to.z - from.z);
    if (door.parent) {
      const origin = new THREE.Vector3();
      const end = shift.clone();
      const inv = new THREE.Matrix4().copy(door.parent.matrixWorld).invert();
      origin.applyMatrix4(inv);
      end.applyMatrix4(inv);
      door.position.add(end.sub(origin));
    } else door.position.add(shift);
    door.updateWorldMatrix(true, true);
  }
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    for (const mat of materialsOf(obj)) {
      mat.fog = true;
      mat.metalness = 0;
      mat.roughness = 1;
      mat.envMapIntensity = 0;
      mat.normalMap = null;
      mat.metalnessMap = null;
      mat.roughnessMap = null;
      mat.aoMap = null;
      // These four Epilog materials use authored PNG/WebP cutouts. The source
      // GLB left them in OPAQUE mode, which renders transparent texels as grey.
      if (/^Material\.(?:003|004|007|008)$/.test(mat.name)) {
        mat.transparent = true;
        mat.alphaTest = 0.015;
        mat.depthWrite = false;
        mat.alphaToCoverage = false;
        mat.side = THREE.DoubleSide;
        mat.needsUpdate = true;
      }
      if (!mat.map && mat.name.toLowerCase().includes("wood")) mat.color.set(0x8d5e38);
      if (mat.emissive) {
        if (mat.emissiveMap && !mat.map) {
          mat.map = mat.emissiveMap;
          mat.color.set(0xffffff);
          mat.emissive.set(0xffffff);
        }
        if (mat.emissiveMap || mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.05) {
          mat.emissiveIntensity = Math.max(mat.emissiveIntensity, 1);
        }
      }
      if (!seen.has(mat)) {
        seen.add(mat);
        applyPs1(mat);
        const fence = /fence|zaun|bush|plant|leaf|gras|hecke/i.test(mat.name);
        if (mat.alphaTest > 0 || fence) {
          const cutoff = fence ? 0.42 : mat.alphaTest > 0 ? mat.alphaTest : 0.4;
          mat.alphaTest = cutoff;
          mat.transparent = true;
          mat.depthWrite = false;
          mat.alphaToCoverage = false;
          mat.side = fence ? THREE.DoubleSide : mat.side;
          if (fence && mat.map) punchFence(mat.map);
          const prev = mat.onBeforeCompile.bind(mat);
          mat.onBeforeCompile = (shader, renderer) => {
            prev(shader, renderer);
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <dithering_fragment>",
              `if (diffuseColor.a < ${cutoff.toFixed(3)}) discard;\n${fence ? "if (max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) < 0.06) discard;\n" : ""}#include <dithering_fragment>`,
            );
          };
          mat.customProgramCacheKey = () => `ps1-cut-${cutoff.toFixed(3)}`;
          mat.needsUpdate = true;
        }
      }
      const sign = mat.name === "Material.001" || mat.name === "model.001" || mat.name === "model.002";
      const photo = sign || /farbe_5|Material\.027|model/i.test(mat.name) || Boolean(mat.emissiveMap);
      if (sign) {
        mat.toneMapped = false;
        if (mat.color) mat.color.set(0xffffff);
        if (mat.emissive) {
          mat.emissive.set(0xffffff);
          mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 1, 1.6);
        }
        if (mat.map) liftMap(mat.map);
      }
      for (const map of [mat.map, mat.emissiveMap]) {
        if (!map) continue;
        map.colorSpace = THREE.SRGBColorSpace;
        map.magFilter = photo ? THREE.LinearFilter : THREE.NearestFilter;
        map.minFilter = photo ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
        map.generateMipmaps = photo;
        map.needsUpdate = true;
      }
    }
  });

  const clean = (name: string) => name.replace(/[\s.\[\]:/]/g, "");
  const find = (name: string) => {
    const want = clean(name);
    let hit: THREE.Object3D | null = null;
    root.traverse((obj) => {
      if (!hit && clean(obj.name) === want) hit = obj;
    });
    return hit as THREE.Object3D | null;
  };
  const station = find("Tankstelle") ?? find("Cube.005") ?? find("Cube");
  const car = find("Auto") ?? find("model.005");
  const sign = find("Preistafel") ?? find("model");
  const tunnel = find("Tunnel_Decke") ?? find("Tunnel_Wand_Links") ?? find("Tunnel_Wand_Links.001");
  const posOf = (obj: THREE.Object3D | null, fallback: THREE.Vector3) => {
    if (!obj) return fallback;
    return new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
  };
  const anchors: Anchors = {
    car: posOf(car, new THREE.Vector3(1.3, 0, 42)),
    tunnel: posOf(tunnel, new THREE.Vector3(0, 1.5, 31)),
    station: posOf(station, new THREE.Vector3(0, 0, 0)),
    sign: posOf(sign, new THREE.Vector3(-8, 0, 13)),
  };

  const blocks: Block[] = [];
  const streets: Block[] = [];
  const walkables: THREE.Object3D[] = [];
  const occluders: THREE.Object3D[] = [];
  let roof: MapPack["roof"] = null;
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const name = mesh.name;
    const lower = name.toLowerCase();
    if (/himmel|sky|markier|shadow|schatten|leaf|leaves|treeline|tree|trunk|plant|bush|flower|cable|wire|background/.test(lower)) return;
    const box = fastBox(mesh);
    if (!box || box.isEmpty()) return;
    const height = box.max.y - box.min.y;
    const wide = box.max.x - box.min.x;
    const deep = box.max.z - box.min.z;
    const shortSide = Math.min(wide, deep);
    if (
      height > 1.35 &&
      /haus|house|building|wall|mauer|burg|castle|fence|gate|container|car|tunnel/i.test(lower) &&
      !/shadow|schatten|leaf|leaves|grass|tree|plant|cable|wire|background/i.test(lower)
    ) {
      occluders.push(mesh);
    }
    const lane = /road|straße|strasse|asphalt|fahrbahn/.test(lower);
    const taggedWalkable = WALKABLE_MARKER.test(name);
    const taggedCollision = COLLISION_MARKER.test(name);
    const taggedWall = WALL_MARKER.test(name);
    const ground = taggedWalkable || WALKABLE_SURFACE.test(lower);
    if (ground) walkables.push(mesh);
    if (taggedWall && !occluders.includes(mesh)) occluders.push(mesh);
    if (lane && height < 1.4 && shortSide <= 30) streets.push({ x: box.min.x, z: box.min.z, w: wide, d: deep });
    // Parenthetical Blender labels are authoring instructions: Kollision,
    // WAND and grenze always create solid blockers, even for invisible meshes.
    if (taggedCollision) {
      const wallBlocks = bakeWall(mesh);
      if (wallBlocks.length) blocks.push(...wallBlocks);
      else blocks.push(foot(box, Math.min(0.18, shortSide * 0.08)));
      return;
    }
    // The visible 3D guardrail is rendered normally; its separate Kollision
    // mesh supplies the solid barrier so the visual mesh cannot double-block.
    if (/\(\s*3d\s+objekte\s*\)/i.test(name)) return;
    if (name === "Tankstelle" || (lower === "cube" && box.min.y > 2.2 && wide > 8)) {
      if (name === "Tankstelle") blocks.push(...bakeWall(mesh));
      roof = { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z, y: box.max.y };
      return;
    }
    if (ground) return;
    if (STAIR_SURFACE.test(lower)) return;
    if (lower.includes("tunnel")) {
      if (!lower.includes("decke") && !lower.includes("boden")) blocks.push(...bakeWall(mesh));
      return;
    }
    if (lower.startsWith("haus")) {
      const long = Math.max(wide, deep);
      const short = Math.min(wide, deep);
      if (long > 32 && short > 12) return;
      blocks.push(foot(box, Math.min(0.2, shortSide * 0.05)));
      return;
    }
    if (
      box.max.y < 1.2 &&
      box.min.y < 0.5 &&
      wide > 5 &&
      deep > 5 &&
      height < 2.4 &&
      (shortSide <= 16 || height >= 1.05)
    ) {
      streets.push({ x: box.min.x, z: box.min.z, w: wide, d: deep });
      return;
    }
    if (lower.includes("frame") && box.min.x > 26.2 && box.max.x < 28 && box.max.z < -16.6 && box.min.z > -17.2) return;
    if (lower.startsWith("door") && box.min.x > 24 && box.max.x < 29 && box.min.z > -18.1 && box.max.z < -16.4) return;
    const stationWc =
      lower.includes("bathroom") &&
      wide > 4 &&
      deep > 2.4 &&
      box.min.y < 1.2 &&
      box.min.x > 20 &&
      box.max.x < 40 &&
      box.min.z > -26 &&
      box.max.z < -12;
    if (stationWc) {
      const t = 0.22;
      const doorX0 = 26.72;
      const doorX1 = 27.9;
      const zN = box.max.z - t;
      if (doorX0 > box.min.x + 0.05) blocks.push({ x: box.min.x, z: zN, w: doorX0 - box.min.x, d: t });
      if (box.max.x > doorX1 + 0.05) blocks.push({ x: doorX1, z: zN, w: box.max.x - doorX1, d: t });
      blocks.push({ x: box.min.x, z: box.min.z, w: wide, d: t });
      blocks.push({ x: box.min.x, z: box.min.z + t, w: t, d: Math.max(0.2, deep - t * 2) });
      blocks.push({ x: box.max.x - t, z: box.min.z + t, w: t, d: Math.max(0.2, deep - t * 2) });
      return;
    }
    if (wide > 110 || deep > 110 || height < 0.4 || box.min.y > 1.75 || box.max.y < 0.45) return;
    if (height < 1.05 && Math.max(wide, deep) > 16) return;
    if (wide > 8 && deep > 8) {
      blocks.push(...bakeWall(mesh));
      return;
    }
    const inset = Math.min(0.18, Math.min(wide, deep) * 0.12);
    blocks.push(foot(box, inset));
  });

  const openings = [
    { x0: 26.55, x1: 27.4, z0: -19.4, z1: -18.65 },
    { x0: 27.6, x1: 28.45, z0: -19.4, z1: -18.65 },
    { x0: 28.6, x1: 29.45, z0: -19.4, z1: -18.65 },
    { x0: 29.6, x1: 30.45, z0: -19.4, z1: -18.65 },
    { x0: 30.7, x1: 31.6, z0: -19.4, z1: -18.65 },
  ];
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    const cx = block.x + block.w * 0.5;
    const cz = block.z + block.d * 0.5;
    if (openings.some((hole) => cx > hole.x0 && cx < hole.x1 && cz > hole.z0 && cz < hole.z1)) blocks.splice(i, 1);
  }
  blocks.push({ x: 27.9, z: -17.05, w: 5.0, d: 0.36 });
  blocks.push({ x: 26.22, z: -20.72, w: 6.65, d: 0.38 });
  blocks.push({ x: 26.18, z: -20.7, w: 0.34, d: 2.92 });
  blocks.push({ x: 32.55, z: -20.7, w: 0.32, d: 3.9 });

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  root.traverse((obj) => {
    if (obj.name === "Himmel") return;
    const p = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
    if (!Number.isFinite(p.x) || Math.abs(p.x) > 2000) return;
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  });
  if (!Number.isFinite(minX)) {
    minX = -280;
    maxX = 50;
    minZ = -280;
    maxZ = 180;
  }
  minX -= 12;
  maxX += 12;
  minZ -= 12;
  maxZ += 12;

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(Math.max(520, Math.hypot(maxX - minX, maxZ - minZ) * 0.65), 16, 10),
    new THREE.MeshLambertMaterial({ color: 0x6a5560, side: THREE.BackSide, fog: true }),
  );
  sky.name = "Himmel";
  sky.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  root.add(sky);

  const placed = new Set<string>();
  let lightCount = 0;
  root.traverse((obj) => {
    if (lightCount > 24) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const glows = materialsOf(mesh).some(
      (mat) => mat.emissive && (mat.emissiveMap || mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.05),
    );
    if (!glows) return;
    const p = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
    const key = `${p.x.toFixed(1)}:${p.z.toFixed(1)}`;
    if (placed.has(key)) return;
    placed.add(key);
    const lamp = new THREE.PointLight(0xffe1a2, 5, 10, 1.6);
    lamp.name = `Licht_${mesh.name || placed.size}`;
    lamp.position.set(p.x, Math.max(p.y + 0.6, 2.2), p.z);
    root.add(lamp);
    lightCount++;
  });

  const lit = new Set<string>();
  root.traverse((obj) => {
    if (!/street_light|lamppost/i.test(obj.name)) return;
    const p = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
    const key = `${p.x.toFixed(0)}:${p.z.toFixed(0)}`;
    if (lit.has(key)) return;
    lit.add(key);
    const lamp = new THREE.PointLight(0xffe1a2, 6, 18, 1.5);
    lamp.position.set(p.x, Math.max(p.y, 3.4), p.z);
    root.add(lamp);
  });

  const ahead = new THREE.Vector3();
  const center = anchors.car.clone();
  let hood = new THREE.Vector3(anchors.car.x, 0.9, anchors.car.z);
  if (car) {
    const box = new THREE.Box3().setFromObject(car);
    box.getCenter(center);
    ahead.set(0, 0, 1).transformDirection(car.matrixWorld);
    ahead.y = 0;
    const half = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.36;
    hood = center.clone().addScaledVector(ahead, half);
    hood.y = box.min.y + 0.86;
  }
  if (ahead.lengthSq() < 0.01) ahead.copy(anchors.tunnel).sub(center);
  ahead.y = 0;
  if (ahead.lengthSq() < 0.01) ahead.set(0, 0, -1);
  ahead.normalize();
  const side = new THREE.Vector3(-ahead.z, 0, ahead.x);
  let spawnX = center.x - ahead.x * 3.1 + side.x * 1.7;
  let spawnZ = center.z - ahead.z * 3.1 + side.z * 1.7;
  for (let pass = 0; pass < 5; pass++) {
    let moved = false;
    for (const block of blocks) {
      const nx = Math.max(block.x, Math.min(spawnX, block.x + block.w));
      const nz = Math.max(block.z, Math.min(spawnZ, block.z + block.d));
      const dx = spawnX - nx;
      const dz = spawnZ - nz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= 0.64) continue;
      if (d2 < 1e-8) {
        spawnX = block.x + block.w + 0.7;
      } else {
        const d = Math.sqrt(d2);
        spawnX += (dx / d) * (0.85 - d);
        spawnZ += (dz / d) * (0.85 - d);
      }
      moved = true;
    }
    if (!moved) break;
  }
  const yaw = Math.atan2(ahead.x, ahead.z);

  const snow = new THREE.TextureLoader().load(gameAsset("/art/snow-ground.jpg"));
  snow.colorSpace = THREE.SRGBColorSpace;
  snow.wrapS = THREE.RepeatWrapping;
  snow.wrapT = THREE.RepeatWrapping;
  snow.repeat.set(16, 14);
  snow.magFilter = THREE.NearestFilter;
  snow.minFilter = THREE.NearestFilter;
  snow.generateMipmaps = false;
  const campMat = new THREE.MeshLambertMaterial({ map: snow, color: 0xc8c2b4 });
  applyPs1(campMat);
  const east = new THREE.Mesh(new THREE.PlaneGeometry(140, 120), campMat);
  east.name = "camp-boden";
  east.rotation.x = -Math.PI / 2;
  east.position.set(408, 0.05, -558);
  root.add(east);
  walkables.push(east);
  const south = new THREE.Mesh(new THREE.PlaneGeometry(200, 170), campMat);
  south.name = "camp-boden";
  south.rotation.x = -Math.PI / 2;
  south.position.set(-80, -0.02, -410);
  root.add(south);
  walkables.push(south);

  const areas: MapPack["areas"] = { tank: [], city: [], camp: [] };
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const lower = mesh.name.toLowerCase();
    if (/road|straße|strasse|asphalt|fahrbahn|sidewalk|gehweg|boden|ground|schnee|himmel|sky|snow|grass|floor|woodplank|woodchip|leaf|leaves|treeline/.test(lower)) {
      if (/leaf|leaves|treeline/.test(lower)) mesh.visible = false;
      return;
    }
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const local = mesh.geometry.boundingBox;
    if (local) {
      const box = local.clone().applyMatrix4(mesh.matrixWorld);
      const tall = box.max.y - box.min.y;
      const wide = box.max.x - box.min.x;
      const deep = box.max.z - box.min.z;
      if (box.max.y < 1.6 && tall < 1.35 && wide > 14 && deep > 14) return;
    }
    const p = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
    const area = areaOf(p.x, p.z);
    areas[area].push(mesh);
  });
  for (const mesh of areas.city) mesh.visible = true;
  for (const mesh of areas.camp) mesh.visible = true;

  attachSmoke(root, hood.x, hood.y, hood.z);

  root.updateWorldMatrix(true, true);
  root.traverse((obj) => {
    obj.matrixAutoUpdate = false;
    obj.matrixWorldNeedsUpdate = false;
  });

  SHELTERS.length = 0;
  if (roof) SHELTERS.push(roof);

  const group = root as THREE.Group;
  return {
    group,
    blocks,
    streets,
    walkables,
    occluders,
    areas,
    anchors,
    spawn: { x: spawnX, z: spawnZ, yaw },
    bounds: { minX: minX + 1.2, maxX: maxX - 1.2, minZ: minZ + 1.2, maxZ: maxZ - 1.2 },
    roof,
  };
}
