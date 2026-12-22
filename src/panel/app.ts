import type {} from 'orca/frame'
import {
  type ActiveRaceSnapshotEntry,
  buildActiveRaceSquads,
  buildFinishingSignature,
  buildSlotSignature,
  type FinishingRacerEntry,
  formatWingmanSubLabel,
  getBotToneIndex,
  type LiveBotFilter,
  matchesLiveBotFilter,
  normalizeBotName,
  reconcileFinishingRacers,
  renderBotPillHtml,
  renderCarBadgeHtml,
  renderSessionRaceTrackHtml,
  resolveEffectiveLiveBotFilter,
  slotColorIndex
} from './race'
import {
  type AgentKind,
  type AgentRunState,
  type BackgroundTaskInfo,
  classifyQuotaSeverity,
  type DashboardSnapshot,
  type LiveAgentCard,
  type LocalActivityBucket,
  type LocalDailyBucket,
  type LocalQuotaUsageWindow,
  mergeCostAvailabilityState,
  type PanelTheme,
  type PeriodSummary,
  type ProvenanceBucket,
  type ProvenanceClient,
  type ProvenanceSummary,
  type QuotaAccountSummary,
  type QuotaPool,
  type QuotaProviderKind,
  type QuotaProviderSnapshot,
  type QuotaResetCredits,
  type QuotaSeverity,
  type QuotasSnapshot,
  type QuotaWindow,
  type ScopeMode,
  type SessionsSortMode,
  type SourceFilterMode,
  type StatsBreakdownMode,
  type TimeBucket,
  type TokenBreakdown,
  type ViewTab,
  type WorktreeSessionItem
} from '../protocol'
import {
  type CostDisplayInput,
  formatCostDisplay,
  formatCountdown,
  formatDurationSpan,
  formatElapsedDuration,
  formatRateTokPerSec,
  formatRelativeTime,
  formatScaleTokPerSec,
  formatTokens,
  getCostDisplayTooltip,
  getMessages,
  type UiMessages
} from './i18n'
import { PROVIDER_LOGO_DATA } from './provider-logos'

export type { PanelTheme }
export const PANEL_THEMES: readonly PanelTheme[] = [
  'orca',
  'glass-light',
  'glass-dark',
  'terminal',
  'aaa'
]
export const THEME_STORAGE_KEY = 'tp.theme'

export function parsePanelTheme(value: unknown): PanelTheme | null {
  if (
    value === 'orca' ||
    value === 'glass-light' ||
    value === 'glass-dark' ||
    value === 'terminal' ||
    value === 'aaa'
  ) {
    return value
  }
  if (value === 'glass') return 'glass-dark'
  return null
}

export function normalizePanelTheme(value: unknown): PanelTheme {
  return parsePanelTheme(value) ?? 'orca'
}

export function isLiquidGlassTheme(theme: PanelTheme): boolean {
  return theme === 'glass-light' || theme === 'glass-dark'
}

export function detectChromiumSvgBackdropSupport(
  userAgent?: string,
  cssSupports?: (prop: string, value: string) => boolean
): boolean {
  const ua =
    typeof userAgent === 'string'
      ? userAgent
      : typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string'
        ? navigator.userAgent
        : ''
  const isChromium = /Chrome\/|Chromium\/|Edg\/|Electron\//.test(ua) && !/Firefox\/|OPR\//.test(ua)
  const isSafariOnly = /Safari\//.test(ua) && !isChromium
  if (!isChromium || isSafariOnly) return false
  const supportsFn =
    cssSupports ??
    (typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
      ? (p: string, v: string) => CSS.supports(p, v)
      : null)
  if (!supportsFn) return false
  try {
    return (
      supportsFn('backdrop-filter', 'blur(2px)') &&
      supportsFn('backdrop-filter', 'url(#lg-edge-refract)')
    )
  } catch {
    return false
  }
}

export function readStoredPanelTheme(): PanelTheme {
  try {
    if (typeof localStorage === 'undefined') return 'orca'
    return normalizePanelTheme(localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    return 'orca'
  }
}

export function applyPanelThemeToDocument(theme: PanelTheme): void {
  if (typeof document === 'undefined' || !document.documentElement) return
  const rootEl = document.documentElement as HTMLElement & {
    dataset?: DOMStringMap
    classList?: DOMTokenList
    setAttribute?: (name: string, value: string) => void
  }
  if (rootEl.dataset) {
    rootEl.dataset.tpTheme = theme
  } else if (typeof rootEl.setAttribute === 'function') {
    rootEl.setAttribute('data-tp-theme', theme)
  }
  if (rootEl.classList && typeof rootEl.classList.toggle === 'function') {
    rootEl.classList.toggle(
      'tp-chromium-refract',
      isLiquidGlassTheme(theme) && detectChromiumSvgBackdropSupport()
    )
  }
}

export function shouldReducePanelMotion(theme: PanelTheme, mediaMatches = false): boolean {
  return theme === 'aaa' || mediaMatches
}

// Apply persisted theme synchronously on module load before first render (CSP-safe, zero FOUC)
if (typeof document !== 'undefined') {
  applyPanelThemeToDocument(readStoredPanelTheme())
}

export const AGENT_COLORS: Record<AgentKind, string> = {
  claude: 'var(--tp-claude)',
  codex: 'var(--tp-codex)',
  antigravity: 'var(--tp-antigravity)',
  gemini: 'var(--tp-gemini)'
}

export const TAB_ORDER: readonly ViewTab[] = ['live', 'sessions', 'day', 'week', 'month', 'quotas']

const STATS_ICON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`

function isPeriodTab(tab: ViewTab): tab is 'day' | 'week' | 'month' {
  return tab === 'day' || tab === 'week' || tab === 'month'
}

/** Pure SVG icons for the 6 view tabs */
export const TAB_ICONS_SVG: Record<ViewTab, string> = {
  // Lightning pulse / Live activity
  live: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`,
  // Conversation bubbles (Current Worktree Sessions)
  sessions: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/></svg>`,
  // Today (Sun / 24h)
  day: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`,
  // Week (7-day bar calendar)
  week: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="M8 14h8"/></svg>`,
  // Month (30-day grid calendar)
  month: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><circle cx="8" cy="14" r="1" fill="currentColor"/><circle cx="12" cy="14" r="1" fill="currentColor"/><circle cx="16" cy="14" r="1" fill="currentColor"/><circle cx="8" cy="18" r="1" fill="currentColor"/><circle cx="12" cy="18" r="1" fill="currentColor"/><circle cx="16" cy="18" r="1" fill="currentColor"/></svg>`,
  // Quotas (240-degree gauge arc + needle)
  quotas: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5.64 19.36a9 9 0 1 1 12.72 0"/><path d="M12 13l3.5-3.5"/><circle cx="12" cy="13" r="1.5" fill="currentColor" stroke="none"/></svg>`
}

/** Dynamic multi-wave + energy spark emblem for header branding */
const BRAND_EMBLEM_SVG = `<svg viewBox="0 0 24 24" fill="none"><path class="tp-wave-path" d="M2 14.5C4.5 14.5 5.2 7.5 7.8 7.5C10.4 7.5 11.2 17.5 13.8 17.5C16.4 17.5 17.2 9.5 19.6 9.5C21 9.5 21.5 12 22 12" stroke="var(--tp-accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.2 2.8L9.6 9.4H13.4L11.2 15.6L16.4 8.2H12.6L13.2 2.8Z" fill="var(--tp-cost)" fill-opacity="0.95"/></svg>`

const THEME_TRIGGER_ICONS_SVG: Record<PanelTheme, string> = {
  orca: `<svg class="tp-theme-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" stroke="none"/></svg>`,
  'glass-light': `<svg class="tp-theme-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2c-3.8 4.9-6.5 8.1-6.5 11.3a6.5 6.5 0 0 0 13 0c0-3.2-2.7-6.4-6.5-11.3z"/><path d="M9.6 15.6a2.7 2.7 0 0 0 3.2 1.8" stroke-width="1.8"/></svg>`,
  'glass-dark': `<svg class="tp-theme-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2c-3.8 4.9-6.5 8.1-6.5 11.3a6.5 6.5 0 0 0 13 0c0-3.2-2.7-6.4-6.5-11.3z" fill="currentColor" fill-opacity="0.24"/><path d="M12 3.2c-3.8 4.9-6.5 8.1-6.5 11.3a6.5 6.5 0 0 0 13 0c0-3.2-2.7-6.4-6.5-11.3z"/><path d="M9.6 15.6a2.7 2.7 0 0 0 3.2 1.8" stroke-width="1.8"/></svg>`,
  terminal: `<svg class="tp-theme-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>`,
  aaa: `<svg class="tp-theme-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>`
}

const THEME_CARET_SVG = `<svg class="tp-theme-caret" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 4.5 6 7.5 9 4.5"/></svg>`

const THEME_CHECK_SVG = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3.5 8.5 6.5 11.5 12.5 4.5"/></svg>`

const REFRESH_ICON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>`

const FOCUS_TERMINAL_ICON_SVG = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11L11 5"/><path d="M6 5h5v5"/></svg>`

export function renderFocusTerminalBtnHtml(
  terminalId: string | null | undefined,
  msg: UiMessages,
  extraClass = ''
): string {
  const id = typeof terminalId === 'string' ? terminalId.trim() : ''
  if (!id) return ''
  const cls = extraClass ? `tp-focus-term-btn ${extraClass}` : 'tp-focus-term-btn'
  return `<button type="button" class="${cls}" data-focus-terminal-id="${escapeHtml(id)}" title="${escapeHtml(msg.focusTerminalTooltip)}" aria-label="${escapeHtml(msg.focusTerminalTooltip)}">${FOCUS_TERMINAL_ICON_SVG}</button>`
}

const WAVE_SECONDS = 60

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderCostPillHtml(
  cost: CostDisplayInput,
  msg: UiMessages,
  extraAttrs = ''
): string {
  const text = formatCostDisplay(cost)
  const tip = getCostDisplayTooltip(cost, msg)
  const cls = cost.costUnavailable ? 'tp-cost-pill tp-cost-unavailable' : 'tp-cost-pill'
  const titleAttr = tip ? ` title="${escapeHtml(tip)}"` : ''
  return `<span class="${cls}"${extraAttrs}${titleAttr}>${text}</span>`
}

function renderCostKpiHtml(cost: CostDisplayInput, msg: UiMessages): string {
  const text = formatCostDisplay(cost)
  const tip = getCostDisplayTooltip(cost, msg)
  const cls = cost.costUnavailable ? 'tp-kpi-value tp-kpi-cost tp-cost-unavailable' : 'tp-kpi-value tp-kpi-cost'
  const titleAttr = tip ? ` title="${escapeHtml(tip)}"` : ''
  return `<div class="${cls}"${titleAttr}>${text}</div>`
}

function renderCostInlineHtml(cost: CostDisplayInput, msg: UiMessages): string {
  const text = formatCostDisplay(cost)
  const tip = getCostDisplayTooltip(cost, msg)
  if (!tip) return text
  const clsAttr = cost.costUnavailable ? ' class="tp-cost-unavailable"' : ''
  return `<span${clsAttr} title="${escapeHtml(tip)}">${text}</span>`
}

function providerLogoHtml(providerLabel: string, agent?: AgentKind): string {
  if (agent === 'antigravity') {
    return `<img class="tp-provider-logo tp-provider-logo-antigravity" src="${PROVIDER_LOGO_DATA.antigravity}" alt="" aria-hidden="true" />`
  }
  const provider = providerLabel.toLowerCase()
  const key = provider.includes('openai')
    ? 'openai'
    : provider.includes('anthropic')
      ? 'anthropic'
      : provider.includes('google')
        ? 'google'
        : null
  if (!key) return ''
  return `<img class="tp-provider-logo tp-provider-logo-${key}" src="${PROVIDER_LOGO_DATA[key]}" alt="" aria-hidden="true" />`
}

function reasoningBadgeHtml(levels: string[] | undefined, msg: UiMessages): string {
  const values = Array.from(new Set((levels ?? []).filter((level) => level.trim())))
  const current = values.at(-1) ?? msg.reasoningNotRecorded
  const title = values.length > 0
    ? `${msg.reasoningLabel}: ${values.join(' → ')}`
    : `${msg.reasoningLabel}: ${msg.reasoningNotRecorded}`
  return `<span class="tp-reasoning-chip" title="${escapeHtml(title)}">${escapeHtml(current)}</span>`
}

export function formatProvenanceClientLabel(
  client: ProvenanceClient | undefined,
  label: string | null | undefined,
  msg: UiMessages
): string {
  if (client === 'orca') return msg.provenanceOrca
  if (client === 'cli') return msg.provenanceCli
  if (client === 'external-cli') return msg.provenanceExternalCli
  const trimmed = label?.trim()
  if (trimmed) return trimmed
  if (client === 'codex-app') return 'Codex App'
  if (client === 'vscode') return 'VS Code'
  if (client === 'agy-ide') return 'AGY IDE'
  return msg.provenanceExternal
}

export function renderProvenanceBadgeHtml(
  bucket: ProvenanceBucket | undefined,
  client: ProvenanceClient | undefined,
  label: string | null | undefined,
  msg: UiMessages
): string {
  if (!bucket || bucket === 'orca') return ''
  if (bucket === 'cli') {
    return `<span class="tp-prov-badge tp-prov-badge-cli" data-provenance-bucket="cli" title="${escapeHtml(msg.provenanceCliTooltip)}">${escapeHtml(msg.provenanceCli)}</span>`
  }
  const display = formatProvenanceClientLabel(client, label, msg)
  return `<span class="tp-prov-badge tp-prov-badge-external" data-provenance-bucket="external" title="${escapeHtml(display)}">${escapeHtml(display)}</span>`
}

/**
 * Computes largest-remainder integer percentages summing to 100 across active entries
 * while enforcing a 1% minimum floor for every active non-zero item.
 */
function computeLargestRemainderPercents(
  items: ReadonlyArray<{ active: boolean; weight: number }>
): number[] {
  const pcts = new Array<number>(items.length).fill(0)
  const activeIndices: number[] = []
  let denom = 0
  for (let i = 0; i < items.length; i++) {
    if (items[i].active) {
      activeIndices.push(i)
      denom += Math.max(0, items[i].weight)
    }
  }
  if (activeIndices.length === 0 || denom <= 0) return pcts

  const exact = new Array<number>(items.length).fill(0)
  let floorSum = 0
  for (const idx of activeIndices) {
    exact[idx] = (Math.max(0, items[idx].weight) / denom) * 100
    pcts[idx] = Math.floor(exact[idx])
    floorSum += pcts[idx]
  }
  let remainder = 100 - floorSum
  const byFrac = [...activeIndices].sort(
    (a, b) => (exact[b] - Math.floor(exact[b])) - (exact[a] - Math.floor(exact[a]))
  )
  for (let i = 0; i < byFrac.length && remainder > 0; i++) {
    pcts[byFrac[i]] += 1
    remainder--
  }
  for (const idx of activeIndices) {
    if (pcts[idx] === 0) {
      let donor = activeIndices[0]
      for (const cand of activeIndices) {
        if (pcts[cand] > pcts[donor]) donor = cand
      }
      if (pcts[donor] > 1) {
        pcts[idx] = 1
        pcts[donor] -= 1
      }
    }
  }
  return pcts
}

function hasAnyUnpricedProvenance(prov: ProvenanceSummary): boolean {
  if (
    prov.orca.costUnavailable ||
    prov.orca.hasUnpricedCost ||
    prov.external.costUnavailable ||
    prov.external.hasUnpricedCost ||
    prov.cli.costUnavailable ||
    prov.cli.hasUnpricedCost
  ) {
    return true
  }
  return (prov.clients ?? []).some((c) => Boolean(c.costUnavailable || c.hasUnpricedCost))
}

function computeProvenanceBucketShares(prov: ProvenanceSummary): {
  pct: Record<ProvenanceBucket, number>
  barWidth: Record<ProvenanceBucket, number>
} {
  const buckets: readonly ProvenanceBucket[] = ['orca', 'external', 'cli']
  const totalCost = prov.orca.costUsd + prov.external.costUsd + prov.cli.costUsd
  const useCost = totalCost > 0 && !hasAnyUnpricedProvenance(prov)
  const rawVals: Record<ProvenanceBucket, number> = {
    orca: useCost ? prov.orca.costUsd : prov.orca.tokens,
    external: useCost ? prov.external.costUsd : prov.external.tokens,
    cli: useCost ? prov.cli.costUsd : prov.cli.tokens
  }
  const denom = rawVals.orca + rawVals.external + rawVals.cli
  const pct: Record<ProvenanceBucket, number> = { orca: 0, external: 0, cli: 0 }
  const barWidth: Record<ProvenanceBucket, number> = { orca: 0, external: 0, cli: 0 }
  if (denom <= 0) return { pct, barWidth }

  const pctList = computeLargestRemainderPercents(
    buckets.map((b) => ({ active: prov[b].tokens > 0, weight: rawVals[b] }))
  )
  pct.orca = pctList[0]
  pct.external = pctList[1]
  pct.cli = pctList[2]

  // Visual bar widths with a tiny 2% floor so thin non-zero slivers remain visible
  const active = buckets.filter((b) => prov[b].tokens > 0)
  let rawWidthSum = 0
  for (const b of active) {
    barWidth[b] = Math.max(2, (rawVals[b] / denom) * 100)
    rawWidthSum += barWidth[b]
  }
  if (rawWidthSum > 0) {
    for (const b of active) {
      barWidth[b] = (barWidth[b] / rawWidthSum) * 100
    }
  }
  return { pct, barWidth }
}

function buildProvenanceClientsTooltip(prov: ProvenanceSummary, msg: UiMessages): string {
  const clients = (prov.clients ?? []).filter((c) => c.tokens > 0)
  const totalCost = prov.orca.costUsd + prov.external.costUsd + prov.cli.costUsd
  const useCost = totalCost > 0 && !hasAnyUnpricedProvenance(prov)
  const parts: string[] = []
  if (clients.length > 0) {
    const clientPcts = computeLargestRemainderPercents(
      clients.map((c) => ({ active: c.tokens > 0, weight: useCost ? c.costUsd : c.tokens }))
    )
    for (let i = 0; i < clients.length; i++) {
      const c = clients[i]
      const name = formatProvenanceClientLabel(c.client, c.label, msg)
      parts.push(`${name}: ${clientPcts[i]}% (${formatCostDisplay(c)} · ${formatTokens(c.tokens)} tok)`)
    }
  } else {
    const { pct } = computeProvenanceBucketShares(prov)
    if (prov.orca.tokens > 0) parts.push(`${msg.provenanceOrca}: ${pct.orca}% (${formatCostDisplay(prov.orca)})`)
    if (prov.external.tokens > 0) parts.push(`${msg.provenanceExternal}: ${pct.external}% (${formatCostDisplay(prov.external)})`)
    if (prov.cli.tokens > 0) parts.push(`${msg.provenanceCli}: ${pct.cli}% (${formatCostDisplay(prov.cli)})`)
  }
  if (prov.cli.tokens > 0) {
    parts.push(`${msg.provenanceCli}: ${msg.provenanceCliTooltip}`)
  }
  return parts.join('\n')
}

function renderSourceFilterStripHtml(
  sourceFilter: SourceFilterMode,
  msg: UiMessages
): string {
  const options: Array<{ key: SourceFilterMode; label: string }> = [
    { key: 'all', label: msg.sourceFilterAll },
    { key: 'orca', label: msg.sourceFilterOrca },
    { key: 'external', label: msg.sourceFilterExternal }
  ]
  return `
    <div class="tp-source-filter-row">
      <div class="tp-source-switch" role="group" aria-label="${escapeHtml(msg.sourceFilterAriaLabel)}">
        ${options
          .map(
            (opt) => `
          <button
            type="button"
            class="tp-scope-btn ${sourceFilter === opt.key ? 'active' : ''}"
            data-source-filter="${opt.key}"
            aria-pressed="${sourceFilter === opt.key ? 'true' : 'false'}"
          >${escapeHtml(opt.label)}</button>`
          )
          .join('')}
      </div>
    </div>
  `
}

function renderPeriodProvenanceStripHtml(
  period: PeriodSummary,
  sourceFilter: SourceFilterMode,
  msg: UiMessages
): string {
  const prov = period.provenance
  if (!prov || period.tokens.total <= 0) return ''
  const hasNonOrca = prov.external.tokens > 0 || prov.cli.tokens > 0
  if (sourceFilter === 'orca' || !hasNonOrca) return ''

  const { pct, barWidth } = computeProvenanceBucketShares(prov)
  const segmentsHtml = [
    prov.orca.tokens > 0
      ? `<div class="tp-prov-seg-orca" style="width:${barWidth.orca.toFixed(1)}%"></div>`
      : '',
    prov.external.tokens > 0
      ? `<div class="tp-prov-seg-external" style="width:${barWidth.external.toFixed(1)}%"></div>`
      : '',
    prov.cli.tokens > 0
      ? `<div class="tp-prov-seg-cli" style="width:${barWidth.cli.toFixed(1)}%"></div>`
      : ''
  ].join('')

  const extClients = (prov.clients ?? []).filter((c) => c.bucket === 'external' && c.tokens > 0)
  const extTooltip = extClients
    .map((c) => `${formatProvenanceClientLabel(c.client, c.label, msg)}: ${formatCostDisplay(c)} (${formatTokens(c.tokens)} tok)`)
    .join(' · ')
  const extLabel =
    sourceFilter === 'external' && extClients.length === 1
      ? formatProvenanceClientLabel(extClients[0].client, extClients[0].label, msg)
      : msg.provenanceExternalShort

  const items: string[] = []
  if (prov.orca.tokens > 0) {
    items.push(
      `<span class="tp-prov-legend-item"><i class="tp-dot" style="background:var(--tp-prov-orca)"></i>${escapeHtml(msg.provenanceOrca)} ${pct.orca}% (${formatCostDisplay(prov.orca)})</span>`
    )
  }
  if (prov.external.tokens > 0) {
    items.push(
      `<span class="tp-prov-legend-item"${extTooltip ? ` title="${escapeHtml(extTooltip)}"` : ''}><i class="tp-dot" style="background:var(--tp-prov-external)"></i>${escapeHtml(extLabel)} ${pct.external}% (${formatCostDisplay(prov.external)})</span>`
    )
  }
  if (prov.cli.tokens > 0) {
    items.push(
      `<span class="tp-prov-legend-item tp-prov-cli-hint" title="${escapeHtml(msg.provenanceCliTooltip)}"><i class="tp-dot" style="background:var(--tp-prov-cli)"></i>${escapeHtml(msg.provenanceCli)} ${pct.cli}% (${formatCostDisplay(prov.cli)})</span>`
    )
  }

  return `
    <div class="tp-prov-strip" data-provenance-summary="1">
      <div class="tp-mix-head">
        <span class="tp-kpi-label">${escapeHtml(msg.statsSourceMixLabel)}</span>
      </div>
      <div class="tp-prov-bar">${segmentsHtml}</div>
      <div class="tp-prov-legend">${items.join('')}</div>
    </div>
  `
}

function renderRowProvenanceParts(
  prov: ProvenanceSummary | undefined,
  sharePercent: number,
  fallbackColor: string,
  sourceFilter: SourceFilterMode,
  msg: UiMessages
): { barHtml: string; sublineHtml: string; rowTooltip: string } {
  const clampedShare = Math.min(100, Math.max(0, sharePercent))
  const hasNonOrca = Boolean(prov && (prov.external.tokens > 0 || prov.cli.tokens > 0))
  if (!prov || !hasNonOrca || sourceFilter === 'orca') {
    return {
      barHtml: `<div class="tp-share-track"><div class="tp-share-fill" style="width:${clampedShare.toFixed(1)}%;background:${fallbackColor}"></div></div>`,
      sublineHtml: '',
      rowTooltip: ''
    }
  }

  const { pct, barWidth } = computeProvenanceBucketShares(prov)
  const segmentsHtml = [
    prov.orca.tokens > 0
      ? `<div class="tp-prov-seg-orca" style="width:${barWidth.orca.toFixed(1)}%"></div>`
      : '',
    prov.external.tokens > 0
      ? `<div class="tp-prov-seg-external" style="width:${barWidth.external.toFixed(1)}%"></div>`
      : '',
    prov.cli.tokens > 0
      ? `<div class="tp-prov-seg-cli" style="width:${barWidth.cli.toFixed(1)}%"></div>`
      : ''
  ].join('')

  const extClients = (prov.clients ?? []).filter((c) => c.bucket === 'external' && c.tokens > 0)
  const extInlineLabel =
    extClients.length === 1
      ? formatProvenanceClientLabel(extClients[0].client, extClients[0].label, msg)
      : msg.provenanceExternal

  const subParts: string[] = []
  if (prov.orca.tokens > 0) {
    subParts.push(`<span>${escapeHtml(msg.provenanceOrca)} ${pct.orca}%</span>`)
  }
  if (prov.external.tokens > 0) {
    subParts.push(`<span>${escapeHtml(extInlineLabel)} ${pct.external}%</span>`)
  }
  if (prov.cli.tokens > 0) {
    subParts.push(
      `<span class="tp-prov-cli-hint" title="${escapeHtml(msg.provenanceCliTooltip)}">${escapeHtml(msg.provenanceCli)} ${pct.cli}%</span>`
    )
  }

  const rowTooltip = buildProvenanceClientsTooltip(prov, msg)
  return {
    barHtml: `<div class="tp-share-track"><div class="tp-share-fill-segmented" style="width:${clampedShare.toFixed(1)}%">${segmentsHtml}</div></div>`,
    sublineHtml:
      subParts.length > 0
        ? `<div class="tp-prov-subline" data-provenance-subline="1">${subParts.join('<span class="tp-prov-sep" aria-hidden="true">·</span>')}</div>`
        : '',
    rowTooltip
  }
}

function emptyFallbackPeriod(): PeriodSummary {
  return {
    tokens: { input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0, total: 0, costUsd: 0 },
    tps: { liveTps: 0, avgTps: 0, peakTps: 0 },
    previousTotalTokens: null,
    deltaPercent: null,
    buckets: [],
    byAgent: [],
    byModel: [],
    byProject: [],
    byBot: [],
    provenance: {
      orca: { tokens: 0, costUsd: 0, sessionCount: 0 },
      external: { tokens: 0, costUsd: 0, sessionCount: 0 },
      cli: { tokens: 0, costUsd: 0, sessionCount: 0 },
      clients: []
    }
  }
}

function resolvePeriodForSource(
  snap: DashboardSnapshot,
  scope: ScopeMode,
  tab: 'day' | 'week' | 'month',
  sourceFilter: SourceFilterMode
): PeriodSummary {
  if (sourceFilter === 'all') return snap.periods[scope][tab]
  if (sourceFilter === 'orca') {
    return snap.periodsBySource?.orca[scope][tab] ?? snap.periods[scope][tab]
  }
  return snap.periodsBySource?.external[scope][tab] ?? emptyFallbackPeriod()
}

function filterSessionsBySource(
  sessions: WorktreeSessionItem[],
  sourceFilter: SourceFilterMode
): WorktreeSessionItem[] {
  if (sourceFilter === 'all') return sessions
  if (sourceFilter === 'orca') {
    return sessions.filter((s) => (s.provenanceBucket ?? 'orca') === 'orca')
  }
  return sessions.filter(
    (s) => s.provenanceBucket === 'external' || s.provenanceBucket === 'cli'
  )
}

type CollapsedGroups = Readonly<Record<string, boolean>>

function renderCollapseGroup(
  key: string,
  label: string,
  count: number,
  content: string,
  collapsed: boolean
): string {
  return `
    <details class="tp-collapse-group" data-collapse-key="${escapeHtml(key)}"${collapsed ? '' : ' open'}>
      <summary class="tp-collapse-summary">
        <span>${escapeHtml(label)} (${count})</span>
        <span class="tp-collapse-chevron" aria-hidden="true">⌄</span>
      </summary>
      ${content}
    </details>
  `
}

