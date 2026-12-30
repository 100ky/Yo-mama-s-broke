export type PaintFinishId =
  'classic' | 'mint' | 'royal' | 'ruby' | 'midnight' | 'gold';

export interface PaintFinish {
  readonly id: PaintFinishId;
  readonly name: string;
  readonly cost: number;
  readonly swatch: string;
  readonly tint: number;
  readonly metalnessBonus: number;
  readonly roughnessScale: number;
}

export const PAINT_FINISHES: readonly PaintFinish[] = [
  {
    id: 'classic',
    name: 'Původní lak',
    cost: 0,
    swatch: '#d97706',
    tint: 0xffffff,
    metalnessBonus: 0,
    roughnessScale: 1,
  },
  {
    id: 'mint',
    name: 'Mátový smalt',
    cost: 180,
    swatch: '#6ee7b7',
    tint: 0xb8f5dc,
    metalnessBonus: 0.08,
    roughnessScale: 0.85,
  },
  {
    id: 'royal',
    name: 'Královská modř',
    cost: 260,
    swatch: '#60a5fa',
    tint: 0xa8ccff,
    metalnessBonus: 0.15,
    roughnessScale: 0.8,
  },
  {
    id: 'ruby',
    name: 'Třešňový lak',
    cost: 340,
    swatch: '#fb7185',
    tint: 0xffa8b8,
    metalnessBonus: 0.15,
    roughnessScale: 0.78,
  },
  {
    id: 'midnight',
    name: 'Noční chrom',
    cost: 450,
    swatch: '#818cf8',
    tint: 0x9ca8e8,
    metalnessBonus: 0.38,
    roughnessScale: 0.62,
  },
  {
    id: 'gold',
    name: 'Zlatá edice',
    cost: 600,
    swatch: '#facc15',
    tint: 0xffe08a,
    metalnessBonus: 0.48,
    roughnessScale: 0.55,
  },
];

export const DEFAULT_PAINT: PaintFinishId = 'classic';
export const DEFAULT_UNLOCKED_PAINTS: readonly PaintFinishId[] = ['classic'];

const PAINT_BY_ID = new Map(PAINT_FINISHES.map((p) => [p.id, p]));

export function getPaintFinish(id: PaintFinishId): PaintFinish {
  return PAINT_BY_ID.get(id) ?? PAINT_FINISHES[0];
}

export function sanitizePaintId(raw: unknown): PaintFinishId | undefined {
  if (typeof raw !== 'string') return undefined;
  return PAINT_BY_ID.has(raw as PaintFinishId)
    ? (raw as PaintFinishId)
    : undefined;
}

export function sanitizeUnlockedPaints(
  raw: unknown,
): readonly PaintFinishId[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<PaintFinishId>([DEFAULT_PAINT]);
  for (const item of raw) {
    const valid = sanitizePaintId(item);
    if (valid) seen.add(valid);
  }
  return [...seen];
}

export interface CareerStats {
  readonly races: number;
  readonly wins: number;
  readonly cupsWon: number;
}

export const DEFAULT_CAREER_STATS: CareerStats = {
  races: 0,
  wins: 0,
  cupsWon: 0,
};

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

export function sanitizeCareerStats(raw: unknown): CareerStats | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  if (
    !isNonNegativeInt(obj.races) ||
    !isNonNegativeInt(obj.wins) ||
    !isNonNegativeInt(obj.cupsWon)
  ) {
    return undefined;
  }
  return {
    races: obj.races,
    wins: obj.wins,
    cupsWon: obj.cupsWon,
  };
}
