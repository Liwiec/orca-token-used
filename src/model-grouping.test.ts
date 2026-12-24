import { assert, describe, test } from 'orca/testing'
import { buildDashboardSnapshot } from './aggregator'
import { createEmptySessionState } from './parsers'
import { baseModelLabel, PricingEngine } from './pricing'

describe('Usage grouped by model, not by reasoning level', () => {
  test('drops only a trailing reasoning level', () => {
    assert.equal(baseModelLabel('gemini-4-neon-high'), 'gemini-4-neon')
    assert.equal(baseModelLabel('gemini-4-neon-medium'), 'gemini-4-neon')
    for (const id of ['gpt-5.1-codex-max', 'gpt-5-mini', 'claude-opus-5-5', 'gemini-3.5-flash-lite']) {
      assert.equal(baseModelLabel(id), id)
    }
  })

  test('merges levels in the period views and keeps them in Sessions', () => {
    const now = new Date(2026, 11, 20, 12, 0, 0).getTime()
    const sessions = ['high', 'medium', 'low'].map((level, i) => {
      const s = createEmptySessionState(`s-${level}`, 'antigravity', `/tmp/${level}.jsonl`)
      const model = `gemini-4-neon-${level}`
      const total = 100 * (i + 1)
      s.latestModel = model
      s.turnsByKey.set('t', {
        turnKey: 't', timestampMs: now - 3_600_000, input: total, output: 0, reasoning: 0, cacheRead: 0,
        cacheWrite: 0, total, durationSec: null, tps: null, model, explicitCostUsd: null
      })
      s.updatedAtMs = now
      s.lastMtimeMs = now
      return s
    })
    const snap = buildDashboardSnapshot(
      sessions,
      { byNativeId: new Map(), accountHomes: new Map() },
      new PricingEngine(),
      { focusedPath: null, focusedName: null, focusedBranch: null, liveAgents: [] },
      now
    )
    const { byModel, byAgent } = snap.periods.all.month
    assert.deepEqual(byModel?.map((r) => [r.modelLabel, r.tokens.total]), [['gemini-4-neon', 600]])
    assert.equal(byAgent.find((r) => r.agent === 'antigravity')?.topModel, 'gemini-4-neon')
    assert.match(snap.sessions[0]?.modelLabel ?? '', /-(high|medium|low)$/)
  })
})
