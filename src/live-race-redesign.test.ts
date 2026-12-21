import fs from 'node:fs'
import path from 'node:path'
import { assert, describe, test } from 'orca/testing'
import { initBrowserPanel, renderDashboardShellHtml } from './panel/app'
import { getMessages, type SupportedLocale } from './panel/i18n'
import {
  type ActiveRaceSnapshotEntry,
  buildActiveRaceSquads,
  computeRaceSquadPct,
  computeRaceTrackLayout,
  FINISH_ANIM_TIMINGS,
  formatWingmanSubLabel,
  isOverflowSlot,
  reconcileFinishingRacers,
  reconcileRaceSlots,
  renderCarBadgeHtml,
  renderF1CarSvg,
  renderSessionRaceTrackHtml,
  shouldFlipRaceBadge,
  slotColorIndex
} from './panel/race'
import type { DashboardSnapshot, LiveAgentCard, PeriodSummary } from './protocol'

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
  const now = Date.UTC(2026, 11, 21, 10, 0, 0)
  return {
    id: overrides.sessionKey,
    terminalId: null,
    agent: 'antigravity',
    providerLabel: 'Google',
    modelLabel: 'gemini-4-neon',
    reasoningLevels: ['high'],
    state: 'working',
    title: 'Implement Live Race Scheme A',
    projectName: 'orca-token-used',
    workspaceName: 'live-race-redesign',
    workspacePath: '/repo/orca-token-used',
    updatedAt: now,
    tps: { liveTps: 24, avgTps: 18, peakTps: 45 },
    sparkline: [8, 16, 24],
    outSeries: [0, 12, 24],
    inSeries: [0, 20, 10],
    liveOutRate: 24,
    liveInRate: 10,
    tokens: {
      input: 4000,
      output: 1200,
      reasoning: 0,
      cacheRead: 12000,
      cacheWrite: 0,
      total: 17200,
      costUsd: 0.42
    },
    ...overrides
  }
}

function makeSnapshot(agents: LiveAgentCard[], subagents: LiveAgentCard[] = [], now = Date.UTC(2026, 11, 21, 10, 0, 0)): DashboardSnapshot {
  return {
    generatedAt: now,
    workspace: {
      id: 'ws-1',
      project: 'orca-token-used',
      name: 'live-race-redesign',
      branch: 'wilsonliu123/live-race-redesign',
      path: '/repo/orca-token-used'
    },
    pricing: {
      source: 'online',
      syncedAt: now - 60_000,
      modelCount: 150,
      lastError: null
    },
    live: {
      tokens: {
        input: 40_000,
        output: 12_000,
        reasoning: 0,
        cacheRead: 120_000,
        cacheWrite: 0,
        total: 172_000,
        costUsd: 1.25
      },
      tps: { liveTps: 48.2, avgTps: 31.4, peakTps: 88.0 },
      agents,
      subagents
    },
    sessions: [],
    sessionsAll: [],
    periods: {
      all: { day: makeEmptyPeriod(), week: makeEmptyPeriod(), month: makeEmptyPeriod() },
      worktree: { day: makeEmptyPeriod(), week: makeEmptyPeriod(), month: makeEmptyPeriod() }
    }
  }
}

