import * as THREE from "three";

export type EnvironmentProfileId =
  | "katzenelnbogen"
  | "station"
  | "dense-street"
  | "open-camp"
  | "dark-interior"
  | "follow-light"
  | "death"
  | "dawn";

export type EnvironmentProfile = {
  id: EnvironmentProfileId;
  fogNear: number;
  fogFar: number;
  fogColor: number;
  ambientColor: number;
  ambientIntensity: number;
  keyColor: number;
  keyIntensity: number;
  followLight?: boolean;
};

export type EnvironmentUpdate = {
  visibilityLimit: number;
  flashlightIntensity?: number;
};

export const ENVIRONMENT_PROFILES: Record<EnvironmentProfileId, EnvironmentProfile> = {
  katzenelnbogen: {
    id: "katzenelnbogen", fogNear: 4.2, fogFar: 34, fogColor: 0x9aa3ae,
    ambientColor: 0x89919c, ambientIntensity: 0.54, keyColor: 0xc5cbd0, keyIntensity: 0.62,
  },
  station: {
    id: "station", fogNear: 3.5, fogFar: 23, fogColor: 0x9da2ac,
    ambientColor: 0x716d79, ambientIntensity: 0.34, keyColor: 0xc1b4ac, keyIntensity: 0.48,
  },
  "dense-street": {
    id: "dense-street", fogNear: 2.8, fogFar: 14, fogColor: 0x625e6b,
    ambientColor: 0x585360, ambientIntensity: 0.24, keyColor: 0x8a8290, keyIntensity: 0.22,
  },
  "open-camp": {
    id: "open-camp", fogNear: 7, fogFar: 38, fogColor: 0x8e969e,
    ambientColor: 0x82858b, ambientIntensity: 0.58, keyColor: 0xc2bdb3, keyIntensity: 0.72,
  },
  "dark-interior": {
    id: "dark-interior", fogNear: 1.8, fogFar: 9.3, fogColor: 0x17151e,
    ambientColor: 0x24212c, ambientIntensity: 0.11, keyColor: 0x454052, keyIntensity: 0.08,
  },
  "follow-light": {
    id: "follow-light", fogNear: 2.4, fogFar: 13.5, fogColor: 0x443d50,
    ambientColor: 0x4e4656, ambientIntensity: 0.17, keyColor: 0x686078,
    keyIntensity: 0.14, followLight: true,
  },
  death: {
    id: "death", fogNear: 0.8, fogFar: 10, fogColor: 0x140608,
    ambientColor: 0x1c090d, ambientIntensity: 0.12, keyColor: 0x3c1419, keyIntensity: 0.08,
  },
  dawn: {
    id: "dawn", fogNear: 5, fogFar: 30, fogColor: 0x1a1c22,
    ambientColor: 0x58545d, ambientIntensity: 0.42, keyColor: 0x9b8580, keyIntensity: 0.4,
  },
};

type MutableProfile = {
  fogNear: number;
  fogFar: number;
  fogColor: THREE.Color;
  ambientColor: THREE.Color;
  ambientIntensity: number;
  keyColor: THREE.Color;
  keyIntensity: number;
  followLight: boolean;
};

const color = (hex: number) => new THREE.Color(hex);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smoothstep = (v: number) => v * v * (3 - 2 * v);

function materialize(profile: EnvironmentProfile): MutableProfile {
  return {
    fogNear: profile.fogNear,
    fogFar: profile.fogFar,
    fogColor: color(profile.fogColor),
    ambientColor: color(profile.ambientColor),
    ambientIntensity: profile.ambientIntensity,
    keyColor: color(profile.keyColor),
    keyIntensity: profile.keyIntensity,
    followLight: Boolean(profile.followLight),
  };
}

