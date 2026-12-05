import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
import { box, ps1, ps1Skin, ps1Verts, applyPs1 } from "@/game/ps1/mat";

export type Actor = {
  root: THREE.Group;
  arms: [THREE.Group, THREE.Group];
  legs: [THREE.Group, THREE.Group];
  teeth: THREE.Group;
  spare: THREE.Group;
  body?: THREE.Object3D;
  rig?: MariusRig;
  mixer?: THREE.AnimationMixer;
  actions?: Record<string, THREE.AnimationAction>;
  clip?: string;
  clipScale?: number;
  walkTime?: number;
  phase?: number;
};

type MariusRig = {
  hips: THREE.Bone;
  chest: THREE.Bone;
  armL: THREE.Bone;
  armR: THREE.Bone;
  elbowL: THREE.Bone;
  elbowR: THREE.Bone;
  thighL: THREE.Bone;
  thighR: THREE.Bone;
  kneeL: THREE.Bone;
  kneeR: THREE.Bone;
};

const WORLD: Array<[number, number, number]> = [
  [0, 0.92, 0],
  [0, 1.12, -0.01],
  [0, 1.32, 0],
  [0, 1.52, -0.02],
  [0, 1.68, 0.01],
  [0, 1.9, 0],
  [-0.2, 1.46, -0.05],
  [-0.52, 1.46, -0.11],
  [-0.82, 1.47, -0.11],
  [-0.92, 1.46, -0.11],
  [0.2, 1.46, -0.05],
  [0.52, 1.46, -0.11],
  [0.82, 1.47, -0.11],
  [0.92, 1.46, -0.11],
  [-0.1, 0.9, 0],
  [-0.18, 0.46, 0.01],
  [-0.23, 0.08, 0],
  [-0.24, 0.02, 0.1],
  [0.1, 0.9, 0],
  [0.18, 0.46, 0.01],
  [0.23, 0.08, 0],
  [0.24, 0.02, 0.1],
];

const PARENT = [-1, 0, 1, 2, 3, 4, 2, 6, 7, 8, 2, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];

const SEGS: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [6, 7],
  [7, 8],
  [8, 9],
  [10, 11],
  [11, 12],
  [12, 13],
  [14, 15],
  [15, 16],
  [16, 17],
  [18, 19],
  [19, 20],
  [20, 21],
];

function candidates(x: number, y: number) {
  if (y > 1.58 && Math.abs(x) < 0.2) return [3, 4];
  if (x < -0.3 && y > 1.2) return [5, 6, 7];
  if (x > 0.3 && y > 1.2) return [8, 9, 10];
  if (y < 0.88) return x < 0 ? [11, 12, 13] : [14, 15, 16];
  return [0, 1, 2, 3];
}

function paint(positions: Float32Array) {
  const count = positions.length / 3;
  const colors = new Float32Array(count * 3);
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const hex = y > 1.68 ? 0x1a120e : y > 1.5 ? 0xc49a78 : y > 0.92 ? 0x161616 : 0x2a2622;
    colors[i * 3] = ((hex >> 16) & 255) / 255;
    colors[i * 3 + 1] = ((hex >> 8) & 255) / 255;
    colors[i * 3 + 2] = (hex & 255) / 255;
    let best = 1e9;
    let seg = 0;
    let along = 0;
    for (const s of candidates(x, y)) {
      const [ia, ib] = SEGS[s];
      const ax = WORLD[ia][0];
      const ay = WORLD[ia][1];
      const az = WORLD[ia][2];
      const bx = WORLD[ib][0] - ax;
      const by = WORLD[ib][1] - ay;
      const bz = WORLD[ib][2] - az;
      const len2 = bx * bx + by * by + bz * bz || 1;
      let t = ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / len2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const dx = x - ax - bx * t;
      const dy = y - ay - by * t;
      const dz = z - az - bz * t;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < best) {
        best = d;
        seg = s;
        along = t;
      }
    }
    const [ia, ib] = SEGS[seg];
    skinIndex[i * 4] = ia;
    skinIndex[i * 4 + 1] = ib;
    skinWeight[i * 4] = 1 - along;
    skinWeight[i * 4 + 1] = along;
  }
  return { colors, skinIndex, skinWeight };
}

function buildBones() {
  const bones = WORLD.map(() => new THREE.Bone());
  WORLD.forEach((w, i) => {
    const parent = PARENT[i];
    if (parent < 0) bones[i].position.set(w[0], w[1], w[2]);
    else {
      const p = WORLD[parent];
      bones[i].position.set(w[0] - p[0], w[1] - p[1], w[2] - p[2]);
      bones[parent].add(bones[i]);
    }
  });
  return bones;
}

let mariusGeo: THREE.BufferGeometry | null = null;
let mariusMap: THREE.Texture | null = null;
let clipPack: { rig: THREE.Group; clips: Record<string, THREE.AnimationClip> } | null = null;
let liveMarius: Actor | null = null;
let kikoTemplate: THREE.Object3D | null = null;
let kikoClips: THREE.AnimationClip[] = [];

export function installMariusClips(
  idle: ArrayBuffer,
  body?: HTMLImageElement | null,
  face?: HTMLImageElement | null,
) {
  const walkRig = new FBXLoader().parse(idle, "");
  if (!walkRig.animations[0]) return;
  walkRig.animations[0].name = "idle";
  lockHips(walkRig.animations[0]);
  dressMarius(walkRig, body ?? null, face ?? null);
  clipPack = {
    rig: walkRig,
    clips: { idle: walkRig.animations[0] },
  };
}

function dressMarius(root: THREE.Object3D, body: HTMLImageElement | null, face: HTMLImageElement | null) {
  root.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.frustumCulled = false;
    const image = /face/i.test(mesh.name) ? face : body;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of list) {
      const phong = mat as THREE.MeshPhongMaterial;
      if (image) {
        const map = new THREE.Texture(image);
        map.colorSpace = THREE.SRGBColorSpace;
        map.flipY = true;
        map.magFilter = THREE.LinearFilter;
        map.minFilter = THREE.LinearMipmapLinearFilter;
        map.needsUpdate = true;
        phong.map = map;
        phong.color?.set(0xffffff);
      }
      phong.shininess = 0;
      phong.specular?.set(0x000000);
      applyPs1(phong);
    }
  });
}

export function addMariusClip(name: string, buffer: ArrayBuffer) {
  if (!clipPack) return;
  const rig = new FBXLoader().parse(buffer, "");
  const clip = rig.animations[0];
  if (!clip) return;
  clip.name = name;
  lockHips(clip);
  if (name === "hurt") groundHurt(clip);
  clipPack.clips[name] = clip;
  const actor = liveMarius;
  if (!actor?.mixer || !actor.actions) return;
  const action = actor.mixer.clipAction(clip);
  action.loop = name === "shove" ? THREE.LoopOnce : THREE.LoopRepeat;
  action.clampWhenFinished = name === "shove";
  actor.actions[name] = action;
}

