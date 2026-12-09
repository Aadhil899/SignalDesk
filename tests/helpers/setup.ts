import { afterEach } from 'vitest'

// Component tests opt in to jsdom with `// @vitest-environment jsdom`; cleanup only applies there.
afterEach(async () => {
  if (typeof document !== 'undefined') {
    const { cleanup } = await import('@testing-library/react')
    cleanup()
  }
})
