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

/**
 * Rasterize a rotated mesh footprint into small world-aligned collision cells.
 * A world-space AABB is not suitable for a rotated car: it can cover the
 * parking space beside the vehicle and trap the player at the authored spawn.
 */
function orientedFootprint(mesh: THREE.Mesh, cell = 0.45): Block[] {
  const geometry = mesh.geometry;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  if (!bounds || bounds.isEmpty()) return [];

  const localMin = [bounds.min.x, bounds.min.y, bounds.min.z];
  const localMax = [bounds.max.x, bounds.max.y, bounds.max.z];
  const localCenter = localMin.map((value, index) => (value + localMax[index]) * 0.5);
  const worldAxes = [0, 1, 2].map((axis) =>
    new THREE.Vector3().setFromMatrixColumn(mesh.matrixWorld, axis).normalize(),
  );
  let verticalAxis = 0;
  for (let axis = 1; axis < 3; axis++) {
    if (Math.abs(worldAxes[axis].y) > Math.abs(worldAxes[verticalAxis].y)) {
      verticalAxis = axis;
    }
  }
  const horizontalAxes = [0, 1, 2].filter((axis) => axis !== verticalAxis);
  const [axisA, axisB] = horizontalAxes;

  const corner = (a: number, b: number) => {
    const local = [...localCenter];
    local[axisA] = a;
    local[axisB] = b;
    return new THREE.Vector3(local[0], local[1], local[2]).applyMatrix4(mesh.matrixWorld);
  };
  const corners = [
    corner(localMin[axisA], localMin[axisB]),
    corner(localMax[axisA], localMin[axisB]),
    corner(localMax[axisA], localMax[axisB]),
    corner(localMin[axisA], localMax[axisB]),
  ].map((point) => ({ x: point.x, z: point.z }));

  const minX = Math.min(...corners.map((point) => point.x));
  const maxX = Math.max(...corners.map((point) => point.x));
  const minZ = Math.min(...corners.map((point) => point.z));
  const maxZ = Math.max(...corners.map((point) => point.z));
  const minCellX = Math.floor(minX / cell);
  const maxCellX = Math.floor(maxX / cell);
  const minCellZ = Math.floor(minZ / cell);
  const maxCellZ = Math.floor(maxZ / cell);
  if ((maxCellX - minCellX + 1) * (maxCellZ - minCellZ + 1) > 40000) return [];

  const inside = (x: number, z: number) => {
    let hit = false;
    for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
      const a = corners[i];
      const b = corners[j];
      if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) {
        hit = !hit;
      }
    }
    return hit;
  };

  const cells: Block[] = [];
  for (let iz = minCellZ; iz <= maxCellZ; iz++) {
    for (let ix = minCellX; ix <= maxCellX; ix++) {
      if (!inside((ix + 0.5) * cell, (iz + 0.5) * cell)) continue;
      cells.push({ x: ix * cell, z: iz * cell, w: cell, d: cell });
    }
  }
  return cells;
}

/**
 * Build collision from the actual vertical surfaces of an authored Blender mesh.
 * This avoids oversized invisible AABB walls across streets and doorways.
 * The rendered mesh stays in the scene; these cells only describe where its
 * visible lower wall geometry physically blocks the player.
 */
function hasWalkableTop(mesh: THREE.Mesh): boolean {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  if (!position || position.count < 3) return false;
  mesh.updateWorldMatrix(true, false);
  const bounds = new THREE.Box3().setFromObject(mesh);
  const size = bounds.getSize(new THREE.Vector3());
  if (bounds.isEmpty() || size.y > 3.5 || size.x < 1.1 || size.z < 1.1) return false;
  const index = geometry.getIndex();
  const triangleCount = index ? Math.floor(index.count / 3) : Math.floor(position.count / 3);
  const stride = Math.max(1, Math.ceil(triangleCount / 6000));
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let triangle = 0; triangle < triangleCount; triangle += stride) {
    const ia = index ? index.getX(triangle * 3) : triangle * 3;
    const ib = index ? index.getX(triangle * 3 + 1) : triangle * 3 + 1;
    const ic = index ? index.getX(triangle * 3 + 2) : triangle * 3 + 2;
    a.set(position.getX(ia), position.getY(ia), position.getZ(ia)).applyMatrix4(mesh.matrixWorld);
    b.set(position.getX(ib), position.getY(ib), position.getZ(ib)).applyMatrix4(mesh.matrixWorld);
    c.set(position.getX(ic), position.getY(ic), position.getZ(ic)).applyMatrix4(mesh.matrixWorld);
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const centerY = (a.y + b.y + c.y) / 3;
    // Some Blender/GLB exports contain reversed winding on otherwise valid
    // floor and road faces. Their visual surface is still walkable, so test
    // the absolute vertical component instead of requiring an upward normal.
    // Floors, paved areas and ramps are generally near the bottom of their
    // mesh bounds. Ignore roofs and elevated decorative ledges.
    if (Math.abs(normal.dot(up)) >= 0.48 && centerY <= bounds.min.y + Math.min(1.8, size.y * 0.55 + 0.12)) {
      return true;
    }
  }
  return false;
}

