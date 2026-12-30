import * as THREE from 'three';
import { createPrng } from '../sim/prng';

/** All textures are drawn in code, so the game has no images to download. */
function createTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * For textures of things that cast a shadow. Three keeps the last one of them in
 * its own material and would upload it again for the next stage; version 0 means
 * that there is nothing to upload.
 */
export function disposeTexture(texture: THREE.Texture): void {
  texture.dispose();
  texture.version = 0;
}

/** Herringbone parquet, one tile is 8 x 8 plank widths. */
export function createParquetTexture(): THREE.CanvasTexture {
  const size = 512;
  const cell = size / 8;
  const length = 4;
  const prng = createPrng(3);

  return createTexture(size, size, (ctx) => {
    const drawPlank = (column: number, row: number, isUpright: boolean) => {
      const width = (isUpright ? 1 : length) * cell;
      const height = (isUpright ? length : 1) * cell;
      const fill = `hsl(${prng.range(26, 31)} 47% ${prng.range(43, 52)}%)`;
      const grain = Array.from({ length: 5 }, () => prng.range(0.1, 0.9));
      // Planks that leave the tile on one side come back on the other
      for (const shiftX of [-size, 0, size]) {
        for (const shiftY of [-size, 0, size]) {
          const x = column * cell + shiftX;
          const y = row * cell + shiftY;
          ctx.fillStyle = fill;
          ctx.fillRect(x, y, width, height);
          ctx.strokeStyle = 'rgb(70 38 14 / 0.12)';
          ctx.lineWidth = 2;
          for (const at of grain) {
            ctx.beginPath();
            if (isUpright) {
              ctx.moveTo(x + at * width, y);
              ctx.lineTo(x + at * width, y + height);
            } else {
              ctx.moveTo(x, y + at * height);
              ctx.lineTo(x + width, y + at * height);
            }
            ctx.stroke();
          }
          ctx.strokeStyle = 'rgb(60 32 12 / 0.55)';
          ctx.strokeRect(x, y, width, height);
        }
      }
    };

    for (let step = 0; step < length * 2; step += 1) {
      drawPlank(step, step, false);
      drawPlank(step, step - length * 2 + 1, true);
    }
  });
}

