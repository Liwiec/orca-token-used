import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'
import zlib from 'node:zlib'
import { buildDashboardSnapshot } from './aggregator'
import type { JournalIndex } from './journal'
import {
  applyCodexLines,
  createEmptySessionState,
  mergeSessionTranscriptStates,
  type SessionTranscriptState
} from './parsers'
import { PricingEngine } from './pricing'
import { computeLocalRollingUsage } from './quotas'
import { extractCodexUuidFromFilename, TranscriptScanner } from './scanner'

function emptyJournal(): JournalIndex {
  return {
    byNativeId: new Map(),
    accountHomes: new Map()
  }
}

function makeCodexLine(params: {
  timestamp: string
  cumulativeTotal: number
  input: number
  output: number
  reasoning?: number
  cachedInput?: number
  cacheWrite?: number
}): string {
  const reasoning = params.reasoning ?? 0
  const cachedInput = params.cachedInput ?? 0
  const cacheWrite = params.cacheWrite ?? 0
  return JSON.stringify({
    timestamp: params.timestamp,
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: {
        total_token_usage: { total_tokens: params.cumulativeTotal },
        last_token_usage: {
          input_tokens: params.input + cachedInput,
          cached_input_tokens: cachedInput,
          cache_write_input_tokens: cacheWrite,
          output_tokens: params.output + reasoning,
          reasoning_output_tokens: reasoning
        }
      }
    }
  })
}

function makeCodexSessionMeta(sessionId: string, timestamp: string, cwd = '/repo/app'): string {
  return JSON.stringify({
    timestamp,
    type: 'session_meta',
    payload: { id: sessionId, cwd, originator: 'codex_cli_rs' }
  })
}

function makeCodexTurnContext(model: string, timestamp: string): string {
  return JSON.stringify({
    timestamp,
    type: 'turn_context',
    payload: { model }
  })
}

function buildCodexState(
  sessionId: string,
  filePath: string,
  lines: string[],
  opts?: { lastSizeBytes?: number; orcaObserved?: boolean }
): SessionTranscriptState {
  const st = createEmptySessionState(sessionId, 'codex', filePath)
  applyCodexLines(st, lines)
  st.lastSizeBytes = opts?.lastSizeBytes ?? lines.join('\n').length
  st.lastMtimeMs = st.updatedAtMs
  if (opts?.orcaObserved !== undefined) st.orcaObserved = opts.orcaObserved
  return st
}