function allLiveAgents(snap: DashboardSnapshot): LiveAgentCard[] {
  return [...snap.live.agents, ...(snap.live.subagents ?? [])]
}

function findLiveAgent(snap: DashboardSnapshot, key: string): LiveAgentCard | null {
  return (
    allLiveAgents(snap).find((agent) => agent.sessionKey === key || agent.id === key) ?? null
  )
}

export function formatProjectWorktreeLabel(
  project: string | null | undefined,
  worktree: string | null | undefined,
  branch?: string | null
): string {
  const p = project?.trim() || ''
  const w = worktree?.trim() || ''
  const b = branch?.trim() || ''

  if (p && w && p !== w) {
    return b && b !== w ? `${p} / ${w} (${b})` : `${p} / ${w}`
  }
  if (p && b && p !== b) {
    return `${p} / ${b}`
  }
  if (w && b && w !== b) {
    return `${w} (${b})`
  }
  return p || w || 'local'
}

export function renderTricolorBar(tokens: TokenBreakdown, msg: UiMessages, showLegend = true): string {
  const inputTotal = Math.max(0, tokens.input + tokens.cacheWrite)
  const cacheTotal = Math.max(0, tokens.cacheRead)
  const outTotal = Math.max(0, tokens.output + tokens.reasoning)
  const sum = inputTotal + cacheTotal + outTotal

  const inPct = sum > 0 ? Math.max(inputTotal > 0 ? 2 : 0, (inputTotal / sum) * 100) : 33
  const cachePct = sum > 0 ? Math.max(cacheTotal > 0 ? 2 : 0, (cacheTotal / sum) * 100) : 34
  const outPct = sum > 0 ? Math.max(outTotal > 0 ? 2 : 0, (outTotal / sum) * 100) : 33

  const bar = `
    <div class="tp-tribar">
      <div class="tp-tri-in" style="width:${inPct.toFixed(1)}%"></div>
      <div class="tp-tri-cache" style="width:${cachePct.toFixed(1)}%"></div>
      <div class="tp-tri-out" style="width:${outPct.toFixed(1)}%"></div>
    </div>
  `
  if (!showLegend) return bar

  return `
    ${bar}
    <div class="tp-tri-legend">
      <span><i class="tp-dot" style="background:var(--tp-in)"></i>${escapeHtml(msg.inputShort)} ${formatTokens(inputTotal)}</span>
      <span><i class="tp-dot" style="background:var(--tp-cache)"></i>${escapeHtml(msg.cacheShort)} ${formatTokens(cacheTotal)}</span>
      <span><i class="tp-dot" style="background:var(--tp-out)"></i>${escapeHtml(msg.outputShort)} ${formatTokens(outTotal)}</span>
    </div>
  `
}

export function renderSparklineSvg(points: number[], color: string): string {
  const w = 78
  const h = 20
  if (!points || points.length === 0) {
    return `<svg class="tp-spark-svg" viewBox="0 0 ${w} ${h}"><line x1="2" y1="${h - 4}" x2="${w - 2}" y2="${h - 4}" stroke="currentColor" stroke-opacity="0.22" stroke-width="1.5"/></svg>`
  }
  const vals = points.length === 1 ? [points[0], points[0]] : points
  const maxV = Math.max(...vals, 1)
  const minV = Math.min(...vals, 0)
  const span = Math.max(maxV - minV, 1)

  const xs: number[] = new Array(vals.length)
  const ys: number[] = new Array(vals.length)
  for (let idx = 0; idx < vals.length; idx++) {
    xs[idx] = 2 + (idx / (vals.length - 1)) * (w - 4)
    ys[idx] = h - 3 - ((vals[idx] - minV) / span) * (h - 6)
  }
  const smoothPath = buildSmoothSplinePath(xs, ys, 1.5, h - 2)

  return `
    <svg class="tp-spark-svg" viewBox="0 0 ${w} ${h}">
      <path
        fill="none"
        stroke="${color}"
        stroke-width="1.75"
        stroke-linecap="round"
        stroke-linejoin="round"
        d="${smoothPath}"
      />
    </svg>
  `
}

const IO_WAVE_WIDTH = 320
const IO_WAVE_HEIGHT = 146
const IO_WAVE_PAD_TOP = 8
const IO_WAVE_PAD_BOTTOM = 6
const IO_WAVE_USABLE_H = IO_WAVE_HEIGHT - IO_WAVE_PAD_TOP - IO_WAVE_PAD_BOTTOM
const IO_WAVE_BOTTOM_Y = IO_WAVE_HEIGHT - IO_WAVE_PAD_BOTTOM
const IO_VISIBLE_SPAN_SEC = 56

function computeNiceEvenCeiling(rawMax: number): number {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return 20
  const padded = rawMax * 1.12
  if (padded <= 10) return Math.max(4, Math.ceil(padded / 2) * 2)
  if (padded <= 100) return Math.ceil(padded / 4) * 4
  if (padded <= 1_000) return Math.ceil(padded / 20) * 20
  if (padded <= 10_000) return Math.ceil(padded / 200) * 200
  return Math.ceil(padded / 2_000) * 2_000
}

/**
 * Smooth Cardinal / Catmull-Rom cubic Bezier spline (`tension = 0.92` of central difference):
 * Produces silky, flowing Smoothed Line Chart waves with rounded domes while keeping
 * `0 tok/s` baseline segments flat with zero negative overshoot.
 */
export function buildSmoothSplinePath(
  xs: readonly number[],
  ys: readonly number[],
  minY: number,
  maxY: number
): string {
  const n = xs.length
  if (n === 0) return ''
  if (n === 1) return `M ${xs[0].toFixed(2)},${ys[0].toFixed(2)}`

  const slopes = new Float64Array(n)
  const baselineEps = 0.08
  const tension = 0.92

  for (let i = 0; i < n; i++) {
    if (ys[i] >= maxY - baselineEps) {
      slopes[i] = 0
      continue
    }
    if (i === 0) {
      const dx = xs[1] - xs[0]
      slopes[0] = dx > 0 ? ((ys[1] - ys[0]) / dx) * 0.75 : 0
    } else if (i === n - 1) {
      const dx = xs[n - 1] - xs[n - 2]
      slopes[n - 1] = dx > 0 ? ((ys[n - 1] - ys[n - 2]) / dx) * 0.75 : 0
    } else {
      const dx = xs[i + 1] - xs[i - 1]
      slopes[i] = dx > 0 ? ((ys[i + 1] - ys[i - 1]) / dx) * tension : 0
    }
  }

  const clampY = (v: number): number => Math.min(maxY, Math.max(minY, v))
  const segs: string[] = [`M ${xs[0].toFixed(2)},${ys[0].toFixed(2)}`]

  for (let i = 0; i < n - 1; i++) {
    const x0 = xs[i]
    const x1 = xs[i + 1]
    const y0 = ys[i]
    const y1 = ys[i + 1]
    const dx = x1 - x0
    const segMinY = Math.max(minY, Math.min(y0, y1) - 2.4)
    const segMaxY = Math.min(maxY, Math.max(y0, y1) + 2.4)
    const cp1x = x0 + dx / 3
    const cp1y = Math.min(segMaxY, Math.max(segMinY, clampY(y0 + (slopes[i] * dx) / 3)))
    const cp2x = x1 - dx / 3
    const cp2y = Math.min(segMaxY, Math.max(segMinY, clampY(y1 - (slopes[i + 1] * dx) / 3)))
    segs.push(
      `C ${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(2)} ${x1.toFixed(2)},${y1.toFixed(2)}`
    )
  }

  return segs.join(' ')
}

function buildWavePathsFromCoords(
  xs: readonly number[],
  ys: readonly number[]
): { strokePath: string; areaPath: string } {
  const strokePath = buildSmoothSplinePath(xs, ys, IO_WAVE_PAD_TOP, IO_WAVE_BOTTOM_Y)
  if (!strokePath || xs.length === 0) {
    return { strokePath: '', areaPath: '' }
  }
  const firstX = xs[0].toFixed(2)
  const lastX = xs[xs.length - 1].toFixed(2)
  const bottomStr = IO_WAVE_BOTTOM_Y.toFixed(2)
  const areaPath = `${strokePath} L ${lastX},${bottomStr} L ${firstX},${bottomStr} Z`
  return { strokePath, areaPath }
}

export function renderIoWaveformSvg(
  rawSeries: readonly number[] | undefined,
  channel: 'out' | 'in'
): { html: string; scaleMax: number } {
  const vals = new Array<number>(WAVE_SECONDS).fill(0)
  if (Array.isArray(rawSeries) && rawSeries.length > 0) {
    const tail = rawSeries.slice(-WAVE_SECONDS)
    const offset = WAVE_SECONDS - tail.length
    for (let i = 0; i < tail.length; i++) {
      const v = tail[i]
      vals[offset + i] = Number.isFinite(v) && v > 0 ? v : 0
    }
  }

  // Initial static frame aligns with `[endSec - 57 .. endSec - 1]` so 60fps RAF continues seamlessly without jump
  const endIdx = WAVE_SECONDS - 1
  const playheadIdx = endIdx - 1.05
  const pxPerSec = IO_WAVE_WIDTH / IO_VISIBLE_SPAN_SEC

  let visibleMax = 0
  for (let i = Math.max(0, Math.floor(playheadIdx - IO_VISIBLE_SPAN_SEC)); i <= endIdx; i++) {
    if (vals[i] > visibleMax) visibleMax = vals[i]
  }
  const scaleMax = computeNiceEvenCeiling(visibleMax)

  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i < WAVE_SECONDS; i++) {
    xs.push(IO_WAVE_WIDTH - (playheadIdx - i) * pxPerSec)
    const ratio = Math.min(1, Math.max(0, vals[i] / scaleMax))
    ys.push(IO_WAVE_PAD_TOP + IO_WAVE_USABLE_H * (1 - ratio))
  }

  const { strokePath, areaPath } = buildWavePathsFromCoords(xs, ys)
  const midY = IO_WAVE_PAD_TOP + IO_WAVE_USABLE_H * 0.5
  const strokeGradId = `tp-io-stroke-${channel}`
  const fillGradId = `tp-io-fill-${channel}`
  const clipId = `tp-io-clip-${channel}`
  const midLabel = formatScaleTokPerSec(scaleMax * 0.5)
  const midTopPct = (midY / IO_WAVE_HEIGHT) * 100

  const html = `
    <div class="tp-io-wave-wrap">
      <svg class="tp-io-wave-svg" viewBox="0 0 ${IO_WAVE_WIDTH} ${IO_WAVE_HEIGHT}" preserveAspectRatio="none">
        <defs>
          <clipPath id="${clipId}">
            <rect x="0" y="0" width="${IO_WAVE_WIDTH}" height="${IO_WAVE_HEIGHT}"/>
          </clipPath>
          <linearGradient id="${strokeGradId}" gradientUnits="userSpaceOnUse" x1="0" y1="${IO_WAVE_PAD_TOP}" x2="0" y2="${IO_WAVE_BOTTOM_Y}">
            <stop offset="0%" stop-color="var(--tp-wave-top, #facc15)"/>
            <stop offset="34%" stop-color="var(--tp-wave-mid, #a3e635)"/>
            <stop offset="64%" stop-color="var(--tp-wave-bot, #10b981)"/>
            <stop offset="100%" stop-color="var(--tp-wave-bot, #10b981)"/>
          </linearGradient>
          <linearGradient id="${fillGradId}" gradientUnits="userSpaceOnUse" x1="0" y1="${IO_WAVE_PAD_TOP}" x2="0" y2="${IO_WAVE_BOTTOM_Y}">
            <stop offset="0%" stop-color="var(--tp-wave-top, #facc15)" stop-opacity="0.22"/>
            <stop offset="46%" stop-color="var(--tp-wave-bot, #10b981)" stop-opacity="0.11"/>
            <stop offset="100%" stop-color="var(--tp-wave-bot, #10b981)" stop-opacity="0.0"/>
          </linearGradient>
        </defs>
        <line
          x1="0"
          y1="${midY.toFixed(1)}"
          x2="${IO_WAVE_WIDTH}"
          y2="${midY.toFixed(1)}"
          stroke="var(--tp-io-grid)"
          stroke-width="1"
          stroke-dasharray="2.5 3.5"
          vector-effect="non-scaling-stroke"
        />
        <g clip-path="url(#${clipId})">
          <path data-io-path="${channel}-area" d="${areaPath}" fill="url(#${fillGradId})"/>
          <path
            class="tp-io-wave-stroke"
            data-io-path="${channel}-stroke"
            d="${strokePath}"
            fill="none"
            stroke="url(#${strokeGradId})"
            stroke-width="1.95"
            stroke-linecap="round"
            stroke-linejoin="round"
            vector-effect="non-scaling-stroke"
          />
        </g>
      </svg>
      <span class="tp-io-mid-label" data-io-text="${channel}-mid" style="top:${midTopPct.toFixed(2)}%">${escapeHtml(midLabel)}</span>
    </div>
  `

  return { html, scaleMax }
}

export function computeCacheHitPercent(tokens: TokenBreakdown): number | null {
  const denom = tokens.input + tokens.cacheRead + tokens.cacheWrite
  if (denom < 1000) return null
  return Math.max(0, Math.min(100, Math.round((tokens.cacheRead / denom) * 100)))
}

function bgTasksSignature(tasks: readonly BackgroundTaskInfo[] | undefined): string {
  if (!tasks || tasks.length === 0) return ''
  return JSON.stringify(tasks.map((t) => [t.id, t.startedAt, t.label]))
}

function renderBgTaskStripHtml(
  tasks: readonly BackgroundTaskInfo[] | undefined,
  nowMs: number
): string {
  if (!tasks || tasks.length === 0) return ''
  const primary = tasks[0]
  const extraCount = tasks.length - 1
  const tooltip = tasks
    .map((t) => `>_ ${t.label} (${formatElapsedDuration(nowMs - t.startedAt)})`)
    .join('\n')
  const elapsedText = formatElapsedDuration(nowMs - primary.startedAt)
  return `
    <div class="tp-bg-strip" title="${escapeHtml(tooltip)}">
      <span class="tp-bg-prompt" aria-hidden="true">&gt;_</span>
      <span class="tp-bg-cmd">${escapeHtml(primary.label)}</span>
      ${extraCount > 0 ? `<span class="tp-bg-more">+${extraCount}</span>` : ''}
      <span class="tp-bg-elapsed" data-bg-started-at="${primary.startedAt}">${escapeHtml(elapsedText)}</span>
    </div>
  `
}

function renderDetailBgTasksSectionHtml(
  tasks: readonly BackgroundTaskInfo[] | undefined,
  msg: UiMessages,
  nowMs: number
): string {
  if (!tasks || tasks.length === 0) return ''
  const rows = tasks
    .map((t) => {
      const elapsedText = formatElapsedDuration(nowMs - t.startedAt)
      return `
        <div class="tp-bg-strip tp-io-bg-item" title="${escapeHtml(t.label)}">
          <span class="tp-bg-prompt" aria-hidden="true">&gt;_</span>
          <span class="tp-bg-cmd">${escapeHtml(t.label)}</span>
          <span class="tp-bg-elapsed" data-bg-started-at="${t.startedAt}">${escapeHtml(elapsedText)}</span>
        </div>
      `
    })
    .join('')
  return `
    <section class="tp-io-bg-section" data-io-bg-tasks data-bg-sig="${escapeHtml(bgTasksSignature(tasks))}" aria-label="${escapeHtml(msg.backgroundTasksHeader)}">
      <div class="tp-io-panel-hdr">
        <span class="tp-io-panel-title">${escapeHtml(msg.backgroundTasksHeader)} (${tasks.length})</span>
      </div>
      <div class="tp-io-bg-list">${rows}</div>
    </section>
  `
}

export function updateBgElapsedNodes(root: ParentNode, nowMs = Date.now()): number {
  const nodes = root.querySelectorAll<HTMLElement>('[data-bg-started-at]')
  let updated = 0
  for (const node of nodes) {
    const raw = node.dataset?.bgStartedAt ?? node.getAttribute('data-bg-started-at')
    const startedAt = Number(raw)
    if (!Number.isFinite(startedAt) || startedAt <= 0) continue
    const nextText = formatElapsedDuration(nowMs - startedAt)
    if (node.textContent !== nextText) {
      node.textContent = nextText
    }
    updated++
  }
  return updated
}

export function patchLiveDetailBotSlot(
  root: ParentNode,
  botName: string | null | undefined
): boolean {
  const slot = root.querySelector<HTMLElement>('[data-io-bot-slot]')
  if (!slot) return false
  const nextBot = normalizeBotName(botName) ?? ''
  if ((slot.dataset.ioBotName ?? '') === nextBot) return false
  slot.dataset.ioBotName = nextBot
  slot.innerHTML = renderBotPillHtml(nextBot)
  return true
}

export function patchLiveDetailProvenanceSlot(
  root: ParentNode,
  agent: Pick<LiveAgentCard, 'provenanceBucket' | 'provenanceClient' | 'provenanceLabel'>,
  msg: UiMessages
): boolean {
  const slot = root.querySelector<HTMLElement>('[data-io-prov-slot]')
  if (!slot) return false
  const nextKey = `${agent.provenanceBucket ?? ''}|${agent.provenanceClient ?? ''}|${agent.provenanceLabel ?? ''}`
  if ((slot.dataset.ioProvKey ?? '') === nextKey) return false
  slot.dataset.ioProvKey = nextKey
  slot.innerHTML = renderProvenanceBadgeHtml(
    agent.provenanceBucket,
    agent.provenanceClient,
    agent.provenanceLabel,
    msg
  )
  return true
}

export function patchLiveDetailFocusSlot(
  root: ParentNode,
  terminalId: string | null | undefined,
  msg: UiMessages
): boolean {
  const slot = root.querySelector<HTMLElement>('[data-io-focus-slot]')
  if (!slot) return false
  const nextId = typeof terminalId === 'string' ? terminalId.trim() : ''
  if ((slot.dataset.ioTerminalId ?? '') === nextId) return false
  slot.dataset.ioTerminalId = nextId
  slot.innerHTML = renderFocusTerminalBtnHtml(nextId, msg, 'tp-io-focus-btn')
  return true
}

export function renderLiveAgentDetailHtml(
  agent: LiveAgentCard,
  msg: UiMessages,
  nowMs = Date.now()
): string {
  const providerModel = `${agent.providerLabel} · ${agent.modelLabel}`
  const projWt = formatProjectWorktreeLabel(agent.projectName, agent.workspaceName)
  const detailBotName = normalizeBotName(agent.botName) ?? ''
  const outTotal = Math.max(0, agent.tokens.output + agent.tokens.reasoning)
  const inTotal = Math.max(0, agent.tokens.input + agent.tokens.cacheWrite)
  const cacheTotal = Math.max(0, agent.tokens.cacheRead)
  const cacheHitPct = computeCacheHitPercent(agent.tokens)
  const cacheHitHtml =
    cacheHitPct !== null
      ? `<span class="tp-cache-hit-group"><span class="tp-cache-hit${cacheHitPct < 50 ? ' tp-cache-hit-low' : ''}" data-io-text="cache-hit">${escapeHtml(msg.cacheShort)} ${cacheHitPct}%</span><span class="tp-aaa-status-tag tp-aaa-status-cache-low" data-io-cache-low="1" data-aaa-cache-low="1"${cacheHitPct < 50 ? '' : ' hidden'}>${escapeHtml(msg.aaaStatusTags.cacheLow)}</span></span>`
      : ''

  const outWave = renderIoWaveformSvg(agent.outSeries, 'out')
  const inWave = renderIoWaveformSvg(agent.inSeries, 'in')

  return `
    <div class="tp-io-monitor" data-detail-session-key="${escapeHtml(agent.sessionKey)}">
      <div class="tp-io-topbar">
        <button type="button" class="tp-io-back-btn" data-live-back="1" aria-label="${escapeHtml(msg.backAriaLabel)}">← ${escapeHtml(msg.navShort.live)}</button>
        <div class="tp-io-topbar-right">
          <span class="tp-io-focus-slot" data-io-focus-slot data-io-terminal-id="${escapeHtml(agent.terminalId ?? '')}">${renderFocusTerminalBtnHtml(agent.terminalId, msg, 'tp-io-focus-btn')}</span>
          <span class="tp-live-1s-pill">
            <span class="tp-live-1s-dot"></span>${escapeHtml(msg.live1sBadge)}
          </span>
        </div>
      </div>

      <div class="tp-io-meta-stack">
        <div class="tp-io-meta-line">
          <span class="tp-agent-badge tp-agent-${agent.agent}">${escapeHtml(msg.agentNames[agent.agent])}</span>
          <span class="tp-state tp-state-${agent.state}" data-io-state-wrap>
            <span class="tp-state-dot"></span><span data-io-text="state-label">${escapeHtml(msg.states[agent.state])}</span>
          </span>
          <span class="tp-io-bot-slot" data-io-bot-slot data-io-bot-name="${escapeHtml(detailBotName)}">${renderBotPillHtml(detailBotName)}</span>
          <span class="tp-io-prov-slot" data-io-prov-slot data-io-prov-key="${escapeHtml(`${agent.provenanceBucket ?? ''}|${agent.provenanceClient ?? ''}|${agent.provenanceLabel ?? ''}`)}">${renderProvenanceBadgeHtml(agent.provenanceBucket, agent.provenanceClient, agent.provenanceLabel, msg)}</span>
          <span class="tp-row-left" style="gap:5px">
            <span class="tp-model-chip" title="${escapeHtml(providerModel)}">${providerLogoHtml(agent.providerLabel, agent.agent)}<span data-io-text="model">${escapeHtml(agent.modelLabel)}</span></span>
            ${reasoningBadgeHtml(agent.reasoningLevels, msg)}
          </span>
        </div>
        <div class="tp-row-between">
          <div class="tp-session-title tp-title-${agent.state}" data-io-text="title" title="${escapeHtml(agent.title)}">${escapeHtml(agent.title)}</div>
          <span class="tp-project-tag" data-io-text="proj" title="${escapeHtml(agent.workspacePath || projWt)}">${escapeHtml(projWt)}</span>
        </div>
        <div class="tp-io-meta-line">
          <span>${escapeHtml(msg.peakLabel)} <span class="tp-io-accent-peak" data-io-text="peak">${agent.tps.peakTps.toFixed(1)}/s</span></span>
          <span>${escapeHtml(msg.outputShort)} <strong data-io-text="tok-out">${formatTokens(outTotal)}</strong></span>
          <span>${escapeHtml(msg.inputShort)} <strong data-io-text="tok-in">${formatTokens(inTotal)}</strong></span>
          <span>${escapeHtml(msg.cacheShort)} <strong data-io-text="tok-cache">${formatTokens(cacheTotal)}</strong></span>
          ${cacheHitHtml}
          <span>${escapeHtml(msg.costShort)} ${renderCostPillHtml(agent.tokens, msg, ' data-io-text="cost"')}</span>
        </div>
      </div>

      ${renderDetailBgTasksSectionHtml(agent.backgroundTasks, msg, nowMs)}

      <section class="tp-io-panel" aria-label="${escapeHtml(msg.outputStreamLabel)}">
        <div class="tp-io-panel-hdr">
          <span class="tp-io-panel-title">${escapeHtml(msg.outputStreamLabel)}</span>
          <span class="tp-io-panel-rate" data-io-text="out-rate">${escapeHtml(formatRateTokPerSec(agent.liveOutRate))}</span>
        </div>
        <div class="tp-row-between">
          <span class="tp-io-scale-max" data-io-text="out-max">${escapeHtml(formatScaleTokPerSec(outWave.scaleMax))}</span>
          <span class="tp-session-avg">${escapeHtml(msg.avgLabel)} <span data-io-text="avg">${formatRateTokPerSec(agent.tps.avgTps)}</span></span>
        </div>
        ${outWave.html}
      </section>

      <section class="tp-io-panel" aria-label="${escapeHtml(msg.inputStreamLabel)}">
        <div class="tp-io-panel-hdr">
          <span class="tp-io-panel-title">${escapeHtml(msg.inputStreamLabel)}</span>
          <span class="tp-io-panel-rate" data-io-text="in-rate">${escapeHtml(formatRateTokPerSec(agent.liveInRate))}</span>
        </div>
        <div class="tp-io-scale-max" data-io-text="in-max">${escapeHtml(formatScaleTokPerSec(inWave.scaleMax))}</div>
        ${inWave.html}
      </section>
    </div>
  `
}

export function renderStackedChartSvg(buckets: TimeBucket[], msg: UiMessages): string {
  const width = 320
  const height = 112
  const padTop = 6
  const padBottom = 6
  const usableH = height - padTop - padBottom

  const maxBucket = Math.max(...buckets.map((b) => b.totalTokens), 1)
  const n = Math.max(buckets.length, 1)
  const slotW = width / n
  const barW = Math.max(3, Math.min(22, slotW * 0.68))

  const gridLines = [0.25, 0.5, 0.75]
    .map((ratio) => {
      const y = (padTop + usableH * (1 - ratio)).toFixed(1)
      return `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="currentColor" stroke-opacity="0.08" stroke-width="1"/>`
    })
    .join('')

  const agentStackOrder: readonly AgentKind[] = ['claude', 'codex', 'antigravity', 'gemini']
  const barsSvg: string[] = []

  for (let i = 0; i < buckets.length; i++) {
    const b = buckets[i]
    const x = i * slotW + (slotW - barW) / 2
    let currentBottom = height - padBottom

    const tooltipParts = [
      `${b.label}: ${formatTokens(b.totalTokens)} tok (${formatCostDisplay(b)})`
    ]
    for (const ak of agentStackOrder) {
      if (b.byAgent[ak] > 0) {
        tooltipParts.push(`${msg.agentNames[ak]}: ${formatTokens(b.byAgent[ak])}`)
      }
    }
    const tooltip = escapeHtml(tooltipParts.join(' · '))

    if (b.totalTokens <= 0) {
      barsSvg.push(
        `<rect x="${x.toFixed(1)}" y="${(height - padBottom - 1.5).toFixed(1)}" width="${barW.toFixed(1)}" height="1.5" rx="0.75" fill="currentColor" fill-opacity="0.12"><title>${tooltip}</title></rect>`
      )
      continue
    }

    const groupRects: string[] = []
    for (const ak of agentStackOrder) {
      const val = b.byAgent[ak]
      if (val <= 0) continue
      const segH = Math.max(1.5, (val / maxBucket) * usableH)
      const y = Math.max(padTop, currentBottom - segH)
      groupRects.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${(currentBottom - y).toFixed(1)}" rx="1.5" fill="${AGENT_COLORS[ak]}"/>`
      )
      currentBottom = y
    }

    barsSvg.push(`<g><title>${tooltip}</title>${groupRects.join('')}</g>`)
  }

  let axisLabels: string[] = []
  if (buckets.length === 24) {
    axisLabels = ['00:00', '06:00', '12:00', '18:00', '23:00']
  } else if (buckets.length === 7) {
    axisLabels = buckets.map((b) => b.label)
  } else if (buckets.length > 0) {
    const mid = Math.floor(buckets.length / 2)
    axisLabels = [buckets[0].label, buckets[mid].label, buckets[buckets.length - 1].label]
  }

  return `
    <div class="tp-chart-wrap">
      <svg class="tp-chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
        ${gridLines}
        ${barsSvg.join('')}
      </svg>
      <div class="tp-chart-labels">
        ${axisLabels.map((lbl) => `<span>${escapeHtml(lbl)}</span>`).join('')}
      </div>
    </div>
  `
}

