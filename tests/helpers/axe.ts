import { axe } from 'jest-axe'
import { expect } from 'vitest'

/** Runs axe-core on a rendered container and fails with the list of violations, if any. */
export async function expectNoAxeViolations(container: Element): Promise<void> {
  const { violations } = await axe(container)
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
}