const MAJOR = [
  "Hips",
  "Spine",
  "Spine1",
  "Spine2",
  "Neck",
  "Head",
  "LeftShoulder",
  "LeftArm",
  "LeftForeArm",
  "LeftHand",
  "RightShoulder",
  "RightArm",
  "RightForeArm",
  "RightHand",
  "LeftUpLeg",
  "LeftLeg",
  "LeftFoot",
  "RightUpLeg",
  "RightLeg",
  "RightFoot",
];

function hipTrack(clip: THREE.AnimationClip) {
  return clip.tracks.find((item) => item.name.toLowerCase().endsWith("hips.position"));
}

type HipAxis = 0 | 1 | 2;

function getKikoHipUpAxis(model: THREE.Object3D): HipAxis {
  model.updateWorldMatrix(true, true);
  let rootBone: THREE.Bone | undefined;
  model.traverse((object) => {
    const bone = object as THREE.Bone;
    if (bone.isBone && !(bone.parent as THREE.Bone | null)?.isBone && !rootBone) {
      rootBone = bone;
    }
  });
  const rigRoot = rootBone?.parent ?? model;
  rigRoot.updateWorldMatrix(true, false);

  // The Kiko GLB has a Z-up armature converted to glTF by a 90° X rotation.
  // Detect the real local up-axis rather than assuming Mixamo Y-up.
  const worldUp = new THREE.Vector3(0, 1, 0);
  const axes = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
  ];
  let bestAxis: HipAxis = 1;
  let bestAlignment = -1;
  for (let index = 0; index < axes.length; index += 1) {
    const axis = axes[index].transformDirection(rigRoot.matrixWorld);
    const alignment = Math.abs(axis.dot(worldUp));
    if (alignment > bestAlignment) {
      bestAlignment = alignment;
      bestAxis = index as HipAxis;
    }
  }
  return bestAxis;
}

function lockHips(clip: THREE.AnimationClip, verticalAxis: HipAxis = 1) {
  const track = hipTrack(clip);
  if (!track) return;
  const values = track.values;
  const horizontalAxes = [0, 1, 2].filter((axis) => axis !== verticalAxis);
  const fixed = horizontalAxes.map((axis) => values[axis]);
  for (let i = 0; i < values.length; i += 3) {
    values[i + horizontalAxes[0]] = fixed[0];
    values[i + horizontalAxes[1]] = fixed[1];
  }
}

function groundHurt(
  clip: THREE.AnimationClip,
  verticalAxis: HipAxis = 1,
  walkClip?: THREE.AnimationClip,
) {
  const track = hipTrack(clip);
  if (!track) return;
  const walk = walkClip ? hipTrack(walkClip) : null;
  let height = walk ? walk.values[verticalAxis] : track.values[verticalAxis];
  if (!walk) {
    for (let i = verticalAxis; i < track.values.length; i += 3) {
      height = Math.min(height, track.values[i]);
    }
  }
  for (let i = verticalAxis; i < track.values.length; i += 3) {
    track.values[i] = height;
  }
}

function fitMixamo(source: THREE.BufferGeometry, rig: THREE.Object3D) {
  const geo = source.clone();
  const attr = geo.getAttribute("position");
  const src = attr.array as Float32Array;
  let minY = Infinity;
  let maxY = -Infinity;
  let maxX = 0;
  for (let i = 0; i < attr.count; i++) {
    const y = src[i * 3 + 1];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    maxX = Math.max(maxX, Math.abs(src[i * 3]));
  }
  rig.updateMatrixWorld(true);
  const head = new THREE.Vector3();
  const hand = new THREE.Vector3();
  rig.getObjectByName("mixamorigHead")?.getWorldPosition(head);
  rig.getObjectByName("mixamorigLeftHand")?.getWorldPosition(hand);
  const sy = (head.y + 22) / Math.max(0.001, maxY - minY);
  const sx = (Math.abs(hand.x) + 14) / Math.max(0.001, maxX);
  const pos = new Float32Array(attr.count * 3);
  for (let i = 0; i < attr.count; i++) {
    pos[i * 3] = src[i * 3] * sx;
    pos[i * 3 + 1] = (src[i * 3 + 1] - minY) * sy;
    pos[i * 3 + 2] = src[i * 3 + 2] * sx;
  }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const bones: THREE.Bone[] = [];
  rig.traverse((obj) => {
    if (obj instanceof THREE.Bone) bones.push(obj);
  });
  const segs: Array<{ i: number; a: THREE.Vector3; c: THREE.Vector3 }> = [];
  for (const bone of bones) {
    const short = bone.name.replace("mixamorig", "");
    if (!MAJOR.includes(short) || !(bone.parent instanceof THREE.Bone)) continue;
    segs.push({
      i: bones.indexOf(bone),
      a: new THREE.Vector3().setFromMatrixPosition(bone.parent.matrixWorld),
      c: new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld),
    });
  }
  const skinIndex = new Uint16Array(attr.count * 4);
  const skinWeight = new Float32Array(attr.count * 4);
  const dist = (px: number, py: number, pz: number, a: THREE.Vector3, c: THREE.Vector3) => {
    const abx = c.x - a.x;
    const aby = c.y - a.y;
    const abz = c.z - a.z;
    const len2 = abx * abx + aby * aby + abz * abz || 1;
    let t = ((px - a.x) * abx + (py - a.y) * aby + (pz - a.z) * abz) / len2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const x = a.x + abx * t - px;
    const y = a.y + aby * t - py;
    const z = a.z + abz * t - pz;
    return x * x + y * y + z * z;
  };
  for (let v = 0; v < attr.count; v++) {
    const x = pos[v * 3];
    const y = pos[v * 3 + 1];
    const z = pos[v * 3 + 2];
    let b1 = 0;
    let b2 = 0;
    let d1 = 1e12;
    let d2 = 1e12;
    for (let s = 0; s < segs.length; s++) {
      const d = dist(x, y, z, segs[s].a, segs[s].c);
      if (d < d1) {
        d2 = d1;
        b2 = b1;
        d1 = d;
        b1 = s;
      } else if (d < d2) {
        d2 = d;
        b2 = s;
      }
    }
    const w1 = 1 / Math.sqrt(d1 + 0.5);
    const w2 = 1 / Math.sqrt(d2 + 0.5);
    skinIndex[v * 4] = segs[b1].i;
    skinIndex[v * 4 + 1] = segs[b2].i;
    skinWeight[v * 4] = w1 / (w1 + w2);
    skinWeight[v * 4 + 1] = w2 / (w1 + w2);
  }
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeight, 4));
  geo.computeVertexNormals();
  return { geo, bones };
}

function makeMixamo(): Actor {
  const pack = clipPack;
  if (!pack) throw new Error("missing clips");
  const rig = pack.rig;
  const fitted = new THREE.Box3().setFromObject(rig);
  rig.position.y = -fitted.min.y;
  const height = Math.max(0.2, fitted.max.y - fitted.min.y);
  const root = new THREE.Group();
  root.scale.setScalar(2 / height);
  root.add(rig);
  const mixer = new THREE.AnimationMixer(rig);
  const actions: Record<string, THREE.AnimationAction> = {};
  for (const [name, clip] of Object.entries(pack.clips)) {
    const action = mixer.clipAction(clip);
    action.loop = name === "shove" ? THREE.LoopOnce : THREE.LoopRepeat;
    action.clampWhenFinished = name === "shove";
    actions[name] = action;
  }
  const start = actions.idle ?? actions.walk;
  start?.play();
  if (start) start.timeScale = 1;
  mixer.update(0);
  const idle = () => new THREE.Group();
  const actor: Actor = {
    root,
    arms: [idle(), idle()],
    legs: [idle(), idle()],
    teeth: new THREE.Group(),
    spare: new THREE.Group(),
    mixer,
    actions,
    clip: "idle@1",
    clipScale: 1,
  };
  liveMarius = actor;
  return actor;
}

