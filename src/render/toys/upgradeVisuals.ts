import * as THREE from 'three';
import type { UpgradeLevels } from '../../sim/upgrades';
import { SceneryBatch } from '../SceneryBatch';

export interface UpgradeAnchors {
  readonly sideX: number;
  readonly sideY: number;
  readonly sideHalfZ: number;
  readonly frontZ: number;
  readonly frontY: number;
  readonly wingZ: number;
  readonly wingY: number;
  readonly wingWidth: number;
  readonly exhaustZ: number;
  readonly exhaustY: number;
  readonly exhaustX: number;
  readonly crownY: number;
  readonly crownZ: number;
}

export const DEFAULT_UPGRADE_ANCHORS: UpgradeAnchors = {
  sideX: 0.62,
  sideY: 0.44,
  sideHalfZ: 0.72,
  frontZ: -1.4,
  frontY: 0.42,
  wingZ: 1.06,
  wingY: 0.96,
  wingWidth: 1.18,
  exhaustZ: 1.14,
  exhaustY: 0.52,
  exhaustX: 0.34,
  crownY: 1.32,
  crownZ: 0.62,
};

const BRASS = new THREE.Color(0xd9a844);
const GOLD = new THREE.Color(0xffc93c);
const STEEL = new THREE.Color(0xb8bec2);
const CHROME = new THREE.Color(0xe6e8ea);
const RED = new THREE.Color(0xd63628);
const CREAM = new THREE.Color(0xf6eed6);
const FLAME = new THREE.Color(0xff7b24);
const DARK = new THREE.Color(0x2e2a28);

/**
 * Builds one batched vertex-colored geometry containing every visible upgrade
 * attached to a toy vehicle. Keeps draw-call overhead to at most 1 mesh per car.
 */
