import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { assert, describe, mockHost, mountWorker, test } from 'orca/testing'
import {
  captureFocusAnchor,
  initBrowserPanel,
  PANEL_THEMES,
  renderDashboardShellHtml,
  renderLiveAgentDetailHtml,
  renderQuotaGaugeSvg,
  restoreFocusAnchor,
  THEME_STORAGE_KEY
} from './panel/app'
import { getMessages, type SupportedLocale } from './panel/i18n'
import type {
  DashboardSnapshot,
  LiveAgentCard,
  PanelTheme,
  PeriodSummary,
  QuotaProviderSnapshot,
  WorktreeSessionItem
} from './protocol'
import * as workerModule from './worker'

const CSS_PATH = path.join(process.cwd(), 'src/panel/styles.css')
const I18N_PATH = path.join(process.cwd(), 'src/panel/i18n.ts')
const APP_PATH = path.join(process.cwd(), 'src/panel/app.ts')
const RACE_PATH = path.join(process.cwd(), 'src/panel/race.ts')
const WORKER_PATH = path.join(process.cwd(), 'src/worker.ts')
const PROTOCOL_PATH = path.join(process.cwd(), 'src/protocol.ts')

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '')
  const n = Number.parseInt(clean, 16)
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex)
  const l2 = relativeLuminance(bgHex)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

function extractCssBlock(css: string, selectorPrefix: string): string {
  const idx = css.indexOf(selectorPrefix)
  assert.ok(idx >= 0, `CSS block not found: ${selectorPrefix}`)
  const openIdx = css.indexOf('{', idx)
  assert.ok(openIdx >= 0, `Opening brace not found for ${selectorPrefix}`)
  let depth = 0
  for (let i = openIdx; i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}') {
      depth--
      if (depth === 0) return css.slice(openIdx + 1, i)
    }
  }
  throw new Error(`Unclosed CSS block for ${selectorPrefix}`)
}

function extractCssVarHex(block: string, varName: string): string {
  const re = new RegExp(`${varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*(?:var\\([^,]+,\\s*)?(#[0-9a-fA-F]{6})`)
  const m = block.match(re)
  assert.ok(m, `Expected hex token for ${varName}`)
  return m[1].toLowerCase()
}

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
    terminalId: 'term-1',
    agent: 'claude',
    providerLabel: 'Anthropic',
    modelLabel: 'claude-sonnet-4-6',
    reasoningLevels: ['high'],
    state: 'working',
    title: 'Implement Top 5 UI/UX Scheme A',
    projectName: 'orca-token-used',
    workspaceName: 'uiux-top5-scheme-a',
    workspacePath: '/repo/orca-token-used',
    botName: 'Atlas',
    updatedAt: now,
    tps: { liveTps: 36, avgTps: 24, peakTps: 52 },
    sparkline: [12, 24, 36],
    outSeries: Array.from({ length: 60 }, (_, i) => (i === 59 ? 36 : i % 10)),
    inSeries: Array.from({ length: 60 }, (_, i) => (i === 59 ? 18 : 5)),
    seriesEndSec: Math.floor(now / 1000),
    liveOutRate: 36,
    liveInRate: 18,
    tokens: {
      input: 6000,
      output: 1200,
      reasoning: 0,
      cacheRead: 2000,
      cacheWrite: 0,
      total: 9200,
      costUsd: 1.42
    },
    ...overrides
  }
}

function makeSession(overrides: Partial<WorktreeSessionItem> = {}): WorktreeSessionItem {
  const now = Date.UTC(2026, 11, 21, 10, 0, 0)
  return {
    sessionId: 'sess-1',
    agent: 'codex',
    providerLabel: 'OpenAI',
    modelLabel: 'gpt-5.4',
    title: 'Refactor panel tokens',
    projectName: 'orca-token-used',
    workspaceName: 'uiux-top5-scheme-a',
    workspacePath: '/repo/orca-token-used',
    updatedAt: now - 30_000,
    createdAt: now - 120_000,
    active: true,
    tps: { liveTps: 20, avgTps: 18, peakTps: 34 },
    tokens: {
      input: 7000,
      output: 1000,
      reasoning: 0,
      cacheRead: 1000,
      cacheWrite: 0,
      total: 9000,
      costUsd: 0.88
    },
    ...overrides
  }
}

function makeQuotaProvider(
  provider: QuotaProviderSnapshot['provider'],
  used5h: number,
  used7d: number,
  overrides: Partial<QuotaProviderSnapshot> = {}
): QuotaProviderSnapshot {
  const now = Date.UTC(2026, 11, 21, 10, 0, 0)
  return {
    provider,
    label: provider === 'codex' ? 'Codex' : provider === 'claude' ? 'Claude' : 'Antigravity',
    status: 'ok',
    error: null,
    accountEmail: 'dev@example.com',
    authKind: 'oauth',
    session: { usedPercent: used5h, windowMinutes: 300, resetsAt: now + 3 * 3_600_000, resetDescription: null },
    weekly: { usedPercent: used7d, windowMinutes: 10080, resetsAt: now + 4 * 86_400_000, resetDescription: null },
    pools: [],
    resetCredits: null,
    accounts: [],
    updatedAt: now - 60_000,
    officialQuotaAvailable: true,
    local: {
      window5h: { totalTokens: 10_000, inputTokens: 6000, outputTokens: 2000, reasoningTokens: 0, cacheReadTokens: 2000, cacheWriteTokens: 0, costUsd: 0.25, turnCount: 4, sessionCount: 1, rateLimitHits: 0 },
      window7d: { totalTokens: 120_000, inputTokens: 80_000, outputTokens: 20_000, reasoningTokens: 0, cacheReadTokens: 20_000, cacheWriteTokens: 0, costUsd: 2.5, turnCount: 40, sessionCount: 5, rateLimitHits: 0 }
    },
    ...overrides
  }
}

