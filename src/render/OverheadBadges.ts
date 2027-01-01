import * as THREE from 'three';
import type { ItemKind, WorldSnapshot } from '../sim/types';
import type { CarVisualRig } from './CarVisualRig';

const BADGE_WIDTH = 256;
const BADGE_HEIGHT = 116;
const BADGE_HEIGHT_NAMED = 154;
const HUMAN_WORLD_WIDTH = 2.65;
const BOT_WORLD_WIDTH = 2.15;
const ABOVE_CAR = 0.9;
const FADE_NEAR_START = 3.5;
const FADE_NEAR_END = 5.0;
const FADE_FAR_START = 50;
const FADE_FAR_END = 78;

export interface BadgeRacerLabel {
  readonly name: string;
  readonly isHuman: boolean;
  readonly isLocal: boolean;
}

const ITEM_LABELS: Readonly<Record<ItemKind, string>> = {
  bomb: 'Bomba',
  'homing-marble': 'Magnetka',
  lego: 'Kostka',
  'spring-boost': 'Turbo',
  'magnet-wrench': 'Šroubovák',
  shield: 'Štít',
  peashooter: 'Kuličkovka',
  hammer: 'Kladívko',
  'spinning-top': 'Káča',
  'bubble-blower': 'Bublifuk',
  glue: 'Lepidlo',
};

interface BadgeSlot {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D | null;
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.SpriteMaterial;
  readonly sprite: THREE.Sprite;
  readonly baseWidth: number;
  readonly baseHeight: number;
  readonly canvasHeight: number;
  readonly borderColor: string;
  readonly racerLabel: BadgeRacerLabel | null;
  lastHp: number;
  lastMaxHp: number;
  lastItem: ItemKind | null;
  lastCharges: number;
  itemPop: number;
  baseVisible: boolean;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawHeartIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#f43f5e';
  ctx.beginPath();
  ctx.moveTo(0, size * 0.42);
  ctx.bezierCurveTo(
    -size * 0.58,
    size * 0.05,
    -size * 0.58,
    -size * 0.42,
    0,
    -size * 0.14,
  );
  ctx.bezierCurveTo(
    size * 0.58,
    -size * 0.42,
    size * 0.58,
    size * 0.05,
    0,
    size * 0.42,
  );
  ctx.fill();
  ctx.restore();
}

