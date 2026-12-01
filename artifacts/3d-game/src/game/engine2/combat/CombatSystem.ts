export type CombatWindow = {
  id: string;
  startup: number;
  active: number;
  recovery: number;
  cooldown: number;
};

export type CombatWindowState = "idle" | "startup" | "active" | "recovery";

/** Animation-independent attack windows and contact cooldowns. */
export class CombatSystem {
  private window: CombatWindow | null = null;
  private startedAt = 0;
  private lastContactAt = Number.NEGATIVE_INFINITY;

  begin(window: CombatWindow, now: number) {
    if (this.window && this.stateAt(now) !== "idle") return false;
    this.window = { ...window };
    this.startedAt = now;
    return true;
  }

  getState(now: number): CombatWindowState {
    return this.stateAt(now);
  }

  canResolveContact(now: number) {
    if (!this.window || this.stateAt(now) !== "active") return false;
    if (now - this.lastContactAt < Math.max(0, this.window.cooldown)) return false;
    this.lastContactAt = now;
    return true;
  }

  finish(now: number) {
    if (!this.window) return true;
    const total = this.window.startup + this.window.active + this.window.recovery;
    if (now - this.startedAt < total) return false;
    this.window = null;
    return true;
  }

  reset() {
    this.window = null;
    this.startedAt = 0;
    this.lastContactAt = Number.NEGATIVE_INFINITY;
  }

  private stateAt(now: number): CombatWindowState {
    if (!this.window) return "idle";
    const elapsed = now - this.startedAt;
    if (elapsed < this.window.startup) return "startup";
    if (elapsed < this.window.startup + this.window.active) return "active";
    if (elapsed < this.window.startup + this.window.active + this.window.recovery) return "recovery";
    return "idle";
  }
}
