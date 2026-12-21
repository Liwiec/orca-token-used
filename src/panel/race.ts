import type { AgentKind, LiveAgentCard } from '../protocol'
import type { UiMessages } from './i18n'

export type MascotSpecies =
  | 'shiba'
  | 'cat'
  | 'penguin'
  | 'frog'
  | 'bunny'
  | 'bear'
  | 'fox'
  | 'duck'

export type MascotAccessory = 'none' | 'headband' | 'goggles' | 'leaf' | 'bow' | 'headphones'

export interface MascotPalette {
  id: string
  slotIndex: number
  main: string
  fg: string
  dark: string
  light: string
  tint: string
}

export interface SessionMascot {
  species: MascotSpecies
  palette: MascotPalette
  accessory: MascotAccessory
  signature: string
  slot?: number
}

export const SLOT_PALETTE_COUNT = 8

export const MASCOT_SPECIES: readonly MascotSpecies[] = [
  'shiba',
  'cat',
  'penguin',
  'frog',
  'bunny',
  'bear',
  'fox',
  'duck'
]

/**
 * 8 WCAG-verified slot palettes backed by theme-aware CSS variables (`--tp-car-1..8` and
 * `--tp-car-1-fg..8-fg`) across Orca Light, Orca Dark, Terminal, and High-Contrast 3A.
 */
export const MASCOT_PALETTES: readonly MascotPalette[] = [
  { id: 'slot-1', slotIndex: 1, main: 'var(--tp-car-1)', fg: 'var(--tp-car-1-fg)', dark: 'var(--tp-car-1)', light: 'var(--tp-car-1)', tint: 'color-mix(in srgb, var(--tp-car-1) 12%, transparent)' },
  { id: 'slot-2', slotIndex: 2, main: 'var(--tp-car-2)', fg: 'var(--tp-car-2-fg)', dark: 'var(--tp-car-2)', light: 'var(--tp-car-2)', tint: 'color-mix(in srgb, var(--tp-car-2) 12%, transparent)' },
  { id: 'slot-3', slotIndex: 3, main: 'var(--tp-car-3)', fg: 'var(--tp-car-3-fg)', dark: 'var(--tp-car-3)', light: 'var(--tp-car-3)', tint: 'color-mix(in srgb, var(--tp-car-3) 12%, transparent)' },
  { id: 'slot-4', slotIndex: 4, main: 'var(--tp-car-4)', fg: 'var(--tp-car-4-fg)', dark: 'var(--tp-car-4)', light: 'var(--tp-car-4)', tint: 'color-mix(in srgb, var(--tp-car-4) 12%, transparent)' },
  { id: 'slot-5', slotIndex: 5, main: 'var(--tp-car-5)', fg: 'var(--tp-car-5-fg)', dark: 'var(--tp-car-5)', light: 'var(--tp-car-5)', tint: 'color-mix(in srgb, var(--tp-car-5) 12%, transparent)' },
  { id: 'slot-6', slotIndex: 6, main: 'var(--tp-car-6)', fg: 'var(--tp-car-6-fg)', dark: 'var(--tp-car-6)', light: 'var(--tp-car-6)', tint: 'color-mix(in srgb, var(--tp-car-6) 12%, transparent)' },
  { id: 'slot-7', slotIndex: 7, main: 'var(--tp-car-7)', fg: 'var(--tp-car-7-fg)', dark: 'var(--tp-car-7)', light: 'var(--tp-car-7)', tint: 'color-mix(in srgb, var(--tp-car-7) 12%, transparent)' },
  { id: 'slot-8', slotIndex: 8, main: 'var(--tp-car-8)', fg: 'var(--tp-car-8-fg)', dark: 'var(--tp-car-8)', light: 'var(--tp-car-8)', tint: 'color-mix(in srgb, var(--tp-car-8) 12%, transparent)' }
]

export const MASCOT_ACCESSORIES: readonly MascotAccessory[] = [
  'none',
  'headband',
  'goggles',
  'leaf',
  'bow',
  'headphones'
]

export const BOT_TONE_COUNT = 6

export function slotColorIndex(slot: number): number {
  const safe = Number.isFinite(slot) && slot >= 1 ? Math.floor(slot) : 1
  return ((safe - 1) % SLOT_PALETTE_COUNT) + 1
}

export function isOverflowSlot(slot: number): boolean {
  return Number.isFinite(slot) && Math.floor(slot) > SLOT_PALETTE_COUNT
}

export function getSlotPalette(slot: number): MascotPalette {
  return MASCOT_PALETTES[slotColorIndex(slot) - 1]
}

export function formatWingmanSubLabel(leadSlot: number, childIndex: number): string {
  const idx = Math.max(0, Math.floor(childIndex))
  const letter = String.fromCharCode(97 + (idx % 26))
  const suffix = idx < 26 ? letter : `${letter}${Math.floor(idx / 26)}`
  return `${leadSlot}·${suffix}`
}

/**
 * Sticky Slot Pool allocator:
 * 1. Existing active or finishing sessionKeys keep their exact slot (never jumps on 1s TPS re-ranks).
 * 2. New active sessionKeys receive the smallest unused positive integer (1..8 guaranteed zero collision).
 * 3. Slots >= 9 increment monotonically (`9, 10...`) and cycle palette `(slot - 1) % 8 + 1` with overflow styling.
 * 4. Finishing racers hold their original slot until fully faded out; only then is the slot recycled.
 */
export function reconcileRaceSlots(
  prevSlots: ReadonlyMap<string, number>,
  activeLeadKeys: readonly string[],
  finishingLeadKeys: Iterable<string> = []
): Map<string, number> {
  const finishingSet = new Set<string>(finishingLeadKeys)
  const retainedSet = new Set<string>(activeLeadKeys)
  for (const key of finishingSet) retainedSet.add(key)

  const nextSlots = new Map<string, number>()
  const usedSlots = new Set<number>()

  for (const [key, rawSlot] of prevSlots.entries()) {
    if (!retainedSet.has(key)) continue
    const slot = Math.floor(rawSlot)
    if (!Number.isFinite(slot) || slot < 1 || usedSlots.has(slot)) continue
    nextSlots.set(key, slot)
    usedSlots.add(slot)
  }

  const allocateSmallest = (): number => {
    let candidate = 1
    while (usedSlots.has(candidate)) candidate++
    usedSlots.add(candidate)
    return candidate
  }

  for (const key of activeLeadKeys) {
    if (!key || nextSlots.has(key)) continue
    nextSlots.set(key, allocateSmallest())
  }

  for (const key of finishingSet) {
    if (!key || nextSlots.has(key)) continue
    nextSlots.set(key, allocateSmallest())
  }

  return nextSlots
}