function renderHeroTpsWaveSvg(agents: readonly LiveAgentCard[]): string {
  const sampleCount = 16
  const sums = new Array<number>(sampleCount).fill(0)
  let hasActive = false
  for (const agent of agents) {
    if (agent.state === 'done') continue
    const series = agent.outSeries
    if (!Array.isArray(series) || series.length === 0) continue
    const tail = series.slice(-sampleCount)
    const offset = sampleCount - tail.length
    for (let i = 0; i < tail.length; i++) {
      const v = Number(tail[i])
      if (Number.isFinite(v) && v > 0) {
        sums[offset + i] += v
        hasActive = true
      }
    }
  }

  const w = 196
  const h = 26
  const maxVal = Math.max(...sums, 10)
  const xs: number[] = new Array(sampleCount)
  const ys: number[] = new Array(sampleCount)
  for (let i = 0; i < sampleCount; i++) {
    xs[i] = (i / (sampleCount - 1)) * w
    const ratio = hasActive ? Math.min(1, sums[i] / maxVal) : 0
    ys[i] = hasActive ? 22 - ratio * 18 : 22
  }
  const dLine = buildSmoothSplinePath(xs, ys, 3, 23)
  const dArea = `${dLine} L ${w},26 L 0,26 Z`
  const lastY = ys[sampleCount - 1].toFixed(1)

  return `
    <svg class="tp-hero-wave" viewBox="0 0 200 26" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="tp-hero-wave-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--tp-accent)" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="var(--tp-accent)" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <path fill="url(#tp-hero-wave-fill)" d="${dArea}"/>
      <path fill="none" stroke="var(--tp-accent)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="${dLine}"/>
      <circle cx="${w}" cy="${lastY}" r="2.4" fill="var(--tp-accent)" opacity="${hasActive ? '1' : '0.45'}"/>
    </svg>
  `
}

function renderLiveView(
  snap: DashboardSnapshot,
  msg: UiMessages,
  collapsedGroups: CollapsedGroups = {},
  nowMs = Date.now(),
  liveBotFilter: LiveBotFilter = { kind: 'all' },
  pinnedTipSessionKey: string | null = null,
  finishingEntries: readonly FinishingRacerEntry[] = [],
  slotBySessionKey?: ReadonlyMap<string, number>,
  isAaa = false
): string {
  const { tokens, tps, agents, subagents = [] } = snap.live
  const todayTokens = snap.periods.all.day.tokens

  const finishingLeadKeys = finishingEntries.map((entry) => entry.squad.lead.sessionKey)
  const { squads, mascotByKey, slotByKey } = buildActiveRaceSquads(
    agents,
    subagents,
    slotBySessionKey,
    finishingLeadKeys
  )
  const effectiveBotFilter = resolveEffectiveLiveBotFilter(squads, liveBotFilter)
  const raceTrackHtml = renderSessionRaceTrackHtml(
    squads,
    mascotByKey,
    formatRateTokPerSec,
    msg,
    effectiveBotFilter,
    pinnedTipSessionKey,
    finishingEntries,
    nowMs,
    slotByKey,
    isAaa
  )

  const squadLeadByKey = new Map<string, string>()
  const wingmanLabelByKey = new Map<string, string>()
  for (const sq of squads) {
    const leadSlot = slotByKey.get(sq.lead.sessionKey) ?? 1
    squadLeadByKey.set(sq.lead.sessionKey, sq.lead.sessionKey)
    const stableSubs = [...sq.subagents].sort((a, b) => a.sessionKey.localeCompare(b.sessionKey))
    stableSubs.forEach((child, idx) => {
      squadLeadByKey.set(child.sessionKey, sq.lead.sessionKey)
      wingmanLabelByKey.set(child.sessionKey, formatWingmanSubLabel(leadSlot, idx))
    })
  }

  const liveCacheHit = computeCacheHitPercent(tokens)
  const liveCacheHtml =
    liveCacheHit !== null
      ? ` <span class="tp-hero-sep">·</span> <span class="tp-cache-hit${liveCacheHit < 50 ? ' tp-cache-hit-low' : ''}">${liveCacheHit}%</span>${liveCacheHit < 50 ? `<span class="tp-aaa-status-tag tp-aaa-status-cache-low" data-aaa-cache-low="1">${escapeHtml(msg.aaaStatusTags.cacheLow)}</span>` : ''}`
      : ''

  const kpiHtml = `
    <div class="tp-live-kpi-sticky">
      <div class="tp-live-hero">
        <div class="tp-hero-left">
          <div class="tp-kpi-label">${escapeHtml(msg.liveTpsLabel)}</div>
          <div class="tp-hero-tps">
            <span class="tp-kpi-value tp-kpi-tps">${tps.liveTps.toFixed(1)}</span>
            <span class="tp-hero-unit">tok/s</span>
          </div>
          ${renderHeroTpsWaveSvg([...agents, ...subagents])}
          <div class="tp-kpi-meta">${escapeHtml(msg.peakLabel)} ${tps.peakTps.toFixed(1)} · ${escapeHtml(msg.avgLabel)} ${tps.avgTps.toFixed(1)}</div>
        </div>
        <div class="tp-hero-right">
          <div class="tp-hero-metric">
            <div class="tp-kpi-label">${escapeHtml(msg.liveCostLabel)}</div>
            ${renderCostKpiHtml(tokens, msg)}
            <div class="tp-kpi-meta">${escapeHtml(msg.todayCostLabel)} ${renderCostInlineHtml(todayTokens, msg)}</div>
          </div>
          <div class="tp-hero-metric">
            <div class="tp-kpi-label">${escapeHtml(msg.activeTokensLabel)}</div>
            <div class="tp-hero-tok-val">${formatTokens(tokens.total)}${liveCacheHtml}</div>
          </div>
        </div>
      </div>
      <div class="tp-live-token-bar">
        ${renderTricolorBar(tokens, msg, true)}
      </div>
      ${raceTrackHtml}
    </div>
  `

  const renderAgentCard = (a: LiveAgentCard, nested = false): string => {
    const color = AGENT_COLORS[a.agent]
    const providerModel = `${a.providerLabel} · ${a.modelLabel}`
    const projWt = formatProjectWorktreeLabel(a.projectName, a.workspaceName)
    const botName = normalizeBotName(a.botName)
    const botTone = botName ? getBotToneIndex(botName) : null
    const botInlineHtml = botName
      ? `<span class="tp-live-bot-name" title="${escapeHtml(botName)}">${escapeHtml(botName)}</span>`
      : ''
    const provBadgeHtml = renderProvenanceBadgeHtml(
      a.provenanceBucket,
      a.provenanceClient,
      a.provenanceLabel,
      msg
    )
    const squadLeadKey = squadLeadByKey.get(a.sessionKey) ?? a.sessionKey
    const isThinking = a.state === 'working' && a.liveOutRate <= 0
    const activeSlot =
      a.state !== 'done'
        ? (slotByKey.get(a.sessionKey) ?? slotByKey.get(squadLeadKey) ?? null)
        : null
    const slotStylePart =
      activeSlot !== null
        ? `;--tp-slot-color:var(--tp-car-${slotColorIndex(activeSlot)});--tp-slot-fg:var(--tp-car-${slotColorIndex(activeSlot)}-fg)`
        : ''
    const railColor = isThinking
      ? 'var(--tp-status-waiting)'
      : a.state === 'working'
        ? 'var(--tp-status-working)'
        : a.state === 'waiting'
          ? 'var(--tp-status-waiting)'
          : a.state === 'blocked'
            ? 'var(--tp-status-blocked)'
            : 'var(--tp-status-done)'
    const rateColor = isThinking
      ? 'var(--tp-status-waiting)'
      : a.state === 'working'
        ? 'var(--tp-status-working)'
        : 'var(--tp-muted)'
    const wingLabel = nested ? wingmanLabelByKey.get(a.sessionKey) : undefined
    const leadBadgeHtml =
      a.state === 'done'
        ? `${nested ? '<span class="tp-subagent-marker" aria-hidden="true">↳</span>' : ''}${renderCarBadgeHtml({ slot: 0, variant: 'done' })}`
        : wingLabel && activeSlot !== null
          ? renderCarBadgeHtml({ slot: activeSlot, variant: 'wing', wingLabel })
          : activeSlot !== null
            ? renderCarBadgeHtml({
                slot: activeSlot,
                variant: 'list',
                state: isThinking
                  ? 'thinking'
                  : a.state === 'blocked'
                    ? 'blocked'
                    : a.state === 'waiting'
                      ? 'waiting'
                      : 'working',
                msg
              })
            : nested
              ? '<span class="tp-subagent-marker" aria-hidden="true">↳</span>'
              : ''
    const cacheHit = computeCacheHitPercent(a.tokens)
    const cacheHtml =
      cacheHit !== null && a.tokens.total >= 5000
        ? `<span class="tp-cache-hit-group"><span class="tp-cache-hit${cacheHit < 50 ? ' tp-cache-hit-low' : ''}">${escapeHtml(msg.cacheShort)} ${cacheHit}%</span>${cacheHit < 50 ? `<span class="tp-aaa-status-tag tp-aaa-status-cache-low" data-aaa-cache-low="1">${escapeHtml(msg.aaaStatusTags.cacheLow)}</span>` : ''}</span>`
        : ''
    const aaaLiveStateKey = isThinking ? 'thinking' : a.state
    const aaaLiveStateHtml = `<span class="tp-aaa-status-tag tp-aaa-status-live-${aaaLiveStateKey}" data-aaa-live-state="${aaaLiveStateKey}">${escapeHtml(msg.aaaStatusTags[aaaLiveStateKey])}</span>`
    const avgHtml =
      a.tps.avgTps > 0
        ? `<span class="tp-session-avg">${escapeHtml(msg.avgLabel)} ${formatRateTokPerSec(a.tps.avgTps)}</span>`
        : ''
    const subMetricsHtml = [cacheHtml, avgHtml]
      .filter(Boolean)
      .join('<span class="tp-meta-sep" aria-hidden="true">·</span>')
    const metaParts = [
      `<span class="tp-agent-inline tp-agent-txt-${a.agent}">${escapeHtml(msg.agentNames[a.agent])}</span>`,
      botInlineHtml,
      provBadgeHtml,
      `<span class="tp-model-inline-txt" title="${escapeHtml(providerModel)}">${escapeHtml(a.modelLabel)}</span>`,
      reasoningBadgeHtml(a.reasoningLevels, msg)
    ].filter(Boolean)

    const cardAriaLabel = `${activeSlot !== null ? `${msg.raceCarNumberLabel(activeSlot)} · ` : ''}${nested ? `${msg.subagentsHeader} · ` : ''}${botName ? `${botName} · ` : ''}${msg.agentNames[a.agent]} · ${a.title}`
    const focusBtnHtml = renderFocusTerminalBtnHtml(a.terminalId, msg, 'tp-card-focus-btn')

    return `
      <div
        class="tp-item-card tp-live-card-clickable tp-row-state-${a.state}${isThinking ? ' tp-row-thinking' : ''}${nested ? ' tp-subagent-card' : ''}${botTone !== null ? ` tp-bot-tone-${botTone}` : ''}"
        style="--tp-rail:${railColor}${slotStylePart}"
        data-live-agent-key="${escapeHtml(a.sessionKey)}"
        data-squad-key="${escapeHtml(squadLeadKey)}"
        ${activeSlot !== null ? `data-car-slot="${activeSlot}"` : ''}
        data-bot-kind="${botName ? 'bot' : 'manual'}"
        data-bot="${escapeHtml(botName ?? '')}"
      >
        <button
          type="button"
          class="tp-live-card-trigger"
          data-live-card-trigger="${escapeHtml(a.sessionKey)}"
          aria-label="${escapeHtml(cardAriaLabel)}"
        ></button>
        ${focusBtnHtml}
        <div class="tp-live-row-l1${focusBtnHtml ? ' tp-live-row-l1-has-focus' : ''}">
          <div class="tp-live-title-wrap">
            ${leadBadgeHtml}
            ${aaaLiveStateHtml}
            <div class="tp-session-title tp-title-${a.state}" title="${escapeHtml(a.title)}">${escapeHtml(a.title)}</div>
          </div>
          <div class="tp-live-card-right">
            <span class="tp-mono-stat${isThinking ? ' tp-rate-thinking' : ''}" style="color:${rateColor}">
              ${isThinking ? '<span class="tp-think-dots" aria-hidden="true">•••</span> ' : ''}${formatRateTokPerSec(a.liveOutRate)}<span class="tp-expand-chevron" aria-hidden="true">›</span>
            </span>
          </div>
        </div>
        <div class="tp-live-row-l2">
          <div class="tp-meta-inline">
            ${providerLogoHtml(a.providerLabel, a.agent)}
            ${metaParts.join('<span class="tp-meta-sep" aria-hidden="true">·</span>')}
          </div>
          <div class="tp-meta-right">
            ${renderCostPillHtml(a.tokens, msg)}
            <span class="tp-meta-sep" aria-hidden="true">·</span>
            <span class="tp-meta-tok">${formatTokens(a.tokens.total)}</span>
            ${renderSparklineSvg(a.sparkline, isThinking ? 'var(--tp-status-waiting)' : color)}
          </div>
        </div>
        <div class="tp-live-row-l3">
          <span class="tp-project-inline" title="${escapeHtml(a.workspacePath || projWt)}">${escapeHtml(projWt)}</span>
          ${subMetricsHtml ? `<span class="tp-live-l3-right">${subMetricsHtml}</span>` : ''}
        </div>
        ${renderBgTaskStripHtml(a.backgroundTasks, nowMs)}
      </div>
    `
  }

  const allSessionKeys = new Set([...agents, ...subagents].map((agent) => agent.sessionKey))
  const parentByChild = new Map<string, string>()
  const childrenByParent = new Map<string, LiveAgentCard[]>()
  const orphanSubagents: LiveAgentCard[] = []
  for (const child of subagents) {
    const parent = child.parentSessionKey
    // Drop the edge that would close a malformed parent cycle.
    let ancestor = parent
    while (ancestor && ancestor !== child.sessionKey) ancestor = parentByChild.get(ancestor)
    if (!parent || !allSessionKeys.has(parent) || ancestor === child.sessionKey) {
      orphanSubagents.push(child)
      continue
    }
    parentByChild.set(child.sessionKey, parent)
    const children = childrenByParent.get(parent) ?? []
    children.push(child)
    childrenByParent.set(parent, children)
  }

  const renderAgentCards = (items: LiveAgentCard[], nested = false): string => {
    const renderSubagentGroups = (
      parent: LiveAgentCard,
      children: LiveAgentCard[],
      depth: number
    ): string => {
      const parentKey = `subagents:${parent.sessionKey}`
      const groups = groupOrder
        .map((state) => ({
          state,
          items: children.filter((child) => child.state === state)
        }))
        .filter((group) => group.items.length > 0)
      const stateSummary = groups
        .map((group) => `${msg.states[group.state]} ${group.items.length}`)
        .join(' · ')
      const collapsed = collapsedGroups[parentKey] ?? groups.every((group) => group.state === 'done')
      const content = groups
        .map((group) => {
          const stateKey = `${parentKey}:${group.state}`
          return renderCollapseGroup(
            stateKey,
            msg.states[group.state],
            group.items.length,
            `<div class="tp-subagent-status-cards">${group.items
              .map((child) => renderTree(child, depth + 1))
              .join('')}</div>`,
            collapsedGroups[stateKey] ?? group.state === 'done'
          )
        })
        .join('')
      return `
        <details class="tp-subagent-details" data-collapse-key="${escapeHtml(parentKey)}"${collapsed ? '' : ' open'}>
          <summary class="tp-collapse-summary tp-subagent-summary">
            <span>↳ ${escapeHtml(msg.subagentsHeader)} (${children.length})</span>
            <span class="tp-subagent-state-summary">${escapeHtml(stateSummary)}</span>
            <span class="tp-collapse-chevron" aria-hidden="true">⌄</span>
          </summary>
          <div class="tp-subagent-children">${content}</div>
        </details>
      `
    }

    const renderTree = (agent: LiveAgentCard, depth = 0): string => {
      const children = childrenByParent.get(agent.sessionKey) ?? []
      return `${renderAgentCard(agent, depth > 0)}${
        children.length > 0 ? renderSubagentGroups(agent, children, depth) : ''
      }`
    }

    const className = nested ? 'tp-subagent-orphans' : 'tp-list'
    return `<div class="${className}">${items.map((agent) => renderTree(agent, nested ? 1 : 0)).join('')}</div>`
  }

  const groupOrder: AgentRunState[] = ['working', 'waiting', 'blocked', 'done']
  const filteredAgents =
    effectiveBotFilter.kind === 'all'
      ? agents
      : agents.filter((agent) => matchesLiveBotFilter(agent.botName, effectiveBotFilter))
  const filteredOrphanSubagents =
    effectiveBotFilter.kind === 'all'
      ? orphanSubagents
      : orphanSubagents.filter((agent) => matchesLiveBotFilter(agent.botName, effectiveBotFilter))
  const promotedSubagents: LiveAgentCard[] = []
  if (effectiveBotFilter.kind !== 'all') {
    const includedRoots = new Set(filteredAgents.map((agent) => agent.sessionKey))
    const seenPromoted = new Set(filteredOrphanSubagents.map((agent) => agent.sessionKey))
    const collectMatchingActiveChildren = (parentKey: string, visited: Set<string>): void => {
      const children = childrenByParent.get(parentKey)
      if (!children) return
      for (const child of children) {
        if (visited.has(child.sessionKey)) continue
        visited.add(child.sessionKey)
        if (child.state !== 'done' && matchesLiveBotFilter(child.botName, effectiveBotFilter)) {
          if (!seenPromoted.has(child.sessionKey)) {
            seenPromoted.add(child.sessionKey)
            promotedSubagents.push(child)
          }
        } else {
          collectMatchingActiveChildren(child.sessionKey, visited)
        }
      }
    }
    for (const agent of agents) {
      if (!includedRoots.has(agent.sessionKey)) {
        collectMatchingActiveChildren(agent.sessionKey, new Set([agent.sessionKey]))
      }
    }
  }
  const visibleOrphanSubagents = [...filteredOrphanSubagents, ...promotedSubagents]
  const rootCount = filteredAgents.length + visibleOrphanSubagents.length
  const cardsHtml =
    rootCount === 0
      ? `<div class="tp-empty">${escapeHtml(msg.noLiveAgents)}</div>`
      : groupOrder
          .map((state) => {
            const rootItems = filteredAgents.filter((agent) => agent.state === state)
            const orphanItems = visibleOrphanSubagents.filter((agent) => agent.state === state)
            const totalItems = rootItems.length + orphanItems.length
            if (totalItems === 0) return ''
            const key = `live:${state}`
            const content = [
              rootItems.length > 0 ? renderAgentCards(rootItems) : '',
              orphanItems.length > 0 ? renderAgentCards(orphanItems, true) : ''
            ].join('')
            return renderCollapseGroup(
              key,
              msg.states[state],
              totalItems,
              content,
              collapsedGroups[key] ?? state === 'done'
            )
          })
          .join('')

  return `
    ${kpiHtml}
    <div class="tp-section-hdr">
      <span>${escapeHtml(msg.runningAgentsHeader)} (${rootCount})</span>
    </div>
    ${cardsHtml}
  `
}

function renderSessionsView(
  snap: DashboardSnapshot,
  msg: UiMessages,
  nowMs: number,
  _collapsedGroups: CollapsedGroups = {},
  sourceFilter: SourceFilterMode = 'all',
  sessionsScope: ScopeMode = 'worktree',
  sessionsSort: SessionsSortMode = 'newest'
): string {
  const baseSessions =
    sessionsScope === 'all' ? (snap.sessionsAll ?? snap.sessions) : snap.sessions
  const hasNonOrca = baseSessions.some(
    (s) => s.provenanceBucket === 'external' || s.provenanceBucket === 'cli'
  )
  const filtered = filterSessionsBySource(baseSessions, sourceFilter)
  const list =
    sessionsSort === 'cost'
      ? [...filtered].sort(
          (a, b) =>
            b.tokens.costUsd - a.tokens.costUsd ||
            b.tokens.total - a.tokens.total ||
            b.updatedAt - a.updatedAt
        )
      : [...filtered].sort((a, b) => b.updatedAt - a.updatedAt)

  const totalCost = list.reduce((acc, s) => acc + s.tokens.costUsd, 0)
  const totalTok = list.reduce((acc, s) => acc + s.tokens.total, 0)
  const sessionsCostSummary: CostDisplayInput = {
    costUsd: totalCost,
    ...mergeCostAvailabilityState(
      list.map((s) => ({
        totalTokens: s.tokens.total,
        costUnavailable: s.tokens.costUnavailable,
        hasUnpricedCost: s.tokens.hasUnpricedCost
      }))
    )
  }
  const currentProjWt = formatProjectWorktreeLabel(
    snap.workspace.project,
    snap.workspace.name,
    snap.workspace.branch
  )
  const summaryTitle = sessionsScope === 'all' ? msg.allWorkspacesLabel : currentProjWt
  const costSortHintHtml =
    sessionsSort === 'cost'
      ? `<div class="tp-sessions-hero-hint">${escapeHtml(msg.sortedCostHint)}</div>`
      : ''

  const controlsHtml = `
    <div class="tp-period-controls">
      <div class="tp-scope-switch" role="group" aria-label="${escapeHtml(msg.sessionsScopeAriaLabel)}">
        <button type="button" class="tp-scope-btn ${sessionsScope === 'all' ? 'active' : ''}" data-sessions-scope="all" aria-pressed="${sessionsScope === 'all' ? 'true' : 'false'}">
          ${escapeHtml(msg.scopeAll)}
        </button>
        <button type="button" class="tp-scope-btn ${sessionsScope === 'worktree' ? 'active' : ''}" data-sessions-scope="worktree" aria-pressed="${sessionsScope === 'worktree' ? 'true' : 'false'}">
          ${escapeHtml(msg.scopeWorktree)}
        </button>
      </div>
      <div class="tp-scope-switch" role="group" aria-label="${escapeHtml(msg.sessionsSortAriaLabel)}">
        <button type="button" class="tp-scope-btn ${sessionsSort === 'newest' ? 'active' : ''}" data-sessions-sort="newest" aria-pressed="${sessionsSort === 'newest' ? 'true' : 'false'}">
          ${escapeHtml(msg.sessionsSortNewest)}
        </button>
        <button type="button" class="tp-scope-btn ${sessionsSort === 'cost' ? 'active' : ''}" data-sessions-sort="cost" aria-pressed="${sessionsSort === 'cost' ? 'true' : 'false'}">
          ${escapeHtml(msg.sessionsSortCost)}
        </button>
      </div>
    </div>
  `

  const filterHtml =
    hasNonOrca || sourceFilter !== 'all'
      ? renderSourceFilterStripHtml(sourceFilter, msg)
      : ''

  const summaryStrip = `
    <div class="tp-sessions-hero">
      <div class="tp-sessions-hero-left">
        ${renderCostKpiHtml(sessionsCostSummary, msg)}
        <div class="tp-sessions-hero-sub" title="${escapeHtml(summaryTitle)}">${escapeHtml(summaryTitle)} · ${list.length} ${escapeHtml(msg.sessionsCountSuffix)}</div>
        ${costSortHintHtml}
      </div>
      <div class="tp-sessions-hero-right">
        <div class="tp-sessions-hero-tok">${formatTokens(totalTok)} tok</div>
      </div>
    </div>
    ${controlsHtml}
    ${filterHtml}
  `

  if (list.length === 0) {
    const emptyMsg = sessionsScope === 'all' ? msg.noSessionsAll : msg.noSessionsInWorktree
    return `${summaryStrip}<div class="tp-empty">${escapeHtml(emptyMsg)}</div>`
  }

  const renderSessionRow = (s: WorktreeSessionItem): string => {
    const rel = formatRelativeTime(s.updatedAt, nowMs, msg)
    const color = AGENT_COLORS[s.agent]
    const providerModel = `${s.providerLabel} · ${s.modelLabel}`
    const projWt = formatProjectWorktreeLabel(s.projectName, s.workspaceName)
    const botPillHtml = renderBotPillHtml(s.botName)
    const provBadgeHtml = renderProvenanceBadgeHtml(
      s.provenanceBucket,
      s.provenanceClient,
      s.provenanceLabel,
      msg
    )
    const cacheHit = computeCacheHitPercent(s.tokens)
    const cacheHtml =
      cacheHit !== null && s.tokens.total >= 5000
        ? `<span class="tp-cache-hit-group"><span class="tp-cache-hit${cacheHit < 50 ? ' tp-cache-hit-low' : ''}">${escapeHtml(msg.cacheShort)} ${cacheHit}%</span>${cacheHit < 50 ? `<span class="tp-aaa-status-tag tp-aaa-status-cache-low" data-aaa-cache-low="1">${escapeHtml(msg.aaaStatusTags.cacheLow)}</span>` : ''}</span>`
        : ''
    const metaParts = [
      `<span class="tp-agent-inline tp-agent-txt-${s.agent}">${escapeHtml(msg.agentNames[s.agent])}</span>`,
      botPillHtml,
      provBadgeHtml,
      `<span class="tp-model-inline-txt" title="${escapeHtml(providerModel)}">${escapeHtml(s.modelLabel)}</span>`,
      reasoningBadgeHtml(s.reasoningLevels, msg),
      sessionsScope === 'all'
        ? `<span class="tp-project-inline" title="${escapeHtml(s.workspacePath || projWt)}">${escapeHtml(projWt)}</span>`
        : ''
    ].filter(Boolean)

    return `
      <div class="tp-item-card tp-session-row" style="--tp-rail:${color}">
        <div class="tp-session-main">
          <div class="tp-session-l1">
            <div class="tp-session-title" title="${escapeHtml(s.title)}">${escapeHtml(s.title)}</div>
            ${s.active ? `<span class="tp-session-active-tag"><i class="tp-dot" style="background:var(--tp-status-working);margin-right:3px" aria-hidden="true"></i>${escapeHtml(msg.activeBadge)}</span>` : ''}
          </div>
          <div class="tp-session-l2">
            <div class="tp-meta-inline">
              ${metaParts.join('<span class="tp-meta-sep" aria-hidden="true">·</span>')}
            </div>
            ${rel ? `<span class="tp-meta-sep tp-session-rel-sep" aria-hidden="true">·</span><span class="tp-session-rel">${escapeHtml(rel)}</span>` : ''}
          </div>
          <div class="tp-session-l3">
            <div class="tp-session-microbar">${renderTricolorBar(s.tokens, msg, false)}</div>
            ${cacheHtml}
            ${cacheHtml && s.tps.avgTps > 0 ? '<span class="tp-meta-sep" aria-hidden="true">·</span>' : ''}
            ${s.tps.avgTps > 0 ? `<span class="tp-session-tps">${s.tps.avgTps.toFixed(1)} tok/s</span>` : ''}
          </div>
        </div>
        <div class="tp-session-cost-col">
          ${renderCostPillHtml(s.tokens, msg)}
          <span class="tp-session-tok-val">${formatTokens(s.tokens.total)}</span>
        </div>
      </div>
    `
  }

  if (sessionsSort === 'newest') {
    const startOfToday = new Date(nowMs)
    startOfToday.setHours(0, 0, 0, 0)
    const todayCutoffMs = startOfToday.getTime()
    const todayItems = list.filter((s) => s.updatedAt >= todayCutoffMs)
    const earlierItems = list.filter((s) => s.updatedAt < todayCutoffMs)

    const groupsHtml: string[] = []
    if (todayItems.length > 0) {
      groupsHtml.push(
        `<div class="tp-time-group" data-session-time-group="today"><div class="tp-time-group-hdr">${escapeHtml(msg.sessionsGroupToday)}</div><div class="tp-list">${todayItems.map(renderSessionRow).join('')}</div></div>`
      )
    }
    if (earlierItems.length > 0) {
      groupsHtml.push(
        `<div class="tp-time-group" data-session-time-group="earlier"><div class="tp-time-group-hdr">${escapeHtml(msg.sessionsGroupEarlier)}</div><div class="tp-list">${earlierItems.map(renderSessionRow).join('')}</div></div>`
      )
    }
    return `${summaryStrip}${groupsHtml.join('')}`
  }

  return `${summaryStrip}<div class="tp-list">${list.map(renderSessionRow).join('')}</div>`
}

