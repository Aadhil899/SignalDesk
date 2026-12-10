import { CheckIcon, LoaderIcon } from 'lucide-react'
import type { ResearchStage } from '@/lib/types'
import { cn } from '@/lib/utils'

export const STAGES: { id: ResearchStage; label: string }[] = [
  { id: 'gather', label: 'Fetching live prices and news' },
  { id: 'screen', label: 'Screening for hype, rumours and hidden instructions' },
  { id: 'debate', label: 'Bull, bear and quant analysts arguing' },
  { id: 'verify', label: 'Checking every quote against its source' },
  { id: 'rebuttal', label: 'Bull and bear respond to verified claims' },
  { id: 'judge', label: 'Judge weighing the verified evidence' },
]

export function StageProgress({ stage }: { stage: ResearchStage | null }) {
  const activeIndex = stage ? STAGES.findIndex((s) => s.id === stage) : -1
  return (
    <ol className="flex flex-col gap-2 rounded-xl border bg-card p-4" aria-label="Research progress">
      {STAGES.map((s, i) => {
        const state = i < activeIndex ? 'done' : i === activeIndex ? 'active' : 'pending'
        return (
          <li key={s.id} className={cn('flex items-center gap-3 text-sm', state === 'pending' && 'text-muted-foreground')}>
            <span className="flex size-5 items-center justify-center" aria-hidden="true">
              {state === 'done' && <CheckIcon className="size-4 text-primary" />}
              {state === 'active' && <LoaderIcon className="size-4 animate-spin text-primary" />}
              {state === 'pending' && <span className="size-1.5 rounded-full bg-muted-foreground" />}
            </span>
            <span className={cn(state === 'active' && 'font-medium')}>{s.label}</span>
            <span className="sr-only">{state === 'done' ? '(complete)' : state === 'active' ? '(in progress)' : '(waiting)'}</span>
          </li>
        )
      })}
    </ol>
  )
}