/** Rug from the seventies: rings in brown, orange and mustard. */
export function createRugTexture(): THREE.CanvasTexture {
  const size = 256;
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#5a3524';
    ctx.fillRect(0, 0, size, size);
    const rings: readonly [radius: number, color: string][] = [
      [0.47, '#c8602b'],
      [0.36, '#ecd9a8'],
      [0.28, '#7a3d22'],
      [0.19, '#dd9a34'],
      [0.09, '#5a3524'],
    ];
    for (const [radius, color] of rings) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, radius * size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#dd9a34';
    for (const x of [0, size]) {
      for (const y of [0, size]) {
        ctx.beginPath();
        ctx.arc(x, y, size * 0.11, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

/** Striped wallpaper with a column of ovals. */
export function createWallpaperTexture(): THREE.CanvasTexture {
  const size = 256;
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#e6d5a6';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#d8bd80';
    ctx.fillRect(0, 0, size * 0.42, size);
    ctx.fillStyle = '#b9793f';
    ctx.fillRect(size * 0.4, 0, size * 0.03, size);
    ctx.fillRect(size * 0.97, 0, size * 0.03, size);
    for (const [radius, color] of [
      [0.15, '#c17a3c'],
      [0.1, '#ecdcb0'],
      [0.05, '#8d5630'],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(
        size * 0.7,
        size * 0.5,
        radius * size,
        radius * size * 1.5,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  });
}

/** Kitchen linoleum, 2 x 2 tiles. */
export function createLinoTexture(): THREE.CanvasTexture {
  const size = 128;
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#e4dcc3';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#8f4a35';
    ctx.fillRect(0, 0, size / 2, size / 2);
    ctx.fillRect(size / 2, size / 2, size / 2, size / 2);
  });
}

/** Cool dark stone floor tiles for the cellar-like pantry. */
export function createPantryFloorTexture(): THREE.CanvasTexture {
  const size = 128;
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#3d3b36';
    ctx.fillRect(0, 0, size, size);
    const half = size / 2;
    const pad = 2;
    ctx.fillStyle = '#6d6a61';
    ctx.fillRect(pad, pad, half - pad * 2, half - pad * 2);
    ctx.fillRect(half + pad, half + pad, half - pad * 2, half - pad * 2);
    ctx.fillStyle = '#54524b';
    ctx.fillRect(half + pad, pad, half - pad * 2, half - pad * 2);
    ctx.fillRect(pad, half + pad, half - pad * 2, half - pad * 2);
  });
}

/** Glazed tiles on the wall of a bathroom, 4 x 4 of them; one has a flower. */
export function createBathTilesTexture(): THREE.CanvasTexture {
  const size = 256;
  const tile = size / 4;
  const prng = createPrng(29);
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#8fb3ad';
    ctx.fillRect(0, 0, size, size);
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 4; column += 1) {
        const [x, y] = [column * tile, row * tile];
        ctx.fillStyle = `hsl(165 24% ${prng.range(76, 83)}%)`;
        ctx.fillRect(x + 1.5, y + 1.5, tile - 3, tile - 3);
        // Gloss
        ctx.fillStyle = 'rgb(255 255 255 / 0.28)';
        ctx.fillRect(x + 6, y + 6, tile - 22, 5);
      }
    }
    const [middleX, middleY] = [tile * 1.5, tile * 2.5];
    for (const [petals, radius, reach, color] of [
      [6, 9, 13, '#d9763a'],
      [1, 7, 0, '#e8c65a'],
    ] as const) {
      ctx.fillStyle = color;
      for (let i = 0; i < petals; i += 1) {
        const angle = (i * Math.PI * 2) / petals;
        ctx.beginPath();
        ctx.arc(
          middleX + Math.cos(angle) * reach,
          middleY + Math.sin(angle) * reach,
          radius,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
  });
}

/** Small floor tiles of a bathroom: a white and a blue one by turns, 4 x 4. */
export function createBathFloorTexture(): THREE.CanvasTexture {
  const size = 256;
  const tile = size / 4;
  const prng = createPrng(37);
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#a9b0a8';
    ctx.fillRect(0, 0, size, size);
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 4; column += 1) {
        const isBlue = (row + column) % 2 === 0;
        const light = prng.range(-3, 3);
        ctx.fillStyle = isBlue
          ? `hsl(192 30% ${45 + light}%)`
          : `hsl(48 25% ${86 + light}%)`;
        ctx.fillRect(column * tile + 1.5, row * tile + 1.5, tile - 3, tile - 3);
      }
    }
  });
}

/** Steam in a doorway, thicker and darker by the floor. */
export function createSteamTexture(): THREE.CanvasTexture {
  const width = 64;
  const height = 128;
  const prng = createPrng(17);
  return createTexture(width, height, (ctx) => {
    const depth = ctx.createLinearGradient(0, height, 0, 0);
    depth.addColorStop(0, '#b9c9c2');
    depth.addColorStop(0.4, '#d3dfd8');
    depth.addColorStop(1, '#ecf3ee');
    ctx.fillStyle = depth;
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 16; i += 1) {
      const [x, y] = [prng.range(0, width), prng.range(20, height)];
      const radius = prng.range(10, 24);
      const puff = ctx.createRadialGradient(x, y, 0, x, y, radius);
      puff.addColorStop(0, 'rgb(250 253 250 / 0.4)');
      puff.addColorStop(1, 'rgb(250 253 250 / 0)');
      ctx.fillStyle = puff;
      ctx.fillRect(0, 0, width, height);
    }
  });
}