function renderPeriodView(
  periodKey: 'day' | 'week' | 'month',
  period: PeriodSummary,
  snap: DashboardSnapshot,
  scope: ScopeMode,
  msg: UiMessages,
  breakdown: StatsBreakdownMode = 'agent',
  sourceFilter: SourceFilterMode = 'all'
): string {
  const chartHeader =
    periodKey === 'day'
      ? msg.chartHourHeader
      : periodKey === 'week'
        ? msg.chartWeekHeader
        : msg.chartMonthHeader

  let deltaHtml = ''
  if (period.deltaPercent !== null) {
    const sign = period.deltaPercent >= 0 ? '+' : ''
    const cls = period.deltaPercent >= 0 ? 'tp-delta-pos' : 'tp-delta-neg'
    deltaHtml = `<span class="${cls}">${sign}${period.deltaPercent.toFixed(1)}%</span> ${escapeHtml(msg.vsPrevious)}`
  }

  const scopePeriods = snap.periods[scope]
  const hasNonOrcaInScope = (['day', 'week', 'month'] as const).some((p) => {
    const pr = scopePeriods[p].provenance
    return Boolean(pr && (pr.external.tokens > 0 || pr.cli.tokens > 0))
  })
  const sourceFilterStripHtml =
    hasNonOrcaInScope || sourceFilter !== 'all'
      ? renderSourceFilterStripHtml(sourceFilter, msg)
      : ''

  const worktreeSubtitleLabel =
    scope === 'worktree' && (snap.workspace.project || snap.workspace.name)
      ? formatProjectWorktreeLabel(snap.workspace.project, snap.workspace.name, snap.workspace.branch)
      : ''

  const periodSwitchHtml = `
    <div class="tp-period-controls">
      <div class="tp-scope-switch" role="group" aria-label="${escapeHtml(msg.navShort.stats)}">
        ${(['day', 'week', 'month'] as const)
          .map(
            (p) => `
          <button type="button" class="tp-scope-btn ${periodKey === p ? 'active' : ''}" data-tab="${p}" aria-pressed="${periodKey === p ? 'true' : 'false'}">
            ${escapeHtml(msg.navShort[p])}
          </button>`
          )
          .join('')}
      </div>
      <div class="tp-scope-switch" role="group" aria-label="${escapeHtml(msg.sessionsScopeAriaLabel)}">
        <button type="button" class="tp-scope-btn ${scope === 'all' ? 'active' : ''}" data-scope="all" aria-pressed="${scope === 'all' ? 'true' : 'false'}">
          ${escapeHtml(msg.scopeAll)}
        </button>
        <button type="button" class="tp-scope-btn ${scope === 'worktree' ? 'active' : ''}" data-scope="worktree" aria-pressed="${scope === 'worktree' ? 'true' : 'false'}">
          ${escapeHtml(msg.scopeWorktree)}
        </button>
      </div>
    </div>
    ${sourceFilterStripHtml}
    ${
      worktreeSubtitleLabel
        ? `<div class="tp-stats-worktree-sub" title="${escapeHtml(worktreeSubtitleLabel)}">${escapeHtml(worktreeSubtitleLabel)}</div>`
        : ''
    }
  `

  const provenanceStripHtml = renderPeriodProvenanceStripHtml(period, sourceFilter, msg)
  const periodCacheHit = computeCacheHitPercent(period.tokens)

  const kpiHtml = `
    ${periodSwitchHtml}
    <div class="tp-stats-hero">
      <div class="tp-stats-hero-left">
        ${renderCostKpiHtml(period.tokens, msg)}
        <div class="tp-kpi-meta">${escapeHtml(msg.periodCostLabel)} · ${escapeHtml(msg.avgLabel)} ${period.tps.avgTps.toFixed(1)} · ${escapeHtml(msg.peakLabel)} ${period.tps.peakTps.toFixed(1)} tok/s</div>
      </div>
      <div class="tp-stats-hero-right">
        <div class="tp-kpi-value">${formatTokens(period.tokens.total)}</div>
        <div class="tp-kpi-meta">${deltaHtml || escapeHtml(msg.totalTokensLabel)}</div>
      </div>
    </div>
  `

  const chartLegendHtml = `
    <div class="tp-chart-agent-legend" aria-hidden="true">
      <span><i class="tp-dot" style="background:var(--tp-claude)"></i>Claude</span>
      <span><i class="tp-dot" style="background:var(--tp-antigravity)"></i>AGY</span>
      <span><i class="tp-dot" style="background:var(--tp-codex)"></i>Codex</span>
      <span><i class="tp-dot" style="background:var(--tp-gemini)"></i>Gemini</span>
    </div>
  `

  const chartCard = `
    <div class="tp-stats-chart-sec">
      <div class="tp-stats-chart-hdr">
        <div class="tp-kpi-label">${escapeHtml(chartHeader)}</div>
        ${chartLegendHtml}
      </div>
      ${renderStackedChartSvg(period.buckets, msg)}
    </div>
  `

  const tokenMixHtml = `
    <div class="tp-mix-cell">
      <div class="tp-mix-head">
        <span class="tp-kpi-label">${escapeHtml(msg.statsTokenMixLabel)}</span>
        ${
          periodCacheHit !== null
            ? `<span class="tp-cache-hit-group"><span class="tp-cache-hit${periodCacheHit < 50 ? ' tp-cache-hit-low' : ''}">${periodCacheHit}%</span>${periodCacheHit < 50 ? `<span class="tp-aaa-status-tag tp-aaa-status-cache-low" data-aaa-cache-low="1">${escapeHtml(msg.aaaStatusTags.cacheLow)}</span>` : ''}</span>`
            : ''
        }
      </div>
      ${renderTricolorBar(period.tokens, msg, true)}
    </div>
  `

  const mixBandHtml = provenanceStripHtml
    ? `<div class="tp-stats-mix-grid">${tokenMixHtml}${provenanceStripHtml}</div>`
    : `<div class="tp-stats-mix-grid tp-stats-mix-single">${tokenMixHtml}</div>`

  const hasBotUsage = (period.byBot ?? []).some((row) => !row.isManual && row.tokens.total > 0)
  const effectiveBreakdown: StatsBreakdownMode =
    breakdown === 'bot' && !hasBotUsage ? 'agent' : breakdown
  const breakdownModes: readonly StatsBreakdownMode[] = hasBotUsage
    ? ['agent', 'model', 'project', 'bot']
    : ['agent', 'model', 'project']
  const breakdownHeader =
    effectiveBreakdown === 'model'
      ? msg.byModelHeader
      : effectiveBreakdown === 'project'
        ? msg.byProjectHeader
        : effectiveBreakdown === 'bot'
          ? msg.byBotHeader
          : msg.byAgentHeader

  const breakdownSwitchHtml = `
    <div class="tp-stats-breakdown-hdr">
      <div class="tp-kpi-label">${escapeHtml(breakdownHeader)}</div>
      <div class="tp-scope-switch" role="group" aria-label="${escapeHtml(breakdownHeader)}">
        ${breakdownModes
          .map(
            (mode) => `
          <button type="button" class="tp-scope-btn ${effectiveBreakdown === mode ? 'active' : ''}" data-breakdown="${mode}" aria-pressed="${effectiveBreakdown === mode ? 'true' : 'false'}">
            ${escapeHtml(msg.breakdownModes[mode])}
          </button>`
          )
          .join('')}
      </div>
    </div>
  `

  let rowsHtml = ''
  if (effectiveBreakdown === 'model') {
    const models = period.byModel ?? []
    rowsHtml = models
      .map((row, idx) => {
        const color = AGENT_COLORS[row.agent]
        const providerModel = `${row.providerLabel} · ${row.modelLabel}`
        const provParts = renderRowProvenanceParts(
          row.provenance,
          row.sharePercent,
          color,
          sourceFilter,
          msg
        )
        return `
          <div class="tp-agent-row"${provParts.rowTooltip ? ` title="${escapeHtml(provParts.rowTooltip)}"` : ''} style="--tp-rail:${color}">
            <div class="tp-row-between">
              <div class="tp-row-left" style="min-width:0">
                <span class="tp-rank-num">${idx + 1}.</span>
                <span class="tp-model-inline" title="${escapeHtml(providerModel)}">${providerLogoHtml(row.providerLabel, row.agent)}<strong class="tp-rank-title">${escapeHtml(row.modelLabel)}</strong></span>
              </div>
              <div class="tp-row-left" style="gap:6px;flex-shrink:0">
                ${renderCostPillHtml(row.tokens, msg)}
              </div>
            </div>
            <div class="tp-rank-bar-line">
              ${provParts.barHtml}
              <span class="tp-rank-metrics">${row.sharePercent.toFixed(0)}% · ${formatTokens(row.tokens.total)}</span>
            </div>
            ${provParts.sublineHtml}
            <div class="tp-rank-subline">
              <span>${escapeHtml(msg.agentNames[row.agent])}</span>
              <span>${escapeHtml(msg.avgLabel)} ${row.tps.avgTps.toFixed(1)} · ${escapeHtml(msg.peakLabel)} ${row.tps.peakTps.toFixed(1)} tok/s</span>
            </div>
          </div>
        `
      })
      .join('')
  } else if (effectiveBreakdown === 'project') {
    const projects = period.byProject ?? []
    rowsHtml = projects
      .map((row, idx) => {
        const provParts = renderRowProvenanceParts(
          row.provenance,
          row.sharePercent,
          'var(--tp-accent)',
          sourceFilter,
          msg
        )
        return `
        <div class="tp-agent-row"${provParts.rowTooltip ? ` title="${escapeHtml(provParts.rowTooltip)}"` : ''} style="--tp-rail:var(--tp-accent)">
          <div class="tp-row-between">
            <div class="tp-row-left" style="min-width:0">
              <span class="tp-rank-num">${idx + 1}.</span>
              <strong class="tp-rank-title" title="${escapeHtml(row.label)}">${escapeHtml(row.label)}</strong>
            </div>
            <div class="tp-row-left" style="gap:6px;flex-shrink:0">
              ${renderCostPillHtml(row.tokens, msg)}
            </div>
          </div>
          <div class="tp-rank-bar-line">
            ${provParts.barHtml}
            <span class="tp-rank-metrics">${row.sharePercent.toFixed(0)}% · ${formatTokens(row.tokens.total)}</span>
          </div>
          ${provParts.sublineHtml}
          <div class="tp-rank-subline">
            <span>${row.sessionCount} ${escapeHtml(msg.sessionsCountSuffix)}</span>
            <span>${escapeHtml(msg.outputShort)} ${formatTokens(row.tokens.output + row.tokens.reasoning)}</span>
          </div>
        </div>
      `
      })
      .join('')
  } else if (effectiveBreakdown === 'bot') {
    const bots = period.byBot ?? []
    rowsHtml = bots
      .map((row, idx) => {
        const isOther = row.botKey === '__other__'
        const fallbackColor =
          row.isManual || isOther
            ? 'var(--tp-muted)'
            : `var(--tp-bot-${getBotToneIndex(row.label)})`
        const labelHtml = row.isManual
          ? `<span class="tp-bot-pill tp-bot-pill-manual" title="${escapeHtml(msg.raceManualWorkspace)}"><i class="tp-bot-dot tp-bot-dot-manual" aria-hidden="true"></i><span class="tp-bot-name">${escapeHtml(msg.raceManualWorkspace)}</span></span>`
          : isOther
            ? `<strong class="tp-rank-title" style="color:var(--tp-muted)">${escapeHtml(row.label)}</strong>`
            : renderBotPillHtml(row.label)
        const provParts = renderRowProvenanceParts(
          row.provenance,
          row.sharePercent,
          fallbackColor,
          sourceFilter,
          msg
        )
        return `
        <div class="tp-agent-row"${provParts.rowTooltip ? ` title="${escapeHtml(provParts.rowTooltip)}"` : ''} style="--tp-rail:${fallbackColor}">
          <div class="tp-row-between">
            <div class="tp-row-left" style="min-width:0">
              <span class="tp-rank-num">${idx + 1}.</span>
              ${labelHtml}
            </div>
            <div class="tp-row-left" style="gap:6px;flex-shrink:0">
              ${renderCostPillHtml(row.tokens, msg)}
            </div>
          </div>
          <div class="tp-rank-bar-line">
            ${provParts.barHtml}
            <span class="tp-rank-metrics">${row.sharePercent.toFixed(0)}% · ${formatTokens(row.tokens.total)}</span>
          </div>
          ${provParts.sublineHtml}
          <div class="tp-rank-subline">
            <span>${row.sessionCount} ${escapeHtml(msg.sessionsCountSuffix)}</span>
            <span>${escapeHtml(msg.outputShort)} ${formatTokens(row.tokens.output + row.tokens.reasoning)}</span>
          </div>
        </div>
      `
      })
      .join('')
  } else {
    rowsHtml = period.byAgent
      .map((row, idx) => {
        const color = AGENT_COLORS[row.agent]
        const providerModel = `${row.providerLabel} · ${row.topModel}`
        const provParts = renderRowProvenanceParts(
          row.provenance,
          row.sharePercent,
          color,
          sourceFilter,
          msg
        )
        return `
          <div class="tp-agent-row"${provParts.rowTooltip ? ` title="${escapeHtml(provParts.rowTooltip)}"` : ''} style="--tp-rail:${color}">
            <div class="tp-row-between">
              <div class="tp-row-left" style="min-width:0">
                <span class="tp-rank-num">${idx + 1}.</span>
                <strong class="tp-rank-title">${escapeHtml(msg.agentNames[row.agent])}</strong>
              </div>
              <div class="tp-row-left" style="gap:6px;flex-shrink:0">
                ${renderCostPillHtml(row.tokens, msg)}
              </div>
            </div>
            <div class="tp-rank-bar-line">
              ${provParts.barHtml}
              <span class="tp-rank-metrics">${row.sharePercent.toFixed(0)}% · ${formatTokens(row.tokens.total)}</span>
            </div>
            ${provParts.sublineHtml}
            <div class="tp-rank-subline">
              <span class="tp-model-inline" title="${escapeHtml(providerModel)}">${providerLogoHtml(row.providerLabel, row.agent)}<span>${escapeHtml(row.topModel)}</span></span>
              <span>${escapeHtml(msg.avgLabel)} ${row.tps.avgTps.toFixed(1)} · ${escapeHtml(msg.peakLabel)} ${row.tps.peakTps.toFixed(1)} tok/s</span>
            </div>
          </div>
        `
      })
      .join('')
  }

  return `
    ${kpiHtml}
    ${chartCard}
    ${mixBandHtml}
    <div class="tp-stats-breakdown-sec">
      ${breakdownSwitchHtml}
      ${period.tokens.total <= 0 || !rowsHtml ? `<div class="tp-empty" style="margin-top:6px">${escapeHtml(msg.noPeriodData)}</div>` : rowsHtml}
    </div>
  `
}

const QUOTA_ARC_RADIUS = 38
const QUOTA_ARC_LEN = (240 / 360) * 2 * Math.PI * QUOTA_ARC_RADIUS
const QUOTA_ARC_PATH = 'M 17.09 71.00 A 38 38 0 1 1 82.91 71.00'

export function getQuotaSeverity(
  usedPercent: number,
  alertPercent?: number | null
): QuotaSeverity {
  return classifyQuotaSeverity(usedPercent, alertPercent)
}

export function renderQuotaGaugeSvg(
  usedPercent: number,
  _usedLabel: string,
  alertPercent?: number | null
): string {
  const pct = Math.max(0, Math.min(100, Number.isFinite(usedPercent) ? usedPercent : 0))
  const severity = getQuotaSeverity(pct, alertPercent)
  const dashOffset = QUOTA_ARC_LEN * (1 - pct / 100)
  const fillPath =
    pct > 0
      ? `<path class="tp-quota-arc-fill tp-quota-arc-${severity}" d="${QUOTA_ARC_PATH}" fill="none" stroke-width="10" stroke-linecap="round" stroke-dasharray="${QUOTA_ARC_LEN.toFixed(2)} ${QUOTA_ARC_LEN.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}"/>`
      : ''

  return `
    <svg class="tp-quota-gauge-svg" viewBox="0 0 100 86" aria-hidden="true">
      <path class="tp-quota-arc-track" d="${QUOTA_ARC_PATH}" fill="none" stroke-width="10" stroke-linecap="round"/>
      ${fillPath}
    </svg>
  `
}

function quotaProviderLogoHtml(provider: QuotaProviderKind): string {
  if (provider === 'codex') return providerLogoHtml('OpenAI', 'codex')
  if (provider === 'claude') return providerLogoHtml('Anthropic', 'claude')
  return providerLogoHtml('Antigravity', 'antigravity')
}

function formatResetCreditsSummary(
  credits: QuotaResetCredits,
  nowMs: number,
  msg: UiMessages
): string {
  const countText = msg.quotaResetCredits(credits.availableCount)
  if (!credits.nextExpiresAt || !Number.isFinite(credits.nextExpiresAt)) return countText
  if (credits.nextExpiresAt > nowMs) {
    const span = formatDurationSpan(credits.nextExpiresAt - nowMs)
    return span ? `${countText} · ${msg.quotaNextExpiry(span)}` : countText
  }
  const expText = formatRelativeTime(credits.nextExpiresAt, nowMs, msg)
  return expText ? `${countText} · ${msg.quotaNextExpiry(expText)}` : countText
}

function renderQuotaWindowTile(
  windowData: QuotaWindow,
  windowLabel: string,
  msg: UiMessages,
  nowMs: number,
  alertPercent?: number | null
): string {
  const pct = Math.max(0, Math.min(100, Number.isFinite(windowData.usedPercent) ? windowData.usedPercent : 0))
  const severity = getQuotaSeverity(pct, alertPercent)
  const pctDisplay = Math.round(pct)
  const countdown = formatCountdown(windowData.resetsAt, nowMs, msg)
  const desc = windowData.resetDescription?.trim() || ''
  const primaryMeta = countdown || desc || '—'
  const metaTitle = [countdown, desc].filter(Boolean).join(' · ')
  const aaaSeverityLabel =
    severity === 'crit'
      ? msg.aaaStatusTags.quotaCrit
      : severity === 'warn'
        ? msg.aaaStatusTags.quotaWarn
        : msg.aaaStatusTags.quotaNormal
  const severityMarkHtml =
    severity === 'crit'
      ? '<span class="tp-quota-sev-mark tp-quota-sev-crit" aria-hidden="true">!</span>'
      : severity === 'warn'
        ? '<span class="tp-quota-sev-mark tp-quota-sev-warn" aria-hidden="true">⚠</span>'
        : ''

  return `
    <div class="tp-quota-gauge-tile">
      ${renderQuotaGaugeSvg(windowData.usedPercent, msg.quotaUsedLabel, alertPercent)}
      <div class="tp-quota-gauge-info">
        <div class="tp-quota-window-title">${escapeHtml(windowLabel)}</div>
        <div class="tp-quota-gauge-pct-row">
          <div class="tp-quota-gauge-pct tp-quota-val-${severity}">${severityMarkHtml}<span>${pctDisplay}%</span></div>
          <span class="tp-aaa-status-tag tp-aaa-status-quota-${severity}" data-aaa-quota-severity="${severity}">${escapeHtml(aaaSeverityLabel)}</span>
        </div>
        <div class="tp-quota-reset-meta" title="${escapeHtml(metaTitle)}">${escapeHtml(primaryMeta)}</div>
      </div>
    </div>
  `
}

function renderQuotaNaTile(
  windowLabel: string,
  hint: string,
  resetCredits: QuotaResetCredits | null,
  msg: UiMessages,
  nowMs: number
): string {
  const creditsHtml = resetCredits
    ? `<div class="tp-quota-credits-pill">${escapeHtml(formatResetCreditsSummary(resetCredits, nowMs, msg))}</div>`
    : ''
  return `
    <div class="tp-quota-na-tile">
      <div class="tp-quota-na-head">
        <span class="tp-quota-window-title">${escapeHtml(windowLabel)}</span>
        <span class="tp-quota-na-badge">${escapeHtml(msg.quotaNotApplicable)}</span>
      </div>
      <div class="tp-quota-na-hint">${escapeHtml(hint)}</div>
      ${creditsHtml}
    </div>
  `
}

function renderLocalUsageTiles(
  local: { window5h: LocalQuotaUsageWindow; window7d: LocalQuotaUsageWindow },
  msg: UiMessages
): string {
  const entries: Array<{ label: string; data: LocalQuotaUsageWindow }> = [
    { label: msg.quotaLocalUsage5h, data: local.window5h },
    { label: msg.quotaLocalUsage7d, data: local.window7d }
  ]
  return `
    <div class="tp-quota-local-grid">
      ${entries
        .map(({ label, data }) => {
          const hitsHtml =
            data.rateLimitHits !== null && data.rateLimitHits > 0
              ? `<span class="tp-quota-429-badge">${escapeHtml(msg.quotaRateLimitsShort(data.rateLimitHits))}</span>`
              : ''
          return `
            <div class="tp-quota-local-tile">
              <div class="tp-quota-local-head">
                <span>${escapeHtml(label)}</span>
                ${hitsHtml}
              </div>
              <div class="tp-quota-local-val">${formatTokens(data.totalTokens)} tok</div>
              <div class="tp-quota-local-meta">
                ${renderCostPillHtml(data, msg)}
                <span>${escapeHtml(msg.quotaTurnsShort(data.turnCount))}</span>
              </div>
            </div>
          `
        })
        .join('')}
    </div>
  `
}

function renderLocalUsageCompactStrip(
  local: { window5h: LocalQuotaUsageWindow; window7d: LocalQuotaUsageWindow },
  msg: UiMessages
): string {
  const hits5h = local.window5h.rateLimitHits ?? 0
  const hits7d = local.window7d.rateLimitHits ?? 0
  const totalHits = hits5h + hits7d
  return `
    <div class="tp-quota-local-strip">
      <span>${escapeHtml(msg.quotaLocalUsage5h)}: <strong style="color:var(--tp-fg)">${formatTokens(local.window5h.totalTokens)}</strong> · ${renderCostPillHtml(local.window5h, msg)}</span>
      <span>${escapeHtml(msg.quotaLocalUsage7d)}: <strong style="color:var(--tp-fg)">${formatTokens(local.window7d.totalTokens)}</strong> · ${renderCostPillHtml(local.window7d, msg)}</span>
      ${totalHits > 0 ? `<span class="tp-quota-429-badge">${escapeHtml(msg.quotaRateLimitsShort(totalHits))}</span>` : ''}
    </div>
  `
}

function formatLocalClockHm(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function synthesizeEmptyActivity5h(nowMs: number): LocalActivityBucket[] {
  const start = nowMs - 5 * 3600_000
  return Array.from({ length: 10 }, (_, i) => ({
    startMs: start + i * 30 * 60_000,
    totalTokens: 0,
    costUsd: 0,
    turnCount: 0
  }))
}

function synthesizeEmptyDaily7d(nowMs: number): LocalDailyBucket[] {
  const today = new Date(nowMs)
  today.setHours(0, 0, 0, 0)
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today)
    d.setDate(d.getDate() - (6 - i))
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    return {
      dayKey: `${d.getFullYear()}-${mm}-${dd}`,
      totalTokens: 0,
      costUsd: 0,
      turnCount: 0,
      isToday: i === 6
    }
  })
}