function makeSnapshot(overrides: Partial<DashboardSnapshot> = {}): DashboardSnapshot {
  const now = Date.UTC(2026, 11, 21, 10, 0, 0)
  return {
    generatedAt: now,
    workspace: {
      id: 'ws-1',
      project: 'orca-token-used',
      name: 'uiux-top5-scheme-a',
      branch: 'wilsonliu123/uiux-top5-scheme-a',
      path: '/repo/orca-token-used'
    },
    pricing: {
      source: 'online',
      syncedAt: now - 60_000,
      modelCount: 150,
      lastError: null
    },
    live: {
      tokens: { input: 60_000, output: 12_000, reasoning: 0, cacheRead: 20_000, cacheWrite: 0, total: 92_000, costUsd: 2.34 },
      tps: { liveTps: 36, avgTps: 24, peakTps: 52 },
      agents: [
        makeLiveCard({ sessionKey: 'claude:live-1', terminalId: 'term-1', state: 'working', liveOutRate: 36 }),
        makeLiveCard({ sessionKey: 'codex:live-2', terminalId: null, state: 'working', liveOutRate: 0, title: 'Thinking deeply' }),
        makeLiveCard({ sessionKey: 'gemini:live-3', terminalId: null, state: 'done', liveOutRate: 0, title: 'Finished work' })
      ],
      subagents: []
    },
    sessions: [makeSession()],
    sessionsAll: [makeSession()],
    periods: {
      all: { day: makeEmptyPeriod(), week: makeEmptyPeriod(), month: makeEmptyPeriod() },
      worktree: { day: makeEmptyPeriod(), week: makeEmptyPeriod(), month: makeEmptyPeriod() }
    },
    quotas: {
      source: 'live',
      syncedAt: now - 60_000,
      refreshing: false,
      lastError: null,
      alertPercent: 85,
      providers: [
        makeQuotaProvider('codex', 40, 88),
        makeQuotaProvider('claude', 96, 55)
      ]
    },
    ...overrides
  }
}

