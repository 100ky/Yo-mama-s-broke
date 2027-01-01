import {
  type PlayerKeyBindings,
  sanitizeKeyBindings,
} from '../input/keyBindings';
import type { TouchSteerMode } from '../input/tiltSteering';
import {
  type CareerStats,
  type PaintFinishId,
  sanitizeCareerStats,
  sanitizePaintId,
  sanitizeUnlockedPaints,
} from '../sim/cosmetics';
import { LIVING_ROOM_TRACK } from '../sim/tracks';
import {
  type BotEconomies,
  sanitizeBotEconomies,
  sanitizeUpgrades,
  type UpgradeLevels,
} from '../sim/upgrades';

const SAVE_KEY = 'yo-mamas-broke-save-v1';

export interface SaveData {
  version: 2;
  /** Best laps by the id of the track, followed by its layout if it has one [ms]. */
  bestLapsMs: Readonly<Record<string, number>>;
  muted: boolean;
  isMusicOff?: boolean;
  autoGas?: boolean;
  touchSteerMode?: TouchSteerMode;
  /** The last pick in the menu, missing until there is one. */
  toy?: string;
  toy2?: string;
  trackId?: string;
  nickname?: string;
  playerCount?: 1 | 2;
  keyBindings?: PlayerKeyBindings;
  money?: number;
  upgrades?: UpgradeLevels;
  p2Money?: number;
  p2Upgrades?: UpgradeLevels;
  botEconomies?: BotEconomies;
  paint?: PaintFinishId;
  p2Paint?: PaintFinishId;
  unlockedPaints?: readonly PaintFinishId[];
  stats?: CareerStats;
}

/** Anything can be missing or damaged. */
interface StoredSave {
  version?: unknown;
  /** Version 1 was saved when there was only the living room. */
  bestLapMs?: unknown;
  bestLapsMs?: Record<string, unknown>;
  muted?: unknown;
  isMusicOff?: unknown;
  autoGas?: unknown;
  touchSteerMode?: unknown;
  toy?: unknown;
  toy2?: unknown;
  trackId?: unknown;
  nickname?: unknown;
  playerCount?: unknown;
  keyBindings?: unknown;
  money?: unknown;
  upgrades?: unknown;
  p2Money?: unknown;
  p2Upgrades?: unknown;
  botEconomies?: unknown;
  paint?: unknown;
  p2Paint?: unknown;
  unlockedPaints?: unknown;
  stats?: unknown;
}

const asText = (value: unknown) =>
  typeof value === 'string' ? value : undefined;

function readSave(json: string): SaveData | null {
  const {
    version,
    bestLapMs,
    bestLapsMs,
    muted,
    isMusicOff,
    autoGas,
    touchSteerMode,
    toy,
    toy2,
    trackId,
    nickname,
    playerCount,
    keyBindings,
    money,
    upgrades,
    p2Money,
    p2Upgrades,
    botEconomies,
    paint,
    p2Paint,
    unlockedPaints,
    stats,
  }: StoredSave = JSON.parse(json);
  if (version !== 1 && version !== 2) return null;

  const records: Record<string, number> = {};
  const stored = { [LIVING_ROOM_TRACK.id]: bestLapMs, ...bestLapsMs };
  for (const [id, lapMs] of Object.entries(stored)) {
    if (typeof lapMs === 'number') records[id] = lapMs;
  }
  const save: SaveData = {
    version: 2,
    bestLapsMs: records,
    muted: Boolean(muted),
    toy: asText(toy),
    trackId: asText(trackId),
  };
  if (isMusicOff === true) save.isMusicOff = true;
  if (autoGas === true) save.autoGas = true;
  if (touchSteerMode === 'tilt' || touchSteerMode === 'buttons') {
    save.touchSteerMode = touchSteerMode;
  }
  const savedToy2 = asText(toy2);
  if (savedToy2 !== undefined) save.toy2 = savedToy2;
  const savedNickname = asText(nickname);
  if (savedNickname !== undefined) save.nickname = savedNickname.slice(0, 16);
  if (playerCount === 1 || playerCount === 2) save.playerCount = playerCount;
  const savedBindings = sanitizeKeyBindings(keyBindings);
  if (savedBindings !== undefined) save.keyBindings = savedBindings;
  if (typeof money === 'number' && Number.isFinite(money) && money >= 0) {
    save.money = Math.floor(money);
  }
  const savedUpgrades = sanitizeUpgrades(upgrades);
  if (savedUpgrades !== undefined) save.upgrades = savedUpgrades;
  if (typeof p2Money === 'number' && Number.isFinite(p2Money) && p2Money >= 0) {
    save.p2Money = Math.floor(p2Money);
  }
  const savedP2Upgrades = sanitizeUpgrades(p2Upgrades);
  if (savedP2Upgrades !== undefined) save.p2Upgrades = savedP2Upgrades;
  const savedBotEconomies = sanitizeBotEconomies(botEconomies);
  if (savedBotEconomies !== undefined) save.botEconomies = savedBotEconomies;
  const savedPaint = sanitizePaintId(paint);
  if (savedPaint !== undefined) save.paint = savedPaint;
  const savedP2Paint = sanitizePaintId(p2Paint);
  if (savedP2Paint !== undefined) save.p2Paint = savedP2Paint;
  const savedUnlockedPaints = sanitizeUnlockedPaints(unlockedPaints);
  if (savedUnlockedPaints !== undefined) {
    save.unlockedPaints = savedUnlockedPaints;
  }
  const savedStats = sanitizeCareerStats(stats);
  if (savedStats !== undefined) save.stats = savedStats;
  return save;
}

/** Ask browser to protect client storage from eviction (mitigates iOS Safari ITP 7-day purge). */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export function loadSave(): SaveData {
  let save: SaveData | null = null;
  try {
    save = readSave(window.localStorage.getItem(SAVE_KEY) ?? '{}');
  } catch {
    // A blocked storage or a damaged save are the same as none
  }
  return save ?? { version: 2, bestLapsMs: {}, muted: false };
}

export function writeSave(data: SaveData): void {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota or privacy mode errors
  }
}

export function exportSaveCode(data: SaveData): string {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return window.btoa(binary);
}

export function importSaveCode(code: string): SaveData | null {
  try {
    const binary = window.atob(code.trim());
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const save = readSave(new TextDecoder().decode(bytes));
    if (save) writeSave(save);
    return save;
  } catch {
    return null;
  }
}
