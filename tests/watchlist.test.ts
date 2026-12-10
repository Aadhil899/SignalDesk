import { describe, expect, it } from 'vitest'
import { loadWatchlist, saveWatchlist, WATCHLIST_STORAGE_KEY } from '@/lib/client/watchlist'
import { sampleReport } from './helpers/report'

function createStorage(initial: string | null = null) {
  let value = initial
  let key = ''
  return {
    getItem: (_key: string) => value,
    setItem: (nextKey: string, next: string) => {
      key = nextKey
      value = next
    },
    get value() {
      return value
    },
    get key() {
      return key
    },
  }
}

describe('saved watchlist', () => {
  it('round-trips validated research reports', () => {
    const storage = createStorage()
    expect(saveWatchlist(storage, [sampleReport])).toBeNull()
    const loaded = loadWatchlist(storage)

    expect(storage.key).toBe(WATCHLIST_STORAGE_KEY)
    expect(loaded).toMatchObject({ canPersist: true, warning: null, reports: [{ company: { symbol: 'TCS' } }] })
  })

  it('preserves valid reports and warns rather than overwriting when some entries are invalid', () => {
    const storage = createStorage(JSON.stringify([sampleReport, { invalid: true }]))
    const loaded = loadWatchlist(storage)

    expect(loaded.reports.map((report) => report.company.symbol)).toEqual(['TCS'])
    expect(loaded.canPersist).toBe(false)
    expect(loaded.warning).toMatch(/1 saved report/)
  })

  it('surfaces storage errors', () => {
    const unavailable = {
      getItem: () => {
        throw new Error('denied')
      },
    }
    expect(loadWatchlist(unavailable).warning).toMatch(/denied/)
    expect(
      saveWatchlist(
        {
          setItem: () => {
            throw new Error('quota')
          },
        },
        [sampleReport],
      ),
    ).toMatch(/quota/)
  })
})