function playOnce(actor: Actor, name: string) {
  const actions = actor.actions;
  if (!actions?.[name] || actor.clip === name) return;
  const previous = actor.clip?.split("@")[0];
  if (previous && previous !== name && actions[previous]) actions[previous].fadeOut(0.08);
  const next = actions[name];
  next.reset();
  next.setLoop(THREE.LoopOnce, 1);
  next.clampWhenFinished = true;
  next.fadeIn(0.05);
  next.play();
  next.timeScale = 1;
  actor.clip = name;
}

function playGait(actor: Actor, name: string, scale: number) {
  const actions = actor.actions;
  if (!actions) return;
  const token = `${name}@${scale}`;
  const next = actions[name];
  if (!next) return;
  const previous = actor.clip?.split("@")[0];
  if (actor.clip === token && next.isRunning()) return;

  if (previous && previous !== name && actions[previous]) {
    actions[previous].fadeOut(0.08);
  }
  next.enabled = true;
  next.paused = false;
  next.setLoop(THREE.LoopRepeat, Infinity);
  next.clampWhenFinished = false;
  next.reset();
  next.setEffectiveWeight(1);
  next.setEffectiveTimeScale(scale);
  next.fadeIn(0.08);
  next.play();
  actor.clip = token;
  actor.clipScale = scale;
}

export function stepMarius(actor: Actor, gait: Gait, dt: number, life = 100) {
  if (actor.mixer && actor.actions) {
    if (gait === "die") {
      if (actor.actions.die) playOnce(actor, "die");
      else if (actor.actions.idle) playGait(actor, "idle", 1);
      if (dt > 0) actor.mixer.update(Math.min(dt, 0.05));
      return;
    }

    const critical = life < 20 && Boolean(actor.actions.hurt);
    if (gait === "walk") actor.walkTime = (actor.walkTime ?? 0) + dt;
    else if (gait !== "idle") actor.walkTime = 0;

    // Alternate the two supplied forward-walk clips occasionally.
    const gaitName =
      gait === "walk" && actor.actions.walkAlt && Math.floor((actor.walkTime ?? 0) / 5) % 2 === 1
        ? "walkAlt"
        : critical && gait === "run"
          ? "walk"
          : gait;

    if (gaitName === "idle" && !actor.actions.idle) {
      const previous = actor.clip?.split("@")[0];
      if (previous && actor.actions[previous]) actor.actions[previous].fadeOut(0.12);
      actor.clip = undefined;
    }
    const wanted =
      critical && gait !== "shove"
        ? "hurt"
        : actor.actions[gaitName]
          ? gaitName
          : gaitName === "idle"
            ? "idle"
            : "walk";
    const name = actor.actions[wanted] ? wanted : "idle";
    if (name === "shove") playOnce(actor, "shove");
    else if (actor.actions[name]) playGait(actor, name, 1);
    if (dt > 0) actor.mixer.update(Math.min(dt, 0.05));
    return;
  }
  if (gait === "shove") {
    gaitPose(actor, "shove", actor.phase ?? 0);
    return;
  }
  const rate = gait === "run" ? 1.45 : gait === "walk" ? 0.95 : gait === "sneak" ? 0.7 : 0;
  actor.phase = (actor.phase ?? 0) + dt * rate;
  gaitPose(actor, gait === "die" ? "idle" : gait, actor.phase ?? 0);
}

function kikoActionKey(name: string): string | null {
  const label = name.toLowerCase();
  if (/dying|death|^die/.test(label)) return "die";
  if (/injur|hurt|pain/.test(label)) return "hurt";
  if (/crouch|sneak/.test(label)) return "sneak";
  if (/backward|backwards|reverse/.test(label)) return "back";
  if (/running|^run/.test(label)) return "run";
  if (/standard[ _-]*walk/.test(label)) return "walkAlt";
  if (/walking|^walk/.test(label)) return "walk";
  if (/idle|rest/.test(label)) return "idle";
  return null;
}

function kikoBoneKey(name: string): string {
  return name
    .split(":")
    .pop()!
    .replace(/\.\d+$/, "")
    .replace(/^mixamorig/i, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
}

function findKikoBone(model: THREE.Object3D, ...names: string[]): THREE.Bone | null {
  const wanted = new Set(names.map((name) => kikoBoneKey(name)));
  let found: THREE.Bone | null = null;
  model.traverse((object) => {
    const bone = object as THREE.Bone;
    if (bone.isBone && wanted.has(kikoBoneKey(bone.name))) found = bone;
  });
  return found;
}

function translateKikoModelInWorld(model: THREE.Object3D, offset: THREE.Vector3) {
  if (!model.parent) {
    model.position.add(offset);
  } else {
    model.parent.updateWorldMatrix(true, false);
    const parentOrigin = model.parent.worldToLocal(new THREE.Vector3(0, 0, 0));
    const parentTarget = model.parent.worldToLocal(offset.clone());
    model.position.add(parentTarget.sub(parentOrigin));
  }
  model.updateWorldMatrix(true, true);
}

function correctKikoUpright(model: THREE.Object3D): number {
  const hips = findKikoBone(model, "hips");
  const head = findKikoBone(model, "head");
  if (!hips || !head) return 0;

  model.updateWorldMatrix(true, true);
  const hipsBefore = hips.getWorldPosition(new THREE.Vector3());
  const headBefore = head.getWorldPosition(new THREE.Vector3());
  const spine = headBefore.sub(hipsBefore);
  if (spine.lengthSq() < 1e-8) return 0;

  spine.normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const alignment = THREE.MathUtils.clamp(spine.dot(worldUp), -1, 1);
  const angle = Math.acos(alignment);
  // A small natural lean is part of the authored pose. Only correct a clear
  // axis error (more than 12 degrees), never the character's normal posture.
  if (angle < THREE.MathUtils.degToRad(12)) return 0;

  const worldCorrection = new THREE.Quaternion().setFromUnitVectors(spine, worldUp);
  const parentRotation = new THREE.Quaternion();
  model.parent?.getWorldQuaternion(parentRotation);
  const localCorrection = parentRotation
    .clone()
    .invert()
    .multiply(worldCorrection)
    .multiply(parentRotation);

  // Rotate around the hips instead of around the FBX/GLB scene origin.
  model.quaternion.premultiply(localCorrection);
  model.updateWorldMatrix(true, true);
  const hipsAfter = hips.getWorldPosition(new THREE.Vector3());
  translateKikoModelInWorld(model, hipsBefore.sub(hipsAfter));

  console.warn("[KIKO] Corrected an imported rig tilt around the Hips pivot", {
    correctionDegrees: Number(THREE.MathUtils.radToDeg(angle).toFixed(2)),
    method: "Hips-to-Head axis aligned to world Y",
  });
  return angle;
}

function getKikoRigBounds(model: THREE.Object3D): THREE.Box3 {
  model.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  model.traverse((object) => {
    const bone = object as THREE.Bone;
    if (!bone.isBone) return;
    bone.getWorldPosition(point);
    if (Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z)) {
      bounds.expandByPoint(point);
    }
  });
  return bounds;
}

