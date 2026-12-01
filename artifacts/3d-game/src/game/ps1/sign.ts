import * as THREE from "three";
import { snapUniform } from "@/game/ps1/mat";
import type { Block } from "@/game/ps1/world";

let signGeo: THREE.BufferGeometry | null = null;
let signMap: THREE.Texture | null = null;
let glowMap: THREE.Texture | null = null;

const SPOT = { x: -8.0, z: 13.5, height: 7.6 };

export function installSignMesh(
  buffer: ArrayBuffer,
  image?: HTMLImageElement | null,
  glow?: HTMLImageElement | null,
) {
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
  signGeo = geo;
  signMap = image ? tex(image) : null;
  glowMap = glow ? tex(glow) : null;
}

function tex(image: HTMLImageElement) {
  const map = new THREE.Texture(image);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return map;
}

export function signBlock(): Block | null {
  if (!signGeo) return null;
  return { x: SPOT.x - 1.15, z: SPOT.z - 0.45, w: 2.3, d: 0.9 };
}

export function makeSignVisual() {
  if (!signGeo) return null;
  const pos = signGeo.getAttribute("position");
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const scale = SPOT.height / Math.max(0.001, maxY - minY);
  const material = new THREE.MeshLambertMaterial({
    map: signMap ?? undefined,
    color: signMap ? 0xffffff : 0xc4b48a,
    emissive: 0xfff6df,
    emissiveMap: glowMap ?? undefined,
    emissiveIntensity: glowMap ? 1.4 : 0,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  material.customProgramCacheKey = () => "ps1-snap-sign-fog";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnap = snapUniform;
    shader.vertexShader =
      "uniform vec2 uSnap;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
float ps1w = gl_Position.w;
gl_Position.xyz /= ps1w;
gl_Position.xy = floor(gl_Position.xy * uSnap) / uSnap;
gl_Position.xyz *= ps1w;
#include <fog_vertex>
`,
      );
  };
  const mesh = new THREE.Mesh(signGeo, material);
  mesh.name = "Preistafel";
  mesh.scale.setScalar(scale);
  mesh.position.set(SPOT.x - ((minX + maxX) / 2) * scale, -minY * scale, SPOT.z);
  mesh.frustumCulled = false;
  const lamp = new THREE.PointLight(0xfff1d2, 3.5, 8, 1.6);
  lamp.position.set(SPOT.x, 4.2, SPOT.z + 1.2);
  const group = new THREE.Group();
  group.add(mesh);
  group.add(lamp);
  return group;
}