/** Soap bubble: clear in the middle, with a rim in colours and two lights on it. */
export function createSoapBubbleTexture(): THREE.CanvasTexture {
  const size = 64;
  const half = size / 2;
  return createTexture(size, size, (ctx) => {
    const film = ctx.createRadialGradient(half, half, 0, half, half, half - 1);
    film.addColorStop(0, 'rgb(255 255 255 / 0.1)');
    film.addColorStop(0.68, 'rgb(236 250 255 / 0.2)');
    film.addColorStop(0.84, 'rgb(190 236 255 / 0.55)');
    film.addColorStop(0.92, 'rgb(255 214 244 / 0.8)');
    film.addColorStop(0.97, 'rgb(255 255 255 / 0.9)');
    film.addColorStop(1, 'rgb(255 255 255 / 0)');
    ctx.fillStyle = film;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = 'rgb(255 255 255 / 0.95)';
    ctx.beginPath();
    ctx.ellipse(22, 19, 7, 4, -0.7, 0, Math.PI * 2);
    ctx.ellipse(44, 46, 3.4, 2, -0.7, 0, Math.PI * 2);
    ctx.fill();
  });
}

/** Roaring stag in the mist. No bedroom of its time could do without him. */
export function createStagPaintingTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 160;
  const texture = createTexture(width, height, (ctx) => {
    const fill = (color: string, points: readonly (readonly number[])[]) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const [x, y] of points) ctx.lineTo(x, y);
      ctx.fill();
    };
    const sky = ctx.createLinearGradient(0, 0, 0, 100);
    sky.addColorStop(0, '#7f9797');
    sky.addColorStop(0.6, '#d8c594');
    sky.addColorStop(1, '#ecd9a8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    fill('#93a5a0', [
      [0, 74],
      [48, 38],
      [92, 70],
      [140, 30],
      [196, 72],
      [256, 48],
      [256, 110],
      [0, 110],
    ]);
    fill('#6f8478', [
      [0, 92],
      [60, 70],
      [130, 90],
      [200, 68],
      [256, 86],
      [256, 120],
      [0, 120],
    ]);
    const meadow = ctx.createLinearGradient(0, 96, 0, height);
    meadow.addColorStop(0, '#8c8f4f');
    meadow.addColorStop(1, '#4b5529');
    ctx.fillStyle = meadow;
    ctx.fillRect(0, 100, width, 60);
    for (const [x, foot, size] of [
      [18, 128, 74],
      [48, 114, 50],
      [236, 132, 86],
      [206, 116, 54],
    ]) {
      ctx.fillStyle = '#3b2c1c';
      ctx.fillRect(x - 2, foot - 8, 4, 10);
      for (let level = 0; level < 4; level += 1) {
        const bottom = foot - 6 - level * size * 0.2;
        const half = size * (0.3 - level * 0.055);
        fill(level % 2 === 0 ? '#25382b' : '#2e4634', [
          [x - half, bottom],
          [x, bottom - size * 0.42],
          [x + half, bottom],
        ]);
      }
    }

    // He looks to the left and roars
    const coat = '#6a3f22';
    ctx.strokeStyle = '#4d2d19';
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    for (const [hipX, footX] of [
      [116, 113],
      [124, 126],
      [154, 150],
      [161, 165],
    ]) {
      ctx.beginPath();
      ctx.moveTo(hipX, 112);
      ctx.lineTo((hipX + footX) / 2 + 2, 126);
      ctx.lineTo(footX, 142);
      ctx.stroke();
    }
    ctx.fillStyle = coat;
    ctx.beginPath();
    ctx.ellipse(138, 104, 30, 14, -0.05, 0, Math.PI * 2);
    ctx.fill();
    fill(coat, [
      [110, 112],
      [98, 78],
      [106, 68],
      [120, 74],
      [134, 96],
    ]);
    fill('#4d2d19', [
      [110, 114],
      [99, 84],
      [104, 82],
      [122, 104],
    ]);
    // Head up, mouth open
    fill(coat, [
      [116, 74],
      [106, 64],
      [84, 58],
      [82, 63],
      [97, 71],
      [86, 72],
      [88, 76],
      [104, 80],
    ]);
    fill(coat, [
      [112, 66],
      [122, 58],
      [116, 70],
    ]);
    ctx.fillStyle = 'rgb(255 255 250 / 0.5)';
    for (const [x, y, radius] of [
      [74, 64, 5],
      [64, 60, 7],
      [51, 57, 9],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#d9c199';
    ctx.lineWidth = 2.6;
    for (const side of [0, 1]) {
      const x = 109 + side * 5;
      ctx.beginPath();
      ctx.moveTo(x, 66);
      ctx.quadraticCurveTo(x + 20, 52, x + 8 + side * 8, 24);
      for (const [atX, atY, tipX, tipY] of [
        [x + 9, 58, x - 3, 48],
        [x + 13, 46, x + 1, 36],
        [x + 13, 38, x + 24, 28],
      ]) {
        ctx.moveTo(atX, atY);
        ctx.lineTo(tipX, tipY);
      }
      ctx.stroke();
    }
    // Nobody has ever been able to read who painted him
    ctx.strokeStyle = '#2b241d';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(216, 150);
    for (let i = 1; i < 9; i += 1) {
      ctx.lineTo(216 + i * 4, 150 + (i % 2 === 0 ? 2 : -4));
    }
    ctx.stroke();
  });
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/** Wallpaper of the parents: small bunches of flowers in rows. */
export function createBedroomWallpaperTexture(): THREE.CanvasTexture {
  const size = 256;
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#a9b59a';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#9dab8f';
    for (let x = 0; x < size; x += 32) ctx.fillRect(x, 0, 14, size);
    const drawDot = (x: number, y: number, radius: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const [x, y] of [
      [64, 64],
      [192, 192],
    ]) {
      for (const side of [-1, 1]) {
        drawDot(x + side * 20, y + 14, 9, '#6f8a5e');
        drawDot(x + side * 14, y + 24, 7, '#6f8a5e');
        drawDot(x + side * 11, y - 2, 11, '#c9736a');
        drawDot(x + side * 11, y - 2, 5, '#e6b7a2');
      }
      drawDot(x, y - 16, 12, '#efe3c6');
      drawDot(x, y - 16, 5, '#d9a441');
    }
  });
}