function getKikoSkinnedMeshBounds(model: THREE.Object3D): THREE.Box3 {
  model.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  model.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.geometry) return;
    // Use the rest-space vertex positions for sizing and floor alignment.
    // SkinnedMesh.getVertexPosition() applies the current bone pose and can
    // collapse the bounds during the first imported Mixamo frame; that made
    // the scale fit depend on an animation sample (the reported 0.58 m).
    // Skin deformation is still used for rendering by Three.js.
    const position = mesh.geometry.getAttribute("position");
    if (!position) return;
    for (let index = 0; index < position.count; index += 1) {
      point.fromBufferAttribute(position, index);
      point.applyMatrix4(mesh.matrixWorld);
      if (Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z)) {
        bounds.expandByPoint(point);
      }
    }
  });
  return bounds;
}

function rebindKikoSkinToFittedModel(model: THREE.Object3D) {
  // installKikoCharacter changes the GLTF scene's outer scale and translates
  // it to the player pivot after GLTFLoader has created the original bind
  // matrices. Those matrices must be recalculated at the final world transform;
  // otherwise the new ancestor scale is applied a second time by skinning and
  // the rendered body can be thrown far outside the camera frustum.
  model.updateWorldMatrix(true, true);
  model.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.skeleton) return;
    mesh.bind(mesh.skeleton);
    mesh.skeleton.update();
  });
  model.updateWorldMatrix(true, true);
}

function getKikoDeformedMeshBounds(model: THREE.Object3D): THREE.Box3 {
  model.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  model.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.geometry) return;
    const position = mesh.geometry.getAttribute("position");
    if (!position) return;
    mesh.updateMatrixWorld(true);
    for (let index = 0; index < position.count; index += 1) {
      // Unlike the rest-space fit above, this measures the vertices exactly
      // as the SkinnedMesh shader will deform them in the current pose.
      mesh.getVertexPosition(index, point);
      point.applyMatrix4(mesh.matrixWorld);
      if (Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z)) {
        bounds.expandByPoint(point);
      }
    }
  });
  return bounds;
}

