import { assert, describe, test } from 'orca/testing'
import {
  computePanelRenderSignature,
  renderDashboardShellHtml
} from './panel/app'
import { getMessages, type SupportedLocale } from './panel/i18n'
import {
  type ActiveRaceSnapshotEntry,
  buildActiveRaceSquads,
  buildFinishingSignature,
  computeFinishPhase,
  computeRaceSquadPct,
  FINISH_ANIM_TIMINGS,
  type FinishingRacerEntry,
  reconcileFinishingRacers,
  renderF1CarSvg,
  renderSessionRaceTrackHtml
} from './panel/race'
import type {
  DashboardSnapshot,
  LiveAgentCard,
  PeriodSummary,
  QuotaProviderSnapshot,
  WorktreeSessionItem
} from './protocol'

function makeEmptyPeriod(): PeriodSummary {
  return {
    tokens: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0, total: 0, costUsd: 0 },
    tps: { liveTps: 0, avgTps: 0, peakTps: 0 },
    previousTotalTokens: null,
    deltaPercent: null,
    buckets: [],
    byAgent: [],
    byModel: [],
    byProject: [],
    byBot: []
  }
}

function makeLiveCard(overrides: Partial<LiveAgentCard> & { sessionKey: string }): LiveAgentCard {
  const now = Date.UTC(2026, 11, 11, 10, 0, 0)
  return {
    id: overrides.sessionKey,
    terminalId: null,
    agent: 'claude',
    providerLabel: 'Anthropic',
    modelLabel: 'claude-opus-4-6',
    reasoningLevels: ['high'],
    state: 'working',
    title: 'Implement feature',
    projectName: 'orca-token-used',
    workspaceName: 'main',
    workspacePath: '/repo/orca-token-used',
    updatedAt: now,
    tps: { liveTps: 42.5, avgTps: 30, peakTps: 60 },
    sparkline: [12, 24, 36, 42.5],
    outSeries: [0, 15, 32, 42.5],
    inSeries: [0, 40, 20, 10],
    liveOutRate: 42.5,
    liveInRate: 10,
    tokens: {
      input: 4000,
      output: 1200,
      reasoning: 0,
      cacheRead: 14000,
      cacheWrite: 0,
      total: 19200,
      costUsd: 1.42
    },
    ...overrides
  }
}

function makeBaseSnapshot(now = Date.UTC(2026, 11, 11, 10, 0, 0)): DashboardSnapshot {
  return {
    generatedAt: now,
    workspace: {
      id: 'ws-1',
      project: 'orca-token-used',
      name: 'main',
      branch: 'main',
      path: '/repo/orca-token-used'
    },
    pricing: {
      source: 'online',
      syncedAt: now - 12 * 60_000,
      modelCount: 148,
      lastError: null
    },
    live: {
      tokens: {
        input: 410_000,
        output: 110_000,
        reasoning: 0,
        cacheRead: 1_320_000,
        cacheWrite: 0,
        total: 1_840_000,
        costUsd: 3.42,
        hasUnpricedCost: true
      },
      tps: { liveTps: 68.4, avgTps: 41.2, peakTps: 112.0 },
      agents: [],
      subagents: []
    },
    sessions: [],
    sessionsAll: [],
    periods: {
      all: { day: makeEmptyPeriod(), week: makeEmptyPeriod(), month: makeEmptyPeriod() },
      worktree: { day: makeEmptyPeriod(), week: makeEmptyPeriod(), month: makeEmptyPeriod() }
    }
  }
}

