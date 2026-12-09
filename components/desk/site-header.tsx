import { ScaleIcon } from 'lucide-react'

export function SiteHeader() {
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 md:px-6">
        <div className="flex items-center gap-2">
          <ScaleIcon className="size-5 text-primary" aria-hidden="true" />
          <span className="font-semibold tracking-tight">Signal Desk</span>
        </div>
        <span className="rounded-md bg-caution px-2 py-1 font-mono text-xs font-medium text-caution-foreground">
          Paper trading · Education only
        </span>
      </div>
    </header>
  )
}