function drawItemIcon(
  ctx: CanvasRenderingContext2D,
  item: ItemKind,
  cx: number,
  cy: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (item === 'bomb') {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(-1, 3, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-5, -10, 8, 5);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.quadraticCurveTo(6, -15, 11, -12);
    ctx.stroke();
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.arc(12, -12, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(12, -12, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.beginPath();
    ctx.arc(-5, -1, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (item === 'homing-marble') {
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(16, 0);
    ctx.moveTo(0, -16);
    ctx.lineTo(0, 16);
    ctx.stroke();
  } else if (item === 'lego') {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-10, -13, 7, 6);
    ctx.fillRect(3, -13, 7, 6);
    ctx.fillStyle = '#ef4444';
    roundedRectPath(ctx, -15, -8, 30, 20, 4);
    ctx.fill();
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (item === 'spring-boost') {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(4, -16);
    ctx.lineTo(-10, 2);
    ctx.lineTo(0, 2);
    ctx.lineTo(-5, 16);
    ctx.lineTo(11, -3);
    ctx.lineTo(1, -3);
    ctx.closePath();
    ctx.fill();
  } else if (item === 'shield') {
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(13, -10);
    ctx.lineTo(12, 2);
    ctx.quadraticCurveTo(9, 12, 0, 16);
    ctx.quadraticCurveTo(-9, 12, -12, 2);
    ctx.lineTo(-13, -10);
    ctx.closePath();
    ctx.fillStyle = '#38bdf8';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#e0f2fe';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(0, 10);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.stroke();
  } else if (item === 'peashooter') {
    ctx.fillStyle = '#84cc16';
    roundedRectPath(ctx, -14, -5, 22, 9, 4);
    ctx.fill();
    ctx.fillStyle = '#65a30d';
    ctx.fillRect(-10, 2, 7, 11);
    ctx.fillStyle = '#bef264';
    ctx.beginPath();
    ctx.arc(13, -1, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (item === 'hammer') {
    ctx.rotate(-0.35);
    ctx.fillStyle = '#d6a76c';
    ctx.fillRect(-3, -4, 6, 20);
    ctx.fillStyle = '#ef4444';
    roundedRectPath(ctx, -14, -14, 28, 13, 4);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-15, -14, 5, 13);
    ctx.fillRect(10, -14, 5, 13);
  } else if (item === 'spinning-top') {
    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.moveTo(0, 15);
    ctx.lineTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-14, -5, 28, 6);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(-12, -5);
    ctx.lineTo(12, -5);
    ctx.lineTo(6, -12);
    ctx.lineTo(-6, -12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d6a76c';
    ctx.fillRect(-2.5, -17, 5, 6);
  } else if (item === 'bubble-blower') {
    ctx.strokeStyle = '#67e8f9';
    ctx.fillStyle = 'rgba(165, 243, 252, 0.45)';
    ctx.lineWidth = 2.5;
    for (const [bx, by, br] of [
      [-6, 4, 8],
      [7, -4, 7],
      [6, 9, 4.5],
    ] as const) {
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (item === 'glue') {
    ctx.fillStyle = '#f8f3e3';
    roundedRectPath(ctx, -14, -2, 28, 12, 6);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -8, 6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.rotate(-0.6);
    ctx.fillStyle = '#5eead4';
    roundedRectPath(ctx, -4, -5, 8, 22, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -9, 10, 0.55, Math.PI * 2 - 0.55);
    ctx.lineTo(0, -5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function redrawBadge(
  slot: BadgeSlot,
  hp: number,
  maxHp: number,
  heldItem: ItemKind | null,
  charges: number,
): void {
  const { ctx, canvasHeight, racerLabel } = slot;
  if (!ctx) return;

  ctx.clearRect(0, 0, BADGE_WIDTH, canvasHeight);
  const yOffset = racerLabel ? 36 : 0;

  // Top pill: item rolled from a mystery box
  if (heldItem !== null) {
    const isShield = heldItem === 'shield';
    roundedRectPath(ctx, 16, 4, 224, 54, 16);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = isShield ? '#38bdf8' : '#fbbf24';
    ctx.stroke();

    drawItemIcon(ctx, heldItem, 52, 31);

    ctx.fillStyle = isShield ? '#e0f2fe' : '#fef3c7';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const label =
      charges > 1
        ? `${ITEM_LABELS[heldItem]} ×${charges}`
        : ITEM_LABELS[heldItem];
    ctx.fillText(label, 76, 32);
  }

  // Optional player nickname pill for online races
  if (racerLabel) {
    roundedRectPath(ctx, 24, 62, 208, 34, 12);
    ctx.fillStyle = racerLabel.isLocal
      ? 'rgba(120, 53, 15, 0.92)'
      : racerLabel.isHuman
        ? 'rgba(12, 74, 110, 0.9)'
        : 'rgba(15, 23, 42, 0.78)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = racerLabel.isLocal
      ? '#fbbf24'
      : racerLabel.isHuman
        ? '#38bdf8'
        : 'rgba(255, 255, 255, 0.25)';
    ctx.stroke();

    ctx.fillStyle = racerLabel.isLocal
      ? '#fef3c7'
      : racerLabel.isHuman
        ? '#e0f2fe'
        : '#cbd5e1';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(racerLabel.name.slice(0, 16), BADGE_WIDTH / 2, 80);
  }

  // Bottom pill: HP bar and numeric value
  roundedRectPath(ctx, 20, 66 + yOffset, 216, 44, 14);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = slot.borderColor;
  ctx.stroke();

  drawHeartIcon(ctx, 48, 88 + yOffset, 24);

  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  const barX = 72;
  const barY = 79 + yOffset;
  const barW = 110;
  const barH = 18;
  roundedRectPath(ctx, barX, barY, barW, barH, 9);
  ctx.fillStyle = '#334155';
  ctx.fill();

  if (ratio > 0) {
    roundedRectPath(ctx, barX, barY, Math.max(10, barW * ratio), barH, 9);
    ctx.fillStyle =
      ratio > 0.6 ? '#34d399' : ratio > 0.3 ? '#fbbf24' : '#f43f5e';
    ctx.fill();
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.max(0, Math.round(hp))), 222, 89 + yOffset);

  slot.texture.needsUpdate = true;
  slot.lastHp = hp;
  slot.lastMaxHp = maxHp;
  slot.lastItem = heldItem;
  slot.lastCharges = charges;
}

/** 3D overhead sprites showing each car's HP and rolled mystery-box item. */
export class OverheadBadges {
  readonly root = new THREE.Group();
  private readonly slots: BadgeSlot[] = [];

  constructor(
    carCount: number,
    playerIndices: readonly number[],
    racerLabels?: readonly BadgeRacerLabel[],
  ) {
    this.root.name = 'overhead_badges';
    const isSplit = playerIndices.length >= 2;
    const canvasHeight = racerLabels ? BADGE_HEIGHT_NAMED : BADGE_HEIGHT;
    const aspect = canvasHeight / BADGE_WIDTH;

    for (let i = 0; i < carCount; i += 1) {
      const racerLabel = racerLabels?.[i] ?? null;
      const playerSlot = playerIndices.indexOf(i);
      const isHuman = racerLabel ? racerLabel.isHuman : playerSlot >= 0;
      const baseWidth = isHuman ? HUMAN_WORLD_WIDTH : BOT_WORLD_WIDTH;
      const baseHeight = baseWidth * aspect;
      const borderColor = racerLabel
        ? racerLabel.isLocal
          ? '#fbbf24'
          : racerLabel.isHuman
            ? '#38bdf8'
            : 'rgba(255, 255, 255, 0.3)'
        : isSplit
          ? playerSlot === 0
            ? '#ef4444'
            : playerSlot === 1
              ? '#3b82f6'
              : 'rgba(255, 255, 255, 0.3)'
          : 'rgba(255, 255, 255, 0.3)';

      const canvas = document.createElement('canvas');
      canvas.width = BADGE_WIDTH;
      canvas.height = canvasHeight;
      const ctx = canvas.getContext('2d');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;

      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        depthTest: true,
      });

      const sprite = new THREE.Sprite(material);
      sprite.name = `overhead_badge_${i}`;
      sprite.center.set(0.5, 0);
      sprite.scale.set(baseWidth, baseHeight, 1);
      sprite.renderOrder = 5;
      sprite.visible = false;
      this.root.add(sprite);

      this.slots.push({
        canvas,
        ctx,
        texture,
        material,
        sprite,
        baseWidth,
        baseHeight,
        canvasHeight,
        borderColor,
        racerLabel,
        lastHp: -1,
        lastMaxHp: -1,
        lastItem: null,
        lastCharges: 0,
        itemPop: 0,
        baseVisible: false,
      });
    }
  }

  sync(
    snapshot: WorldSnapshot,
    rigs: readonly CarVisualRig[],
    dt: number,
  ): void {
    const show = snapshot.race.countdownTicks === 0;
    this.root.visible = show;
    if (!show) return;

    const count = Math.min(
      this.slots.length,
      snapshot.cars.length,
      rigs.length,
    );
    for (let i = 0; i < count; i += 1) {
      const slot = this.slots[i];
      const car = snapshot.cars[i];
      const rig = rigs[i];
      const visible = !car.isHeld;
      slot.baseVisible = visible;
      slot.sprite.visible = visible;
      if (!visible) continue;

      slot.sprite.position
        .copy(rig.root.position)
        .addScaledVector(rig.up, rig.gripHeight + ABOVE_CAR);

      if (car.heldItem !== slot.lastItem && car.heldItem !== null) {
        slot.itemPop = 1;
      }
      if (
        car.hp !== slot.lastHp ||
        car.maxHp !== slot.lastMaxHp ||
        car.heldItem !== slot.lastItem ||
        car.heldItemCharges !== slot.lastCharges
      ) {
        redrawBadge(slot, car.hp, car.maxHp, car.heldItem, car.heldItemCharges);
      }

      if (slot.itemPop > 0) {
        slot.itemPop = Math.max(0, slot.itemPop - dt * 2.4);
      }
      const kick = 1 + Math.sin(slot.itemPop * Math.PI) * 0.32;
      slot.sprite.scale.set(slot.baseWidth * kick, slot.baseHeight * kick, 1);
    }
  }

  adaptToCamera(camera: THREE.Vector3): void {
    if (!this.root.visible) return;
    for (const slot of this.slots) {
      if (!slot.baseVisible) {
        slot.sprite.visible = false;
        continue;
      }
      const dist = camera.distanceTo(slot.sprite.position);
      const nearFade = THREE.MathUtils.smoothstep(
        dist,
        FADE_NEAR_START,
        FADE_NEAR_END,
      );
      const farFade =
        1 - THREE.MathUtils.smoothstep(dist, FADE_FAR_START, FADE_FAR_END);
      const opacity = nearFade * farFade;
      slot.material.opacity = opacity;
      slot.sprite.visible = opacity > 0.02;
    }
  }

  reset(): void {
    for (const slot of this.slots) {
      slot.lastHp = -1;
      slot.lastMaxHp = -1;
      slot.lastItem = null;
      slot.lastCharges = 0;
      slot.itemPop = 0;
      slot.baseVisible = false;
      slot.sprite.visible = false;
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const slot of this.slots) {
      slot.texture.dispose();
      slot.material.dispose();
    }
  }
}
