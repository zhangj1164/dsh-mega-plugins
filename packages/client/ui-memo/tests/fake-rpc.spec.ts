import { describe, expect, it } from 'vitest'
import { createFakeRpc, isoWeekId } from './fake-rpc.ts'
import type { MemoAnalysisPeriod } from '../src/client/logic.ts'

/** The period entries the fake answers with, unwrapped from both envelopes. */
async function periods(rpc: ReturnType<typeof createFakeRpc>, period: MemoAnalysisPeriod): Promise<{ label: string; current: boolean }[]> {
  const envelope = await rpc.call('memo', 'memo/listPeriods', { args: { request: { period, limit: 4 } } }) as {
    value: { value: { label: string; current: boolean }[] }
  }
  return envelope.value.value
}

describe('fake memo host period labels', () => {
  it('anchors the current period on the Thursday of the week that contains now', async () => {
    // Saturday. The forward-only Thursday finder used to jump to next week, so
    // the fake labelled the current week, month, and quarter with the following
    // period and every seeded week fell one label short.
    const now = new Date(2026, 11, 5, 12, 0, 0)
    const rpc = createFakeRpc({ now })

    const week = await periods(rpc, 'week')
    expect(week.find(entry => entry.current)?.label).toBe('2026-W49')
    expect(week.find(entry => entry.current)?.label).toBe(isoWeekId(now))

    expect((await periods(rpc, 'month')).find(entry => entry.current)?.label).toBe('2026-12')
    expect((await periods(rpc, 'quarter')).find(entry => entry.current)?.label).toBe('2026-Q4')
  })

  it('keeps a Thursday itself on its own week', async () => {
    const now = new Date(2026, 11, 3, 12, 0, 0)
    const rpc = createFakeRpc({ now })
    expect((await periods(rpc, 'week')).find(entry => entry.current)?.label).toBe(isoWeekId(now))
  })

  it('keeps a Sunday on the week that just ended, not the one starting tomorrow', async () => {
    const now = new Date(2026, 11, 6, 12, 0, 0)
    const rpc = createFakeRpc({ now })
    expect((await periods(rpc, 'week')).find(entry => entry.current)?.label).toBe('2026-W49')
  })
})