function safeNonNegative(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function renderLocalSparkbarsSvg(
  bars: Array<{ value: number; tooltip: string; isCurrent: boolean }>,
  ariaLabel: string
): string {
  const width = 160
  const baselineY = 53
  const plotHeight = 48
  const gap = 3
  const count = Math.max(1, bars.length)
  const barWidth = Math.max(2, (width - gap * Math.max(0, count - 1)) / count)
  const maxVal = bars.reduce((max, item) => Math.max(max, safeNonNegative(item.value)), 0)

  const rects = bars
    .map((item, i) => {
      const value = safeNonNegative(item.value)
      const x = i * (barWidth + gap)
      let barHeight: number
      let cls: string
      if (maxVal > 0 && value > 0) {
        barHeight = Math.max(4, Math.min(plotHeight, (value / maxVal) * plotHeight))
        cls = item.isCurrent ? 'tp-quota-bar-current' : 'tp-quota-bar-fill'
      } else {
        barHeight = 2
        cls = item.isCurrent ? 'tp-quota-bar-empty-current' : 'tp-quota-bar-empty'
      }
      const y = baselineY - 1 - barHeight
      return `<rect class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="2"><title>${escapeHtml(item.tooltip)}</title></rect>`
    })
    .join('')

  return `
    <svg class="tp-quota-local-chart" viewBox="0 0 ${width} 56" role="img" aria-label="${escapeHtml(ariaLabel)}">
      <line x1="0" y1="${baselineY}" x2="${width}" y2="${baselineY}" class="tp-quota-chart-baseline" />
      <g>${rects}</g>
    </svg>
  `
}

function renderLocalOnlyVisuals(
  local: QuotaProviderSnapshot['local'],
  msg: UiMessages,
  nowMs: number
): string {
  const activity = local.activity5h && local.activity5h.length > 0 ? local.activity5h : synthesizeEmptyActivity5h(nowMs)
  const daily = local.daily7d && local.daily7d.length > 0 ? local.daily7d : synthesizeEmptyDaily7d(nowMs)
  const mix = (local.modelMix7d ?? []).filter((item) => safeNonNegative(item.totalTokens) > 0 && safeNonNegative(item.pct) > 0)

  const activityBars = activity.map((item, i) => {
    const startMs = Number.isFinite(item.startMs) ? item.startMs : nowMs - (activity.length - i) * 30 * 60_000
    const rangeLabel = `${formatLocalClockHm(startMs)}–${formatLocalClockHm(startMs + 30 * 60_000)}`
    const tokens = safeNonNegative(item.totalTokens)
    const cost = safeNonNegative(item.costUsd)
    const turns = Math.round(safeNonNegative(item.turnCount))
    return {
      value: tokens,
      isCurrent: i === activity.length - 1,
      tooltip: `${rangeLabel}: ${formatTokens(tokens)} tok · ${formatCostDisplay({ costUsd: cost, costUnavailable: item.costUnavailable, hasUnpricedCost: item.hasUnpricedCost })} · ${msg.quotaTurnsShort(turns)}`
    }
  })

  const dailyBars = daily.map((item, i) => {
    const tokens = safeNonNegative(item.totalTokens)
    const cost = safeNonNegative(item.costUsd)
    const turns = Math.round(safeNonNegative(item.turnCount))
    return {
      value: tokens,
      isCurrent: item.isToday || i === daily.length - 1,
      tooltip: `${item.dayKey}: ${formatTokens(tokens)} tok · ${formatCostDisplay({ costUsd: cost, costUnavailable: item.costUnavailable, hasUnpricedCost: item.hasUnpricedCost })} · ${msg.quotaTurnsShort(turns)}`
    }
  })

  const activityTotal = safeNonNegative(local.window5h.totalTokens)
  const dailyTotal = safeNonNegative(local.window7d.totalTokens)
  const hits5h = safeNonNegative(local.window5h.rateLimitHits)
  const hits5hHtml =
    hits5h > 0
      ? `<span class="tp-quota-429-badge">${escapeHtml(msg.quotaRateLimitsShort(Math.round(hits5h)))}</span>`
      : ''

  const formatAxisDay = (dayKey: string | undefined): string =>
    dayKey && dayKey.length >= 10 ? dayKey.slice(5, 10).replace('-', '/') : ''
  const midDailyIdx = Math.floor(daily.length / 2)
  const dailyAvgHtml =
    dailyTotal > 0
      ? `<span class="tp-quota-local-sub">${escapeHtml(msg.quotaDailyAvg(formatTokens(Math.round(dailyTotal / 7))))}</span>`
      : ''

  let mixSectionHtml = ''
  if (mix.length > 0) {
    const cacheHitHtml =
      typeof local.cacheHitRate7d === 'number' && Number.isFinite(local.cacheHitRate7d)
        ? `<span class="tp-quota-cache-pill">${escapeHtml(msg.quotaCacheHitRate(Math.max(0, Math.min(100, Math.round(local.cacheHitRate7d)))))}</span>`
        : ''
    const segmentsHtml = mix
      .map((item, i) => {
        const pct = Math.max(0, Math.min(100, Math.round(safeNonNegative(item.pct))))
        const label = item.isOther ? msg.quotaModelOtherLabel : item.model
        const tooltip = `${label}: ${pct}% (${formatTokens(safeNonNegative(item.totalTokens))} tok)`
        return `<span class="tp-quota-mix-seg" style="width:${pct}%;background:var(--tp-mix-${i % 4})" title="${escapeHtml(tooltip)}"></span>`
      })
      .join('')
    const legendHtml = mix
      .map((item, i) => {
        const pct = Math.max(0, Math.min(100, Math.round(safeNonNegative(item.pct))))
        const label = item.isOther ? msg.quotaModelOtherLabel : item.model
        const tooltip = `${label}: ${pct}% (${formatTokens(safeNonNegative(item.totalTokens))} tok)`
        return `<span class="tp-quota-mix-item" title="${escapeHtml(tooltip)}"><i class="tp-quota-mix-dot" style="background:var(--tp-mix-${i % 4})"></i><span class="tp-quota-mix-name">${escapeHtml(label)}</span><span class="tp-quota-mix-pct">${pct}%</span></span>`
      })
      .join('')

    mixSectionHtml = `
      <div class="tp-quota-model-mix">
        <div class="tp-quota-local-visual-head">
          <span>${escapeHtml(msg.quotaModelMix7dLabel)}</span>
          ${cacheHitHtml}
        </div>
        <div class="tp-quota-mix-bar">${segmentsHtml}</div>
        <div class="tp-quota-mix-legend">${legendHtml}</div>
      </div>
    `
  }

  return `
    <div class="tp-quota-local-visual-grid">
      <div class="tp-quota-local-visual-tile">
        <div class="tp-quota-local-visual-head">
          <span>${escapeHtml(msg.quotaActivity5hLabel)}</span>
          <span class="tp-quota-local-sub">${escapeHtml(msg.quotaBarInterval)}</span>
        </div>
        <div class="tp-quota-local-val">${formatTokens(activityTotal)} tok</div>
        ${renderLocalSparkbarsSvg(activityBars, msg.quotaActivity5hLabel)}
        <div class="tp-quota-chart-axis">
          <span>-5h</span>
          <span>-2.5h</span>
          <span>now</span>
        </div>
        <div class="tp-quota-local-meta">
          ${renderCostPillHtml({ costUsd: safeNonNegative(local.window5h.costUsd), costUnavailable: local.window5h.costUnavailable, hasUnpricedCost: local.window5h.hasUnpricedCost }, msg)}
          <span class="tp-quota-local-turns">${escapeHtml(msg.quotaTurnsShort(Math.round(safeNonNegative(local.window5h.turnCount))))}${hits5hHtml}</span>
        </div>
      </div>
      <div class="tp-quota-local-visual-tile">
        <div class="tp-quota-local-visual-head">
          <span>${escapeHtml(msg.quotaDaily7dLabel)}</span>
          ${dailyAvgHtml}
        </div>
        <div class="tp-quota-local-val">${formatTokens(dailyTotal)} tok</div>
        ${renderLocalSparkbarsSvg(dailyBars, msg.quotaDaily7dLabel)}
        <div class="tp-quota-chart-axis">
          <span>${escapeHtml(formatAxisDay(daily[0]?.dayKey))}</span>
          <span>${escapeHtml(formatAxisDay(daily[midDailyIdx]?.dayKey))}</span>
          <span>${escapeHtml(msg.quotaTodayLabel)}</span>
        </div>
        <div class="tp-quota-local-meta">
          ${renderCostPillHtml({ costUsd: safeNonNegative(local.window7d.costUsd), costUnavailable: local.window7d.costUnavailable, hasUnpricedCost: local.window7d.hasUnpricedCost }, msg)}
          <span class="tp-quota-local-turns">${escapeHtml(msg.quotaTurnsShort(Math.round(safeNonNegative(local.window7d.turnCount))))}</span>
        </div>
      </div>
    </div>
    ${mixSectionHtml}
  `
}

function renderQuotaPoolSection(
  pool: QuotaPool,
  msg: UiMessages,
  nowMs: number,
  alertPercent?: number | null
): string {
  const leftTile = pool.session
    ? renderQuotaWindowTile(pool.session, msg.quota5hLabel, msg, nowMs, alertPercent)
    : renderQuotaNaTile(msg.quota5hLabel, msg.quotaWeeklyOnlyHint, null, msg, nowMs)
  const rightTile = pool.weekly
    ? renderQuotaWindowTile(pool.weekly, msg.quotaWeeklyLabel, msg, nowMs, alertPercent)
    : renderQuotaNaTile(msg.quotaWeeklyLabel, msg.quotaNotApplicable, null, msg, nowMs)

  return `
    <div class="tp-quota-pool-block">
      <div class="tp-quota-pool-title">
        <span>${escapeHtml(pool.label)}</span>
      </div>
      <div class="tp-quota-gauge-grid">
        ${leftTile}
        ${rightTile}
      </div>
    </div>
  `
}

function formatAccountMiniSummary(acc: QuotaAccountSummary, msg: UiMessages): string {
  if (acc.pools.length > 0) {
    return acc.pools
      .map((pool) => {
        const s = pool.session ? `${Math.round(pool.session.usedPercent)}%` : msg.quotaNotApplicable
        const w = pool.weekly ? `${Math.round(pool.weekly.usedPercent)}%` : msg.quotaNotApplicable
        return `${pool.label}: ${s}/${w}`
      })
      .join(' · ')
  }
  if (acc.session || acc.weekly) {
    const s = acc.session ? `5h ${Math.round(acc.session.usedPercent)}%` : `5h ${msg.quotaNotApplicable}`
    const w = acc.weekly ? `7d ${Math.round(acc.weekly.usedPercent)}%` : `7d ${msg.quotaNotApplicable}`
    return `${s} · ${w}`
  }
  return acc.error || ''
}

function renderQuotaProviderCard(
  p: QuotaProviderSnapshot,
  msg: UiMessages,
  nowMs: number,
  collapsedGroups: CollapsedGroups,
  alertPercent?: number | null
): string {
  const localOnly =
    p.provider === 'antigravity' &&
    p.officialQuotaAvailable === false &&
    p.status !== 'loading' &&
    p.status !== 'error' &&
    !p.error
  const statusLabel =
    localOnly
      ? msg.quotaLocalOnlyLabel
      : p.status === 'ok'
      ? msg.quotaStatusOk
      : p.status === 'loading'
        ? msg.quotaSourceLoading
        : p.status === 'error'
          ? msg.quotaErrorLabel
          : msg.quotaNotApplicable

  const authChip = p.authKind
    ? `<span class="tp-quota-auth-chip">${escapeHtml(p.authKind)}</span>`
    : ''
  const emailRow = p.accountEmail
    ? `<div class="tp-quota-email" title="${escapeHtml(p.accountEmail)}">${escapeHtml(p.accountEmail)}</div>`
    : ''

  let bodyHtml = ''
  if (localOnly) {
    bodyHtml = `
      ${renderLocalOnlyVisuals(p.local, msg, nowMs)}
    `
  } else if (p.pools.length > 0) {
    bodyHtml = `
      ${p.pools.map((pool) => renderQuotaPoolSection(pool, msg, nowMs, alertPercent)).join('')}
      ${renderLocalUsageCompactStrip(p.local, msg)}
    `
  } else if (p.status === 'ok' && (p.session !== null || p.weekly !== null)) {
    const leftTile = p.session
      ? renderQuotaWindowTile(p.session, msg.quota5hLabel, msg, nowMs, alertPercent)
      : renderQuotaNaTile(msg.quota5hLabel, msg.quotaWeeklyOnlyHint, p.resetCredits, msg, nowMs)
    const rightTile = p.weekly
      ? renderQuotaWindowTile(p.weekly, msg.quotaWeeklyLabel, msg, nowMs, alertPercent)
      : renderQuotaNaTile(msg.quotaWeeklyLabel, msg.quotaNotApplicable, null, msg, nowMs)
    const extraCreditsHtml =
      p.session !== null && p.resetCredits
        ? `<div class="tp-quota-credits-pill">${escapeHtml(formatResetCreditsSummary(p.resetCredits, nowMs, msg))}</div>`
        : ''

    bodyHtml = `
      <div class="tp-quota-gauge-grid">
        ${leftTile}
        ${rightTile}
      </div>
      ${extraCreditsHtml}
      ${renderLocalUsageCompactStrip(p.local, msg)}
    `
  } else {
    const reasonText =
      p.status === 'loading'
        ? msg.quotaLoadingLabel
        : p.error || (p.status === 'error' ? msg.quotaErrorLabel : msg.quotaUnavailableLabel)
    const reasonCls =
      p.status === 'error' ? 'tp-quota-reason-banner tp-quota-reason-error' : 'tp-quota-reason-banner'
    const reasonRole = p.status === 'error' ? ' role="alert"' : ''
    bodyHtml = `
      <div class="${reasonCls}"${reasonRole}>${escapeHtml(reasonText)}</div>
      ${renderLocalUsageTiles(p.local, msg)}
    `
  }

  let accountsHtml = ''
  if (p.accounts.length > 1) {
    const groupKey = `quotas:accounts:${p.provider}`
    const rows = p.accounts
      .map((acc) => {
        const name = acc.email || acc.label || acc.id || acc.authKind || 'account'
        const summary = localOnly ? '' : formatAccountMiniSummary(acc, msg)
        return `
          <div class="tp-quota-account-row">
            <div class="tp-quota-account-hdr">
              <span class="tp-quota-account-email" title="${escapeHtml(name)}">${escapeHtml(name)}</span>
              ${acc.active ? `<span class="tp-quota-account-active">${escapeHtml(msg.quotaActiveAccountBadge)}</span>` : ''}
            </div>
            ${summary ? `<div class="tp-quota-account-summary" title="${escapeHtml(summary)}">${escapeHtml(summary)}</div>` : ''}
          </div>
        `
      })
      .join('')
    accountsHtml = renderCollapseGroup(
      groupKey,
      msg.quotaOtherAccounts,
      p.accounts.length,
      `<div class="tp-list" style="gap:4px">${rows}</div>`,
      collapsedGroups[groupKey] ?? true
    )
  }

  const statusPillHtml = localOnly
    ? `<span class="tp-quota-status-pill tp-quota-status-local-only tp-quota-local-only-pill" tabindex="0" title="${escapeHtml(msg.quotaLocalOnlyHint)}" data-tooltip="${escapeHtml(msg.quotaLocalOnlyHint)}" aria-label="${escapeHtml(`${statusLabel}: ${msg.quotaLocalOnlyHint}`)}"><i class="tp-dot" aria-hidden="true"></i>${escapeHtml(statusLabel)}</span>`
    : `<span class="tp-quota-status-pill tp-quota-status-${escapeHtml(p.status)}">${escapeHtml(statusLabel)}</span>`

  return `
    <section class="tp-quota-card" aria-label="${escapeHtml(p.label)}">
      <div class="tp-quota-card-hdr">
        <div class="tp-quota-provider-id">
          ${quotaProviderLogoHtml(p.provider)}
          <div class="tp-quota-provider-meta">
            <div class="tp-quota-provider-name-row">
              <span class="tp-quota-provider-name">${escapeHtml(p.label)}</span>
              ${authChip}
            </div>
            ${emailRow}
          </div>
        </div>
        ${statusPillHtml}
      </div>
      ${bodyHtml}
      ${accountsHtml}
    </section>
  `
}

export function renderQuotasView(
  snap: DashboardSnapshot,
  msg: UiMessages,
  nowMs: number,
  collapsedGroups: CollapsedGroups = {},
  isRefreshingQuotas = false,
  quotasError: string | null = null
): string {
  const quotas: QuotasSnapshot | undefined = snap.quotas
  const quotasOff = quotas?.source === 'disabled'
  const syncing = !quotasOff && (isRefreshingQuotas || Boolean(quotas?.refreshing) || quotas?.source === 'loading')

  const sourceLabel = quotasOff
    ? msg.quotaSourceOff
    : syncing
    ? msg.quotaSourceLoading
    : quotas?.source === 'live'
      ? msg.quotaSourceLive
      : quotas?.source === 'cache'
        ? msg.quotaSourceCache
        : quotas?.source === 'error'
          ? msg.quotaSourceError
          : msg.quotaNoDataLabel

  const syncRel = quotas?.syncedAt ? formatRelativeTime(quotas.syncedAt, nowMs, msg) : ''
  const dotColor = syncing
    ? 'var(--tp-quota-warn)'
    : quotas?.source === 'live'
      ? 'var(--tp-quota-ok)'
      : quotas?.source === 'error'
        ? 'var(--tp-quota-crit)'
        : 'var(--tp-muted)'

  const toolbarHtml = `
    <div class="tp-quota-toolbar">
      <span class="tp-quota-source-pill">
        <i class="tp-dot" style="background:${dotColor};margin-right:0"></i>
        <span>${escapeHtml(sourceLabel)}${syncRel ? ` · ${escapeHtml(syncRel)}` : ''}</span>
      </span>
      <button
        type="button"
        class="tp-quota-refresh-btn ${syncing ? 'tp-spinning' : ''}"
        data-quotas-refresh="1"
        ${syncing || quotasOff ? 'disabled' : ''}
        title="${escapeHtml(msg.quotaRefreshAction)}"
      >
        ${REFRESH_ICON_SVG}
        <span>${escapeHtml(msg.quotaRefreshAction)}</span>
      </button>
    </div>
  `

  const effectiveError = quotasError || quotas?.lastError || null
  const errorBannerHtml = effectiveError
    ? `<div class="tp-quota-reason-banner tp-quota-reason-error" role="alert">${escapeHtml(effectiveError)}</div>`
    : ''

  if (!quotas) {
    return `
      <div class="tp-quota-list">
        ${toolbarHtml}
        ${errorBannerHtml}
        <div class="tp-empty">${escapeHtml(msg.quotaLoadingLabel)}</div>
      </div>
    `
  }

  const cardsHtml = quotas.providers
    .map((p) => renderQuotaProviderCard(p, msg, nowMs, collapsedGroups, quotas.alertPercent))
    .join('')

  return `
    <div class="tp-quota-list">
      ${toolbarHtml}
      ${errorBannerHtml}
      ${cardsHtml || `<div class="tp-empty">${escapeHtml(quotasOff ? msg.quotaSourceOff : msg.quotaNoDataLabel)}</div>`}
    </div>
  `
}

function renderThemeSwitcherHtml(
  theme: PanelTheme,
  themeMenuOpen: boolean,
  msg: UiMessages
): string {
  const currentOption = msg.themeOptions[theme]
  const triggerTip = msg.themeTriggerTooltip(currentOption.label)
  const menuHtml = themeMenuOpen
    ? `
      <div
        id="tp-theme-menu"
        class="tp-theme-menu"
        role="menu"
        aria-label="${escapeHtml(msg.themeMenuAriaLabel)}"
      >
        ${PANEL_THEMES.map((opt) => {
          const optMsg = msg.themeOptions[opt]
          const isSelected = opt === theme
          return `
            <button
              type="button"
              role="menuitemradio"
              aria-checked="${isSelected ? 'true' : 'false'}"
              tabindex="${isSelected ? '0' : '-1'}"
              class="tp-theme-option${isSelected ? ' active' : ''}"
              data-theme-option="${opt}"
            >
              <span class="tp-theme-swatch tp-theme-swatch-${opt}" aria-hidden="true">
                <span class="tp-theme-swatch-bar"></span>
                <span class="tp-theme-swatch-dots"><i></i><i></i></span>
              </span>
              <span class="tp-theme-option-body">
                <span class="tp-theme-option-title">${escapeHtml(optMsg.label)}</span>
                <span class="tp-theme-option-desc">${escapeHtml(optMsg.description)}</span>
              </span>
              <span class="tp-theme-option-check" aria-hidden="true">${isSelected ? THEME_CHECK_SVG : ''}</span>
            </button>
          `
        }).join('')}
      </div>
    `
    : ''

  return `
    <div class="tp-theme-menu-wrap" data-theme-menu-wrap="1">
      <button
        type="button"
        id="btn-theme-menu"
        class="tp-icon-btn tp-theme-trigger${themeMenuOpen ? ' active' : ''}"
        data-theme-trigger="1"
        aria-haspopup="menu"
        aria-expanded="${themeMenuOpen ? 'true' : 'false'}"
        aria-controls="tp-theme-menu"
        title="${escapeHtml(triggerTip)}"
        aria-label="${escapeHtml(triggerTip)}"
      >
        ${THEME_TRIGGER_ICONS_SVG[theme]}
        ${THEME_CARET_SVG}
      </button>
      ${menuHtml}
    </div>
  `
}

export function renderDashboardShellHtml(params: {
  snap: DashboardSnapshot | null
  tab: ViewTab
  scope: ScopeMode
  locale: string
  theme?: PanelTheme
  themeMenuOpen?: boolean
  lastPeriodTab?: 'day' | 'week' | 'month'
  statsBreakdown?: StatsBreakdownMode
  sourceFilter?: SourceFilterMode
  sessionsScope?: ScopeMode
  sessionsSort?: SessionsSortMode
  selectedLiveAgentKey?: string | null
  liveDetailAgent?: LiveAgentCard | null
  liveBotFilter?: LiveBotFilter
  pinnedTipSessionKey?: string | null
  finishingEntries?: readonly FinishingRacerEntry[]
  slotBySessionKey?: ReadonlyMap<string, number>
  isRefreshing?: boolean
  isRefreshingQuotas?: boolean
  isSyncingPricing?: boolean
  quotasError?: string | null
  collapsedGroups?: CollapsedGroups
  statusAnnouncement?: string
  nowMs?: number
}): string {
  const {
    snap,
    tab,
    scope,
    locale,
    theme = 'orca',
    themeMenuOpen = false,
    lastPeriodTab = 'day',
    statsBreakdown = 'agent',
    sourceFilter = 'all',
    sessionsScope = 'worktree',
    sessionsSort = 'newest',
    selectedLiveAgentKey = null,
    liveDetailAgent = null,
    liveBotFilter = { kind: 'all' },
    pinnedTipSessionKey = null,
    finishingEntries = [],
    slotBySessionKey,
    isRefreshing = false,
    isRefreshingQuotas = false,
    isSyncingPricing = false,
    quotasError = null,
    collapsedGroups = {},
    statusAnnouncement = ''
  } = params
  const nowMs = params.nowMs ?? Date.now()
  const msg = getMessages(locale)

  // 4 primary navigation tabs: Live · Sessions · Stats (Day/Week/Month) · Quotas
  const primaryNavEntries: Array<{
    targetTab: ViewTab
    isActive: boolean
    icon: string
    shortLabel: string
    fullLabel: string
  }> = [
    {
      targetTab: 'live',
      isActive: tab === 'live',
      icon: TAB_ICONS_SVG.live,
      shortLabel: msg.navShort.live,
      fullLabel: msg.tabs.live
    },
    {
      targetTab: 'sessions',
      isActive: tab === 'sessions',
      icon: TAB_ICONS_SVG.sessions,
      shortLabel: msg.navShort.sessions,
      fullLabel: msg.tabs.sessions
    },
    {
      targetTab: isPeriodTab(tab) ? tab : lastPeriodTab,
      isActive: isPeriodTab(tab),
      icon: STATS_ICON_SVG,
      shortLabel: msg.navShort.stats,
      fullLabel: msg.tabs[isPeriodTab(tab) ? tab : lastPeriodTab]
    },
    {
      targetTab: 'quotas',
      isActive: tab === 'quotas',
      icon: TAB_ICONS_SVG.quotas,
      shortLabel: msg.navShort.quotas,
      fullLabel: msg.tabs.quotas
    }
  ]

  const navButtonsHtml = primaryNavEntries
    .map((entry) => {
      const btnCls = entry.isActive ? 'tp-nav-btn active' : 'tp-nav-btn'
      const innerHtml = entry.isActive
        ? `${entry.icon}<span class="tp-nav-label">${escapeHtml(entry.shortLabel)}</span>`
        : entry.icon
      return `<button type="button" role="tab" aria-selected="${entry.isActive ? 'true' : 'false'}" tabindex="${entry.isActive ? '0' : '-1'}" data-nav-tab="1" class="${btnCls}" data-tab="${entry.targetTab}" title="${escapeHtml(entry.fullLabel)}" aria-label="${escapeHtml(entry.fullLabel)}">${innerHtml}</button>`
    })
    .join('')

  const resolvedExpandedAgent: LiveAgentCard | null =
    tab === 'live' && selectedLiveAgentKey
      ? (liveDetailAgent &&
        (liveDetailAgent.sessionKey === selectedLiveAgentKey ||
          liveDetailAgent.id === selectedLiveAgentKey)
          ? liveDetailAgent
          : snap
            ? findLiveAgent(snap, selectedLiveAgentKey)
            : null)
      : null

  let mainBodyHtml = `<div class="tp-empty">${escapeHtml(tab === 'quotas' ? msg.quotaLoadingLabel : msg.loadingLabel)}</div>`
  let pricingFooterHtml = ''

  if (snap) {
    if (tab === 'live') {
      if (resolvedExpandedAgent) {
        mainBodyHtml = `<div id="tp-live-detail-root">${renderLiveAgentDetailHtml(resolvedExpandedAgent, msg, nowMs)}</div>`
      } else {
        mainBodyHtml = renderLiveView(
          snap,
          msg,
          collapsedGroups,
          nowMs,
          liveBotFilter,
          pinnedTipSessionKey,
          finishingEntries,
          slotBySessionKey,
          normalizePanelTheme(theme) === 'aaa'
        )
      }
    } else if (tab === 'sessions') {
      mainBodyHtml = renderSessionsView(
        snap,
        msg,
        nowMs,
        collapsedGroups,
        sourceFilter,
        sessionsScope,
        sessionsSort
      )
    } else if (tab === 'quotas') {
      mainBodyHtml = renderQuotasView(
        snap,
        msg,
        nowMs,
        collapsedGroups,
        isRefreshingQuotas,
        quotasError
      )
    } else {
      const filteredPeriod = resolvePeriodForSource(snap, scope, tab, sourceFilter)
      mainBodyHtml = renderPeriodView(
        tab,
        filteredPeriod,
        snap,
        scope,
        msg,
        statsBreakdown,
        sourceFilter
      )
    }

    const p = snap.pricing
    const pSourceLabel =
      p.source === 'online'
        ? msg.pricingOnline
        : p.source === 'cache'
          ? msg.pricingCached
          : msg.pricingBuiltin
    const syncTime = p.syncedAt ? formatRelativeTime(p.syncedAt, nowMs, msg) : ''

    pricingFooterHtml = `
      <div class="tp-footer">
        <button
          type="button"
          id="btn-sync-pricing"
          class="tp-footer-sync-btn ${isSyncingPricing ? 'tp-spinning' : ''}"
          title="${escapeHtml(msg.syncPricingTooltip)}"
          aria-label="${escapeHtml(msg.syncPricingTooltip)}"
        >
          <i class="tp-dot" style="background:${p.source === 'online' ? 'var(--tp-status-working)' : 'var(--tp-quota-warn)'}"></i>
          <span>${escapeHtml(pSourceLabel)}${syncTime ? ` · ${escapeHtml(syncTime)}` : ''}</span>
        </button>
        <span title="${escapeHtml(msg.pricingModelsTooltip)}">${escapeHtml(msg.pricingModelsLoaded(p.modelCount))}</span>
      </div>
    `
  }

  const anyWorking = Boolean(snap?.live.agents.some((a) => a.state === 'working'))

  return `
    <header class="tp-header">
      <div class="tp-title-wrap">
        <span class="tp-brand-emblem ${anyWorking ? 'tp-brand-live' : ''}" aria-hidden="true">${BRAND_EMBLEM_SVG}</span>
        <h1 class="tp-title">${escapeHtml(msg.appTitle)}</h1>
      </div>
      <div class="tp-header-actions">
        ${renderThemeSwitcherHtml(normalizePanelTheme(theme), Boolean(themeMenuOpen), msg)}
        <button
          type="button"
          id="btn-refresh"
          class="tp-icon-btn ${isRefreshing ? 'tp-spinning' : ''}"
          title="${escapeHtml(msg.refreshTooltip)}"
          aria-label="${escapeHtml(msg.refreshTooltip)}"
        >
          ${REFRESH_ICON_SVG}
        </button>
      </div>
    </header>

    <div class="tp-nav-sticky" data-glass-nav="1">
      <span class="tp-nav-refract-edge" aria-hidden="true"></span>
      <nav class="tp-nav" role="tablist">
        <span class="tp-tab-thumb" data-tab-thumb="1" aria-hidden="true"></span>
        ${navButtonsHtml}
      </nav>
    </div>

    <main class="tp-main">
      ${mainBodyHtml}
    </main>

    ${pricingFooterHtml}
    <div id="tp-live-status" class="tp-sr-only" role="status" aria-live="polite" aria-atomic="true">${escapeHtml(statusAnnouncement)}</div>
  `
}

export type HoverSpotlight =
  | { kind: 'bot'; botName: string }
  | { kind: 'manual' }
  | { kind: 'session'; sessionKey: string }

export type FocusAnchor =
  | { kind: 'theme-trigger' }
  | { kind: 'theme-option'; theme: PanelTheme }
  | { kind: 'bot-chip'; filterKind: string; botFilter: string }
  | { kind: 'runner'; sessionKey: string }
  | { kind: 'focus-term'; terminalId: string }
  | { kind: 'card'; sessionKey: string }
  | { kind: 'tab'; tab: string }
  | { kind: 'source-filter'; sourceFilter: string }
  | { kind: 'sessions-scope'; scope: string }
  | { kind: 'sessions-sort'; sort: string }

export function resolveSpotlightTarget(
  el: HTMLElement | null,
  currentTab: ViewTab,
  selectedLiveAgentKey: string | null
): HoverSpotlight | null {
  if (!el || currentTab !== 'live' || selectedLiveAgentKey || typeof el.closest !== 'function') {
    return null
  }
  const chip = el.closest<HTMLElement>('[data-bot-filter-kind]')
  if (chip) {
    const kind = chip.dataset.botFilterKind
    if (kind === 'bot') return { kind: 'bot', botName: chip.dataset.botFilter ?? '' }
    if (kind === 'manual') return { kind: 'manual' }
    return null
  }
  const runner = el.closest<HTMLElement>('[data-race-agent-key]')
  if (runner) {
    const key = (runner.dataset.raceAgentKey ?? '').trim()
    return key ? { kind: 'session', sessionKey: key } : null
  }
  const card = el.closest<HTMLElement>('[data-live-agent-key]')
  if (card) {
    const key = (card.dataset.squadKey || card.dataset.liveAgentKey || '').trim()
    return key ? { kind: 'session', sessionKey: key } : null
  }
  return null
}

export function captureFocusAnchor(
  root: HTMLElement,
  activeElement: Element | null,
  hasFocus = true
): FocusAnchor | null {
  if (!hasFocus) return null
  if (!activeElement || !root.contains(activeElement)) return null
  const el = activeElement as HTMLElement
  if (typeof el.closest !== 'function') return null
  const themeOption = el.closest<HTMLElement>('[data-theme-option]')
  if (themeOption && themeOption.dataset.themeOption) {
    return { kind: 'theme-option', theme: normalizePanelTheme(themeOption.dataset.themeOption) }
  }
  const themeTrigger = el.closest<HTMLElement>('[data-theme-trigger]')
  if (themeTrigger) {
    return { kind: 'theme-trigger' }
  }
  const chip = el.closest<HTMLElement>('[data-bot-filter-kind]')
  if (chip) {
    return {
      kind: 'bot-chip',
      filterKind: chip.dataset.botFilterKind ?? '',
      botFilter: chip.dataset.botFilter ?? ''
    }
  }
  const runner = el.closest<HTMLElement>('[data-race-agent-key]')
  if (runner && runner.dataset.raceAgentKey) {
    return { kind: 'runner', sessionKey: runner.dataset.raceAgentKey }
  }
  const focusTermBtn = el.closest<HTMLElement>('[data-focus-terminal-id]')
  if (focusTermBtn && focusTermBtn.dataset.focusTerminalId) {
    return { kind: 'focus-term', terminalId: focusTermBtn.dataset.focusTerminalId }
  }
  const cardTrigger = el.closest<HTMLElement>('[data-live-card-trigger]')
  if (cardTrigger && cardTrigger.dataset.liveCardTrigger) {
    return { kind: 'card', sessionKey: cardTrigger.dataset.liveCardTrigger }
  }
  const card = el.closest<HTMLElement>('[data-live-agent-key]')
  if (card && card.dataset.liveAgentKey) {
    return { kind: 'card', sessionKey: card.dataset.liveAgentKey }
  }
  const sessionsScopeBtn = el.closest<HTMLElement>('[data-sessions-scope]')
  if (sessionsScopeBtn && sessionsScopeBtn.dataset.sessionsScope) {
    return { kind: 'sessions-scope', scope: sessionsScopeBtn.dataset.sessionsScope }
  }
  const sessionsSortBtn = el.closest<HTMLElement>('[data-sessions-sort]')
  if (sessionsSortBtn && sessionsSortBtn.dataset.sessionsSort) {
    return { kind: 'sessions-sort', sort: sessionsSortBtn.dataset.sessionsSort }
  }
  const sourceFilterBtn = el.closest<HTMLElement>('[data-source-filter]')
  if (sourceFilterBtn && sourceFilterBtn.dataset.sourceFilter) {
    return { kind: 'source-filter', sourceFilter: sourceFilterBtn.dataset.sourceFilter }
  }
  const tabBtn = el.closest<HTMLElement>('[data-tab]')
  if (tabBtn && tabBtn.dataset.tab) {
    return { kind: 'tab', tab: tabBtn.dataset.tab }
  }
  return null
}

export function restoreFocusAnchor(
  root: HTMLElement,
  anchor: FocusAnchor | null
): HTMLElement | null {
  if (!anchor) return null
  let match: HTMLElement | null = null
  if (anchor.kind === 'theme-option') {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-theme-option]'))) {
      if (el.dataset.themeOption === anchor.theme) {
        match = el
        break
      }
    }
    if (!match) {
      match = root.querySelector<HTMLElement>('[data-theme-trigger]')
    }
  } else if (anchor.kind === 'theme-trigger') {
    match = root.querySelector<HTMLElement>('[data-theme-trigger]')
  } else if (anchor.kind === 'bot-chip') {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-bot-filter-kind]'))) {
      if (
        (el.dataset.botFilterKind ?? '') === anchor.filterKind &&
        (el.dataset.botFilter ?? '') === anchor.botFilter
      ) {
        match = el
        break
      }
    }
  } else if (anchor.kind === 'runner') {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-race-agent-key]'))) {
      if (el.dataset.raceAgentKey === anchor.sessionKey) {
        match = el
        break
      }
    }
  } else if (anchor.kind === 'focus-term') {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-focus-terminal-id]'))) {
      if (el.dataset.focusTerminalId === anchor.terminalId) {
        match = el
        break
      }
    }
  } else if (anchor.kind === 'card') {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-live-card-trigger]'))) {
      if (el.dataset.liveCardTrigger === anchor.sessionKey) {
        match = el
        break
      }
    }
    if (!match) {
      for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-live-agent-key]'))) {
        if (el.dataset.liveAgentKey === anchor.sessionKey) {
          match = el
          break
        }
      }
    }
  } else if (anchor.kind === 'sessions-scope') {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-sessions-scope]'))) {
      if (el.dataset.sessionsScope === anchor.scope) {
        match = el
        break
      }
    }
  } else if (anchor.kind === 'sessions-sort') {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-sessions-sort]'))) {
      if (el.dataset.sessionsSort === anchor.sort) {
        match = el
        break
      }
    }
  } else if (anchor.kind === 'source-filter') {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-source-filter]'))) {
      if (el.dataset.sourceFilter === anchor.sourceFilter) {
        match = el
        break
      }
    }
  } else if (anchor.kind === 'tab') {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-tab]'))) {
      if (el.dataset.tab === anchor.tab) {
        match = el
        break
      }
    }
  }
  if (match && typeof match.focus === 'function') {
    try {
      match.focus({ preventScroll: true })
    } catch {
      match.focus()
    }
  }
  return match
}