/** Checked cloth, one tile is a white and a coloured stripe in both directions. */
export function createGinghamTexture(color: string): THREE.CanvasTexture {
  const size = 64;
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#f4ecd8';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(0, 0, size / 2, size);
    ctx.fillRect(0, 0, size, size / 2);
  });
}

/** Wallpaper of a children's room: balls, boats and stars on cream. */
export function createNurseryWallpaperTexture(): THREE.CanvasTexture {
  const size = 256;
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#e9dfc2';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#dccfa9';
    for (let x = 0; x < size; x += 64) {
      ctx.fillRect(x, 0, 3, size);
    }
    const drawBall = (x: number, y: number) => {
      ctx.fillStyle = '#b9543a';
      ctx.beginPath();
      ctx.arc(x, y, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#efe3c2';
      ctx.fillRect(x - 18.5, y - 5, 37, 10);
    };
    const drawBoat = (x: number, y: number) => {
      ctx.fillStyle = '#4c7f8c';
      ctx.beginPath();
      ctx.moveTo(x - 24, y + 6);
      ctx.lineTo(x + 24, y + 6);
      ctx.lineTo(x + 15, y + 20);
      ctx.lineTo(x - 15, y + 20);
      ctx.fill();
      ctx.fillStyle = '#d99b38';
      ctx.beginPath();
      ctx.moveTo(x - 2, y - 24);
      ctx.lineTo(x - 2, y + 3);
      ctx.lineTo(x - 21, y + 3);
      ctx.moveTo(x + 3, y - 18);
      ctx.lineTo(x + 19, y + 3);
      ctx.lineTo(x + 3, y + 3);
      ctx.fill();
    };
    const drawStar = (x: number, y: number) => {
      ctx.fillStyle = '#d99b38';
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const radius = i % 2 === 0 ? 17 : 7;
        const angle = (i * Math.PI) / 5;
        ctx.lineTo(x + Math.sin(angle) * radius, y - Math.cos(angle) * radius);
      }
      ctx.fill();
    };
    drawBall(34, 34);
    drawBoat(98, 98);
    drawStar(162, 34);
    drawBoat(226, 226);
    drawBall(162, 162);
    drawStar(34, 162);
    drawStar(98, 226);
    drawBall(226, 98);
  });
}