function wallCollision(mesh: THREE.Mesh): Block[] {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  if (!position || position.count < 3) return [];

  mesh.updateWorldMatrix(true, false);
  const index = geometry.getIndex();
  const triangleCount = index ? Math.floor(index.count / 3) : Math.floor(position.count / 3);
  const cell = 0.45;
  const occupied = new Set<string>();
  const bounds = new THREE.Box3().setFromObject(mesh);
  if (bounds.isEmpty() || bounds.max.y - bounds.min.y < 0.65) return [];

  // Use only the lower storey of the visible mesh. Roof edges and upper
  // architectural details must not become invisible ground-level blockers.
  const floorBandMin = bounds.min.y + Math.min(0.25, (bounds.max.y - bounds.min.y) * 0.08);
  const floorBandMax = Math.min(bounds.max.y, bounds.min.y + 2.65);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const at = (slot: number, target: THREE.Vector3) => {
    const vertex = index ? index.getX(slot) : slot;
    target
      .set(position.getX(vertex), position.getY(vertex), position.getZ(vertex))
      .applyMatrix4(mesh.matrixWorld);
  };
  const stamp = (x: number, z: number) => {
    occupied.add(`${Math.floor(x / cell)},${Math.floor(z / cell)}`);
  };
  const stride = Math.max(1, Math.ceil(triangleCount / 12000));

  for (let triangle = 0; triangle < triangleCount; triangle += stride) {
    at(triangle * 3, a);
    at(triangle * 3 + 1, b);
    at(triangle * 3 + 2, c);

    const ab = b.clone().sub(a);
    const ac = c.clone().sub(a);
    const normal = ab.cross(ac);
    const normalLength = normal.length() || 1;
    // Ground, roof and stair treads are not wall collision.
    if (Math.abs(normal.y) / normalLength > 0.72) continue;

    const centerY = (a.y + b.y + c.y) / 3;
    if (centerY < floorBandMin - 0.35 || centerY > floorBandMax + 0.35) continue;

    const edge = (from: THREE.Vector3, to: THREE.Vector3) => {
      const horizontalLength = Math.hypot(to.x - from.x, to.z - from.z);
      const steps = Math.min(80, Math.max(1, Math.ceil(horizontalLength / (cell * 0.4))));
      for (let step = 0; step <= steps; step++) {
        const t = step / steps;
        const y = from.y + (to.y - from.y) * t;
        if (y < floorBandMin || y > floorBandMax) continue;
        stamp(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t);
      }
    };
    edge(a, b);
    edge(b, c);
    edge(c, a);
  }

  const result: Block[] = [];
  for (const key of occupied) {
    const [x, z] = key.split(",").map(Number);
    result.push({ x: x * cell, z: z * cell, w: cell, d: cell });
  }
  return result;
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

export type MapPreparationOptions = {
  spawn?: { x: number; y?: number; z: number; yaw: number };
  characterHeight?: number;
  includeWalkableBounds?: boolean;
};

export function prepareKatzenelnbogen(root: THREE.Group, options: MapPreparationOptions = {}): MapPack {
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
      const structuralChild =
        /haus|house|building|wall|wand|mauer|burg|castle|fence|zaun|gate|tunnel|planke|railing|rail|barrier/i.test(label);
      if (structuralChild) {
        childMesh.visible = true;
        const exactWalls = wallCollision(childMesh);
        if (exactWalls.length) {
          blocks.push(...exactWalls);
        } else if (Math.max(childSize.x, childSize.z) <= 8) {
          const smallBlock = footprint(childBox, 0.18);
          if (smallBlock) blocks.push(smallBlock);
        }
      } else {
        const block = footprint(childBox, 0.45);
        if (block) blocks.push(block);
      }
    });
  });

  const walkables: THREE.Object3D[] = [];
  const roadSurfaces: THREE.Object3D[] = [];
  const registerWalkable = (mesh: THREE.Mesh) => {
    if (walkables.includes(mesh)) return;
    // Three.js raycasts only hit front faces by default. Imported road/floor
    // meshes may have reversed triangle winding, so collision queries must
    // see both sides even when the visible material is otherwise one-sided.
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      material.side = THREE.DoubleSide;
      material.needsUpdate = true;
    }
    walkables.push(mesh);
  };
  let roadSurfaceOrder = 0;
  let groundSurfaceOrder = 0;
  const occluders: THREE.Object3D[] = [];
  const areas: MapPack["areas"] = { tank: [], city: [], camp: [] };
  const mapBounds = new THREE.Box3();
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
    if (/straße|strasse|road|asphalt|fahrbahn/i.test(objectLabel)) {
      if (!roadSurfaces.includes(mesh)) roadSurfaces.push(mesh);
      // Road meshes are always valid ground, even when their Blender object
      // name does not match the broader walkable-surface classifier.
      registerWalkable(mesh);
    }
    const isNamedStair =
      /stair|step|treppe|stufe|ramp|anhöhe|anhohe|podest/i.test(objectLabel);
    const isAuthoredWalkable =
      /begehbar|betretbar|betrettbar|begebar|walkable|raufgehen|draufgehen/i.test(objectLabel);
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
    // In addition to explicitly named roads, register real upward-facing
    // floor/paving/ramp geometry even when the Blender object has a generic name.
    // This prevents Kiko from falling through patios, courtyards and building floors.
    const isGeometricFloor =
      !WATER_SURFACE.test(objectLabel) &&
      !DECOR.test(objectLabel) &&
      !BUILDINGS.test(objectLabel) &&
      !HARD_PROP.test(objectLabel) &&
      hasWalkableTop(mesh);
    const isWalkableCandidate =
      isNamedStair || isAuthoredWalkable || isSmallWalkable || isFlatWalkable || isBroadStairCandidate || isGeometricFloor;
    if (isWalkableCandidate) registerWalkable(mesh);
    if (/plane/i.test(objectLabel) && Math.max(size.x, size.z) > 800) {
      registerWalkable(mesh);
      // The Epilog's giant authored base plane defines the true playable bounds.
      if (options.includeWalkableBounds) mapBounds.union(box);
      areas.tank.push(mesh);
      return;
    }

    mapBounds.union(box);
    if (GROUND.test(objectLabel)) {
      if (WALKABLE_SURFACE.test(objectLabel)) registerWalkable(mesh);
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
    const isHardProp = HARD_PROP.test(label);
    const collisionShape = /kollision|collision/.test(label);
    const irregularWall = IRREGULAR_WALL.test(label);
    // The travel agency's 33 x 41 m bounds overlap the street and the
    // castle wall's 41 x 55 m bounds are far above the playable road. Exclude
    // by Blender node name as well as mesh name because loaders may omit the
    // GLTF mesh name from BufferGeometry.name.
    // Blender's collision-marked walls/buildings are real rendered geometry.
    // Keep them visible and derive physical blocking from their actual lower
    // wall triangles instead of filling the entire object AABB with an invisible
    // rectangle. This preserves doorways, alleys and the visible wall outline.
    const structuralCollider =
      /haus|house|building|wall|wand|mauer|burg|castle|fence|zaun|gate|tunnel|planke|railing|rail|barrier/i.test(label);
    if (
      !groupedCollisionMeshes.has(mesh) &&
      (isBuilding || isHardProp || collisionShape) &&
      !DECOR.test(label)
    ) {
      if (structuralCollider && size.y > 0.65) {
        mesh.visible = true;
        const exactWalls = wallCollision(mesh);
        if (exactWalls.length) {
          blocks.push(...exactWalls);
        } else if (Math.max(size.x, size.z) <= 8) {
          const smallBlock = footprint(box, 0.18);
          if (smallBlock) blocks.push(smallBlock);
        }
      } else {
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
      const carMesh = carObject as THREE.Mesh;
      if (carMesh.isMesh && carMesh.geometry) {
        // Preserve the actual rotated vehicle footprint; its world AABB covers
        // too much of the parking area and intersects Kiko's side spawn point.
        blocks.push(...orientedFootprint(carMesh));
      } else {
        const carBlock = footprint(carBounds, 0.08);
        if (carBlock) blocks.push(carBlock);
      }
    }
  }

  if (mapBounds.isEmpty()) {
    throw new Error("Die Katzenelnbogen-Karte enthält keine begehbare Welt.");
  }

  if (options.spawn) {
    spawn.set(options.spawn.x, options.spawn.y ?? 0, options.spawn.z);
    spawnRotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), options.spawn.yaw);
    foundSpawn = true;
  }
  if (Number.isFinite(options.characterHeight) && options.characterHeight! >= 1.8 && options.characterHeight! <= 3.0) {
    characterHeight = options.characterHeight!;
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
    roof: null,
  };
}

