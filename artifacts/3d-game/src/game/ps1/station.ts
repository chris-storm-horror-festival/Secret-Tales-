import * as THREE from "three";
import { ps1, ps1Image } from "@/game/ps1/mat";
import type { Block } from "@/game/ps1/world";

let stationGeo: THREE.BufferGeometry | null = null;
let stationMap: THREE.Texture | null = null;
let blocks: Block[] | null = null;

export function installStationMesh(buffer: ArrayBuffer, image?: HTMLImageElement | null) {
  const view = new DataView(buffer);
  const unique = view.getUint32(0, true);
  const indexCount = view.getUint32(4, true);
  const pos = new Float32Array(buffer, 8, unique * 3);
  const uvOff = 8 + unique * 12;
  const uvs = new Float32Array(buffer, uvOff, unique * 2);
  const index = new Uint16Array(buffer, uvOff + unique * 8, indexCount);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  stationGeo = geo;
  blocks = null;
  if (image) {
    const map = new THREE.Texture(image);
    map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.needsUpdate = true;
    stationMap = map;
  }
}

function place(geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute("position");
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    if (y < minY) minY = y;
  }
  const scale = 14 / Math.max(0.001, maxX - minX);
  return {
    scale,
    x: (-(minX + maxX) / 2) * scale,
    y: -minY * scale,
    z: (-(minZ + maxZ) / 2) * scale + 4,
  };
}

function bake(geo: THREE.BufferGeometry, scale: number, ox: number, oy: number, oz: number) {
  const pos = geo.getAttribute("position");
  const index = geo.getIndex();
  if (!index) return [];
  const cell = 0.55;
  const occupied = new Set<string>();
  const stamp = (x: number, z: number) => {
    occupied.add(`${Math.floor(x / cell)},${Math.floor(z / cell)}`);
  };
  for (let t = 0; t < index.count; t += 3) {
    const ia = index.getX(t);
    const ib = index.getX(t + 1);
    const ic = index.getX(t + 2);
    const ax = pos.getX(ia) * scale + ox;
    const ay = pos.getY(ia) * scale + oy;
    const az = pos.getZ(ia) * scale + oz;
    const bx = pos.getX(ib) * scale + ox;
    const by = pos.getY(ib) * scale + oy;
    const bz = pos.getZ(ib) * scale + oz;
    const cx = pos.getX(ic) * scale + ox;
    const cy = pos.getY(ic) * scale + oy;
    const cz = pos.getZ(ic) * scale + oz;
    const e1x = bx - ax;
    const e1y = by - ay;
    const e1z = bz - az;
    const e2x = cx - ax;
    const e2y = cy - ay;
    const e2z = cz - az;
    const ny = e1z * e2x - e1x * e2z;
    const len = Math.hypot(e1y * e2z - e1z * e2y, ny, e1x * e2y - e1y * e2x) || 1;
    if (Math.abs(ny) / len > 0.72) continue;
    for (let s = 0; s <= 4; s++) {
      for (let u = 0; u <= 4 - s; u++) {
        const v = s / 4;
        const w = u / 4;
        const r = 1 - v - w;
        const y = ay * r + by * v + cy * w;
        if (y < 0.45 || y > 1.85) continue;
        stamp(ax * r + bx * v + cx * w, az * r + bz * v + cz * w);
      }
    }
  }
  const rows = new Map<number, number[]>();
  for (const key of occupied) {
    const [gx, gz] = key.split(",").map(Number);
    const row = rows.get(gz);
    if (row) row.push(gx);
    else rows.set(gz, [gx]);
  }
  let longest = 0;
  for (const xs of rows.values()) longest = Math.max(longest, xs.length);
  let doorZ = -999;
  for (const [gz, xs] of rows) {
    if (xs.length >= longest - 2 && gz > doorZ) doorZ = gz;
  }
  if (longest >= 8) {
    const xs = (rows.get(doorZ) ?? []).slice().sort((a, b) => a - b);
    let gapAt = (xs[0] + xs[xs.length - 1]) / 2;
    let bestGap = 1;
    for (let i = 1; i < xs.length; i++) {
      const gap = xs[i] - xs[i - 1];
      if (gap > bestGap) {
        bestGap = gap;
        gapAt = (xs[i - 1] + xs[i]) / 2;
      }
    }
    const half = Math.ceil(1.8 / cell);
    for (let gz = doorZ - 3; gz <= doorZ + 2; gz++) {
      for (let gx = Math.floor(gapAt - half); gx <= Math.ceil(gapAt + half); gx++) {
        occupied.delete(`${gx},${gz}`);
      }
    }
  }
  const out: Block[] = [];
  for (const key of occupied) {
    const [gx, gz] = key.split(",").map(Number);
    const x = gx * cell;
    const z = gz * cell;
    if (Math.abs(x) < 1.1 && z > 5.6 && z < 7.4) continue;
    out.push({ x, z, w: cell, d: cell });
  }
  return out;
}

export function stationCollision() {
  return blocks;
}

export function makeStationVisual() {
  if (!stationGeo) return null;
  const at = place(stationGeo);
  if (!blocks) blocks = bake(stationGeo, at.scale, at.x, at.y, at.z);
  const mesh = new THREE.Mesh(stationGeo, stationMap ? ps1Image(stationMap) : ps1(0x9a9086).clone());
  if (!stationMap) mesh.material.side = THREE.DoubleSide;
  mesh.scale.setScalar(at.scale);
  mesh.position.set(at.x, at.y, at.z);
  mesh.name = "Tankstelle";
  mesh.frustumCulled = false;
  return mesh;
}
