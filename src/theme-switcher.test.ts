import fs from 'node:fs'
import path from 'node:path'
import { assert, describe, test } from 'orca/testing'
import {
  AGENT_COLORS,
  applyPanelThemeToDocument,
  captureFocusAnchor,
  computePanelRenderSignature,
  initBrowserPanel,
  normalizePanelTheme,
  PANEL_THEMES,
  type PanelTheme,
  readStoredPanelTheme,
  renderDashboardShellHtml,
  renderIoWaveformSvg,
  resolveLiveEscapeAction,
  restoreFocusAnchor,
  shouldReducePanelMotion,
  THEME_STORAGE_KEY
} from './panel/app'
import { getMessages, type SupportedLocale } from './panel/i18n'
import { buildActiveRaceSquads, renderF1CarSvg } from './panel/race'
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
  const now = Date.UTC(2026, 11, 15, 10, 0, 0)
  return {
    id: overrides.sessionKey,
    terminalId: 'term-1',
    agent: 'claude',
    providerLabel: 'Anthropic',
    modelLabel: 'claude-sonnet-4-6',
    reasoningLevels: ['high'],
    state: 'working',
    title: 'Implement theme switcher',
    projectName: 'orca-token-used',
    workspaceName: 'feat-theme-switcher',
    workspacePath: '/repo/orca-token-used',
    botName: 'Atlas',
    updatedAt: now,
    tps: { liveTps: 42.5, avgTps: 30, peakTps: 60 },
    sparkline: [12, 24, 36, 42.5],
    outSeries: [0, 15, 32, 42.5],
    inSeries: [0, 40, 20, 10],
    liveOutRate: 42.5,
    liveInRate: 10,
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

function makeSessionItem(overrides: Partial<WorktreeSessionItem> = {}): WorktreeSessionItem {
  const now = Date.UTC(2026, 11, 15, 10, 0, 0)
  return {
    sessionId: 'sess-1',
    agent: 'codex',
    providerLabel: 'OpenAI',
    modelLabel: 'gpt-5.4',
    title: 'Refactor panel tokens',
    projectName: 'orca-token-used',
    workspaceName: 'feat-theme-switcher',
    workspacePath: '/repo/orca-token-used',
    updatedAt: now - 30_000,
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
  used7d: number
): QuotaProviderSnapshot {
  const now = Date.UTC(2026, 11, 15, 10, 0, 0)
  return {
    provider,
    label: provider === 'codex' ? 'Codex' : provider === 'claude' ? 'Claude' : 'Antigravity',
    status: 'ok',
    authKind: 'oauth',
    accountEmail: 'dev@example.com',
    accountLabel: null,
    session: {
      usedPercent: used5h,
      remainingPercent: Math.max(0, 100 - used5h),
      resetsAt: now + 3 * 3_600_000,
      resetDescription: 'in 3h'
    },
    weekly: {
      usedPercent: used7d,
      remainingPercent: Math.max(0, 100 - used7d),
      resetsAt: now + 4 * 86_400_000,
      resetDescription: 'in 4d'
    },
    pools: [],
    resetCredits: null,
    local: {
      window5h: { tokens: 10_000, costUsd: 0.25, turns: 4, rateLimitHits: 0 },
      window7d: { tokens: 120_000, costUsd: 2.5, turns: 40, rateLimitHits: 0 }
    },
    accounts: [],
    error: null
  }
}

function makeSnapshot(now = Date.UTC(2026, 11, 15, 10, 0, 0)): DashboardSnapshot {
  const liveAgent1 = makeLiveCard({ sessionKey: 'claude:live-1', botName: 'Atlas', state: 'working', liveOutRate: 42.5 })
  const liveAgent2 = makeLiveCard({
    sessionKey: 'codex:live-2',
    agent: 'codex',
    providerLabel: 'OpenAI',
    modelLabel: 'gpt-5.4',
    botName: 'Nova',
    state: 'working',
    liveOutRate: 0,
    title: 'Thinking deeply'
  })
  const liveAgent3 = makeLiveCard({
    sessionKey: 'gemini:live-3',
    agent: 'gemini',
    providerLabel: 'Google',
    modelLabel: 'gemini-3.1-pro',
    botName: undefined,
    state: 'waiting',
    liveOutRate: 0,
    title: 'Waiting for user'
  })
  const liveAgent4 = makeLiveCard({
    sessionKey: 'antigravity:live-4',
    agent: 'antigravity',
    providerLabel: 'Antigravity',
    modelLabel: 'gemini-4',
    botName: undefined,
    state: 'blocked',
    liveOutRate: 0,
    title: 'Blocked on approval'
  })
  const liveAgent5 = makeLiveCard({
    sessionKey: 'claude:live-5',
    botName: undefined,
    state: 'done',
    liveOutRate: 0,
    title: 'Completed task'
  })

  return {
    generatedAt: now,
    workspace: {
      id: 'ws-1',
      project: 'orca-token-used',
      name: 'feat-theme-switcher',
      branch: 'wilsonliu123/feat-theme-switcher',
      path: '/repo/orca-token-used'
    },
    pricing: {
      source: 'online',
      syncedAt: now - 5 * 60_000,
      modelCount: 150,
      lastError: null
    },
    live: {
      tokens: {
        input: 60_000,
        output: 12_000,
        reasoning: 0,
        cacheRead: 20_000,
        cacheWrite: 0,
        total: 92_000,
        costUsd: 2.34
      },
      tps: { liveTps: 42.5, avgTps: 28.0, peakTps: 60.0 },
      agents: [liveAgent1, liveAgent2, liveAgent3, liveAgent4, liveAgent5],
      subagents: []
    },
    sessions: [makeSessionItem()],
    sessionsAll: [makeSessionItem()],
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
    }
  }
}

interface MockNode {
  tagName: string
  id: string
  dataset: Record<string, string>
  attrs: Record<string, string>
  parent: MockNode | null
  focusCalls: number
  closest: (selector: string) => MockNode | null
  focus: (opts?: unknown) => void
  blur: () => void
  classList: {
    add: (...cls: string[]) => void
    remove: (...cls: string[]) => void
    toggle: (cls: string, force?: boolean) => boolean
    contains: (cls: string) => boolean
  }
  getAttribute: (name: string) => string | null
  setAttribute: (name: string, val: string) => void
  removeAttribute: (name: string) => void
}

function makeMockNode(
  tagName: string,
  dataset: Record<string, string> = {},
  id = '',
  parent: MockNode | null = null
): MockNode {
  const classes = new Set<string>()
  const attrs: Record<string, string> = {}
  const node: MockNode = {
    tagName: tagName.toUpperCase(),
    id,
    dataset,
    attrs,
    parent,
    focusCalls: 0,
    closest(selector: string): MockNode | null {
      const parts = selector.split(',').map((s) => s.trim())
      let cur: MockNode | null = node
      while (cur) {
        for (const p of parts) {
          if (p === '[data-theme-trigger]' && cur.dataset.themeTrigger !== undefined) return cur
          if (p === '[data-theme-option]' && cur.dataset.themeOption !== undefined) return cur
          if (p === '[data-theme-menu-wrap]' && cur.dataset.themeMenuWrap !== undefined) return cur
          if (p === '[data-bot-filter-kind]' && cur.dataset.botFilterKind !== undefined) return cur
          if (p === '[data-live-agent-key]' && cur.dataset.liveAgentKey !== undefined) return cur
          if (p === '[data-live-back]' && cur.dataset.liveBack !== undefined) return cur
          if (p === '[data-tab]' && cur.dataset.tab !== undefined) return cur
          if (p === 'button' && cur.tagName === 'BUTTON') return cur
          if (p.startsWith('#') && cur.id === p.slice(1)) return cur
        }
        cur = cur.parent
      }
      return null
    },
    focus() {
      node.focusCalls++
    },
    blur() {},
    classList: {
      add: (...cls) => cls.forEach((c) => classes.add(c)),
      remove: (...cls) => cls.forEach((c) => classes.delete(c)),
      toggle: (cls, force) => {
        const next = force !== undefined ? Boolean(force) : !classes.has(cls)
        if (next) classes.add(cls)
        else classes.delete(cls)
        return next
      },
      contains: (cls) => classes.has(cls)
    },
    getAttribute: (name) => attrs[name] ?? null,
    setAttribute: (name, val) => {
      attrs[name] = val
    },
    removeAttribute: (name) => {
      delete attrs[name]
    }
  }
  return node
}

function mountThemePanelEnv(
  initialSnap: DashboardSnapshot,
  options?: {
    initialStorage?: Record<string, string>
    throwOnGet?: boolean
    throwOnSet?: boolean
    mediaReducedMotion?: boolean
  }
) {
  const prevWindow = (globalThis as Record<string, unknown>).window
  const prevDocument = (globalThis as Record<string, unknown>).document
  const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage
  const prevRaf = (globalThis as Record<string, unknown>).requestAnimationFrame
  const prevCaf = (globalThis as Record<string, unknown>).cancelAnimationFrame

  const storage = new Map<string, string>(Object.entries(options?.initialStorage ?? {}))
  const appListeners = new Map<string, Array<(ev: unknown) => unknown>>()
  const docListeners = new Map<string, Array<(ev: unknown) => unknown>>()
  const winListeners = new Map<string, Array<(ev: unknown) => unknown>>()
  const pluginListeners = new Map<string, Array<(payload: unknown) => void>>()

  let html = ''
  let activeElement: MockNode | null = null
  const documentElementDataset: Record<string, string> = {}

  const menuWrapNode = makeMockNode('div', { themeMenuWrap: '1' })
  const triggerNode = makeMockNode('button', { themeTrigger: '1' }, 'btn-theme-menu', menuWrapNode)
  const optionNodes: Record<PanelTheme, MockNode> = {
    orca: makeMockNode('button', { themeOption: 'orca' }, '', menuWrapNode),
    'glass-light': makeMockNode('button', { themeOption: 'glass-light' }, '', menuWrapNode),
    'glass-dark': makeMockNode('button', { themeOption: 'glass-dark' }, '', menuWrapNode),
    terminal: makeMockNode('button', { themeOption: 'terminal' }, '', menuWrapNode),
    aaa: makeMockNode('button', { themeOption: 'aaa' }, '', menuWrapNode)
  }

  for (const n of [
    triggerNode,
    optionNodes.orca,
    optionNodes['glass-light'],
    optionNodes['glass-dark'],
    optionNodes.terminal,
    optionNodes.aaa
  ]) {
    const origFocus = n.focus
    n.focus = (opts?: unknown) => {
      origFocus(opts)
      activeElement = n
    }
  }

  const appRoot = {
    get innerHTML() {
      return html
    },
    set innerHTML(next: string) {
      html = next
    },
    addEventListener(type: string, fn: (ev: unknown) => unknown) {
      const list = appListeners.get(type) ?? []
      list.push(fn)
      appListeners.set(type, list)
    },
    contains(el: unknown) {
      return (
        el === triggerNode ||
        el === optionNodes.orca ||
        el === optionNodes['glass-light'] ||
        el === optionNodes['glass-dark'] ||
        el === optionNodes.terminal ||
        el === optionNodes.aaa ||
        el === menuWrapNode
      )
    },
    querySelector(selector: string): MockNode | null {
      if (selector === '[data-theme-trigger]') return html.includes('data-theme-trigger') ? triggerNode : null
      if (selector === '[data-theme-option]') return html.includes('data-theme-option') ? optionNodes.orca : null
      return null
    },
    querySelectorAll(selector: string): MockNode[] {
      if (selector === '[data-theme-option]' && html.includes('id="tp-theme-menu"')) {
        return [
          optionNodes.orca,
          optionNodes['glass-light'],
          optionNodes['glass-dark'],
          optionNodes.terminal,
          optionNodes.aaa
        ]
      }
      return []
    }
  }

  const fakeDocument = {
    hidden: false,
    documentElement: {
      lang: 'en',
      dataset: documentElementDataset
    },
    get activeElement() {
      return activeElement
    },
    hasFocus: () => true,
    getElementById(id: string) {
      if (id === 'app') return appRoot
      return null
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type: string, fn: (ev: unknown) => unknown) {
      const list = docListeners.get(type) ?? []
      list.push(fn)
      docListeners.set(type, list)
    },
    removeEventListener(type: string, fn: (ev: unknown) => unknown) {
      const list = docListeners.get(type) ?? []
      docListeners.set(
        type,
        list.filter((f) => f !== fn)
      )
    }
  }

  const fakeWindow = {
    addEventListener(type: string, fn: (ev: unknown) => unknown) {
      const list = winListeners.get(type) ?? []
      list.push(fn)
      winListeners.set(type, list)
    },
    removeEventListener(type: string, fn: (ev: unknown) => unknown) {
      const list = winListeners.get(type) ?? []
      winListeners.set(
        type,
        list.filter((f) => f !== fn)
      )
    },
    matchMedia: () => ({ matches: Boolean(options?.mediaReducedMotion) }),
    getSelection: () => ({ toString: () => '' }),
    orca: {
      locale: 'en',
      on: () => {},
      plugin: {
        on(event: string, fn: (payload: unknown) => void) {
          const list = pluginListeners.get(event) ?? []
          list.push(fn)
          pluginListeners.set(event, list)
        },
        request: async (method: string) => {
          if (method === 'dashboard.get') return initialSnap
          if (method === 'agent.livePoll') return { agent: initialSnap.live.agents[0], generatedAt: initialSnap.generatedAt }
          return {}
        }
      }
    }
  }

  const fakeLocalStorage = {
    getItem(k: string): string | null {
      if (options?.throwOnGet) throw new Error('SecurityError: storage blocked')
      return storage.has(k) ? (storage.get(k) ?? null) : null
    },
    setItem(k: string, v: string): void {
      if (options?.throwOnSet) throw new Error('QuotaExceededError')
      storage.set(k, v)
    }
  }

  ;(globalThis as Record<string, unknown>).window = fakeWindow
  ;(globalThis as Record<string, unknown>).document = fakeDocument
  ;(globalThis as Record<string, unknown>).localStorage = fakeLocalStorage
  ;(globalThis as Record<string, unknown>).requestAnimationFrame = () => 1
  ;(globalThis as Record<string, unknown>).cancelAnimationFrame = () => {}

  return {
    storage,
    triggerNode,
    optionNodes,
    docListeners,
    winListeners,
    getHtml: () => html,
    getThemeAttr: () => documentElementDataset.tpTheme,
    getActiveElement: () => activeElement,
    setActiveElement(n: MockNode | null) {
      activeElement = n
    },
    async clickApp(target: MockNode, detail = 1) {
      let stopped = false
      const ev = {
        target,
        detail,
        stopPropagation: () => {
          stopped = true
        },
        preventDefault: () => {}
      }
      for (const fn of [...(appListeners.get('click') ?? [])]) {
        await fn(ev)
      }
      if (!stopped) {
        for (const fn of [...(docListeners.get('click') ?? [])]) {
          fn(ev)
        }
      }
    },
    clickOutside() {
      const outsideNode = makeMockNode('div', {}, 'outside')
      for (const fn of [...(docListeners.get('click') ?? [])]) {
        fn({ target: outsideNode })
      }
    },
    keydownApp(target: MockNode, key: string) {
      let prevented = false
      const ev = {
        target,
        key,
        preventDefault: () => {
          prevented = true
        }
      }
      for (const fn of [...(appListeners.get('keydown') ?? [])]) {
        fn(ev)
      }
      return prevented
    },
    keydownDocument(key: string) {
      let prevented = false
      const ev = {
        key,
        preventDefault: () => {
          prevented = true
        }
      }
      for (const fn of [...(docListeners.get('keydown') ?? [])]) {
        fn(ev)
      }
      return prevented
    },
    blurWindow() {
      for (const fn of [...(winListeners.get('blur') ?? [])]) {
        fn({})
      }
    },
    pushSnapshot(snap: DashboardSnapshot) {
      for (const fn of [...(pluginListeners.get('dashboard.updated') ?? [])]) {
        fn(snap)
      }
    },
    cleanup() {
      for (const fn of [...(winListeners.get('pagehide') ?? [])]) {
        fn({})
      }
      ;(globalThis as Record<string, unknown>).window = prevWindow
      ;(globalThis as Record<string, unknown>).document = prevDocument
      ;(globalThis as Record<string, unknown>).localStorage = prevLocalStorage
      ;(globalThis as Record<string, unknown>).requestAnimationFrame = prevRaf
      ;(globalThis as Record<string, unknown>).cancelAnimationFrame = prevCaf
    }
  }
}

describe('Item 488: Theme Switcher Persistence & Safe Fallback', () => {
  test('tp.theme defaults to orca, normalizes dirty values, survives localStorage exceptions, and persists switches', async () => {
    assert.equal(THEME_STORAGE_KEY, 'tp.theme')
    assert.deepEqual([...PANEL_THEMES], ['orca', 'glass-light', 'glass-dark', 'terminal', 'aaa'])
    assert.equal(normalizePanelTheme(null), 'orca')
    assert.equal(normalizePanelTheme(undefined), 'orca')
    assert.equal(normalizePanelTheme(''), 'orca')
    assert.equal(normalizePanelTheme('neon-dark'), 'orca')
    assert.equal(normalizePanelTheme('AAA'), 'orca')
    assert.equal(normalizePanelTheme('glass'), 'glass-dark')
    assert.equal(normalizePanelTheme('glass-light'), 'glass-light')
    assert.equal(normalizePanelTheme('glass-dark'), 'glass-dark')
    assert.equal(normalizePanelTheme('terminal'), 'terminal')
    assert.equal(normalizePanelTheme('aaa'), 'aaa')
    assert.equal(normalizePanelTheme('orca'), 'orca')

    const snap = makeSnapshot()

    // 1) Default when missing
    const envDefault = mountThemePanelEnv(snap)
    try {
      initBrowserPanel()
      assert.equal(envDefault.getThemeAttr(), 'orca')
      assert.equal(readStoredPanelTheme(), 'orca')

      // Open menu and switch to terminal, then aaa, then orca
      await envDefault.clickApp(envDefault.triggerNode)
      assert.ok(envDefault.getHtml().includes('id="tp-theme-menu"'))
      await envDefault.clickApp(envDefault.optionNodes.terminal)
      assert.equal(envDefault.getThemeAttr(), 'terminal')
      assert.equal(envDefault.storage.get('tp.theme'), 'terminal')
      assert.equal(envDefault.getHtml().includes('id="tp-theme-menu"'), false)

      await envDefault.clickApp(envDefault.triggerNode)
      await envDefault.clickApp(envDefault.optionNodes.aaa)
      assert.equal(envDefault.getThemeAttr(), 'aaa')
      assert.equal(envDefault.storage.get('tp.theme'), 'aaa')

      await envDefault.clickApp(envDefault.triggerNode)
      await envDefault.clickApp(envDefault.optionNodes.orca)
      assert.equal(envDefault.getThemeAttr(), 'orca')
      assert.equal(envDefault.storage.get('tp.theme'), 'orca')
    } finally {
      envDefault.cleanup()
    }

    // 2) Dirty value falls back safely to orca
    const envDirty = mountThemePanelEnv(snap, { initialStorage: { 'tp.theme': 'solarized-ultra' } })
    try {
      initBrowserPanel()
      assert.equal(readStoredPanelTheme(), 'orca')
      assert.equal(envDirty.getThemeAttr(), 'orca')
    } finally {
      envDirty.cleanup()
    }

    // 3) Throwing localStorage (getItem + setItem) never crashes and falls back to orca
    const envThrow = mountThemePanelEnv(snap, { throwOnGet: true, throwOnSet: true })
    try {
      assert.equal(readStoredPanelTheme(), 'orca')
      initBrowserPanel()
      assert.equal(envThrow.getThemeAttr(), 'orca')
      await envThrow.clickApp(envThrow.triggerNode)
      await envThrow.clickApp(envThrow.optionNodes.terminal)
      assert.equal(envThrow.getThemeAttr(), 'terminal')
    } finally {
      envThrow.cleanup()
    }

    // 4) applyPanelThemeToDocument writes dataset.tpTheme cleanly
    const envRestore = mountThemePanelEnv(snap, { initialStorage: { 'tp.theme': 'aaa' } })
    try {
      initBrowserPanel()
      assert.equal(envRestore.getThemeAttr(), 'aaa')
      applyPanelThemeToDocument('terminal')
      assert.equal(envRestore.getThemeAttr(), 'terminal')
    } finally {
      envRestore.cleanup()
    }
  })
})

describe('Item 488: Theme Menu ARIA, Keyboard Navigation, Dismissal & 2s Re-render Survival', () => {
  test('trigger sits left of #btn-refresh, renders icon+caret only with full menu ARIA, supports cyclic keyboard nav, outside click, and window.blur', async () => {
    const snap = makeSnapshot()
    const htmlClosed = renderDashboardShellHtml({
      snap,
      tab: 'live',
      scope: 'all',
      locale: 'en',
      theme: 'orca',
      themeMenuOpen: false
    })
    const triggerPos = htmlClosed.indexOf('id="btn-theme-menu"')
    const refreshPos = htmlClosed.indexOf('id="btn-refresh"')
    assert.ok(triggerPos > 0 && refreshPos > triggerPos, 'Theme trigger must appear left of #btn-refresh')
    assert.ok(htmlClosed.includes('aria-haspopup="menu"'))
    assert.ok(htmlClosed.includes('aria-expanded="false"'))
    assert.equal(htmlClosed.includes('id="tp-theme-menu"'), false)
    // Pure icon + caret trigger: no visible text label inside #btn-theme-menu
    const triggerMatch = htmlClosed.match(/<button[^>]*id="btn-theme-menu"[^>]*>([\s\S]*?)<\/button>/)
    assert.ok(triggerMatch, 'Trigger button must exist')
    const triggerText = triggerMatch[1].replace(/<svg[\s\S]*?<\/svg>/g, '').trim()
    assert.equal(triggerText, '', 'Trigger button must be icon + caret only without text label')

    const htmlOpen = renderDashboardShellHtml({
      snap,
      tab: 'live',
      scope: 'all',
      locale: 'en',
      theme: 'terminal',
      themeMenuOpen: true
    })
    assert.ok(htmlOpen.includes('aria-expanded="true"'))
    assert.ok(htmlOpen.includes('role="menu"'))
    const radioMatches = htmlOpen.match(/role="menuitemradio"/g) ?? []
    assert.equal(radioMatches.length, 5, 'Menu must render 5 menuitemradio options')
    assert.ok(htmlOpen.includes('data-theme-option="terminal"') && htmlOpen.includes('aria-checked="true"'))

    // Runtime keyboard cycling + Home/End + Enter/Space + outside click + window.blur
    const env = mountThemePanelEnv(snap)
    try {
      initBrowserPanel()
      env.pushSnapshot(snap)
      assert.equal((env.docListeners.get('click') ?? []).length, 1, 'Document click listener must be singleton')

      // ArrowDown on trigger opens menu and focuses current option (orca)
      assert.equal(env.keydownApp(env.triggerNode, 'ArrowDown'), true)
      assert.ok(env.getHtml().includes('id="tp-theme-menu"'))
      assert.equal(env.getActiveElement(), env.optionNodes.orca)

      // ArrowDown cycles orca -> glass-light -> glass-dark -> terminal -> aaa -> orca
      assert.equal(env.keydownApp(env.optionNodes.orca, 'ArrowDown'), true)
      assert.equal(env.getActiveElement(), env.optionNodes['glass-light'])
      assert.equal(env.keydownApp(env.optionNodes['glass-light'], 'ArrowDown'), true)
      assert.equal(env.getActiveElement(), env.optionNodes['glass-dark'])
      assert.equal(env.keydownApp(env.optionNodes['glass-dark'], 'ArrowDown'), true)
      assert.equal(env.getActiveElement(), env.optionNodes.terminal)
      assert.equal(env.keydownApp(env.optionNodes.terminal, 'ArrowDown'), true)
      assert.equal(env.getActiveElement(), env.optionNodes.aaa)
      assert.equal(env.keydownApp(env.optionNodes.aaa, 'ArrowDown'), true)
      assert.equal(env.getActiveElement(), env.optionNodes.orca)

      // ArrowUp wraps orca -> aaa; Home -> orca; End -> aaa
      assert.equal(env.keydownApp(env.optionNodes.orca, 'ArrowUp'), true)
      assert.equal(env.getActiveElement(), env.optionNodes.aaa)
      assert.equal(env.keydownApp(env.optionNodes.aaa, 'Home'), true)
      assert.equal(env.getActiveElement(), env.optionNodes.orca)
      assert.equal(env.keydownApp(env.optionNodes.orca, 'End'), true)
      assert.equal(env.getActiveElement(), env.optionNodes.aaa)

      // Enter selects aaa, closes menu, and returns focus to trigger
      assert.equal(env.keydownApp(env.optionNodes.aaa, 'Enter'), true)
      assert.equal(env.getThemeAttr(), 'aaa')
      assert.equal(env.getHtml().includes('id="tp-theme-menu"'), false)
      assert.equal(env.getActiveElement(), env.triggerNode)

      // Space on trigger opens menu; Space on terminal selects terminal and restores trigger focus
      assert.equal(env.keydownApp(env.triggerNode, ' '), true)
      assert.ok(env.getHtml().includes('id="tp-theme-menu"'))
      assert.equal(env.keydownApp(env.optionNodes.terminal, ' '), true)
      assert.equal(env.getThemeAttr(), 'terminal')
      assert.equal(env.getActiveElement(), env.triggerNode)

      // Outside click closes menu
      await env.clickApp(env.triggerNode)
      assert.ok(env.getHtml().includes('id="tp-theme-menu"'))
      env.clickOutside()
      assert.equal(env.getHtml().includes('id="tp-theme-menu"'), false)

      // window.blur closes menu
      await env.clickApp(env.triggerNode)
      assert.ok(env.getHtml().includes('id="tp-theme-menu"'))
      env.blurWindow()
      assert.equal(env.getHtml().includes('id="tp-theme-menu"'), false)

      // Remounting keeps singleton document click listener count === 1
      initBrowserPanel()
      assert.equal((env.docListeners.get('click') ?? []).length, 1)
    } finally {
      env.cleanup()
    }
  })

  test('Negative: Escape with menu open never closes Live detail view or clears active Bot filter, and 2s dashboard.updated preserves open menu & focus', async () => {
    // Pure resolveLiveEscapeAction priority check across all states & tabs
    assert.equal(
      resolveLiveEscapeAction({
        key: 'Escape',
        currentTab: 'live',
        selectedLiveAgentKey: 'claude:live-1',
        activeBotFilter: { kind: 'bot', botName: 'Atlas' },
        hoveredSpotlight: { kind: 'session', sessionKey: 'claude:live-1' },
        themeMenuOpen: true
      }),
      'close-theme-menu'
    )
    assert.equal(
      resolveLiveEscapeAction({
        key: 'Escape',
        currentTab: 'quotas',
        selectedLiveAgentKey: null,
        activeBotFilter: { kind: 'all' },
        hoveredSpotlight: null,
        themeMenuOpen: true
      }),
      'close-theme-menu'
    )
    assert.equal(
      resolveLiveEscapeAction({
        key: 'Escape',
        currentTab: 'live',
        selectedLiveAgentKey: 'claude:live-1',
        activeBotFilter: { kind: 'all' },
        hoveredSpotlight: null,
        themeMenuOpen: false
      }),
      'close-detail'
    )

    // Render signature must include theme & themeMenuOpen
    const snap = makeSnapshot()
    const baseSigInput = {
      snap,
      tab: 'live' as const,
      scope: 'all' as const,
      locale: 'en',
      theme: 'orca' as PanelTheme,
      themeMenuOpen: false,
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
    const sigClosed = computePanelRenderSignature(baseSigInput)
    const sigOpen = computePanelRenderSignature({ ...baseSigInput, themeMenuOpen: true })
    const sigTerminal = computePanelRenderSignature({ ...baseSigInput, theme: 'terminal' })
    assert.notEqual(sigClosed, sigOpen)
    assert.notEqual(sigClosed, sigTerminal)

    // FocusAnchor capture & restore for theme-trigger and theme-option
    const wrap = makeMockNode('div', { themeMenuWrap: '1' })
    const trig = makeMockNode('button', { themeTrigger: '1' }, 'btn-theme-menu', wrap)
    const optAaa = makeMockNode('button', { themeOption: 'aaa' }, '', wrap)
    const fakeRoot = {
      contains: () => true,
      querySelector: (sel: string) => (sel === '[data-theme-trigger]' ? trig : null),
      querySelectorAll: (sel: string) => (sel === '[data-theme-option]' ? [optAaa] : [])
    } as unknown as HTMLElement
    const trigAnchor = captureFocusAnchor(fakeRoot, trig as unknown as Element, true)
    assert.deepEqual(trigAnchor, { kind: 'theme-trigger' })
    assert.equal(restoreFocusAnchor(fakeRoot, trigAnchor), trig as unknown as HTMLElement)
    const optAnchor = captureFocusAnchor(fakeRoot, optAaa as unknown as Element, true)
    assert.deepEqual(optAnchor, { kind: 'theme-option', theme: 'aaa' })
    assert.equal(restoreFocusAnchor(fakeRoot, optAnchor), optAaa as unknown as HTMLElement)

    // Runtime test 1: Bot filter active + menu open -> 2s re-render preserves menu & focus, Escape closes ONLY menu
    const env = mountThemePanelEnv(snap)
    try {
      initBrowserPanel()
      env.pushSnapshot(snap)

      // Activate Atlas bot filter
      const botChip = makeMockNode('button', { botFilterKind: 'bot', botFilter: 'Atlas' })
      await env.clickApp(botChip)
      assert.ok(env.getHtml().includes('data-bot-filter="Atlas" aria-pressed="true"'))

      // Open theme menu and move focus to glass-light option
      env.keydownApp(env.triggerNode, 'ArrowDown')
      env.keydownApp(env.optionNodes.orca, 'ArrowDown')
      assert.equal(env.getActiveElement(), env.optionNodes['glass-light'])
      const prevFocusCount = env.optionNodes['glass-light'].focusCalls

      // Trigger 2s dashboard.updated full re-render -> menu stays open & focus restored
      const nextSnap = makeSnapshot(snap.generatedAt + 2000)
      env.pushSnapshot(nextSnap)
      assert.ok(env.getHtml().includes('id="tp-theme-menu"'), '2s dashboard.updated must NOT close theme menu')
      assert.ok(env.getHtml().includes('aria-expanded="true"'))
      assert.ok(
        env.optionNodes['glass-light'].focusCalls > prevFocusCount,
        '2s dashboard.updated must restore focus onto the active theme option'
      )

      // Press Escape -> closes ONLY theme menu, restores focus to trigger, Bot filter remains Atlas
      assert.equal(env.keydownDocument('Escape'), true)
      assert.equal(env.getHtml().includes('id="tp-theme-menu"'), false)
      assert.equal(env.getActiveElement(), env.triggerNode)
      assert.ok(
        env.getHtml().includes('data-bot-filter="Atlas" aria-pressed="true"'),
        'Escape closing theme menu must NOT clear activeBotFilter'
      )

      // Open Live detail view, then open theme menu, then press Escape -> detail view MUST stay open
      const liveCard = makeMockNode('div', { liveAgentKey: 'claude:live-1' })
      await env.clickApp(liveCard)
      assert.ok(env.getHtml().includes('id="tp-live-detail-root"'))

      await env.clickApp(env.triggerNode)
      assert.ok(env.getHtml().includes('id="tp-theme-menu"'))
      assert.equal(env.keydownDocument('Escape'), true)
      assert.equal(env.getHtml().includes('id="tp-theme-menu"'), false)
      assert.equal(env.getActiveElement(), env.triggerNode)
      assert.ok(
        env.getHtml().includes('id="tp-live-detail-root"'),
        'Escape closing theme menu must NOT close open Live detail view'
      )
    } finally {
      env.cleanup()
    }
  })
})

describe('Item 488: CSS Variable Discipline, 3A Semantic Tags & Reduced Motion Sync', () => {
  test('AGENT_COLORS and panel SVGs use CSS variables, AAA tags render across Live/Quotas/Cache, and aaa disables showSparks', () => {
    // AGENT_COLORS strictly uses CSS variables
    assert.equal(AGENT_COLORS.claude, 'var(--tp-claude)')
    assert.equal(AGENT_COLORS.codex, 'var(--tp-codex)')
    assert.equal(AGENT_COLORS.antigravity, 'var(--tp-antigravity)')
    assert.equal(AGENT_COLORS.gemini, 'var(--tp-gemini)')

    // I/O waveform uses CSS variable stops + stroke hook
    const wave = renderIoWaveformSvg([10, 25, 40], 'out')
    assert.ok(wave.html.includes('var(--tp-wave-top'))
    assert.ok(wave.html.includes('var(--tp-wave-mid'))
    assert.ok(wave.html.includes('var(--tp-wave-bot'))
    assert.ok(wave.html.includes('class="tp-io-wave-stroke"'))

    // F1 race car tire stroke uses CSS variable
    const snap = makeSnapshot()
    const { mascotByKey } = buildActiveRaceSquads(snap.live.agents, [])
    const carSvg = renderF1CarSvg(mascotByKey.get('claude:live-1')!, 'tp-race-mascot', { agent: 'claude' })
    assert.ok(carSvg.includes('stroke="var(--tp-car-tire-stroke, #475569)"'))

    // Brand emblem, sessions active dot, footer dot use CSS vars (no hardcoded #34d399/#facc15/#10b981/#f59e0b)
    const liveHtml = renderDashboardShellHtml({ snap, tab: 'live', scope: 'all', locale: 'zh-TW', theme: 'aaa' })
    assert.ok(liveHtml.includes('stroke="var(--tp-accent)"'))
    assert.ok(liveHtml.includes('fill="var(--tp-cost)"'))
    assert.ok(liveHtml.includes('background:var(--tp-status-working)'))
    assert.ok(liveHtml.includes('data-aaa-live-state="working"'))
    assert.ok(liveHtml.includes('data-aaa-live-state="thinking"'))
    assert.ok(liveHtml.includes('data-aaa-live-state="waiting"'))
    assert.ok(liveHtml.includes('data-aaa-live-state="blocked"'))
    assert.ok(liveHtml.includes('data-aaa-live-state="done"'))
    assert.ok(liveHtml.includes('data-aaa-cache-low="1"'))

    const sessionsHtml = renderDashboardShellHtml({ snap, tab: 'sessions', scope: 'all', locale: 'en', theme: 'aaa' })
    assert.ok(sessionsHtml.includes('background:var(--tp-status-working);margin-right:3px'))
    assert.ok(sessionsHtml.includes('style="--tp-rail:var(--tp-codex)"'))
    assert.ok(sessionsHtml.includes('data-aaa-cache-low="1"'))

    const quotasHtml = renderDashboardShellHtml({ snap, tab: 'quotas', scope: 'all', locale: 'en', theme: 'aaa' })
    assert.ok(quotasHtml.includes('data-aaa-quota-severity="normal"'))
    assert.ok(quotasHtml.includes('data-aaa-quota-severity="warn"'))
    assert.ok(quotasHtml.includes('data-aaa-quota-severity="crit"'))
    assert.ok(quotasHtml.includes('>WARN</span>'))
    assert.ok(quotasHtml.includes('>CRIT</span>'))

    // Reduced motion sync: aaa forces reduced motion even when OS media query is false
    assert.equal(shouldReducePanelMotion('orca', false), false)
    assert.equal(shouldReducePanelMotion('terminal', false), false)
    assert.equal(shouldReducePanelMotion('aaa', false), true)
    assert.equal(shouldReducePanelMotion('orca', true), true)

    // Runtime check: active -> done transition under aaa suppresses finishing sparks (showSparks: false)
    const t0 = Date.UTC(2026, 11, 15, 10, 0, 0)
    const activeSnap = makeSnapshot(t0)
    const doneSnap = makeSnapshot(t0 + 1000)
    doneSnap.live.agents[0] = { ...doneSnap.live.agents[0], state: 'done', liveOutRate: 0 }

    const envAaa = mountThemePanelEnv(activeSnap, {
      initialStorage: { 'tp.theme': 'aaa' },
      mediaReducedMotion: false
    })
    try {
      initBrowserPanel()
      envAaa.pushSnapshot(activeSnap)
      envAaa.pushSnapshot(doneSnap)
      const htmlAfterFinish = envAaa.getHtml()
      assert.ok(htmlAfterFinish.includes('tp-race-finishing'), 'Finishing car must still render in reduced mode')
      assert.ok(htmlAfterFinish.includes('tp-race-reduced'), 'aaa theme must apply tp-race-reduced to finishing car')
      assert.equal(htmlAfterFinish.includes('tp-race-spark'), false, 'aaa theme must disable finish sparks (showSparks: false)')
    } finally {
      envAaa.cleanup()
    }

    // Static CSS & CSP guardrails
    const indexHtml = fs.readFileSync(path.join(process.cwd(), 'src/panel/index.html'), 'utf8')
    assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/.test(indexHtml), false, 'index.html must not contain inline <script>')

    const css = fs.readFileSync(path.join(process.cwd(), 'src/panel/styles.css'), 'utf8')
    assert.equal(/html\s*\{[^}]*font-size\s*:/i.test(css), false, 'Must not set html { font-size }')
    assert.equal(/body\s*\{[^}]*zoom\s*:/i.test(css), false, 'Must not use body { zoom }')
    const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const rawLightMatches =
      cssNoComments.match(/html\.light(?!\[data-tp-theme="orca"\]|:not\(\[data-tp-theme\]\))/g) ?? []
    assert.equal(
      rawLightMatches.length,
      0,
      'Every html.light rule must positively target [data-tp-theme="orca"] or :not([data-tp-theme])'
    )
  })
})

describe('Item 488: 6-Locale i18n Parity for Theme Switcher & 3A Status Tags', () => {
  test('all 6 locales define non-empty translations for all theme options, ARIA labels, and 3A status tags', () => {
    const locales: SupportedLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja', 'ko', 'cs']
    const enMsg = getMessages('en')
    const expectedAaaKeys = Object.keys(enMsg.aaaStatusTags).sort()
    const expectedThemeKeys = Object.keys(enMsg.themeOptions).sort()

    for (const loc of locales) {
      const m = getMessages(loc)
      assert.ok(m.themeMenuAriaLabel.trim().length > 0, `${loc}: themeMenuAriaLabel`)
      assert.deepEqual(Object.keys(m.themeOptions).sort(), expectedThemeKeys, `${loc}: themeOptions keys`)
      assert.deepEqual(Object.keys(m.aaaStatusTags).sort(), expectedAaaKeys, `${loc}: aaaStatusTags keys`)

      for (const theme of PANEL_THEMES) {
        const opt = m.themeOptions[theme]
        assert.ok(opt.label.trim().length > 0, `${loc}: themeOptions.${theme}.label`)
        assert.ok(opt.description.trim().length > 0, `${loc}: themeOptions.${theme}.description`)
        const tip = m.themeTriggerTooltip(opt.label)
        assert.ok(tip.includes(opt.label), `${loc}: themeTriggerTooltip must include active theme label`)
      }

      for (const [k, v] of Object.entries(m.aaaStatusTags)) {
        assert.ok(v.trim().length > 0, `${loc}: aaaStatusTags.${k}`)
      }
    }
  })
})