export function buildUpgradeVisualGeometry(
  levels: UpgradeLevels,
  anchors: UpgradeAnchors,
): THREE.BufferGeometry | null {
  const sturdy = Math.max(0, Math.floor(levels.sturdy));
  const spring = Math.max(0, Math.floor(levels.spring));
  const wheels = Math.max(0, Math.floor(levels.wheels));
  if (sturdy === 0 && spring === 0 && wheels === 0) return null;

  const batch = new SceneryBatch();
  const {
    sideX,
    sideY,
    sideHalfZ,
    frontZ,
    frontY,
    wingZ,
    wingY,
    wingWidth,
    exhaustZ,
    exhaustY,
    exhaustX,
    crownY,
    crownZ,
  } = anchors;

  // --- STURDY (Šroubky & Drát): rails, rivets, bullbar, armor plates, crown ---
  if (sturdy >= 1) {
    for (const side of [-1, 1]) {
      const x = side * sideX;
      batch.addBox(
        [x - 0.035, x + 0.035],
        [sideY - 0.035, sideY + 0.035],
        [-sideHalfZ, sideHalfZ],
        BRASS,
      );
      for (const z of [-sideHalfZ * 0.7, 0, sideHalfZ * 0.7]) {
        batch.addGeometry(
          new THREE.CylinderGeometry(0.04, 0.04, 0.06, 6)
            .rotateZ(Math.PI / 2)
            .translate(x + side * 0.04, sideY, z),
          CHROME,
        );
      }
    }
  }
  if (sturdy >= 2) {
    const barHalfW = sideX * 0.92;
    batch.addBox(
      [-barHalfW, barHalfW],
      [frontY - 0.045, frontY + 0.045],
      [frontZ - 0.05, frontZ + 0.05],
      STEEL,
    );
    batch.addBox(
      [-barHalfW * 0.85, barHalfW * 0.85],
      [frontY + 0.14, frontY + 0.21],
      [frontZ - 0.04, frontZ + 0.04],
      BRASS,
    );
    for (const side of [-1, 1]) {
      const sx = side * barHalfW * 0.55;
      batch.addBox(
        [sx - 0.04, sx + 0.04],
        [frontY - 0.08, frontY + 0.26],
        [frontZ - 0.04, frontZ + 0.04],
        DARK,
      );
    }
  }
  if (sturdy >= 3) {
    for (const side of [-1, 1]) {
      const x = side * (sideX + 0.045);
      batch.addBox(
        [x - 0.025, x + 0.025],
        [sideY - 0.11, sideY + 0.11],
        [-sideHalfZ * 0.82, sideHalfZ * 0.82],
        STEEL,
      );
      for (const z of [-sideHalfZ * 0.55, 0, sideHalfZ * 0.55]) {
        batch.addGeometry(
          new THREE.BoxGeometry(0.04, 0.06, 0.06).translate(
            x + side * 0.025,
            sideY + 0.05,
            z,
          ),
          GOLD,
        );
      }
      // Corner front bumper caps
      batch.addBox(
        [side * sideX * 0.8 - 0.07, side * sideX * 0.8 + 0.07],
        [frontY - 0.07, frontY + 0.12],
        [frontZ - 0.09, frontZ + 0.06],
        BRASS,
      );
    }
  }
  if (sturdy >= 4) {
    // Double gold bullbar trim
    batch.addBox(
      [-sideX * 0.98, sideX * 0.98],
      [frontY + 0.22, frontY + 0.29],
      [frontZ - 0.06, frontZ + 0.05],
      GOLD,
    );
    // Golden championship crown crest
    batch.addGeometry(
      new THREE.CylinderGeometry(0.22, 0.17, 0.12, 8).translate(
        0,
        crownY,
        crownZ,
      ),
      GOLD,
    );
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2;
      batch.addGeometry(
        new THREE.ConeGeometry(0.055, 0.16, 4).translate(
          Math.cos(angle) * 0.17,
          crownY + 0.12,
          crownZ + Math.sin(angle) * 0.17,
        ),
        GOLD,
      );
    }
    batch.addGeometry(
      new THREE.SphereGeometry(0.045, 6, 6).translate(0, crownY + 0.04, crownZ),
      RED,
    );
  }

  // --- SPRING (Silnější pružina): exhaust pipes, brass coils, boosters ---
  if (spring >= 1) {
    const pipeLen = spring >= 3 ? 0.52 : 0.36;
    const pipeR = spring >= 3 ? 0.085 : 0.06;
    for (const side of [-1, 1]) {
      const x = side * exhaustX;
      batch.addGeometry(
        new THREE.CylinderGeometry(pipeR, pipeR * 0.85, pipeLen, 10)
          .rotateX(Math.PI * 0.42)
          .translate(x, exhaustY + 0.06, exhaustZ + pipeLen * 0.38),
        spring >= 3 ? GOLD : CHROME,
      );
      batch.addGeometry(
        new THREE.CylinderGeometry(pipeR * 0.65, pipeR * 0.65, 0.05, 8)
          .rotateX(Math.PI * 0.42)
          .translate(x, exhaustY + 0.12, exhaustZ + pipeLen * 0.86),
        spring >= 4 ? FLAME : DARK,
      );
    }
  }
  if (spring >= 2) {
    for (const side of [-1, 1]) {
      const x = side * exhaustX;
      for (const offset of [0.1, 0.22, 0.34]) {
        batch.addGeometry(
          new THREE.TorusGeometry(0.082, 0.02, 5, 10)
            .rotateX(-0.22)
            .translate(x, exhaustY + 0.04 + offset * 0.22, exhaustZ + offset),
          BRASS,
        );
      }
      batch.addGeometry(
        new THREE.CylinderGeometry(0.078, 0.072, 0.06, 10)
          .rotateX(Math.PI * 0.42)
          .translate(x, exhaustY + 0.1, exhaustZ + (spring >= 3 ? 0.46 : 0.33)),
        RED,
      );
    }
  }
  if (spring >= 3) {
    // Oversized flanking turbo booster pods
    for (const side of [-1, 1]) {
      const x = side * (exhaustX + 0.18);
      batch.addGeometry(
        new THREE.CylinderGeometry(0.11, 0.09, 0.42, 10)
          .rotateX(Math.PI * 0.46)
          .translate(x, exhaustY + 0.14, exhaustZ + 0.16),
        GOLD,
      );
      batch.addGeometry(
        new THREE.ConeGeometry(0.085, 0.18, 8)
          .rotateX(Math.PI * 0.46)
          .translate(x, exhaustY + 0.17, exhaustZ + 0.44),
        RED,
      );
    }
  }
  if (spring >= 4) {
    // Central high supercharger stack with glowing orange afterburner core
    batch.addGeometry(
      new THREE.CylinderGeometry(0.095, 0.08, 0.56, 10)
        .rotateX(Math.PI * 0.4)
        .translate(0, exhaustY + 0.24, exhaustZ + 0.2),
      GOLD,
    );
    batch.addGeometry(
      new THREE.TorusGeometry(0.115, 0.024, 5, 10)
        .rotateX(-0.25)
        .translate(0, exhaustY + 0.26, exhaustZ + 0.26),
      CREAM,
    );
    batch.addGeometry(
      new THREE.ConeGeometry(0.075, 0.22, 8)
        .rotateX(Math.PI * 0.4)
        .translate(0, exhaustY + 0.31, exhaustZ + 0.54),
      FLAME,
    );
  }

  // --- WHEELS (Nová kolečka): side skirts & racing rear spoiler wing ---
  if (wheels >= 1) {
    for (const side of [-1, 1]) {
      const x = side * (sideX + 0.065);
      batch.addBox(
        [x - 0.04, x + 0.04],
        [sideY - 0.16, sideY - 0.08],
        [-sideHalfZ * 0.9, sideHalfZ * 0.9],
        wheels >= 4 ? GOLD : RED,
      );
      if (wheels >= 3) {
        batch.addBox(
          [x + side * 0.015 - 0.03, x + side * 0.015 + 0.03],
          [sideY - 0.15, sideY - 0.02],
          [sideHalfZ * 0.45, sideHalfZ * 0.85],
          CREAM,
        );
      }
    }
  }
  if (wheels >= 2) {
    const halfW = (wingWidth + (wheels >= 4 ? 0.36 : 0)) / 2;
    const strutX = halfW * 0.55;
    // Twin vertical wing struts
    for (const side of [-1, 1]) {
      batch.addBox(
        [side * strutX - 0.035, side * strutX + 0.035],
        [wingY - 0.24, wingY + 0.02],
        [wingZ - 0.045, wingZ + 0.045],
        DARK,
      );
      // Side endplates
      const endH = wheels >= 4 ? 0.26 : 0.15;
      batch.addBox(
        [side * halfW - 0.028, side * halfW + 0.028],
        [wingY - 0.06, wingY + endH],
        [wingZ - 0.16, wingZ + 0.18],
        wheels >= 4 ? RED : BRASS,
      );
    }
    // Lower wing deck
    batch.addGeometry(
      new THREE.BoxGeometry(halfW * 2, 0.055, 0.26)
        .rotateX(0.18)
        .translate(0, wingY, wingZ),
      wheels >= 4 ? GOLD : CREAM,
    );
  }
  if (wheels >= 3) {
    const halfW = (wingWidth + (wheels >= 4 ? 0.36 : 0)) / 2;
    // Second upper aero deck
    batch.addGeometry(
      new THREE.BoxGeometry(halfW * 2, 0.045, 0.2)
        .rotateX(0.28)
        .translate(0, wingY + 0.16, wingZ + 0.07),
      RED,
    );
    batch.addBox(
      [-halfW * 0.3, halfW * 0.3],
      [wingY + 0.02, wingY + 0.06],
      [wingZ - 0.13, wingZ + 0.13],
      CREAM,
    );
  }
  if (wheels >= 4) {
    const halfW = (wingWidth + 0.36) / 2;
    for (const side of [-1, 1]) {
      batch.addBox(
        [side * halfW - 0.04, side * halfW + 0.04],
        [wingY + 0.22, wingY + 0.29],
        [wingZ - 0.17, wingZ + 0.2],
        GOLD,
      );
    }
  }

  return batch.build();
}
