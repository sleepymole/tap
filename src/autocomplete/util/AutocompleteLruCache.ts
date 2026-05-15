// In-memory LRU cache for autocomplete (replaces SQLite-backed cache)

export default class AutocompleteLruCache {
  private cache = new Map<string, string>();
  private maxSize: number;

  constructor(maxSize = 1000) {
    this.maxSize = maxSize;
  }

  static async get(): Promise<AutocompleteLruCache> {
    return new AutocompleteLruCache();
  }

  async get(prefix: string): Promise<string | undefined> {
    // Try exact match first
    const exact = this.cache.get(prefix);
    if (exact !== undefined) return exact;

    // Try longest prefix match
    let bestKey: string | undefined;
    let bestLen = 0;
    for (const [key, value] of this.cache) {
      if (prefix.startsWith(key) && key.length > bestLen) {
        // Check if the completion starts with the remaining characters
        const remaining = prefix.slice(key.length);
        if (value.startsWith(remaining)) {
          bestKey = key;
          bestLen = key.length;
        }
      }
    }

    if (bestKey !== undefined) {
      const value = this.cache.get(bestKey)!;
      const remaining = prefix.slice(bestKey.length);
      return value.slice(remaining.length);
    }

    return undefined;
  }

  async put(prefix: string, completion: string): Promise<void> {
    if (this.cache.size >= this.maxSize) {
      // Delete oldest entry (first key in map)
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) this.cache.delete(firstKey);
    }
    this.cache.set(prefix, completion);
  }

  async close(): Promise<void> {
    this.cache.clear();
  }
}
