import * as THREE from "three";

const geos = new Map<string, THREE.BufferGeometry>();
const mats = new Map<string, THREE.MeshLambertMaterial>();

export const snapUniform = { value: new THREE.Vector2(220, 124) };

export function applyPs1(material: THREE.Material) {
  snap(material);
}

function snap(material: THREE.Material) {
  material.customProgramCacheKey = () => "ps1-snap";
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
}

export function box(w: number, h: number, d: number) {
  const key = `b${w.toFixed(3)}x${h.toFixed(3)}x${d.toFixed(3)}`;
  let geo = geos.get(key);
  if (!geo) {
    geo = new THREE.BoxGeometry(w, h, d);
    geos.set(key, geo);
  }
  return geo;
}

export function cyl(rt: number, rb: number, h: number, seg = 6) {
  const key = `c${rt}-${rb}-${h}-${seg}`;
  let geo = geos.get(key);
  if (!geo) {
    geo = new THREE.CylinderGeometry(rt, rb, h, seg);
    geos.set(key, geo);
  }
  return geo;
}

function shade(hex: number, ghost: boolean) {
  if (!ghost) return hex;
  const r = ((hex >> 16) & 255) * 0.55;
  const g = ((hex >> 8) & 255) * 0.55;
  const b = (hex & 255) * 0.62;
  return (Math.floor(r) << 16) | (Math.floor(g) << 8) | Math.floor(b);
}

export function ps1(color: number, ghost = false) {
  const tint = shade(color, ghost);
  const key = ghost ? `g${tint}` : String(tint);
  const cached = mats.get(key);
  if (cached) return cached;
  const material = new THREE.MeshLambertMaterial({
    color: tint,
    flatShading: true,
    dithering: true,
  });
  snap(material);
  mats.set(key, material);
  return material;
}

export function ps1Image(map: THREE.Texture) {
  const material = new THREE.MeshLambertMaterial({
    map,
    flatShading: true,
    dithering: true,
    side: THREE.DoubleSide,
  });
  snap(material);
  return material;
}

export function ps1Repeat(name: string, image: HTMLImageElement, rx: number, ry: number) {
  const cached = mats.get(name);
  if (cached) return cached;
  const map = new THREE.Texture(image);
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rx, ry);
  map.needsUpdate = true;
  const material = new THREE.MeshLambertMaterial({
    map,
    flatShading: true,
    dithering: true,
  });
  snap(material);
  mats.set(name, material);
  return material;
}

export function ps1Tex(name: string, source: HTMLCanvasElement, glow = 0, rx = 1, ry = 1) {
  const cached = mats.get(name);
  if (cached) return cached;
  const map = new THREE.CanvasTexture(source);
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rx, ry);
  const material = new THREE.MeshLambertMaterial({
    map,
    flatShading: true,
    dithering: true,
    emissive: glow ? 0xffffff : 0x000000,
    emissiveMap: glow ? map : null,
    emissiveIntensity: glow,
  });
  snap(material);
  mats.set(name, material);
  return material;
}

export function ps1Skin(map: THREE.Texture) {
  const cached = mats.get("marius-skin");
  if (cached) return cached;
  const material = new THREE.MeshLambertMaterial({
    map,
    flatShading: true,
    dithering: true,
  });
  material.customProgramCacheKey = () => "ps1-snap-skin-uv";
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
  mats.set("marius-skin", material);
  return material;
}

export function ps1Verts() {
  const cached = mats.get("vertex-colors");
  if (cached) return cached;
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
    dithering: true,
  });
  snap(material);
  mats.set("vertex-colors", material);
  return material;
}

export function disposePs1() {
  geos.forEach((geo) => geo.dispose());
  mats.forEach((material) => {
    material.map?.dispose();
    if (material.emissiveMap && material.emissiveMap !== material.map) material.emissiveMap.dispose();
    material.dispose();
  });
  geos.clear();
  mats.clear();
}