describe('Live Race Scheme A: Sticky Slot Pool (Zero Collision, Stability, Finish Retention & 9+ Overflow)', () => {
  test('guarantees 100% zero collision for 1..8 sessions and locks slots across 1s TPS ranking fluctuations', () => {
    const keys8 = Array.from({ length: 8 }, (_, i) => `agy:s${i + 1}`)
    const slots1 = reconcileRaceSlots(new Map(), keys8)
    assert.equal(slots1.size, 8)
    assert.deepEqual(
      Array.from(slots1.values()).sort((a, b) => a - b),
      [1, 2, 3, 4, 5, 6, 7, 8]
    )
    const colorSet = new Set(Array.from(slots1.values()).map((s) => slotColorIndex(s)))
    assert.equal(colorSet.size, 8, 'Slots 1..8 must map to 8 distinct color indices')

    // Reverse TPS ranking order -> EVERY session must keep its exact original slot
    const slots2 = reconcileRaceSlots(slots1, [...keys8].reverse())
    for (const key of keys8) {
      assert.equal(slots2.get(key), slots1.get(key), `${key} must not jump slot when TPS order changes`)
    }
  })

  test('retains finishing racer slot during 5.2s fadeout and recycles smallest free slot only after expiry', () => {
    const t0 = 5_000_000
    const s1 = makeLiveCard({ sessionKey: 'agy:s1', liveOutRate: 80 })
    const s2 = makeLiveCard({ sessionKey: 'agy:s2', liveOutRate: 50 })
    const s3 = makeLiveCard({ sessionKey: 'agy:s3', liveOutRate: 20 })

    const b0 = buildActiveRaceSquads([s1, s2, s3], [])
    const r0 = reconcileFinishingRacers({
      prevActive: new Map<string, ActiveRaceSnapshotEntry>(),
      nextSquads: b0.squads,
      nextMascotByKey: b0.mascotByKey,
      nextSlotByKey: b0.slotByKey,
      prevSlots: new Map(),
      nextAllAgents: [s1, s2, s3],
      existingFinishing: new Map(),
      nowMs: t0,
      reducedMotion: false,
      documentHidden: false
    })
    assert.equal(r0.nextSlots.get('agy:s1'), 1)
    assert.equal(r0.nextSlots.get('agy:s2'), 2)
    assert.equal(r0.nextSlots.get('agy:s3'), 3)

    // s1 finishes -> enters 5.2s finish fadeout while s4 arrives
    const s1Done: LiveAgentCard = { ...s1, state: 'done', liveOutRate: 0 }
    const s4 = makeLiveCard({ sessionKey: 'agy:s4', liveOutRate: 60 })
    const b1 = buildActiveRaceSquads([s1Done, s2, s3, s4], [], r0.nextSlots, ['agy:s1'])
    const r1 = reconcileFinishingRacers({
      prevActive: r0.nextActive,
      nextSquads: b1.squads,
      nextMascotByKey: b1.mascotByKey,
      nextSlotByKey: b1.slotByKey,
      prevSlots: r0.nextSlots,
      nextAllAgents: [s1Done, s2, s3, s4],
      existingFinishing: r0.finishing,
      nowMs: t0 + 1000,
      reducedMotion: false,
      documentHidden: false
    })
    assert.equal(r1.finishing.get('agy:s1')?.slot, 1, 'Finishing racer must retain slot 1')
    assert.equal(r1.nextSlots.get('agy:s1'), 1, 'Slot 1 must stay reserved while finishing')
    assert.equal(r1.nextSlots.get('agy:s4'), 4, 'New arrival must NOT steal slot 1 during finish fadeout')

    // Track lane ordering must keep finishing s1 in lane 0 (slot 1) before s2 (slot 2)
    const htmlFinishing = renderSessionRaceTrackHtml(
      b1.squads,
      b1.mascotByKey,
      (r) => `${r.toFixed(1)} tok/s`,
      getMessages('en'),
      { kind: 'all' },
      null,
      Array.from(r1.finishing.values()),
      t0 + 2000,
      r1.nextSlots
    )
    assert.ok(htmlFinishing.includes('data-race-finishing-key="agy:s1"'))
    assert.ok(htmlFinishing.includes('tp-race-train-lead-flip'), 'Finishing car must flip ✓ DONE badge behind car to prevent right-edge clipping')
    assert.ok(htmlFinishing.indexOf('data-race-finishing-key="agy:s1"') < htmlFinishing.indexOf('data-race-agent-key="agy:s2"'))

    // After 5.2s TTL expires, mirror exact app.ts call chain (buildActiveRaceSquads with pre-expiry
    // finishing keys + passing nextSlotByKey: b2.slotByKey) and verify s5 immediately recycles slot 1
    const s5 = makeLiveCard({ sessionKey: 'agy:s5', liveOutRate: 30 })
    const b2 = buildActiveRaceSquads([s1Done, s2, s3, s4, s5], [], r1.nextSlots, r1.finishing.keys())
    const r2 = reconcileFinishingRacers({
      prevActive: r1.nextActive,
      nextSquads: b2.squads,
      nextMascotByKey: b2.mascotByKey,
      nextSlotByKey: b2.slotByKey,
      prevSlots: r1.nextSlots,
      nextAllAgents: [s1Done, s2, s3, s4, s5],
      existingFinishing: r1.finishing,
      nowMs: t0 + 1000 + FINISH_ANIM_TIMINGS.totalTtlMs + 50,
      reducedMotion: false,
      documentHidden: false
    })
    assert.equal(r2.finishing.size, 0)
    assert.equal(r2.nextSlots.has('agy:s1'), false, 'Expired finishing session must be purged from slot pool')
    assert.equal(r2.nextSlots.get('agy:s5'), 1, 'New arrival on the exact expiry frame must recycle smallest free slot (1)')
    assert.equal(r2.nextSlots.get('agy:s2'), 2)
    assert.equal(r2.nextSlots.get('agy:s3'), 3)
    assert.equal(r2.nextSlots.get('agy:s4'), 4)
  })

  test('handles 9+ overflow slots with monotonic numbering, wrapped palette, hollow badge, and diagonal chassis stripes', () => {
    const agents = Array.from({ length: 10 }, (_, i) =>
      makeLiveCard({ sessionKey: `agy:o${i + 1}`, liveOutRate: 10 + i * 5 })
    )
    const { squads, mascotByKey, slotByKey } = buildActiveRaceSquads(agents, [])
    assert.equal(slotByKey.get('agy:o9'), 9)
    assert.equal(slotByKey.get('agy:o10'), 10)
    assert.equal(isOverflowSlot(8), false)
    assert.equal(isOverflowSlot(9), true)
    assert.equal(slotColorIndex(9), 1)
    assert.equal(slotColorIndex(10), 2)

    const svg9 = renderF1CarSvg(mascotByKey.get('agy:o9')!, 'tp-race-mascot', { slot: 9 })
    assert.ok(svg9.includes('tp-f1-overflow-stripes'), 'Slot 9+ car must render diagonal livery stripes')
    const svg8 = renderF1CarSvg(mascotByKey.get('agy:o8')!, 'tp-race-mascot', { slot: 8 })
    assert.equal(svg8.includes('tp-f1-overflow-stripes'), false, 'Slot 1..8 car must not render overflow stripes')

    const badge9 = renderCarBadgeHtml({ slot: 9, variant: 'track' })
    assert.ok(badge9.includes('tp-car-badge-overflow'))
    assert.ok(badge9.includes('>9<'))

    const html = renderSessionRaceTrackHtml(
      squads,
      mascotByKey,
      (r) => `${r.toFixed(1)} tok/s`,
      getMessages('en'),
      { kind: 'all' },
      null,
      [],
      Date.now(),
      slotByKey
    )
    assert.ok(html.includes('tp-race-stage-scrollable'), '10 lanes must enable internal vertical scrolling')
    assert.ok(html.includes('style="height:152px"'), 'Standard 9+ stage must lock viewport height to 152px')
  })
})

