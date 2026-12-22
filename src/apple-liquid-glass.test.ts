import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { assert, describe, mockHost, mountWorker, test } from 'orca/testing'
import {
  applyPanelThemeToDocument,
  detectChromiumSvgBackdropSupport,
  initBrowserPanel,
  isLiquidGlassTheme,
  normalizePanelTheme,
  PANEL_THEMES,
  parsePanelTheme,
  readStoredPanelTheme,
  renderDashboardShellHtml,
  THEME_STORAGE_KEY
} from './panel/app'
import { getMessages, type SupportedLocale } from './panel/i18n'
import type { DashboardSnapshot, LiveAgentCard, PanelTheme, PeriodSummary } from './protocol'
import * as workerModule from './worker'

const CSS_PATH = path.join(process.cwd(), 'src/panel/styles.css')
const HTML_PATH = path.join(process.cwd(), 'src/panel/index.html')

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '')
  const n = Number.parseInt(clean, 16)
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function blendRgbaOverHex(fgR: number, fgG: number, fgB: number, alpha: number, bgHex: string): string {
  const clean = bgHex.replace('#', '')
  const n = Number.parseInt(clean, 16)
  const bgR = (n >> 16) & 255
  const bgG = (n >> 8) & 255
  const bgB = n & 255
  const r = Math.round(fgR * alpha + bgR * (1 - alpha))
  const g = Math.round(fgG * alpha + bgG * (1 - alpha))
  const b = Math.round(fgB * alpha + bgB * (1 - alpha))
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`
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
  const re = new RegExp(`${varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*(#[0-9a-fA-F]{6})`)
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
  const now = Date.UTC(2026, 11, 22, 10, 0, 0)
  return {
    id: overrides.sessionKey,
    terminalId: 'term-1',
    agent: 'claude',
    providerLabel: 'Anthropic',
    modelLabel: 'claude-sonnet-4-6',
    reasoningLevels: ['high'],
    state: 'working',
    title: 'Liquid Glass telemetry check',
    projectName: 'orca-token-used',
    workspaceName: 'feat-apple-liquid-glass',
    workspacePath: '/repo/orca-token-used',
    botName: 'Atlas',
    updatedAt: now,
    tps: { liveTps: 42, avgTps: 28, peakTps: 60 },
    sparkline: [12, 24, 42],
    outSeries: [0, 15, 30, 42],
    inSeries: [0, 20, 15, 10],
    liveOutRate: 42,
    liveInRate: 10,
    tokens: { input: 6000, output: 1200, reasoning: 0, cacheRead: 2000, cacheWrite: 0, total: 9200, costUsd: 1.42 },
    ...overrides
  }
}

function makeSnapshot(overrides: Partial<DashboardSnapshot> = {}): DashboardSnapshot {
  const now = Date.UTC(2026, 11, 22, 10, 0, 0)
  return {
    generatedAt: now,
    workspace: {
      id: 'ws-1',
      project: 'orca-token-used',
      name: 'feat-apple-liquid-glass',
      branch: 'wilsonliu123/feat-apple-liquid-glass',
      path: '/repo/orca-token-used'
    },
    pricing: { source: 'online', syncedAt: now - 60_000, modelCount: 150, lastError: null },
    live: {
      tokens: { input: 6000, output: 1200, reasoning: 0, cacheRead: 2000, cacheWrite: 0, total: 9200, costUsd: 1.42 },
      tps: { liveTps: 42, avgTps: 28, peakTps: 60 },
      agents: [makeLiveCard({ sessionKey: 'claude:live-1' })],
      subagents: []
    },
    sessions: [],
    sessionsAll: [],
    periods: {
      all: { day: makeEmptyPeriod(), week: makeEmptyPeriod(), month: makeEmptyPeriod() },
      worktree: { day: makeEmptyPeriod(), week: makeEmptyPeriod(), month: makeEmptyPeriod() }
    },
    ...overrides
  }
}

describe('v2 Apple Liquid Glass: 5-Theme Registry, Migration & Bidirectional Persistence', () => {
  test('supports exact 5-theme order, migrates legacy glass -> glass-dark, and falls back unknown values to orca', () => {
    assert.deepEqual([...PANEL_THEMES], ['orca', 'glass-light', 'glass-dark', 'terminal', 'aaa'])

    for (const t of PANEL_THEMES) {
      assert.equal(normalizePanelTheme(t), t)
      assert.equal(parsePanelTheme(t), t)
      assert.equal(workerModule.parseStoredTheme(t), t)
    }

    assert.equal(normalizePanelTheme('glass'), 'glass-dark')
    assert.equal(parsePanelTheme('glass'), 'glass-dark')
    assert.equal(workerModule.parseStoredTheme('glass'), 'glass-dark')

    assert.equal(normalizePanelTheme('glass-pro'), 'orca')
    assert.equal(parsePanelTheme('glass-pro'), null)
    assert.equal(workerModule.parseStoredTheme('glass-pro'), null)
    assert.equal(normalizePanelTheme(null), 'orca')
    assert.equal(normalizePanelTheme(undefined), 'orca')
    assert.equal(workerModule.parseStoredTheme(123), null)

    assert.equal(isLiquidGlassTheme('glass-light'), true)
    assert.equal(isLiquidGlassTheme('glass-dark'), true)
    assert.equal(isLiquidGlassTheme('orca'), false)
    assert.equal(isLiquidGlassTheme('terminal'), false)
    assert.equal(isLiquidGlassTheme('aaa'), false)
  })

  test('worker storage:own hydrates legacy glass as glass-dark and persists glass-light / glass-dark round-trip', async () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-glass-own-'))
    const prevHome = process.env.TOKEN_PULSE_HOME_DIR
    process.env.TOKEN_PULSE_HOME_DIR = tmpHome
    workerModule.setWorktreePsRunnerForTests(async () => ({ items: [] }))

    const makeHost = (storageInit: Record<string, unknown>) =>
      mockHost({
        settings: { enableClaude: false, enableCodex: false, enableAntigravity: false, enableGemini: false },
        storage: storageInit,
        results: {
          'workspace.list': () => ({ workspaces: [], truncated: false }),
          'workspace.readContext': () => null,
          'agents.list': () => ({ agents: [] }),
          'agent.listSessions': () => ({ sessions: [], truncated: false }),
          'statusBar.update': () => ({ ok: true })
        }
      })

    try {
      // Legacy 'glass' in storage:own hydrates cleanly as 'glass-dark'
      const hostLegacy = makeHost({ [workerModule.WORKER_THEME_STORAGE_KEY]: 'glass' })
      const workerLegacy = await mountWorker(workerModule, { host: hostLegacy })
      try {
        const snap = await workerLegacy.request('dashboard.get', { forceScan: false })
        assert.equal(snap.theme, 'glass-dark')

        // theme.set persists glass-light
        const setRes = await workerLegacy.request('theme.set', { theme: 'glass-light' })
        assert.deepEqual(setRes, { ok: true, theme: 'glass-light' })
        assert.equal(hostLegacy.data().storage[workerModule.WORKER_THEME_STORAGE_KEY], 'glass-light')
        const snapAfter = await workerLegacy.request('dashboard.get', { forceScan: false })
        assert.equal(snapAfter.theme, 'glass-light')

        // theme.set with legacy 'glass' maps to 'glass-dark'
        const legacyRpc = await workerLegacy.request('theme.set', {
          theme: 'glass' as unknown as PanelTheme
        })
        assert.deepEqual(legacyRpc, { ok: true, theme: 'glass-dark' })
        assert.equal(hostLegacy.data().storage[workerModule.WORKER_THEME_STORAGE_KEY], 'glass-dark')
      } finally {
        await workerLegacy.deactivate()
      }
    } finally {
      if (prevHome === undefined) delete process.env.TOKEN_PULSE_HOME_DIR
      else process.env.TOKEN_PULSE_HOME_DIR = prevHome
      fs.rmSync(tmpHome, { recursive: true, force: true })
    }
  })

  test('panel migrates legacy localStorage glass -> glass-dark to both localStorage and worker storage:own', async () => {
    const prevWindow = (globalThis as Record<string, unknown>).window
    const prevDocument = (globalThis as Record<string, unknown>).document
    const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage

    const storage = new Map<string, string>([[THEME_STORAGE_KEY, 'glass']])
    const requests: Array<{ method: string; params: unknown }> = []
    const winListeners = new Map<string, Array<(ev: unknown) => void>>()
    const docEl = { lang: 'en', dataset: {} as Record<string, string>, classList: { toggle: () => false } }
    let html = ''

    const appRoot = {
      get innerHTML() {
        return html
      },
      set innerHTML(v: string) {
        html = v
      },
      contains: () => false,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {}
    }

    ;(globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v)
    }
    ;(globalThis as Record<string, unknown>).document = {
      hidden: false,
      activeElement: null,
      hasFocus: () => false,
      documentElement: docEl,
      getElementById: (id: string) => (id === 'app' ? appRoot : null),
      querySelector: () => null,
      addEventListener: () => {},
      removeEventListener: () => {}
    }
    ;(globalThis as Record<string, unknown>).window = {
      matchMedia: () => ({ matches: false }),
      getSelection: () => ({ toString: () => '' }),
      addEventListener: (t: string, fn: (ev: unknown) => void) => {
        const list = winListeners.get(t) ?? []
        list.push(fn)
        winListeners.set(t, list)
      },
      removeEventListener: () => {},
      orca: {
        locale: 'en',
        on: () => {},
        plugin: {
          on: () => {},
          request: async (method: string, params: unknown) => {
            requests.push({ method, params })
            if (method === 'dashboard.get') return makeSnapshot()
            return { ok: true, theme: 'glass-dark' }
          }
        }
      }
    }

    try {
      assert.equal(readStoredPanelTheme(), 'glass-dark')
      initBrowserPanel()
      await Promise.resolve()
      await Promise.resolve()
      assert.equal(docEl.dataset.tpTheme, 'glass-dark')
      assert.equal(storage.get(THEME_STORAGE_KEY), 'glass-dark')
      assert.ok(
        requests.some((r) => r.method === 'theme.set' && (r.params as { theme: string }).theme === 'glass-dark'),
        'Legacy localStorage glass value must migrate to worker storage:own as glass-dark'
      )
    } finally {
      for (const fn of winListeners.get('pagehide') ?? []) fn({})
      ;(globalThis as Record<string, unknown>).window = prevWindow
      ;(globalThis as Record<string, unknown>).document = prevDocument
      ;(globalThis as Record<string, unknown>).localStorage = prevLocalStorage
    }
  })
})