export function installKikoCharacter(model: THREE.Object3D, clips: THREE.AnimationClip[], targetHeight = 2.2, textureOverride?: THREE.Texture) {
  // First verify the actual Hips-to-Head direction. GLTFLoader normally gives
  // us a Y-up scene; this only repairs a clearly tilted imported rig.
  model.updateWorldMatrix(true, true);
  const uprightCorrection = correctKikoUpright(model);
  // Fit from the actual skinned OBJ surface. The source FBX has a 0.01
  // armature/object unit scale, so bone bounds alone can hide a mesh that was
  // accidentally shrunk during OBJ weight transfer.
  const sourceMeshBounds = getKikoSkinnedMeshBounds(model);
  const measuredHeight = sourceMeshBounds.getSize(new THREE.Vector3()).y;
  // This GLB stores the armature under a 0.01 node scale. The exported mesh
  // has already been converted to the armature's local Y-up basis, so its
  // rest-space world bound is intentionally about 0.0189 m before fitting.
  // Do not reject it as a missing OBJ: the outer model scale below compensates
  // for that nested scale and fits the measured bound to the 2.2 m mannequin.
  if (
    sourceMeshBounds.isEmpty() ||
    !Number.isFinite(measuredHeight) ||
    measuredHeight < 1e-5
  ) {
    throw new Error(
      `Kikos originales OBJ-Mesh fehlt oder hat ungültige Maße (Höhe: ${measuredHeight.toFixed(5)} m).`
    );
  }
  const height = measuredHeight;

  const hipUpAxis = getKikoHipUpAxis(model);
  const mapped = new Map<string, THREE.AnimationClip>();
  for (const clip of clips) {
    const key = kikoActionKey(clip.name);
    if (!key) continue;
    // Root motion is driven by the game controller. Lock both horizontal Hips
    // axes in this GLB's actual armature basis and preserve vertical bob.
    if (key === "hurt") groundHurt(clip, hipUpAxis, mapped.get("walk"));
    lockHips(clip, hipUpAxis);
    if (!mapped.has(key)) mapped.set(key, clip);
  }
  console.info("[KIKO] Hips root-motion axes", {
    localUpAxis: ["X", "Y", "Z"][hipUpAxis],
    lockedHorizontalAxes: [0, 1, 2].filter((axis) => axis !== hipUpAxis).map((axis) => ["X", "Y", "Z"][axis]),
  });

  const idle = mapped.get("idle");
  const walk = mapped.get("walk") ?? mapped.get("walkAlt");
  const run = mapped.get("run");
  if (!idle || !walk || !run) {
    const found = clips.map((clip) => clip.name).join(", ");
    throw new Error(`Kiko v5 benötigt Idle, Walking und Running. Gefunden: ${found || "keine Animationen"}`);
  }

  // Match the exact body height of the Kiko mannequin embedded in each map.
  const fittedHeight = Number.isFinite(targetHeight) && targetHeight >= 1.8 && targetHeight <= 3.0
    ? targetHeight
    : 2.2;
  // Multiply the existing root scale instead of replacing it: measuredHeight
  // already includes every transform that was present during the bounds pass.
  model.scale.multiplyScalar(fittedHeight / height);
  model.updateWorldMatrix(true, true);

  // Verify the actual world-space bone height after applying the scale.
  // This catches a bad nested GLB scale before an invisible/tiny player is
  // allowed into the scene.
  let fittedMeshBounds = getKikoSkinnedMeshBounds(model);
  let fittedMeshHeight = fittedMeshBounds.getSize(new THREE.Vector3()).y;
  if (!Number.isFinite(fittedMeshHeight) || fittedMeshHeight < 1.0) {
    throw new Error(
      `Kikos sichtbares OBJ-Mesh ist nach der Skalierung zu klein (Höhe: ${fittedMeshHeight.toFixed(3)} m).`
    );
  }
  if (Math.abs(fittedMeshHeight - fittedHeight) > 0.02) {
    model.scale.multiplyScalar(fittedHeight / fittedMeshHeight);
    model.updateWorldMatrix(true, true);
    fittedMeshBounds = getKikoSkinnedMeshBounds(model);
    fittedMeshHeight = fittedMeshBounds.getSize(new THREE.Vector3()).y;
  }
  if (!Number.isFinite(fittedMeshHeight) || fittedMeshHeight < 1.0) {
    throw new Error(
      `Kikos endgültiges OBJ-Mesh ist nicht sichtbar oder zu klein (gemessen: ${fittedMeshHeight.toFixed(2)} m).`
    );
  }
  // The OBJ surface is slightly shorter than the Mixamo bone envelope
  // (2.08 m mesh versus 2.20 m target). This is a valid mesh/rig difference,
  // not a load failure. Keep the measured shoe bounds for floor alignment.
  if (Math.abs(fittedMeshHeight - fittedHeight) > 0.05) {
    console.warn("[KIKO] Visible mesh differs from mannequin target; keeping measured mesh size", {
      targetHeight: Number(fittedHeight.toFixed(3)),
      visibleMeshHeight: Number(fittedMeshHeight.toFixed(3)),
    });
  }
  // Measure the real world-space skeleton, including the Armature node's
  // scale and rotation. The previous "normalized" measurement stripped the
  // nested 0.01 scale and could accept a mesh/rig mismatch.
  const fittedRigBounds = getKikoRigBounds(model);
  const fittedRigHeight = fittedRigBounds.getSize(new THREE.Vector3()).y;
  const rigToMeshRatio = fittedRigHeight / Math.max(fittedMeshHeight, 1e-6);
  if (
    !Number.isFinite(fittedRigHeight) ||
    fittedRigHeight < 1.0 ||
    !Number.isFinite(rigToMeshRatio) ||
    rigToMeshRatio < 0.55 ||
    rigToMeshRatio > 1.45
  ) {
    throw new Error(
      `Kikos Mesh und Mixamo-Skelett liegen nicht sauber übereinander (Mesh: ${fittedMeshHeight.toFixed(3)} m, Rig: ${fittedRigHeight.toFixed(3)} m, Verhältnis: ${rigToMeshRatio.toFixed(2)}).`
    );
  }
  console.info("[KIKO] Final fitted visible mesh and world-space rig", {
    sourceMeshHeight: Number(height.toFixed(5)),
    modelScale: Number(model.scale.x.toFixed(3)),
    finalMeshHeight: Number(fittedMeshHeight.toFixed(3)),
    rigHeight: Number(fittedRigHeight.toFixed(3)),
    rigToMeshRatio: Number(rigToMeshRatio.toFixed(3)),
    uprightCorrectionDegrees: Number(THREE.MathUtils.radToDeg(uprightCorrection).toFixed(2)),
  });

  // Put the feet midpoint over the gameplay origin. Imported FBX/OBJ scene
  // origins can be far from the character, and the 0.01 source scale magnifies
  // that offset when the body is fitted to the map's 2.2 m mannequin.
  const leftFoot = findKikoBone(model, "leftfoot");
  const rightFoot = findKikoBone(model, "rightfoot");
  let pivot = fittedMeshBounds.getCenter(new THREE.Vector3());
  let pivotMethod = "skinned-mesh bounds";
  if (leftFoot && rightFoot) {
    const leftPosition = leftFoot.getWorldPosition(new THREE.Vector3());
    const rightPosition = rightFoot.getWorldPosition(new THREE.Vector3());
    pivot = leftPosition.add(rightPosition).multiplyScalar(0.5);
    pivotMethod = "Mixamo feet midpoint";
  }
  const floorY = fittedMeshBounds.min.y;
  translateKikoModelInWorld(
    model,
    new THREE.Vector3(-pivot.x, -floorY, -pivot.z),
  );

  const alignedBounds = getKikoSkinnedMeshBounds(model);
  if (alignedBounds.isEmpty() || Math.abs(alignedBounds.min.y) > 0.025) {
    throw new Error(
      `Kiko konnte nicht sauber auf den Boden ausgerichtet werden (Fußhöhe: ${alignedBounds.min.y.toFixed(3)} m).`
    );
  }

  // Rebuild skin bind matrices only after the root scale and player/floor
  // translations are final. Then measure actual skinned vertices, not just
  // the un-deformed OBJ buffer that was used for initial fitting.
  rebindKikoSkinToFittedModel(model);
  let renderedBounds = getKikoDeformedMeshBounds(model);
  let renderedHeight = renderedBounds.getSize(new THREE.Vector3()).y;
  if (
    renderedBounds.isEmpty() ||
    !Number.isFinite(renderedHeight) ||
    renderedHeight < 1.0 ||
    renderedHeight > fittedHeight * 1.5
  ) {
    throw new Error(
      `Kikos tatsächlich deformiertes Mesh ist außerhalb der sichtbaren Größe (Höhe: ${renderedHeight.toFixed(3)} m).`
    );
  }
  if (Math.abs(renderedBounds.min.y) > 0.025) {
    translateKikoModelInWorld(model, new THREE.Vector3(0, -renderedBounds.min.y, 0));
    rebindKikoSkinToFittedModel(model);
    renderedBounds = getKikoDeformedMeshBounds(model);
    renderedHeight = renderedBounds.getSize(new THREE.Vector3()).y;
  }
  if (renderedBounds.isEmpty() || Math.abs(renderedBounds.min.y) > 0.025 || renderedHeight < 1.0) {
    throw new Error(
      `Kikos skinnte Figur ist nach dem Rebinding nicht sichtbar ausgerichtet (Höhe: ${renderedHeight.toFixed(3)} m, Fußhöhe: ${renderedBounds.min.y.toFixed(3)} m).`
    );
  }
  console.info("[KIKO] Rebound visible skin and measured rendered geometry", {
    renderedHeight: Number(renderedHeight.toFixed(3)),
    floorY: Number(renderedBounds.min.y.toFixed(4)),
    bindMatricesRecalculated: true,
  });
  console.info("[KIKO] Gameplay pivot and floor alignment", {
    pivotMethod,
    originalPivot: [Number(pivot.x.toFixed(3)), Number(pivot.y.toFixed(3)), Number(pivot.z.toFixed(3))],
    floorOffset: Number(floorY.toFixed(3)),
    finalFootHeight: Number(renderedBounds.min.y.toFixed(4)),
  });

  model.visible = true;
  model.updateMatrixWorld(true);
  model.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.visible = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;

    if (!mesh.geometry.hasAttribute("uv")) {
      throw new Error("Kikos originales OBJ hat keine UV-Koordinaten; Textur kann nicht dargestellt werden.");
    }
    const sourceMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const gameMaterials = sourceMaterials.map((source) => {
      const gltfMaterial = source as THREE.MeshStandardMaterial;
      // Prefer the standalone original Meshy albedo loaded by LastStop. The
      // embedded GLB map remains a fallback if the separate image is unavailable.
      const albedo = textureOverride ?? gltfMaterial.map;
      if (!albedo) {
        throw new Error(`Kikos Meshy-Textur fehlt für Material "${gltfMaterial.name || "unnamed"}".`);
      }
      albedo.colorSpace = THREE.SRGBColorSpace;
      albedo.magFilter = THREE.NearestFilter;
      albedo.minFilter = THREE.NearestFilter;
      albedo.generateMipmaps = false;
      albedo.needsUpdate = true;

      // MeshBasicMaterial deliberately does not depend on world lighting. This
      // keeps the textured player visible in dark PSX scenes and under fog.
      const material = new THREE.MeshBasicMaterial({
        map: albedo,
        color: 0xffffff,
        vertexColors: mesh.geometry.hasAttribute("color"),
        dithering: true,
        transparent: false,
        opacity: 1,
        alphaTest: 0,
        depthWrite: true,
        side: THREE.DoubleSide,
      });
      material.fog = true;
      material.toneMapped = false;
      applyPs1(material);
      return material;
    });
    mesh.material = Array.isArray(mesh.material) ? gameMaterials : gameMaterials[0];
  });

  console.info("[KIKO] Embedded OBJ texture verified", {
    texturedSkinnedMeshes: (() => {
      let count = 0;
      model.traverse((object) => {
        const mesh = object as THREE.SkinnedMesh;
        if (mesh.isSkinnedMesh && mesh.material) count += 1;
      });
      return count;
    })(),
    animations: [...mapped.keys()],
  });

  kikoTemplate = model;
  kikoClips = [...mapped.values()];
}

