const DPR_STEPS = [0.6, 0.72, 0.85, 1.0, 1.25, 1.5, 2.0] as const;
/** Lower quality helps when frames take longer than this [ms]. */
const SLOW_FRAME_MS = 22;
/**
 * Shorter frames leave room for higher quality [ms]. A 60 Hz display never gets
 * under 16.7 ms, however fast the GPU is.
 */
const SMOOTH_FRAME_MS = 17.5;
/** A single hiccup must not look like a slow GPU [ms]. */
const LONGEST_COUNTED_MS = 50;
const LOWER_DELAY_MS = 1000;
const RAISE_DELAY_MS = 4000;
/** After a raise that was too much, the next one waits this many times longer. */
const RAISE_DELAY_GROWTH = 10;
/** A raise that has not made the game slow for this long, about a lap, is fine. */
const TRIAL_MS = 30_000;
const WARMUP_MS = 1500;

interface Quality {
  /** Pixel ratio of the canvas. */
  dpr: number;
  /** 0 = shadows every frame, 1 = every 2nd frame, 2 = off. */
  tier: 0 | 1 | 2;
}

/** Trades sharpness and shadows for a smooth game, and gets them back. */
export class AdaptiveQuality implements Quality {
  dpr: number;
  tier: Quality['tier'];
  /** Average length of the last frames [ms]. */
  frameMs = 16.67;

  private maxDpr: number;
  private readonly isSoftwareGpu: boolean;
  private lastChangeMs = 0;
  private warmupUntilMs = 0;
  private raiseDelayMs = RAISE_DELAY_MS;
  /** What to go back to if the last raise turns out to be too much. */
  private beforeRaise: Quality | null = null;

  constructor(maxDpr: number, isSoftwareGpu: boolean) {
    this.maxDpr = maxDpr;
    this.isSoftwareGpu = isSoftwareGpu;
    this.dpr = isSoftwareGpu ? Math.min(maxDpr, 0.7) : maxDpr;
    this.tier = isSoftwareGpu ? 2 : 0;
  }

  get hasShadows(): boolean {
    return this.tier < 2;
  }

  /** The first frames after loading or after a break say nothing about the GPU. */
  warmUp(nowMs: number): void {
    this.warmupUntilMs = nowMs + WARMUP_MS;
  }

  /** Full quality follows the window to a sharper monitor, a lowered DPR stays. */
  setMaxDpr(maxDpr: number): void {
    if (maxDpr === this.maxDpr) return;
    const isFull =
      this.tier === 0 && !this.isSoftwareGpu && this.dpr === this.maxDpr;
    this.dpr = isFull ? maxDpr : Math.min(this.dpr, maxDpr);
    this.maxDpr = maxDpr;
    this.beforeRaise = null;
  }

  /** Takes in the length of another frame; true if the quality has changed. */
  addFrame(frameMs: number, nowMs: number): boolean {
    if (frameMs <= 0 || frameMs >= 200) return false;
    this.frameMs =
      this.frameMs * 0.92 + Math.min(frameMs, LONGEST_COUNTED_MS) * 0.08;
    if (nowMs < this.warmupUntilMs) return false;

    const { dpr, tier } = this;
    const unchangedMs = nowMs - this.lastChangeMs;
    if (this.beforeRaise && unchangedMs >= TRIAL_MS) {
      this.beforeRaise = null;
      this.raiseDelayMs = RAISE_DELAY_MS;
    }
    if (this.frameMs > SLOW_FRAME_MS) {
      if (unchangedMs >= LOWER_DELAY_MS) this.lower();
    } else if (
      this.frameMs < SMOOTH_FRAME_MS &&
      unchangedMs >= this.raiseDelayMs &&
      !this.isSoftwareGpu
    ) {
      this.raise();
    }

    if (this.dpr === dpr && this.tier === tier) return false;
    this.lastChangeMs = nowMs;
    return true;
  }

  private lower(): void {
    if (this.beforeRaise) {
      this.dpr = this.beforeRaise.dpr;
      this.tier = this.beforeRaise.tier;
      this.beforeRaise = null;
      this.raiseDelayMs *= RAISE_DELAY_GROWTH;
      return;
    }
    if (this.dpr > 1.01) this.soften(1);
    // A blurry picture is worse than one with simpler shadows
    else if (this.tier === 0) this.tier = 1;
    else if (this.dpr > 0.86) this.soften(0.85);
    else if (this.tier < 2 && this.frameMs > 26) this.tier = 2;
    else if (this.dpr > 0.73) this.soften(0.72);
    else if (this.dpr > 0.61 && this.frameMs > 28) this.soften(0.6);
  }

  private raise(): void {
    const { dpr, tier, maxDpr } = this;
    if (dpr < Math.min(0.85, maxDpr) - 0.01) this.sharpen(0.85);
    else if (tier === 2) this.tier = 1;
    else if (dpr < Math.min(1, maxDpr) - 0.01) this.sharpen(1);
    else if (tier === 1) this.tier = 0;
    else if (dpr < maxDpr - 0.01) this.sharpen(maxDpr);
    else return;
    this.beforeRaise = { dpr, tier };
  }

  private soften(min: number): void {
    const lower = DPR_STEPS.filter((step) => step < this.dpr - 0.01);
    this.dpr = Math.max(min, ...lower);
  }

  private sharpen(max: number): void {
    const higher = DPR_STEPS.filter((step) => step > this.dpr + 0.01);
    this.dpr = Math.min(max, this.maxDpr, ...higher);
  }
}
