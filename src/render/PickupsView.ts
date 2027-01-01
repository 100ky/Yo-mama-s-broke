import * as THREE from 'three';
import type { WorldSnapshot } from '../sim/types';
import { SceneryBatch } from './SceneryBatch';

/** Three in every row: up to six rows on a bare track and one more per mod. */
const MAX_BOXES = 48;
const MAX_PARTS = 24;
const MAX_MARBLES = 24;
const MAX_LEGOS = 48;
const MAX_BLASTS = 8;
const MAX_PEAS = 40;
const MAX_HAMMERS = 8;
const MAX_TOPS = 16;
const MAX_BUBBLES = 36;
const MAX_GLUES = 48;

const BOX_YELLOW = new THREE.Color(0xffc824);
const BOX_RED = new THREE.Color(0xd9382a);
const BRASS = new THREE.Color(0xe0a938);
const STEEL = new THREE.Color(0xc8cfd8);
const LEGO_RED = new THREE.Color(0xd63227);
const LEGO_YELLOW = new THREE.Color(0xf6c324);
const WOOD_LIGHT = new THREE.Color(0xd6a76c);
const TOP_BLUE = new THREE.Color(0x2563eb);
const GLUE_CREAM = new THREE.Color(0xf8f3e3);
const GLUE_RIM = new THREE.Color(0xfffdf5);

function createQuestionBoxTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffc824';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#d9382a';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, size - 14, size - 14);
    ctx.fillStyle = '#1f2857';
    ctx.font = 'bold 88px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', size / 2, size / 2 + 6);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createScrewGeometry(): THREE.BufferGeometry {
  const batch = new SceneryBatch();
  batch.addGeometry(
    new THREE.CylinderGeometry(0.14, 0.14, 0.62, 8).rotateZ(Math.PI / 2),
    BRASS,
  );
  batch.addGeometry(
    new THREE.CylinderGeometry(0.29, 0.29, 0.16, 10)
      .rotateZ(Math.PI / 2)
      .translate(-0.34, 0, 0),
    BRASS,
  );
  batch.addBox([-0.46, -0.4], [-0.05, 0.05], [-0.22, 0.22], BOX_RED);
  return batch.build();
}

function createNutGeometry(): THREE.BufferGeometry {
  const batch = new SceneryBatch();
  batch.addGeometry(
    new THREE.CylinderGeometry(0.32, 0.32, 0.22, 6).rotateX(Math.PI / 2),
    STEEL,
  );
  batch.addGeometry(new THREE.TorusGeometry(0.18, 0.08, 6, 6), STEEL);
  return batch.build();
}

function createLegoGeometry(): THREE.BufferGeometry {
  const batch = new SceneryBatch();
  batch.addBox([-0.68, 0.68], [-0.26, 0.22], [-0.68, 0.68], LEGO_RED);
  for (const x of [-0.34, 0.34]) {
    for (const z of [-0.34, 0.34]) {
      batch.addGeometry(
        new THREE.CylinderGeometry(0.18, 0.18, 0.18, 10).translate(x, 0.31, z),
        LEGO_YELLOW,
      );
    }
  }
  return batch.build();
}

function createHammerGeometry(): THREE.BufferGeometry {
  const batch = new SceneryBatch();
  // Handle pivots near bottom so swinging rotation arcs nicely onto the target
  batch.addGeometry(
    new THREE.CylinderGeometry(0.13, 0.16, 2.2, 8).translate(0, 1.1, 0),
    WOOD_LIGHT,
  );
  batch.addGeometry(
    new THREE.CylinderGeometry(0.68, 0.68, 1.7, 12)
      .rotateZ(Math.PI / 2)
      .translate(0, 2.35, 0),
    LEGO_RED,
  );
  for (const side of [-0.88, 0.88]) {
    batch.addGeometry(
      new THREE.CylinderGeometry(0.72, 0.72, 0.18, 12)
        .rotateZ(Math.PI / 2)
        .translate(side, 2.35, 0),
      LEGO_YELLOW,
    );
  }
  return batch.build();
}

function createTopGeometry(): THREE.BufferGeometry {
  const batch = new SceneryBatch();
  batch.addGeometry(
    new THREE.ConeGeometry(0.72, 0.65, 14)
      .rotateX(Math.PI)
      .translate(0, 0.22, 0),
    TOP_BLUE,
  );
  batch.addGeometry(
    new THREE.CylinderGeometry(0.76, 0.76, 0.24, 14).translate(0, 0.6, 0),
    LEGO_YELLOW,
  );
  batch.addGeometry(
    new THREE.CylinderGeometry(0.45, 0.72, 0.3, 14).translate(0, 0.85, 0),
    LEGO_RED,
  );
  batch.addGeometry(
    new THREE.CylinderGeometry(0.12, 0.14, 0.55, 8).translate(0, 1.25, 0),
    WOOD_LIGHT,
  );
  return batch.build();
}