describe('v2 Apple Liquid Glass: 5-Option Menu DOM, Swatches, 6-Locale i18n & Chromium Refraction Gate', () => {
  test('renders exact 5 menuitemradio options in order with independent swatches and floating capsule markup', () => {
    const html = renderDashboardShellHtml({
      snap: makeSnapshot(),
      tab: 'live',
      scope: 'all',
      locale: 'zh-TW',
      theme: 'glass-light',
      themeMenuOpen: true
    })

    const optionMatches = [...html.matchAll(/data-theme-option="([^"]+)"/g)].map((m) => m[1])
    assert.deepEqual(optionMatches, ['orca', 'glass-light', 'glass-dark', 'terminal', 'aaa'])

    for (const theme of PANEL_THEMES) {
      assert.ok(html.includes(`tp-theme-swatch-${theme}`), `Missing swatch class for ${theme}`)
    }
    assert.ok(html.includes('role="menu"'))
    assert.equal((html.match(/role="menuitemradio"/g) ?? []).length, 5)
    assert.ok(html.includes('data-glass-nav="1"'))
    assert.ok(html.includes('class="tp-nav-refract-edge"'))
    assert.ok(html.includes('class="tp-tab-thumb" data-tab-thumb="1"'))

    // All 6 locales provide distinct non-empty labels & descriptions for glass-light and glass-dark
    const locales: SupportedLocale[] = ['zh-TW', 'zh-CN', 'en', 'ja', 'ko', 'cs']
    for (const loc of locales) {
      const m = getMessages(loc)
      assert.ok(m.themeOptions['glass-light'].label.trim().length > 0, `${loc}: glass-light label`)
      assert.ok(m.themeOptions['glass-light'].description.trim().length > 0, `${loc}: glass-light desc`)
      assert.ok(m.themeOptions['glass-dark'].label.trim().length > 0, `${loc}: glass-dark label`)
      assert.ok(m.themeOptions['glass-dark'].description.trim().length > 0, `${loc}: glass-dark desc`)
      assert.notEqual(m.themeOptions['glass-light'].label, m.themeOptions['glass-dark'].label)
    }

    // index.html declares the Chromium edge refraction SVG filter
    const indexHtml = fs.readFileSync(HTML_PATH, 'utf8')
    assert.ok(indexHtml.includes('id="lg-edge-refract"'))
    assert.ok(indexHtml.includes('<feTurbulence'))
    assert.ok(indexHtml.includes('<feGaussianBlur'))
    assert.ok(indexHtml.includes('<feDisplacementMap') && indexHtml.includes('scale="6"'))
  })

  test('detectChromiumSvgBackdropSupport enables only Chromium with SVG backdrop support and excludes Safari/Firefox', () => {
    const chromeUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36'
    const safariUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
    const firefoxUa = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:136.0) Gecko/20100101 Firefox/136.0'

    const supportsAll = () => true
    const supportsBlurOnly = (_p: string, v: string) => v.startsWith('blur(')

    assert.equal(detectChromiumSvgBackdropSupport(chromeUa, supportsAll), true)
    assert.equal(detectChromiumSvgBackdropSupport(chromeUa, supportsBlurOnly), false)
    assert.equal(detectChromiumSvgBackdropSupport(safariUa, supportsAll), false)
    assert.equal(detectChromiumSvgBackdropSupport(firefoxUa, supportsAll), false)

    // applyPanelThemeToDocument safely toggles tp-chromium-refract only for glass themes
    const prevDocument = (globalThis as Record<string, unknown>).document
    const classes = new Set<string>()
    ;(globalThis as Record<string, unknown>).document = {
      documentElement: {
        dataset: {} as Record<string, string>,
        classList: {
          toggle: (cls: string, force?: boolean) => {
            if (force) classes.add(cls)
            else classes.delete(cls)
            return Boolean(force)
          }
        }
      }
    }
    try {
      applyPanelThemeToDocument('orca')
      assert.equal(classes.has('tp-chromium-refract'), false)
    } finally {
      ;(globalThis as Record<string, unknown>).document = prevDocument
    }
  })
})

