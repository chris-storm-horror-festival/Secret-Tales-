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
  /sign|schild|wegweiser|fence|zaun|railing|rail|poller|bollard|street.?light|lamppost|barrier|wall|wand|mauer|car|auto/i;
const IRREGULAR_WALL = /castle|burg|wall.?and.?tower|burgmauer|burgwand/i;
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

function stabilizeSurfaceMaterial(mesh: THREE.Mesh, priority: "road" | "ground", order: number) {
  const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const biased = source.map((material) => {
    const surfaceMaterial = material.clone() as THREE.MeshStandardMaterial;
    // Road surfaces must win against the ordinary ground beneath them.
    // Give every imported surface a deterministic depth bias as well, so
    // overlapping Blender meshes cannot alternate in the depth buffer.
    surfaceMaterial.polygonOffset = true;
    surfaceMaterial.polygonOffsetFactor = priority === "road" ? -4 : 2;
    surfaceMaterial.polygonOffsetUnits =
      priority === "road" ? -8 - order * 0.05 : 4 + order * 0.05;
    surfaceMaterial.depthWrite = true;
    surfaceMaterial.needsUpdate = true;
    return surfaceMaterial;
  });
  mesh.material = Array.isArray(mesh.material) ? biased : biased[0];
}

export function prepareKatzenelnbogen(root: THREE.Group): MapPack {
  // Preserve the GLB's authored world transforms exactly. Only material and collision setup follows. 
  root.updateWorldMatrix(true, true);

  const blocks: Block[] = [];
  const streets: Block[] = [];
  const groupedCollisionMeshes = new Set<THREE.Object3D>();

  // Authored collision groups often wrap the visible building mesh itself.
  // Build a blocker from each child mesh separately; never turn an empty Blender
  // locator into a huge invisible rectangle.
  root.updateWorldMatrix(true, true);
  root.traverse((object) => {
    if (object === root || (object as THREE.Mesh).isMesh) return;
    const groupName = object.name.toLowerCase();
    if (!/kollision|collision/.test(groupName)) return;
    if (/straße|strasse|road|boden|treppe|stufe|begehbar|betrettbar|walkable/.test(groupName)) return;

    // GLTFLoader wraps a mesh-bearing Blender node in a Group. The previous
    // exception in the later mesh traversal was therefore too late: this
    // group pass had already created the oversized invisible AABB.
    const knownRoadBlockerGroup =
      /haus\s*\(kollision\)\.004|haus\s*\(kollision\)\.029/i.test(groupName);

    object.traverse((child) => {
      const childMesh = child as THREE.Mesh;
      if (!childMesh.isMesh) return;
      groupedCollisionMeshes.add(childMesh);
      const label = `${groupName} ${childMesh.name} ${childMesh.geometry?.name ?? ""}`.toLowerCase();
      const knownRoadBlockerMesh =
        /yellow_corner_travel_agency|castle_wall_and_tower/i.test(label);
      if (knownRoadBlockerGroup || knownRoadBlockerMesh || IRREGULAR_WALL.test(label)) return;

      childMesh.updateWorldMatrix(true, false);
      const childBox = new THREE.Box3().setFromObject(childMesh);
      if (childBox.isEmpty()) return;
      const childSize = childBox.getSize(new THREE.Vector3());
      if (childSize.y <= 1.1) return;
      const block = footprint(childBox, 0.45);
      if (block) blocks.push(block);
    });
  });

  const walkables: THREE.Object3D[] = [];
  const roadSurfaces: THREE.Object3D[] = [];
  let roadSurfaceOrder = 0;
  let groundSurfaceOrder = 0;
  const occluders: THREE.Object3D[] = [];
  const areas: MapPack["areas"] = { tank: [], city: [], camp: [] };
  const mapBounds = new THREE.Box3();
  const buildingBounds = new THREE.Box3();
  const worldBox = new THREE.Box3();
  const spawn = new THREE.Vector3(-179.98, 0, -56.38);
  const spawnRotation = new THREE.Quaternion();
  let foundSpawn = false;

  // The GLB contains a Blender-only Kiko mannequin used as the exact size/height reference.
  // Read its authored geometry bounds before hiding it; "SPawn Marius" remains the
  // authoritative start-position and facing-direction marker.
  let characterHeight = 2.2;
  let characterOffsetY = 0;
  const kikoGuide = root.getObjectByName(
    "Kiko (löschen ist nur Hillfe um denn richrigen kiko seine höche anzupassen)",
  ) as THREE.Mesh | null;
  if (kikoGuide?.isMesh && kikoGuide.geometry) {
    const guideGeometry = kikoGuide.geometry;
    if (!guideGeometry.boundingBox) guideGeometry.computeBoundingBox();
    const guideBounds = guideGeometry.boundingBox;
    if (guideBounds) {
      const guideSize = guideBounds.getSize(new THREE.Vector3());
      const guideHeight = guideSize.y;
      if (Number.isFinite(guideHeight) && guideHeight >= 1.8 && guideHeight <= 3.0) {
        characterHeight = guideHeight;
      }
      const floor = root.getObjectByName("Boden (Boden Kollision Betrettbar)") as THREE.Mesh | null;
      if (floor) {
        floor.updateWorldMatrix(true, false);
        const floorBounds = new THREE.Box3().setFromObject(floor);
        const offset = guideBounds.min.y - floorBounds.max.y;
        if (Number.isFinite(offset) && offset > 0 && offset <= 0.5) {
          characterOffsetY = offset;
        }
      }
    }
    // This is a placement guide, not a second visible character in the game.
    kikoGuide.visible = false;
  }

  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    const name = mesh.name.toLowerCase();
    if (!mesh.isMesh) return;
    const helperLabel = mesh.name.toLowerCase();
    if (helperLabel.includes("kiko") && (helperLabel.includes("löschen") || helperLabel.includes("hilfe"))) {
      mesh.visible = false;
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
    const geometryNameForWalkability = mesh.geometry?.name?.toLowerCase() ?? "";
    const objectLabel = `${name} ${geometryNameForWalkability}`;
    const isRoadSurface = /straße|strasse|road|asphalt|fahrbahn/i.test(objectLabel);
    const isGroundSurface = GROUND.test(objectLabel);
    if (isRoadSurface) {
      stabilizeSurfaceMaterial(mesh, "road", roadSurfaceOrder++);
    } else if (isGroundSurface) {
      stabilizeSurfaceMaterial(mesh, "ground", groundSurfaceOrder++);
    }
    if (
      mesh.visible &&
      size.y > 1.35 &&
      /haus|house|building|wall|mauer|burg|castle|fence|gate|container|car|tunnel/i.test(objectLabel) &&
      !/shadow|schatten|leaf|leaves|grass|tree|plant|cable|wire|background/i.test(objectLabel)
    ) {
      occluders.push(mesh);
    }
    if (/straße|strasse|road|asphalt|fahrbahn/i.test(objectLabel) && !roadSurfaces.includes(mesh)) {
      roadSurfaces.push(mesh);
    }
    const isNamedStair = STAIR_SURFACE.test(objectLabel);
    const genericWalkable =
      !WATER_SURFACE.test(objectLabel) &&
      !DECOR.test(objectLabel) &&
      !BUILDINGS.test(objectLabel) &&
      !HARD_PROP.test(objectLabel);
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
    if (/plane/i.test(objectLabel) && Math.max(size.x, size.z) > 800) {
      if (!walkables.includes(mesh)) walkables.push(mesh);
      areas.tank.push(mesh);
      return;
    }

    mapBounds.union(box);
    if (GROUND.test(objectLabel)) {
      if (WALKABLE_SURFACE.test(objectLabel) && !walkables.includes(mesh)) walkables.push(mesh);
      if (/straße|strasse|road|asphalt|fahrbahn/i.test(objectLabel) && size.x < 700 && size.z < 700) {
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
    const geometryName = mesh.geometry?.name?.toLowerCase() ?? "";
    const label = `${name} ${geometryName}`;
    const isBuilding = BUILDINGS.test(label) && size.x < 100 && size.z < 100 && height > 2;
    if (isBuilding && !/kollision|collision/i.test(label)) buildingBounds.union(box);
    const isHardProp = HARD_PROP.test(label);
    const collisionShape = /kollision|collision/.test(label);
    const irregularWall = IRREGULAR_WALL.test(label);
    // The travel agency's 33 x 41 m bounds overlap the street and the
    // castle wall's 41 x 55 m bounds are far above the playable road. Exclude
    // by Blender node name as well as mesh name because loaders may omit the
    // GLTF mesh name from BufferGeometry.name.
    const knownRoadBlocker =
      name === "haus (kollision).004" ||
      name === "haus (kollision).029" ||
      /yellow_corner_travel_agency|castle_wall_and_tower/i.test(label);

    // Kollision in the Blender node name does not mean "invisible":
    // many of these nodes are the actual textured houses, shops and fences.
    // Keep them rendered and use a blocker only for their footprint.
    if (
      !knownRoadBlocker &&
      !groupedCollisionMeshes.has(mesh) &&
      (isBuilding || isHardProp || collisionShape) &&
      !DECOR.test(label)
    ) {
      if (!irregularWall) {
        const inset = collisionShape ? 0.55 : isBuilding ? 0.7 : 0.12;
        const block = footprint(box, inset);
        if (block) blocks.push(block);
      }
    }

    areas.tank.push(mesh);
  });

  // Give the single authored car a dedicated, reliable player blocker.
  // Some GLB exports put the collision marker on a parent Group while the
  // actual child meshes have generic names; the normal mesh-name pass misses it.
  let carObject: THREE.Object3D | null =
    root.getObjectByName("Auto (Kollision)") ??
    root.getObjectByName("Auto") ??
    root.getObjectByName("Car") ??
    root.getObjectByName("Fahrzeug");
  if (!carObject) {
    root.traverse((object) => {
      if (
        !carObject &&
        /(auto|car|fahrzeug).*(kollision|collision)|(kollision|collision).*(auto|car|fahrzeug)/i.test(object.name)
      ) {
        carObject = object;
      }
    });
  }
  if (carObject) {
    carObject.updateWorldMatrix(true, true);
    const carBounds = new THREE.Box3().setFromObject(carObject);
    const carSize = carBounds.getSize(new THREE.Vector3());
    if (!carBounds.isEmpty() && carSize.y > 0.6 && carSize.x > 1.1 && carSize.z > 1.1) {
      const carBlock = footprint(carBounds, 0.08);
      if (carBlock) blocks.push(carBlock);
    }
  }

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
    roadSurfaces,
    occluders,
    areas,
    anchors,
    spawn: { x: spawn.x, y: spawn.y, z: spawn.z, yaw },
    characterHeight,
    characterOffsetY,
    bounds: {
      minX: center.x - size.x / 2 - margin,
      maxX: center.x + size.x / 2 + margin,
      minZ: center.z - size.z / 2 - margin,
      maxZ: center.z + size.z / 2 + margin,
    },
    boundaryBounds: buildingBounds.isEmpty()
      ? undefined
      : {
          minX: buildingBounds.min.x,
          maxX: buildingBounds.max.x,
          minZ: buildingBounds.min.z,
          maxZ: buildingBounds.max.z,
        },
    roof: null,
  };
}