describe('UI Redesign v2: F1 Top-Down Race Track & 4-Phase Checkered Finish State Machine', () => {
  test('renders top-down F1 race cars, wingman mini cars, distinct state badges, ruler below track, and zero emojis', () => {
    const now = Date.UTC(2026, 11, 11, 10, 0, 0)
    const lead = makeLiveCard({
      sessionKey: 'claude:lead-1',
      agent: 'claude',
      state: 'working',
      liveOutRate: 85,
      title: 'Refactor auth middleware and token refresh',
      botName: 'orcabot-ui'
    })
    const subs = [1, 2, 3, 4].map((n) =>
      makeLiveCard({
        sessionKey: `claude:sub-${n}`,
        parentSessionKey: 'claude:lead-1',
        agent: 'claude',
        state: 'working',
        liveOutRate: 10,
        title: `Subtask ${n}`,
        botName: 'orcabot-ui'
      })
    )
    const thinking = makeLiveCard({
      sessionKey: 'antigravity:think-1',
      agent: 'antigravity',
      state: 'working',
      liveOutRate: 0,
      title: 'Design Stitch de-carded suite'
    })
    const waiting = makeLiveCard({
      sessionKey: 'codex:wait-1',
      agent: 'codex',
      state: 'waiting',
      liveOutRate: 0,
      title: 'Audit quota fallback cache'
    })
    const blocked = makeLiveCard({
      sessionKey: 'gemini:block-1',
      agent: 'gemini',
      state: 'blocked',
      liveOutRate: 0,
      title: 'Approve deployment plan'
    })

    const { squads, mascotByKey } = buildActiveRaceSquads([lead, thinking, waiting, blocked], subs)
    const maxRate = Math.max(...squads.map((s) => s.totalRate), 60)
    for (let i = 0; i < squads.length; i++) {
      const { pct } = computeRaceSquadPct(squads[i], i, maxRate)
      assert.ok(pct >= 0 && pct <= 82, `Active racer pct (${pct}%) must remain strictly <= 82% (before 86% finish line)`)
    }

    const carSvg = renderF1CarSvg(mascotByKey.get('claude:lead-1')!, 'tp-race-mascot', { agent: 'claude' })
    assert.ok(carSvg.includes('viewBox="0 0 36 18"'))
    assert.ok(carSvg.includes('tp-f1-car-svg'))
    assert.ok(carSvg.includes('tp-f1-axle'))
    assert.ok(carSvg.includes('tp-f1-tire-hl'))

    const html = renderSessionRaceTrackHtml(
      squads,
      mascotByKey,
      (r) => `${r.toFixed(1)} tok/s`,
      getMessages('en'),
      { kind: 'all' },
      null,
      [],
      now
    )

    assert.ok(html.includes('tp-f1-car-svg'))
    assert.equal((html.match(/class="tp-race-duckling"/g) ?? []).length, 3, 'Must cap visible F1 wingmen at 3')
    assert.ok(html.includes('class="tp-race-more"'))
    assert.ok(html.includes('+1</span>'))
    assert.ok(!html.includes('tp-race-think-ring'), 'Legacy pulsing think ring must be removed')
    assert.ok(!html.includes('tp-race-emote'), 'Legacy floating emote bubbles must be removed')
    assert.ok(html.includes('tp-car-badge-state-thinking'))
    assert.ok(html.includes('tp-car-badge-state-waiting'))
    assert.ok(html.includes('tp-car-badge-state-blocked'))
    assert.ok(html.includes('tp-race-crown-svg'))
    assert.ok(html.includes('class="tp-race-ruler"'))
    assert.ok(html.indexOf('class="tp-race-stage"') < html.indexOf('class="tp-race-ruler"'), 'Ruler must render below track stage')
    assert.ok(!/[🏁👑💭✋⚠️🏎️🚗]/.test(html), 'Race chrome must contain zero Unicode emojis')
  })

  test('computeFinishPhase progresses accurately across all 4 phases (normal & reduced-motion) and expires at TTL', () => {
    const startMs = 1_000_000
    const lead = makeLiveCard({ sessionKey: 'claude:fin-1', state: 'working', liveOutRate: 50 })
    const { squads, mascotByKey } = buildActiveRaceSquads([lead], [])
    const entry: FinishingRacerEntry = {
      squad: squads[0],
      mascot: mascotByKey.get('claude:fin-1')!,
      slot: 1,
      startPct: 74,
      laneIndex: 0,
      startedAtMs: startMs,
      reducedMotion: false
    }

    const p1 = computeFinishPhase(entry, startMs + 200)
    assert.equal(p1.phase, 'boost')
    assert.equal(p1.posPct, 90)
    assert.equal(p1.showFlash, false)
    assert.equal(p1.showSparks, false)
    assert.equal(p1.expired, false)

    const p2 = computeFinishPhase(entry, startMs + FINISH_ANIM_TIMINGS.boostEndMs + 100)
    assert.equal(p2.phase, 'flash')
    assert.equal(p2.posPct, 92.5)
    assert.equal(p2.showFlash, true)
    assert.equal(p2.showSparks, true)
    assert.equal(p2.expired, false)

    const p3 = computeFinishPhase(entry, startMs + FINISH_ANIM_TIMINGS.flashEndMs + 500)
    assert.equal(p3.phase, 'coast')
    assert.equal(p3.posPct, 94)
    assert.equal(p3.showFlash, false)
    assert.equal(p3.expired, false)

    const p4 = computeFinishPhase(entry, startMs + FINISH_ANIM_TIMINGS.coastEndMs + 400)
    assert.equal(p4.phase, 'fadeout')
    assert.equal(p4.expired, false)

    const pDone = computeFinishPhase(entry, startMs + FINISH_ANIM_TIMINGS.totalTtlMs)
    assert.equal(pDone.expired, true)
    assert.equal(pDone.nextPhaseInMs, null)

    const reducedEntry: FinishingRacerEntry = { ...entry, reducedMotion: true }
    const rCoast = computeFinishPhase(reducedEntry, startMs + 100)
    assert.equal(rCoast.phase, 'coast')
    assert.equal(rCoast.showFlash, false)
    assert.equal(rCoast.showSparks, false)
    const rFade = computeFinishPhase(reducedEntry, startMs + FINISH_ANIM_TIMINGS.reducedFadeStartMs + 50)
    assert.equal(rFade.phase, 'fadeout')
    assert.equal(rFade.expired, false)
    const rExp = computeFinishPhase(reducedEntry, startMs + FINISH_ANIM_TIMINGS.reducedTotalTtlMs)
    assert.equal(rExp.expired, true)
  })

  test('reconcileFinishingRacers tracks active->done transitions, cancels on reactivation, respects hidden & disabled, and renders finishing car', () => {
    const t0 = 2_000_000
    const a1 = makeLiveCard({ sessionKey: 'claude:r1', state: 'working', liveOutRate: 60 })
    const a2 = makeLiveCard({ sessionKey: 'codex:r2', agent: 'codex', state: 'waiting', liveOutRate: 0 })

    // Initial snapshot populates prevActive with zero spurious finish animations
    const built0 = buildActiveRaceSquads([a1, a2], [])
    const rec0 = reconcileFinishingRacers({
      prevActive: new Map<string, ActiveRaceSnapshotEntry>(),
      nextSquads: built0.squads,
      nextMascotByKey: built0.mascotByKey,
      nextAllAgents: [a1, a2],
      existingFinishing: new Map(),
      nowMs: t0,
      reducedMotion: false,
      documentHidden: false
    })
    assert.equal(rec0.finishing.size, 0)
    assert.equal(rec0.nextActive.size, 2)

    // a1 transitions from working -> done at t0 + 1000
    const a1Done: LiveAgentCard = { ...a1, state: 'done', liveOutRate: 0 }
    const built1 = buildActiveRaceSquads([a1Done, a2], [])
    const rec1 = reconcileFinishingRacers({
      prevActive: rec0.nextActive,
      nextSquads: built1.squads,
      nextMascotByKey: built1.mascotByKey,
      nextAllAgents: [a1Done, a2],
      existingFinishing: rec0.finishing,
      nowMs: t0 + 1000,
      reducedMotion: false,
      documentHidden: false
    })
    assert.equal(rec1.finishing.size, 1)
    assert.ok(rec1.finishing.has('claude:r1'))
    assert.ok(rec1.nextTransitionDelayMs !== null && rec1.nextTransitionDelayMs <= 600)

    // Render during flash phase (t0 + 1700) -> checkered flash + 5 sparks + DONE badge
    const flashHtml = renderSessionRaceTrackHtml(
      [],
      new Map(),
      (r) => `${r.toFixed(1)} tok/s`,
      getMessages('en'),
      { kind: 'all' },
      null,
      Array.from(rec1.finishing.values()),
      t0 + 1700
    )
    assert.ok(flashHtml.includes('data-race-finishing-key="claude:r1"'))
    assert.ok(flashHtml.includes('tp-race-phase-flash'))
    assert.ok(flashHtml.includes('tp-race-finish-flash'))
    assert.equal((flashHtml.match(/class="tp-race-spark"/g) ?? []).length, 5)
    assert.ok(flashHtml.includes('tp-car-badge-done-track'))
    assert.ok(flashHtml.includes('DONE'))

    // buildFinishingSignature changes across phase transitions
    const sigBoost = buildFinishingSignature(Array.from(rec1.finishing.values()), t0 + 1100)
    const sigFlash = buildFinishingSignature(Array.from(rec1.finishing.values()), t0 + 1700)
    assert.notEqual(sigBoost, sigFlash)

    // Reactivating a1 cancels its finishing entry immediately
    const recReactivated = reconcileFinishingRacers({
      prevActive: rec1.nextActive,
      nextSquads: built0.squads,
      nextMascotByKey: built0.mascotByKey,
      nextAllAgents: [a1, a2],
      existingFinishing: rec1.finishing,
      nowMs: t0 + 1800,
      reducedMotion: false,
      documentHidden: false
    })
    assert.equal(recReactivated.finishing.size, 0)

    // documentHidden=true clears finishing entries and schedules no timers
    const recHidden = reconcileFinishingRacers({
      prevActive: rec0.nextActive,
      nextSquads: built1.squads,
      nextMascotByKey: built1.mascotByKey,
      nextAllAgents: [a1Done, a2],
      existingFinishing: rec1.finishing,
      nowMs: t0 + 1500,
      reducedMotion: false,
      documentHidden: true
    })
    assert.equal(recHidden.finishing.size, 0)
    assert.equal(recHidden.nextTransitionDelayMs, null)

    // Disabled agent never spawns a finishing animation
    const recDisabled = reconcileFinishingRacers({
      prevActive: rec0.nextActive,
      nextSquads: built1.squads,
      nextMascotByKey: built1.mascotByKey,
      nextAllAgents: [a1Done, a2],
      disabledAgents: ['claude'],
      existingFinishing: new Map(),
      nowMs: t0 + 1000,
      reducedMotion: false,
      documentHidden: false
    })
    assert.equal(recDisabled.finishing.size, 0)

    // After TTL expiration, finishing map cleans up to empty
    const recExpired = reconcileFinishingRacers({
      prevActive: rec1.nextActive,
      nextSquads: built1.squads,
      nextMascotByKey: built1.mascotByKey,
      nextAllAgents: [a1Done, a2],
      existingFinishing: rec1.finishing,
      nowMs: t0 + 1000 + FINISH_ANIM_TIMINGS.totalTtlMs + 50,
      reducedMotion: false,
      documentHidden: false
    })
    assert.equal(recExpired.finishing.size, 0)
    assert.equal(recExpired.nextTransitionDelayMs, null)
  })

  test('computePanelRenderSignature reflects finishingSig transitions', () => {
    const snap = makeBaseSnapshot()
    const baseInput = {
      snap,
      tab: 'live' as const,
      scope: 'all' as const,
      locale: 'en',
      lastPeriodTab: 'day' as const,
      statsBreakdown: 'agent' as const,
      sourceFilter: 'all' as const,
      selectedLiveAgentKey: null,
      liveDetailAgentKey: null,
      liveDetailGeneratedAt: 0,
      liveBotFilter: { kind: 'all' as const },
      pinnedTipSessionKey: null,
      isRefreshing: false,
      isRefreshingQuotas: false,
      isSyncingPricing: false,
      quotasError: null,
      collapsedGroups: {},
      themeRevision: 0,
      quotasRevision: 0
    }
    const sigNone = computePanelRenderSignature({ ...baseInput, finishingSig: '' })
    const sigBoost = computePanelRenderSignature({ ...baseInput, finishingSig: 'claude:r1:boost:100' })
    const sigFlash = computePanelRenderSignature({ ...baseInput, finishingSig: 'claude:r1:flash:100' })
    assert.notEqual(sigNone, sigBoost)
    assert.notEqual(sigBoost, sigFlash)
  })
})

