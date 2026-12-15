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
  main: string
  dark: string
  light: string
  tint: string
}

export interface SessionMascot {
  species: MascotSpecies
  palette: MascotPalette
  accessory: MascotAccessory
  signature: string
}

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

export const MASCOT_PALETTES: readonly MascotPalette[] = [
  { id: 'amber', main: '#fbbf24', dark: '#d97706', light: '#fef3c7', tint: 'rgba(245, 158, 11, 0.16)' },
  { id: 'orange', main: '#fb923c', dark: '#ea580c', light: '#ffedd5', tint: 'rgba(249, 115, 22, 0.16)' },
  { id: 'mint', main: '#34d399', dark: '#059669', light: '#d1fae5', tint: 'rgba(16, 185, 129, 0.16)' },
  { id: 'sky', main: '#38bdf8', dark: '#0284c7', light: '#e0f2fe', tint: 'rgba(56, 189, 248, 0.16)' },
  { id: 'violet', main: '#c084fc', dark: '#9333ea', light: '#f3e8ff', tint: 'rgba(168, 85, 247, 0.16)' },
  { id: 'pink', main: '#f472b6', dark: '#db2777', light: '#fce7f3', tint: 'rgba(236, 72, 153, 0.16)' },
  { id: 'coral', main: '#fb7185', dark: '#e11d48', light: '#ffe4e6', tint: 'rgba(244, 63, 94, 0.16)' },
  { id: 'lime', main: '#a3e635', dark: '#65a30d', light: '#ecfccb', tint: 'rgba(132, 204, 22, 0.16)' }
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

const AGENT_LIVERY_ACCENTS: Record<AgentKind, string> = {
  claude: 'var(--tp-claude)',
  codex: 'var(--tp-codex)',
  antigravity: 'var(--tp-antigravity)',
  gemini: 'var(--tp-gemini)'
}

const HELMET_ACCENT_BY_ACCESSORY: Record<MascotAccessory, string> = {
  none: '#e6e9f0',
  headband: '#ef4444',
  goggles: '#38bdf8',
  leaf: '#34d399',
  bow: '#f472b6',
  headphones: '#fbbf24'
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

const RACE_BLOCKED_ICON_SVG =
  '<svg class="tp-race-chrome-ico tp-race-block-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.4L14 13H2L8 2.4z"/><path d="M8 6.4v3"/><circle cx="8" cy="11.2" r="0.65" fill="currentColor" stroke="none"/></svg>'

const RACE_DONE_CHECK_SVG =
  '<svg class="tp-race-chrome-ico tp-race-done-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3.2 8.4 6.6 11.8 12.8 4.4"/></svg>'

/**
 * Deterministically assigns a visually distinct livery/chassis identity to each active
 * runtime session key:
 * - <= 8 concurrent sessions: unique species/livery pattern
 * - 9..64 concurrent sessions: unique (species, palette)
 * - 65..384 concurrent sessions: unique (species, palette, accessory)
 */
export function assignSessionMascots(sessionKeys: string[]): Map<string, SessionMascot> {
  const uniqueSorted = Array.from(new Set(sessionKeys)).sort()
  const assigned = new Map<string, SessionMascot>()
  const usedSpecies = new Set<MascotSpecies>()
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

    // Tier 1: unique chassis/livery style
    if (usedSpecies.size < sLen) {
      for (let i = 0; i < sLen; i++) {
        const sp = MASCOT_SPECIES[(baseS + i) % sLen]
        if (!usedSpecies.has(sp)) {
          chosenSpecies = sp
          chosenPalette = MASCOT_PALETTES[(baseP + i) % pLen]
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
    usedSpeciesPalette.add(`${chosenSpecies}:${chosenPalette.id}`)
    usedFull.add(signature)
    assigned.set(key, {
      species: chosenSpecies,
      palette: chosenPalette,
      accessory: chosenAccessory,
      signature
    })
  }

  return assigned
}

function renderLiveryDecalSvg(species: MascotSpecies, light: string, dark: string): string {
  switch (species) {
    case 'shiba':
      return `<path d="M11 8.6 L34 9.5 L34 10.5 L11 11.4 Z" fill="#ffffff" fill-opacity="0.34"/>`
    case 'cat':
      return `<path d="M9 7.8 L33 9.1 L33 9.7 L9 8.6 Z" fill="${light}" fill-opacity="0.55"/><path d="M9 11.4 L33 10.3 L33 10.9 L9 12.2 Z" fill="${light}" fill-opacity="0.55"/>`
    case 'penguin':
      return `<path d="M12 6.2 L18 10 L12 13.8 L15.2 13.8 L21.2 10 L15.2 6.2 Z" fill="${light}" fill-opacity="0.5"/>`
    case 'frog':
      return `<path d="M9 6.6 L25 7.4 L22 10 L25 12.6 L9 13.4 Z" fill="${dark}" fill-opacity="0.42"/><path d="M13 9.2 L34 9.7 L34 10.3 L13 10.8 Z" fill="#ffffff" fill-opacity="0.32"/>`
    case 'bunny':
      return `<path d="M24 7.4 L34.5 9.4 L34.5 10.6 L24 12.6 Z" fill="${light}" fill-opacity="0.52"/>`
    case 'bear':
      return `<rect x="11" y="6.2" width="3.2" height="7.6" rx="1" fill="${dark}" fill-opacity="0.5"/><path d="M15 9.1 L34 9.6 L34 10.4 L15 10.9 Z" fill="#ffffff" fill-opacity="0.3"/>`
    case 'fox':
      return `<path d="M8 7.5 L16 5.8 L24 7.5 L16 8.6 Z" fill="${light}" fill-opacity="0.45"/><path d="M8 12.5 L16 14.2 L24 12.5 L16 11.4 Z" fill="${light}" fill-opacity="0.45"/>`
    case 'duck':
      return `<circle cx="29" cy="10" r="1.4" fill="${light}" fill-opacity="0.72"/><path d="M10 9.1 L26 9.5 L26 10.5 L10 10.9 Z" fill="#ffffff" fill-opacity="0.3"/>`
  }
}

/**
 * Renders a crisp top-down F1 formula race car SVG (`viewBox="0 0 40 20"`).
 * Distinct liveries, front/rear wings, slick tires, sculpted sidepods, cockpit halo, and helmet.
 */
export function renderF1CarSvg(
  mascot: SessionMascot,
  className = 'tp-race-mascot',
  options?: { agent?: AgentKind; small?: boolean }
): string {
  const main = mascot.palette.main
  const wingAccent = options?.agent ? AGENT_LIVERY_ACCENTS[options.agent] : mascot.palette.dark
  const light = mascot.palette.light
  const dark = mascot.palette.dark
  const helmetColor = HELMET_ACCENT_BY_ACCESSORY[mascot.accessory] ?? '#e6e9f0'
  const decal = options?.small ? '' : renderLiveryDecalSvg(mascot.species, light, dark)

  return `<svg class="${escapeRaceHtml(className)} tp-f1-car-svg" viewBox="0 0 40 20" fill="none" aria-hidden="true"><rect x="2" y="2.4" width="3.8" height="15.2" rx="1.1" fill="${wingAccent}"/><rect x="7.2" y="1" width="6.4" height="3.8" rx="1.2" fill="#1e2430" stroke="var(--tp-car-tire-stroke, #475569)" stroke-width="0.75"/><rect x="7.2" y="15.2" width="6.4" height="3.8" rx="1.2" fill="#1e2430" stroke="var(--tp-car-tire-stroke, #475569)" stroke-width="0.75"/><path d="M5.2 7 L14 4.5 L27 6.8 L37 9 L37 11 L27 13.2 L14 15.5 L5.2 13 Z" fill="${main}"/>${decal}<ellipse cx="19" cy="10" rx="4.2" ry="2.2" fill="#0d0f14"/><circle cx="19.6" cy="10" r="1.45" fill="${helmetColor}"/><rect x="25.4" y="1.4" width="5.8" height="3.4" rx="1.1" fill="#1e2430" stroke="var(--tp-car-tire-stroke, #475569)" stroke-width="0.75"/><rect x="25.4" y="15.2" width="5.8" height="3.4" rx="1.1" fill="#1e2430" stroke="var(--tp-car-tire-stroke, #475569)" stroke-width="0.75"/><path d="M35 2.8 L38.6 4.2 L38.6 15.8 L35 17.2 L35.8 10 Z" fill="${wingAccent}"/></svg>`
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
  pct: number
  laneIndex: number
}

export interface FinishingRacerEntry {
  squad: RaceSquad
  mascot: SessionMascot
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
    // Racing zone capped at 72% (nose ~77%) so active leaders keep a clean gap before the 83% checkered line
    pct = Math.round(18 + Math.min(1, sq.totalRate / maxRate) * 54)
  } else if (isWorking) {
    pct = 24 + ((idx * 7) % 18)
  } else {
    pct = 10 + ((idx * 5) % 10)
  }
  return { pct, isWorking, isSprinting }
}

export function computeLaneTopPct(idx: number, totalCount: number): number {
  if (totalCount <= 1) return 52
  if (totalCount === 2) return idx === 0 ? 36 : 68
  const slots = [30, 66, 48]
  return slots[idx % slots.length]
}

export function reconcileFinishingRacers(params: {
  prevActive: ReadonlyMap<string, ActiveRaceSnapshotEntry>
  nextSquads: readonly RaceSquad[]
  nextMascotByKey: ReadonlyMap<string, SessionMascot>
  nextAllAgents: readonly LiveAgentCard[]
  disabledAgents?: readonly AgentKind[]
  existingFinishing: ReadonlyMap<string, FinishingRacerEntry>
  nowMs: number
  reducedMotion: boolean
  documentHidden: boolean
}): {
  finishing: Map<string, FinishingRacerEntry>
  nextActive: Map<string, ActiveRaceSnapshotEntry>
  nextTransitionDelayMs: number | null
} {
  const {
    prevActive,
    nextSquads,
    nextMascotByKey,
    nextAllAgents,
    disabledAgents = [],
    existingFinishing,
    nowMs,
    reducedMotion,
    documentHidden
  } = params

  const disabledSet = new Set<AgentKind>(disabledAgents)
  const maxRate = Math.max(...nextSquads.map((sq) => sq.totalRate), 60)
  const nextActive = new Map<string, ActiveRaceSnapshotEntry>()
  nextSquads.forEach((sq, idx) => {
    const mascot = nextMascotByKey.get(sq.lead.sessionKey)
    if (!mascot) return
    const { pct } = computeRaceSquadPct(sq, idx, maxRate)
    nextActive.set(sq.lead.sessionKey, { squad: sq, mascot, pct, laneIndex: idx })
  })

  const finishing = new Map<string, FinishingRacerEntry>()
  if (documentHidden) {
    return { finishing, nextActive, nextTransitionDelayMs: null }
  }

  for (const [key, entry] of existingFinishing.entries()) {
    if (nextActive.has(key) || disabledSet.has(entry.squad.lead.agent)) continue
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
    if (nextActive.has(key) || finishing.has(key)) continue
    if (disabledSet.has(prev.squad.lead.agent)) continue
    if (doneKeys.has(key)) {
      finishing.set(key, {
        squad: prev.squad,
        mascot: prev.mascot,
        startPct: Math.min(82, Math.max(10, prev.pct)),
        laneIndex: prev.laneIndex,
        startedAtMs: nowMs,
        reducedMotion
      })
    }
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

  return { finishing, nextActive, nextTransitionDelayMs }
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
      parts.push(`${entry.squad.lead.sessionKey}:${st.phase}:${entry.startedAtMs}`)
    }
  }
  return parts.sort().join('|')
}

export function buildActiveRaceSquads(
  agents: LiveAgentCard[],
  subagents: LiveAgentCard[]
): {
  squads: RaceSquad[]
  mascotByKey: Map<string, SessionMascot>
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
    return { squads: [], mascotByKey: new Map(), totalActiveCount: 0 }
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

  // Assign unique chassis/palette to each squad lead
  const mascotByKey = assignSessionMascots(squads.map((sq) => sq.lead.sessionKey))

  // Children inherit their lead's chassis & palette and receive distinct helmet accents
  for (const sq of squads) {
    const leadMascot = mascotByKey.get(sq.lead.sessionKey)
    if (!leadMascot || sq.subagents.length === 0) continue
    const childAccessories = MASCOT_ACCESSORIES.filter((acc) => acc !== leadMascot.accessory)
    const stableChildren = [...sq.subagents].sort((a, b) => a.sessionKey.localeCompare(b.sessionKey))
    stableChildren.forEach((child, idx) => {
      const acc = childAccessories[idx % childAccessories.length] ?? leadMascot.accessory
      mascotByKey.set(child.sessionKey, {
        species: leadMascot.species,
        palette: leadMascot.palette,
        accessory: acc,
        signature: `${leadMascot.species}:${leadMascot.palette.id}:${acc}`
      })
    })
  }

  return { squads, mascotByKey, totalActiveCount: activeCards.length }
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

export function renderSessionRaceTrackHtml(
  squads: RaceSquad[],
  mascotByKey: Map<string, SessionMascot>,
  formatRate: (rate: number) => string,
  msg: UiMessages,
  activeFilter: LiveBotFilter = { kind: 'all' },
  pinnedTipSessionKey: string | null = null,
  finishingEntries: readonly FinishingRacerEntry[] = [],
  nowMs = Date.now()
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

  const leaderSuffix = leader && leader.subagents.length > 0 ? ` (+${leader.subagents.length})` : ''
  const leaderBotName = leader ? normalizeBotName(leader.lead.botName) : null
  const leaderBotPill = leaderBotName ? renderBotPillHtml(leaderBotName, 'tp-bot-pill-xs') : ''
  const leaderTitleAttr = leader
    ? leaderBotName
      ? `${leaderBotName} · ${leader.lead.title}`
      : leader.lead.title
    : ''
  const leaderHtml = leader
    ? `<span class="tp-race-leader" title="${escapeRaceHtml(leaderTitleAttr)}">${RACE_CROWN_ICON_SVG}${leaderBotPill}<span class="tp-race-leader-text">${escapeRaceHtml(truncateRaceLabel(leader.lead.title, 15))}${leaderSuffix} · ${escapeRaceHtml(formatRate(leader.totalRate))}</span></span>`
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

  const totalTrackSlots = squads.length + activeFinishing.length

  const runnersHtml = squads
    .map((sq, idx) => {
      const leadMascot = mascotByKey.get(sq.lead.sessionKey)
      if (!leadMascot) return ''

      const botName = normalizeBotName(sq.lead.botName)
      const botTone = botName ? getBotToneIndex(botName) : null
      const isFilterDim =
        effectiveFilter.kind !== 'all' && !matchesLiveBotFilter(botName, effectiveFilter)

      const { pct, isWorking, isSprinting } = computeRaceSquadPct(sq, idx, maxRate)
      const isLeader = Boolean(leader && leader.lead.sessionKey === sq.lead.sessionKey)
      const laneTopPct = computeLaneTopPct(idx, totalTrackSlots)

      const stateCls = isSprinting
        ? 'tp-race-sprinting'
        : isWorking
          ? 'tp-race-thinking'
          : sq.lead.state === 'blocked'
            ? 'tp-race-waiting tp-race-blocked'
            : 'tp-race-waiting'

      const emoteHtml = isSprinting
        ? ''
        : isWorking
          ? `<span class="tp-race-emote tp-race-emote-thinking" aria-hidden="true">${RACE_THINKING_ICON_SVG}<span class="tp-race-emote-txt">${escapeRaceHtml(msg.raceThinkBadge)}</span></span>`
          : sq.lead.state === 'blocked'
            ? `<span class="tp-race-emote tp-race-emote-blocked" aria-hidden="true">${RACE_BLOCKED_ICON_SVG}<span class="tp-race-emote-txt">${escapeRaceHtml(msg.raceBlockedBadge)}</span></span>`
            : `<span class="tp-race-emote tp-race-emote-waiting" aria-hidden="true">${RACE_WAITING_ICON_SVG}<span class="tp-race-emote-txt">${escapeRaceHtml(msg.raceWaitBadge)}</span></span>`

      const thinkRingHtml =
        !isSprinting && isWorking ? '<span class="tp-race-think-ring" aria-hidden="true"></span>' : ''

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
        botName ?? msg.raceManualWorkspace,
        truncateRaceLabel(sq.lead.title, 24),
        ratePart,
        workspaceLabel,
        subSummary.trim()
      ].filter(Boolean)
      const ariaLabel = ariaParts.join(' · ')
      const tipAlignCls = pct <= 36 ? ' tp-race-tip-left' : pct >= 64 ? ' tp-race-tip-right' : ''
      const tipInstantCls =
        pinnedTipSessionKey && pinnedTipSessionKey === sq.lead.sessionKey
          ? ' tp-race-tip-instant'
          : ''

      const tipHeaderOwner = botName
        ? renderBotPillHtml(botName, 'tp-bot-pill-tip')
        : `<span class="tp-race-tip-manual">${escapeRaceHtml(msg.raceManualWorkspace)}</span>`
      const tipMetaParts = [
        workspaceLabel,
        sq.subagents.length > 0 ? msg.raceSubagentsShort(sq.subagents.length) : ''
      ].filter(Boolean)
      const tipHtml = `
        <span class="tp-race-tip${tipAlignCls}${tipInstantCls}" role="tooltip">
          <span class="tp-race-tip-hdr">${tipHeaderOwner}<span class="tp-race-tip-rate">${escapeRaceHtml(ratePart)}</span></span>
          <span class="tp-race-tip-title">${escapeRaceHtml(truncateRaceLabel(sq.lead.title, 28))}</span>
          ${tipMetaParts.length > 0 ? `<span class="tp-race-tip-meta">${escapeRaceHtml(tipMetaParts.join(' · '))}</span>` : ''}
        </span>
      `

      const visibleSubs = sq.subagents.slice(0, 3)
      const overflowCount = sq.subagents.length - visibleSubs.length
      const wingmenHtml =
        visibleSubs.length > 0
          ? `<span class="tp-race-ducklings" aria-hidden="true">${
              overflowCount > 0
                ? `<span class="tp-race-more" style="--tp-race-more-bg:${leadMascot.palette.dark}">+${overflowCount}</span>`
                : ''
            }${visibleSubs
              .map((child) => {
                const cm = mascotByKey.get(child.sessionKey) ?? leadMascot
                return `<span class="tp-race-duckling">${renderF1CarSvg(cm, 'tp-race-duckling-svg', { agent: child.agent, small: true })}</span>`
              })
              .join('')}</span>`
          : ''

      const wakeHtml = isWorking
        ? `<span class="tp-race-wake${isSprinting ? ' tp-race-wake-fast' : ''}${botTone !== null ? ` tp-bot-tone-${botTone}` : ''}" style="--tp-car-color:${leadMascot.palette.main}" aria-hidden="true"></span>`
        : ''
      const botPinHtml =
        botTone !== null
          ? `<span class="tp-race-bot-pin tp-bot-tone-${botTone}" aria-hidden="true"></span>`
          : ''

      return `
        <div
          class="tp-race-runner tp-race-train ${stateCls}${botTone !== null ? ` tp-bot-tone-${botTone}` : ''}${isFilterDim ? ' tp-filter-dim' : ''}"
          role="button"
          tabindex="0"
          data-race-agent-key="${escapeRaceHtml(sq.lead.sessionKey)}"
          data-bot-kind="${botName ? 'bot' : 'manual'}"
          data-bot="${escapeRaceHtml(botName ?? '')}"
          aria-label="${escapeRaceHtml(ariaLabel)}"
          style="left:${pct}%;top:${laneTopPct}%"
        >
          ${tipHtml}
          ${wakeHtml}
          ${wingmenHtml}
          <span class="tp-race-train-lead">
            ${thinkRingHtml}
            ${isLeader ? `<span class="tp-race-crown" aria-hidden="true">${RACE_RUNNER_CROWN_SVG}</span>` : ''}
            ${emoteHtml}
            ${renderF1CarSvg(leadMascot, sq.isOrphan ? 'tp-race-mascot tp-race-mascot-orphan' : 'tp-race-mascot', { agent: sq.lead.agent })}
            ${botPinHtml}
          </span>
        </div>
      `
    })
    .join('')

  const finishingHtml = activeFinishing
    .map(({ entry, state }, fIdx) => {
      const laneTopPct = computeLaneTopPct(entry.laneIndex + fIdx, totalTrackSlots)
      const visibleSubs = state.phase !== 'fadeout' ? entry.squad.subagents.slice(0, 3) : []
      const wingmenHtml =
        visibleSubs.length > 0
          ? `<span class="tp-race-ducklings" aria-hidden="true">${visibleSubs
              .map(
                (child) =>
                  `<span class="tp-race-duckling">${renderF1CarSvg(entry.mascot, 'tp-race-duckling-svg', { agent: child.agent, small: true })}</span>`
              )
              .join('')}</span>`
          : ''
      const badgeHtml =
        state.phase !== 'boost'
          ? `<span class="tp-race-emote tp-race-emote-done" aria-hidden="true">${RACE_DONE_CHECK_SVG}<span class="tp-race-emote-txt">${escapeRaceHtml(msg.raceDoneBadge)}</span></span>`
          : ''
      const sparksHtml = state.showSparks
        ? SPARK_VECTORS.map(
            (v) =>
              `<span class="tp-race-spark" style="top:${laneTopPct}%;--dx:${v.dx};--dy:${v.dy}" aria-hidden="true"></span>`
          ).join('')
        : ''

      return `
        ${sparksHtml}
        <div
          class="tp-race-runner tp-race-train tp-race-finishing tp-race-phase-${state.phase}${entry.reducedMotion ? ' tp-race-reduced' : ''}"
          data-race-finishing-key="${escapeRaceHtml(entry.squad.lead.sessionKey)}"
          data-finish-phase="${state.phase}"
          aria-hidden="true"
          style="left:${state.posPct}%;top:${laneTopPct}%;--tp-finish-start:${entry.startPct}%;--tp-finish-delay:-${state.elapsedMs}ms"
        >
          <span class="tp-race-wake tp-race-wake-nitro" aria-hidden="true"></span>
          ${wingmenHtml}
          <span class="tp-race-train-lead">
            ${badgeHtml}
            ${renderF1CarSvg(entry.mascot, 'tp-race-mascot', { agent: entry.squad.lead.agent })}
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
              return `<button type="button" class="tp-bot-chip tp-bot-tone-${group.tone}${isSelected ? ' active' : ''}" data-bot-filter-kind="bot" data-bot-filter="${escapeRaceHtml(group.botName)}" aria-pressed="${isSelected ? 'true' : 'false'}" title="${escapeRaceHtml(group.botName)}"><i class="tp-bot-dot" aria-hidden="true"></i><span class="tp-bot-chip-name">${escapeRaceHtml(group.botName)}</span><span class="tp-bot-chip-count">${group.count}</span></button>`
            })
            .join('')}
          ${
            manualCount > 0
              ? `<button type="button" class="tp-bot-chip tp-bot-chip-manual${effectiveFilter.kind === 'manual' ? ' active' : ''}" data-bot-filter-kind="manual" data-bot-filter="" aria-pressed="${effectiveFilter.kind === 'manual' ? 'true' : 'false'}"><i class="tp-bot-dot tp-bot-dot-manual" aria-hidden="true"></i><span>${escapeRaceHtml(msg.raceFilterManual)}</span><span class="tp-bot-chip-count">${manualCount}</span></button>`
              : ''
          }
        </div>
      `
      : ''

  return `
    <div class="tp-race-card">
      <div class="tp-race-top">
        ${filterStripHtml || `<span class="tp-race-label">${trackTitle}</span>`}
        ${filterStripHtml ? `<span class="tp-race-label">${trackTitle}</span>` : ''}
      </div>
      <div class="tp-race-leader-row">
        ${leaderHtml}
      </div>
      <div class="tp-race-stage">
        <div class="tp-race-ticks" aria-hidden="true">
          <span class="tp-race-tick" style="left:21%"></span>
          <span class="tp-race-tick" style="left:43%"></span>
          <span class="tp-race-tick" style="left:65%"></span>
        </div>
        <div class="tp-race-road${anyMoving ? '' : ' tp-race-road-paused'}"></div>
        <div class="tp-race-finish${anyFinishFlash ? ' tp-race-finish-flash' : ''}" aria-hidden="true"></div>
        <div class="tp-race-runoff" aria-hidden="true"></div>
        ${runnersHtml}
        ${finishingHtml}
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