export function reconcileSpotlightAfterRender(params: {
  root: HTMLElement
  currentTab: ViewTab
  selectedLiveAgentKey: string | null
  restoredFocusEl: HTMLElement | null
  lastPointerPos: { x: number; y: number } | null
  elementFromPoint?: ((x: number, y: number) => HTMLElement | null) | null
}): HoverSpotlight | null {
  const { root, currentTab, selectedLiveAgentKey, restoredFocusEl, lastPointerPos, elementFromPoint } =
    params
  if (currentTab !== 'live' || selectedLiveAgentKey) return null
  const focusSpot = resolveSpotlightTarget(restoredFocusEl, currentTab, selectedLiveAgentKey)
  if (focusSpot) return focusSpot
  if (lastPointerPos && elementFromPoint) {
    const pointerEl = elementFromPoint(lastPointerPos.x, lastPointerPos.y)
    if (pointerEl && root.contains(pointerEl)) {
      return resolveSpotlightTarget(pointerEl, currentTab, selectedLiveAgentKey)
    }
  }
  return null
}

export function resolveLiveEscapeAction(params: {
  key: string
  currentTab: ViewTab
  selectedLiveAgentKey: string | null
  activeBotFilter: LiveBotFilter
  hoveredSpotlight: HoverSpotlight | null
  themeMenuOpen?: boolean
}): 'none' | 'close-theme-menu' | 'close-detail' | 'reset-filter' | 'clear-spotlight' {
  if (params.key !== 'Escape') return 'none'
  if (params.themeMenuOpen) return 'close-theme-menu'
  if (params.currentTab !== 'live') return 'none'
  if (params.selectedLiveAgentKey) return 'close-detail'
  if (params.activeBotFilter.kind !== 'all') return 'reset-filter'
  if (params.hoveredSpotlight !== null) return 'clear-spotlight'
  return 'none'
}

export interface PanelRenderSignatureInput {
  snap: DashboardSnapshot | null
  tab: ViewTab
  scope: ScopeMode
  locale: string
  theme?: PanelTheme
  themeMenuOpen?: boolean
  lastPeriodTab: 'day' | 'week' | 'month'
  statsBreakdown: StatsBreakdownMode
  sourceFilter: SourceFilterMode
  sessionsScope?: ScopeMode
  sessionsSort?: SessionsSortMode
  selectedLiveAgentKey: string | null
  liveDetailAgentKey: string | null
  liveDetailGeneratedAt: number
  liveBotFilter: LiveBotFilter
  pinnedTipSessionKey: string | null
  finishingSig?: string
  slotSig?: string
  isRefreshing: boolean
  isRefreshingQuotas: boolean
  isSyncingPricing: boolean
  quotasError: string | null
  collapsedGroups: CollapsedGroups
  themeRevision: number
  quotasRevision: number
}

export function computePanelRenderSignature(input: PanelRenderSignatureInput): string {
  const q = input.snap?.quotas
  const quotasSig = q
    ? `${q.source}|${q.syncedAt ?? ''}|${q.refreshing ? 1 : 0}|${q.lastError ?? ''}|${q.alertPercent ?? ''}`
    : ''
  const p = input.snap?.pricing
  const pricingSig = p
    ? `${p.source}|${p.syncedAt ?? ''}|${p.modelCount}|${p.lastError ?? ''}`
    : ''
  const botFilterSig =
    input.liveBotFilter.kind === 'bot'
      ? `bot:${input.liveBotFilter.botName}`
      : input.liveBotFilter.kind
  const collapsedSig = Object.keys(input.collapsedGroups)
    .sort()
    .map((k) => `${k}=${input.collapsedGroups[k] ? 1 : 0}`)
    .join(',')
  return JSON.stringify([
    input.snap?.generatedAt ?? null,
    input.snap?.workspace?.id ?? null,
    quotasSig,
    pricingSig,
    input.tab,
    input.scope,
    input.locale,
    input.theme ?? 'orca',
    Boolean(input.themeMenuOpen),
    input.lastPeriodTab,
    input.statsBreakdown,
    input.sourceFilter,
    input.sessionsScope ?? 'worktree',
    input.sessionsSort ?? 'newest',
    input.selectedLiveAgentKey,
    input.liveDetailAgentKey,
    input.liveDetailGeneratedAt,
    botFilterSig,
    input.pinnedTipSessionKey,
    input.finishingSig ?? '',
    input.slotSig ?? '',
    input.isRefreshing,
    input.isRefreshingQuotas,
    input.isSyncingPricing,
    input.quotasError,
    collapsedSig,
    input.themeRevision,
    input.quotasRevision
  ])
}

let activeDocumentKeydownHandler: ((ev: KeyboardEvent) => void) | null = null
let activeDocumentClickHandler: ((ev: MouseEvent) => void) | null = null
let activeWindowBlurHandler: (() => void) | null = null
let activeWindowResizeHandler: (() => void) | null = null