describe('Top 5 UI/UX Item 1: Scheme A Cross-Plugin Semantic Colors, Contrast & Zero Opacity Dimming', () => {
  test('enforces exact Scheme A semantic color table and WCAG 2.2 AA/AAA contrast ratios across all 4 themes', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8')
    const darkBlock = extractCssBlock(css, ':root {')
    const lightBlock = extractCssBlock(css, 'html.light:not([data-tp-theme="terminal"]):not([data-tp-theme="aaa"]) {')
    const terminalBlock = extractCssBlock(css, 'html[data-tp-theme="terminal"] {')
    const aaaBlock = extractCssBlock(css, 'html[data-tp-theme="aaa"] {')

    const expected: Array<{
      name: string
      block: string
      bg: string
      minRatio: Record<string, number>
      tokens: Record<string, string>
    }> = [
      {
        name: 'Dark',
        block: darkBlock,
        bg: '#0d0f14',
        minRatio: {
          '--tp-status-working': 7.0,
          '--tp-status-waiting': 7.0,
          '--tp-quota-warn': 7.0,
          '--tp-quota-ok': 7.0,
          '--tp-status-blocked': 7.0,
          '--tp-quota-crit': 7.0,
          '--tp-status-done': 4.5
        },
        tokens: {
          '--tp-accent': '#38bdf8',
          '--tp-status-working': '#38bdf8',
          '--tp-status-waiting': '#a78bfa',
          '--tp-quota-warn': '#fb923c',
          '--tp-quota-ok': '#34d399',
          '--tp-status-blocked': '#fb7185',
          '--tp-quota-crit': '#fb7185',
          '--tp-status-done': '#7c8ba1'
        }
      },
      {
        name: 'Light',
        block: lightBlock,
        bg: '#f8fafc',
        minRatio: {
          '--tp-status-working': 4.5,
          '--tp-status-waiting': 4.5,
          '--tp-quota-warn': 4.5,
          '--tp-quota-ok': 4.5,
          '--tp-status-blocked': 4.5,
          '--tp-quota-crit': 4.5,
          '--tp-status-done': 7.0
        },
        tokens: {
          '--tp-accent': '#0369a1',
          '--tp-status-working': '#0369a1',
          '--tp-status-waiting': '#7e22ce',
          '--tp-quota-warn': '#b45309',
          '--tp-quota-ok': '#047857',
          '--tp-status-blocked': '#be123c',
          '--tp-quota-crit': '#be123c',
          '--tp-status-done': '#475569'
        }
      },
      {
        name: 'Terminal',
        block: terminalBlock,
        bg: '#0a0e12',
        minRatio: {
          '--tp-status-working': 7.0,
          '--tp-status-waiting': 7.0,
          '--tp-quota-warn': 7.0,
          '--tp-quota-ok': 7.0,
          '--tp-status-blocked': 7.0,
          '--tp-quota-crit': 7.0,
          '--tp-status-done': 7.0
        },
        tokens: {
          '--tp-accent': '#5ce1ff',
          '--tp-status-working': '#5ce1ff',
          '--tp-status-waiting': '#c4b5fd',
          '--tp-quota-warn': '#ffb86c',
          '--tp-quota-ok': '#39ff88',
          '--tp-status-blocked': '#ff8da1',
          '--tp-quota-crit': '#ff8da1',
          '--tp-status-done': '#8eb89f'
        }
      },
      {
        name: '3A',
        block: aaaBlock,
        bg: '#000000',
        minRatio: {
          '--tp-status-working': 7.0,
          '--tp-status-waiting': 7.0,
          '--tp-quota-warn': 7.0,
          '--tp-quota-ok': 7.0,
          '--tp-status-blocked': 7.0,
          '--tp-quota-crit': 7.0,
          '--tp-status-done': 7.0,
          '--tp-car-2': 7.0
        },
        tokens: {
          '--tp-accent': '#7dd3fc',
          '--tp-status-working': '#7dd3fc',
          '--tp-status-waiting': '#d8b4fe',
          '--tp-quota-warn': '#fde047',
          '--tp-quota-ok': '#6ee7b7',
          '--tp-status-blocked': '#fda4af',
          '--tp-quota-crit': '#fda4af',
          '--tp-status-done': '#cbd5e1',
          '--tp-car-2': '#fda4af'
        }
      }
    ]

    for (const suite of expected) {
      for (const [varName, wantHex] of Object.entries(suite.tokens)) {
        const actual = extractCssVarHex(suite.block, varName)
        assert.equal(actual, wantHex, `${suite.name} ${varName} must match Scheme A (${wantHex})`)
        const floor = suite.minRatio[varName]
        if (floor) {
          const ratio = contrastRatio(actual, suite.bg)
          assert.ok(ratio >= floor, `${suite.name} ${varName} (${actual}) on ${suite.bg} contrast ${ratio.toFixed(2)} < ${floor}`)
        }
      }
    }

    // 3A --tp-car-2 on #18181b hover must reach AAA >= 7.0 (9.37:1)
    assert.ok(contrastRatio('#fda4af', '#18181b') >= 9.3, '3A --tp-car-2 on hover #18181b must reach >= 9.3:1 AAA')

    // Thinking state uses --tp-status-waiting (never dark --tp-antigravity)
    assert.ok(extractCssBlock(css, '.tp-rate-thinking {').includes('var(--tp-status-waiting)'))
    const html = renderDashboardShellHtml({ snap: makeSnapshot(), tab: 'live', scope: 'all', locale: 'zh-TW' })
    assert.ok(!html.includes('style="--tp-rail:var(--tp-antigravity)'), 'Thinking rail must use --tp-status-waiting')
    assert.ok(!html.includes('style="color:var(--tp-antigravity)"'), 'Thinking rate must use --tp-status-waiting')

    // No text container opacity dimming on done rows, hero unit, ruler, avg, hint, bot chip count
    assert.equal(css.includes('.tp-item-card.tp-row-state-done {\n  opacity:'), false)
    assert.equal(extractCssBlock(css, '.tp-hero-unit {').includes('opacity:'), false)
    assert.equal(extractCssBlock(css, '.tp-race-ruler {').includes('opacity:'), false)
    assert.equal(extractCssBlock(css, '.tp-session-avg {').includes('opacity:'), false)
    assert.equal(extractCssBlock(css, '.tp-sessions-hero-hint {').includes('opacity:'), false)
    assert.equal(extractCssBlock(css, '.tp-bot-chip-count {').includes('opacity:'), false)
    assert.ok(css.includes('html[data-tp-theme="aaa"] .tp-bot-chip-count'), '3A must explicitly lock .tp-bot-chip-count opacity: 1')

    // Unified 3A focus ring: 2.5px #fde047 + 1px #000000 inner isolation
    const aaaFocus = extractCssBlock(css, 'html[data-tp-theme="aaa"] :focus-visible {')
    assert.ok(aaaFocus.includes('2.5px solid #fde047'))
    assert.ok(aaaFocus.includes('1px #000000'))

    // Finish flash uses theme token and scrollable race stage has thin scrollbar
    const finishFlash = extractCssBlock(css, '.tp-race-finish-flash {')
    assert.ok(finishFlash.includes('var(--tp-race-finish-glow'))
    assert.equal(finishFlash.includes('rgba(16, 185, 129'), false)
    const scrollableStage = extractCssBlock(css, '.tp-race-stage-scrollable {')
    assert.ok(scrollableStage.includes('scrollbar-width: thin'))
    assert.ok(css.includes('.tp-race-stage-scrollable::-webkit-scrollbar'))
  })
})

