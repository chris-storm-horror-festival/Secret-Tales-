import * as THREE from "three";
import { applyPs1 } from "@/game/ps1/mat";
import type { Block } from "@/game/ps1/world";
import type { MapPack } from "@/game/ps1/mapload";

const BUILDINGS =
  /haus|house|bakery|hotel|bank|salon|store|shop|storefront|apartment|facade|castle|courtyard|restaurant|church|building|agency|kollision|collision/i;
const SIGNS = /sign|schild|wegweiser/i;
const GROUND = /straße|strasse|road|asphalt|fahrbahn|gehweg|sidewalk|boden|ground|plane|wasser|water|schnee|snow|floor|woodplank/i;
const WALKABLE_SURFACE =
  /straße|strasse|road|asphalt|fahrbahn|gehweg|sidewalk|boden|ground|plane|schnee|snow|floor|woodplank|stair|step|treppe|stufe|ramp|platform|podest/i;
const STAIR_SURFACE = /stair|step|treppe|stufe|ramp/i;
const WATER_SURFACE = /water|wasser/i;
const DECOR = /baum|tree|leaf|plant|grass|bush|flower|spawn|smoke|rauch|sky|himmel|cloud|background/i;
const HARD_PROP =
  /sign|schild|wegweiser|fence|zaun|railing|rail|poller|bollard|street.?light|lamppost|barrier|wall|mauer|car|auto/i;
const BUILDING_SCALE = 0.55;
const SIGN_SCALE = 0.48;

function scaleAroundFoot(root: THREE.Group, object: THREE.Object3D, factor: number) {
  root.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(object);
  if (bounds.isEmpty()) return;

  const pivot = bounds.getCenter(new THREE.Vector3());
  pivot.y = bounds.min.y;
  const parent = object.parent ?? root;
  pivot.applyMatrix4(new THREE.Matrix4().copy(parent.matrixWorld).invert());

  const wrapper = new THREE.Group();
  wrapper.name = `scale_${object.name || "world_object"}`;
  wrapper.position.set(pivot.x * (1 - factor), pivot.y * (1 - factor), pivot.z * (1 - factor));
  wrapper.scale.setScalar(factor);
  parent.add(wrapper);
  root.updateWorldMatrix(true, true);
  wrapper.updateWorldMatrix(true, true);
  wrapper.add(object);
  root.updateWorldMatrix(true, true);
}

function resizeOversizedObjects(root: THREE.Group) {
  const targets: { object: THREE.Object3D; factor: number }[] = [];
  root.traverse((object) => {
    if (object === root) return;
    const name = object.name.toLowerCase();
    const isBuilding = BUILDINGS.test(name);
    const isSign = SIGNS.test(name);
    if (!isBuilding && !isSign) return;

    let parent = object.parent;
    while (parent && parent !== root) {
      const parentName = parent.name.toLowerCase();
      if (BUILDINGS.test(parentName) || SIGNS.test(parentName)) return;
      parent = parent.parent;
    }

    targets.push({ object, factor: isBuilding ? BUILDING_SCALE : SIGN_SCALE });
  });

  for (const { object, factor } of targets) scaleAroundFoot(root, object, factor);
}

function footprint(box: THREE.Box3, inset: number): Block | null {
  const w = box.max.x - box.min.x;
  const d = box.max.z - box.min.z;
  if (w < 0.35 || d < 0.35) return null;
  const pad = Math.min(inset, w * 0.2, d * 0.2);
  return {
    x: box.min.x + pad,
    z: box.min.z + pad,
    w: Math.max(0.3, w - pad * 2),
    d: Math.max(0.3, d - pad * 2),
  };
}