describe('Live Race Scheme A: Dynamic Multi-Lane Heights, Zones, Flip Boundary & Theme Hardware Tokens', () => {
  test('computeRaceTrackLayout matches exact dynamic heights for N=0..10 in standard and AAA themes', () => {
    assert.equal(computeRaceTrackLayout(0, false).stageHeight, 0)
    assert.equal(computeRaceTrackLayout(1, false).stageHeight, 46)
    assert.equal(computeRaceTrackLayout(1, true).stageHeight, 52)
    assert.equal(computeRaceTrackLayout(2, false).stageHeight, 60)
    assert.equal(computeRaceTrackLayout(2, true).stageHeight, 64)
    assert.equal(computeRaceTrackLayout(3, false).stageHeight, 80)
    assert.equal(computeRaceTrackLayout(3, true).stageHeight, 92)
    assert.equal(computeRaceTrackLayout(5, false).stageHeight, 128)
    assert.equal(computeRaceTrackLayout(5, true).stageHeight, 148)
    assert.equal(computeRaceTrackLayout(6, false).stageHeight, 152)
    assert.equal(computeRaceTrackLayout(6, false).scrollable, false)

    const std7 = computeRaceTrackLayout(7, false)
    assert.equal(std7.stageHeight, 152)
    assert.equal(std7.innerHeight, 176)
    assert.equal(std7.scrollable, true)

    const aaa7 = computeRaceTrackLayout(7, true)
    assert.equal(aaa7.stageHeight, 184)
    assert.equal(aaa7.innerHeight, 204)
    assert.equal(aaa7.scrollable, true)
  })

  test('computeRaceSquadPct maps all 4 states to orthogonal zones and flips badge at >= 70%', () => {
    const workingHigh = { lead: makeLiveCard({ sessionKey: 'w1', state: 'working', liveOutRate: 100 }), subagents: [], totalRate: 100, isOrphan: false }
    const workingLow = { lead: makeLiveCard({ sessionKey: 'w2', state: 'working', liveOutRate: 5 }), subagents: [], totalRate: 5, isOrphan: false }
    const thinking = { lead: makeLiveCard({ sessionKey: 't1', state: 'working', liveOutRate: 0 }), subagents: [], totalRate: 0, isOrphan: false }
    const waiting = { lead: makeLiveCard({ sessionKey: 'wt1', state: 'waiting', liveOutRate: 0 }), subagents: [], totalRate: 0, isOrphan: false }
    const blocked = { lead: makeLiveCard({ sessionKey: 'b1', state: 'blocked', liveOutRate: 0 }), subagents: [], totalRate: 0, isOrphan: false }

    const pHigh = computeRaceSquadPct(workingHigh, 0, 100).pct
    const pLow = computeRaceSquadPct(workingLow, 1, 100).pct
    assert.ok(pHigh >= 20 && pHigh <= 76, `High working pct ${pHigh} must be in [20, 76]`)
    assert.ok(pLow >= 20 && pLow <= 76, `Low working pct ${pLow} must be in [20, 76]`)
    assert.equal(shouldFlipRaceBadge(69, false), false)
    assert.equal(shouldFlipRaceBadge(70, false), true)
    assert.equal(shouldFlipRaceBadge(pHigh, false), true)
    assert.equal(shouldFlipRaceBadge(91, true), false)

    for (let i = 0; i < 8; i++) {
      const pThink = computeRaceSquadPct(thinking, i, 100).pct
      assert.ok(pThink >= 22 && pThink <= 28, `Thinking pct ${pThink} must stay in [22, 28]`)
      const pWait = computeRaceSquadPct(waiting, i, 100).pct
      assert.ok(pWait >= 8 && pWait <= 16, `Waiting pct ${pWait} must stay in [8, 16]`)
      const pBlock = computeRaceSquadPct(blocked, i, 100).pct
      assert.ok(pBlock >= 12 && pBlock <= 18, `Blocked pct ${pBlock} must stay in [12, 18]`)
    }
  })

  test('verifies orthogonal visual channels, wingman badges, done check chips, and zero legacy clutter in Live HTML', () => {
    const lead = makeLiveCard({ sessionKey: 'agy:lead', agent: 'antigravity', state: 'working', liveOutRate: 78, botName: 'sipx agent' })
    const sub = makeLiveCard({ sessionKey: 'agy:sub1', parentSessionKey: 'agy:lead', agent: 'antigravity', state: 'working', liveOutRate: 12, botName: 'sipx agent' })
    const think = makeLiveCard({ sessionKey: 'claude:t1', agent: 'claude', providerLabel: 'Anthropic', state: 'working', liveOutRate: 0, botName: 'sipx agent' })
    const wait = makeLiveCard({ sessionKey: 'codex:w1', agent: 'codex', providerLabel: 'OpenAI', state: 'waiting', liveOutRate: 0, botName: 'orca pluginer' })
    const block = makeLiveCard({ sessionKey: 'gemini:b1', agent: 'gemini', providerLabel: 'Google', state: 'blocked', liveOutRate: 0, botName: 'orca pluginer' })
    const done = makeLiveCard({ sessionKey: 'claude:d1', agent: 'claude', providerLabel: 'Anthropic', state: 'done', liveOutRate: 0, botName: 'sipx agent' })

    const html = renderDashboardShellHtml({
      snap: makeSnapshot([lead, think, wait, block, done], [sub]),
      tab: 'live',
      scope: 'all',
      locale: 'en',
      theme: 'orca'
    })

    // Car badges match 1:1 on track, leader, and session list
    assert.ok(html.includes('data-car-slot="1"'))
    assert.ok(html.includes('tp-car-badge-list'))
    assert.ok(html.includes('tp-car-badge-wing'))
    assert.ok(html.includes(`↳ ${formatWingmanSubLabel(1, 0)}`))
    assert.ok(html.includes('tp-car-badge-done'))

    // AAA inline short codes present in DOM (CSS-toggled under AAA)
    assert.ok(html.includes('>THK<'))
    assert.ok(html.includes('>WAIT<'))
    assert.ok(html.includes('>BLK<'))

    // Removed legacy multi-color clashes
    assert.equal(html.includes('tp-race-emote'), false)
    assert.equal(html.includes('tp-race-think-ring'), false)
    assert.equal(html.includes('tp-race-bot-pin'), false)
    assert.equal(html.includes('tp-racer-avatar'), false)
    assert.equal(html.includes('tp-agent-dot'), false)
    assert.ok(html.includes('tp-provider-logo'), 'Line 2 must retain clean provider logos')
    assert.equal(html.includes('var(--tp-claude)"/><rect'), false, 'F1 wings must not use AGENT_LIVERY_ACCENTS')
  })

  test('verifies WCAG 4-theme car/wheel CSS tokens, AAA non-opacity dimming, and zero outline: none in styles.css', () => {
    const css = fs.readFileSync(path.resolve('src/panel/styles.css'), 'utf8')
    assert.equal(/outline:\s*none/i.test(css), false, 'styles.css must not swallow :focus-visible with outline: none')

    // Track backgrounds & key WCAG car colors across all 4 themes
    for (const token of [
      '--tp-track-bg: #111620',
      '--tp-track-bg: #eef2f7',
      '--tp-track-bg: #0d141b',
      '--tp-track-bg: #08080a',
      '--tp-car-1: #60a5fa',
      '--tp-car-1: #1d4ed8',
      '--tp-car-4: #39ff88',
      '--tp-car-3: #fde047',
      '--tp-car-tire-fill: #273449',
      '--tp-car-tire-stroke: #cbd5e1',
      '--tp-car-tire-stroke: #d1fae5',
      '--tp-car-tire-stroke: #ffffff',
      '--tp-car-tire-sw: 1.15',
      '--tp-car-axle: #94a3b8',
      '--tp-car-axle: #e4e4e7',
      '--tp-car-wing-stroke: #ffffff',
      'html[data-tp-theme="aaa"] .tp-race-runner.tp-spotlight-dim',
      'translate(-86%, -50%)',
      'translate(-92%, -50%)',
      'outline: 1.5px dashed var(--tp-fg)'
    ]) {
      assert.ok(css.includes(token), `styles.css missing required token/rule: ${token}`)
    }
  })

  test('all 6 locales define raceCarNumberLabel and raceAaaStateShort', () => {
    const locales: readonly SupportedLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja', 'ko', 'cs']
    for (const loc of locales) {
      const m = getMessages(loc)
      assert.ok(m.raceCarNumberLabel(3).includes('3'), `${loc}: raceCarNumberLabel`)
      assert.ok(m.raceAaaStateShort.thinking.length > 0, `${loc}: raceAaaStateShort.thinking`)
      assert.ok(m.raceAaaStateShort.waiting.length > 0, `${loc}: raceAaaStateShort.waiting`)
      assert.ok(m.raceAaaStateShort.blocked.length > 0, `${loc}: raceAaaStateShort.blocked`)
    }
  })
})