describe('Top 5 UI/UX Item 2: WCAG 2.5.8 Hit Targets >= 24x24px', () => {
  test('all 6 high-frequency interactive controls enforce >= 24x24px minimum target size outside 3A', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8')
    const targets = [
      '.tp-focus-term-btn {',
      '.tp-scope-btn {',
      '.tp-bot-chip {',
      '.tp-io-back-btn {',
      '.tp-quota-refresh-btn {',
      '.tp-footer-sync-btn {'
    ]
    for (const sel of targets) {
      const block = extractCssBlock(css, sel)
      assert.ok(block.includes('min-height: 24px'), `${sel} must enforce min-height: 24px`)
      assert.ok(block.includes('min-width: 24px'), `${sel} must enforce min-width: 24px`)
    }
  })
})

describe('Top 5 UI/UX Item 3: CJK Typography, Deduplication, i18n Cleanup & storage:own Theme', () => {
  test('defines locale CJK font fallbacks, CJK typography rules, font-size floor, and cleaned i18n keys', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8')
    assert.ok(css.includes('"PingFang TC"') && css.includes('"Noto Sans TC"'))
    assert.ok(css.includes('"PingFang SC"') && css.includes('"Noto Sans SC"'))
    assert.ok(css.includes('"Hiragino Sans"') && css.includes('"Noto Sans JP"'))
    assert.ok(css.includes('"Apple SD Gothic Neo"') && css.includes('"Noto Sans KR"'))
    assert.ok(css.includes('var(--tp-cjk-mono)'), 'Terminal/mono font must include locale CJK fallback')
    assert.ok(css.includes(':is(:lang(zh), :lang(ja), :lang(ko)) .tp-session-title'))
    assert.ok(css.includes('line-height: 1.5;'))
    assert.ok(css.includes('line-break: strict;'))
    assert.ok(css.includes('letter-spacing: 0;'))

    // Font-size floor: metadata >= 11px and CJK labels >= 10.5px
    assert.ok(extractCssBlock(css, '.tp-kpi-label {').includes('font-size: 10.5px'))
    assert.ok(extractCssBlock(css, '.tp-kpi-meta {').includes('font-size: 11px'))
    assert.ok(extractCssBlock(css, '.tp-live-row-l2 {').includes('font-size: 11px'))
    assert.ok(extractCssBlock(css, '.tp-session-l2 {').includes('font-size: 11px'))
    assert.ok(extractCssBlock(css, '.tp-race-ruler {').includes('font-size: 10.5px'))
    assert.ok(extractCssBlock(css, '.tp-stats-worktree-sub {').includes('padding: 4px 14px'))

    // i18n spacing, new keys & zero dead keys
    assert.equal(getMessages('zh-TW').quotaResetsIn('2h'), '2h 後重置')
    assert.equal(getMessages('zh-CN').quotaResetsIn('2h'), '2h 后重置')

    const locales: SupportedLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja', 'ko', 'cs']
    for (const loc of locales) {
      const m = getMessages(loc)
      assert.ok(m.loadingLabel.trim().length > 0, `${loc}: loadingLabel`)
      assert.ok(m.backAriaLabel.trim().length > 0, `${loc}: backAriaLabel`)
    }

    const i18nSrc = fs.readFileSync(I18N_PATH, 'utf8')
    const ifaceBody = i18nSrc.match(/export interface UiMessages \{([\s\S]*?)\n\}/)?.[1] ?? ''
    const keys = [...ifaceBody.matchAll(/^  ([a-zA-Z0-9_]+):/gm)].map((m) => m[1])
    const i18nFuncs = i18nSrc.slice(i18nSrc.indexOf('export function resolveLocale'))
    const prodCorpus =
      [APP_PATH, RACE_PATH, WORKER_PATH, PROTOCOL_PATH].map((p) => fs.readFileSync(p, 'utf8')).join('\n') +
      '\n' +
      i18nFuncs
    const deadKeys = keys.filter((k) => !new RegExp(`\\.${k}\\b`).test(prodCorpus))
    assert.deepEqual(deadKeys, [], `i18n.ts must have zero dead keys, found: ${deadKeys.join(', ')}`)

    // Loading state and Live detail Back button use localized strings
    const loadingZhTw = renderDashboardShellHtml({ snap: null, tab: 'live', scope: 'all', locale: 'zh-TW' })
    assert.ok(loadingZhTw.includes('載入中…'))
    assert.equal(loadingZhTw.includes('Loading…'), false)

    const detailZhTw = renderLiveAgentDetailHtml(makeLiveCard({ sessionKey: 'claude:1' }), getMessages('zh-TW'))
    assert.ok(detailZhTw.includes('aria-label="返回"'))
    assert.equal(detailZhTw.includes('aria-label="Back"'), false)
  })

  test('deduplicates Sessions Hero and pads Stats worktree subtitle properly', () => {
    const snap = makeSnapshot()
    const sessionsNewestHtml = renderDashboardShellHtml({
      snap,
      tab: 'sessions',
      scope: 'all',
      sessionsScope: 'worktree',
      sessionsSort: 'newest',
      locale: 'zh-TW'
    })
    assert.equal(sessionsNewestHtml.includes('tp-sessions-hero-count'), false, 'Duplicate right-side session count must be removed')
    assert.equal(sessionsNewestHtml.includes('tp-sessions-hero-hint'), false, 'Redundant newest sort hint must be omitted')
    assert.equal(sessionsNewestHtml.includes('由新到舊排序'), false)
    assert.ok(sessionsNewestHtml.includes('1 個對話'))
    assert.ok(sessionsNewestHtml.includes('tp-sessions-hero-tok'))

    const sessionsCostHtml = renderDashboardShellHtml({
      snap,
      tab: 'sessions',
      scope: 'all',
      sessionsScope: 'worktree',
      sessionsSort: 'cost',
      locale: 'zh-TW'
    })
    assert.ok(sessionsCostHtml.includes('依花費由高到低排序'))

    const statsWtHtml = renderDashboardShellHtml({
      snap,
      tab: 'day',
      scope: 'worktree',
      locale: 'zh-TW'
    })
    assert.ok(statsWtHtml.includes('class="tp-stats-worktree-sub"'))
    assert.equal(statsWtHtml.includes('margin-top:-2px'), false)
  })

  test('worker persists theme to storage:own via theme.set and hydrates snap.theme on cold start', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-theme-own-'))
    const prevHome = process.env.TOKEN_PULSE_HOME_DIR
    process.env.TOKEN_PULSE_HOME_DIR = tmpHome
    workerModule.setWorktreePsRunnerForTests(async () => ({ items: [] }))
    const sharedStorage = new Map<string, unknown>()
    const makeTestHost = () =>
      mockHost({
        settings: { enableClaude: false, enableCodex: false, enableAntigravity: false, enableGemini: false },
        storage: Object.fromEntries(sharedStorage),
        results: {
          'workspace.list': () => ({ workspaces: [], truncated: false }),
          'workspace.readContext': () => null,
          'agents.list': () => ({ agents: [] }),
          'agent.listSessions': () => ({ sessions: [], truncated: false }),
          'statusBar.update': () => ({ ok: true })
        }
      })

    try {
      const host1 = makeTestHost()
      const worker1 = await mountWorker(workerModule, { host: host1 })
      try {
        const snapBefore = await worker1.request('dashboard.get', { forceScan: false })
        assert.equal(snapBefore.theme, undefined, 'Fresh storage:own without saved theme omits snap.theme')

        const res = await worker1.request('theme.set', { theme: 'aaa' })
        assert.deepEqual(res, { ok: true, theme: 'aaa' })
        const snapAfter = await worker1.request('dashboard.get', { forceScan: false })
        assert.equal(snapAfter.theme, 'aaa')
        assert.equal(host1.data().storage[workerModule.WORKER_THEME_STORAGE_KEY], 'aaa')
        sharedStorage.set(
          workerModule.WORKER_THEME_STORAGE_KEY,
          host1.data().storage[workerModule.WORKER_THEME_STORAGE_KEY]
        )
      } finally {
        await worker1.deactivate()
      }

      // Cold restart with persisted storage:own hydrates snap.theme immediately
      const host2 = makeTestHost()
      const worker2 = await mountWorker(workerModule, { host: host2 })
      try {
        const hydrated = await worker2.request('dashboard.get', { forceScan: false })
        assert.equal(hydrated.theme, 'aaa', 'Cold restart must hydrate theme from storage:own')
      } finally {
        await worker2.deactivate()
      }
    } finally {
      if (prevHome === undefined) delete process.env.TOKEN_PULSE_HOME_DIR
      else process.env.TOKEN_PULSE_HOME_DIR = prevHome
      fs.rmSync(tmpHome, { recursive: true, force: true })
    }
  })
})