export function prepareKatzenelnbogen(root: THREE.Group): MapPack {
  root.position.y += 0.5;
  root.updateWorldMatrix(true, true);
  resizeOversizedObjects(root);

  const blocks: Block[] = [];
  const streets: Block[] = [];
  const groupedCollisionMeshes = new Set<THREE.Object3D>();

  // Use the explicitly authored collision groups first. Keeping scaled meshes
  // under their original parent preserves these groups and their world bounds.
  root.updateWorldMatrix(true, true);
  root.traverse((object) => {
    if (object === root || (object as THREE.Mesh).isMesh) return;
    const name = object.name.toLowerCase();
    if (!/kollision|collision/.test(name)) return;
    if (/straße|strasse|road|boden|treppe|stufe|begehbar|betrettbar|walkable/.test(name)) return;

    const box = new THREE.Box3().setFromObject(object);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      // Flat collision groups are walkable surfaces, not walls/buildings.
      if (size.y > 1.1) {
        const block = footprint(box, 0.45);
        if (block) blocks.push(block);
        object.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) groupedCollisionMeshes.add(child);
        });
      }
      return;
    }

    if (object.children.length === 0) {
      const center = object.getWorldPosition(new THREE.Vector3());
      const scale = object.getWorldScale(new THREE.Vector3());
      const halfWidth = Math.max(0.45, Math.abs(scale.x) * BUILDING_SCALE);
      const halfDepth = Math.max(0.45, Math.abs(scale.z) * BUILDING_SCALE);
      if (halfWidth < 100 && halfDepth < 100) {
        blocks.push({ x: center.x - halfWidth, z: center.z - halfDepth, w: halfWidth * 2, d: halfDepth * 2 });
      }
    }
  });

  const walkables: THREE.Object3D[] = [];
  const areas: MapPack["areas"] = { tank: [], city: [], camp: [] };
  const mapBounds = new THREE.Box3();
  const worldBox = new THREE.Box3();
  const spawn = new THREE.Vector3(-179.98, 0, -56.38);
  const spawnRotation = new THREE.Quaternion();
  let foundSpawn = false;

  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    const name = mesh.name.toLowerCase();
    if (!mesh.isMesh) {
      if (/kollision|collision/.test(name) && object.children.length === 0) {
        const center = object.getWorldPosition(new THREE.Vector3());
        const scale = object.getWorldScale(new THREE.Vector3());
        const halfWidth = Math.max(0.45, Math.abs(scale.x) * BUILDING_SCALE);
        const halfDepth = Math.max(0.45, Math.abs(scale.z) * BUILDING_SCALE);
        if (halfWidth < 100 && halfDepth < 100) {
          blocks.push({
            x: center.x - halfWidth,
            z: center.z - halfDepth,
            w: halfWidth * 2,
            d: halfDepth * 2,
          });
        }
      }
      return;
    }

    const box = worldBox.setFromObject(mesh);
    if (box.isEmpty()) return;

    if (name.includes("spawn")) {
      mesh.visible = false;
      if (!foundSpawn) {
        object.getWorldPosition(spawn);
        object.getWorldQuaternion(spawnRotation);
        foundSpawn = true;
      }
      return;
    }

    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const standard = material as THREE.MeshStandardMaterial;
      standard.fog = true;
      if ("roughness" in standard) standard.roughness = 1;
      if ("metalness" in standard) standard.metalness = 0;
      applyPs1(standard);
      for (const texture of [standard.map, standard.emissiveMap, standard.normalMap, standard.roughnessMap, standard.metalnessMap]) {
        if (!texture) continue;
        if (texture === standard.map || texture === standard.emissiveMap) texture.colorSpace = THREE.SRGBColorSpace;
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.generateMipmaps = false;
        texture.needsUpdate = true;
      }
    }

    const size = box.getSize(new THREE.Vector3());
    const isNamedStair = STAIR_SURFACE.test(name);
    const genericWalkable =
      !WATER_SURFACE.test(name) &&
      !DECOR.test(name) &&
      !BUILDINGS.test(name) &&
      !HARD_PROP.test(name);
    const isSmallWalkable =
      genericWalkable &&
      size.y >= 0.16 &&
      size.y <= 3.5 &&
      size.x >= 0.8 &&
      size.x <= 10 &&
      size.z >= 0.8 &&
      size.z <= 10;
    const isFlatWalkable =
      genericWalkable && size.y <= 1.2 && size.x >= 0.8 && size.z >= 0.8;
    const isBroadStairCandidate =
      genericWalkable &&
      size.y > 1.2 &&
      size.y <= 4.5 &&
      size.x <= 40 &&
      size.z <= 40 &&
      Math.max(size.x, size.z) >= size.y * 2;
    const isWalkableCandidate =
      isNamedStair || isSmallWalkable || isFlatWalkable || isBroadStairCandidate;
    if (isWalkableCandidate && !walkables.includes(mesh)) walkables.push(mesh);
    if (name.includes("plane") && Math.max(size.x, size.z) > 800) {
      if (!walkables.includes(mesh)) walkables.push(mesh);
      areas.tank.push(mesh);
      return;
    }

    mapBounds.union(box);
    if (GROUND.test(name)) {
      if (WALKABLE_SURFACE.test(name) && !walkables.includes(mesh)) walkables.push(mesh);
      if (/straße|strasse|road|asphalt|fahrbahn/i.test(name) && size.x < 700 && size.z < 700) {
        const road = footprint(box, 0);
        if (road) streets.push(road);
      }
      areas.tank.push(mesh);
      return;
    }
    if (isWalkableCandidate) {
      areas.tank.push(mesh);
      return;
    }

    const height = size.y;
    const isBuilding = BUILDINGS.test(name) && size.x < 100 && size.z < 100 && height > 2;
    const isHardProp = HARD_PROP.test(name);
    const smallSolid =
      !DECOR.test(name) &&
      !WALKABLE_SURFACE.test(name) &&
      height > 0.8 &&
      box.min.y < 1.5 &&
      size.x > 0.3 &&
      size.z > 0.3 &&
      size.x < 18 &&
      size.z < 18;
    if (!groupedCollisionMeshes.has(mesh) && (isBuilding || isHardProp || smallSolid) && !DECOR.test(name)) {
      const collisionShape = name.includes("kollision") || name.includes("collision");
      const inset = collisionShape ? 0.55 : isBuilding ? 0.7 : 0.12;
      const block = footprint(box, inset);
      if (block) blocks.push(block);
      if (collisionShape) {
        mesh.visible = false;
        return;
      }
    }

    areas.tank.push(mesh);
  });

  if (mapBounds.isEmpty()) {
    throw new Error("Die Katzenelnbogen-Karte enthält keine begehbare Welt.");
  }

  const spawnDirection = new THREE.Vector3(0, 0, 1).applyQuaternion(spawnRotation);
  const yaw = foundSpawn ? Math.atan2(spawnDirection.x, spawnDirection.z) : 0;
  const size = mapBounds.getSize(new THREE.Vector3());
  const center = mapBounds.getCenter(new THREE.Vector3());
  const margin = 24;
  const anchors = {
    car: new THREE.Vector3(spawn.x + 8, 0, spawn.z),
    tunnel: new THREE.Vector3(spawn.x, 0, spawn.z + 28),
    station: new THREE.Vector3(spawn.x, 0, spawn.z),
    sign: new THREE.Vector3(spawn.x, 0, spawn.z - 22),
  };

  root.updateWorldMatrix(true, true);
  root.traverse((object) => {
    object.matrixAutoUpdate = false;
    object.matrixWorldNeedsUpdate = false;
  });

  return {
    group: root,
    blocks,
    streets,
    walkables,
    areas,
    anchors,
    spawn: { x: spawn.x, z: spawn.z, yaw },
    bounds: {
      minX: center.x - size.x / 2 - margin,
      maxX: center.x + size.x / 2 + margin,
      minZ: center.z - size.z / 2 - margin,
      maxZ: center.z + size.z / 2 + margin,
    },
    roof: null,
  };
}
