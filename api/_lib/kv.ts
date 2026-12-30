import { Redis } from '@upstash/redis';

export interface KvStore {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, ttlSec: number): Promise<void>;
  del(key: string): Promise<void>;
  sadd(key: string, member: string): Promise<void>;
  srem(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
  rpush(key: string, value: unknown, ttlSec: number): Promise<void>;
  lrangeAndClear<T>(key: string): Promise<T[]>;
}

export class RedisNotConfiguredError extends Error {
  constructor() {
    super(
      'Online režim čeká na připojení Upstash Redis (Free) ve Vercel Storage.',
    );
    this.name = 'RedisNotConfiguredError';
  }
}

class UpstashKvStore implements KvStore {
  private readonly redis: Redis;

  constructor(url: string, token: string) {
    this.redis = new Redis({ url, token });
  }

  async get<T>(key: string): Promise<T | null> {
    const value = await this.redis.get<T>(key);
    return value ?? null;
  }

  async set(key: string, value: unknown, ttlSec: number): Promise<void> {
    await this.redis.set(key, value, { ex: ttlSec });
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async sadd(key: string, member: string): Promise<void> {
    await this.redis.sadd(key, member);
  }

  async srem(key: string, member: string): Promise<void> {
    await this.redis.srem(key, member);
  }

  async smembers(key: string): Promise<string[]> {
    const members = await this.redis.smembers(key);
    return Array.isArray(members) ? members : [];
  }

  async rpush(key: string, value: unknown, ttlSec: number): Promise<void> {
    const pipeline = this.redis.pipeline();
    pipeline.rpush(key, JSON.stringify(value));
    pipeline.expire(key, ttlSec);
    await pipeline.exec();
  }

  async lrangeAndClear<T>(key: string): Promise<T[]> {
    const pipeline = this.redis.pipeline();
    pipeline.lrange(key, 0, -1);
    pipeline.del(key);
    const results = await pipeline.exec();
    const rawList = results[0];
    if (!Array.isArray(rawList)) return [];
    const parsed: T[] = [];
    for (const item of rawList) {
      if (typeof item === 'string') {
        parsed.push(JSON.parse(item) as T);
      } else if (item && typeof item === 'object') {
        parsed.push(item as T);
      }
    }
    return parsed;
  }
}

interface MemoryEntry {
  value: unknown;
  expiresAt: number;
}

export class MemoryKvStore implements KvStore {
  private readonly values = new Map<string, MemoryEntry>();
  private readonly sets = new Map<string, Set<string>>();
  private readonly lists = new Map<
    string,
    { items: unknown[]; expiresAt: number }
  >();

  private readValue(key: string): unknown {
    const entry = this.values.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      this.values.delete(key);
      return null;
    }
    return entry.value;
  }

  async get<T>(key: string): Promise<T | null> {
    const value = this.readValue(key);
    if (value === null) return null;
    return structuredClone(value) as T;
  }

  async set(key: string, value: unknown, ttlSec: number): Promise<void> {
    this.values.set(key, {
      value: structuredClone(value),
      expiresAt: Date.now() + ttlSec * 1000,
    });
  }

  async del(key: string): Promise<void> {
    this.values.delete(key);
    this.lists.delete(key);
    this.sets.delete(key);
  }

  async sadd(key: string, member: string): Promise<void> {
    let set = this.sets.get(key);
    if (!set) {
      set = new Set();
      this.sets.set(key, set);
    }
    set.add(member);
  }

  async srem(key: string, member: string): Promise<void> {
    this.sets.get(key)?.delete(member);
  }

  async smembers(key: string): Promise<string[]> {
    return [...(this.sets.get(key) ?? [])];
  }

  async rpush(key: string, value: unknown, ttlSec: number): Promise<void> {
    const now = Date.now();
    let list = this.lists.get(key);
    if (!list || now >= list.expiresAt) {
      list = { items: [], expiresAt: now + ttlSec * 1000 };
      this.lists.set(key, list);
    }
    list.items.push(structuredClone(value));
    list.expiresAt = now + ttlSec * 1000;
  }

  async lrangeAndClear<T>(key: string): Promise<T[]> {
    const list = this.lists.get(key);
    this.lists.delete(key);
    if (!list || Date.now() >= list.expiresAt) return [];
    return structuredClone(list.items) as T[];
  }
}

let cachedStore: KvStore | null = null;

export function getKvStore(): KvStore {
  if (cachedStore) return cachedStore;
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (url && token) {
    cachedStore = new UpstashKvStore(url, token);
    return cachedStore;
  }
  if (process.env.VERCEL) {
    throw new RedisNotConfiguredError();
  }
  cachedStore = new MemoryKvStore();
  return cachedStore;
}
