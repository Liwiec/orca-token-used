import { assert, describe, test } from 'orca/testing'
import { buildDashboardSnapshot } from './aggregator'
import { createEmptySessionState, type SessionTranscriptState } from './parsers'
import { baseModelLabel, PricingEngine } from './pricing'
import type { AgentKind } from './protocol'
import { computeLocalRollingUsage } from './quotas'

const NOW = new Date(2026, 11, 20, 12, 0, 0).getTime()
const HOUR = 3_600_000

function session(agent: AgentKind, model: string, total: number, timestampMs = NOW - HOUR): SessionTranscriptState {
  const id = `${agent}-${model.replace('/', '-')}`
  const s = createEmptySessionState(id, agent, `/tmp/${id}.jsonl`)
  s.latestModel = model
  s.turnsByKey.set('t', {
    turnKey: 't', timestampMs, input: total, output: 0, reasoning: 0, cacheRead: 0,
    cacheWrite: 0, total, durationSec: null, tps: null, model, explicitCostUsd: null
  })
  s.updatedAtMs = timestampMs
  s.lastMtimeMs = timestampMs
  return s
}

function snapshot(sessions: SessionTranscriptState[]) {
  return buildDashboardSnapshot(
    sessions,
    { byNativeId: new Map(), accountHomes: new Map() },
    new PricingEngine(),
    { focusedPath: null, focusedName: null, focusedBranch: null, liveAgents: [] },
    NOW
  )
}

describe('Usage grouped by model, not by reasoning level', () => {
  test('drops only a trailing reasoning level, and only for Antigravity', () => {
    for (const level of ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']) {
      assert.equal(baseModelLabel('antigravity', `gemini-4-neon-${level}`), 'gemini-4-neon')
    }
    assert.equal(baseModelLabel('antigravity', 'gemini-3.5-flash-lite'), 'gemini-3.5-flash-lite')
    assert.equal(baseModelLabel('antigravity', '-high'), '-high', 'A label is never emptied')
    assert.equal(baseModelLabel('codex', 'gpt-5.1-codex-max'), 'gpt-5.1-codex-max')
    assert.equal(baseModelLabel('claude', 'mistralai/mistral-medium'), 'mistralai/mistral-medium')
  })

  test('merges levels in the period views and keeps them in Sessions', () => {
    const snap = snapshot([
      session('antigravity', 'gemini-4-neon-high', 100),
      session('antigravity', 'gemini-4-neon-medium', 200),
      session('antigravity', 'gemini-4-neon-low', 300),
      session('claude', 'mistral-medium', 50)
    ])
    const { byModel, byAgent } = snap.periods.all.month
    assert.deepEqual(byModel?.map((r) => [r.modelLabel, r.tokens.total]), [['gemini-4-neon', 600], ['mistral-medium', 50]])
    assert.equal(byAgent.find((r) => r.agent === 'antigravity')?.topModel, 'gemini-4-neon')
    assert.equal(byAgent.find((r) => r.agent === 'claude')?.topModel, 'mistral-medium')
    const labels = snap.sessions.filter((s) => s.agent === 'antigravity').map((s) => s.modelLabel)
    assert.deepEqual(labels.sort(), ['gemini-4-neon-high', 'gemini-4-neon-low', 'gemini-4-neon-medium'])
  })

  test('takes the provider of an agent from its top model after grouping', () => {
    const snap = snapshot([
      session('antigravity', 'claude-opus-5-5', 600),
      session('antigravity', 'gemini-4-neon-high', 400),
      session('antigravity', 'gemini-4-neon-medium', 400)
    ])
    const row = snap.periods.all.month.byAgent.find((r) => r.agent === 'antigravity')
    assert.equal(row?.topModel, 'gemini-4-neon')
    assert.equal(row?.providerLabel, 'Google')
  })

  test('drops the level from the fallback model of a period without turns', () => {
    const threeDaysAgo = NOW - 72 * HOUR
    const { day } = snapshot([
      session('antigravity', 'gemini-4-neon-high', 100, threeDaysAgo),
      session('claude', 'mistral-medium', 100, threeDaysAgo)
    ]).periods.all
    const antigravity = day.byAgent.find((r) => r.agent === 'antigravity')
    assert.equal(antigravity?.tokens.total, 0)
    assert.equal(antigravity?.topModel, 'gemini-4-neon')
    assert.equal(day.byAgent.find((r) => r.agent === 'claude')?.topModel, 'mistral-medium')
  })

  test('merges levels in the 7-day model mix of Quotas', () => {
    const usage = computeLocalRollingUsage(
      [
        session('antigravity', 'gemini-4-neon-high', 100),
        session('antigravity', 'gemini-4-neon-medium', 200),
        session('antigravity', 'claude-opus-5-5', 100),
        session('claude', 'mistral-medium', 100)
      ],
      new PricingEngine(),
      NOW
    )
    assert.deepEqual(usage.antigravity.modelMix7d, [
      { model: 'gemini-4-neon', totalTokens: 300, pct: 75 },
      { model: 'claude-opus-5-5', totalTokens: 100, pct: 25 }
    ])
    assert.deepEqual(usage.claude.modelMix7d, [{ model: 'mistral-medium', totalTokens: 100, pct: 100 }])
  })
})