function blend(from: MutableProfile, to: MutableProfile, t: number): MutableProfile {
  return {
    fogNear: THREE.MathUtils.lerp(from.fogNear, to.fogNear, t),
    fogFar: THREE.MathUtils.lerp(from.fogFar, to.fogFar, t),
    fogColor: from.fogColor.clone().lerp(to.fogColor, t),
    ambientColor: from.ambientColor.clone().lerp(to.ambientColor, t),
    ambientIntensity: THREE.MathUtils.lerp(from.ambientIntensity, to.ambientIntensity, t),
    keyColor: from.keyColor.clone().lerp(to.keyColor, t),
    keyIntensity: THREE.MathUtils.lerp(from.keyIntensity, to.keyIntensity, t),
    followLight: t < 0.5 ? from.followLight : to.followLight,
  };
}

/** Map-specific fog/light presets with eased, frame-rate-independent transitions. */
export class EnvironmentController {
  private current: MutableProfile;
  private from: MutableProfile;
  private target: MutableProfile;
  private elapsed = 0;
  private duration = 0;
  private profileId: EnvironmentProfileId;

  constructor(
    private readonly fog: THREE.Fog,
    private readonly ambient: THREE.AmbientLight,
    private readonly keyLight: THREE.DirectionalLight,
    initial: EnvironmentProfileId,
  ) {
    this.profileId = initial;
    this.current = materialize(ENVIRONMENT_PROFILES[initial]);
    this.from = materialize(ENVIRONMENT_PROFILES[initial]);
    this.target = materialize(ENVIRONMENT_PROFILES[initial]);
    this.apply(this.current, 100);
  }

  get activeProfile(): EnvironmentProfileId {
    return this.profileId;
  }

  setProfile(id: EnvironmentProfileId, seconds = 2.0) {
    if (id === this.profileId) return;
    this.profileId = id;
    this.from = {
      ...this.current,
      fogColor: this.current.fogColor.clone(),
      ambientColor: this.current.ambientColor.clone(),
      keyColor: this.current.keyColor.clone(),
    };
    this.target = materialize(ENVIRONMENT_PROFILES[id]);
    this.elapsed = 0;
    this.duration = Math.max(0, seconds);
    if (this.duration === 0) this.current = this.target;
  }

  update(dt: number, options: EnvironmentUpdate) {
    if (this.duration > 0) {
      this.elapsed = Math.min(this.duration, this.elapsed + Math.max(0, dt));
      const t = smoothstep(this.elapsed / this.duration);
      this.current = blend(this.from, this.target, t);
      if (this.elapsed >= this.duration) {
        this.current = this.target;
        this.duration = 0;
      }
    }

    const visibilityLimit = Math.max(10, options.visibilityLimit);
    const baseFar = Math.min(this.current.fogFar, visibilityLimit - 2);
    const light = clamp01((options.flashlightIntensity ?? 0) / 8);
    // Web approximation of FollowLight: the flashlight gently alters fog reach.
    const lightReach = this.current.followLight ? light * 2.6 : 0;
    const far = Math.max(this.current.fogNear + 4, Math.min(visibilityLimit - 1, baseFar + lightReach));

    this.fog.near = Math.min(this.current.fogNear, far - 3);
    this.fog.far = far;
    this.fog.color.copy(this.current.fogColor);
    this.ambient.color.copy(this.current.ambientColor);
    this.ambient.intensity = this.current.ambientIntensity;
    this.keyLight.color.copy(this.current.keyColor);
    this.keyLight.intensity = this.current.keyIntensity;
  }

  getVisionRange(fallback = 18) {
    const range = this.fog.far;
    return Number.isFinite(range) ? Math.max(6, Math.min(fallback, range + 2)) : fallback;
  }

  private apply(profile: MutableProfile, visibilityLimit: number) {
    this.current = profile;
    this.fog.near = profile.fogNear;
    this.fog.far = Math.min(profile.fogFar, visibilityLimit - 1);
    this.fog.color.copy(profile.fogColor);
    this.ambient.color.copy(profile.ambientColor);
    this.ambient.intensity = profile.ambientIntensity;
    this.keyLight.color.copy(profile.keyColor);
    this.keyLight.intensity = profile.keyIntensity;
  }
}