/** Rug woven from strips of old clothes. */
export function createRagRugTexture(): THREE.CanvasTexture {
  const size = 256;
  const prng = createPrng(17);
  const colors = ['#b9543a', '#e4d6b0', '#4c7f8c', '#d99b38', '#7a4a3a'];
  colors.push('#8b9a5b', '#e4d6b0', '#a86a72');
  return createTexture(size, size, (ctx) => {
    for (let y = 0; y < size; ) {
      const height = Math.min(size - y, 8 * Math.round(prng.range(1, 4)));
      const color = colors[Math.floor(prng.next() * colors.length)];
      for (let row = 0; row < height; row += 8) {
        for (let x = 0; x < size; x += 16) {
          ctx.fillStyle = color;
          ctx.fillRect(x, y + row, 16, 8);
          ctx.fillStyle = `rgb(40 24 12 / ${prng.range(0.04, 0.22)})`;
          ctx.fillRect(x + (row % 16), y + row, 15, 7);
        }
      }
      y += height;
    }
  });
}

/** Coloured gravel on the bottom of an aquarium. */
export function createGravelTexture(): THREE.CanvasTexture {
  const size = 128;
  const prng = createPrng(23);
  const colors = ['#d9c69a', '#b99a6b', '#efe6cd', '#8f7a5c', '#c9a878'];
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#a58a5f';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 420; i += 1) {
      const x = prng.range(0, size);
      const y = prng.range(0, size);
      const radius = prng.range(2.2, 4.6);
      ctx.fillStyle = colors[Math.floor(prng.next() * colors.length)];
      // Pebbles that leave the tile on one side come back on the other
      for (const shiftX of [-size, 0, size]) {
        for (const shiftY of [-size, 0, size]) {
          ctx.beginPath();
          ctx.arc(x + shiftX, y + shiftY, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  });
}

/** Net of light on the surface of water. */
export function createRipplesTexture(): THREE.CanvasTexture {
  const size = 256;
  const lines = 7;
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#4fb0b3';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgb(226 250 244 / 0.55)';
    for (let line = 0; line < lines; line += 1) {
      const middle = ((line + 0.5) * size) / lines;
      for (const isUpright of [false, true]) {
        ctx.lineWidth = 2 + ((line * 5) % 3);
        ctx.beginPath();
        for (let along = 0; along <= size; along += 4) {
          const turn = (along / size) * Math.PI * 2;
          const across =
            middle +
            Math.sin(turn * 2 + line * 1.9) * 9 +
            Math.sin(turn * 3 + line * 4.1) * 6;
          if (isUpright) ctx.lineTo(across, along);
          else ctx.lineTo(along, across);
        }
        ctx.stroke();
      }
    }
  });
}

/** What the children drew on their blackboard. */
export function createBlackboardTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 192;
  return createTexture(width, height, (ctx) => {
    ctx.fillStyle = '#2f4a3c';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgb(235 240 225 / 0.07)';
    ctx.fillRect(20, 30, 180, 60);
    ctx.fillRect(70, 100, 150, 70);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const draw = (color: string, path: () => void) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      path();
      ctx.stroke();
    };
    draw('#e8c65a', () => {
      ctx.arc(214, 38, 17, 0, Math.PI * 2);
      for (let i = 0; i < 9; i += 1) {
        const angle = (i * Math.PI * 2) / 9;
        ctx.moveTo(214 + Math.cos(angle) * 23, 38 + Math.sin(angle) * 23);
        ctx.lineTo(214 + Math.cos(angle) * 32, 38 + Math.sin(angle) * 32);
      }
    });
    draw('#e9e6d8', () => {
      ctx.rect(26, 70, 52, 44);
      ctx.moveTo(20, 72);
      ctx.lineTo(52, 40);
      ctx.lineTo(84, 72);
      ctx.rect(36, 82, 14, 14);
      ctx.moveTo(60, 114);
      ctx.lineTo(60, 90);
      ctx.lineTo(72, 90);
      ctx.lineTo(72, 114);
    });
    draw('#d9705c', () => {
      ctx.moveTo(110, 150);
      ctx.lineTo(110, 128);
      ctx.lineTo(132, 124);
      ctx.lineTo(146, 104);
      ctx.lineTo(182, 104);
      ctx.lineTo(196, 126);
      ctx.lineTo(214, 130);
      ctx.lineTo(214, 150);
      ctx.closePath();
    });
    draw('#e9e6d8', () => {
      for (const x of [136, 190]) {
        ctx.moveTo(x + 12, 152);
        ctx.arc(x, 152, 12, 0, Math.PI * 2);
      }
      ctx.moveTo(10, 166);
      ctx.lineTo(246, 168);
    });
  });
}