function makeKiko(): Actor {
  if (!kikoTemplate || kikoClips.length < 2) {
    throw new Error("Die neue Kiko-Figur muss vor dem Spielstart geladen werden.");
  }

  const body = cloneSkeleton(kikoTemplate);
  body.updateWorldMatrix(true, true);
  const rigBounds = getKikoRigBounds(body);
  const meshBounds = getKikoSkinnedMeshBounds(body);
  const rigHeight = rigBounds.getSize(new THREE.Vector3()).y;
  const meshSize = meshBounds.getSize(new THREE.Vector3());
  const meshHeight = meshSize.y;
  console.info("[KIKO] Runtime model bounds", {
    rigHeight: Number(rigHeight.toFixed(3)),
    meshHeight: Number(meshHeight.toFixed(3)),
    meshWidth: Number(meshSize.x.toFixed(3)),
    meshDepth: Number(meshSize.z.toFixed(3)),
    texture: body.getObjectByProperty("isMesh", true) !== undefined,
  });

  // Always render the imported Kiko GLB. The old proxy fallback hid a valid
  // textured model whenever Three.js measured the deformed skin bounds before
  // the first animation update; that is why the blocky placeholder appeared.
  let skinnedMeshCount = 0;
  body.visible = true;
  body.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    mesh.visible = true;
    mesh.frustumCulled = false;
    if (mesh.isSkinnedMesh) skinnedMeshCount += 1;
  });
  if (skinnedMeshCount === 0) {
    throw new Error("Kiko GLB enthält kein sichtbares SkinnedMesh. Das Spiel startet nicht mit dem alten Platzhalter.");
  }
  if (
    rigBounds.isEmpty() ||
    !Number.isFinite(rigHeight) ||
    rigHeight < 1.0 ||
    meshBounds.isEmpty() ||
    !Number.isFinite(meshHeight) ||
    meshHeight < 0.2
  ) {
    console.warn("[KIKO] Ungewöhnliche Laufzeit-Meshgrenzen; das originale GLB wird trotzdem angezeigt.", {
      rigHeight,
      meshHeight,
      skinnedMeshCount,
    });
  }

  const root = new THREE.Group();
  root.add(body);
  const mixer = new THREE.AnimationMixer(body);
  const actions: Record<string, THREE.AnimationAction> = {};
  for (const clip of kikoClips) {
    const key = kikoActionKey(clip.name);
    if (!key) continue;
    const action = mixer.clipAction(clip);
    action.enabled = true;
    action.clampWhenFinished = false;
    action.setLoop(key === "die" ? THREE.LoopOnce : THREE.LoopRepeat, key === "die" ? 1 : Infinity);
    if (key === "die") action.clampWhenFinished = true;
    actions[key] = action;
  }

  const initialName = actions.idle ? "idle" : actions.walk ? "walk" : "run";
  const initialAction = actions[initialName];
  if (initialAction) {
    initialAction.reset();
    initialAction.enabled = true;
    initialAction.paused = false;
    initialAction.setEffectiveWeight(1);
    initialAction.setEffectiveTimeScale(1);
    initialAction.play();
  }
  mixer.update(0);

  // The original OBJ was floor-aligned in bind/rest pose. The first Idle
  // sample can lift the feet slightly, so align the actual animated SkinnedMesh
  // once more after the initial action has been evaluated. The engine can then
  // place the actor root directly on its ground height without a floating gap.
  body.updateWorldMatrix(true, true);
  const idleBounds = getKikoDeformedMeshBounds(body);
  const idleFootY = idleBounds.min.y;
  const idleHeight = idleBounds.getSize(new THREE.Vector3()).y;
  // Some Mixamo idle exports contain a large initial Hips translation even
  // though the bind-pose mesh was already floor-aligned. Permit a correction
  // proportional to the measured character height, but still reject offsets
  // that are implausible for this 2.2 m character or malformed skin bounds.
  const maxIdleGroundCorrection = Math.max(0.75, meshHeight * 0.7);
  if (
    !Number.isFinite(idleFootY) ||
    idleBounds.isEmpty() ||
    !Number.isFinite(idleHeight) ||
    idleHeight < 1.0 ||
    idleHeight > Math.max(3.3, meshHeight * 1.35) ||
    Math.abs(idleFootY) > maxIdleGroundCorrection
  ) {
    throw new Error(
      `Kikos Idle-Pose hat keine gültige Fußhöhe (Unterkante: ${idleFootY.toFixed(3)} m, Höhe: ${idleHeight.toFixed(3)} m, erlaubte Korrektur: ${maxIdleGroundCorrection.toFixed(3)} m).`
    );
  }
  body.position.y -= idleFootY;
  body.updateWorldMatrix(true, true);
  const groundedIdleBounds = getKikoDeformedMeshBounds(body);
  const groundedIdleFootY = groundedIdleBounds.min.y;
  if (!Number.isFinite(groundedIdleFootY) || Math.abs(groundedIdleFootY) > 0.015) {
    throw new Error(
      `Kikos Idle-Pose konnte nicht auf Bodenhöhe ausgerichtet werden (Fußhöhe: ${groundedIdleFootY.toFixed(3)} m).`
    );
  }
  console.info("[KIKO] Animated idle feet grounded", {
    correction: Number((-idleFootY).toFixed(4)),
    finalFootY: Number(groundedIdleFootY.toFixed(4)),
  });

  const empty = () => new THREE.Group();
  return {
    root,
    body,
    arms: [empty(), empty()],
    legs: [empty(), empty()],
    teeth: empty(),
    spare: empty(),
    mixer,
    actions,
    clip: initialAction ? `${initialName}@1` : undefined,
    clipScale: 1,
  };
}

export function installMariusMesh(buffer: ArrayBuffer, image?: HTMLImageElement | null) {
  const view = new DataView(buffer);
  const unique = view.getUint32(0, true);
  const indexCount = view.getUint32(4, true);
  const pos = new Float32Array(buffer, 8, unique * 3);
  const uvOff = 8 + unique * 12;
  const uvs = new Float32Array(buffer, uvOff, unique * 2);
  const index = new Uint16Array(buffer, uvOff + unique * 8, indexCount);
  const { colors, skinIndex, skinWeight } = paint(pos);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeight, 4));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  if (image) {
    const map = new THREE.Texture(image);
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.NearestFilter;
    map.minFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.flipY = false;
    map.needsUpdate = true;
    mariusMap = map;
  } else {
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }
  geo.computeVertexNormals();
  mariusGeo = geo;
}