describe('Live Race Scheme A: Bidirectional Hover/Focus Tooltip Portal & Click Separation', () => {
  test('hovering bottom session row activates top car spotlight + external tooltip portal, while clicking car opens Live I/O detail', () => {
    const s1 = makeLiveCard({ sessionKey: 'agy:s1', terminalId: 'term-1', liveOutRate: 75, title: 'Session One' })
    const s2 = makeLiveCard({ sessionKey: 'agy:s2', terminalId: 'term-2', liveOutRate: 0, title: 'Session Two' })
    const snap = makeSnapshot([s1, s2])

    type Listener = (ev: any) => void
    const appListeners = new Map<string, Listener[]>()
    const docListeners = new Map<string, Listener[]>()
    const winListeners = new Map<string, Listener[]>()
    let focusedTerminal: string | null = null

    class FakeClassList {
      private set = new Set<string>()
      add(...cls: string[]) { cls.forEach((c) => this.set.add(c)) }
      remove(...cls: string[]) { cls.forEach((c) => this.set.delete(c)) }
      toggle(c: string, force?: boolean) {
        if (force === undefined) {
          if (this.set.has(c)) this.set.delete(c)
          else this.set.add(c)
        } else if (force) this.set.add(c)
        else this.set.delete(c)
      }
      contains(c: string) { return this.set.has(c) }
    }

    interface FakeNode {
      tag: string
      dataset: Record<string, string>
      attrs: Record<string, string>
      style: Record<string, string>
      classList: FakeClassList
      innerHTML: string
      offsetWidth: number
      offsetHeight: number
      scrollTop: number
      tipSrcNode?: FakeNode
      closest: (sel: string) => FakeNode | null
      querySelector: (sel: string) => FakeNode | null
      setAttribute: (k: string, v: string) => void
      getBoundingClientRect: () => { left: number; right: number; top: number; bottom: number; width: number; height: number }
    }

    const makeNode = (
      tag: string,
      dataset: Record<string, string>,
      rect = { left: 100, right: 160, top: 10, bottom: 34, width: 60, height: 24 },
      tipSrcHtml = ''
    ): FakeNode => {
      const node: FakeNode = {
        tag,
        dataset,
        attrs: {},
        style: {},
        classList: new FakeClassList(),
        innerHTML: tipSrcHtml,
        offsetWidth: 180,
        offsetHeight: 48,
        scrollTop: 0,
        closest(sel: string) {
          for (const part of sel.split(',').map((s) => s.trim())) {
            if (part === '[data-race-agent-key]' && dataset.raceAgentKey) return node
            if (part === '[data-live-agent-key]' && dataset.liveAgentKey) return node
            if (part === '[data-focus-terminal-id]' && dataset.focusTerminalId) return node
            if (part === '[data-bot-filter-kind]' && dataset.botFilterKind) return node
          }
          return null
        },
        querySelector(sel: string) {
          if (sel === '.tp-race-tip-src') return node.tipSrcNode ?? null
          return null
        },
        setAttribute(k: string, v: string) { node.attrs[k] = v },
        getBoundingClientRect() { return rect }
      }
      if (tipSrcHtml) {
        const tipNode = makeNode('span', {}, rect)
        tipNode.innerHTML = tipSrcHtml
        node.tipSrcNode = tipNode
      }
      return node
    }

    const wrapNode = makeNode('div', { raceStageWrap: '1' }, { left: 0, right: 380, top: 0, bottom: 60, width: 380, height: 60 })
    const stageNode = makeNode('div', { raceStage: '1' }, { left: 0, right: 380, top: 0, bottom: 60, width: 380, height: 60 })
    const portalNode = makeNode('div', { raceTipPortal: '1' }, { left: 0, right: 200, top: 0, bottom: 48, width: 200, height: 48 })
    const runner1 = makeNode('div', { raceAgentKey: 'agy:s1', laneIndex: '0', pct: '76' }, { left: 260, right: 320, top: 8, bottom: 32, width: 60, height: 24 }, '<span>#1 Session One</span>')
    const runner2 = makeNode('div', { raceAgentKey: 'agy:s2', laneIndex: '1', pct: '24' }, { left: 80, right: 140, top: 34, bottom: 58, width: 60, height: 24 }, '<span>#2 Session Two</span>')
    const card1 = makeNode('div', { liveAgentKey: 'agy:s1', squadKey: 'agy:s1' })
    const card2 = makeNode('div', { liveAgentKey: 'agy:s2', squadKey: 'agy:s2' })
    const focusBtn1 = makeNode('button', { focusTerminalId: 'term-1' })

    let renderedHtml = ''
    let activeStageNode = stageNode
    const appRoot: any = {
      get innerHTML() { return renderedHtml },
      set innerHTML(v: string) {
        renderedHtml = v
        // Simulate fresh DOM node created on innerHTML rebuild (scrollTop resets to 0 unless restored)
        activeStageNode = makeNode('div', { raceStage: '1' }, { left: 0, right: 380, top: 0, bottom: 60, width: 380, height: 60 })
      },
      addEventListener(type: string, fn: Listener) {
        const list = appListeners.get(type) ?? []
        list.push(fn)
        appListeners.set(type, list)
      },
      contains: () => false,
      querySelector(sel: string) {
        if (sel === '[data-race-tip-portal]') return portalNode
        if (sel === '[data-race-stage-wrap]') return wrapNode
        if (sel === '[data-race-stage]') return activeStageNode
        return null
      },
      querySelectorAll(sel: string) {
        if (sel === '[data-race-agent-key]') return [runner1, runner2]
        if (sel === '[data-live-agent-key]') return [card1, card2]
        return []
      }
    }

    const pushHandlers: Array<(s: DashboardSnapshot) => void> = []
    const prevDoc = (globalThis as any).document
    const prevWin = (globalThis as any).window
    const prevStorage = (globalThis as any).localStorage
    const prevRaf = (globalThis as any).requestAnimationFrame
    const prevCaf = (globalThis as any).cancelAnimationFrame

    ;(globalThis as any).localStorage = { getItem: () => null, setItem: () => {} }
    ;(globalThis as any).requestAnimationFrame = () => 1
    ;(globalThis as any).cancelAnimationFrame = () => {}
    ;(globalThis as any).document = {
      hidden: false,
      activeElement: null,
      documentElement: { lang: 'en', setAttribute: () => {}, removeAttribute: () => {} },
      hasFocus: () => false,
      getElementById: (id: string) => (id === 'app' ? appRoot : null),
      addEventListener: (t: string, fn: Listener) => {
        const list = docListeners.get(t) ?? []
        list.push(fn)
        docListeners.set(t, list)
      },
      removeEventListener: () => {}
    }
    ;(globalThis as any).window = {
      orca: {
        locale: 'en',
        on: () => () => {},
        plugin: {
          request: async (method: string, payload?: any) => {
            if (method === 'dashboard.get') return snap
            if (method === 'session.focus') {
              focusedTerminal = payload?.terminalId ?? null
              return { ok: true }
            }
            if (method === 'agent.livePoll') return { agent: s1, generatedAt: snap.generatedAt }
            return null
          },
          on: (event: string, fn: any) => {
            if (event === 'dashboard.updated') pushHandlers.push(fn)
            return () => {}
          }
        }
      },
      addEventListener: (t: string, fn: Listener) => {
        const list = winListeners.get(t) ?? []
        list.push(fn)
        winListeners.set(t, list)
      },
      removeEventListener: () => {},
      matchMedia: () => ({ matches: false }),
      getSelection: () => ({ toString: () => '' })
    }

    try {
      initBrowserPanel()
      assert.ok(pushHandlers.length > 0)
      pushHandlers.forEach((fn) => fn(snap))

      // 1) Hover bottom card1 -> runner1 gets spotlight + from-row class AND external tooltip portal opens below lane 0
      for (const fn of appListeners.get('mouseover') ?? []) fn({ target: card1 })
      assert.equal(runner1.classList.contains('tp-spotlight-match'), true)
      assert.equal(runner1.classList.contains('tp-spotlight-from-row'), true)
      assert.equal(runner2.classList.contains('tp-spotlight-dim'), true)
      assert.equal(card1.classList.contains('tp-spotlight-match'), true)
      assert.equal(card2.classList.contains('tp-spotlight-dim'), true)
      assert.equal(portalNode.classList.contains('tp-race-tip-visible'), true, 'Hovering bottom row MUST pop open top racer tooltip portal')
      assert.equal(portalNode.classList.contains('tp-race-tip-below'), true, 'Lane 0 tooltip must open below to avoid top clipping')
      assert.equal(portalNode.attrs['aria-hidden'], 'false')
      assert.ok(portalNode.innerHTML.includes('#1 Session One'))

      // 1b) Scrollable 7+ race stage preserves scrollTop across 1s snapshot innerHTML re-renders
      activeStageNode.scrollTop = 48
      pushHandlers.forEach((fn) => fn({ ...snap, generatedAt: snap.generatedAt + 1000 }))
      assert.equal(activeStageNode.scrollTop, 48, 'Re-rendering on a new 1s snapshot must preserve [data-race-stage].scrollTop')

      // 2) Clicking focus terminal button stops propagation and does NOT open Live I/O detail
      let stopped = false
      for (const fn of appListeners.get('click') ?? []) {
        fn({ target: focusBtn1, stopPropagation: () => { stopped = true } })
      }
      assert.equal(stopped, true)
      assert.equal(focusedTerminal, 'term-1')
      assert.equal(renderedHtml.includes('id="tp-live-detail-root"'), false)

      // 3) Clicking track car directly opens Live I/O detail view (Owner Decision #2)
      for (const fn of appListeners.get('click') ?? []) {
        fn({ target: runner1, stopPropagation: () => {} })
      }
      assert.ok(renderedHtml.includes('id="tp-live-detail-root"'), 'Clicking track car must open Live I/O detail view')
    } finally {
      for (const fn of winListeners.get('pagehide') ?? []) fn({})
      ;(globalThis as any).document = prevDoc
      ;(globalThis as any).window = prevWin
      ;(globalThis as any).localStorage = prevStorage
      ;(globalThis as any).requestAnimationFrame = prevRaf
      ;(globalThis as any).cancelAnimationFrame = prevCaf
    }
  })
})