describe('Top 5 UI/UX Item 4: A11y Structure (No Nested Buttons, Keyboard Nav, Non-Color Markers) & Live I/O Reduced Motion', () => {
  test('renders Live cards without nested buttons, fixes Stats ARIA, adds role="alert", aria-live, focus-visible, and non-color quota marks', () => {
    const snap = makeSnapshot()
    const liveHtml = renderDashboardShellHtml({ snap, tab: 'live', scope: 'all', locale: 'en' })

    // Card container must NOT be role="button" or tabindex="0"; trigger and focus buttons are direct siblings
    assert.equal(/class="tp-item-card[^"]*"[^>]*role="button"/.test(liveHtml), false, 'Card container must not have role="button"')
    assert.equal(/class="tp-item-card[^"]*"[^>]*tabindex="0"/.test(liveHtml), false, 'Card container must not have tabindex="0"')
    assert.ok(liveHtml.includes('class="tp-live-card-trigger"'))
    assert.ok(liveHtml.includes('class="tp-focus-term-btn tp-card-focus-btn"'))
    // Trigger button closes immediately before sibling focus button (zero nesting)
    assert.ok(
      /<button[\s\S]*?class="tp-live-card-trigger"[\s\S]*?><\/button>\s*<button[^>]*class="tp-focus-term-btn tp-card-focus-btn"/.test(liveHtml),
      'Card trigger button and focus terminal button must be direct siblings'
    )

    // Visually-hidden aria-live polite status region
    assert.ok(liveHtml.includes('id="tp-live-status" class="tp-sr-only" role="status" aria-live="polite"'))

    // Primary nav tabs use roving tabindex
    assert.ok(liveHtml.includes('role="tab" aria-selected="true" tabindex="0" data-nav-tab="1"'))
    assert.ok(liveHtml.includes('role="tab" aria-selected="false" tabindex="-1" data-nav-tab="1"'))

    // Stats period switcher uses role="group" + aria-pressed (not incomplete role="tablist")
    const statsHtml = renderDashboardShellHtml({ snap, tab: 'day', scope: 'all', locale: 'en' })
    const periodControls = statsHtml.match(/<div class="tp-period-controls">[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? ''
    assert.equal(periodControls.includes('role="tablist"'), false, 'Stats period switch must not use incomplete role="tablist"')
    assert.ok(periodControls.includes('role="group"'))
    assert.ok(periodControls.includes('aria-pressed="true"'))
    assert.ok(periodControls.includes('aria-pressed="false"'))

    // Quota SVG is decorative aria-hidden="true" with no hidden <text>, and warn/crit show ⚠ / ! across all themes
    const gauge = renderQuotaGaugeSvg(88, 'used', 85)
    assert.ok(gauge.includes('aria-hidden="true"'))
    assert.equal(gauge.includes('<text'), false)
    assert.equal(gauge.includes('role="img"'), false)

    for (const theme of PANEL_THEMES) {
      const quotasHtml = renderDashboardShellHtml({
        snap,
        tab: 'quotas',
        scope: 'all',
        locale: 'en',
        theme,
        quotasError: 'Quota sync failed'
      })
      assert.ok(quotasHtml.includes('class="tp-quota-sev-mark tp-quota-sev-warn" aria-hidden="true">⚠</span>'), `${theme}: warn must show ⚠`)
      assert.ok(quotasHtml.includes('class="tp-quota-sev-mark tp-quota-sev-crit" aria-hidden="true">!</span>'), `${theme}: crit must show !`)
      assert.ok(quotasHtml.includes('class="tp-quota-reason-banner tp-quota-reason-error" role="alert">Quota sync failed</div>'))
    }

    // Focus-visible rules exist for all 4 specified controls
    const css = fs.readFileSync(CSS_PATH, 'utf8')
    assert.ok(css.includes('.tp-collapse-summary:focus-visible'))
    assert.ok(css.includes('.tp-io-back-btn:focus-visible'))
    assert.ok(css.includes('.tp-quota-refresh-btn:focus-visible'))
    assert.ok(css.includes('.tp-footer-sync-btn:focus-visible'))
  })

  test('supports ArrowLeft/ArrowRight nav keyboard navigation, card selection guard, storage:own theme sync, and reduced-motion discrete Live I/O updates', async () => {
    const snap = makeSnapshot({ theme: 'terminal' })

    const prevWindow = (globalThis as Record<string, unknown>).window
    const prevDocument = (globalThis as Record<string, unknown>).document
    const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage
    const prevRaf = (globalThis as Record<string, unknown>).requestAnimationFrame
    const prevCancelRaf = (globalThis as Record<string, unknown>).cancelAnimationFrame
    const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

    let currentHtml = ''
    let selectionText = ''
    let mediaReduced = false
    let rafCalls = 0
    let cancelRafCalls = 0
    const requests: Array<{ method: string; params: unknown }> = []
    const appListeners = new Map<string, Array<(ev: unknown) => unknown>>()
    const winListeners = new Map<string, Array<(ev: unknown) => unknown>>()
    const docListeners = new Map<string, Array<(ev: unknown) => unknown>>()
    const pluginListeners = new Map<string, Array<(payload: unknown) => void>>()
    const storage = new Map<string, string>()

    interface MockEl {
      tagName: string
      id: string
      dataset: Record<string, string>
      textContent: string
      attrs: Record<string, string>
      focusCalls: number
      parent: MockEl | null
      closest: (sel: string) => MockEl | null
      focus: () => void
      setAttribute: (k: string, v: string) => void
      getAttribute: (k: string) => string | null
      classList: { toggle: () => boolean; add: () => void; remove: () => void }
    }

    let activeEl: MockEl | null = null
    const makeEl = (tag: string, dataset: Record<string, string> = {}, id = '', parent: MockEl | null = null): MockEl => {
      const node: MockEl = {
        tagName: tag.toUpperCase(),
        id,
        dataset,
        textContent: '',
        attrs: {},
        focusCalls: 0,
        parent,
        focus() {
          node.focusCalls++
          activeEl = node
        },
        setAttribute(k, v) {
          node.attrs[k] = v
        },
        getAttribute(k) {
          return node.attrs[k] ?? null
        },
        classList: { toggle: () => false, add: () => {}, remove: () => {} },
        closest(sel: string) {
          const parts = sel.split(',').map((s) => s.trim())
          let cur: MockEl | null = node
          while (cur) {
            for (const p of parts) {
              if (p === '[data-nav-tab]' && cur.dataset.navTab !== undefined) return cur
              if (p === '[data-tab]' && cur.dataset.tab !== undefined) return cur
              if (p === '[data-live-card-trigger]' && cur.dataset.liveCardTrigger !== undefined) return cur
              if (p === '[data-live-agent-key]' && cur.dataset.liveAgentKey !== undefined) return cur
              if (p === '[data-focus-terminal-id]' && cur.dataset.focusTerminalId !== undefined) return cur
              if (p === '[data-theme-option]' && cur.dataset.themeOption !== undefined) return cur
              if (p === '[data-theme-trigger]' && cur.dataset.themeTrigger !== undefined) return cur
              if (p === 'button' && cur.tagName === 'BUTTON') return cur
            }
            cur = cur.parent
          }
          return null
        }
      }
      return node
    }

    const navNodes = [
      makeEl('button', { navTab: '1', tab: 'live' }),
      makeEl('button', { navTab: '1', tab: 'sessions' }),
      makeEl('button', { navTab: '1', tab: 'day' }),
      makeEl('button', { navTab: '1', tab: 'quotas' })
    ]
    const outStrokeEl = makeEl('path')
    const outAreaEl = makeEl('path')
    const inStrokeEl = makeEl('path')
    const inAreaEl = makeEl('path')
    const liveStatusEl = makeEl('div', {}, 'tp-live-status')
    const monitorEl = makeEl('div', { detailSessionKey: 'claude:live-1' })

    const detailRoot = {
      querySelector: (sel: string) => {
        if (sel === '.tp-io-monitor') return monitorEl
        if (sel === '[data-io-path="out-stroke"]') return outStrokeEl
        if (sel === '[data-io-path="out-area"]') return outAreaEl
        if (sel === '[data-io-path="in-stroke"]') return inStrokeEl
        if (sel === '[data-io-path="in-area"]') return inAreaEl
        return null
      }
    }

    const appRoot = {
      get innerHTML() {
        return currentHtml
      },
      set innerHTML(v: string) {
        currentHtml = v
      },
      contains: () => true,
      querySelector: (sel: string) => {
        if (sel === '#tp-live-status') return liveStatusEl
        if (sel === '[data-theme-trigger]') return makeEl('button', { themeTrigger: '1' })
        return null
      },
      querySelectorAll: (sel: string) => {
        if (sel === '[data-nav-tab]') return navNodes
        if (sel === '[data-live-card-trigger]') return [makeEl('button', { liveCardTrigger: 'claude:live-1' })]
        return []
      },
      addEventListener(type: string, fn: (ev: unknown) => unknown) {
        const list = appListeners.get(type) ?? []
        list.push(fn)
        appListeners.set(type, list)
      }
    }

    const docEl = { lang: 'en', dataset: {} as Record<string, string> }
    ;(globalThis as Record<string, unknown>).window = {
      matchMedia: () => ({ matches: mediaReduced }),
      getSelection: () => ({ toString: () => selectionText }),
      addEventListener: (t: string, fn: (ev: unknown) => unknown) => {
        const list = winListeners.get(t) ?? []
        list.push(fn)
        winListeners.set(t, list)
      },
      removeEventListener: () => {},
      orca: {
        locale: 'en',
        on: () => {},
        plugin: {
          on: (ev: string, fn: (p: unknown) => void) => {
            const list = pluginListeners.get(ev) ?? []
            list.push(fn)
            pluginListeners.set(ev, list)
          },
          request: (method: string, params: unknown) => {
            requests.push({ method, params })
            if (method === 'dashboard.get') return Promise.resolve(JSON.parse(JSON.stringify(snap)))
            if (method === 'theme.set') return Promise.resolve({ ok: true, theme: (params as { theme: PanelTheme }).theme })
            if (method === 'agent.livePoll') {
              return Promise.resolve({ generatedAt: snap.generatedAt + 1000, agent: snap.live.agents[0] })
            }
            return Promise.resolve({ focused: true })
          }
        }
      }
    }
    ;(globalThis as Record<string, unknown>).document = {
      hidden: false,
      get activeElement() {
        return activeEl
      },
      hasFocus: () => true,
      documentElement: docEl,
      getElementById: (id: string) => {
        if (id === 'app') return appRoot
        if (id === 'tp-live-detail-root') return currentHtml.includes('id="tp-live-detail-root"') ? detailRoot : null
        return null
      },
      querySelector: () => null,
      addEventListener: (t: string, fn: (ev: unknown) => unknown) => {
        const list = docListeners.get(t) ?? []
        list.push(fn)
        docListeners.set(t, list)
      },
      removeEventListener: () => {}
    }
    ;(globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v)
    }
    ;(globalThis as Record<string, unknown>).requestAnimationFrame = () => {
      rafCalls++
      return rafCalls
    }
    ;(globalThis as Record<string, unknown>).cancelAnimationFrame = () => {
      cancelRafCalls++
    }
    Object.defineProperty(globalThis, 'navigator', { value: { language: 'en' }, configurable: true, writable: true })

    try {
      initBrowserPanel()
      await Promise.resolve()
      await Promise.resolve()

      // Worker snap.theme ('terminal') hydrates document and mirrors to localStorage
      assert.equal(docEl.dataset.tpTheme, 'terminal', 'Panel must adopt theme persisted in worker storage:own')
      assert.equal(storage.get(THEME_STORAGE_KEY), 'terminal')

      // Selecting theme persists to worker storage:own via theme.set RPC and announces cleanly after renderApp
      for (const fn of appListeners.get('click') ?? []) {
        await fn({ target: makeEl('button', { themeOption: 'aaa' }), stopPropagation: () => {} })
      }
      assert.equal(docEl.dataset.tpTheme, 'aaa')
      assert.ok(
        requests.some((r) => r.method === 'theme.set' && (r.params as { theme: string }).theme === 'aaa'),
        'Switching theme must persist via theme.set RPC'
      )
      assert.ok(
        currentHtml.includes('<div id="tp-live-status" class="tp-sr-only" role="status" aria-live="polite" aria-atomic="true"></div>'),
        'Rendered #tp-live-status must start empty before delayed aria-live announcement'
      )
      assert.equal(liveStatusEl.textContent, '', '#tp-live-status textContent must be cleared synchronously after renderApp')
      await new Promise((r) => setTimeout(r, 45))
      assert.ok(
        liveStatusEl.textContent.includes('Low-Vision 3A'),
        `Delayed aria-live update must announce active theme, got: ${liveStatusEl.textContent}`
      )

      // Subsequent non-switch dashboard.updated re-render must NOT bake stale announcement into DOM
      const nextSnap = makeSnapshot({ generatedAt: snap.generatedAt + 2000, theme: 'aaa' })
      for (const fn of pluginListeners.get('dashboard.updated') ?? []) {
        fn(JSON.parse(JSON.stringify(nextSnap)))
      }
      assert.ok(
        currentHtml.includes('<div id="tp-live-status" class="tp-sr-only" role="status" aria-live="polite" aria-atomic="true"></div>'),
        'Subsequent dashboard.updated render must not retain stale announcement text'
      )

      // Capture & restore focus anchor works with new sibling .tp-live-card-trigger button
      const trig = makeEl('button', { liveCardTrigger: 'claude:live-1' })
      const fakeRoot = {
        contains: () => true,
        querySelectorAll: (sel: string) => (sel === '[data-live-card-trigger]' ? [trig] : [])
      } as unknown as HTMLElement
      const anchor = captureFocusAnchor(fakeRoot, trig as unknown as Element, true)
      assert.deepEqual(anchor, { kind: 'card', sessionKey: 'claude:live-1' })
      assert.equal(restoreFocusAnchor(fakeRoot, anchor), trig as unknown as HTMLElement)

      // Selection guard prevents opening detail view while selecting text
      selectionText = 'selected text'
      for (const fn of appListeners.get('click') ?? []) {
        await fn({ target: makeEl('button', { liveCardTrigger: 'claude:live-1' }), stopPropagation: () => {} })
      }
      assert.equal(currentHtml.includes('id="tp-live-detail-root"'), false, 'Active text selection must prevent opening detail view')

      // Opening detail view under 3A (reduced motion) skips 60fps rAF and still updates SVG waveform discretely on poll
      selectionText = ''
      rafCalls = 0
      for (const fn of appListeners.get('click') ?? []) {
        await fn({ target: makeEl('button', { liveCardTrigger: 'claude:live-1' }), stopPropagation: () => {} })
      }
      await Promise.resolve()
      assert.ok(currentHtml.includes('id="tp-live-detail-root"'))
      assert.equal(rafCalls, 0, '3A reduced-motion mode must skip 60fps requestAnimationFrame loop')
      assert.ok((outStrokeEl.attrs.d ?? '').startsWith('M '), 'Discrete poll must still update Live I/O waveform path')

      // Switching to Orca theme + OS prefers-reduced-motion: true also skips rAF
      mediaReduced = true
      for (const fn of appListeners.get('click') ?? []) {
        await fn({ target: makeEl('button', { themeOption: 'orca' }), stopPropagation: () => {} })
      }
      assert.equal(rafCalls, 0, 'OS prefers-reduced-motion: reduce must skip 60fps rAF loop')

      // Turning off reduced motion starts rAF immediately
      mediaReduced = false
      for (const fn of appListeners.get('click') ?? []) {
        await fn({ target: makeEl('button', { themeOption: 'terminal' }), stopPropagation: () => {} })
      }
      assert.ok(rafCalls > 0, 'Normal motion theme with mediaReduced=false must run rAF')
      assert.ok(cancelRafCalls >= 0)

      // Primary nav ArrowRight / ArrowLeft keyboard navigation + delayed aria-live announcement
      let prevented = false
      for (const fn of appListeners.get('keydown') ?? []) {
        fn({ key: 'ArrowRight', target: navNodes[0], preventDefault: () => { prevented = true } })
      }
      assert.equal(prevented, true)
      assert.equal(storage.get('tp.activeTab'), 'sessions', 'ArrowRight from Live must switch to Sessions')
      assert.ok(navNodes[1].focusCalls > 0, 'ArrowRight must move focus to Sessions tab')
      assert.equal(liveStatusEl.textContent, '', 'Tab switch must clear #tp-live-status before delayed announcement')
      await new Promise((r) => setTimeout(r, 45))
      assert.equal(liveStatusEl.textContent, getMessages('en').tabs.sessions, 'ArrowRight must announce newly active tab after delay')

      for (const fn of appListeners.get('keydown') ?? []) {
        fn({ key: 'ArrowLeft', target: navNodes[1], preventDefault: () => {} })
      }
      assert.equal(storage.get('tp.activeTab'), 'live', 'ArrowLeft from Sessions must return to Live')
    } finally {
      for (const fn of [...(winListeners.get('pagehide') ?? [])]) fn({})
      ;(globalThis as Record<string, unknown>).window = prevWindow
      ;(globalThis as Record<string, unknown>).document = prevDocument
      ;(globalThis as Record<string, unknown>).localStorage = prevLocalStorage
      ;(globalThis as Record<string, unknown>).requestAnimationFrame = prevRaf
      ;(globalThis as Record<string, unknown>).cancelAnimationFrame = prevCancelRaf
      if (prevNavigator !== undefined) {
        Object.defineProperty(globalThis, 'navigator', prevNavigator)
      }
    }
  })
})