type Look = {
  skin: number;
  shirt: number;
  pants: number;
  hair: number;
  scale: number;
  beard?: boolean;
  cap?: boolean;
  hood?: boolean;
  tie?: boolean;
  pearl?: boolean;
  strip?: boolean;
  coat?: boolean;
  jacket?: boolean;
};

const SKIN = 0xc49a78;
const LOOKS: Record<string, Look> = {
  marius: { skin: SKIN, shirt: 0x141414, pants: 0x1a1814, hair: 0x1a120e, scale: 1, beard: true, jacket: true },
  hank: { skin: 0xb08968, shirt: 0x8c3a32, pants: 0x2a2420, hair: 0x1a120c, scale: 1.02, beard: true, cap: true },
  mira: { skin: 0xc9a07e, shirt: 0x16161c, pants: 0x121216, hair: 0x1a120e, scale: 0.86, hood: true },
  elsa: { skin: 0xd2c0ae, shirt: 0xc4b49a, pants: 0x4a4038, hair: 0xb7b1a6, scale: 0.9, pearl: true, coat: true },
  jonas: { skin: SKIN, shirt: 0x2c3344, pants: 0x232833, hair: 0x3a2a22, scale: 1, tie: true },
  idris: { skin: 0x8d5a3c, shirt: 0x3a342c, pants: 0x241e18, hair: 0x1a120c, scale: 1.04, strip: true },
  leah: { skin: 0xd0b090, shirt: 0x4a5340, pants: 0x2a2e28, hair: 0x6a3c28, scale: 0.98 },
  pavel: { skin: 0xddd0c4, shirt: 0x14161c, pants: 0x101218, hair: 0x111111, scale: 1.08, coat: true },
};

function add(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
  ghost: boolean,
) {
  const mesh = new THREE.Mesh(box(w, h, d), ps1(color, ghost));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function limb(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
  ghost: boolean,
) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  const mesh = new THREE.Mesh(box(w, h, d), ps1(color, ghost));
  mesh.position.y = -h / 2;
  pivot.add(mesh);
  parent.add(pivot);
  return pivot;
}

export function makeActor(id: string, ghost = false): Actor {
  if (id === "kiko" && !ghost) return makeKiko();
  if (id === "marius" && clipPack && !ghost) return makeMixamo();
  if (id === "marius" && mariusGeo && !ghost) {
    const root = new THREE.Group();
    const body = new THREE.Group();
    const mesh = new THREE.SkinnedMesh(mariusGeo, mariusMap ? ps1Skin(mariusMap) : ps1Verts());
    mesh.rotation.y = 0;
    mesh.frustumCulled = false;
    const bones = buildBones();
    mesh.add(bones[0]);
    const skeleton = new THREE.Skeleton(bones);
    body.add(mesh);
    root.add(body);
    root.updateMatrixWorld(true);
    mesh.bind(skeleton);
    const rig: MariusRig = {
      hips: bones[0],
      chest: bones[2],
      armL: bones[6],
      elbowL: bones[7],
      armR: bones[10],
      elbowR: bones[11],
      thighL: bones[14],
      kneeL: bones[15],
      thighR: bones[18],
      kneeR: bones[19],
    };
    rig.armL.rotation.z = 1.15;
    rig.armR.rotation.z = -1.15;
    rig.elbowL.rotation.z = 0.35;
    rig.elbowR.rotation.z = -0.35;
    const idle = () => new THREE.Group();
    const teeth = new THREE.Group();
    const spare = new THREE.Group();
    return { root, arms: [idle(), idle()], legs: [idle(), idle()], teeth, spare, body, rig };
  }
  const look = LOOKS[id] ?? LOOKS.hank;
  const root = new THREE.Group();
  root.scale.setScalar(look.scale);

  const legL = limb(root, 0.16, 0.78, 0.16, look.pants, -0.12, 0.78, 0, ghost);
  const legR = limb(root, 0.16, 0.78, 0.16, look.pants, 0.12, 0.78, 0, ghost);
  add(legL, 0.18, 0.08, 0.26, 0x111111, 0, -0.78, 0.04, ghost);
  add(legR, 0.18, 0.08, 0.26, 0x111111, 0, -0.78, 0.04, ghost);

  add(root, 0.46, 0.5, 0.26, look.shirt, 0, 1.16, 0, ghost);
  if (look.jacket) {
    add(root, 0.56, 0.46, 0.32, 0xd9d4c8, 0, 1.2, 0, ghost);
    add(root, 0.58, 0.06, 0.34, 0x1a1816, 0, 1.28, 0, ghost);
    add(root, 0.58, 0.06, 0.34, 0x1a1816, 0, 1.1, 0, ghost);
    add(root, 0.08, 0.46, 0.34, 0x1a1816, 0, 1.2, 0, ghost);
  }
  if (look.coat) add(root, 0.54, 0.7, 0.3, look.shirt, 0, 1.05, 0, ghost);
  if (look.tie) add(root, 0.06, 0.28, 0.04, 0xe2a23a, 0, 1.16, 0.15, ghost);
  if (look.strip) add(root, 0.5, 0.06, 0.04, 0xe2a23a, 0, 1.22, 0.15, ghost);

  const armL = limb(root, 0.12, 0.5, 0.12, look.jacket ? 0xd9d4c8 : look.shirt, -0.34, 1.38, 0, ghost);
  const armR = limb(root, 0.12, 0.5, 0.12, look.jacket ? 0xd9d4c8 : look.shirt, 0.34, 1.38, 0, ghost);
  add(armL, 0.1, 0.1, 0.1, look.skin, 0, -0.52, 0, ghost);
  add(armR, 0.1, 0.1, 0.1, look.skin, 0, -0.52, 0, ghost);

  const spare = limb(root, 0.1, 0.46, 0.1, look.shirt, 0.48, 1.3, -0.08, ghost);
  spare.visible = false;

  add(root, 0.32, 0.32, 0.3, look.skin, 0, 1.58, 0, ghost);
  add(root, 0.34, 0.16, 0.32, look.hair, 0, 1.74, 0, ghost);
  if (!look.hood && !look.cap) add(root, 0.34, 0.2, 0.12, look.hair, 0, 1.62, -0.12, ghost);
  if (look.hood) add(root, 0.4, 0.28, 0.36, look.shirt, 0, 1.66, 0, ghost);
  if (look.cap) {
    add(root, 0.36, 0.1, 0.36, 0x1a120c, 0, 1.78, 0, ghost);
    add(root, 0.28, 0.04, 0.16, 0x1a120c, 0, 1.74, 0.22, ghost);
  }
  if (look.beard) add(root, 0.28, 0.16, 0.12, 0x2a211c, 0, 1.46, 0.12, ghost);
  if (look.pearl) add(root, 0.05, 0.05, 0.05, 0xf3ead8, 0.16, 1.52, 0.14, ghost);

  add(root, 0.05, 0.04, 0.04, 0x1a120c, -0.08, 1.62, 0.14, ghost);
  add(root, 0.05, 0.04, 0.04, 0x1a120c, 0.08, 1.62, 0.14, ghost);
  if (id === "marius") {
    add(root, 0.12, 0.02, 0.02, 0xc6a15a, -0.08, 1.62, 0.16, ghost);
    add(root, 0.12, 0.02, 0.02, 0xc6a15a, 0.08, 1.62, 0.16, ghost);
    add(root, 0.08, 0.02, 0.02, 0xc6a15a, 0, 1.63, 0.16, ghost);
  }

  const teeth = new THREE.Group();
  teeth.visible = false;
  add(teeth, 0.16, 0.04, 0.04, 0xf3ead8, 0, 1.5, 0.18, ghost);
  add(teeth, 0.12, 0.035, 0.04, 0xf3ead8, 0, 1.45, 0.2, ghost);
  add(teeth, 0.08, 0.03, 0.03, 0xe8e0d4, 0, 1.41, 0.2, ghost);
  root.add(teeth);

  return { root, arms: [armL, armR], legs: [legL, legR], teeth, spare };
}