/** One piece of a slot-car track: four slots with metal rails, worn plastic. */
export function createSlotTrackTexture(): THREE.CanvasTexture {
  const size = 512;
  const prng = createPrng(8);
  return createTexture(size, size, (ctx) => {
    ctx.fillStyle = '#4a4b50';
    ctx.fillRect(0, 0, size, size);

    ctx.lineWidth = 1.5;
    for (let i = 0; i < 90; i += 1) {
      const x = prng.range(0, size);
      const y = prng.range(0, size);
      ctx.strokeStyle = `rgb(235 230 215 / ${prng.range(0.03, 0.12)})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + prng.range(-14, 14), y + prng.range(20, 110));
      ctx.stroke();
    }

    for (const lane of [0.14, 0.38, 0.62, 0.86]) {
      const x = lane * size;
      ctx.fillStyle = '#a9a9a4';
      ctx.fillRect(x - 9, 0, 18, size);
      ctx.fillStyle = '#1d1d20';
      ctx.fillRect(x - 4, 0, 8, size);
    }

    // Joint where the next piece clicks in
    ctx.fillStyle = '#232327';
    ctx.fillRect(0, 0, size, 5);
    ctx.fillStyle = '#6a6b70';
    ctx.fillRect(0, 5, size, 3);
  });
}

/** Test card on the television. */
export function createTestCardTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 192;
  return createTexture(width, height, (ctx) => {
    ctx.fillStyle = '#6f7277';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#e8e8e4';
    ctx.lineWidth = 2;
    for (let x = 0; x <= width; x += 16) {
      ctx.strokeRect(x, -2, 0, height + 4);
    }
    for (let y = 0; y <= height; y += 16) {
      ctx.strokeRect(-2, y, width + 4, 0);
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 84, 0, Math.PI * 2);
    ctx.clip();
    const bars = ['#e9e6df', '#d8c53a', '#4fb9bd', '#4da650', '#b04a9c'];
    bars.push('#c23b32', '#3a4fa3');
    const barWidth = 168 / bars.length;
    bars.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(width / 2 - 84 + i * barWidth, 12, barWidth + 1, 100);
    });
    for (let i = 0; i < 6; i += 1) {
      const gray = i * 51;
      ctx.fillStyle = `rgb(${gray} ${gray} ${gray})`;
      ctx.fillRect(width / 2 - 84 + i * 28, 112, 29, 36);
    }
    ctx.fillStyle = '#202226';
    ctx.fillRect(0, 148, width, 44);
    ctx.restore();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 84, 0, Math.PI * 2);
    ctx.stroke();
  });
}

/**
 * Printed sheet of the tin car. It covers 2.6 x 2.6 car units with the bonnet to
 * the right: the side view on top (0.975 units high, starting at y = 0.24), the
 * view from above below it (1.3 units) and a white strip at the bottom for parts
 * that only have a paint colour. The number 8 reads the same on both sides.
 */
export function createTinCarTexture(paint: THREE.Color): THREE.CanvasTexture {
  const size = 512;
  const unit = size / 2.6;
  const sideBottom = 192;
  const roofMiddle = sideBottom + 0.65 * unit;
  const printBottom = sideBottom + 1.3 * unit;
  const cream = '#eadbb4';
  const glass = '#4f6b78';
  const prng = createPrng(11);

  const texture = createTexture(size, size, (ctx) => {
    const drawNumber = (x: number, y: number, radius: number, turn: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.fillStyle = '#f6eed6';
      ctx.strokeStyle = '#2b2622';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#2b2622';
      ctx.font = `900 ${radius * 1.6}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('8', 0, radius * 0.08);
      ctx.restore();
    };

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = paint.getStyle();
    ctx.fillRect(0, 0, size, printBottom);

    // Side view in car units: x forwards, y upwards
    ctx.save();
    ctx.setTransform(unit, 0, 0, -unit, size / 2, sideBottom + 0.24 * unit);
    ctx.fillStyle = cream;
    ctx.fillRect(-1, 0.8, 1.6, 0.415);
    ctx.beginPath();
    ctx.moveTo(-1.3, 0.64);
    ctx.lineTo(0.2, 0.64);
    ctx.quadraticCurveTo(0.9, 0.62, 1.2, 0.52);
    ctx.quadraticCurveTo(0.7, 0.48, 0.2, 0.42);
    ctx.lineTo(-1.3, 0.38);
    ctx.fill();
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(0.26, 0.86);
    ctx.lineTo(0.07, 1.06);
    ctx.lineTo(-0.2, 1.08);
    ctx.lineTo(-0.2, 0.86);
    ctx.moveTo(-0.28, 0.86);
    ctx.lineTo(-0.28, 1.08);
    ctx.lineTo(-0.5, 1.04);
    ctx.lineTo(-0.7, 0.86);
    ctx.fill();
    // The driver is printed on the window as well
    ctx.fillStyle = '#e0ad84';
    ctx.beginPath();
    ctx.arc(-0.02, 0.94, 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2c25';
    ctx.beginPath();
    ctx.arc(-0.02, 0.96, 0.065, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = '#d8d4c8';
    ctx.fillRect(-1.3, 0.785, 2.6, 0.025);
    ctx.fillRect(-0.2, 0.7, 0.12, 0.025);
    ctx.strokeStyle = 'rgb(50 18 12 / 0.8)';
    ctx.lineWidth = 0.014;
    ctx.strokeRect(-0.24, 0.29, 0.56, 0.5);
    ctx.restore();
    drawNumber(size / 2 + 8, sideBottom - 0.3 * unit, 0.19 * unit, 0);

    // View from above in car units: x forwards, y to the right
    ctx.save();
    ctx.setTransform(unit, 0, 0, unit, size / 2, roofMiddle);
    ctx.fillStyle = cream;
    ctx.fillRect(-1.3, -0.17, 2.6, 0.34);
    ctx.fillRect(-0.92, -0.65, 1.33, 1.3);
    ctx.fillStyle = glass;
    ctx.fillRect(0.11, -0.5, 0.25, 0.47);
    ctx.fillRect(0.11, 0.03, 0.25, 0.47);
    for (const y of [-0.25, 0.25]) {
      ctx.beginPath();
      ctx.ellipse(-0.74, y, 0.1, 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgb(50 18 12 / 0.8)';
    ctx.lineWidth = 0.014;
    ctx.strokeRect(0.46, -0.46, 0.62, 0.92);
    ctx.strokeRect(-1.16, -0.46, 0.2, 0.92);
    ctx.restore();
    drawNumber(size / 2 - 0.22 * unit, roofMiddle, 0.26 * unit, Math.PI / 2);

    // Paint chipped down to bare metal and rust
    for (let i = 0; i < 90; i += 1) {
      ctx.fillStyle = prng.next() < 0.6 ? '#a9a69c' : '#6d3a22';
      ctx.beginPath();
      ctx.ellipse(
        prng.range(0, size),
        prng.range(0, printBottom - 6),
        prng.range(1, 6),
        prng.range(0.8, 2.6),
        prng.range(0, Math.PI),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  });
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}