describe('v2 Apple Liquid Glass: Optical CSS Tokens, WCAG 2.2 AA Contrast, Backdrop Cap & A11y Fallbacks', () => {
  test('validates exact glass-light & glass-dark tokens, color-scheme locks, and WCAG 2.2 AA contrast over sculpted light orbs', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8')
    const lightGlassBlock = extractCssBlock(css, 'html[data-tp-theme="glass-light"] {')
    const darkGlassBlock = extractCssBlock(css, 'html[data-tp-theme="glass-dark"] {')

    assert.ok(lightGlassBlock.includes('color-scheme: light;'))
    assert.ok(darkGlassBlock.includes('color-scheme: dark;'))

    // Light glass semantic colors & worst-case orb blend check
    const lightExpected: Record<string, string> = {
      '--tp-bg': '#e6eef9',
      '--tp-fg': '#081226',
      '--tp-muted': '#2f405c',
      '--tp-accent': '#025c8f',
      '--tp-status-working': '#025c8f',
      '--tp-quota-warn': '#944006',
      '--tp-status-waiting': '#5e21c4',
      '--tp-quota-ok': '#036045',
      '--tp-status-blocked': '#b00f36',
      '--tp-quota-crit': '#b00f36',
      '--tp-status-done': '#3b4b63',
      '--tp-focus-ring': '#1d4ed8'
    }
    const lightSurfaces = [
      '#e6eef9',
      blendRgbaOverHex(124, 200, 255, 0.42, '#e6eef9'),
      blendRgbaOverHex(183, 162, 255, 0.36, '#e6eef9'),
      blendRgbaOverHex(108, 229, 200, 0.32, '#e6eef9'),
      blendRgbaOverHex(255, 208, 168, 0.24, '#e6eef9')
    ]
    for (const [varName, wantHex] of Object.entries(lightExpected)) {
      const actual = extractCssVarHex(lightGlassBlock, varName)
      assert.equal(actual, wantHex, `glass-light ${varName} must equal ${wantHex}`)
      if (varName !== '--tp-bg' && varName !== '--tp-focus-ring') {
        for (const bg of lightSurfaces) {
          const ratio = contrastRatio(actual, bg)
          assert.ok(
            ratio >= 4.5,
            `glass-light ${varName} (${actual}) on ${bg} contrast ${ratio.toFixed(2)} < 4.5:1 AA`
          )
        }
      }
    }

    // Dark glass semantic colors & brightest underwater orb check
    const darkExpected: Record<string, string> = {
      '--tp-bg': '#050914',
      '--tp-fg': '#f6f9ff',
      '--tp-muted': '#b6c8e6',
      '--tp-accent': '#7dd3fc',
      '--tp-status-working': '#7dd3fc',
      '--tp-quota-warn': '#fdba74',
      '--tp-status-waiting': '#d0c2ff',
      '--tp-quota-ok': '#6ee7b7',
      '--tp-status-blocked': '#fda4af',
      '--tp-quota-crit': '#fda4af',
      '--tp-status-done': '#bfd0e8',
      '--tp-focus-ring': '#7dd3fc'
    }
    const darkSurfaces = [
      '#050914',
      blendRgbaOverHex(19, 70, 168, 0.52, '#050914'),
      blendRgbaOverHex(67, 29, 138, 0.44, '#050914'),
      blendRgbaOverHex(12, 91, 110, 0.44, '#050914')
    ]
    for (const [varName, wantHex] of Object.entries(darkExpected)) {
      const actual = extractCssVarHex(darkGlassBlock, varName)
      assert.equal(actual, wantHex, `glass-dark ${varName} must equal ${wantHex}`)
      if (varName !== '--tp-bg' && varName !== '--tp-focus-ring') {
        for (const bg of darkSurfaces) {
          const ratio = contrastRatio(actual, bg)
          assert.ok(
            ratio >= 4.5,
            `glass-dark ${varName} (${actual}) on ${bg} contrast ${ratio.toFixed(2)} < 4.5:1 AA`
          )
        }
      }
    }
  })

  test('verifies Live Race 8 car liveries, tire/wing/body contrast tokens, backdrop-filter <= 3 layer cap, and a11y fallbacks', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8')
    const lightGlassBlock = extractCssBlock(css, 'html[data-tp-theme="glass-light"] {')
    const darkGlassBlock = extractCssBlock(css, 'html[data-tp-theme="glass-dark"] {')

    const lightCars: Record<string, [string, string]> = {
      '1': ['#1d4ed8', '#ffffff'],
      '2': ['#be123c', '#ffffff'],
      '3': ['#9a5805', '#ffffff'],
      '4': ['#047252', '#ffffff'],
      '5': ['#6d28d9', '#ffffff'],
      '6': ['#0c6b86', '#ffffff'],
      '7': ['#b51557', '#ffffff'],
      '8': ['#b83b0a', '#ffffff']
    }
    for (const [slot, [carBg, carFg]] of Object.entries(lightCars)) {
      assert.equal(extractCssVarHex(lightGlassBlock, `--tp-car-${slot}`), carBg)
      assert.equal(extractCssVarHex(lightGlassBlock, `--tp-car-${slot}-fg`), carFg)
      assert.ok(contrastRatio(carFg, carBg) >= 4.5, `glass-light car #${slot} badge must pass AA >= 4.5:1`)
    }
    assert.equal(extractCssVarHex(lightGlassBlock, '--tp-car-tire-fill'), '#0b1220')
    assert.equal(extractCssVarHex(lightGlassBlock, '--tp-car-tire-stroke'), '#020617')
    assert.equal(extractCssVarHex(lightGlassBlock, '--tp-car-wing-fill'), '#1a2538')
    assert.equal(extractCssVarHex(lightGlassBlock, '--tp-car-wing-stroke'), '#0b1220')
    assert.equal(extractCssVarHex(lightGlassBlock, '--tp-car-axle'), '#2c3c54')
    assert.ok(lightGlassBlock.includes('--tp-track-bg: rgba(205, 219, 239, 0.68);'))
    assert.ok(lightGlassBlock.includes('--tp-track-finish: rgba(15, 23, 42, 0.52);'))

    const darkCars: Record<string, [string, string]> = {
      '1': ['#60a5fa', '#07101f'],
      '2': ['#fb7185', '#07101f'],
      '3': ['#fbbf24', '#07101f'],
      '4': ['#3ee6a8', '#07101f'],
      '5': ['#c084fc', '#07101f'],
      '6': ['#22d3ee', '#07101f'],
      '7': ['#f472b6', '#07101f'],
      '8': ['#fb923c', '#07101f']
    }
    for (const [slot, [carBg, carFg]] of Object.entries(darkCars)) {
      assert.equal(extractCssVarHex(darkGlassBlock, `--tp-car-${slot}`), carBg)
      assert.equal(extractCssVarHex(darkGlassBlock, `--tp-car-${slot}-fg`), carFg)
      assert.ok(contrastRatio(carFg, carBg) >= 4.5, `glass-dark car #${slot} badge must pass AA >= 4.5:1`)
    }
    assert.equal(extractCssVarHex(darkGlassBlock, '--tp-car-tire-fill'), '#1e2d47')
    assert.equal(extractCssVarHex(darkGlassBlock, '--tp-car-tire-stroke'), '#dbeafe')
    assert.equal(extractCssVarHex(darkGlassBlock, '--tp-car-wing-stroke'), '#cbd5e1')
    assert.ok(darkGlassBlock.includes('--tp-track-bg: rgba(8, 18, 36, 0.68);'))

    // Positive html.light selectors only (zero negative chains)
    assert.equal(css.includes('html.light:not([data-tp-theme="terminal"])'), false)
    assert.ok(css.includes('html.light[data-tp-theme="orca"]'))

    // Strict backdrop-filter audit: only .tp-nav-sticky, .tp-nav-refract-edge, .tp-theme-menu, .tp-race-tip
    // may declare non-none backdrop-filter (and .tp-theme-menu / .tp-race-tip are mutually exclusive => <= 3 live)
    const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const activeBackdropValues = [...cssNoComments.matchAll(/(?<![a-z-])backdrop-filter:\s*([^;]+);/g)]
      .map((m) => m[1].trim())
      .filter((v) => !v.startsWith('none'))
    assert.ok(activeBackdropValues.length > 0, 'Expected active backdrop-filter rules for liquid glass')
    assert.equal(
      activeBackdropValues.some((v) => v.includes('url(#') && v.includes('blur(')),
      false,
      'Must never mix url(#...) and blur() in the same backdrop-filter declaration (breaks WebKit)'
    )

    // Verify every non-none backdrop-filter block targets ONLY allowed floating surfaces,
    // and .tp-race-tip only receives backdrop-filter when .tp-race-tip-visible is active
    const allowedTargets = ['.tp-nav-sticky', '.tp-nav-refract-edge', '.tp-theme-menu', '.tp-race-tip.tp-race-tip-visible']
    const ruleRegex = /([^{}]+)\{([^{}]*)\}/g
    let m: RegExpExecArray | null
    while ((m = ruleRegex.exec(cssNoComments)) !== null) {
      const selector = m[1].trim()
      const body = m[2]
      const values = [...body.matchAll(/(?<![a-z-])backdrop-filter:\s*([^;]+);/g)]
        .map((hit) => hit[1].trim())
        .filter((v) => !v.startsWith('none'))
      if (values.length === 0) continue
      const selectorList = selector.split(',').map((s) => s.trim())
      for (const s of selectorList) {
        assert.ok(
          allowedTargets.some((t) => s.includes(t)),
          `Disallowed backdrop-filter target (must stay <= 3 floating layers): ${s}`
        )
      }
    }

    // Explicit zero-blur guard on frameless surfaces
    assert.ok(css.includes('html[data-tp-theme="glass-light"] .tp-header'))
    assert.ok(css.includes('html[data-tp-theme="glass-light"] .tp-race-stage'))
    assert.ok(css.includes('html[data-tp-theme="glass-light"] .tp-quota-card'))
    assert.ok(css.includes('html[data-tp-theme="glass-light"] .tp-session-row'))

    // Reduced transparency and reduced motion accessibility fallbacks
    const reducedTransBlock = extractCssBlock(css, '@media (prefers-reduced-transparency: reduce) {')
    assert.ok(reducedTransBlock.includes('backdrop-filter: none !important;'))
    assert.ok(reducedTransBlock.includes('background-image: none !important;'))
    assert.ok(reducedTransBlock.includes('#eef2f7'))
    assert.ok(reducedTransBlock.includes('#ffffff'))
    assert.ok(reducedTransBlock.includes('rgba(15, 30, 58, 0.28)'))
    assert.ok(reducedTransBlock.includes('#090e1a'))
    assert.ok(reducedTransBlock.includes('#141f35'))
    assert.ok(reducedTransBlock.includes('rgba(196, 222, 255, 0.40)'))

    const reducedMotionBlock = extractCssBlock(css, '@media (prefers-reduced-motion: reduce) {')
    assert.ok(reducedMotionBlock.includes('.tp-tab-thumb'))
    assert.ok(reducedMotionBlock.includes('.tp-nav-sticky::after'))
  })

  test('enforces runtime mutual exclusion between .tp-theme-menu and .tp-race-tip, and updates --mx/--my pointer glint with reduced-motion guard', async () => {
    const prevWindow = (globalThis as Record<string, unknown>).window
    const prevDocument = (globalThis as Record<string, unknown>).document
    const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage
    const prevRaf = (globalThis as Record<string, unknown>).requestAnimationFrame
    const prevCaf = (globalThis as Record<string, unknown>).cancelAnimationFrame

    const storage = new Map<string, string>([[THEME_STORAGE_KEY, 'glass-light']])
    const appListeners = new Map<string, Array<(ev: unknown) => unknown>>()
    const winListeners = new Map<string, Array<(ev: unknown) => void>>()
    const docListeners = new Map<string, Array<(ev: unknown) => void>>()
    let mediaReduced = false
    let html = ''
    const rafQueue: Array<() => void> = []

    const props: Record<string, string> = {}
    const navWrap = {
      dataset: { glassNav: '1' },
      style: {
        setProperty: (k: string, v: string) => {
          props[k] = v
        }
      },
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 200, height: 36 }),
      closest: (sel: string) => (sel === '[data-glass-nav]' ? navWrap : null)
    }

    const portalClasses = new Set<string>(['tp-race-tip', 'tp-race-tip-portal', 'tp-race-tip-visible'])
    const portalAttrs: Record<string, string> = { 'aria-hidden': 'false' }
    const raceTipPortal = {
      classList: {
        add: (...c: string[]) => c.forEach((x) => portalClasses.add(x)),
        remove: (...c: string[]) => c.forEach((x) => portalClasses.delete(x)),
        toggle: (c: string, f?: boolean) => {
          const next = f !== undefined ? Boolean(f) : !portalClasses.has(c)
          if (next) portalClasses.add(c)
          else portalClasses.delete(c)
          return next
        },
        contains: (c: string) => portalClasses.has(c)
      },
      setAttribute: (k: string, v: string) => {
        portalAttrs[k] = v
      },
      style: {} as Record<string, string>
    }

    const triggerNode = {
      tagName: 'BUTTON',
      dataset: { themeTrigger: '1' },
      closest: (sel: string) => (sel === '[data-theme-trigger]' ? triggerNode : null)
    }

    const appRoot = {
      get innerHTML() {
        return html
      },
      set innerHTML(v: string) {
        html = v
      },
      contains: () => false,
      querySelector: (sel: string) => {
        if (sel === '[data-race-tip-portal]') return raceTipPortal
        return null
      },
      querySelectorAll: () => [],
      addEventListener: (type: string, fn: (ev: unknown) => unknown) => {
        const list = appListeners.get(type) ?? []
        list.push(fn)
        appListeners.set(type, list)
      }
    }

    ;(globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v)
    }
    ;(globalThis as Record<string, unknown>).document = {
      hidden: false,
      activeElement: null,
      hasFocus: () => false,
      documentElement: { lang: 'en', dataset: {}, classList: { toggle: () => false } },
      getElementById: (id: string) => (id === 'app' ? appRoot : null),
      querySelector: () => null,
      addEventListener: (t: string, fn: (ev: unknown) => void) => {
        const list = docListeners.get(t) ?? []
        list.push(fn)
        docListeners.set(t, list)
      },
      removeEventListener: () => {}
    }
    ;(globalThis as Record<string, unknown>).window = {
      matchMedia: () => ({ matches: mediaReduced }),
      getSelection: () => ({ toString: () => '' }),
      addEventListener: (t: string, fn: (ev: unknown) => void) => {
        const list = winListeners.get(t) ?? []
        list.push(fn)
        winListeners.set(t, list)
      },
      removeEventListener: () => {},
      orca: {
        locale: 'en',
        on: () => {},
        plugin: {
          on: () => {},
          request: async (method: string) => (method === 'dashboard.get' ? makeSnapshot() : { ok: true })
        }
      }
    }
    ;(globalThis as Record<string, unknown>).requestAnimationFrame = (cb: () => void) => {
      rafQueue.push(cb)
      return rafQueue.length
    }
    ;(globalThis as Record<string, unknown>).cancelAnimationFrame = () => {}

    try {
      initBrowserPanel()
      await Promise.resolve()
      await Promise.resolve()

      // Pointermove on floating capsule updates --mx/--my inside rAF
      for (const fn of appListeners.get('pointermove') ?? []) {
        fn({ target: navWrap, clientX: 65, clientY: 32 })
      }
      while (rafQueue.length > 0) rafQueue.shift()!()
      assert.equal(props['--mx'], '55.0px')
      assert.equal(props['--my'], '12.0px')

      // Under prefers-reduced-motion, pointermove skips updating --mx/--my
      mediaReduced = true
      for (const fn of appListeners.get('pointermove') ?? []) {
        fn({ target: navWrap, clientX: 120, clientY: 28 })
      }
      assert.equal(rafQueue.length, 0)
      assert.equal(props['--mx'], '55.0px')

      // Opening theme menu hides race tooltip portal (mutual exclusion)
      for (const fn of appListeners.get('click') ?? []) {
        await fn({ target: triggerNode, detail: 1, stopPropagation: () => {} })
      }
      assert.ok(html.includes('id="tp-theme-menu"'))
      assert.equal(portalClasses.has('tp-race-tip-visible'), false)
      assert.equal(portalAttrs['aria-hidden'], 'true')

      // Scrolling [data-race-stage] while themeMenuOpen=true must keep .tp-race-tip hidden
      const raceRunner = {
        dataset: { raceAgentKey: 'claude:live-1', laneIndex: '0', pct: '50' },
        closest: (sel: string) => (sel.includes('data-race-agent-key') ? raceRunner : null),
        querySelector: () => ({ innerHTML: '<span>tip</span>' }),
        classList: { remove: () => {}, toggle: () => false }
      }
      for (const fn of appListeners.get('mouseover') ?? []) {
        fn({ target: raceRunner, clientX: 40, clientY: 80 })
      }
      const raceStageEl = { matches: (sel: string) => sel === '[data-race-stage]' }
      for (const fn of appListeners.get('scroll') ?? []) {
        fn({ target: raceStageEl })
      }
      assert.equal(portalClasses.has('tp-race-tip-visible'), false)
      assert.equal(portalAttrs['aria-hidden'], 'true')
    } finally {
      for (const fn of winListeners.get('pagehide') ?? []) fn({})
      ;(globalThis as Record<string, unknown>).window = prevWindow
      ;(globalThis as Record<string, unknown>).document = prevDocument
      ;(globalThis as Record<string, unknown>).localStorage = prevLocalStorage
      ;(globalThis as Record<string, unknown>).requestAnimationFrame = prevRaf
      ;(globalThis as Record<string, unknown>).cancelAnimationFrame = prevCaf
    }
  })

  test('commits starting thumb rect with synchronous reflow before rAF transition on tab switch', async () => {
    const prevWindow = (globalThis as Record<string, unknown>).window
    const prevDocument = (globalThis as Record<string, unknown>).document
    const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage
    const prevRaf = (globalThis as Record<string, unknown>).requestAnimationFrame
    const prevCaf = (globalThis as Record<string, unknown>).cancelAnimationFrame

    const storage = new Map<string, string>([
      [THEME_STORAGE_KEY, 'glass-dark'],
      ['tp.activeTab', 'live']
    ])
    const appListeners = new Map<string, Array<(ev: unknown) => unknown>>()
    const winListeners = new Map<string, Array<(ev: unknown) => void>>()
    const rafQueue: Array<() => void> = []
    let html = ''
    let activeTab: 'live' | 'sessions' = 'live'
    const events: string[] = []

    const navEl = { attrs: {} as Record<string, string>, setAttribute: (k: string, v: string) => { navEl.attrs[k] = v } }
    const thumbStyle: Record<string, string> = {}
    const thumbEl = {
      style: new Proxy(thumbStyle, {
        set(target, prop: string, val: string) {
          target[prop] = val
          events.push(`style:${prop}=${val}`)
          return true
        }
      }),
      get offsetWidth() {
        events.push('reflow:offsetWidth')
        return 110
      }
    }
    const liveBtn = { offsetLeft: 4, offsetWidth: 110, dataset: { tab: 'live' }, closest: () => liveBtn }
    const sessionsBtn = { offsetLeft: 118, offsetWidth: 96, dataset: { tab: 'sessions' }, closest: (sel: string) => (sel === '[data-tab]' ? sessionsBtn : null) }

    const appRoot = {
      get innerHTML() {
        return html
      },
      set innerHTML(v: string) {
        html = v
      },
      contains: () => false,
      querySelector: (sel: string) => {
        if (sel === '.tp-nav') return navEl
        if (sel === '[data-tab-thumb]') return thumbEl
        if (sel === '.tp-nav-btn.active') return activeTab === 'live' ? liveBtn : sessionsBtn
        return null
      },
      querySelectorAll: () => [],
      addEventListener: (type: string, fn: (ev: unknown) => unknown) => {
        const list = appListeners.get(type) ?? []
        list.push(fn)
        appListeners.set(type, list)
      }
    }

    ;(globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v)
    }
    ;(globalThis as Record<string, unknown>).document = {
      hidden: false,
      activeElement: null,
      hasFocus: () => false,
      documentElement: { lang: 'en', dataset: {}, classList: { toggle: () => false } },
      getElementById: (id: string) => (id === 'app' ? appRoot : null),
      querySelector: () => null,
      addEventListener: () => {},
      removeEventListener: () => {}
    }
    ;(globalThis as Record<string, unknown>).window = {
      matchMedia: () => ({ matches: false }),
      getSelection: () => ({ toString: () => '' }),
      addEventListener: (t: string, fn: (ev: unknown) => void) => {
        const list = winListeners.get(t) ?? []
        list.push(fn)
        winListeners.set(t, list)
      },
      removeEventListener: () => {},
      orca: {
        locale: 'en',
        on: () => {},
        plugin: {
          on: () => {},
          request: async (method: string) => (method === 'dashboard.get' ? makeSnapshot() : { ok: true })
        }
      }
    }
    ;(globalThis as Record<string, unknown>).requestAnimationFrame = (cb: () => void) => {
      events.push('raf:schedule')
      rafQueue.push(cb)
      return rafQueue.length
    }
    ;(globalThis as Record<string, unknown>).cancelAnimationFrame = () => {}

    try {
      initBrowserPanel()
      await Promise.resolve()
      await Promise.resolve()
      assert.equal(navEl.attrs['data-thumb-ready'], '1')
      events.length = 0

      // Switch tab live -> sessions
      activeTab = 'sessions'
      for (const fn of appListeners.get('click') ?? []) {
        await fn({ target: sessionsBtn, stopPropagation: () => {} })
      }

      const oldXIdx = events.indexOf('style:transform=translateX(4px)')
      const oldWIdx = events.indexOf('style:width=110px')
      const reflowIdx = events.indexOf('reflow:offsetWidth')
      const rafIdx = events.indexOf('raf:schedule')
      assert.ok(oldXIdx >= 0 && oldWIdx > oldXIdx, 'Must set previous thumb position/width before reflow')
      assert.ok(reflowIdx > oldWIdx && rafIdx > reflowIdx, 'Must force synchronous offsetWidth reflow before scheduling rAF')

      // Executing rAF clears inline transition and slides to new tab rect
      while (rafQueue.length > 0) rafQueue.shift()!()
      assert.equal(thumbStyle.transition, '')
      assert.equal(thumbStyle.transform, 'translateX(118px)')
      assert.equal(thumbStyle.width, '96px')
    } finally {
      for (const fn of winListeners.get('pagehide') ?? []) fn({})
      ;(globalThis as Record<string, unknown>).window = prevWindow
      ;(globalThis as Record<string, unknown>).document = prevDocument
      ;(globalThis as Record<string, unknown>).localStorage = prevLocalStorage
      ;(globalThis as Record<string, unknown>).requestAnimationFrame = prevRaf
      ;(globalThis as Record<string, unknown>).cancelAnimationFrame = prevCaf
    }
  })
})