const WALK = [
  { tl: -0.17, kl: 0.55, tr: 0.04, kr: 0.08, al: 0.12, ar: -0.06, el: 0.08, er: 0.02, hy: 0.04, cy: 0.01, bob: 0.02 },
  { tl: -0.31, kl: 0.12, tr: 0.34, kr: 0.03, al: -0.12, ar: 0.18, el: 0.04, er: 0.16, hy: -0.02, cy: 0.04, bob: 0.016 },
  { tl: -0.4, kl: 0.08, tr: 0.48, kr: 0.14, al: -0.26, ar: 0.3, el: 0.08, er: 0.18, hy: -0.06, cy: 0.06, bob: -0.02 },
  { tl: -0.28, kl: 0.25, tr: 0.34, kr: 0.36, al: -0.26, ar: 0.08, el: 0.12, er: 0.28, hy: -0.04, cy: 0.05, bob: -0.016 },
  { tl: 0.13, kl: 0.06, tr: -0.12, kr: 0.42, al: -0.03, ar: -0.02, el: 0.06, er: 0.04, hy: 0.02, cy: 0, bob: 0.028 },
  { tl: 0.38, kl: 0, tr: -0.32, kr: 0, al: 0.11, ar: -0.14, el: 0.28, er: 0, hy: 0.08, cy: -0.03, bob: 0.008 },
  { tl: 0.5, kl: 0.12, tr: -0.45, kr: 0.1, al: 0.18, ar: -0.28, el: 0.32, er: 0.04, hy: 0.12, cy: -0.05, bob: -0.03 },
  { tl: 0.12, kl: 0.58, tr: -0.26, kr: 0.18, al: 0.22, ar: -0.24, el: 0.14, er: 0.06, hy: 0.09, cy: -0.02, bob: -0.006 },
];

function walkFrame(phase: number) {
  const u = ((phase % 1) + 1) % 1;
  const f = u * WALK.length;
  const i = Math.floor(f) % WALK.length;
  const j = (i + 1) % WALK.length;
  const t = f - Math.floor(f);
  const a = WALK[i];
  const b = WALK[j];
  const o: Record<string, number> = {};
  for (const key of Object.keys(a) as Array<keyof typeof a>) o[key] = a[key] + (b[key] - a[key]) * t;
  return o as typeof a;
}

export type Gait = "idle" | "sneak" | "walk" | "back" | "run" | "hurt" | "shove" | "die";

export function gaitPose(actor: Actor, gait: Gait, phase: number) {
  const rig = actor.rig;
  if (!rig) return;
  if (gait === "shove") {
    const t = Math.min(1, Math.max(0, phase));
    const wind = t < 0.2 ? t / 0.2 : 0;
    const thrust = t < 0.2 ? 0 : t < 0.45 ? (t - 0.2) / 0.25 : Math.max(0, 1 - (t - 0.45) / 0.4);
    rig.armL.rotation.set(0, 0.32 * thrust, 1.05);
    rig.armR.rotation.set(0, -0.32 * thrust, -1.05);
    rig.elbowL.rotation.set(0, 0, 0.15);
    rig.elbowR.rotation.set(0, 0, -0.15);
    rig.thighL.rotation.set(0.18 * thrust, 0, 0);
    rig.thighR.rotation.set(-0.08 * thrust, 0, 0);
    rig.kneeL.rotation.set(0, 0, 0);
    rig.kneeR.rotation.set(0.22 * thrust, 0, 0);
    rig.hips.rotation.set(0, 0, 0);
    rig.chest.rotation.set(0.08 * thrust, 0, 0);
    if (actor.body) actor.body.position.y = 0;
    return;
  }
  if (gait === "idle") {
    rig.armL.rotation.set(0, 0, 1.08);
    rig.armR.rotation.set(0, 0, -1.08);
    rig.elbowL.rotation.set(0, 0, 0);
    rig.elbowR.rotation.set(0, 0, 0);
    rig.thighL.rotation.set(0, 0, 0);
    rig.thighR.rotation.set(0, 0, 0);
    rig.kneeL.rotation.set(0, 0, 0);
    rig.kneeR.rotation.set(0, 0, 0);
    rig.hips.rotation.set(0, 0, 0);
    rig.chest.rotation.set(0, 0, 0);
    if (actor.body) actor.body.position.y = 0;
    return;
  }
  const pose = walkFrame(phase);
  const amp = gait === "run" ? 1.12 : gait === "sneak" ? 0.4 : 1;
  const crouch = gait === "sneak" ? 0.12 : 0;
  rig.armL.rotation.set(0, pose.al * amp, 1.08);
  rig.armR.rotation.set(0, pose.ar * amp, -1.08);
  rig.elbowL.rotation.set(0, pose.el * amp, 0);
  rig.elbowR.rotation.set(0, -pose.er * amp, 0);
  rig.thighL.rotation.set(pose.tl * amp + crouch, 0, 0);
  rig.thighR.rotation.set(pose.tr * amp + crouch, 0, 0);
  rig.kneeL.rotation.set(pose.kl * amp + crouch, 0, 0);
  rig.kneeR.rotation.set(pose.kr * amp + crouch, 0, 0);
  rig.hips.rotation.set(0, pose.hy * amp, 0);
  rig.chest.rotation.set(gait === "run" ? 0.08 : gait === "sneak" ? 0.12 : 0.02, pose.cy * amp, 0);
  if (actor.body) actor.body.position.y = (gait === "sneak" ? -0.05 : 0) + pose.bob * amp;
}

export function swing(actor: Actor, amount: number) {
  if (actor.rig) {
    gaitPose(actor, Math.abs(amount) > 0.05 ? "walk" : "idle", amount > 0 ? 0.12 : 0.62);
    return;
  }
  actor.arms[0].rotation.x = amount;
  actor.arms[1].rotation.x = -amount;
  actor.legs[0].rotation.x = -amount * 0.75;
  actor.legs[1].rotation.x = amount * 0.75;
  if (actor.body) {
    actor.body.position.y = Math.abs(amount) * 0.06;
    actor.body.rotation.z = amount * 0.08;
  }
}
