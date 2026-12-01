import * as THREE from "three";

export type EnemyTargetGait = "idle" | "walk" | "run" | "sneak";

export type EnemyPerceptionInput = {
  observer: THREE.Vector3;
  observerYaw: number;
  observerEyeHeight?: number;
  target: THREE.Vector3;
  targetEyeHeight?: number;
  targetYaw: number;
  targetGait: EnemyTargetGait;
  targetSpeed?: number;
  flashlightIntensity?: number;
  sightRange: number;
  occluders: THREE.Object3D[];
};

export type EnemyPerceptionResult = {
  visible: boolean;
  heard: boolean;
  detected: boolean;
  distance: number;
  confidence: number;
  memoryAge: number;
  lastKnown: { x: number; z: number } | null;
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Vision-cone, geometry raycast, gait-based hearing and last-known-position memory. */
export class EnemyPerception {
  private raycaster = new THREE.Raycaster();
  private origin = new THREE.Vector3();
  private targetPoint = new THREE.Vector3();
  private direction = new THREE.Vector3();
  private sampleIn = 0;
  private visible = false;
  private heard = false;
  private confidence = 0;
  private memoryAge = Number.POSITIVE_INFINITY;
  private lastKnown: { x: number; z: number } | null = null;
  private readonly sampleInterval = 0.16;
  private readonly memoryDuration = 7.5;

  update(dt: number, input: EnemyPerceptionInput): EnemyPerceptionResult {
    this.sampleIn -= Math.max(0, dt);
    this.memoryAge += Math.max(0, dt);

    if (this.sampleIn <= 0) {
      this.sampleIn = this.sampleInterval;
      const dx = input.target.x - input.observer.x;
      const dz = input.target.z - input.observer.z;
      const distance = Math.hypot(dx, dz);
      const safeDistance = Math.max(0.001, distance);
      const forwardX = Math.sin(input.observerYaw);
      const forwardZ = Math.cos(input.observerYaw);
      const forwardDot = (dx * forwardX + dz * forwardZ) / safeDistance;

      const flashlight = clamp01((input.flashlightIntensity ?? 0) / 8);
      const playerFacesEnemy =
        (-dx * Math.sin(input.targetYaw) - dz * Math.cos(input.targetYaw)) / safeDistance > 0.62;
      const visibleRange = Math.min(input.sightRange, 15.5 + (playerFacesEnemy ? flashlight * 4 : 0));
      const inCone = forwardDot > Math.cos((92 * Math.PI) / 360);
      let clearLine = false;

      if (distance <= visibleRange && inCone) {
        this.origin.set(
          input.observer.x,
          input.observer.y + (input.observerEyeHeight ?? 1.42),
          input.observer.z,
        );
        this.targetPoint.set(
          input.target.x,
          input.target.y + (input.targetEyeHeight ?? 1.2),
          input.target.z,
        );
        this.direction.copy(this.targetPoint).sub(this.origin);
        const rayLength = this.direction.length();
        if (rayLength > 0.01) {
          this.direction.multiplyScalar(1 / rayLength);
          this.raycaster.near = 0.08;
          this.raycaster.far = Math.max(0.08, rayLength - 0.32);
          this.raycaster.set(this.origin, this.direction);
          const hits = input.occluders.length
            ? this.raycaster.intersectObjects(input.occluders, false)
            : [];
          clearLine = hits.length === 0 || hits[0].distance >= rayLength - 0.36;
        }
      }

      const speed = input.targetSpeed ?? 0;
      const noiseRange =
        input.targetGait === "run" ? 18 :
        input.targetGait === "walk" ? 8.5 :
        input.targetGait === "sneak" ? 2.4 :
        speed > 0.4 ? 4.2 : 0;

      this.visible = clearLine;
      this.heard = distance <= noiseRange && noiseRange > 0;
      if (this.visible || this.heard) {
        this.lastKnown = { x: input.target.x, z: input.target.z };
        this.memoryAge = 0;
        this.confidence = this.visible ? 1 : Math.max(this.confidence, 0.68);
      }
    }

    if (!this.visible && !this.heard) {
      this.confidence = Math.max(0, this.confidence - dt / this.memoryDuration);
      if (this.memoryAge > this.memoryDuration) this.lastKnown = null;
    }

    const dx = input.target.x - input.observer.x;
    const dz = input.target.z - input.observer.z;
    return {
      visible: this.visible,
      heard: this.heard,
      detected: this.visible || this.heard,
      distance: Math.hypot(dx, dz),
      confidence: this.confidence,
      memoryAge: this.memoryAge,
      lastKnown: this.lastKnown ? { ...this.lastKnown } : null,
    };
  }

  reset() {
    this.sampleIn = 0;
    this.visible = false;
    this.heard = false;
    this.confidence = 0;
    this.memoryAge = Number.POSITIVE_INFINITY;
    this.lastKnown = null;
  }
}

export type EnemyBrainState = "stalk" | "investigate" | "hunt" | "search";

export type EnemyBrainOutput = {
  state: EnemyBrainState;
  goal: { x: number; z: number } | null;
  speed: number;
  canAttack: boolean;
};

/** Separates decision-making from movement: the caller keeps its collision solver. */
export class EnemyBrain {
  private state: EnemyBrainState = "stalk";
  private searchElapsed = 0;
  private searchOrigin: { x: number; z: number } | null = null;

  update(
    dt: number,
    perception: EnemyPerceptionResult,
    enemy: { x: number; z: number },
    player: { x: number; z: number },
  ): EnemyBrainOutput {
    if (perception.visible) {
      this.state = "hunt";
      this.searchElapsed = 0;
      this.searchOrigin = perception.lastKnown;
    } else if (perception.heard) {
      this.state = "investigate";
      this.searchElapsed = 0;
      this.searchOrigin = perception.lastKnown;
    } else if (this.state === "hunt") {
      this.state = perception.lastKnown ? "investigate" : "stalk";
      this.searchOrigin = perception.lastKnown;
    }

    if (this.state === "investigate" && this.searchOrigin) {
      const remaining = Math.hypot(this.searchOrigin.x - enemy.x, this.searchOrigin.z - enemy.z);
      if (remaining < 1.45 || perception.memoryAge > 4.2) {
        this.state = "search";
        this.searchElapsed = 0;
      }
    }

    if (this.state === "search") {
      this.searchElapsed += Math.max(0, dt);
      if (perception.detected) {
        this.state = perception.visible ? "hunt" : "investigate";
      } else if (this.searchElapsed > 4.8 || !perception.lastKnown) {
        this.state = "stalk";
        this.searchOrigin = null;
      }
    }

    if (this.state === "hunt") {
      const distance = Math.hypot(player.x - enemy.x, player.z - enemy.z);
      return {
        state: this.state,
        goal: { x: player.x, z: player.z },
        speed: distance < 8 ? 2.35 : 1.45,
        canAttack: perception.visible && distance < 1.45,
      };
    }

    if (this.state === "investigate" && (perception.lastKnown || this.searchOrigin)) {
      const goal = perception.lastKnown ?? this.searchOrigin!;
      return { state: this.state, goal: { ...goal }, speed: 1.25, canAttack: false };
    }

    if (this.state === "search" && (perception.lastKnown || this.searchOrigin)) {
      const origin = perception.lastKnown ?? this.searchOrigin!;
      const angle = this.searchElapsed * 1.65;
      const radius = 0.9 + Math.min(1.7, this.searchElapsed * 0.28);
      return {
        state: this.state,
        goal: { x: origin.x + Math.sin(angle) * radius, z: origin.z + Math.cos(angle) * radius },
        speed: 0.7,
        canAttack: false,
      };
    }

    return { state: "stalk", goal: null, speed: 0, canAttack: false };
  }

  reset() {
    this.state = "stalk";
    this.searchElapsed = 0;
    this.searchOrigin = null;
  }

  get currentState() {
    return this.state;
  }
}