describe('Issue #46: Codex multi-rollout session merging across Stats and Quotas', () => {
  const now = Date.parse('2026-04-15T12:00:00.000Z')
  const pricing = new PricingEngine()
  const runtime = {
    focusedId: null,
    focusedProject: null,
    focusedName: null,
    focusedBranch: null,
    focusedPath: null,
    liveAgents: []
  }

  test('#46 Positive 1: merges non-overlapping multi-rollout segments consistently in Stats and Quotas', () => {
    const sid = '01961234-5678-7abc-def0-1234567890ab'
    const fileA = buildCodexState(sid, `/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-00-00-${sid}_seg1.jsonl`, [
      makeCodexSessionMeta(sid, '2026-04-15T10:00:00.000Z'),
      makeCodexTurnContext('gpt-5-codex', '2026-04-15T10:00:01.000Z'),
      makeCodexLine({ timestamp: '2026-04-15T10:00:10.000Z', cumulativeTotal: 100, input: 80, output: 20 }),
      JSON.stringify({ timestamp: '2026-04-15T10:00:11.000Z', type: 'event_msg', payload: { type: 'task_complete' } })
    ])
    const fileB = buildCodexState(sid, `/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-30-00-${sid}_seg2.jsonl`, [
      makeCodexSessionMeta(sid, '2026-04-15T10:30:00.000Z'),
      makeCodexTurnContext('gpt-5.2-codex', '2026-04-15T10:30:01.000Z'),
      JSON.stringify({ timestamp: '2026-04-15T10:30:02.000Z', type: 'event_msg', payload: { type: 'task_started' } }),
      makeCodexLine({ timestamp: '2026-04-15T10:30:10.000Z', cumulativeTotal: 160, input: 40, output: 20 })
    ], { orcaObserved: true })

    const origASize = fileA.turnsByKey.size
    const origBSize = fileB.turnsByKey.size

    const merged = mergeSessionTranscriptStates([fileA, fileB])
    assert.equal(merged.length, 1)
    assert.equal(merged[0].latestModel, 'gpt-5.2-codex')
    assert.equal(merged[0].lastEventState, 'working')
    assert.equal(merged[0].createdAtMs, Date.parse('2026-04-15T10:00:00.000Z'))
    assert.equal(merged[0].updatedAtMs, Date.parse('2026-04-15T10:30:10.000Z'))

    const dash = buildDashboardSnapshot([fileA, fileB], emptyJournal(), pricing, runtime, now)
    const quota = computeLocalRollingUsage([fileA, fileB], pricing, now)

    assert.equal(dash.periods.all.day.tokens.total, 160)
    assert.equal(quota.codex.window7d.totalTokens, 160)
    assert.equal(quota.codex.window5h.totalTokens, 160)
    assert.equal(dash.sessionsAll?.[0]?.modelLabel, 'gpt-5.2-codex')
    assert.equal(dash.periods.all.day.provenance?.orca.tokens, 160)
    // Pure merge: must not mutate input states
    assert.equal(fileA.turnsByKey.size, origASize)
    assert.equal(fileB.turnsByKey.size, origBSize)
    assert.equal(fileA.orcaObserved, undefined)
  })

  test('#46 Positive 2: deduplicates overlapping prefix across multi-rollout files', () => {
    const sid = '01961234-5678-7abc-def0-1234567890ac'
    const fileA = buildCodexState(sid, `/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-00-00-${sid}_seg1.jsonl`, [
      makeCodexSessionMeta(sid, '2026-04-15T10:00:00.000Z'),
      makeCodexTurnContext('gpt-5-codex', '2026-04-15T10:00:01.000Z'),
      makeCodexLine({ timestamp: '2026-04-15T10:00:10.000Z', cumulativeTotal: 100, input: 80, output: 20 })
    ])
    const fileB = buildCodexState(sid, `/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-15-00-${sid}_seg2.jsonl`, [
      makeCodexSessionMeta(sid, '2026-04-15T10:00:00.000Z'),
      makeCodexTurnContext('gpt-5-codex', '2026-04-15T10:00:01.000Z'),
      makeCodexLine({ timestamp: '2026-04-15T10:00:10.000Z', cumulativeTotal: 100, input: 80, output: 20 }),
      makeCodexLine({ timestamp: '2026-04-15T10:15:10.000Z', cumulativeTotal: 160, input: 40, output: 20 })
    ])

    const dash = buildDashboardSnapshot([fileA, fileB], emptyJournal(), pricing, runtime, now)
    const quota = computeLocalRollingUsage([fileA, fileB], pricing, now)

    assert.equal(dash.periods.all.day.tokens.total, 160)
    assert.equal(quota.codex.window7d.totalTokens, 160)
  })

  test('#46 Positive 3: deduplicates cross-file replayed heartbeat with +90s timestamp', () => {
    const sid = '01961234-5678-7abc-def0-1234567890ad'
    const fileA = buildCodexState(sid, `/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-00-00-${sid}_seg1.jsonl`, [
      makeCodexSessionMeta(sid, '2026-04-15T10:00:00.000Z'),
      makeCodexTurnContext('gpt-5-codex', '2026-04-15T10:00:01.000Z'),
      makeCodexLine({ timestamp: '2026-04-15T10:00:10.000Z', cumulativeTotal: 100, input: 80, output: 20 })
    ])
    const fileB = buildCodexState(sid, `/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-01-40-${sid}_seg2.jsonl`, [
      makeCodexSessionMeta(sid, '2026-04-15T10:01:40.000Z'),
      makeCodexTurnContext('gpt-5-codex', '2026-04-15T10:01:40.000Z'),
      // Same cumulativeTotal and last_token_usage replayed 90 seconds later
      makeCodexLine({ timestamp: '2026-04-15T10:01:40.000Z', cumulativeTotal: 100, input: 80, output: 20 })
    ])

    const dash = buildDashboardSnapshot([fileA, fileB], emptyJournal(), pricing, runtime, now)
    const quota = computeLocalRollingUsage([fileA, fileB], pricing, now)
    const merged = mergeSessionTranscriptStates([fileB, fileA])

    assert.equal(dash.periods.all.day.tokens.total, 100)
    assert.equal(quota.codex.window7d.totalTokens, 100)
    assert.equal(merged.length, 1)
    assert.equal(merged[0].turnsByKey.size, 1)
    assert.equal(
      merged[0].turnsByKey.get('codex-100')?.timestampMs,
      Date.parse('2026-04-15T10:00:10.000Z'),
      'Deduplicated replayed heartbeat must keep the earlier original event timestamp'
    )
    assert.equal(merged[0].createdAtMs, Date.parse('2026-04-15T10:00:00.000Z'))
    assert.equal(merged[0].updatedAtMs, Date.parse('2026-04-15T10:01:40.000Z'))
  })

  test('#46 Positive 4: preserves colliding cumulativeTotal after reset when usage fingerprint differs', () => {
    const sid = '01961234-5678-7abc-def0-1234567890ae'
    const fileA = buildCodexState(sid, `/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-00-00-${sid}_seg1.jsonl`, [
      makeCodexSessionMeta(sid, '2026-04-15T10:00:00.000Z'),
      makeCodexTurnContext('gpt-5-codex', '2026-04-15T10:00:01.000Z'),
      makeCodexLine({ timestamp: '2026-04-15T10:00:10.000Z', cumulativeTotal: 100, input: 80, output: 20 }),
      makeCodexLine({ timestamp: '2026-04-15T10:05:10.000Z', cumulativeTotal: 500, input: 300, output: 100 })
    ])
    const fileB = buildCodexState(sid, `/home/.codex/sessions/2026/04/15/rollout-2026-04-15T11-00-00-${sid}_seg2.jsonl`, [
      makeCodexSessionMeta(sid, '2026-04-15T11:00:00.000Z'),
      makeCodexTurnContext('gpt-5-codex', '2026-04-15T11:00:01.000Z'),
      // Cumulative counter reset to 100, but different input/output composition
      makeCodexLine({ timestamp: '2026-04-15T11:00:10.000Z', cumulativeTotal: 100, input: 60, output: 40 })
    ])

    const dashAB = buildDashboardSnapshot([fileA, fileB], emptyJournal(), pricing, runtime, now)
    const quotaAB = computeLocalRollingUsage([fileA, fileB], pricing, now)
    const dashBA = buildDashboardSnapshot([fileB, fileA], emptyJournal(), pricing, runtime, now)
    const quotaBA = computeLocalRollingUsage([fileB, fileA], pricing, now)

    assert.equal(dashAB.periods.all.day.tokens.total, 600)
    assert.equal(quotaAB.codex.window7d.totalTokens, 600)
    assert.equal(dashBA.periods.all.day.tokens.total, 600)
    assert.equal(quotaBA.codex.window7d.totalTokens, 600)
  })

  test('#46 Negative 1: exact duplicate copy of the same rollout file does not double-count', () => {
    const sid = '01961234-5678-7abc-def0-1234567890af'
    const lines = [
      makeCodexSessionMeta(sid, '2026-04-15T10:00:00.000Z'),
      makeCodexTurnContext('gpt-5-codex', '2026-04-15T10:00:01.000Z'),
      makeCodexLine({ timestamp: '2026-04-15T10:00:10.000Z', cumulativeTotal: 100, input: 80, output: 20 })
    ]
    const copy1 = buildCodexState(sid, `/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-00-00-${sid}.jsonl`, lines)
    const copy2 = buildCodexState(sid, `/orca/codex-accounts/a1/sessions/2026/04/15/rollout-2026-04-15T10-00-00-${sid}.jsonl`, lines)

    const dash = buildDashboardSnapshot([copy1, copy2], emptyJournal(), pricing, runtime, now)
    const quota = computeLocalRollingUsage([copy1, copy2], pricing, now)

    assert.equal(dash.periods.all.day.tokens.total, 100)
    assert.equal(quota.codex.window7d.totalTokens, 100)
  })

  test('#46 Negative 2: preserves I-5 compacted single-winner protection while keeping non-overlapping distinct Codex compacted segments', () => {
    // Part A: Compacted copy (50,000) vs partial copy (1,500) must stay 50,000 (including for Codex same-rollout copy)
    const sameSid = '01961234-5678-7abc-def0-1234567890b0'
    const compactedSame = createEmptySessionState(
      sameSid,
      'codex',
      `/archive/rollout-2026-04-10T10-00-00-${sameSid}.jsonl`
    )
    compactedSame.createdAtMs = now - 5 * 86_400_000 - 3600_000
    compactedSame.updatedAtMs = now - 5 * 86_400_000
    compactedSame.lastSizeBytes = 100_000
    compactedSame.isCompacted = true
    compactedSame.turnsByKey.set('d0', {
      turnKey: 'd0',
      timestampMs: now - 5 * 86_400_000,
      input: 40_000,
      output: 10_000,
      reasoning: 0,
      cacheRead: 0,
      cacheWrite: 0,
      total: 50_000,
      durationSec: 100,
      tps: 100,
      model: 'gpt-5-codex',
      explicitCostUsd: null,
      turnCount: 50
    })

    const partialSame = createEmptySessionState(
      sameSid,
      'codex',
      `/partial/rollout-2026-04-10T10-00-00-${sameSid}.jsonl`
    )
    partialSame.createdAtMs = now - 4 * 86_400_000 - 10_000
    partialSame.updatedAtMs = now - 4 * 86_400_000
    partialSame.lastSizeBytes = 2000
    partialSame.turnsByKey.set('codex-1500', {
      turnKey: 'codex-1500',
      timestampMs: now - 4 * 86_400_000,
      input: 1200,
      output: 300,
      reasoning: 0,
      cacheRead: 0,
      cacheWrite: 0,
      total: 1500,
      durationSec: 2,
      tps: 150,
      model: 'gpt-5-codex',
      explicitCostUsd: null
    })

    const dashSame = buildDashboardSnapshot([partialSame, compactedSame], emptyJournal(), pricing, runtime, now)
    const quotaSame = computeLocalRollingUsage([partialSame, compactedSame], pricing, now)
    assert.equal(dashSame.periods.all.week.tokens.total, 50_000)
    assert.equal(quotaSame.codex.window7d.totalTokens, 50_000)

    // Part B: Two distinct Codex rollout segments on the same day with strictly non-overlapping intervals
    // both compacted to key `d0` must NOT overwrite each other
    const splitSid = '01961234-5678-7abc-def0-1234567890b1'
    const seg1 = createEmptySessionState(
      splitSid,
      'codex',
      `/home/.codex/sessions/2026/04/12/rollout-2026-04-12T08-00-00-${splitSid}_0196aaaa-1111-7111-8111-111111111111.jsonl`
    )
    seg1.createdAtMs = Date.parse('2026-04-12T08:00:00.000Z')
    seg1.updatedAtMs = Date.parse('2026-04-12T08:30:00.000Z')
    seg1.lastSizeBytes = 20_000
    seg1.isCompacted = true
    seg1.turnsByKey.set('d0', {
      turnKey: 'd0',
      timestampMs: Date.parse('2026-04-12T08:30:00.000Z'),
      input: 8_000,
      output: 2_000,
      reasoning: 0,
      cacheRead: 0,
      cacheWrite: 0,
      total: 10_000,
      durationSec: 20,
      tps: 100,
      model: 'gpt-5-codex',
      explicitCostUsd: null,
      turnCount: 10
    })

    const seg2 = createEmptySessionState(
      splitSid,
      'codex',
      `/home/.codex/sessions/2026/04/12/rollout-2026-04-12T14-00-00-${splitSid}_0196bbbb-2222-7222-8222-222222222222.jsonl`
    )
    seg2.createdAtMs = Date.parse('2026-04-12T14:00:00.000Z')
    seg2.updatedAtMs = Date.parse('2026-04-12T14:45:00.000Z')
    seg2.lastSizeBytes = 30_000
    seg2.isCompacted = true
    seg2.turnsByKey.set('d0', {
      turnKey: 'd0',
      timestampMs: Date.parse('2026-04-12T14:45:00.000Z'),
      input: 12_000,
      output: 3_000,
      reasoning: 0,
      cacheRead: 0,
      cacheWrite: 0,
      total: 15_000,
      durationSec: 30,
      tps: 100,
      model: 'gpt-5-codex',
      explicitCostUsd: null,
      turnCount: 15
    })

    const dashSplit = buildDashboardSnapshot([seg1, seg2], emptyJournal(), pricing, runtime, now)
    const quotaSplit = computeLocalRollingUsage([seg1, seg2], pricing, now)
    assert.equal(dashSplit.periods.all.week.tokens.total, 25_000)
    assert.equal(quotaSplit.codex.window7d.totalTokens, 25_000)
    assert.equal(quotaSplit.codex.window7d.turnCount, 25)

    // Part C: Overlapping distinct compacted segments must fall back to single-winner
    const seg2Overlap = createEmptySessionState(splitSid, 'codex', seg2.filePath)
    seg2Overlap.createdAtMs = Date.parse('2026-04-12T08:15:00.000Z')
    seg2Overlap.updatedAtMs = Date.parse('2026-04-12T09:00:00.000Z')
    seg2Overlap.lastSizeBytes = 30_000
    seg2Overlap.isCompacted = true
    seg2Overlap.turnsByKey.set('d0', {
      ...seg2.turnsByKey.get('d0')!,
      timestampMs: Date.parse('2026-04-12T09:00:00.000Z')
    })

    const dashOverlap = buildDashboardSnapshot([seg1, seg2Overlap], emptyJournal(), pricing, runtime, now)
    const quotaOverlap = computeLocalRollingUsage([seg1, seg2Overlap], pricing, now)
    assert.equal(dashOverlap.periods.all.week.tokens.total, 15_000)
    assert.equal(quotaOverlap.codex.window7d.totalTokens, 15_000)
  })

  test('#46 Filename parsing: extracts sessionId from .jsonl, .jsonl.zst, and <sessionId>_<rolloutId> names', () => {
    const sid = '01961234-5678-7abc-def0-1234567890ab'
    const rid = '01969999-aaaa-7bbb-cccc-fedcba987654'
    assert.equal(
      extractCodexUuidFromFilename(`/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-00-00-${sid}.jsonl`),
      sid
    )
    assert.equal(
      extractCodexUuidFromFilename(`/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-00-00-${sid}.jsonl.zst`),
      sid
    )
    assert.equal(
      extractCodexUuidFromFilename(`/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-00-00-${sid}_${rid}.jsonl`),
      sid
    )
    assert.equal(
      extractCodexUuidFromFilename(`/home/.codex/sessions/2026/04/15/rollout-2026-04-15T10-00-00-${sid}_${rid}.jsonl.zst`),
      sid
    )
    assert.equal(
      extractCodexUuidFromFilename(`C:\\Users\\alice\\.codex\\sessions\\2026\\04\\15\\rollout-2026-04-15T10-00-00-${sid}_${rid}.jsonl.zst`),
      sid
    )
  })
})