export function initBrowserPanel(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  const appRoot = document.getElementById('app')
  if (!appRoot) return

  let currentTheme: PanelTheme = readStoredPanelTheme()
  let themeMenuOpen = false
  applyPanelThemeToDocument(currentTheme)

  let currentTab: ViewTab = 'live'
  let lastPeriodTab: 'day' | 'week' | 'month' = 'day'
  let statsBreakdown: StatsBreakdownMode = 'agent'
  let currentScope: ScopeMode = 'all'
  let currentSourceFilter: SourceFilterMode = 'all'
  let sessionsScope: ScopeMode = 'worktree'
  let sessionsSort: SessionsSortMode = 'newest'
  let overrideLocale: string | null = null
  let selectedLiveAgentKey: string | null = null
  let liveDetailAgent: LiveAgentCard | null = null
  let activeBotFilter: LiveBotFilter = { kind: 'all' }
  let hoveredSpotlight: HoverSpotlight | null = null
  let hoveredSpotlightSource: 'runner' | 'row' | 'bot' | null = null
  let lastPointerPos: { x: number; y: number } | null = null
  let restoringFocus = false
  let liveDetailGeneratedAt = 0
  let livePollTimer: ReturnType<typeof setInterval> | null = null
  let bgElapsedTimer: ReturnType<typeof setInterval> | null = null
  let localeSyncTimer: ReturnType<typeof setInterval> | null = null
  let finishAnimTimer: ReturnType<typeof setTimeout> | null = null
  let prevRaceActive = new Map<string, ActiveRaceSnapshotEntry>()
  let finishingRacers = new Map<string, FinishingRacerEntry>()
  let slotBySessionKey = new Map<string, number>()
  let localeSyncInFlight = false
  let livePollInFlight = false
  let collapsedGroups: Record<string, boolean> = {}

  interface StreamSecSample {
    outTarget: number
    outCur: number
    inTarget: number
    inCur: number
  }

  let streamSessionKey: string | null = null
  const streamSamples = new Map<number, StreamSecSample>()
  let streamLatestEndSec = 0
  let streamLatestEndPerfSec = 0
  let streamPlayheadSec = 0
  let streamOutDisplayScale = 20
  let streamInDisplayScale = 20
  let streamRafId: number | null = null
  let streamLastFramePerfMs = 0

  try {
    const savedTab = localStorage.getItem('tp.activeTab') as ViewTab | null
    if (savedTab && TAB_ORDER.includes(savedTab)) {
      currentTab = savedTab
      if (isPeriodTab(savedTab)) lastPeriodTab = savedTab
    }
    const savedBreakdown = localStorage.getItem('tp.statsBreakdown')
    if (
      savedBreakdown === 'agent' ||
      savedBreakdown === 'model' ||
      savedBreakdown === 'project' ||
      savedBreakdown === 'bot'
    ) {
      statsBreakdown = savedBreakdown
    }
    if (localStorage.getItem('tp.scope') === 'worktree') currentScope = 'worktree'
    if (localStorage.getItem('tp.sessionsScope') === 'all') sessionsScope = 'all'
    if (localStorage.getItem('tp.sessionsSort') === 'cost') sessionsSort = 'cost'
    const savedSourceFilter = localStorage.getItem('tp.sourceFilter')
    if (savedSourceFilter === 'orca' || savedSourceFilter === 'external') {
      currentSourceFilter = savedSourceFilter
    }
    const savedGroups = localStorage.getItem('tp.collapsedGroups')
    if (savedGroups) {
      const parsed = JSON.parse(savedGroups)
      if (parsed && typeof parsed === 'object') collapsedGroups = parsed
    }
  } catch {
    // Ignore storage access errors in strict frames
  }

  let snapshot: DashboardSnapshot | null = null
  let isRefreshing = false
  let isRefreshingQuotas = false
  let isSyncingPricing = false
  let quotasError: string | null = null
  let lastRenderSignature: string | null = null
  let themeRevision = 0
  let quotasRevision = 0
  let statusAnnounceTimer: ReturnType<typeof setTimeout> | null = null
  let hasWorkerThemeSynced = false
  let userOverrodeTheme = false

  function stopStatusAnnounceTimer(): void {
    if (statusAnnounceTimer !== null) {
      clearTimeout(statusAnnounceTimer)
      statusAnnounceTimer = null
    }
  }

  function announceStatus(text: string): void {
    stopStatusAnnounceTimer()
    const currentRegion = appRoot?.querySelector<HTMLElement>('#tp-live-status')
    if (currentRegion) {
      currentRegion.textContent = ''
    }
    if (!text) return
    statusAnnounceTimer = setTimeout(() => {
      statusAnnounceTimer = null
      const liveRegion = appRoot?.querySelector<HTMLElement>('#tp-live-status')
      if (liveRegion) {
        liveRegion.textContent = text
      }
    }, 30)
  }

  function persistThemeToWorker(theme: PanelTheme): void {
    if (typeof window.orca === 'undefined' || typeof window.orca.plugin?.request !== 'function') {
      return
    }
    try {
      const res = window.orca.plugin.request('theme.set', { theme })
      if (res && typeof (res as Promise<unknown>).catch === 'function') {
        void (res as Promise<unknown>).catch(() => {
          // Ignore transient storage persistence errors
        })
      }
    } catch {
      // Ignore sync request failure in minimal test harnesses
    }
  }

  function syncThemeFromWorkerSnapshot(nextSnap: DashboardSnapshot): void {
    if (userOverrodeTheme || hasWorkerThemeSynced) return
    hasWorkerThemeSynced = true
    const workerTheme = parsePanelTheme(nextSnap.theme)
    if (workerTheme) {
      if (workerTheme !== currentTheme) {
        currentTheme = workerTheme
        applyPanelThemeToDocument(currentTheme)
        try {
          localStorage.setItem(THEME_STORAGE_KEY, currentTheme)
        } catch {
          // Ignore storage access errors in strict frames
        }
        syncLiveStreamEngines()
      }
      return
    }
    // Migrate legacy localStorage['tp.theme'] (including 'glass' -> 'glass-dark') to plugin storage:own
    try {
      if (typeof localStorage !== 'undefined') {
        const legacyRaw = localStorage.getItem(THEME_STORAGE_KEY)
        const migrated = parsePanelTheme(legacyRaw)
        if (migrated) {
          if (migrated !== legacyRaw) {
            localStorage.setItem(THEME_STORAGE_KEY, migrated)
          }
          persistThemeToWorker(migrated)
        }
      }
    } catch {
      // Ignore storage access errors in strict frames
    }
  }

  function prefersReducedMotion(): boolean {
    let mediaMatches = false
    try {
      mediaMatches =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch {
      mediaMatches = false
    }
    return shouldReducePanelMotion(currentTheme, mediaMatches)
  }

  function stopFinishAnimTimer(): void {
    if (finishAnimTimer !== null) {
      clearTimeout(finishAnimTimer)
      finishAnimTimer = null
    }
  }

  function syncRaceFinishAnimations(nextSnap: DashboardSnapshot | null, nowMs = Date.now()): void {
    stopFinishAnimTimer()
    if (!nextSnap) {
      prevRaceActive = new Map()
      finishingRacers = new Map()
      slotBySessionKey = new Map()
      return
    }
    const { squads, mascotByKey, slotByKey } = buildActiveRaceSquads(
      nextSnap.live.agents,
      nextSnap.live.subagents ?? [],
      slotBySessionKey,
      finishingRacers.keys()
    )
    const result = reconcileFinishingRacers({
      prevActive: prevRaceActive,
      nextSquads: squads,
      nextMascotByKey: mascotByKey,
      nextSlotByKey: slotByKey,
      prevSlots: slotBySessionKey,
      nextAllAgents: [...nextSnap.live.agents, ...(nextSnap.live.subagents ?? [])],
      disabledAgents: nextSnap.disabledAgents,
      existingFinishing: finishingRacers,
      nowMs,
      reducedMotion: prefersReducedMotion(),
      documentHidden: typeof document !== 'undefined' && Boolean(document.hidden)
    })
    prevRaceActive = result.nextActive
    finishingRacers = result.finishing
    slotBySessionKey = result.nextSlots
    if (
      result.nextTransitionDelayMs !== null &&
      currentTab === 'live' &&
      !selectedLiveAgentKey &&
      !(typeof document !== 'undefined' && document.hidden)
    ) {
      const waitMs = Math.max(40, Math.min(2500, result.nextTransitionDelayMs + 20))
      finishAnimTimer = setTimeout(() => {
        finishAnimTimer = null
        syncRaceFinishAnimations(snapshot, Date.now())
        renderApp()
      }, waitMs)
    }
  }

  function acceptSnapshot(nextSnap: DashboardSnapshot): boolean {
    if (snapshot && nextSnap.generatedAt < snapshot.generatedAt) return false
    snapshot = nextSnap
    syncThemeFromWorkerSnapshot(nextSnap)
    syncRaceFinishAnimations(nextSnap, Date.now())
    return true
  }

  function resolveEffectiveLocale(): string {
    return typeof window.orca?.locale === 'string' && window.orca.locale
      ? window.orca.locale
      : overrideLocale || navigator.language || 'en'
  }

  function resetStreamState(): void {
    streamSessionKey = null
    streamSamples.clear()
    streamLatestEndSec = 0
    streamLatestEndPerfSec = 0
    streamPlayheadSec = 0
    streamOutDisplayScale = 20
    streamInDisplayScale = 20
    liveDetailGeneratedAt = 0
  }

  function stopBgElapsedTimer(): void {
    if (bgElapsedTimer !== null) {
      clearInterval(bgElapsedTimer)
      bgElapsedTimer = null
    }
  }

  function tickBgElapsedTimers(): void {
    if (document.hidden || updateBgElapsedNodes(appRoot!, Date.now()) === 0) {
      stopBgElapsedTimer()
    }
  }

  function syncBgElapsedTimer(): void {
    const hasNodes = !document.hidden && appRoot!.querySelector('[data-bg-started-at]') !== null
    if (!hasNodes) {
      stopBgElapsedTimer()
      return
    }
    if (bgElapsedTimer === null) {
      bgElapsedTimer = setInterval(tickBgElapsedTimers, 1000)
    }
  }

  function stopStreamRaf(): void {
    if (streamRafId !== null) {
      cancelAnimationFrame(streamRafId)
      streamRafId = null
    }
    streamLastFramePerfMs = 0
  }

  function ingestStreamAgent(agent: LiveAgentCard, generatedAtMs?: number): void {
    const nowPerfSec = performance.now() / 1000
    const endSec =
      typeof agent.seriesEndSec === 'number' && Number.isFinite(agent.seriesEndSec)
        ? agent.seriesEndSec
        : Math.floor((generatedAtMs ?? Date.now()) / 1000)
    const startSec = endSec - (WAVE_SECONDS - 1)

    if (streamSessionKey !== agent.sessionKey || streamSamples.size === 0) {
      streamSamples.clear()
      streamSessionKey = agent.sessionKey
      let maxOut = 0
      let maxIn = 0
      for (let i = 0; i < WAVE_SECONDS; i++) {
        const s = startSec + i
        const outV = Math.max(0, Number(agent.outSeries?.[i]) || 0)
        const inV = Math.max(0, Number(agent.inSeries?.[i]) || 0)
        streamSamples.set(s, {
          outTarget: outV,
          outCur: outV,
          inTarget: inV,
          inCur: inV
        })
        if (i >= WAVE_SECONDS - 1 - IO_VISIBLE_SPAN_SEC) {
          if (outV > maxOut) maxOut = outV
          if (inV > maxIn) maxIn = inV
        }
      }
      streamLatestEndSec = endSec
      streamLatestEndPerfSec = nowPerfSec
      streamPlayheadSec = endSec - 1.05
      streamOutDisplayScale = computeNiceEvenCeiling(maxOut)
      streamInDisplayScale = computeNiceEvenCeiling(maxIn)
      return
    }

    if (endSec < streamLatestEndSec) {
      return
    }

    for (let i = 0; i < WAVE_SECONDS; i++) {
      const s = startSec + i
      const outV = Math.max(0, Number(agent.outSeries?.[i]) || 0)
      const inV = Math.max(0, Number(agent.inSeries?.[i]) || 0)
      const existing = streamSamples.get(s)
      if (existing) {
        existing.outTarget = outV
        existing.inTarget = inV
        // Offscreen lookahead samples to the right of `x = width` take target immediately
        if (s > streamPlayheadSec + 0.25) {
          existing.outCur = outV
          existing.inCur = inV
        }
      } else {
        streamSamples.set(s, {
          outTarget: outV,
          outCur: outV,
          inTarget: inV,
          inCur: inV
        })
      }
    }

    if (endSec > streamLatestEndSec) {
      streamLatestEndSec = endSec
      streamLatestEndPerfSec = nowPerfSec
    }

    const pruneBefore = Math.floor(streamPlayheadSec) - 70
    for (const k of streamSamples.keys()) {
      if (k < pruneBefore) {
        streamSamples.delete(k)
      }
    }
  }

  function readSampleChannel(s: number, channel: 'out' | 'in'): number {
    const hit = streamSamples.get(s)
    if (hit) {
      return channel === 'out' ? hit.outCur : hit.inCur
    }
    if (s > streamLatestEndSec && streamLatestEndSec > 0) {
      const last = streamSamples.get(streamLatestEndSec)
      const base = last ? (channel === 'out' ? last.outCur : last.inCur) : 0
      return base > 0.05 ? base * Math.exp(-(s - streamLatestEndSec) * 0.85) : 0
    }
    return 0
  }

  function setIoText(root: ParentNode, key: string, nextText: string): void {
    const el = root.querySelector<HTMLElement>(`[data-io-text="${key}"]`)
    if (el && el.textContent !== nextText) {
      el.textContent = nextText
    }
  }

  function renderStreamWaveFrame(dtSec: number): void {
    const detailRoot = document.getElementById('tp-live-detail-root')
    if (!detailRoot || streamSamples.size === 0) return

    if (dtSec > 0) {
      const nowPerfSec = performance.now() / 1000
      const estServerSec =
        streamLatestEndSec + Math.min(2.2, Math.max(0, nowPerfSec - streamLatestEndPerfSec))
      const idealPlayhead = estServerSec - 1.05
      const drift = idealPlayhead - streamPlayheadSec
      if (Math.abs(drift) > 4.5) {
        streamPlayheadSec = idealPlayhead
      } else {
        const speed = Math.min(1.35, Math.max(0.72, 1.0 + drift * 0.5))
        streamPlayheadSec += dtSec * speed
      }

      const easeVal = 1 - Math.exp(-dtSec / 0.18)
      for (const sample of streamSamples.values()) {
        const dOut = sample.outTarget - sample.outCur
        if (Math.abs(dOut) > 0.005) {
          sample.outCur += dOut * easeVal
        } else {
          sample.outCur = sample.outTarget
        }
        const dIn = sample.inTarget - sample.inCur
        if (Math.abs(dIn) > 0.005) {
          sample.inCur += dIn * easeVal
        } else {
          sample.inCur = sample.inTarget
        }
      }
    }

    const pxPerSec = IO_WAVE_WIDTH / IO_VISIBLE_SPAN_SEC
    const sFrom = Math.floor(streamPlayheadSec - IO_VISIBLE_SPAN_SEC) - 2
    const sTo = Math.ceil(streamPlayheadSec) + 2
    const count = sTo - sFrom + 1
    if (count < 2) return

    const xs = new Array<number>(count)
    const outVals = new Array<number>(count)
    const inVals = new Array<number>(count)
    let visibleOutMax = 0
    let visibleInMax = 0
    const visStartSec = streamPlayheadSec - IO_VISIBLE_SPAN_SEC - 0.5
    const visEndSec = streamPlayheadSec + 0.5

    for (let i = 0; i < count; i++) {
      const s = sFrom + i
      xs[i] = IO_WAVE_WIDTH - (streamPlayheadSec - s) * pxPerSec
      const ov = readSampleChannel(s, 'out')
      const iv = readSampleChannel(s, 'in')
      outVals[i] = ov
      inVals[i] = iv
      if (s >= visStartSec && s <= visEndSec) {
        if (ov > visibleOutMax) visibleOutMax = ov
        if (iv > visibleInMax) visibleInMax = iv
      }
    }

    const outTargetScale = computeNiceEvenCeiling(visibleOutMax)
    const inTargetScale = computeNiceEvenCeiling(visibleInMax)
    if (dtSec > 0) {
      const easeScale = 1 - Math.exp(-dtSec / 0.24)
      streamOutDisplayScale += (outTargetScale - streamOutDisplayScale) * easeScale
      if (Math.abs(outTargetScale - streamOutDisplayScale) < 0.05) {
        streamOutDisplayScale = outTargetScale
      }
      streamInDisplayScale += (inTargetScale - streamInDisplayScale) * easeScale
      if (Math.abs(inTargetScale - streamInDisplayScale) < 0.05) {
        streamInDisplayScale = inTargetScale
      }
    } else {
      streamOutDisplayScale = outTargetScale
      streamInDisplayScale = inTargetScale
    }

    const outScaleSafe = Math.max(4, streamOutDisplayScale)
    const inScaleSafe = Math.max(4, streamInDisplayScale)
    const outYs = new Array<number>(count)
    const inYs = new Array<number>(count)
    for (let i = 0; i < count; i++) {
      const outRatio = Math.min(1, Math.max(0, outVals[i] / outScaleSafe))
      const inRatio = Math.min(1, Math.max(0, inVals[i] / inScaleSafe))
      outYs[i] = IO_WAVE_PAD_TOP + IO_WAVE_USABLE_H * (1 - outRatio)
      inYs[i] = IO_WAVE_PAD_TOP + IO_WAVE_USABLE_H * (1 - inRatio)
    }

    const outPaths = buildWavePathsFromCoords(xs, outYs)
    const inPaths = buildWavePathsFromCoords(xs, inYs)

    const outAreaEl = detailRoot.querySelector<SVGPathElement>('[data-io-path="out-area"]')
    const outStrokeEl = detailRoot.querySelector<SVGPathElement>('[data-io-path="out-stroke"]')
    const inAreaEl = detailRoot.querySelector<SVGPathElement>('[data-io-path="in-area"]')
    const inStrokeEl = detailRoot.querySelector<SVGPathElement>('[data-io-path="in-stroke"]')

    if (outAreaEl) outAreaEl.setAttribute('d', outPaths.areaPath)
    if (outStrokeEl) outStrokeEl.setAttribute('d', outPaths.strokePath)
    if (inAreaEl) inAreaEl.setAttribute('d', inPaths.areaPath)
    if (inStrokeEl) inStrokeEl.setAttribute('d', inPaths.strokePath)

    setIoText(detailRoot, 'out-max', formatScaleTokPerSec(outTargetScale))
    setIoText(detailRoot, 'out-mid', formatScaleTokPerSec(outTargetScale * 0.5))
    setIoText(detailRoot, 'in-max', formatScaleTokPerSec(inTargetScale))
    setIoText(detailRoot, 'in-mid', formatScaleTokPerSec(inTargetScale * 0.5))
  }

  function stepStreamRaf(nowPerfMs: number): void {
    if (currentTab !== 'live' || !selectedLiveAgentKey || document.hidden || prefersReducedMotion()) {
      stopStreamRaf()
      return
    }
    const dtSec =
      streamLastFramePerfMs > 0
        ? Math.min(0.08, Math.max(0.001, (nowPerfMs - streamLastFramePerfMs) / 1000))
        : 0
    streamLastFramePerfMs = nowPerfMs
    renderStreamWaveFrame(dtSec)
    streamRafId = requestAnimationFrame(stepStreamRaf)
  }

  function syncLiveStreamEngines(): void {
    const shouldRun =
      currentTab === 'live' && Boolean(selectedLiveAgentKey) && !document.hidden
    if (!shouldRun) {
      if (livePollTimer !== null) {
        clearInterval(livePollTimer)
        livePollTimer = null
      }
      stopStreamRaf()
      if (!selectedLiveAgentKey || currentTab !== 'live') {
        resetStreamState()
      }
      return
    }
    if (livePollTimer === null) {
      livePollTimer = setInterval(() => {
        void pollSelectedAgentOnce()
      }, 1000)
    }
    if (prefersReducedMotion()) {
      stopStreamRaf()
      return
    }
    if (streamRafId === null) {
      streamLastFramePerfMs = performance.now()
      streamRafId = requestAnimationFrame(stepStreamRaf)
    }
  }

  function snapStreamSamplesForDiscreteUpdate(): void {
    for (const sample of streamSamples.values()) {
      sample.outCur = sample.outTarget
      sample.inCur = sample.inTarget
    }
    if (streamLatestEndSec > 0) {
      streamPlayheadSec = streamLatestEndSec - 1.05
    }
  }

  function patchLiveDetailDomInPlace(agent: LiveAgentCard, generatedAtMs?: number): boolean {
    const detailRoot = document.getElementById('tp-live-detail-root')
    const monitorEl = detailRoot?.querySelector<HTMLElement>('.tp-io-monitor')
    if (!detailRoot || !monitorEl || monitorEl.dataset.detailSessionKey !== agent.sessionKey) {
      return false
    }

    ingestStreamAgent(agent, generatedAtMs)
    if (prefersReducedMotion()) {
      snapStreamSamplesForDiscreteUpdate()
      renderStreamWaveFrame(0)
    }

    const msg = getMessages(resolveEffectiveLocale())
    const providerModel = `${agent.providerLabel} · ${agent.modelLabel}`
    const projWt = formatProjectWorktreeLabel(agent.projectName, agent.workspaceName)
    const outTotal = Math.max(0, agent.tokens.output + agent.tokens.reasoning)
    const inTotal = Math.max(0, agent.tokens.input + agent.tokens.cacheWrite)
    const cacheTotal = Math.max(0, agent.tokens.cacheRead)

    setIoText(detailRoot, 'out-rate', formatRateTokPerSec(agent.liveOutRate))
    setIoText(detailRoot, 'in-rate', formatRateTokPerSec(agent.liveInRate))
    setIoText(detailRoot, 'state-label', msg.states[agent.state])
    setIoText(detailRoot, 'model', agent.modelLabel)
    setIoText(detailRoot, 'title', agent.title)
    setIoText(detailRoot, 'proj', projWt)
    setIoText(detailRoot, 'avg', formatRateTokPerSec(agent.tps.avgTps))
    setIoText(detailRoot, 'peak', `${agent.tps.peakTps.toFixed(1)}/s`)
    setIoText(detailRoot, 'tok-out', formatTokens(outTotal))
    setIoText(detailRoot, 'tok-in', formatTokens(inTotal))
    setIoText(detailRoot, 'tok-cache', formatTokens(cacheTotal))
    const cacheHit = computeCacheHitPercent(agent.tokens)
    if (cacheHit !== null) {
      setIoText(detailRoot, 'cache-hit', `${msg.cacheShort} ${cacheHit}%`)
      const cacheHitEl = detailRoot.querySelector<HTMLElement>('[data-io-text="cache-hit"]')
      if (cacheHitEl) {
        cacheHitEl.classList.toggle('tp-cache-hit-low', cacheHit < 50)
      }
      const cacheLowTag = detailRoot.querySelector<HTMLElement>('[data-io-cache-low]')
      if (cacheLowTag) {
        if (cacheHit < 50) {
          cacheLowTag.removeAttribute('hidden')
        } else {
          cacheLowTag.setAttribute('hidden', '')
        }
      }
    }
    const costEl = detailRoot.querySelector<HTMLElement>('[data-io-text="cost"]')
    if (costEl) {
      const nextCostText = formatCostDisplay(agent.tokens)
      if (costEl.textContent !== nextCostText) {
        costEl.textContent = nextCostText
      }
      const nextCostTip = getCostDisplayTooltip(agent.tokens, msg)
      if (nextCostTip) {
        if (costEl.getAttribute('title') !== nextCostTip) {
          costEl.setAttribute('title', nextCostTip)
        }
      } else if (costEl.hasAttribute('title')) {
        costEl.removeAttribute('title')
      }
      costEl.classList.toggle('tp-cost-unavailable', Boolean(agent.tokens.costUnavailable))
    }

    const stateWrap = detailRoot.querySelector<HTMLElement>('[data-io-state-wrap]')
    if (stateWrap) {
      const nextCls = `tp-state tp-state-${agent.state}`
      if (stateWrap.className !== nextCls) {
        stateWrap.className = nextCls
      }
    }

    patchLiveDetailBotSlot(detailRoot, agent.botName)
    patchLiveDetailProvenanceSlot(detailRoot, agent, msg)
    patchLiveDetailFocusSlot(detailRoot, agent.terminalId, msg)

    const nextBgSig = bgTasksSignature(agent.backgroundTasks)
    const existingBgSection = monitorEl.querySelector<HTMLElement>('[data-io-bg-tasks]')
    const prevBgSig = existingBgSection?.dataset.bgSig ?? ''
    if (nextBgSig !== prevBgSig) {
      if (existingBgSection) existingBgSection.remove()
      if (nextBgSig) {
        const metaStack = monitorEl.querySelector<HTMLElement>('.tp-io-meta-stack')
        const html = renderDetailBgTasksSectionHtml(agent.backgroundTasks, msg, Date.now())
        if (metaStack && html) {
          metaStack.insertAdjacentHTML('afterend', html)
        }
      }
    }
    syncBgElapsedTimer()

    return true
  }

  function syncActiveBotFilter(): void {
    if (!snapshot) return
    const { squads } = buildActiveRaceSquads(snapshot.live.agents, snapshot.live.subagents ?? [])
    activeBotFilter = resolveEffectiveLiveBotFilter(squads, activeBotFilter)
  }

  function sameSpotlight(a: HoverSpotlight | null, b: HoverSpotlight | null): boolean {
    if (a === b) return true
    if (!a || !b || a.kind !== b.kind) return false
    if (a.kind === 'bot' && b.kind === 'bot') return a.botName === b.botName
    if (a.kind === 'session' && b.kind === 'session') return a.sessionKey === b.sessionKey
    return true
  }

  function matchesSpotlightRunner(el: HTMLElement, spot: HoverSpotlight): boolean {
    if (spot.kind === 'bot') {
      return el.dataset.botKind === 'bot' && el.dataset.bot === spot.botName
    }
    if (spot.kind === 'manual') {
      return el.dataset.botKind === 'manual'
    }
    return el.dataset.raceAgentKey === spot.sessionKey
  }

  function matchesSpotlightCard(el: HTMLElement, spot: HoverSpotlight): boolean {
    if (spot.kind === 'bot') {
      return el.dataset.botKind === 'bot' && el.dataset.bot === spot.botName
    }
    if (spot.kind === 'manual') {
      return el.dataset.botKind === 'manual'
    }
    return el.dataset.liveAgentKey === spot.sessionKey || el.dataset.squadKey === spot.sessionKey
  }

  function resolveSpotlightSourceFromElement(
    el: HTMLElement | null
  ): 'runner' | 'row' | 'bot' | null {
    if (!el || typeof el.closest !== 'function') return null
    if (el.closest('[data-bot-filter-kind]')) return 'bot'
    if (el.closest('[data-race-agent-key]')) return 'runner'
    if (el.closest('[data-live-agent-key]')) return 'row'
    return null
  }

  function updateRaceTipPortal(spot: HoverSpotlight | null): void {
    if (!appRoot) return
    const portal = appRoot.querySelector<HTMLElement>('[data-race-tip-portal]')
    if (!portal) return

    const effectiveSpot = themeMenuOpen ? null : spot
    if (!effectiveSpot || effectiveSpot.kind !== 'session' || currentTab !== 'live' || selectedLiveAgentKey) {
      portal.classList.remove('tp-race-tip-visible', 'tp-race-tip-below', 'tp-race-tip-left', 'tp-race-tip-right')
      portal.setAttribute('aria-hidden', 'true')
      return
    }

    const runners = Array.from(appRoot.querySelectorAll<HTMLElement>('[data-race-agent-key]'))
    const runner = runners.find((el) => el.dataset.raceAgentKey === effectiveSpot.sessionKey) ?? null
    const tipSrc = runner?.querySelector<HTMLElement>('.tp-race-tip-src') ?? null
    if (!runner || !tipSrc) {
      portal.classList.remove('tp-race-tip-visible')
      portal.setAttribute('aria-hidden', 'true')
      return
    }

    portal.innerHTML = tipSrc.innerHTML
    const wrap = appRoot.querySelector<HTMLElement>('[data-race-stage-wrap]')
    const stage = appRoot.querySelector<HTMLElement>('[data-race-stage]')
    const laneIdx = Number(runner.dataset.laneIndex ?? 0)
    const pct = Number(runner.dataset.pct ?? 50)

    portal.classList.remove('tp-race-tip-left', 'tp-race-tip-right', 'tp-race-tip-below')
    if (wrap && typeof wrap.getBoundingClientRect === 'function' && typeof runner.getBoundingClientRect === 'function') {
      const wrapRect = wrap.getBoundingClientRect()
      const btnRect = runner.getBoundingClientRect()
      const stageRect = stage && typeof stage.getBoundingClientRect === 'function' ? stage.getBoundingClientRect() : wrapRect
      if (wrapRect.width > 0 && btnRect.width > 0) {
        // If runner is scrolled completely outside the scrollable stage viewport, keep portal hidden without hijacking scroll
        if (btnRect.bottom < stageRect.top + 2 || btnRect.top > stageRect.bottom - 2) {
          portal.classList.remove('tp-race-tip-visible')
          portal.setAttribute('aria-hidden', 'true')
          return
        }
        const tipWidth = Math.min(240, Math.max(150, portal.offsetWidth || 200))
        const tipHeight = Math.max(44, portal.offsetHeight || 52)
        const centerX = btnRect.left - wrapRect.left + btnRect.width / 2
        const leftPx = Math.max(6, Math.min(wrapRect.width - tipWidth - 6, centerX - tipWidth / 2))
        const placeBelow = laneIdx <= 1 || (btnRect.top - wrapRect.top) < tipHeight + 8
        const topPx = placeBelow
          ? btnRect.bottom - wrapRect.top + 6
          : Math.max(4, btnRect.top - wrapRect.top - tipHeight - 6)
        portal.style.left = `${Math.round(leftPx)}px`
        portal.style.top = `${Math.round(topPx)}px`
        portal.style.right = 'auto'
        portal.style.bottom = 'auto'
        portal.style.transform = 'none'
        portal.classList.toggle('tp-race-tip-below', placeBelow)
      } else {
        portal.classList.toggle('tp-race-tip-left', pct <= 36)
        portal.classList.toggle('tp-race-tip-right', pct >= 64)
        portal.classList.toggle('tp-race-tip-below', laneIdx <= 1)
      }
    } else {
      portal.classList.toggle('tp-race-tip-left', pct <= 36)
      portal.classList.toggle('tp-race-tip-right', pct >= 64)
      portal.classList.toggle('tp-race-tip-below', laneIdx <= 1)
    }

    portal.classList.add('tp-race-tip-visible')
    portal.setAttribute('aria-hidden', 'false')
  }

  let lastNavThumbRect: { x: number; w: number } | null = null
  let lastNavPrimaryKey: string | null = null
  let navThumbRafId: number | null = null
  let glassPointerRafId: number | null = null
  let pendingGlassPointer: { nav: HTMLElement; x: number; y: number } | null = null

  function getPrimaryNavKey(tab: ViewTab): string {
    return isPeriodTab(tab) ? 'stats' : tab
  }

  function cancelGlassFrameCallbacks(): void {
    if (navThumbRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(navThumbRafId)
      navThumbRafId = null
    }
    if (glassPointerRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(glassPointerRafId)
      glassPointerRafId = null
    }
    pendingGlassPointer = null
  }

  function syncLiquidGlassNavThumb(animateIfChanged: boolean): void {
    if (!appRoot || !isLiquidGlassTheme(currentTheme)) return
    const nav = appRoot.querySelector<HTMLElement>('.tp-nav')
    const thumb = appRoot.querySelector<HTMLElement>('[data-tab-thumb]')
    const activeBtn = appRoot.querySelector<HTMLElement>('.tp-nav-btn.active')
    if (!nav || !thumb || !activeBtn) return
    const nextX = activeBtn.offsetLeft
    const nextW = activeBtn.offsetWidth
    if (typeof nextX !== 'number' || typeof nextW !== 'number' || nextW <= 0) return

    const primaryKey = getPrimaryNavKey(currentTab)
    const shouldSlide =
      animateIfChanged &&
      !prefersReducedMotion() &&
      lastNavThumbRect !== null &&
      lastNavPrimaryKey !== null &&
      lastNavPrimaryKey !== primaryKey &&
      typeof requestAnimationFrame === 'function'

    nav.setAttribute('data-thumb-ready', '1')

    if (navThumbRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(navThumbRafId)
      navThumbRafId = null
    }

    if (shouldSlide && lastNavThumbRect) {
      thumb.style.transition = 'none'
      thumb.style.transform = `translateX(${lastNavThumbRect.x}px)`
      thumb.style.width = `${lastNavThumbRect.w}px`
      // Force synchronous style/layout commit so the browser transitions from oldX -> nextX
      void thumb.offsetWidth
      navThumbRafId = requestAnimationFrame(() => {
        navThumbRafId = null
        thumb.style.transition = ''
        thumb.style.transform = `translateX(${nextX}px)`
        thumb.style.width = `${nextW}px`
      })
    } else {
      thumb.style.transition = 'none'
      thumb.style.transform = `translateX(${nextX}px)`
      thumb.style.width = `${nextW}px`
    }

    lastNavThumbRect = { x: nextX, w: nextW }
    lastNavPrimaryKey = primaryKey
  }

  function applySpotlightDom(): void {
    if (!appRoot) return
    const runners = Array.from(appRoot.querySelectorAll<HTMLElement>('[data-race-agent-key]'))
    const cards = Array.from(appRoot.querySelectorAll<HTMLElement>('[data-live-agent-key]'))
    if (themeMenuOpen || !hoveredSpotlight || currentTab !== 'live' || selectedLiveAgentKey) {
      for (const el of runners) {
        el.classList.remove('tp-spotlight-dim', 'tp-spotlight-match', 'tp-spotlight-from-row')
      }
      for (const el of cards) {
        el.classList.remove('tp-spotlight-dim', 'tp-spotlight-match')
      }
      updateRaceTipPortal(null)
      return
    }

    const spot = hoveredSpotlight
    let anyMatch = false
    for (const el of runners) {
      if (matchesSpotlightRunner(el, spot)) {
        anyMatch = true
        break
      }
    }
    if (!anyMatch) {
      for (const el of cards) {
        if (matchesSpotlightCard(el, spot)) {
          anyMatch = true
          break
        }
      }
    }

    if (!anyMatch) {
      hoveredSpotlight = null
      hoveredSpotlightSource = null
      for (const el of runners) {
        el.classList.remove('tp-spotlight-dim', 'tp-spotlight-match', 'tp-spotlight-from-row')
      }
      for (const el of cards) {
        el.classList.remove('tp-spotlight-dim', 'tp-spotlight-match')
      }
      updateRaceTipPortal(null)
      return
    }

    const fromRow = hoveredSpotlightSource === 'row'
    for (const el of runners) {
      const hit = matchesSpotlightRunner(el, spot)
      el.classList.toggle('tp-spotlight-match', hit)
      el.classList.toggle('tp-spotlight-from-row', hit && fromRow)
      el.classList.toggle('tp-spotlight-dim', !hit)
    }
    for (const el of cards) {
      const hit = matchesSpotlightCard(el, spot)
      el.classList.toggle('tp-spotlight-match', hit)
      el.classList.toggle('tp-spotlight-dim', !hit)
    }
    updateRaceTipPortal(spot)
  }

  function resolveSpotlightFromElement(el: HTMLElement | null): HoverSpotlight | null {
    return resolveSpotlightTarget(el, currentTab, selectedLiveAgentKey)
  }

  function renderApp(): void {
    const locale = resolveEffectiveLocale()
    document.documentElement.lang = locale
    syncActiveBotFilter()

    const focusAnchor = captureFocusAnchor(
      appRoot!,
      document.activeElement,
      typeof document.hasFocus === 'function' ? document.hasFocus() : true
    )
    const pinnedTipSessionKey =
      !themeMenuOpen &&
      currentTab === 'live' &&
      !selectedLiveAgentKey &&
      hoveredSpotlight?.kind === 'session'
        ? hoveredSpotlight.sessionKey
        : null

    const activeExpandedAgent =
      currentTab === 'live' && selectedLiveAgentKey
        ? (liveDetailAgent &&
          (liveDetailAgent.sessionKey === selectedLiveAgentKey ||
            liveDetailAgent.id === selectedLiveAgentKey)
            ? liveDetailAgent
            : snapshot
              ? findLiveAgent(snapshot, selectedLiveAgentKey)
              : null)
        : null

    if (activeExpandedAgent) {
      ingestStreamAgent(activeExpandedAgent, snapshot?.generatedAt)
    }

    const renderNowMs = Date.now()
    const activeFinishingList = Array.from(finishingRacers.values())
    const finishingSig = buildFinishingSignature(activeFinishingList, renderNowMs)
    const slotSig = buildSlotSignature(slotBySessionKey)

    const nextRenderSignature = computePanelRenderSignature({
      snap: snapshot,
      tab: currentTab,
      scope: currentScope,
      locale,
      theme: currentTheme,
      themeMenuOpen,
      lastPeriodTab,
      statsBreakdown,
      sourceFilter: currentSourceFilter,
      sessionsScope,
      sessionsSort,
      selectedLiveAgentKey,
      liveDetailAgentKey: activeExpandedAgent?.sessionKey ?? null,
      liveDetailGeneratedAt,
      liveBotFilter: activeBotFilter,
      pinnedTipSessionKey,
      finishingSig,
      slotSig,
      isRefreshing,
      isRefreshingQuotas,
      isSyncingPricing,
      quotasError,
      collapsedGroups,
      themeRevision,
      quotasRevision
    })
    if (nextRenderSignature === lastRenderSignature) {
      return
    }
    lastRenderSignature = nextRenderSignature

    const prevRaceStageScrollTop =
      appRoot!.querySelector<HTMLElement>('[data-race-stage]')?.scrollTop ?? 0

    appRoot!.innerHTML = renderDashboardShellHtml({
      snap: snapshot,
      tab: currentTab,
      scope: currentScope,
      locale,
      theme: currentTheme,
      themeMenuOpen,
      lastPeriodTab,
      statsBreakdown,
      sourceFilter: currentSourceFilter,
      sessionsScope,
      sessionsSort,
      selectedLiveAgentKey,
      liveDetailAgent,
      liveBotFilter: activeBotFilter,
      pinnedTipSessionKey,
      finishingEntries: activeFinishingList,
      slotBySessionKey,
      isRefreshing,
      isRefreshingQuotas,
      isSyncingPricing,
      quotasError,
      collapsedGroups,
      nowMs: renderNowMs
    })

    if (prevRaceStageScrollTop > 0) {
      const nextRaceStage = appRoot!.querySelector<HTMLElement>('[data-race-stage]')
      if (nextRaceStage) {
        nextRaceStage.scrollTop = prevRaceStageScrollTop
      }
    }

    let restoredFocusEl: HTMLElement | null = null
    restoringFocus = true
    try {
      restoredFocusEl = restoreFocusAnchor(appRoot!, focusAnchor)
    } finally {
      restoringFocus = false
    }
    hoveredSpotlight = reconcileSpotlightAfterRender({
      root: appRoot!,
      currentTab,
      selectedLiveAgentKey,
      restoredFocusEl,
      lastPointerPos,
      elementFromPoint:
        typeof document.elementFromPoint === 'function'
          ? (x, y) => document.elementFromPoint(x, y) as HTMLElement | null
          : null
    })

    if (activeExpandedAgent) {
      renderStreamWaveFrame(0)
      syncLiveStreamEngines()
    }
    syncLiquidGlassNavThumb(true)
    applySpotlightDom()
    syncBgElapsedTimer()
  }

  async function pollSelectedAgentOnce(): Promise<void> {
    if (typeof window.orca === 'undefined') return
    if (currentTab !== 'live' || !selectedLiveAgentKey || document.hidden) return
    if (livePollInFlight) return

    const requestedKey = selectedLiveAgentKey
    livePollInFlight = true
    try {
      const res = await window.orca.plugin.request('agent.livePoll', {
        sessionKey: requestedKey
      })
      if (currentTab !== 'live' || selectedLiveAgentKey !== requestedKey) {
        return
      }
      if (dropDisabledLiveDetail()) {
        renderApp()
        return
      }
      if (res?.agent) {
        const genAt = typeof res.generatedAt === 'number' ? res.generatedAt : Date.now()
        if (genAt >= liveDetailGeneratedAt) {
          liveDetailGeneratedAt = genAt
          liveDetailAgent = res.agent
          if (!patchLiveDetailDomInPlace(res.agent, genAt)) {
            renderApp()
          }
        }
      } else if (!liveDetailAgent) {
        // Requested session does not exist anymore; fall back cleanly to Live list
        selectedLiveAgentKey = null
        syncLiveStreamEngines()
        renderApp()
      }
    } catch {
      // Ignore transient poll error during reload
    } finally {
      livePollInFlight = false
    }
  }

  /** Closes an open Live detail whose agent was switched off in the plugin settings. */
  function dropDisabledLiveDetail(): boolean {
    const disabled = snapshot?.disabledAgents
    if (!selectedLiveAgentKey || !disabled || disabled.length === 0) return false
    const key = selectedLiveAgentKey
    const hit =
      (liveDetailAgent !== null && disabled.includes(liveDetailAgent.agent)) ||
      disabled.some((agent) => key.startsWith(`${agent}:`))
    if (!hit) return false
    selectedLiveAgentKey = null
    liveDetailAgent = null
    liveDetailGeneratedAt = 0
    resetStreamState()
    syncLiveStreamEngines()
    return true
  }

  function selectLiveAgent(sessionKey: string | null): void {
    if (selectedLiveAgentKey !== sessionKey) {
      resetStreamState()
    }
    hoveredSpotlight = null
    selectedLiveAgentKey = sessionKey
    if (sessionKey) {
      stopFinishAnimTimer()
      liveDetailAgent = snapshot ? findLiveAgent(snapshot, sessionKey) : null
      liveDetailGeneratedAt = liveDetailAgent && snapshot ? snapshot.generatedAt : 0
    } else {
      liveDetailAgent = null
      liveDetailGeneratedAt = 0
      syncRaceFinishAnimations(snapshot, Date.now())
    }
    syncLiveStreamEngines()
    renderApp()
    if (sessionKey) {
      void pollSelectedAgentOnce()
    }
  }

  async function focusTerminalById(terminalId: string | null | undefined): Promise<void> {
    const id = typeof terminalId === 'string' ? terminalId.trim() : ''
    if (!id || typeof window.orca === 'undefined') return
    try {
      await window.orca.plugin.request('session.focus', { terminalId: id })
    } catch {
      // Chat UI sessions and older Orca hosts may not expose a focusable terminal.
    }
  }

  appRoot.addEventListener(
    'toggle',
    (ev) => {
      const group = (ev.target as HTMLElement | null)?.closest<HTMLDetailsElement>(
        'details[data-collapse-key]'
      )
      const key = group?.dataset.collapseKey
      if (!key || !group) return
      collapsedGroups[key] = !group.open
      try {
        localStorage.setItem('tp.collapsedGroups', JSON.stringify(collapsedGroups))
      } catch {
        // Ignore storage access errors in strict frames
      }
    },
    true
  )

  function focusElementSafe(el: HTMLElement | null): void {
    if (!el || typeof el.focus !== 'function') return
    try {
      el.focus({ preventScroll: true })
    } catch {
      el.focus()
    }
  }

  function focusThemeTrigger(): void {
    const trigger = appRoot!.querySelector<HTMLElement>('[data-theme-trigger]')
    focusElementSafe(trigger)
  }

  function focusThemeOption(target: 'selected' | 'first' | 'last' | PanelTheme): void {
    const options = Array.from(appRoot!.querySelectorAll<HTMLElement>('[data-theme-option]'))
    if (options.length === 0) return
    let el: HTMLElement | null = null
    if (target === 'first') {
      el = options[0]
    } else if (target === 'last') {
      el = options[options.length - 1]
    } else if (target === 'selected') {
      el = options.find((opt) => opt.dataset.themeOption === currentTheme) ?? options[0]
    } else {
      el = options.find((opt) => opt.dataset.themeOption === target) ?? options[0]
    }
    focusElementSafe(el)
  }

  function openThemeMenu(focusTarget: 'selected' | 'first' | 'last' | 'none' = 'none'): void {
    if (!themeMenuOpen) {
      themeMenuOpen = true
      renderApp()
    }
    if (focusTarget !== 'none') {
      focusThemeOption(focusTarget)
    }
  }

  function closeThemeMenu(restoreTriggerFocus = false): void {
    if (!themeMenuOpen) return
    themeMenuOpen = false
    renderApp()
    if (restoreTriggerFocus) {
      focusThemeTrigger()
    }
  }

  function selectPanelTheme(nextTheme: PanelTheme, restoreTriggerFocus = true): void {
    const normalized = normalizePanelTheme(nextTheme)
    userOverrodeTheme = true
    currentTheme = normalized
    themeMenuOpen = false
    lastNavThumbRect = null
    lastNavPrimaryKey = null
    applyPanelThemeToDocument(currentTheme)
    try {
      localStorage.setItem(THEME_STORAGE_KEY, currentTheme)
    } catch {
      // Ignore storage access errors in strict frames
    }
    persistThemeToWorker(currentTheme)
    if (currentTab === 'live' && !selectedLiveAgentKey) {
      syncRaceFinishAnimations(snapshot, Date.now())
    } else if (currentTab === 'live' && selectedLiveAgentKey) {
      syncLiveStreamEngines()
      if (prefersReducedMotion()) {
        snapStreamSamplesForDiscreteUpdate()
        renderStreamWaveFrame(0)
      }
    }
    renderApp()
    const msg = getMessages(resolveEffectiveLocale())
    announceStatus(msg.themeTriggerTooltip(msg.themeOptions[currentTheme].label))
    if (restoreTriggerFocus) {
      focusThemeTrigger()
    }
  }

  appRoot.addEventListener('click', async (ev) => {
    const target = ev.target as HTMLElement | null
    if (!target) return

    const themeOptionBtn = target.closest<HTMLButtonElement>('[data-theme-option]')
    if (themeOptionBtn) {
      if (typeof ev.stopPropagation === 'function') ev.stopPropagation()
      selectPanelTheme(normalizePanelTheme(themeOptionBtn.dataset.themeOption), true)
      return
    }

    const themeTriggerBtn = target.closest<HTMLButtonElement>('[data-theme-trigger]')
    if (themeTriggerBtn) {
      if (typeof ev.stopPropagation === 'function') ev.stopPropagation()
      if (themeMenuOpen) {
        closeThemeMenu(false)
      } else {
        const openedByKeyboard = typeof ev.detail === 'number' && ev.detail === 0
        openThemeMenu(openedByKeyboard ? 'selected' : 'none')
      }
      return
    }

    if (themeMenuOpen && !target.closest('[data-theme-menu-wrap]')) {
      themeMenuOpen = false
      renderApp()
    }

    if (target.closest('[data-live-back]')) {
      selectLiveAgent(null)
      return
    }

    const botChip = target.closest<HTMLButtonElement>('[data-bot-filter-kind]')
    if (botChip && currentTab === 'live') {
      const kind = botChip.dataset.botFilterKind
      if (kind === 'all') {
        activeBotFilter = { kind: 'all' }
      } else if (kind === 'manual') {
        activeBotFilter = activeBotFilter.kind === 'manual' ? { kind: 'all' } : { kind: 'manual' }
      } else if (kind === 'bot') {
        const botName = botChip.dataset.botFilter ?? ''
        activeBotFilter =
          activeBotFilter.kind === 'bot' && activeBotFilter.botName === botName
            ? { kind: 'all' }
            : { kind: 'bot', botName }
      }
      hoveredSpotlight = null
      if (activeBotFilter.kind === 'all') {
        lastPointerPos = null
        blurActiveInApp()
      }
      renderApp()
      return
    }

    const focusTermBtn = target.closest<HTMLButtonElement>('[data-focus-terminal-id]')
    if (focusTermBtn) {
      ev.stopPropagation()
      const terminalId = (focusTermBtn.dataset.focusTerminalId ?? '').trim()
      if (terminalId) {
        void focusTerminalById(terminalId)
      }
      return
    }

    const liveCard = target.closest<HTMLElement>(
      '[data-live-card-trigger], [data-live-agent-key], [data-race-agent-key]'
    )
    if (liveCard && currentTab === 'live') {
      const selectedText =
        typeof window !== 'undefined' && typeof window.getSelection === 'function'
          ? (window.getSelection()?.toString().trim() ?? '')
          : ''
      if (selectedText.length > 0) return
      const key = (
        liveCard.dataset.liveCardTrigger ??
        liveCard.dataset.liveAgentKey ??
        liveCard.dataset.raceAgentKey ??
        ''
      ).trim()
      if (key) {
        selectLiveAgent(key)
      }
      return
    }

    const tabBtn = target.closest<HTMLButtonElement>('[data-tab]')
    if (tabBtn) {
      const nextTab = tabBtn.dataset.tab as ViewTab
      if (TAB_ORDER.includes(nextTab)) {
        if (nextTab === 'live' && currentTab === 'live' && selectedLiveAgentKey) {
          // Clicking the active Live tab while inside an expanded agent returns to Live overview
          selectLiveAgent(null)
          return
        }
        currentTab = nextTab
        if (isPeriodTab(nextTab)) lastPeriodTab = nextTab
        if (currentTab !== 'live') {
          stopFinishAnimTimer()
          selectedLiveAgentKey = null
          liveDetailAgent = null
          hoveredSpotlight = null
        } else {
          syncRaceFinishAnimations(snapshot, Date.now())
        }
        try {
          localStorage.setItem('tp.activeTab', currentTab)
        } catch {
          // Ignore
        }
        syncLiveStreamEngines()
        renderApp()
      }
      return
    }

    const scopeBtn = target.closest<HTMLButtonElement>('[data-scope]')
    if (scopeBtn) {
      const nextScope: ScopeMode = scopeBtn.dataset.scope === 'worktree' ? 'worktree' : 'all'
      currentScope = nextScope
      try {
        localStorage.setItem('tp.scope', currentScope)
      } catch {
        // Ignore
      }
      renderApp()
      return
    }

    const sessionsScopeBtn = target.closest<HTMLButtonElement>('[data-sessions-scope]')
    if (sessionsScopeBtn) {
      const nextSessionsScope: ScopeMode =
        sessionsScopeBtn.dataset.sessionsScope === 'all' ? 'all' : 'worktree'
      sessionsScope = nextSessionsScope
      try {
        localStorage.setItem('tp.sessionsScope', sessionsScope)
      } catch {
        // Ignore
      }
      renderApp()
      return
    }

    const sessionsSortBtn = target.closest<HTMLButtonElement>('[data-sessions-sort]')
    if (sessionsSortBtn) {
      const nextSessionsSort: SessionsSortMode =
        sessionsSortBtn.dataset.sessionsSort === 'cost' ? 'cost' : 'newest'
      sessionsSort = nextSessionsSort
      try {
        localStorage.setItem('tp.sessionsSort', sessionsSort)
      } catch {
        // Ignore
      }
      renderApp()
      return
    }

    const sourceFilterBtn = target.closest<HTMLButtonElement>('[data-source-filter]')
    if (sourceFilterBtn) {
      const nextSource = sourceFilterBtn.dataset.sourceFilter
      if (nextSource === 'all' || nextSource === 'orca' || nextSource === 'external') {
        currentSourceFilter = nextSource
        try {
          localStorage.setItem('tp.sourceFilter', currentSourceFilter)
        } catch {
          // Ignore
        }
        renderApp()
      }
      return
    }

    const breakdownBtn = target.closest<HTMLButtonElement>('[data-breakdown]')
    if (breakdownBtn) {
      const nextMode = breakdownBtn.dataset.breakdown
      if (
        nextMode === 'agent' ||
        nextMode === 'model' ||
        nextMode === 'project' ||
        nextMode === 'bot'
      ) {
        statsBreakdown = nextMode
        try {
          localStorage.setItem('tp.statsBreakdown', statsBreakdown)
        } catch {
          // Ignore
        }
        renderApp()
      }
      return
    }

    if (target.closest('[data-quotas-refresh]')) {
      if (isRefreshingQuotas || typeof window.orca === 'undefined') return
      isRefreshingQuotas = true
      quotasError = null
      renderApp()
      try {
        const freshQuotas = await window.orca.plugin.request('quotas.refresh', {})
        if (snapshot) {
          snapshot = { ...snapshot, quotas: freshQuotas }
          quotasRevision++
        } else {
          const nextSnap = await window.orca.plugin.request('dashboard.get', {
            forceScan: false,
            locale: resolveEffectiveLocale()
          })
          acceptSnapshot(nextSnap)
          snapshot = { ...(snapshot ?? nextSnap), quotas: freshQuotas }
          quotasRevision++
        }
      } catch (err) {
        quotasError = err instanceof Error ? err.message : String(err)
        console.error('Failed to refresh quotas:', err)
      } finally {
        isRefreshingQuotas = false
        renderApp()
      }
      return
    }

    if (target.closest('#btn-refresh')) {
      if (isRefreshing || typeof window.orca === 'undefined') return
      isRefreshing = true
      const refreshingQuotasToo = currentTab === 'quotas'
      if (refreshingQuotasToo) {
        isRefreshingQuotas = true
        quotasError = null
      }
      renderApp()
      try {
        if (refreshingQuotasToo) {
          const [snapRes, quotasRes] = await Promise.allSettled([
            window.orca.plugin.request('dashboard.get', {
              forceScan: true,
              locale: resolveEffectiveLocale()
            }),
            window.orca.plugin.request('quotas.refresh', {})
          ])
          if (snapRes.status === 'fulfilled') {
            acceptSnapshot(snapRes.value)
          }
          if (quotasRes.status === 'fulfilled') {
            if (snapshot) {
              snapshot = { ...snapshot, quotas: quotasRes.value }
              quotasRevision++
            }
          } else {
            quotasError =
              quotasRes.reason instanceof Error
                ? quotasRes.reason.message
                : String(quotasRes.reason)
            console.error('Failed to refresh quotas:', quotasRes.reason)
          }
          if (snapRes.status === 'rejected') {
            console.error('Failed to refresh dashboard:', snapRes.reason)
          }
        } else {
          const nextSnap = await window.orca.plugin.request('dashboard.get', {
            forceScan: true,
            locale: resolveEffectiveLocale()
          })
          if (acceptSnapshot(nextSnap) && selectedLiveAgentKey && snapshot) {
            const hit = findLiveAgent(snapshot, selectedLiveAgentKey)
            if (hit) liveDetailAgent = hit
          }
        }
      } catch (err) {
        console.error('Failed to refresh dashboard:', err)
      } finally {
        isRefreshing = false
        if (refreshingQuotasToo) {
          isRefreshingQuotas = false
        }
        renderApp()
      }
      return
    }

    if (target.closest('#btn-sync-pricing')) {
      if (isSyncingPricing) return
      isSyncingPricing = true
      renderApp()
      try {
        await window.orca.plugin.request('pricing.refresh', {})
        const nextSnap = await window.orca.plugin.request('dashboard.get', {
          forceScan: false,
          locale: resolveEffectiveLocale()
        })
        acceptSnapshot(nextSnap)
      } catch (err) {
        console.error('Failed to sync live pricing:', err)
      } finally {
        isSyncingPricing = false
        renderApp()
      }
    }
  })

  appRoot.addEventListener('pointermove', (ev) => {
    lastPointerPos = { x: ev.clientX, y: ev.clientY }
  })

  appRoot.addEventListener('mousemove', (ev) => {
    lastPointerPos = { x: ev.clientX, y: ev.clientY }
  })

  appRoot.addEventListener('mouseover', (ev) => {
    const target = ev.target as HTMLElement | null
    const next = resolveSpotlightFromElement(target)
    const nextSource = next ? resolveSpotlightSourceFromElement(target) : null
    if (!sameSpotlight(hoveredSpotlight, next) || hoveredSpotlightSource !== nextSource) {
      hoveredSpotlight = next
      hoveredSpotlightSource = nextSource
      applySpotlightDom()
    }
  })

  appRoot.addEventListener('mouseout', (ev) => {
    const related = ev.relatedTarget as HTMLElement | null
    const next = resolveSpotlightFromElement(related)
    const nextSource = next ? resolveSpotlightSourceFromElement(related) : null
    if (!sameSpotlight(hoveredSpotlight, next) || hoveredSpotlightSource !== nextSource) {
      hoveredSpotlight = next
      hoveredSpotlightSource = nextSource
      applySpotlightDom()
    }
  })

  appRoot.addEventListener('pointerleave', () => {
    lastPointerPos = null
    if (hoveredSpotlight !== null) {
      hoveredSpotlight = null
      hoveredSpotlightSource = null
      applySpotlightDom()
    }
  })

  appRoot.addEventListener('mouseleave', () => {
    lastPointerPos = null
    if (hoveredSpotlight !== null) {
      hoveredSpotlight = null
      hoveredSpotlightSource = null
      applySpotlightDom()
    }
  })

  appRoot.addEventListener('focusin', (ev) => {
    if (restoringFocus) return
    const target = ev.target as HTMLElement | null
    const next = resolveSpotlightFromElement(target)
    const nextSource = next ? resolveSpotlightSourceFromElement(target) : null
    if (!sameSpotlight(hoveredSpotlight, next) || hoveredSpotlightSource !== nextSource) {
      hoveredSpotlight = next
      hoveredSpotlightSource = nextSource
      applySpotlightDom()
    }
  })

  appRoot.addEventListener('focusout', (ev) => {
    if (restoringFocus) return
    const related = ev.relatedTarget as HTMLElement | null
    const next = resolveSpotlightFromElement(related)
    const nextSource = next ? resolveSpotlightSourceFromElement(related) : null
    if (!sameSpotlight(hoveredSpotlight, next) || hoveredSpotlightSource !== nextSource) {
      hoveredSpotlight = next
      hoveredSpotlightSource = nextSource
      applySpotlightDom()
    }
  })

  appRoot.addEventListener(
    'scroll',
    (ev) => {
      const target = ev.target as HTMLElement | null
      if (target && typeof target.matches === 'function' && target.matches('[data-race-stage]')) {
        if (!themeMenuOpen && hoveredSpotlight?.kind === 'session') {
          updateRaceTipPortal(hoveredSpotlight)
        } else if (themeMenuOpen) {
          updateRaceTipPortal(null)
        }
      }
    },
    true
  )

  const blurActiveInApp = (): void => {
    const active = document.activeElement as HTMLElement | null
    if (active && appRoot.contains(active) && typeof active.blur === 'function') {
      active.blur()
    }
  }

  const handleDocumentKeydown = (ev: KeyboardEvent): void => {
    const action = resolveLiveEscapeAction({
      key: ev.key,
      currentTab,
      selectedLiveAgentKey,
      activeBotFilter,
      hoveredSpotlight,
      themeMenuOpen
    })
    if (action === 'close-theme-menu') {
      if (typeof ev.preventDefault === 'function') ev.preventDefault()
      closeThemeMenu(true)
      return
    }
    if (action === 'close-detail') {
      ev.preventDefault()
      selectLiveAgent(null)
    } else if (action === 'reset-filter') {
      ev.preventDefault()
      activeBotFilter = { kind: 'all' }
      hoveredSpotlight = null
      lastPointerPos = null
      blurActiveInApp()
      renderApp()
    } else if (action === 'clear-spotlight') {
      ev.preventDefault()
      hoveredSpotlight = null
      lastPointerPos = null
      blurActiveInApp()
      applySpotlightDom()
    }
  }

  if (activeDocumentKeydownHandler) {
    document.removeEventListener('keydown', activeDocumentKeydownHandler)
  }
  activeDocumentKeydownHandler = handleDocumentKeydown
  document.addEventListener('keydown', handleDocumentKeydown)

  const handleDocumentClick = (ev: MouseEvent): void => {
    if (!themeMenuOpen) return
    const target = ev.target as HTMLElement | null
    if (target && typeof target.closest === 'function' && target.closest('[data-theme-menu-wrap]')) {
      return
    }
    closeThemeMenu(false)
  }

  if (activeDocumentClickHandler && typeof document.removeEventListener === 'function') {
    document.removeEventListener('click', activeDocumentClickHandler)
  }
  activeDocumentClickHandler = handleDocumentClick
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('click', handleDocumentClick)
  }

  const handleWindowBlur = (): void => {
    lastPointerPos = null
    if (themeMenuOpen) {
      closeThemeMenu(false)
    }
    if (hoveredSpotlight !== null) {
      hoveredSpotlight = null
      applySpotlightDom()
    }
  }

  if (activeWindowBlurHandler && typeof window.removeEventListener === 'function') {
    window.removeEventListener('blur', activeWindowBlurHandler)
  }
  activeWindowBlurHandler = handleWindowBlur
  window.addEventListener('blur', handleWindowBlur)

  appRoot.addEventListener('keydown', (ev) => {
    const target = ev.target as HTMLElement | null
    if (!target || typeof target.closest !== 'function') return

    const themeTrigger = target.closest<HTMLElement>('[data-theme-trigger]')
    if (themeTrigger) {
      if (ev.key === 'ArrowDown') {
        if (typeof ev.preventDefault === 'function') ev.preventDefault()
        openThemeMenu('selected')
        return
      }
      if (ev.key === 'ArrowUp') {
        if (typeof ev.preventDefault === 'function') ev.preventDefault()
        openThemeMenu('last')
        return
      }
      if (ev.key === 'Enter' || ev.key === ' ') {
        if (typeof ev.preventDefault === 'function') ev.preventDefault()
        if (themeMenuOpen) {
          closeThemeMenu(true)
        } else {
          openThemeMenu('selected')
        }
        return
      }
    }

    const themeOption = target.closest<HTMLElement>('[data-theme-option]')
    if (themeOption) {
      const options = Array.from(appRoot.querySelectorAll<HTMLElement>('[data-theme-option]'))
      const curIdx = options.findIndex(
        (opt) => opt === themeOption || opt.dataset.themeOption === themeOption.dataset.themeOption
      )
      if (ev.key === 'ArrowDown') {
        if (typeof ev.preventDefault === 'function') ev.preventDefault()
        if (options.length > 0) {
          const nextIdx = curIdx >= 0 ? (curIdx + 1) % options.length : 0
          focusElementSafe(options[nextIdx])
        }
        return
      }
      if (ev.key === 'ArrowUp') {
        if (typeof ev.preventDefault === 'function') ev.preventDefault()
        if (options.length > 0) {
          const nextIdx = curIdx >= 0 ? (curIdx - 1 + options.length) % options.length : options.length - 1
          focusElementSafe(options[nextIdx])
        }
        return
      }
      if (ev.key === 'Home') {
        if (typeof ev.preventDefault === 'function') ev.preventDefault()
        if (options.length > 0) focusElementSafe(options[0])
        return
      }
      if (ev.key === 'End') {
        if (typeof ev.preventDefault === 'function') ev.preventDefault()
        if (options.length > 0) focusElementSafe(options[options.length - 1])
        return
      }
      if (ev.key === 'Enter' || ev.key === ' ') {
        if (typeof ev.preventDefault === 'function') ev.preventDefault()
        selectPanelTheme(normalizePanelTheme(themeOption.dataset.themeOption), true)
        return
      }
      if (ev.key === 'Tab') {
        closeThemeMenu(false)
        return
      }
    }

    const navTab = target.closest<HTMLElement>('[data-nav-tab]')
    if (navTab) {
      const navButtons = Array.from(appRoot.querySelectorAll<HTMLElement>('[data-nav-tab]'))
      const primaryOrder: ViewTab[] = ['live', 'sessions', lastPeriodTab, 'quotas']
      const activePrimaryIdx = primaryOrder.findIndex((t) =>
        isPeriodTab(t) ? isPeriodTab(currentTab) : t === currentTab
      )
      const curIdx = navButtons.length > 0
        ? navButtons.findIndex((btn) => btn === navTab || btn.dataset.tab === navTab.dataset.tab)
        : activePrimaryIdx
      const count = navButtons.length > 0 ? navButtons.length : primaryOrder.length
      let nextIdx = -1
      if (ev.key === 'ArrowRight') {
        nextIdx = curIdx >= 0 ? (curIdx + 1) % count : 0
      } else if (ev.key === 'ArrowLeft') {
        nextIdx = curIdx >= 0 ? (curIdx - 1 + count) % count : count - 1
      } else if (ev.key === 'Home') {
        nextIdx = 0
      } else if (ev.key === 'End') {
        nextIdx = count - 1
      }
      if (nextIdx >= 0) {
        if (typeof ev.preventDefault === 'function') ev.preventDefault()
        const targetTab = (
          navButtons[nextIdx]?.dataset.tab ?? primaryOrder[nextIdx]
        ) as ViewTab
        if (TAB_ORDER.includes(targetTab)) {
          currentTab = targetTab
          if (isPeriodTab(targetTab)) lastPeriodTab = targetTab
          if (currentTab !== 'live') {
            stopFinishAnimTimer()
            selectedLiveAgentKey = null
            liveDetailAgent = null
            hoveredSpotlight = null
          } else {
            syncRaceFinishAnimations(snapshot, Date.now())
          }
          try {
            localStorage.setItem('tp.activeTab', currentTab)
          } catch {
            // Ignore
          }
          syncLiveStreamEngines()
          renderApp()
          const msg = getMessages(resolveEffectiveLocale())
          announceStatus(msg.tabs[currentTab])
          const nextNavBtns = Array.from(appRoot.querySelectorAll<HTMLElement>('[data-nav-tab]'))
          const focusTarget =
            nextNavBtns.find((btn) => btn.dataset.tab === currentTab) ??
            nextNavBtns[nextIdx] ??
            null
          focusElementSafe(focusTarget)
        }
        return
      }
    }

    if (ev.key === 'Enter' || ev.key === ' ') {
      if (target.closest('button, [data-focus-terminal-id]')) return
      const liveCard = target.closest<HTMLElement>('[data-live-agent-key], [data-race-agent-key]')
      if (liveCard && currentTab === 'live') {
        ev.preventDefault()
        const key = (liveCard.dataset.liveAgentKey ?? liveCard.dataset.raceAgentKey ?? '').trim()
        if (key) selectLiveAgent(key)
      }
    }
  })

  document.addEventListener('visibilitychange', () => {
    syncLiveStreamEngines()
    syncBgElapsedTimer()
    if (document.hidden) {
      stopFinishAnimTimer()
      finishingRacers = new Map()
    } else {
      syncRaceFinishAnimations(snapshot, Date.now())
      tickBgElapsedTimers()
      if (currentTab === 'live' && selectedLiveAgentKey) {
        void pollSelectedAgentOnce()
      }
      renderApp()
    }
  })

  appRoot.addEventListener('pointermove', (ev) => {
    if (!isLiquidGlassTheme(currentTheme) || prefersReducedMotion()) return
    const target = ev.target as HTMLElement | null
    if (!target || typeof target.closest !== 'function') return
    const navWrap = target.closest<HTMLElement>('[data-glass-nav]')
    if (!navWrap || typeof navWrap.getBoundingClientRect !== 'function') return
    const rect = navWrap.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return
    pendingGlassPointer = {
      nav: navWrap,
      x: Math.max(0, Math.min(rect.width, ev.clientX - rect.left)),
      y: Math.max(0, Math.min(rect.height, ev.clientY - rect.top))
    }
    if (glassPointerRafId === null && typeof requestAnimationFrame === 'function') {
      glassPointerRafId = requestAnimationFrame(() => {
        glassPointerRafId = null
        const p = pendingGlassPointer
        pendingGlassPointer = null
        if (!p || !isLiquidGlassTheme(currentTheme) || prefersReducedMotion()) return
        p.nav.style.setProperty('--mx', `${p.x.toFixed(1)}px`)
        p.nav.style.setProperty('--my', `${p.y.toFixed(1)}px`)
      })
    }
  })

  const handleWindowResize = (): void => {
    syncLiquidGlassNavThumb(false)
  }
  if (activeWindowResizeHandler && typeof window.removeEventListener === 'function') {
    window.removeEventListener('resize', activeWindowResizeHandler)
  }
  activeWindowResizeHandler = handleWindowResize
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('resize', handleWindowResize)
  }

  window.addEventListener('pagehide', () => {
    stopFinishAnimTimer()
    stopStatusAnnounceTimer()
    cancelGlassFrameCallbacks()
    if (livePollTimer !== null) {
      clearInterval(livePollTimer)
      livePollTimer = null
    }
    stopBgElapsedTimer()
    if (localeSyncTimer !== null) {
      clearInterval(localeSyncTimer)
      localeSyncTimer = null
    }
    if (activeDocumentKeydownHandler === handleDocumentKeydown) {
      document.removeEventListener('keydown', handleDocumentKeydown)
      activeDocumentKeydownHandler = null
    }
    if (activeDocumentClickHandler === handleDocumentClick) {
      if (typeof document.removeEventListener === 'function') {
        document.removeEventListener('click', handleDocumentClick)
      }
      activeDocumentClickHandler = null
    }
    if (activeWindowBlurHandler === handleWindowBlur) {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('blur', handleWindowBlur)
      }
      activeWindowBlurHandler = null
    }
    if (activeWindowResizeHandler === handleWindowResize) {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('resize', handleWindowResize)
      }
      activeWindowResizeHandler = null
    }
    stopStreamRaf()
  })

  renderApp()

  if (typeof window.orca !== 'undefined') {
    let lastOrcaLocale = resolveEffectiveLocale()

    localeSyncTimer = setInterval(() => {
      const nextLocale = resolveEffectiveLocale()
      if (nextLocale === lastOrcaLocale) return
      lastOrcaLocale = nextLocale
      overrideLocale = null
      renderApp()
      if (localeSyncInFlight) return

      localeSyncInFlight = true
      void window.orca.plugin
        .request('dashboard.get', { forceScan: false, locale: nextLocale })
        .then((nextSnap) => {
          if (!acceptSnapshot(nextSnap)) return
          renderApp()
        })
        .catch(() => {
          // Ignore transient locale sync errors; the panel already uses the new locale.
        })
        .finally(() => {
          localeSyncInFlight = false
        })
    }, 1000)

    window.orca.on('theme', () => {
      themeRevision++
      renderApp()
    })

    window.orca.plugin.on('dashboard.updated', (nextSnap) => {
      if (!acceptSnapshot(nextSnap)) return
      if (dropDisabledLiveDetail()) {
        renderApp()
        return
      }
      if (nextSnap.quotas && nextSnap.quotas.source !== 'error' && !nextSnap.quotas.lastError) {
        quotasError = null
      }
      if (currentTab === 'live' && selectedLiveAgentKey) {
        // Keep header emblem synced without tearing down the 60fps SVG stream
        const emblem = document.querySelector('.tp-brand-emblem')
        const anyWorking = nextSnap.live.agents.some((a) => a.state === 'working')
        if (emblem) {
          emblem.classList.toggle('tp-brand-live', anyWorking)
        }
        if (nextSnap.generatedAt >= liveDetailGeneratedAt) {
          const updatedAgent = findLiveAgent(nextSnap, selectedLiveAgentKey)
          if (updatedAgent) {
            liveDetailGeneratedAt = nextSnap.generatedAt
            liveDetailAgent = updatedAgent
          }
          if (liveDetailAgent && patchLiveDetailDomInPlace(liveDetailAgent, nextSnap.generatedAt)) {
            return
          }
        } else if (document.getElementById('tp-live-detail-root')) {
          return
        }
      }
      renderApp()
    })

    window.orca.plugin.on('view.changed', (nextView) => {
      const prevKey = selectedLiveAgentKey
      if (nextView.tab && TAB_ORDER.includes(nextView.tab)) {
        currentTab = nextView.tab
      }
      if (nextView.scope === 'all' || nextView.scope === 'worktree') {
        currentScope = nextView.scope
      }
      if (typeof nextView.locale === 'string' && nextView.locale.trim()) {
        overrideLocale = nextView.locale.trim()
      } else if (nextView.locale === null) {
        overrideLocale = null
      }
      if ('liveAgentKey' in nextView) {
        selectedLiveAgentKey = nextView.liveAgentKey ?? null
        if (selectedLiveAgentKey && snapshot) {
          liveDetailAgent = findLiveAgent(snapshot, selectedLiveAgentKey) ?? liveDetailAgent
        } else if (!selectedLiveAgentKey) {
          liveDetailAgent = null
        }
      } else if (currentTab !== 'live') {
        selectedLiveAgentKey = null
        liveDetailAgent = null
      }
      if (currentTab !== 'live' || selectedLiveAgentKey !== null) {
        stopFinishAnimTimer()
        hoveredSpotlight = null
        lastPointerPos = null
      } else {
        syncRaceFinishAnimations(snapshot, Date.now())
      }
      dropDisabledLiveDetail()
      if (prevKey !== selectedLiveAgentKey) {
        resetStreamState()
      }
      syncLiveStreamEngines()
      renderApp()
      if (currentTab === 'live' && selectedLiveAgentKey) {
        void pollSelectedAgentOnce()
      }
    })

    void window.orca.plugin
      .request('dashboard.get', {
        forceScan: false,
        locale: resolveEffectiveLocale()
      })
      .then((snap) => {
        if (!acceptSnapshot(snap)) return
        if (selectedLiveAgentKey) {
          liveDetailAgent = findLiveAgent(snap, selectedLiveAgentKey) ?? liveDetailAgent
          dropDisabledLiveDetail()
        }
        renderApp()
      })
      .catch((err) => {
        console.error('Initial dashboard.get failed:', err)
      })
  }
}

initBrowserPanel()
