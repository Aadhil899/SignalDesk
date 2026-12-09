import 'server-only'

interface Entry<T> {
  value: T
  expiresAt: number
}

/**
 * Small TTL cache with in-flight de-duplication: concurrent callers for the
 * same key share one upstream request instead of fanning out.
 * Values carry their own `fetchedAt` so the UI can show data age honestly.
 */
export class TtlCache<T> {
  private readonly entries = new Map<string, Entry<T>>()
  private readonly inflight = new Map<string, Promise<T>>()

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 200,
  ) {}

  async getOrLoad(key: string, load: () => Promise<T>): Promise<T> {
    const cached = this.entries.get(key)
    if (cached && cached.expiresAt > Date.now()) return cached.value

    const pending = this.inflight.get(key)
    if (pending) return pending

    const request = load()
      .then((value) => {
        this.set(key, value)
        return value
      })
      .finally(() => this.inflight.delete(key))

    this.inflight.set(key, request)
    return request
  }

  private set(key: string, value: T) {
    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value
      if (oldestKey !== undefined) this.entries.delete(oldestKey)
    }
    this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs })
  }
}
