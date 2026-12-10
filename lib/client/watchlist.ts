import { researchReportSchema } from '@/lib/schemas'
import type { ResearchReport } from '@/lib/types'

export const WATCHLIST_STORAGE_KEY = 'signal-desk.watchlist.v1'

export function loadWatchlist(storage: Pick<Storage, 'getItem'>): {
  reports: ResearchReport[]
  canPersist: boolean
  warning: string | null
} {
  try {
    const saved = storage.getItem(WATCHLIST_STORAGE_KEY)
    if (!saved) return { reports: [], canPersist: true, warning: null }

    const decoded: unknown = JSON.parse(saved)
    if (!Array.isArray(decoded)) {
      return { reports: [], canPersist: false, warning: 'Saved watchlist data has an invalid format and was not overwritten.' }
    }

    const reports: ResearchReport[] = []
    let skipped = 0
    for (const entry of decoded) {
      const parsed = researchReportSchema.safeParse(entry)
      if (parsed.success) reports.push(parsed.data)
      else skipped++
    }
    return {
      reports,
      canPersist: skipped === 0,
      warning: skipped > 0 ? `${skipped} saved report(s) could not be loaded and were skipped.` : null,
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown storage error'
    return { reports: [], canPersist: false, warning: `Saved watchlist could not be read: ${reason}` }
  }
}

export function saveWatchlist(storage: Pick<Storage, 'setItem'>, reports: readonly ResearchReport[]): string | null {
  try {
    storage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(reports))
    return null
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown storage error'
    return `Watchlist changes could not be saved in this browser: ${reason}`
  }
}