/** Prepare the uploaded Epilog test map with Kiko placed beside its authored car. */
export function prepareEpilog(root: THREE.Group): MapPack {
  root.updateWorldMatrix(true, true);
  const car =
    root.getObjectByName("Auto (Test Kollision)") ??
    root.getObjectByName("Auto") ??
    root.getObjectByName("Car") ??
    root.getObjectByName("Fahrzeug");
  if (!car) throw new Error("Die Epilog-Karte enthält das Testauto nicht.");

  car.updateWorldMatrix(true, true);
  const carBounds = new THREE.Box3().setFromObject(car);
  if (carBounds.isEmpty()) throw new Error("Das Testauto in der Epilog-Karte hat keine gültige Geometrie.");
  const center = carBounds.getCenter(new THREE.Vector3());
  const carSize = carBounds.getSize(new THREE.Vector3());

  // The vehicle's local Y axis is its narrow side in the uploaded GLB.
  // Use that transformed axis to put Kiko next to a door, not beyond the
  // front or rear corner of the car.
  const side = new THREE.Vector3().setFromMatrixColumn(car.matrixWorld, 1);
  side.y = 0;
  if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
  side.normalize();

  // Face the parking area when choosing which side of the car to use.
  const parking = root.getObjectByName("Schotter Parklatz (begebar)");
  if (parking) {
    parking.updateWorldMatrix(true, true);
    const parkingCenter = new THREE.Box3().setFromObject(parking).getCenter(new THREE.Vector3());
    const towardParking = parkingCenter.sub(center);
    towardParking.y = 0;
    if (towardParking.lengthSq() > 1e-5 && side.dot(towardParking) < 0) side.negate();
  }

  let halfWidth = Math.min(carSize.x, carSize.z) * 0.5;
  const carMesh = car as THREE.Mesh;
  if (carMesh.isMesh && carMesh.geometry) {
    if (!carMesh.geometry.boundingBox) carMesh.geometry.computeBoundingBox();
    const localBounds = carMesh.geometry.boundingBox;
    if (localBounds) {
      const localWidth = localBounds.max.y - localBounds.min.y;
      const worldYScale = new THREE.Vector3().setFromMatrixColumn(car.matrixWorld, 1).length();
      if (Number.isFinite(localWidth * worldYScale) && localWidth > 0) {
        halfWidth = (localWidth * worldYScale) * 0.5;
      }
    }
  }

  const gap = 1.25;
  const spawnPosition = center.clone().addScaledVector(side, halfWidth + gap);
  const facingCar = side.clone().negate();
  const spawn = {
    x: spawnPosition.x,
    y: Math.max(0.08, carBounds.min.y),
    z: spawnPosition.z,
    yaw: Math.atan2(facingCar.x, facingCar.z),
  };

  // No Kiko guide mesh is present in this uploaded map. Derive a human-scale
  // height from the measured vehicle height instead of applying an unrelated
  // scale from another map.
  const characterHeight = THREE.MathUtils.clamp(carSize.y * 0.66, 1.8, 2.2);
  const pack = prepareKatzenelnbogen(root, {
    spawn,
    characterHeight,
    includeWalkableBounds: true,
  });
  pack.anchors.car.copy(center);
  return pack;
}