describe('Issue #47: Bounded streaming .jsonl.zst cold rollout support', () => {
  const now = Date.now()
  const yesterdayMs = now - 24 * 3600_000
  const iso = (ms: number) => new Date(ms).toISOString()
  const pricing = new PricingEngine()
  const runtime = {
    focusedId: null,
    focusedProject: null,
    focusedName: null,
    focusedBranch: null,
    focusedPath: null,
    liveAgents: []
  }

  function makeTempCodexEnv(): { root: string; homeDir: string; orcaDir: string; sessionsDir: string } {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-codex-zst-'))
    const homeDir = path.join(root, 'home')
    const orcaDir = path.join(root, 'orca')
    const sessionsDir = path.join(homeDir, '.codex', 'sessions', '2026', '04', '14')
    fs.mkdirSync(sessionsDir, { recursive: true })
    return { root, homeDir, orcaDir, sessionsDir }
  }

  function setFileMtime(fp: string, mtimeMs: number): void {
    const sec = mtimeMs / 1000
    ;(fs as unknown as { utimesSync(p: string, a: number, m: number): void }).utimesSync(fp, sec, sec)
  }

  test('#47 Positive 1: single-frame .jsonl.zst is counted in Stats & Quotas and cached via isUnchangedState without re-decompression', async () => {
    const env = makeTempCodexEnv()
    try {
      const sid = '01961234-5678-7abc-def0-222222222201'
      const zstPath = path.join(env.sessionsDir, `rollout-2026-04-14T10-00-00-${sid}.jsonl.zst`)
      const rawContent = [
        makeCodexSessionMeta(sid, iso(yesterdayMs - 20_000)),
        makeCodexTurnContext('gpt-5-codex', iso(yesterdayMs - 19_000)),
        makeCodexLine({ timestamp: iso(yesterdayMs - 10_000), cumulativeTotal: 100, input: 80, output: 20 })
      ].join('\n') + '\n'
      fs.writeFileSync(zstPath, zlib.zstdCompressSync(Buffer.from(rawContent, 'utf8')))
      setFileMtime(zstPath, yesterdayMs)

      let asyncDecompressCalls = 0
      const scanner = new TranscriptScanner({
        homeDir: env.homeDir,
        orcaAppDirs: [env.orcaDir],
        zstdSupport: {
          createZstdDecompress: (opts) => {
            asyncDecompressCalls++
            return zlib.createZstdDecompress(opts)
          }
        }
      })

      const sessions1 = await scanner.scanAsync({ forceFullDiscovery: true, now })
      assert.equal(asyncDecompressCalls, 1)

      const dash1 = buildDashboardSnapshot(sessions1, emptyJournal(), pricing, runtime, now)
      const quota1 = computeLocalRollingUsage(sessions1, pricing, now)
      assert.equal(dash1.periods.all.week.tokens.total, 100)
      assert.equal(quota1.codex.window7d.totalTokens, 100)

      // Second scan hits isUnchangedState(mtimeMs, sizeBytes) with zero re-decompression
      const sessions2 = await scanner.scanAsync({ forceFullDiscovery: true, now: now + 15_000 })
      assert.equal(asyncDecompressCalls, 1, 'Second scan must hit isUnchangedState and skip re-decompression')
      const dash2 = buildDashboardSnapshot(sessions2, emptyJournal(), pricing, runtime, now + 15_000)
      assert.equal(dash2.periods.all.week.tokens.total, 100)

      // Persisted historical cache hydration also avoids re-decompression across restarts
      const cachePayload = scanner.consumeHistoricalCacheSnapshot(now)
      assert.ok(cachePayload && Object.keys(cachePayload.files).length === 1)
      let hydratedDecompressCalls = 0
      const hydratedScanner = new TranscriptScanner({
        homeDir: env.homeDir,
        orcaAppDirs: [env.orcaDir],
        zstdSupport: {
          createZstdDecompress: (opts) => {
            hydratedDecompressCalls++
            return zlib.createZstdDecompress(opts)
          }
        }
      })
      hydratedScanner.hydrateHistoricalCache(cachePayload)
      const hydratedSessions = await hydratedScanner.scanAsync({ forceFullDiscovery: true, now })
      assert.equal(hydratedDecompressCalls, 0, 'Hydrated historical cache must prevent re-decompression')
      const hydratedDash = buildDashboardSnapshot(hydratedSessions, emptyJournal(), pricing, runtime, now)
      assert.equal(hydratedDash.periods.all.week.tokens.total, 100)

      // Sync scan() path also reads single-frame .jsonl.zst consistently
      const syncScanner = new TranscriptScanner({ homeDir: env.homeDir, orcaAppDirs: [env.orcaDir] })
      const syncSessions = syncScanner.scan({ forceFullDiscovery: true, now })
      const syncDash = buildDashboardSnapshot(syncSessions, emptyJournal(), pricing, runtime, now)
      assert.equal(syncDash.periods.all.week.tokens.total, 100)
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true })
    }
  })

  test('#47 Positive 2: concatenated multi-frame .jsonl.zst restores all frames in both async and sync scans', async () => {
    const env = makeTempCodexEnv()
    try {
      const sid = '01961234-5678-7abc-def0-222222222202'
      const zstPath = path.join(env.sessionsDir, `rollout-2026-04-14T10-00-00-${sid}.jsonl.zst`)
      const frame1 = zlib.zstdCompressSync(
        Buffer.from(
          [
            makeCodexSessionMeta(sid, iso(yesterdayMs - 20_000)),
            makeCodexTurnContext('gpt-5-codex', iso(yesterdayMs - 19_000)),
            makeCodexLine({ timestamp: iso(yesterdayMs - 10_000), cumulativeTotal: 100, input: 80, output: 20 })
          ].join('\n') + '\n',
          'utf8'
        )
      )
      const frame2 = zlib.zstdCompressSync(
        Buffer.from(
          makeCodexLine({ timestamp: iso(yesterdayMs - 5_000), cumulativeTotal: 160, input: 40, output: 20 }) + '\n',
          'utf8'
        )
      )
      fs.writeFileSync(zstPath, Buffer.concat([frame1, frame2]))
      setFileMtime(zstPath, yesterdayMs)

      const asyncScanner = new TranscriptScanner({ homeDir: env.homeDir, orcaAppDirs: [env.orcaDir] })
      const asyncSessions = await asyncScanner.scanAsync({ forceFullDiscovery: true, now })
      assert.equal(buildDashboardSnapshot(asyncSessions, emptyJournal(), pricing, runtime, now).periods.all.week.tokens.total, 160)
      assert.equal(computeLocalRollingUsage(asyncSessions, pricing, now).codex.window7d.totalTokens, 160)

      const syncScanner = new TranscriptScanner({ homeDir: env.homeDir, orcaAppDirs: [env.orcaDir] })
      const syncSessions = syncScanner.scan({ forceFullDiscovery: true, now })
      assert.equal(buildDashboardSnapshot(syncSessions, emptyJournal(), pricing, runtime, now).periods.all.week.tokens.total, 160)
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true })
    }
  })

  test('#47 Positive 3: plain .jsonl + .jsonl.zst coexistence (same-dir skips zst; cross-dir dedupes cleanly to 100)', async () => {
    // Same-directory coexistence
    const envSame = makeTempCodexEnv()
    try {
      const sid = '01961234-5678-7abc-def0-222222222203'
      const stem = `rollout-2026-04-14T10-00-00-${sid}`
      const rawContent = [
        makeCodexSessionMeta(sid, iso(yesterdayMs - 20_000)),
        makeCodexTurnContext('gpt-5-codex', iso(yesterdayMs - 19_000)),
        makeCodexLine({ timestamp: iso(yesterdayMs - 10_000), cumulativeTotal: 100, input: 80, output: 20 })
      ].join('\n') + '\n'
      const jsonlPath = path.join(envSame.sessionsDir, `${stem}.jsonl`)
      const zstPath = path.join(envSame.sessionsDir, `${stem}.jsonl.zst`)
      fs.writeFileSync(jsonlPath, rawContent, 'utf8')
      fs.writeFileSync(zstPath, zlib.zstdCompressSync(Buffer.from(rawContent, 'utf8')))
      setFileMtime(jsonlPath, yesterdayMs)
      setFileMtime(zstPath, yesterdayMs)

      let decompressCalls = 0
      const scanner = new TranscriptScanner({
        homeDir: envSame.homeDir,
        orcaAppDirs: [envSame.orcaDir],
        zstdSupport: {
          createZstdDecompress: (opts) => {
            decompressCalls++
            return zlib.createZstdDecompress(opts)
          }
        }
      })
      const sessions = await scanner.scanAsync({ forceFullDiscovery: true, now })
      assert.equal(decompressCalls, 0, 'Same-directory .jsonl sibling must skip decompressing .jsonl.zst')
      assert.equal(buildDashboardSnapshot(sessions, emptyJournal(), pricing, runtime, now).periods.all.week.tokens.total, 100)
      assert.equal(computeLocalRollingUsage(sessions, pricing, now).codex.window7d.totalTokens, 100)
    } finally {
      fs.rmSync(envSame.root, { recursive: true, force: true })
    }

    // Cross-directory coexistence (home .jsonl + orca account .jsonl.zst)
    const envCross = makeTempCodexEnv()
    try {
      const sid = '01961234-5678-7abc-def0-222222222204'
      const stem = `rollout-2026-04-14T10-00-00-${sid}`
      const rawContent = [
        makeCodexSessionMeta(sid, iso(yesterdayMs - 20_000)),
        makeCodexTurnContext('gpt-5-codex', iso(yesterdayMs - 19_000)),
        makeCodexLine({ timestamp: iso(yesterdayMs - 10_000), cumulativeTotal: 100, input: 80, output: 20 })
      ].join('\n') + '\n'
      const jsonlPath = path.join(envCross.sessionsDir, `${stem}.jsonl`)
      const accDir = path.join(envCross.orcaDir, 'codex-accounts', 'acct-1', 'sessions', '2026', '04', '14')
      fs.mkdirSync(accDir, { recursive: true })
      const zstPath = path.join(accDir, `${stem}.jsonl.zst`)
      fs.writeFileSync(jsonlPath, rawContent, 'utf8')
      fs.writeFileSync(zstPath, zlib.zstdCompressSync(Buffer.from(rawContent, 'utf8')))
      setFileMtime(jsonlPath, yesterdayMs)
      setFileMtime(zstPath, yesterdayMs)

      const scanner = new TranscriptScanner({ homeDir: envCross.homeDir, orcaAppDirs: [envCross.orcaDir] })
      const sessions = await scanner.scanAsync({ forceFullDiscovery: true, now })
      assert.equal(buildDashboardSnapshot(sessions, emptyJournal(), pricing, runtime, now).periods.all.week.tokens.total, 100)
      assert.equal(computeLocalRollingUsage(sessions, pricing, now).codex.window7d.totalTokens, 100)
    } finally {
      fs.rmSync(envCross.root, { recursive: true, force: true })
    }
  })

  test('#47 Negative 1: oversized bomb and truncated corrupt .jsonl.zst are safely skipped without affecting healthy siblings', async () => {
    const env = makeTempCodexEnv()
    try {
      const goodSid = '01961234-5678-7abc-def0-222222222205'
      const truncSid = '01961234-5678-7abc-def0-222222222206'
      const bombSid = '01961234-5678-7abc-def0-222222222207'

      const goodRaw = [
        makeCodexSessionMeta(goodSid, iso(yesterdayMs - 20_000)),
        makeCodexTurnContext('gpt-5-codex', iso(yesterdayMs - 19_000)),
        makeCodexLine({ timestamp: iso(yesterdayMs - 10_000), cumulativeTotal: 100, input: 80, output: 20 })
      ].join('\n') + '\n'
      const goodCompressed = zlib.zstdCompressSync(Buffer.from(goodRaw, 'utf8'))
      const goodPath = path.join(env.sessionsDir, `rollout-2026-04-14T10-00-00-${goodSid}.jsonl.zst`)
      fs.writeFileSync(goodPath, goodCompressed)
      setFileMtime(goodPath, yesterdayMs)

      // Truncated/corrupt frame
      const truncPath = path.join(env.sessionsDir, `rollout-2026-04-14T10-01-00-${truncSid}.jsonl.zst`)
      fs.writeFileSync(truncPath, goodCompressed.subarray(0, Math.max(4, goodCompressed.length - 6)))
      setFileMtime(truncPath, yesterdayMs)

      // High-compression-ratio bomb exceeding maxDecompressedBytes (32 KiB test cap, 256 KiB payload)
      const bombRaw =
        makeCodexSessionMeta(bombSid, iso(yesterdayMs - 20_000)) + '\n' +
        makeCodexLine({ timestamp: iso(yesterdayMs - 10_000), cumulativeTotal: 999, input: 900, output: 99 }) + '\n' +
        ('{"type":"noop","pad":"' + 'a'.repeat(4000) + '"}\n').repeat(64)
      const bombPath = path.join(env.sessionsDir, `rollout-2026-04-14T10-02-00-${bombSid}.jsonl.zst`)
      fs.writeFileSync(bombPath, zlib.zstdCompressSync(Buffer.from(bombRaw, 'utf8')))
      setFileMtime(bombPath, yesterdayMs)

      const asyncScanner = new TranscriptScanner({
        homeDir: env.homeDir,
        orcaAppDirs: [env.orcaDir],
        zstdSupport: { maxDecompressedBytes: 32 * 1024 }
      })
      const asyncSessions = await asyncScanner.scanAsync({ forceFullDiscovery: true, now })
      assert.equal(buildDashboardSnapshot(asyncSessions, emptyJournal(), pricing, runtime, now).periods.all.week.tokens.total, 100)
      assert.equal(asyncSessions.some((s) => s.sessionId === bombSid), false)
      assert.equal(asyncSessions.some((s) => s.sessionId === truncSid), false)

      const syncScanner = new TranscriptScanner({
        homeDir: env.homeDir,
        orcaAppDirs: [env.orcaDir],
        zstdSupport: { maxDecompressedBytes: 32 * 1024 }
      })
      const syncSessions = syncScanner.scan({ forceFullDiscovery: true, now })
      assert.equal(buildDashboardSnapshot(syncSessions, emptyJournal(), pricing, runtime, now).periods.all.week.tokens.total, 100)
      assert.equal(syncSessions.some((s) => s.sessionId === bombSid), false)
      assert.equal(syncSessions.some((s) => s.sessionId === truncSid), false)
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true })
    }
  })

  test('#47 Negative 2: gracefully degrades without Zstd runtime (counts .jsonl, skips .jsonl.zst, warns at most once, unchanged snapshot shape)', async () => {
    const env = makeTempCodexEnv()
    const origWarn = console.warn
    const warnings: string[] = []
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(' '))
    }
    try {
      const plainSid = '01961234-5678-7abc-def0-222222222208'
      const zstSid = '01961234-5678-7abc-def0-222222222209'

      const plainPath = path.join(env.sessionsDir, `rollout-2026-04-14T10-00-00-${plainSid}.jsonl`)
      fs.writeFileSync(
        plainPath,
        [
          makeCodexSessionMeta(plainSid, iso(yesterdayMs - 20_000)),
          makeCodexTurnContext('gpt-5-codex', iso(yesterdayMs - 19_000)),
          makeCodexLine({ timestamp: iso(yesterdayMs - 10_000), cumulativeTotal: 100, input: 80, output: 20 })
        ].join('\n') + '\n',
        'utf8'
      )
      setFileMtime(plainPath, yesterdayMs)

      const zstPath = path.join(env.sessionsDir, `rollout-2026-04-14T11-00-00-${zstSid}.jsonl.zst`)
      fs.writeFileSync(
        zstPath,
        zlib.zstdCompressSync(
          Buffer.from(
            [
              makeCodexSessionMeta(zstSid, iso(yesterdayMs - 20_000)),
              makeCodexTurnContext('gpt-5-codex', iso(yesterdayMs - 19_000)),
              makeCodexLine({ timestamp: iso(yesterdayMs - 10_000), cumulativeTotal: 200, input: 150, output: 50 })
            ].join('\n') + '\n',
            'utf8'
          )
        )
      )
      setFileMtime(zstPath, yesterdayMs)

      const fallbackScanner = new TranscriptScanner({
        homeDir: env.homeDir,
        orcaAppDirs: [env.orcaDir],
        zstdSupport: { createZstdDecompress: null, zstdDecompressSync: null }
      })

      const sessions1 = await fallbackScanner.scanAsync({ forceFullDiscovery: true, now })
      const sessions2 = await fallbackScanner.scanAsync({ forceFullDiscovery: true, now: now + 15_000 })
      const syncSessions = fallbackScanner.scan({ forceFullDiscovery: true, now: now + 30_000 })

      const normalScanner = new TranscriptScanner({ homeDir: env.homeDir, orcaAppDirs: [env.orcaDir] })
      const normalSessions = await normalScanner.scanAsync({ forceFullDiscovery: true, now })

      const fallbackDash = buildDashboardSnapshot(sessions1, emptyJournal(), pricing, runtime, now)
      const normalDash = buildDashboardSnapshot(normalSessions, emptyJournal(), pricing, runtime, now)

      assert.equal(fallbackDash.periods.all.week.tokens.total, 100)
      assert.equal(normalDash.periods.all.week.tokens.total, 300)
      assert.equal(buildDashboardSnapshot(sessions2, emptyJournal(), pricing, runtime, now).periods.all.week.tokens.total, 100)
      assert.equal(buildDashboardSnapshot(syncSessions, emptyJournal(), pricing, runtime, now).periods.all.week.tokens.total, 100)
      assert.deepEqual(Object.keys(fallbackDash).sort(), Object.keys(normalDash).sort())
      assert.equal(warnings.length, 1, `Expected exactly 1 diagnostic warning across scans, got ${warnings.length}`)
    } finally {
      console.warn = origWarn
      fs.rmSync(env.root, { recursive: true, force: true })
    }
  })

  test('#47 Negative 3: pollHotFiles explicitly skips .jsonl.zst without triggering decompression I/O', async () => {
    const env = makeTempCodexEnv()
    try {
      const sid = '01961234-5678-7abc-def0-22222222220a'
      const zstPath = path.join(env.sessionsDir, `rollout-2026-04-15T11-50-00-${sid}.jsonl.zst`)
      const content1 = [
        makeCodexSessionMeta(sid, iso(now - 120_000)),
        makeCodexTurnContext('gpt-5-codex', iso(now - 119_000)),
        makeCodexLine({ timestamp: iso(now - 60_000), cumulativeTotal: 100, input: 80, output: 20 })
      ].join('\n') + '\n'
      fs.writeFileSync(zstPath, zlib.zstdCompressSync(Buffer.from(content1, 'utf8')))
      setFileMtime(zstPath, now - 60_000)

      let asyncCalls = 0
      let syncCalls = 0
      const scanner = new TranscriptScanner({
        homeDir: env.homeDir,
        orcaAppDirs: [env.orcaDir],
        zstdSupport: {
          createZstdDecompress: (opts) => {
            asyncCalls++
            return zlib.createZstdDecompress(opts)
          },
          zstdDecompressSync: (buf, opts) => {
            syncCalls++
            return zlib.zstdDecompressSync(buf, opts)
          }
        }
      })

      await scanner.scanAsync({ forceFullDiscovery: true, now })
      assert.equal(asyncCalls, 1)
      assert.equal(syncCalls, 0)

      // Modify the .jsonl.zst file on disk so only an explicit pollHotFiles skip prevents re-reading
      const content2 =
        content1 +
        makeCodexLine({ timestamp: iso(now - 5_000), cumulativeTotal: 160, input: 40, output: 20 }) +
        '\n'
      fs.writeFileSync(zstPath, zlib.zstdCompressSync(Buffer.from(content2, 'utf8')))
      setFileMtime(zstPath, now - 1_000)

      scanner.pollHotFiles(now, `codex:${sid}`)
      assert.equal(asyncCalls, 1, 'pollHotFiles must never trigger async zstd decompression')
      assert.equal(syncCalls, 0, 'pollHotFiles must never trigger sync zstd decompression')
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true })
    }
  })

  test('Review Fix 1: >7d compacted Codex subagent preserves createdAtMs across historical cache and legacy single-point cache falls back to single-winner', async () => {
    const env = makeTempCodexEnv()
    try {
      const oldDayBase = now - 10 * 86_400_000
      const oldDayStart = new Date(oldDayBase)
      oldDayStart.setHours(8, 0, 0, 0)
      const t0800 = oldDayStart.getTime()
      const t0830 = t0800 + 30 * 60_000
      const t0900 = t0800 + 60 * 60_000
      const t1000 = t0800 + 120 * 60_000
      const t1400 = t0800 + 360 * 60_000
      const t1445 = t0800 + 405 * 60_000

      const makeSubagentMeta = (sid: string, ts: number) =>
        JSON.stringify({
          timestamp: iso(ts),
          type: 'session_meta',
          payload: {
            id: sid,
            cwd: '/repo/app',
            source: { kind: 'subagent', subagent: { parent_thread_id: 'parent-001' } }
          }
        })

      // Case A: Overlapping >7d Codex subagent rollouts (08:00-09:00 vs 08:00-10:00)
      // Subagents get keepSessionMeta=false in consumeHistoricalCacheSnapshot, yet createdAtMs
      // must be persisted so hydrated intervals stay [08:00,09:00] & [08:00,10:00] -> single-winner (250).
      const overlapSid = '01961234-5678-7abc-def0-333333333301'
      const ov1Path = path.join(env.sessionsDir, `rollout-2026-04-01T08-00-00-${overlapSid}_seg1.jsonl.zst`)
      const ov2Path = path.join(env.sessionsDir, `rollout-2026-04-01T08-00-00-${overlapSid}_seg2.jsonl.zst`)
      fs.writeFileSync(
        ov1Path,
        zlib.zstdCompressSync(
          Buffer.from(
            [
              makeSubagentMeta(overlapSid, t0800),
              makeCodexLine({ timestamp: iso(t0830), cumulativeTotal: 100, input: 80, output: 20 }),
              makeCodexLine({ timestamp: iso(t0900), cumulativeTotal: 150, input: 40, output: 10 })
            ].join('\n') + '\n',
            'utf8'
          )
        )
      )
      setFileMtime(ov1Path, t0900)

      fs.writeFileSync(
        ov2Path,
        zlib.zstdCompressSync(
          Buffer.from(
            [
              makeSubagentMeta(overlapSid, t0800),
              makeCodexLine({ timestamp: iso(t0830), cumulativeTotal: 100, input: 80, output: 20 }),
              makeCodexLine({ timestamp: iso(t0900), cumulativeTotal: 150, input: 40, output: 10 }),
              makeCodexLine({ timestamp: iso(t1000), cumulativeTotal: 250, input: 80, output: 20 })
            ].join('\n') + '\n',
            'utf8'
          )
        )
      )
      setFileMtime(ov2Path, t1000)

      // Case B: Strictly non-overlapping >7d Codex subagent rollouts (08:00-08:30 vs 14:00-14:45)
      // Must persist createdAtMs and retain both compacted buckets after hydration (100 + 200 = 300).
      const splitSid = '01961234-5678-7abc-def0-333333333302'
      const sp1Path = path.join(env.sessionsDir, `rollout-2026-04-01T08-00-00-${splitSid}_seg1.jsonl.zst`)
      const sp2Path = path.join(env.sessionsDir, `rollout-2026-04-01T14-00-00-${splitSid}_seg2.jsonl.zst`)
      fs.writeFileSync(
        sp1Path,
        zlib.zstdCompressSync(
          Buffer.from(
            [
              makeSubagentMeta(splitSid, t0800),
              makeCodexLine({ timestamp: iso(t0830), cumulativeTotal: 100, input: 80, output: 20 })
            ].join('\n') + '\n',
            'utf8'
          )
        )
      )
      setFileMtime(sp1Path, t0830)

      fs.writeFileSync(
        sp2Path,
        zlib.zstdCompressSync(
          Buffer.from(
            [
              makeSubagentMeta(splitSid, t1400),
              makeCodexLine({ timestamp: iso(t1445), cumulativeTotal: 300, input: 160, output: 40 })
            ].join('\n') + '\n',
            'utf8'
          )
        )
      )
      setFileMtime(sp2Path, t1445)

      const scanner1 = new TranscriptScanner({ homeDir: env.homeDir, orcaAppDirs: [env.orcaDir] })
      await scanner1.scanAsync({ forceFullDiscovery: true, now })
      const cache = scanner1.consumeHistoricalCacheSnapshot(now)
      assert.ok(cache, 'Expected historical cache snapshot to be produced')

      // Verify createdAtMs was persisted even though keepSessionMeta=false for >7d subagents
      for (const entry of Object.values(cache.files)) {
        assert.equal(entry.compacted, true)
        assert.equal(entry.isSubagent, true)
        assert.ok(
          typeof entry.createdAtMs === 'number' && entry.createdAtMs < entry.updatedAtMs,
          'Compacted Codex cache entry must persist createdAtMs < updatedAtMs'
        )
      }

      const scanner2 = new TranscriptScanner({ homeDir: env.homeDir, orcaAppDirs: [env.orcaDir] })
      scanner2.hydrateHistoricalCache(cache)
      const hydrated = scanner2.getSessions()
      const merged = mergeSessionTranscriptStates(hydrated)

      const mergedOverlap = merged.find((s) => s.sessionId === overlapSid)
      const mergedSplit = merged.find((s) => s.sessionId === splitSid)
      assert.ok(mergedOverlap)
      assert.ok(mergedSplit)

      const sumTurns = (st: SessionTranscriptState) =>
        Array.from(st.turnsByKey.values()).reduce((sum, t) => sum + t.total, 0)
      assert.equal(sumTurns(mergedOverlap), 250, 'Overlapping >7d compacted subagent rollouts must not double-count')
      assert.equal(sumTurns(mergedSplit), 300, 'Non-overlapping >7d compacted subagent rollouts must keep both buckets')

      // Case C: Legacy cache payload missing `createdAtMs` collapses to single-point intervals and
      // must conservatively fall back to single-winner (250, NOT 400).
      const legacyCache = {
        files: Object.fromEntries(
          Object.entries(cache.files)
            .filter(([, v]) => v.sessionId === overlapSid)
            .map(([k, v]) => {
              const { createdAtMs: _omitted, ...withoutCreated } = v
              return [k, withoutCreated]
            })
        )
      }
      const legacyScanner = new TranscriptScanner({ homeDir: env.homeDir, orcaAppDirs: [env.orcaDir] })
      legacyScanner.hydrateHistoricalCache(legacyCache)
      const legacyMerged = mergeSessionTranscriptStates(legacyScanner.getSessions())
      assert.equal(legacyMerged.length, 1)
      assert.equal(
        sumTurns(legacyMerged[0]),
        250,
        'Legacy cache without createdAtMs must fall back to single-winner instead of double-counting'
      )
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true })
    }
  })

  test('Review Fix 2: disabling codex or stopping mid-stream in ingestCodexZstAsync never writes back statesByFile or skippedFiles', async () => {
    const env = makeTempCodexEnv()
    try {
      const validSid = '01961234-5678-7abc-def0-333333333303'
      const validPath = path.join(env.sessionsDir, `rollout-2026-04-14T10-00-00-${validSid}.jsonl.zst`)
      fs.writeFileSync(
        validPath,
        zlib.zstdCompressSync(
          Buffer.from(
            [
              makeCodexSessionMeta(validSid, iso(yesterdayMs - 20_000)),
              makeCodexLine({ timestamp: iso(yesterdayMs - 10_000), cumulativeTotal: 100, input: 80, output: 20 })
            ].join('\n') + '\n',
            'utf8'
          )
        )
      )
      setFileMtime(validPath, yesterdayMs)

      // Disable codex right after the stream emits its final chunk (before finalizeCodexZstState runs)
      let scanner!: TranscriptScanner
      scanner = new TranscriptScanner({
        homeDir: env.homeDir,
        orcaAppDirs: [env.orcaDir],
        zstdSupport: {
          createZstdDecompress: (opts) => {
            const inner = zlib.createZstdDecompress(opts)
            const origIter = inner[Symbol.asyncIterator].bind(inner)
            const wrapped = Object.assign(inner, {
              [Symbol.asyncIterator]: async function* () {
                for await (const chunk of { [Symbol.asyncIterator]: origIter }) {
                  yield chunk
                }
                // Simulate setDisabledAgents(['codex']) firing right as the stream finishes
                scanner.setDisabledAgents(['codex'])
              }
            })
            return wrapped
          }
        }
      })

      await scanner.scanAsync({ forceFullDiscovery: true, now })
      assert.equal(scanner.getSessions().length, 0)
      // Re-enabling codex must NOT resurrect a stale state written back after disable
      scanner.setDisabledAgents([])
      assert.equal(scanner.getSessions().length, 0, 'Disabled codex scan must never write back to statesByFile')
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true })
    }
  })
})