describe('UI Redesign v2: Sessions TODAY/EARLIER Grouping, Stats Layout, Quotas Unified Micro-Arcs & 6-Locale Parity', () => {
  test('Sessions groups into TODAY and EARLIER under newest sort, keeps non-truncating relative time, and preserves global cost sort', () => {
    const now = new Date(2026, 11, 11, 15, 30, 0).getTime()
    const snap = makeBaseSnapshot(now)
    const todaySess: WorktreeSessionItem = {
      sessionId: 's-today',
      agent: 'claude',
      providerLabel: 'Anthropic',
      modelLabel: 'claude-opus-4-6-extremely-long-model-name-variant',
      reasoningLevels: ['high'],
      title: 'Today cheap refactor',
      projectName: 'orca-token-used',
      workspaceName: 'main',
      workspacePath: '/repo/orca-token-used',
      updatedAt: now - 2 * 60_000,
      createdAt: now - 30 * 60_000,
      active: true,
      tps: { liveTps: 38.4, avgTps: 38.4, peakTps: 50 },
      tokens: { input: 20_000, output: 5_000, reasoning: 0, cacheRead: 100_000, cacheWrite: 0, total: 125_000, costUsd: 0.45 }
    }
    const earlierSess: WorktreeSessionItem = {
      sessionId: 's-earlier',
      agent: 'gemini',
      providerLabel: 'Google',
      modelLabel: 'deepseek-chat',
      title: 'Earlier expensive unknown-price audit',
      projectName: 'orca-token-used',
      workspaceName: 'main',
      workspacePath: '/repo/orca-token-used',
      updatedAt: now - 30 * 3600_000,
      createdAt: now - 32 * 3600_000,
      active: false,
      tps: { liveTps: 0, avgTps: 22.1, peakTps: 40 },
      tokens: {
        input: 50_000,
        output: 12_000,
        reasoning: 0,
        cacheRead: 80_000,
        cacheWrite: 0,
        total: 142_000,
        costUsd: 4.8
      }
    }
    snap.sessions = [todaySess, earlierSess]
    snap.sessionsAll = [todaySess, earlierSess]

    const htmlNewest = renderDashboardShellHtml({
      snap,
      tab: 'sessions',
      scope: 'worktree',
      sessionsScope: 'worktree',
      sessionsSort: 'newest',
      locale: 'en',
      nowMs: now
    })
    assert.ok(htmlNewest.includes('data-session-time-group="today"'))
    assert.ok(htmlNewest.includes('data-session-time-group="earlier"'))
    assert.ok(htmlNewest.includes('>TODAY</div>'))
    assert.ok(htmlNewest.includes('>EARLIER</div>'))
    assert.ok(htmlNewest.includes('<span class="tp-session-rel">2m ago</span>'))
    assert.ok(htmlNewest.includes('tp-session-active-tag'))
    assert.ok(htmlNewest.indexOf('Today cheap refactor') < htmlNewest.indexOf('Earlier expensive unknown-price audit'))

    // Under cost sort, expensive earlier session MUST appear before cheap today session
    const htmlCost = renderDashboardShellHtml({
      snap,
      tab: 'sessions',
      scope: 'worktree',
      sessionsScope: 'worktree',
      sessionsSort: 'cost',
      locale: 'en',
      nowMs: now
    })
    assert.ok(!htmlCost.includes('data-session-time-group='))
    assert.ok(htmlCost.indexOf('Earlier expensive unknown-price audit') < htmlCost.indexOf('Today cheap refactor'))
  })

  test('Quotas uses unified compact horizontal micro-arc gauges across Codex, Antigravity pools, and Claude', () => {
    const now = Date.UTC(2026, 11, 11, 10, 0, 0)
    const snap = makeBaseSnapshot(now)
    const emptyLocal = {
      window5h: { totalTokens: 312_000, inputTokens: 100_000, outputTokens: 12_000, reasoningTokens: 0, cacheReadTokens: 200_000, cacheWriteTokens: 0, costUsd: 1.14, turnCount: 14, sessionCount: 2, rateLimitHits: null },
      window7d: { totalTokens: 4_820_000, inputTokens: 1_000_000, outputTokens: 320_000, reasoningTokens: 0, cacheReadTokens: 3_500_000, cacheWriteTokens: 0, costUsd: 18.4, turnCount: 120, sessionCount: 12, rateLimitHits: null }
    }
    const providers: QuotaProviderSnapshot[] = [
      {
        provider: 'codex',
        label: 'Codex',
        status: 'ok',
        error: null,
        accountEmail: 'dev@example.com',
        authKind: 'oauth',
        session: { usedPercent: 42, windowMinutes: 300, resetsAt: now + 135 * 60_000, resetDescription: null },
        weekly: { usedPercent: 88, windowMinutes: 10080, resetsAt: now + 76 * 3600_000, resetDescription: null },
        pools: [],
        resetCredits: null,
        accounts: [],
        updatedAt: now - 120_000,
        officialQuotaAvailable: true,
        local: emptyLocal
      },
      {
        provider: 'antigravity',
        label: 'Antigravity',
        status: 'ok',
        error: null,
        accountEmail: 'dev@example.com',
        authKind: null,
        session: null,
        weekly: null,
        pools: [
          {
            id: 'gemini-models',
            label: 'Gemini Models',
            session: { usedPercent: 28, windowMinutes: 300, resetsAt: now + 220 * 60_000, resetDescription: null },
            weekly: { usedPercent: 61, windowMinutes: 10080, resetsAt: now + 108 * 3600_000, resetDescription: null }
          }
        ],
        resetCredits: null,
        accounts: [],
        updatedAt: now - 120_000,
        officialQuotaAvailable: true,
        local: emptyLocal
      },
      {
        provider: 'claude',
        label: 'Claude',
        status: 'ok',
        error: null,
        accountEmail: 'dev@example.com',
        authKind: null,
        session: { usedPercent: 19, windowMinutes: 300, resetsAt: now + 180 * 60_000, resetDescription: null },
        weekly: { usedPercent: 96, windowMinutes: 10080, resetsAt: now + 96 * 3600_000, resetDescription: null },
        pools: [],
        resetCredits: null,
        accounts: [],
        updatedAt: now - 120_000,
        officialQuotaAvailable: true,
        local: emptyLocal
      }
    ]
    snap.quotas = {
      source: 'live',
      syncedAt: now - 120_000,
      refreshing: false,
      lastError: null,
      alertPercent: 85,
      providers
    }

    const html = renderDashboardShellHtml({
      snap,
      tab: 'quotas',
      scope: 'all',
      locale: 'en',
      nowMs: now
    })
    assert.equal((html.match(/<svg class="tp-quota-gauge-svg"/g) ?? []).length, 6, 'All 3 providers must use unified 240-deg arc gauges')
    assert.equal((html.match(/class="tp-quota-gauge-info"/g) ?? []).length, 6, 'Every gauge must render horizontal side info stack')
    assert.ok(html.includes('tp-quota-val-normal'))
    assert.ok(html.includes('tp-quota-val-warn'))
    assert.ok(html.includes('tp-quota-val-crit'))
  })

  test('all 6 locales define non-empty translations for all new redesign keys', () => {
    const locales: readonly SupportedLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja', 'ko', 'cs']
    for (const loc of locales) {
      const m = getMessages(loc)
      assert.ok(m.sessionsGroupToday.length > 0, `${loc}: sessionsGroupToday`)
      assert.ok(m.sessionsGroupEarlier.length > 0, `${loc}: sessionsGroupEarlier`)
      assert.ok(m.statsTokenMixLabel.length > 0, `${loc}: statsTokenMixLabel`)
      assert.ok(m.statsSourceMixLabel.length > 0, `${loc}: statsSourceMixLabel`)
      assert.ok(m.raceRulerStart.length > 0, `${loc}: raceRulerStart`)
      assert.ok(m.raceRulerFinish.length > 0, `${loc}: raceRulerFinish`)
      assert.ok(m.raceDoneBadge.length > 0, `${loc}: raceDoneBadge`)
      assert.ok(m.raceAaaStateShort.thinking.length > 0, `${loc}: raceAaaStateShort.thinking`)
      assert.ok(m.raceAaaStateShort.waiting.length > 0, `${loc}: raceAaaStateShort.waiting`)
      assert.ok(m.raceAaaStateShort.blocked.length > 0, `${loc}: raceAaaStateShort.blocked`)
    }
  })
})
