import * as THREE from "three";
import { ps1Image } from "@/game/ps1/mat";
import type { Block } from "@/game/ps1/world";

let carGeo: THREE.BufferGeometry | null = null;
let carMap: THREE.Texture | null = null;

const SPOT = { x: 1.35, z: 42.4, length: 4.6, yaw: Math.PI };

export const CAR_HOOD = { x: SPOT.x, y: 1.05, z: SPOT.z - 2.2 };

export function installCarMesh(buffer: ArrayBuffer, image?: HTMLImageElement | null) {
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
  carGeo = geo;
  if (image) {
    const map = new THREE.Texture(image);
    map.flipY = true;
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.needsUpdate = true;
    carMap = map;
  }
}

export function carBlock(): Block | null {
  if (!carGeo) return null;
  return { x: SPOT.x - 1.25, z: SPOT.z - 2.45, w: 2.5, d: 4.9 };
}

export function makeCarVisual() {
  if (!carGeo || !carMap) return null;
  const pos = carGeo.getAttribute("position");
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const scale = SPOT.length / Math.max(0.001, maxZ - minZ);
  const mesh = new THREE.Mesh(carGeo, ps1Image(carMap));
  mesh.scale.setScalar(scale);
  mesh.rotation.y = SPOT.yaw;
  mesh.position.set(SPOT.x - ((minX + maxX) / 2) * scale, -minY * scale, SPOT.z - ((minZ + maxZ) / 2) * scale);
  mesh.name = "Auto";
  mesh.frustumCulled = false;
  return mesh;
}