function createGlueGeometry(): THREE.BufferGeometry {
  const batch = new SceneryBatch();
  batch.addGeometry(
    new THREE.CylinderGeometry(1.75, 1.85, 0.09, 16),
    GLUE_CREAM,
  );
  for (const [x, z, r] of [
    [1.15, 0.75, 0.62],
    [-1.2, 0.55, 0.58],
    [0.35, -1.35, 0.66],
    [-0.95, -0.95, 0.5],
  ] as const) {
    batch.addGeometry(
      new THREE.CylinderGeometry(r, r * 1.08, 0.08, 10).translate(x, 0.01, z),
      GLUE_RIM,
    );
  }
  return batch.build();
}

/** Instanced rendering for mystery boxes, screws, nuts, marbles, and bricks. */
export class PickupsView {
  readonly root = new THREE.Group();
  private readonly boxes: THREE.InstancedMesh;
  private readonly screws: THREE.InstancedMesh;
  private readonly nuts: THREE.InstancedMesh;
  private readonly marbles: THREE.InstancedMesh;
  private readonly legos: THREE.InstancedMesh;
  private readonly blasts: THREE.InstancedMesh;
  private readonly peas: THREE.InstancedMesh;
  private readonly hammers: THREE.InstancedMesh;
  private readonly tops: THREE.InstancedMesh;
  private readonly bubbles: THREE.InstancedMesh;
  private readonly glues: THREE.InstancedMesh;
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];

  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scale = new THREE.Vector3(1, 1, 1);
  private readonly marbleColor = new THREE.Color();
  private time = 0;

  constructor() {
    this.root.name = 'pickups_view';

    const boxGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15);
    const boxTex = createQuestionBoxTexture();
    const boxMat = new THREE.MeshStandardMaterial({
      map: boxTex,
      roughness: 0.35,
      metalness: 0.08,
    });
    this.ownedGeometries.push(boxGeo);
    this.ownedMaterials.push(boxMat);
    this.ownedTextures.push(boxTex);
    this.boxes = this.createMesh('item_boxes', boxGeo, boxMat, MAX_BOXES);

    const screwGeo = createScrewGeometry();
    const partMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.78,
    });
    this.ownedGeometries.push(screwGeo);
    this.ownedMaterials.push(partMat);
    this.screws = this.createMesh('screws', screwGeo, partMat, MAX_PARTS);

    const nutGeo = createNutGeometry();
    this.ownedGeometries.push(nutGeo);
    this.nuts = this.createMesh('nuts', nutGeo, partMat, MAX_PARTS);

    const marbleGeo = new THREE.SphereGeometry(0.45, 12, 10);
    const marbleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0.18,
    });
    this.ownedGeometries.push(marbleGeo);
    this.ownedMaterials.push(marbleMat);
    this.marbles = this.createMesh(
      'marbles',
      marbleGeo,
      marbleMat,
      MAX_MARBLES,
    );

    const legoGeo = createLegoGeometry();
    const legoMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.04,
    });
    this.ownedGeometries.push(legoGeo);
    this.ownedMaterials.push(legoMat);
    this.legos = this.createMesh('legos', legoGeo, legoMat, MAX_LEGOS);

    const blastGeo = new THREE.TorusGeometry(1, 0.14, 8, 24).rotateX(
      Math.PI / 2,
    );
    const blastMat = new THREE.MeshBasicMaterial({
      color: 0xff8c24,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ownedGeometries.push(blastGeo);
    this.ownedMaterials.push(blastMat);
    this.blasts = this.createMesh(
      'bomb_blasts',
      blastGeo,
      blastMat,
      MAX_BLASTS,
    );

    const peaGeo = new THREE.SphereGeometry(0.32, 10, 8);
    const peaMat = new THREE.MeshPhongMaterial({
      color: 0x84cc16,
      shininess: 70,
    });
    this.ownedGeometries.push(peaGeo);
    this.ownedMaterials.push(peaMat);
    this.peas = this.createMesh('peas', peaGeo, peaMat, MAX_PEAS);

    const hammerGeo = createHammerGeometry();
    const hammerMat = new THREE.MeshPhongMaterial({
      vertexColors: true,
      shininess: 40,
    });
    this.ownedGeometries.push(hammerGeo);
    this.ownedMaterials.push(hammerMat);
    this.hammers = this.createMesh(
      'hammers',
      hammerGeo,
      hammerMat,
      MAX_HAMMERS,
    );

    const topGeo = createTopGeometry();
    const topMat = new THREE.MeshPhongMaterial({
      vertexColors: true,
      shininess: 65,
    });
    this.ownedGeometries.push(topGeo);
    this.ownedMaterials.push(topMat);
    this.tops = this.createMesh('spinning_tops', topGeo, topMat, MAX_TOPS);

    const bubbleGeo = new THREE.SphereGeometry(0.95, 14, 10);
    const bubbleMat = new THREE.MeshPhongMaterial({
      color: 0xa5f3fc,
      emissive: 0xc4b5fd,
      emissiveIntensity: 0.25,
      shininess: 110,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.ownedGeometries.push(bubbleGeo);
    this.ownedMaterials.push(bubbleMat);
    this.bubbles = this.createMesh(
      'bubbles',
      bubbleGeo,
      bubbleMat,
      MAX_BUBBLES,
    );

    const glueGeo = createGlueGeometry();
    const glueMat = new THREE.MeshPhongMaterial({
      vertexColors: true,
      shininess: 95,
    });
    this.ownedGeometries.push(glueGeo);
    this.ownedMaterials.push(glueMat);
    this.glues = this.createMesh('glue_puddles', glueGeo, glueMat, MAX_GLUES);
  }

  private createMesh(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    maxCount: number,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, maxCount);
    mesh.name = name;
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.root.add(mesh);
    return mesh;
  }

  sync({ pickups, hazards }: WorldSnapshot, dt: number): void {
    this.time += dt;
    const t = this.time;

    let boxCount = 0;
    let screwCount = 0;
    let nutCount = 0;

    for (const pickup of pickups) {
      if (!pickup.active) continue;
      const bob = Math.sin(t * 3.5 + pickup.id) * 0.2;
      this.position.set(
        pickup.position.x,
        pickup.position.y + bob,
        pickup.position.z,
      );
      if (pickup.kind === 'item-box') {
        if (boxCount >= MAX_BOXES) continue;
        this.euler.set(
          0.55 + Math.sin(t * 1.4 + pickup.id) * 0.12,
          t * 2 + pickup.id,
          0.45,
        );
        this.quaternion.setFromEuler(this.euler);
        this.scale.setScalar(1 + Math.sin(t * 4 + pickup.id) * 0.05);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.boxes.setMatrixAt(boxCount++, this.matrix);
      } else if (pickup.kind === 'screw') {
        if (screwCount >= MAX_PARTS) continue;
        this.euler.set(0.25, t * 2.8 + pickup.id, 0.35);
        this.quaternion.setFromEuler(this.euler);
        this.scale.setScalar(1.25);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.screws.setMatrixAt(screwCount++, this.matrix);
      } else {
        if (nutCount >= MAX_PARTS) continue;
        this.euler.set(0.3, t * 3.1 + pickup.id, 0.2);
        this.quaternion.setFromEuler(this.euler);
        this.scale.setScalar(1.25);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.nuts.setMatrixAt(nutCount++, this.matrix);
      }
    }

    this.boxes.count = boxCount;
    this.screws.count = screwCount;
    this.nuts.count = nutCount;
    if (boxCount > 0) this.boxes.instanceMatrix.needsUpdate = true;
    if (screwCount > 0) this.screws.instanceMatrix.needsUpdate = true;
    if (nutCount > 0) this.nuts.instanceMatrix.needsUpdate = true;

    let marbleCount = 0;
    let legoCount = 0;
    let blastCount = 0;
    let peaCount = 0;
    let hammerCount = 0;
    let topCount = 0;
    let bubbleCount = 0;
    let glueCount = 0;
    for (const hazard of hazards) {
      this.position.set(
        hazard.position.x,
        hazard.position.y,
        hazard.position.z,
      );
      if (hazard.kind === 'bomb-blast') {
        if (blastCount >= MAX_BLASTS) continue;
        const progress = THREE.MathUtils.clamp(hazard.yaw, 0, 1);
        const radius = 1.4 + progress * 12.6;
        const thickness = Math.max(0.15, 1.4 * (1 - progress * 0.85));
        this.euler.set(0, 0, 0);
        this.quaternion.setFromEuler(this.euler);
        this.scale.set(radius, thickness, radius);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.blasts.setMatrixAt(blastCount++, this.matrix);
      } else if (hazard.kind === 'hammer-hit') {
        if (hammerCount >= MAX_HAMMERS) continue;
        const p = THREE.MathUtils.clamp(hazard.yaw, 0, 1);
        const swing =
          p < 0.35
            ? THREE.MathUtils.lerp(-1.25, 0.28, p / 0.35)
            : THREE.MathUtils.lerp(0.28, -0.35, (p - 0.35) / 0.65);
        this.position.y += 0.4;
        this.euler.set(swing, t * 0.5 + hazard.id, 0);
        this.quaternion.setFromEuler(this.euler);
        this.scale.setScalar(1.35 * (p > 0.8 ? 1 - (p - 0.8) / 0.2 : 1));
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.hammers.setMatrixAt(hammerCount++, this.matrix);
      } else if (hazard.kind === 'pea') {
        if (peaCount >= MAX_PEAS) continue;
        this.quaternion.identity();
        this.scale.setScalar(1);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.peas.setMatrixAt(peaCount++, this.matrix);
      } else if (hazard.kind === 'spinning-top') {
        if (topCount >= MAX_TOPS) continue;
        this.euler.set(0.16, hazard.yaw, 0);
        this.quaternion.setFromEuler(this.euler);
        this.scale.setScalar(1.15);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.tops.setMatrixAt(topCount++, this.matrix);
      } else if (hazard.kind === 'bubble') {
        if (bubbleCount >= MAX_BUBBLES) continue;
        this.position.y += Math.sin(t * 3.2 + hazard.id) * 0.2;
        const wobble = 1 + Math.sin(t * 5 + hazard.id * 1.7) * 0.08;
        this.quaternion.identity();
        this.scale.set(wobble, 2 - wobble, wobble);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.bubbles.setMatrixAt(bubbleCount++, this.matrix);
      } else if (hazard.kind === 'glue') {
        if (glueCount >= MAX_GLUES) continue;
        this.euler.set(0, hazard.yaw, 0);
        this.quaternion.setFromEuler(this.euler);
        this.scale.setScalar(1);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.glues.setMatrixAt(glueCount++, this.matrix);
      } else if (hazard.kind === 'lego') {
        if (legoCount >= MAX_LEGOS) continue;
        this.euler.set(0, hazard.yaw, 0);
        this.quaternion.setFromEuler(this.euler);
        this.scale.setScalar(1);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.legos.setMatrixAt(legoCount++, this.matrix);
      } else {
        if (marbleCount >= MAX_MARBLES) continue;
        this.euler.set(t * 14, hazard.yaw, 0);
        this.quaternion.setFromEuler(this.euler);
        this.scale.setScalar(1);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.marbleColor.setHex(0xf2382c);
        this.marbles.setColorAt(marbleCount, this.marbleColor);
        this.marbles.setMatrixAt(marbleCount++, this.matrix);
      }
    }

    this.marbles.count = marbleCount;
    this.legos.count = legoCount;
    this.blasts.count = blastCount;
    this.peas.count = peaCount;
    this.hammers.count = hammerCount;
    this.tops.count = topCount;
    this.bubbles.count = bubbleCount;
    this.glues.count = glueCount;
    // Even nothing would cost a draw call
    this.marbles.visible = marbleCount > 0;
    this.legos.visible = legoCount > 0;
    this.blasts.visible = blastCount > 0;
    this.peas.visible = peaCount > 0;
    this.hammers.visible = hammerCount > 0;
    this.tops.visible = topCount > 0;
    this.bubbles.visible = bubbleCount > 0;
    this.glues.visible = glueCount > 0;
    if (marbleCount > 0) {
      this.marbles.instanceMatrix.needsUpdate = true;
      if (this.marbles.instanceColor) {
        this.marbles.instanceColor.needsUpdate = true;
      }
    }
    if (legoCount > 0) this.legos.instanceMatrix.needsUpdate = true;
    if (blastCount > 0) this.blasts.instanceMatrix.needsUpdate = true;
    if (peaCount > 0) this.peas.instanceMatrix.needsUpdate = true;
    if (hammerCount > 0) this.hammers.instanceMatrix.needsUpdate = true;
    if (topCount > 0) this.tops.instanceMatrix.needsUpdate = true;
    if (bubbleCount > 0) this.bubbles.instanceMatrix.needsUpdate = true;
    if (glueCount > 0) this.glues.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.boxes.dispose();
    this.screws.dispose();
    this.nuts.dispose();
    this.marbles.dispose();
    this.legos.dispose();
    this.blasts.dispose();
    this.peas.dispose();
    this.hammers.dispose();
    this.tops.dispose();
    this.bubbles.dispose();
    this.glues.dispose();
    for (const geometry of this.ownedGeometries) geometry.dispose();
    for (const material of this.ownedMaterials) material.dispose();
    for (const texture of this.ownedTextures) texture.dispose();
  }
}

export { BOX_YELLOW };