export function buildSlotSignature(slots: ReadonlyMap<string, number>): string {
  if (slots.size === 0) return ''
  return Array.from(slots.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join(',')
}

function hashString(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function normalizeBotName(botName: string | null | undefined): string | null {
  if (typeof botName !== 'string') return null
  const trimmed = botName.trim()
  return trimmed ? trimmed : null
}

export function getBotToneIndex(botName: string): number {
  return hashString(botName.trim()) % BOT_TONE_COUNT
}

function escapeRaceHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function renderBotPillHtml(botName: string | null | undefined, extraClass = ''): string {
  const clean = normalizeBotName(botName)
  if (!clean) return ''
  const tone = getBotToneIndex(clean)
  const cls = extraClass
    ? `tp-bot-pill tp-bot-tone-${tone} ${extraClass}`
    : `tp-bot-pill tp-bot-tone-${tone}`
  return `<span class="${cls}" title="${escapeRaceHtml(clean)}"><i class="tp-bot-dot" aria-hidden="true"></i><span class="tp-bot-name">${escapeRaceHtml(clean)}</span></span>`
}

const RACE_FLAG_ICON_SVG =
  '<svg class="tp-race-chrome-ico tp-race-flag-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2.5v11"/><path d="M3 3h9.5l-1.8 3.25L12.5 9.5H3"/></svg>'

const RACE_CROWN_ICON_SVG =
  '<svg class="tp-race-chrome-ico tp-race-crown-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 11.5L3.8 5l3 2.6L8 4l1.2 3.6 3-2.6 1.3 6.5H2.5z"/><path d="M3 13.5h10"/></svg>'

const RACE_RUNNER_CROWN_SVG =
  '<svg class="tp-race-crown-svg" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M2.2 11.6L3.4 5l3.1 2.7L8 3.8l1.5 3.9L12.6 5l1.2 6.6H2.2zM2.8 13h10.4a.7.7 0 0 1 0 1.4H2.8a.7.7 0 0 1 0-1.4z"/></svg>'

const RACE_THINKING_ICON_SVG =
  '<svg class="tp-race-chrome-ico tp-race-think-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="4.2" cy="8" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none"/><circle cx="11.8" cy="8" r="1.2" fill="currentColor" stroke="none"/></svg>'

const RACE_WAITING_ICON_SVG =
  '<svg class="tp-race-chrome-ico tp-race-wait-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M6.4 6v4"/><path d="M9.6 6v4"/></svg>'

const RACE_DONE_CHECK_SVG =
  '<svg class="tp-race-chrome-ico tp-race-done-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3.2 8.4 6.6 11.8 12.8 4.4"/></svg>'

const BADGE_PAUSE_ICON_SVG =
  '<svg class="tp-badge-ico tp-badge-pause-ico" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><rect x="2" y="1.5" width="2" height="7" rx="0.5"/><rect x="6" y="1.5" width="2" height="7" rx="0.5"/></svg>'

export type RaceVisualState = 'working' | 'thinking' | 'waiting' | 'blocked'

export function resolveRaceVisualState(sq: RaceSquad): RaceVisualState {
  const isWorking =
    sq.lead.state === 'working' || sq.subagents.some((c) => c.state === 'working')
  if (sq.totalRate > 0) return 'working'
  if (isWorking) return 'thinking'
  if (sq.lead.state === 'blocked') return 'blocked'
  return 'waiting'
}

export interface CarBadgeRenderOptions {
  slot: number
  variant: 'track' | 'list' | 'leader' | 'tip' | 'wing' | 'done'
  state?: RaceVisualState
  isFinishing?: boolean
  wingLabel?: string
  msg?: UiMessages
}

export function renderCarBadgeHtml(opts: CarBadgeRenderOptions): string {
  if (opts.variant === 'done') {
    return `<span class="tp-car-badge tp-car-badge-list tp-car-badge-done" aria-hidden="true">✓</span>`
  }

  const colorIdx = slotColorIndex(opts.slot)
  const overflow = isOverflowSlot(opts.slot)
  const style = `--tp-slot-color:var(--tp-car-${colorIdx});--tp-slot-fg:var(--tp-car-${colorIdx}-fg)`

  if (opts.variant === 'wing') {
    const label = opts.wingLabel ?? `${opts.slot}·a`
    return `<span class="tp-car-badge tp-car-badge-wing" style="${style}" aria-hidden="true">↳ ${escapeRaceHtml(label)}</span>`
  }

  if (opts.variant === 'track' && opts.isFinishing) {
    const doneTxt = opts.msg ? opts.msg.raceDoneBadge : 'DONE'
    return `<span class="tp-car-badge tp-car-badge-track tp-car-badge-done-track" style="${style}" aria-hidden="true"><span class="tp-badge-done-check">✓</span> ${escapeRaceHtml(doneTxt)}</span>`
  }

  const sizeCls = opts.variant === 'list' ? 'tp-car-badge-list' : 'tp-car-badge-track'
  const overflowCls = overflow ? ' tp-car-badge-overflow' : ''
  const stateCls = opts.state ? ` tp-car-badge-state-${opts.state}` : ''

  let suffixHtml = ''
  if (opts.variant === 'track' && opts.state && opts.state !== 'working') {
    const aaaShort = opts.msg?.raceAaaStateShort ?? {
      thinking: 'THK',
      waiting: 'WAIT',
      blocked: 'BLK'
    }
    if (opts.state === 'thinking') {
      suffixHtml = `<span class="tp-badge-sym tp-think-dots" aria-hidden="true">•••</span><span class="tp-badge-aaa-txt" aria-hidden="true">${escapeRaceHtml(aaaShort.thinking)}</span>`
    } else if (opts.state === 'waiting') {
      suffixHtml = `<span class="tp-badge-sym" aria-hidden="true">${BADGE_PAUSE_ICON_SVG}</span><span class="tp-badge-aaa-txt" aria-hidden="true">${escapeRaceHtml(aaaShort.waiting)}</span>`
    } else if (opts.state === 'blocked') {
      suffixHtml = `<span class="tp-badge-sym" aria-hidden="true">▲</span><span class="tp-badge-aaa-txt" aria-hidden="true">${escapeRaceHtml(aaaShort.blocked)}</span>`
    }
  }

  return `<span class="tp-car-badge ${sizeCls}${overflowCls}${stateCls}" data-car-slot="${opts.slot}" style="${style}" aria-hidden="true">${opts.slot}${suffixHtml}</span>`
}

/**
 * Deterministically assigns a visually distinct livery/chassis identity to each active
 * runtime session key:
 * - <= 8 concurrent sessions: unique species AND unique palette (100% zero collision)
 * - 9..64 concurrent sessions: unique (species, palette)
 * - 65..384 concurrent sessions: unique (species, palette, accessory)
 */
export function assignSessionMascots(sessionKeys: string[]): Map<string, SessionMascot> {
  const uniqueSorted = Array.from(new Set(sessionKeys)).sort()
  const assigned = new Map<string, SessionMascot>()
  const usedSpecies = new Set<MascotSpecies>()
  const usedPalettes = new Set<string>()
  const usedSpeciesPalette = new Set<string>()
  const usedFull = new Set<string>()

  const sLen = MASCOT_SPECIES.length
  const pLen = MASCOT_PALETTES.length
  const aLen = MASCOT_ACCESSORIES.length

  for (const key of uniqueSorted) {
    const h = hashString(key)
    const baseS = h % sLen
    const baseP = (h >>> 3) % pLen
    const baseA = (h >>> 6) % aLen

    let chosenSpecies = MASCOT_SPECIES[baseS]
    let chosenPalette = MASCOT_PALETTES[baseP]
    let chosenAccessory = MASCOT_ACCESSORIES[baseA]
    let placed = false

    // Tier 1: unique chassis/livery style AND unique palette color
    if (usedSpecies.size < sLen) {
      for (let i = 0; i < sLen; i++) {
        const sp = MASCOT_SPECIES[(baseS + i) % sLen]
        if (!usedSpecies.has(sp)) {
          chosenSpecies = sp
          for (let j = 0; j < pLen; j++) {
            const pal = MASCOT_PALETTES[(baseP + j) % pLen]
            if (!usedPalettes.has(pal.id)) {
              chosenPalette = pal
              break
            }
          }
          chosenAccessory = MASCOT_ACCESSORIES[baseA]
          placed = true
          break
        }
      }
    }

    // Tier 2: unique (species, palette)
    if (!placed && usedSpeciesPalette.size < sLen * pLen) {
      outer2: for (let si = 0; si < sLen; si++) {
        const sp = MASCOT_SPECIES[(baseS + si) % sLen]
        for (let pi = 0; pi < pLen; pi++) {
          const pal = MASCOT_PALETTES[(baseP + pi) % pLen]
          const spKey = `${sp}:${pal.id}`
          if (!usedSpeciesPalette.has(spKey)) {
            chosenSpecies = sp
            chosenPalette = pal
            chosenAccessory = MASCOT_ACCESSORIES[(baseA + pi) % aLen]
            placed = true
            break outer2
          }
        }
      }
    }

    // Tier 3: unique (species, palette, accessory)
    if (!placed) {
      outer3: for (let ai = 0; ai < aLen; ai++) {
        const acc = MASCOT_ACCESSORIES[(baseA + ai) % aLen]
        for (let si = 0; si < sLen; si++) {
          const sp = MASCOT_SPECIES[(baseS + si) % sLen]
          for (let pi = 0; pi < pLen; pi++) {
            const pal = MASCOT_PALETTES[(baseP + pi) % pLen]
            const fullKey = `${sp}:${pal.id}:${acc}`
            if (!usedFull.has(fullKey)) {
              chosenSpecies = sp
              chosenPalette = pal
              chosenAccessory = acc
              placed = true
              break outer3
            }
          }
        }
      }
    }

    const signature = `${chosenSpecies}:${chosenPalette.id}:${chosenAccessory}`
    usedSpecies.add(chosenSpecies)
    usedPalettes.add(chosenPalette.id)
    usedSpeciesPalette.add(`${chosenSpecies}:${chosenPalette.id}`)
    usedFull.add(signature)
    assigned.set(key, {
      species: chosenSpecies,
      palette: chosenPalette,
      accessory: chosenAccessory,
      signature,
      slot: chosenPalette.slotIndex
    })
  }

  return assigned
}

/**
 * Renders a crisp top-down F1 formula race car SVG (`viewBox="0 0 36 18"`).
 * Uses theme-aware high-contrast CSS variables for tires, rim strokes, tread highlights,
 * suspension axles, and front/rear wings so wheels and wings remain razor-sharp across
 * Orca Light, Orca Dark, Terminal, and High-Contrast 3A tracks.
 */
export function renderF1CarSvg(
  mascot: SessionMascot,
  className = 'tp-race-mascot',
  options?: { agent?: AgentKind; small?: boolean; slot?: number; isOverflow?: boolean }
): string {
  const slot = options?.slot ?? mascot.slot ?? mascot.palette.slotIndex
  const isOverflow = options?.isOverflow ?? isOverflowSlot(slot)
  const body = mascot.palette.main
  const isSmall = Boolean(options?.small)

  const cockpitOrStripes =
    isOverflow && !isSmall
      ? '<path class="tp-f1-overflow-stripes" d="M12 5 L16 13 M17 5 L21 13" stroke="var(--tp-car-cockpit, #0b0f17)" stroke-width="1.6"/>'
      : '<rect x="13.5" y="6.6" width="7.2" height="4.8" rx="2" fill="var(--tp-car-cockpit, #0b0f17)"/>'

  return `<svg class="${escapeRaceHtml(className)} tp-f1-car-svg" viewBox="0 0 36 18" fill="none" aria-hidden="true"><line class="tp-f1-axle" x1="9.2" y1="3.6" x2="9.2" y2="14.4" stroke="var(--tp-car-axle, #94a3b8)" stroke-width="1.3"/><line class="tp-f1-axle" x1="25.2" y1="3.8" x2="25.2" y2="14.2" stroke="var(--tp-car-axle, #94a3b8)" stroke-width="1.2"/><rect class="tp-f1-wing" x="1.2" y="3.2" width="3" height="11.6" rx="0.9" fill="var(--tp-car-wing-fill, #3b4b63)" stroke="var(--tp-car-wing-stroke, #cbd5e1)" stroke-width="0.75"/><rect class="tp-f1-wing" x="31.4" y="3.8" width="2.8" height="10.4" rx="0.9" fill="var(--tp-car-wing-fill, #3b4b63)" stroke="var(--tp-car-wing-stroke, #cbd5e1)" stroke-width="0.75"/><rect class="tp-f1-tire" x="5.4" y="0.7" width="7.4" height="3.5" rx="1.3" fill="var(--tp-car-tire-fill, #273449)" stroke="var(--tp-car-tire-stroke, #475569)" stroke-width="var(--tp-car-tire-sw, 0.95)"/><line class="tp-f1-tire-hl" x1="7.2" y1="2.45" x2="11.0" y2="2.45" stroke="var(--tp-car-tire-hl, #e2e8f0)" stroke-width="0.75" stroke-linecap="round"/><rect class="tp-f1-tire" x="5.4" y="13.8" width="7.4" height="3.5" rx="1.3" fill="var(--tp-car-tire-fill, #273449)" stroke="var(--tp-car-tire-stroke, #475569)" stroke-width="var(--tp-car-tire-sw, 0.95)"/><line class="tp-f1-tire-hl" x1="7.2" y1="15.55" x2="11.0" y2="15.55" stroke="var(--tp-car-tire-hl, #e2e8f0)" stroke-width="0.75" stroke-linecap="round"/><rect class="tp-f1-tire" x="21.8" y="1.1" width="6.6" height="3.2" rx="1.2" fill="var(--tp-car-tire-fill, #273449)" stroke="var(--tp-car-tire-stroke, #475569)" stroke-width="var(--tp-car-tire-sw, 0.95)"/><line class="tp-f1-tire-hl" x1="23.4" y1="2.7" x2="26.8" y2="2.7" stroke="var(--tp-car-tire-hl, #e2e8f0)" stroke-width="0.75" stroke-linecap="round"/><rect class="tp-f1-tire" x="21.8" y="13.7" width="6.6" height="3.2" rx="1.2" fill="var(--tp-car-tire-fill, #273449)" stroke="var(--tp-car-tire-stroke, #475569)" stroke-width="var(--tp-car-tire-sw, 0.95)"/><line class="tp-f1-tire-hl" x1="23.4" y1="15.3" x2="26.8" y2="15.3" stroke="var(--tp-car-tire-hl, #e2e8f0)" stroke-width="0.75" stroke-linecap="round"/><path class="tp-f1-chassis" d="M4.2 5.3 L13.5 4.7 L23.5 5.7 L31.6 7.8 L31.6 10.2 L23.5 12.3 L13.5 13.3 L4.2 12.7 Z" fill="${body}" stroke="var(--tp-car-body-stroke, rgba(255, 255, 255, 0.35))" stroke-width="0.8"/>${cockpitOrStripes}<circle cx="17.8" cy="9" r="1.5" fill="var(--tp-car-helmet, #f8fafc)"/></svg>`
}

export function renderMascotSvg(
  mascot: SessionMascot,
  className = 'tp-race-mascot',
  agent?: AgentKind
): string {
  return renderF1CarSvg(mascot, className, {
    agent,
    small: className.includes('duckling') || className.includes('avatar')
  })
}

function truncateRaceLabel(title: string, maxLen = 18): string {
  const clean = title.trim()
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, maxLen - 1)}…`
}

export interface RaceSquad {
  lead: LiveAgentCard
  subagents: LiveAgentCard[]
  totalRate: number
  isOrphan: boolean
}

export type FinishAnimPhase = 'boost' | 'flash' | 'coast' | 'fadeout'

export interface ActiveRaceSnapshotEntry {
  squad: RaceSquad
  mascot: SessionMascot
  slot: number
  pct: number
  laneIndex: number
}

export interface FinishingRacerEntry {
  squad: RaceSquad
  mascot: SessionMascot
  slot: number
  startPct: number
  laneIndex: number
  startedAtMs: number
  reducedMotion: boolean
}

export interface FinishPhaseState {
  phase: FinishAnimPhase
  posPct: number
  elapsedMs: number
  showFlash: boolean
  showSparks: boolean
  expired: boolean
  nextPhaseInMs: number | null
}

export const FINISH_ANIM_TIMINGS = {
  boostEndMs: 600,
  flashEndMs: 1100,
  coastEndMs: 3300,
  totalTtlMs: 5200,
  reducedFadeStartMs: 350,
  reducedTotalTtlMs: 1400
} as const

export function computeFinishPhase(entry: FinishingRacerEntry, nowMs: number): FinishPhaseState {
  const elapsedMs = Math.max(0, nowMs - entry.startedAtMs)
  if (entry.reducedMotion) {
    if (elapsedMs >= FINISH_ANIM_TIMINGS.reducedTotalTtlMs) {
      return {
        phase: 'fadeout',
        posPct: 92,
        elapsedMs,
        showFlash: false,
        showSparks: false,
        expired: true,
        nextPhaseInMs: null
      }
    }
    if (elapsedMs < FINISH_ANIM_TIMINGS.reducedFadeStartMs) {
      return {
        phase: 'coast',
        posPct: 91,
        elapsedMs,
        showFlash: false,
        showSparks: false,
        expired: false,
        nextPhaseInMs: FINISH_ANIM_TIMINGS.reducedFadeStartMs - elapsedMs
      }
    }
    return {
      phase: 'fadeout',
      posPct: 92,
      elapsedMs,
      showFlash: false,
      showSparks: false,
      expired: false,
      nextPhaseInMs: FINISH_ANIM_TIMINGS.reducedTotalTtlMs - elapsedMs
    }
  }

  if (elapsedMs >= FINISH_ANIM_TIMINGS.totalTtlMs) {
    return {
      phase: 'fadeout',
      posPct: 95,
      elapsedMs,
      showFlash: false,
      showSparks: false,
      expired: true,
      nextPhaseInMs: null
    }
  }
  if (elapsedMs < FINISH_ANIM_TIMINGS.boostEndMs) {
    return {
      phase: 'boost',
      posPct: 90,
      elapsedMs,
      showFlash: false,
      showSparks: false,
      expired: false,
      nextPhaseInMs: FINISH_ANIM_TIMINGS.boostEndMs - elapsedMs
    }
  }
  if (elapsedMs < FINISH_ANIM_TIMINGS.flashEndMs) {
    return {
      phase: 'flash',
      posPct: 92.5,
      elapsedMs,
      showFlash: true,
      showSparks: true,
      expired: false,
      nextPhaseInMs: FINISH_ANIM_TIMINGS.flashEndMs - elapsedMs
    }
  }
  if (elapsedMs < FINISH_ANIM_TIMINGS.coastEndMs) {
    return {
      phase: 'coast',
      posPct: 94,
      elapsedMs,
      showFlash: false,
      showSparks: false,
      expired: false,
      nextPhaseInMs: FINISH_ANIM_TIMINGS.coastEndMs - elapsedMs
    }
  }
  return {
    phase: 'fadeout',
    posPct: 95.5,
    elapsedMs,
    showFlash: false,
    showSparks: false,
    expired: false,
    nextPhaseInMs: FINISH_ANIM_TIMINGS.totalTtlMs - elapsedMs
  }
}

export interface RaceTrackLayout {
  laneCount: number
  laneHeight: number
  pad: number
  stageHeight: number
  innerHeight: number
  scrollable: boolean
  getLaneCenterY: (laneIndex: number) => number
}

/**
 * Dynamic 1-car-per-horizontal-lane layout calculator (Scheme A):
 * - N = 0: hidden (0px)
 * - N = 1: 46px (AAA: 52px)
 * - N = 2: 60px (AAA: 64px)
 * - N = 3: 80px (AAA: 92px)
 * - N = 4..6: N * 24 + 8 (AAA: N * 28 + 8)
 * - N >= 7: locked viewport 152px (AAA: 184px) with vertical scrolling
 */
export function computeRaceTrackLayout(laneCount: number, isAaa = false): RaceTrackLayout {
  const n = Math.max(0, Math.floor(laneCount))
  if (n === 0) {
    return {
      laneCount: 0,
      laneHeight: 0,
      pad: 0,
      stageHeight: 0,
      innerHeight: 0,
      scrollable: false,
      getLaneCenterY: () => 0
    }
  }
  const pad = 8
  const laneHeight = isAaa ? 28 : n === 2 ? 26 : 24
  const innerHeight = n === 1 ? (isAaa ? 52 : 46) : n * laneHeight + pad
  const maxVisibleHeight = isAaa ? 184 : 152
  const scrollable = n >= 7
  const stageHeight = scrollable ? maxVisibleHeight : innerHeight
  return {
    laneCount: n,
    laneHeight,
    pad,
    stageHeight,
    innerHeight,
    scrollable,
    getLaneCenterY: (laneIndex: number) =>
      n === 1 ? innerHeight / 2 : pad / 2 + laneIndex * laneHeight + laneHeight / 2
  }
}

export function shouldFlipRaceBadge(pct: number, isFinishing = false): boolean {
  return !isFinishing && pct >= 70
}

export function computeRaceSquadPct(
  sq: RaceSquad,
  idx: number,
  maxRate: number
): { pct: number; isWorking: boolean; isSprinting: boolean } {
  const isWorking =
    sq.lead.state === 'working' || sq.subagents.some((c) => c.state === 'working')
  const isSprinting = sq.totalRate > 0
  let pct: number
  if (isSprinting) {
    // Active working zone: 20%–76% (keeps clean clearance before 83% finish line; flips badge at >= 70%)
    pct = Math.round(20 + Math.min(1, sq.totalRate / maxRate) * 56)
  } else if (isWorking) {
    // Thinking readiness band: 22%–28% (never fabricates fake progress lead)
    pct = 22 + ((idx * 2) % 7)
  } else if (sq.lead.state === 'blocked') {
    // Blocked left band: 12%–18%
    pct = 12 + ((idx * 2) % 7)
  } else {
    // Waiting standby band: 8%–16%
    pct = 8 + ((idx * 3) % 9)
  }
  return { pct, isWorking, isSprinting }
}

export function computeLaneTopPct(idx: number, totalCount: number): number {
  if (totalCount <= 1) return 50
  const layout = computeRaceTrackLayout(totalCount, false)
  const yPx = layout.getLaneCenterY(Math.max(0, Math.min(totalCount - 1, idx)))
  return Math.round((yPx / layout.innerHeight) * 100)
}

export function reconcileFinishingRacers(params: {
  prevActive: ReadonlyMap<string, ActiveRaceSnapshotEntry>
  nextSquads: readonly RaceSquad[]
  nextMascotByKey: ReadonlyMap<string, SessionMascot>
  nextSlotByKey?: ReadonlyMap<string, number>
  prevSlots?: ReadonlyMap<string, number>
  nextAllAgents: readonly LiveAgentCard[]
  disabledAgents?: readonly AgentKind[]
  existingFinishing: ReadonlyMap<string, FinishingRacerEntry>
  nowMs: number
  reducedMotion: boolean
  documentHidden: boolean
}): {
  finishing: Map<string, FinishingRacerEntry>
  nextActive: Map<string, ActiveRaceSnapshotEntry>
  nextSlots: Map<string, number>
  nextTransitionDelayMs: number | null
} {
  const {
    prevActive,
    nextSquads,
    nextMascotByKey,
    nextSlotByKey,
    prevSlots,
    nextAllAgents,
    disabledAgents = [],
    existingFinishing,
    nowMs,
    reducedMotion,
    documentHidden
  } = params

  const disabledSet = new Set<AgentKind>(disabledAgents)
  const activeKeySet = new Set(nextSquads.map((sq) => sq.lead.sessionKey))

  const finishing = new Map<string, FinishingRacerEntry>()
  if (!documentHidden) {
    for (const [key, entry] of existingFinishing.entries()) {
      if (activeKeySet.has(key) || disabledSet.has(entry.squad.lead.agent)) continue
      const st = computeFinishPhase(entry, nowMs)
      if (!st.expired) {
        finishing.set(key, entry)
      }
    }

    const doneKeys = new Set<string>()
    for (const card of nextAllAgents) {
      if (card.state === 'done') {
        doneKeys.add(card.sessionKey)
      }
    }

    for (const [key, prev] of prevActive.entries()) {
      if (activeKeySet.has(key) || finishing.has(key)) continue
      if (disabledSet.has(prev.squad.lead.agent)) continue
      if (doneKeys.has(key)) {
        const slot = prev.slot || prev.mascot.slot || prev.mascot.palette.slotIndex || 1
        finishing.set(key, {
          squad: prev.squad,
          mascot: prev.mascot,
          slot,
          startPct: Math.min(82, Math.max(10, prev.pct)),
          laneIndex: prev.laneIndex,
          startedAtMs: nowMs,
          reducedMotion
        })
      }
    }
  }

  // Reconcile sticky slots atomically: retain only slots from prevSlots / prevActive / surviving finishing
  // so expired or disabled finishing slots are recycled immediately on the same frame without leaking
  // stale provisional assignments from nextSlotByKey.
  const seedSlots = new Map<string, number>(prevSlots ?? [])
  for (const [key, entry] of prevActive.entries()) {
    if (!seedSlots.has(key) && entry.slot >= 1) seedSlots.set(key, entry.slot)
  }
  for (const [key, entry] of finishing.entries()) {
    if (!seedSlots.has(key) && entry.slot >= 1) seedSlots.set(key, entry.slot)
  }

  const nextSlots = reconcileRaceSlots(
    seedSlots,
    nextSquads.map((sq) => sq.lead.sessionKey),
    finishing.keys()
  )

  const maxRate = Math.max(...nextSquads.map((sq) => sq.totalRate), 60)
  const nextActive = new Map<string, ActiveRaceSnapshotEntry>()
  nextSquads.forEach((sq, idx) => {
    const slot = nextSlots.get(sq.lead.sessionKey) ?? idx + 1
    const baseMascot = nextMascotByKey.get(sq.lead.sessionKey)
    const palette = getSlotPalette(slot)
    const mascot: SessionMascot = baseMascot
      ? { ...baseMascot, palette, slot }
      : {
          species: MASCOT_SPECIES[(slot - 1) % MASCOT_SPECIES.length],
          palette,
          accessory: 'none',
          signature: `${MASCOT_SPECIES[(slot - 1) % MASCOT_SPECIES.length]}:${palette.id}:none`,
          slot
        }
    const { pct } = computeRaceSquadPct(sq, idx, maxRate)
    nextActive.set(sq.lead.sessionKey, { squad: sq, mascot, slot, pct, laneIndex: idx })
  })

  if (documentHidden) {
    return { finishing, nextActive, nextSlots, nextTransitionDelayMs: null }
  }

  let nextTransitionDelayMs: number | null = null
  for (const entry of finishing.values()) {
    const st = computeFinishPhase(entry, nowMs)
    if (!st.expired && st.nextPhaseInMs !== null) {
      nextTransitionDelayMs =
        nextTransitionDelayMs === null
          ? st.nextPhaseInMs
          : Math.min(nextTransitionDelayMs, st.nextPhaseInMs)
    }
  }

  return { finishing, nextActive, nextSlots, nextTransitionDelayMs }
}

export function buildFinishingSignature(
  finishing: readonly FinishingRacerEntry[],
  nowMs: number
): string {
  if (finishing.length === 0) return ''
  const parts: string[] = []
  for (const entry of finishing) {
    const st = computeFinishPhase(entry, nowMs)
    if (!st.expired) {
      parts.push(`${entry.squad.lead.sessionKey}:${entry.slot}:${st.phase}:${entry.startedAtMs}`)
    }
  }
  return parts.sort().join('|')
}

export function buildActiveRaceSquads(
  agents: LiveAgentCard[],
  subagents: LiveAgentCard[],
  prevSlots?: ReadonlyMap<string, number>,
  finishingLeadKeys: Iterable<string> = []
): {
  squads: RaceSquad[]
  mascotByKey: Map<string, SessionMascot>
  slotByKey: Map<string, number>
  totalActiveCount: number
} {
  const byKey = new Map<string, LiveAgentCard>()
  for (const card of [...agents, ...subagents]) {
    if (!byKey.has(card.sessionKey)) {
      byKey.set(card.sessionKey, card)
    }
  }

  // Safe parent map (cycle-free)
  const parentByChild = new Map<string, string>()
  for (const child of subagents) {
    const parent = child.parentSessionKey
    if (!parent || !byKey.has(parent) || parent === child.sessionKey) continue
    let ancestor: string | undefined = parent
    while (ancestor && ancestor !== child.sessionKey) {
      ancestor = parentByChild.get(ancestor)
    }
    if (ancestor !== child.sessionKey) {
      parentByChild.set(child.sessionKey, parent)
    }
  }

  const findActiveRootKey = (key: string): string | null => {
    let cur: string | undefined = parentByChild.get(key)
    let highestActive: string | null = null
    while (cur) {
      const card = byKey.get(cur)
      if (card && card.state !== 'done') {
        highestActive = cur
      }
      cur = parentByChild.get(cur)
    }
    return highestActive
  }

  const activeCards = Array.from(byKey.values()).filter((card) => card.state !== 'done')
  if (activeCards.length === 0) {
    const retainedSlots = prevSlots
      ? reconcileRaceSlots(prevSlots, [], finishingLeadKeys)
      : new Map<string, number>()
    return { squads: [], mascotByKey: new Map(), slotByKey: retainedSlots, totalActiveCount: 0 }
  }

  const squadMap = new Map<string, { lead: LiveAgentCard; subagents: LiveAgentCard[]; isOrphan: boolean }>()

  // First pass: register every active root / top-most orphan as a squad lead
  for (const card of activeCards) {
    const rootKey = findActiveRootKey(card.sessionKey)
    if (!rootKey) {
      const isOrphan = Boolean(card.parentSessionKey)
      squadMap.set(card.sessionKey, { lead: card, subagents: [], isOrphan })
    }
  }

  // Second pass: attach active descendants to their active root squad lead
  for (const card of activeCards) {
    const rootKey = findActiveRootKey(card.sessionKey)
    if (rootKey) {
      const squad = squadMap.get(rootKey)
      if (squad) {
        squad.subagents.push(card)
      }
    }
  }

  const squads: RaceSquad[] = Array.from(squadMap.values()).map((entry) => {
    const sortedSubs = [...entry.subagents].sort(
      (a, b) => b.liveOutRate - a.liveOutRate || a.sessionKey.localeCompare(b.sessionKey)
    )
    const totalRate =
      entry.lead.liveOutRate + sortedSubs.reduce((sum, child) => sum + child.liveOutRate, 0)
    return {
      lead: entry.lead,
      subagents: sortedSubs,
      totalRate,
      isOrphan: entry.isOrphan
    }
  })

  // Allocate sticky zero-collision car slots (`1..8` unique, `9+` overflow ring)
  const slotByKey = reconcileRaceSlots(
    prevSlots ?? new Map<string, number>(),
    squads.map((sq) => sq.lead.sessionKey),
    finishingLeadKeys
  )

  // Assign deterministic species/accessories paired with the exact sticky slot palette
  const baseMascots = assignSessionMascots(squads.map((sq) => sq.lead.sessionKey))
  const mascotByKey = new Map<string, SessionMascot>()

  for (const sq of squads) {
    const slot = slotByKey.get(sq.lead.sessionKey) ?? 1
    const palette = getSlotPalette(slot)
    const base = baseMascots.get(sq.lead.sessionKey)
    const species = base?.species ?? MASCOT_SPECIES[(slot - 1) % MASCOT_SPECIES.length]
    const accessory = base?.accessory ?? 'none'
    const leadMascot: SessionMascot = {
      species,
      palette,
      accessory,
      signature: `${species}:${palette.id}:${accessory}`,
      slot
    }
    mascotByKey.set(sq.lead.sessionKey, leadMascot)

    // Children inherit their lead's chassis & slot color and receive distinct accessory metadata
    if (sq.subagents.length > 0) {
      const childAccessories = MASCOT_ACCESSORIES.filter((acc) => acc !== leadMascot.accessory)
      const stableChildren = [...sq.subagents].sort((a, b) => a.sessionKey.localeCompare(b.sessionKey))
      stableChildren.forEach((child, idx) => {
        const acc = childAccessories[idx % childAccessories.length] ?? leadMascot.accessory
        mascotByKey.set(child.sessionKey, {
          species: leadMascot.species,
          palette: leadMascot.palette,
          accessory: acc,
          signature: `${leadMascot.species}:${leadMascot.palette.id}:${acc}`,
          slot
        })
      })
    }
  }

  return { squads, mascotByKey, slotByKey, totalActiveCount: activeCards.length }
}

export type LiveBotFilter =
  | { kind: 'all' }
  | { kind: 'bot'; botName: string }
  | { kind: 'manual' }

export interface BotGroupSummary {
  botName: string
  count: number
  tone: number
}

export function summarizeSquadBots(squads: RaceSquad[]): {
  botGroups: BotGroupSummary[]
  manualCount: number
  totalCount: number
} {
  const counts = new Map<string, number>()
  let manualCount = 0
  for (const sq of squads) {
    const bot = normalizeBotName(sq.lead.botName)
    if (bot) {
      counts.set(bot, (counts.get(bot) ?? 0) + 1)
    } else {
      manualCount++
    }
  }
  const botGroups: BotGroupSummary[] = Array.from(counts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([botName, count]) => ({
      botName,
      count,
      tone: getBotToneIndex(botName)
    }))
  return { botGroups, manualCount, totalCount: squads.length }
}

export function resolveEffectiveLiveBotFilter(
  squads: RaceSquad[],
  filter?: LiveBotFilter
): LiveBotFilter {
  if (!filter || filter.kind === 'all') return { kind: 'all' }
  const { botGroups, manualCount } = summarizeSquadBots(squads)
  if (botGroups.length === 0) return { kind: 'all' }
  if (filter.kind === 'bot') {
    return botGroups.some((g) => g.botName === filter.botName) ? filter : { kind: 'all' }
  }
  return manualCount > 0 ? filter : { kind: 'all' }
}

export function matchesLiveBotFilter(
  botName: string | null | undefined,
  filter: LiveBotFilter
): boolean {
  if (filter.kind === 'all') return true
  const clean = normalizeBotName(botName)
  if (filter.kind === 'manual') return clean === null
  return clean === filter.botName
}

function formatRaceWorkspaceLabel(card: LiveAgentCard): string {
  const project = card.projectName?.trim() || ''
  const workspace = card.workspaceName?.trim() || ''
  if (project && workspace && project !== workspace) {
    return `${project} / ${workspace}`
  }
  return workspace || project || ''
}

const SPARK_VECTORS: ReadonlyArray<{ dx: string; dy: string }> = [
  { dx: '12px', dy: '-14px' },
  { dx: '18px', dy: '-4px' },
  { dx: '14px', dy: '12px' },
  { dx: '-8px', dy: '-11px' },
  { dx: '19px', dy: '7px' }
]

type TrackLaneItem =
  | { kind: 'active'; slot: number; squad: RaceSquad; mascot: SessionMascot }
  | { kind: 'finishing'; slot: number; entry: FinishingRacerEntry; state: FinishPhaseState }

export function renderSessionRaceTrackHtml(
  squads: RaceSquad[],
  mascotByKey: Map<string, SessionMascot>,
  formatRate: (rate: number) => string,
  msg: UiMessages,
  activeFilter: LiveBotFilter = { kind: 'all' },
  pinnedTipSessionKey: string | null = null,
  finishingEntries: readonly FinishingRacerEntry[] = [],
  nowMs = Date.now(),
  slotByKey?: ReadonlyMap<string, number>,
  isAaa = false
): string {
  const activeFinishing = finishingEntries
    .map((entry) => ({ entry, state: computeFinishPhase(entry, nowMs) }))
    .filter((item) => !item.state.expired)

  if (squads.length === 0 && activeFinishing.length === 0) return ''

  const effectiveFilter = resolveEffectiveLiveBotFilter(squads, activeFilter)
  const { botGroups, manualCount, totalCount } = summarizeSquadBots(squads)

  const totalActiveCount = squads.reduce((sum, sq) => sum + 1 + sq.subagents.length, 0)
  const hasAnySubagents = squads.some((sq) => sq.subagents.length > 0)
  const maxRate = Math.max(...squads.map((sq) => sq.totalRate), 60)

  // Resolve slots for active and finishing entries, then sort lanes strictly by sticky slot
  // so cars NEVER jump lanes on 1s TPS re-ranks and finishing cars hold their exact lane.
  const resolvedSlots = new Map<string, number>()
  const usedSlots = new Set<number>()
  const assignFallbackSlot = (key: string, preferred?: number): number => {
    const fromMap = slotByKey?.get(key)
    const candidate = fromMap ?? preferred
    if (candidate && candidate >= 1 && !usedSlots.has(candidate)) {
      usedSlots.add(candidate)
      resolvedSlots.set(key, candidate)
      return candidate
    }
    let next = 1
    while (usedSlots.has(next)) next++
    usedSlots.add(next)
    resolvedSlots.set(key, next)
    return next
  }

  const trackItems: TrackLaneItem[] = []
  const activeKeySet = new Set<string>()
  for (const sq of squads) {
    const leadMascot = mascotByKey.get(sq.lead.sessionKey)
    if (!leadMascot) continue
    activeKeySet.add(sq.lead.sessionKey)
    const slot = assignFallbackSlot(sq.lead.sessionKey, leadMascot.slot)
    const palette = getSlotPalette(slot)
    trackItems.push({
      kind: 'active',
      slot,
      squad: sq,
      mascot: { ...leadMascot, palette, slot }
    })
  }
  for (const item of activeFinishing) {
    const key = item.entry.squad.lead.sessionKey
    if (activeKeySet.has(key)) continue
    const slot = assignFallbackSlot(key, item.entry.slot || item.entry.mascot.slot)
    const palette = getSlotPalette(slot)
    trackItems.push({
      kind: 'finishing',
      slot,
      entry: { ...item.entry, slot, mascot: { ...item.entry.mascot, palette, slot } },
      state: item.state
    })
  }
  trackItems.sort((a, b) => a.slot - b.slot)

  const layout = computeRaceTrackLayout(trackItems.length, isAaa)

  const workingSquads = squads.filter(
    (sq) => sq.lead.state === 'working' || sq.subagents.some((c) => c.state === 'working')
  )
  const sprintingSquads = squads.filter((sq) => sq.totalRate > 0)
  const leader =
    sprintingSquads.length > 0
      ? [...sprintingSquads].sort(
          (a, b) =>
            b.totalRate - a.totalRate ||
            b.lead.tokens.total - a.lead.tokens.total
        )[0]
      : null
  const anyMoving =
    sprintingSquads.length > 0 || activeFinishing.some((item) => item.state.phase === 'boost')
  const anyFinishFlash = activeFinishing.some((item) => item.state.showFlash)

  const leaderSlot = leader ? resolvedSlots.get(leader.lead.sessionKey) ?? 1 : null
  const leaderBadgeHtml =
    leader && leaderSlot !== null
      ? renderCarBadgeHtml({ slot: leaderSlot, variant: 'leader', msg })
      : ''
  const leaderSuffix = leader && leader.subagents.length > 0 ? ` (+${leader.subagents.length})` : ''
  const leaderBotName = leader ? normalizeBotName(leader.lead.botName) : null
  const leaderBotHtml = leaderBotName
    ? `<span class="tp-race-leader-bot">${escapeRaceHtml(leaderBotName)}</span>`
    : ''
  const leaderTitleAttr = leader
    ? `${msg.raceCarNumberLabel(leaderSlot ?? 1)} · ${leaderBotName ? `${leaderBotName} · ` : ''}${leader.lead.title}`
    : ''
  const leaderHtml = leader
    ? `<span class="tp-race-leader" title="${escapeRaceHtml(leaderTitleAttr)}">${RACE_CROWN_ICON_SVG}${leaderBadgeHtml}${leaderBotHtml}<span class="tp-race-leader-text">${escapeRaceHtml(truncateRaceLabel(leader.lead.title, 18))}${leaderSuffix} · ${escapeRaceHtml(formatRate(leader.totalRate))}</span></span>`
    : workingSquads.length > 0
      ? `<span class="tp-race-leader tp-race-leader-idle">${RACE_THINKING_ICON_SVG}<span class="tp-race-leader-text">${escapeRaceHtml(msg.raceThinking(workingSquads.length))}</span></span>`
      : squads.length > 0
        ? `<span class="tp-race-leader tp-race-leader-idle">${RACE_WAITING_ICON_SVG}<span class="tp-race-leader-text">${escapeRaceHtml(msg.raceWaiting(squads.length))}</span></span>`
        : `<span class="tp-race-leader tp-race-leader-done">${RACE_DONE_CHECK_SVG}<span class="tp-race-leader-text">${escapeRaceHtml(msg.raceDoneBadge)}</span></span>`

  const trackCountLabel =
    squads.length > 0
      ? hasAnySubagents
        ? `${squads.length} (${totalActiveCount})`
        : `${squads.length}`
      : `${activeFinishing.length}`
  const trackTitle = `${RACE_FLAG_ICON_SVG}<span>${escapeRaceHtml(msg.liveRaceLabel)} · ${trackCountLabel}</span>`

  let laneDividersHtml = ''
  if (layout.laneCount > 1) {
    for (let i = 1; i < layout.laneCount; i++) {
      const yPx = layout.pad / 2 + i * layout.laneHeight
      laneDividersHtml += `<div class="tp-race-lane-line" style="top:${yPx}px" aria-hidden="true"></div>`
    }
  } else {
    laneDividersHtml = `<div class="tp-race-road${anyMoving ? '' : ' tp-race-road-paused'}" aria-hidden="true"></div>`
  }

  let pinnedPortalHtml = ''
  let pinnedPortalCls = 'tp-race-tip tp-race-tip-portal'

  const itemsHtml = trackItems
    .map((item, laneIdx) => {
      const laneCenterY = layout.getLaneCenterY(laneIdx)
      const colorIdx = slotColorIndex(item.slot)
      const slotCssVars = `--tp-slot-color:var(--tp-car-${colorIdx});--tp-slot-fg:var(--tp-car-${colorIdx}-fg)`

      if (item.kind === 'finishing') {
        const { entry, state } = item
        const visibleSubs = state.phase !== 'fadeout' ? entry.squad.subagents.slice(0, 3) : []
        const wingmenHtml =
          visibleSubs.length > 0
            ? `<span class="tp-race-ducklings" aria-hidden="true">${visibleSubs
                .map(
                  (child) =>
                    `<span class="tp-race-duckling">${renderF1CarSvg(entry.mascot, 'tp-race-duckling-svg', { agent: child.agent, small: true, slot: item.slot, isOverflow: false })}</span>`
                )
                .join('')}</span>`
            : ''
        const badgeHtml =
          state.phase !== 'boost'
            ? renderCarBadgeHtml({ slot: item.slot, variant: 'track', isFinishing: true, msg })
            : renderCarBadgeHtml({ slot: item.slot, variant: 'track', state: 'working', msg })
        const sparksHtml = state.showSparks
          ? SPARK_VECTORS.map(
              (v) =>
                `<span class="tp-race-spark" style="top:${laneCenterY}px;--dx:${v.dx};--dy:${v.dy}" aria-hidden="true"></span>`
            ).join('')
          : ''

        return `
          ${sparksHtml}
          <div
            class="tp-race-runner tp-race-train tp-race-finishing tp-race-phase-${state.phase}${entry.reducedMotion ? ' tp-race-reduced' : ''}"
            data-race-finishing-key="${escapeRaceHtml(entry.squad.lead.sessionKey)}"
            data-finish-phase="${state.phase}"
            data-car-slot="${item.slot}"
            data-lane-index="${laneIdx}"
            aria-hidden="true"
            style="left:${state.posPct}%;top:${laneCenterY}px;${slotCssVars};--tp-finish-start:${entry.startPct}%;--tp-finish-delay:-${state.elapsedMs}ms"
          >
            <span class="tp-race-wake tp-race-wake-nitro" aria-hidden="true"></span>
            ${wingmenHtml}
            <span class="tp-race-train-lead tp-race-train-lead-flip">
              ${renderF1CarSvg(entry.mascot, 'tp-race-mascot', { agent: entry.squad.lead.agent, slot: item.slot })}
              ${badgeHtml}
            </span>
          </div>
        `
      }

      const sq = item.squad
      const leadMascot = item.mascot
      const botName = normalizeBotName(sq.lead.botName)
      const isFilterDim =
        effectiveFilter.kind !== 'all' && !matchesLiveBotFilter(botName, effectiveFilter)

      const { pct, isWorking, isSprinting } = computeRaceSquadPct(sq, laneIdx, maxRate)
      const visualState = resolveRaceVisualState(sq)
      const isLeader = Boolean(leader && leader.lead.sessionKey === sq.lead.sessionKey)
      const flipBadge = shouldFlipRaceBadge(pct, false)
      const anchorLeft = !flipBadge && pct <= 18

      const stateCls =
        visualState === 'working'
          ? 'tp-race-sprinting'
          : visualState === 'thinking'
            ? 'tp-race-thinking'
            : visualState === 'blocked'
              ? 'tp-race-waiting tp-race-blocked'
              : 'tp-race-waiting'

      const badgeHtml = renderCarBadgeHtml({
        slot: item.slot,
        variant: 'track',
        state: visualState,
        msg
      })

      const subSummary =
        sq.subagents.length > 0
          ? ` (${msg.raceSubagentsShort(sq.subagents.length)}: ${sq.subagents
              .slice(0, 2)
              .map((c) => `${truncateRaceLabel(c.title, 12)} ${formatRate(c.liveOutRate)}`)
              .join(', ')}${sq.subagents.length > 2 ? ', …' : ''})`
          : ''
      const ratePart = isWorking ? formatRate(sq.totalRate) : msg.states[sq.lead.state]
      const workspaceLabel = formatRaceWorkspaceLabel(sq.lead)
      const ariaParts = [
        msg.raceCarNumberLabel(item.slot),
        botName ?? msg.raceManualWorkspace,
        truncateRaceLabel(sq.lead.title, 24),
        ratePart,
        workspaceLabel,
        subSummary.trim()
      ].filter(Boolean)
      const ariaLabel = ariaParts.join(' · ')

      const tipOwnerHtml = botName
        ? `<span class="tp-race-tip-bot">${escapeRaceHtml(botName)}</span>`
        : `<span class="tp-race-tip-manual">${escapeRaceHtml(msg.raceManualWorkspace)}</span>`
      const tipBadgeHtml = renderCarBadgeHtml({ slot: item.slot, variant: 'tip', msg })
      const tipMetaParts = [
        workspaceLabel,
        sq.subagents.length > 0 ? msg.raceSubagentsShort(sq.subagents.length) : ''
      ].filter(Boolean)
      const tipInnerHtml = `<span class="tp-race-tip-hdr"><span class="tp-race-tip-id">${tipBadgeHtml}${tipOwnerHtml}</span><span class="tp-race-tip-rate">${escapeRaceHtml(ratePart)}</span></span><span class="tp-race-tip-title">${escapeRaceHtml(truncateRaceLabel(sq.lead.title, 34))}</span>${tipMetaParts.length > 0 ? `<span class="tp-race-tip-meta">${escapeRaceHtml(tipMetaParts.join(' · '))}</span>` : ''}`

      if (pinnedTipSessionKey && pinnedTipSessionKey === sq.lead.sessionKey) {
        pinnedPortalHtml = tipInnerHtml
        const tipAlignCls = pct <= 36 ? ' tp-race-tip-left' : pct >= 64 ? ' tp-race-tip-right' : ''
        const placeBelowCls = laneIdx <= 1 ? ' tp-race-tip-below' : ''
        pinnedPortalCls = `tp-race-tip tp-race-tip-portal tp-race-tip-visible tp-race-tip-instant${tipAlignCls}${placeBelowCls}`
      }

      const visibleSubs = sq.subagents.slice(0, 3)
      const overflowCount = sq.subagents.length - visibleSubs.length
      const wingmenHtml =
        visibleSubs.length > 0
          ? `<span class="tp-race-ducklings" aria-hidden="true">${
              overflowCount > 0
                ? `<span class="tp-race-more" style="${slotCssVars}">+${overflowCount}</span>`
                : ''
            }${visibleSubs
              .map((child) => {
                const cm = mascotByKey.get(child.sessionKey) ?? leadMascot
                return `<span class="tp-race-duckling">${renderF1CarSvg(cm, 'tp-race-duckling-svg', { agent: child.agent, small: true, slot: item.slot, isOverflow: false })}</span>`
              })
              .join('')}</span>`
          : ''

      const wakeHtml = isSprinting
        ? `<span class="tp-race-wake tp-race-wake-fast" style="--tp-car-color:var(--tp-car-${colorIdx})" aria-hidden="true"></span>`
        : ''

      return `
        <div
          class="tp-race-runner tp-race-train ${stateCls}${flipBadge ? ' tp-race-flip-badge' : ''}${anchorLeft ? ' tp-race-anchor-left' : ''}${isFilterDim ? ' tp-filter-dim' : ''}"
          role="button"
          tabindex="0"
          data-race-agent-key="${escapeRaceHtml(sq.lead.sessionKey)}"
          data-car-slot="${item.slot}"
          data-lane-index="${laneIdx}"
          data-pct="${pct}"
          data-bot-kind="${botName ? 'bot' : 'manual'}"
          data-bot="${escapeRaceHtml(botName ?? '')}"
          aria-label="${escapeRaceHtml(ariaLabel)}"
          style="left:${pct}%;top:${laneCenterY}px;${slotCssVars}"
        >
          <span class="tp-race-tip-src" hidden>${tipInnerHtml}</span>
          ${wakeHtml}
          ${wingmenHtml}
          <span class="tp-race-train-lead${flipBadge ? ' tp-race-train-lead-flip' : ''}">
            ${isLeader ? `<span class="tp-race-crown" aria-hidden="true">${RACE_RUNNER_CROWN_SVG}</span>` : ''}
            ${renderF1CarSvg(leadMascot, sq.isOrphan ? 'tp-race-mascot tp-race-mascot-orphan' : 'tp-race-mascot', { agent: sq.lead.agent, slot: item.slot })}
            ${badgeHtml}
          </span>
        </div>
      `
    })
    .join('')

  const filterStripHtml =
    botGroups.length > 0
      ? `
        <div class="tp-bot-filter-strip" role="group" aria-label="${escapeRaceHtml(msg.raceFilterAriaLabel)}">
          <button
            type="button"
            class="tp-bot-chip${effectiveFilter.kind === 'all' ? ' active' : ''}"
            data-bot-filter-kind="all"
            data-bot-filter=""
            aria-pressed="${effectiveFilter.kind === 'all' ? 'true' : 'false'}"
          >
            <span>${escapeRaceHtml(msg.raceFilterAll)}</span>
            <span class="tp-bot-chip-count">${totalCount}</span>
          </button>
          ${botGroups
            .map((group) => {
              const isSelected =
                effectiveFilter.kind === 'bot' && effectiveFilter.botName === group.botName
              return `<button type="button" class="tp-bot-chip${isSelected ? ' active' : ''}" data-bot-filter-kind="bot" data-bot-filter="${escapeRaceHtml(group.botName)}" aria-pressed="${isSelected ? 'true' : 'false'}" title="${escapeRaceHtml(group.botName)}"><i class="tp-bot-mark-neutral" aria-hidden="true"></i><span class="tp-bot-chip-name">${escapeRaceHtml(group.botName)}</span><span class="tp-bot-chip-count">${group.count}</span></button>`
            })
            .join('')}
          ${
            manualCount > 0
              ? `<button type="button" class="tp-bot-chip tp-bot-chip-manual${effectiveFilter.kind === 'manual' ? ' active' : ''}" data-bot-filter-kind="manual" data-bot-filter="" aria-pressed="${effectiveFilter.kind === 'manual' ? 'true' : 'false'}"><i class="tp-bot-mark-neutral tp-bot-mark-manual" aria-hidden="true"></i><span>${escapeRaceHtml(msg.raceFilterManual)}</span><span class="tp-bot-chip-count">${manualCount}</span></button>`
              : ''
          }
        </div>
      `
      : ''

  return `
    <div class="tp-race-card" data-lane-count="${layout.laneCount}">
      <div class="tp-race-top">
        ${filterStripHtml || `<span class="tp-race-label">${trackTitle}</span>`}
        ${filterStripHtml ? `<span class="tp-race-label">${trackTitle}</span>` : ''}
      </div>
      <div class="tp-race-leader-row">
        ${leaderHtml}
      </div>
      <div class="tp-race-stage-wrap" data-race-stage-wrap="1">
        <div class="tp-race-stage${layout.scrollable ? ' tp-race-stage-scrollable' : ''}" data-race-stage="1" style="height:${layout.stageHeight}px">
          <div class="tp-race-stage-inner" style="height:${layout.innerHeight}px">
            <div class="tp-race-ticks" aria-hidden="true">
              <span class="tp-race-tick" style="left:25%"></span>
              <span class="tp-race-tick" style="left:50%"></span>
              <span class="tp-race-tick" style="left:75%"></span>
            </div>
            ${laneDividersHtml}
            <div class="tp-race-finish${anyFinishFlash ? ' tp-race-finish-flash' : ''}" aria-hidden="true"></div>
            <div class="tp-race-runoff" aria-hidden="true"></div>
            ${itemsHtml}
          </div>
        </div>
        <div class="${pinnedPortalCls}" data-race-tip-portal="1" role="tooltip" aria-hidden="${pinnedPortalHtml ? 'false' : 'true'}">${pinnedPortalHtml}</div>
      </div>
      <div class="tp-race-ruler" aria-hidden="true">
        <span>${escapeRaceHtml(msg.raceRulerStart)}</span>
        <span>25%</span>
        <span>50%</span>
        <span>75%</span>
        <span class="tp-race-ruler-finish">${escapeRaceHtml(msg.raceRulerFinish)} ${RACE_FLAG_ICON_SVG}</span>
      </div>
    </div>
  `
}
