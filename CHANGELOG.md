# Changelog

All notable changes to Token Pulse are documented in this file.

## [0.4.0] - 2026-12-22

### Added

- **v2 Apple Liquid Glass Light & Dark themes (`glass-light` / `glass-dark`)**: Added dual-mode optical light-field canvases with sculpted translucent surfaces, specular top/edge highlights, and full WCAG 2.2 AA contrast tokens across **Live**, **Sessions**, **Stats**, **Quotas**, and **Live I/O** detail views (#53).
- **Unified 5-theme header menu & legacy setting migration**: Expanded the header theme dropdown (`PanelTheme`) to 5 explicit options — **Follow Orca**, **Liquid Glass · Light**, **Liquid Glass · Dark**, **Terminal**, and **Low-Vision 3A** — persisted via `storage:own` (`tp.theme.v1`) with backward-compatible `'glass' -> 'glass-dark'` migration in both worker storage and legacy `localStorage` (#53).
- **Floating 4-Tab water-drop capsule & Chromium edge-only refraction**: Styled the 4-tab navigation in Liquid Glass modes as a floating translucent pill with an elastic spring-animated active thumb (`rAF` reflow guard) and a Chromium edge-only SVG refraction filter (`#lg-edge-refract`) while gating race tooltip `backdrop-filter` on visible state (#53).
- **Frosted ice-groove F1 Live Race track & 8 high-contrast racing cars**: Added an ice-groove translucent F1 track surface with 8 calibrated high-contrast car colors tuned for both Liquid Glass Light and Liquid Glass Dark backgrounds (#53).
- **6-locale i18n, accessibility fallbacks & test coverage**: Localized all 5 theme labels and descriptions across `zh-TW`, `zh-CN`, `en`, `ja`, `ko`, and `cs`, added `prefers-reduced-motion` animation cascade and `forced-colors` border fallbacks, and added `src/apple-liquid-glass.test.ts` (bringing the suite to 228 tests) (#53).

### Notes

- **Rollback note**: No manifest capabilities (still 6) or settings changed in `v0.4.0`; rolling back is a clean `git revert`.

## [0.3.4] - 2026-12-21

### Changed

- **Scheme A cross-plugin semantic color alignment & full WCAG 2.2 AA/AAA contrast across all 4 themes**: Unified Working / Live primary accent (`#38bdf8` Dark 8.95:1 AAA / `#0369a1` Light 5.67:1 AA / `#5ce1ff` Terminal 12.60:1 AAA / `#7dd3fc` 3A 12.60:1 AAA), Waiting / Thinking (`#a78bfa` / `#7e22ce` / `#c4b5fd` / `#d8b4fe`), Quota Warn (`#fb923c` / `#b45309` / `#ffb86c` / `#fde047`), Quota OK (`#34d399` / `#047857` / `#39ff88` / `#6ee7b7`), Blocked / Quota Crit (`#fb7185` / `#be123c` / `#ff8da1` / `#fda4af`), and Done (`#7c8ba1` / `#475569` / `#8eb89f` / `#cbd5e1`) to match Bot Fleet's Orca action semantics (#51). Switched `.tp-rate-thinking` and thinking rows off dark `#a855f7` to `--tp-status-waiting`, removed text-container `opacity` dimming (`0.62`/`0.85`/`0.78`) in favor of explicit semantic tokens, upgraded 3A `--tp-car-2` to `#fda4af` (`9.37:1` AAA on `#18181b` hover), unified the 3A focus ring to `2.5px #fde047` + `1px #000` inner isolation, moved `.tp-race-finish-flash` glow to `--tp-race-finish-glow`, and added thin scrollbars for `.tp-race-stage-scrollable` (#51).
- **WCAG 2.2 AA `2.5.8` `>=24×24px` interactive hit targets**: Expanded `.tp-focus-term-btn`, `.tp-scope-btn`, `.tp-bot-chip`, `.tp-io-back-btn`, `.tp-quota-refresh-btn`, and `.tp-footer-sync-btn` to `>=24×24 CSS px` outside Low-Vision 3A without bloating compact vertical layout (#51).
- **CJK typography, Sessions/Stats cleanup, and 6-locale i18n hygiene**: Added locale-specific CJK sans and monospace font fallbacks (`zh-TW`/`zh-HK`/`zh-Hant`, `zh-CN`/`zh-Hans`, `ja`, `ko`, inherited by Terminal mode), applied `letter-spacing: 0`, `line-height: 1.5` on multi-line titles, and `line-break: strict` for CJK locales, lifted label/metadata font-size floor to `10.5–11px`, fixed `${countdown} 後重置` spacing, localized `Loading…` (`loadingLabel`) and `aria-label="Back"` (`backAriaLabel`), removed all unused dead i18n keys, deduplicated Sessions Hero (removing duplicate right-side count and redundant default sort subtitle), and padded the Stats worktree subtitle with `.tp-stats-worktree-sub` (`4px 14px`) (#51).
- **Accessible card structure, keyboard navigation, non-color quota marks, and Live I/O reduced motion**: Dismantled nested interactive buttons in Live rows by replacing `role="button"` card containers with a sibling stretched `<button class="tp-live-card-trigger">` and sibling `.tp-focus-term-btn` (preserving `getSelection()` drag-select protection), switched Stats period/scope/breakdown controls to `role="group"` + `aria-pressed`, added roving `tabindex` + `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard navigation on `.tp-nav`, added `role="alert"` on quota errors and a deferred `#tp-live-status` `aria-live="polite"` status region, restored `:focus-visible` outlines on `.tp-collapse-summary`/`.tp-io-back-btn`/`.tp-quota-refresh-btn`/`.tp-footer-sync-btn`, added non-color `⚠` / `!` marks on `warn`/`crit` quotas across all themes, marked decorative quota arc SVGs `aria-hidden="true"` without hidden `<text>`, and skipped 60fps rAF waveform interpolation in favor of 1s discrete polling under `prefers-reduced-motion` and Low-Vision 3A (#51).

### Added

- **`storage:own` panel theme persistence with legacy migration & WCAG/a11y test suite**: Added worker `theme.set` (`tp.theme.v1`) backed by the existing `storage:own` capability (zero new manifest permissions) with automatic backward-compatible migration from `localStorage['tp.theme']`, plus `src/uiux-top5-scheme-a.test.ts` validating Scheme A contrast ratios, `>=24×24px` targets, CJK/i18n parity, non-nested buttons, keyboard nav, delayed `aria-live` announcements, and reduced-motion Live I/O behavior (#51).

### Notes

- **Rollback note**: No manifest capabilities (still 6) or settings changed in `v0.3.4`; rolling back is a clean `git revert`.

## [0.3.3] - 2026-12-21

### Changed

- **Live Race dynamic multi-lane redesign (`Scheme A`) with sticky zero-collision `[1]`–`[8]` badges**: Replaced fixed-height multi-row lane sharing and `hash % N` car coloring with a 1-car-per-horizontal-lane track (`46px`–`152px`, Low-Vision 3A `52px`–`184px`; vertically scrollable at `7+` lanes with `scrollTop` preserved across 1-second snapshot refreshes) backed by a sticky slot pool (`reconcileRaceSlots` in `src/panel/race.ts`). Active sessions keep stable numbers and WCAG-verified colors across 1s TPS re-ranks (`1`–`8` 100% zero collision; `9+` overflow uses hollow thick-border inverted badges and double diagonal chassis stripes), hold their original slot and lane throughout the 5.2s/1.4s checkered finish animation (recycling immediately on the expiry frame), and match 1:1 with the top Leader readout and bottom Session list Line 1 badges (with hollow `↳ N·a` wingman badges and neutral `✓` chips for completed rows) (#49).
- **Orthogonal visual channels & dark/Terminal/3A F1 wheel and wing contrast upgrade**: Removed floating `THINK` bubbles (`tp-race-emote`), purple radar halos (`tp-race-think-ring`), rainbow car bot pins (`tp-race-bot-pin`), multi-color F1 wing accents, and duplicate Line 2 mini-cars/agent dots. Replaced them with compact inline car state indicators (`working` clean `[N]`, `thinking` `22%–28%` band + `[N •••]` / 3A `THK`, `waiting` `8%–16%` band + dashed outline `[N ⏸]` / 3A `WAIT`, `blocked` `12%–18%` band + high-alert outline `[N ▲]` / 3A `BLK`, and right-edge-safe flipped `✓ DONE` on finish), neutral-marked Orcabot filter chips, clean Line 2 provider logos, `>= 70%` automatic badge flipping, and theme-aware high-contrast F1 tire fills, silver/mint/pure-white rim strokes, tread highlights, suspension axles, and wing outlines so cars remain crisp on `#111620`, `#0d141b`, and `#08080a` dark tracks (#49).
- **Bidirectional hover/focus spotlight with external tooltip portal & full `:focus-visible` restoration**: Mounted `tp-race-tip-portal` outside `.tp-race-stage` so hovering or focusing either a top track car or a bottom Session/subagent row spotlights both (`scale(1.12)` / `scale(1.14)`, `3px` car-colored rail tint, or non-opacity dashed dimming + `2px` outline in Low-Vision 3A) and pops an unclipped summary card without hijacking scroll. Preserved direct click-to-open Live I/O detail and `stopPropagation` terminal focus buttons, and replaced all `outline: none` rules in `src/panel/styles.css` with `>= 2px` high-contrast `:focus-visible` outlines (`#fde047` in 3A) (#49).

### Added

- **6-locale Live Race i18n & test coverage**: Added `raceCarNumberLabel` and `raceAaaStateShort` across `zh-TW`, `zh-CN`, `en`, `ja`, `ko`, and `cs` (`src/panel/i18n.ts`), plus `src/live-race-redesign.test.ts` covering sticky slot retention/recycling, `9+` overflow, dynamic lane heights, state zones, flip boundaries, 4-theme hardware tokens, tooltip portal interaction, and scrollable track `scrollTop` preservation (#49).

### Notes

- **Rollback note**: No manifest capabilities (still 6), settings, or worker storage schemas changed in `v0.3.3`; rolling back is a clean `git revert`.

## [0.3.2] - 2026-12-21

### Fixed

- **Codex multi-rollout session usage merging across Stats and Quotas**: Replaced single-winner session deduplication with a shared side-effect-free `mergeSessionTranscriptStates` helper used by both `src/aggregator.ts` (`enrichSessions`) and `src/quotas.ts` (`computeLocalRollingUsage`) so Codex sessions spanning multiple rollout files merge non-overlapping turns consistently without double-counting duplicate copies, overlapping prefixes, or cross-file replayed heartbeats. Handles cumulative counter resets via deterministic usage-fingerprint disambiguation, preserves `I-5` compacted single-winner safety while keeping strictly non-overlapping distinct Codex rollout segments (including persisting `createdAtMs` for compacted Codex entries in `historicalSessions.v7` with conservative fallback for legacy caches), and updates `extractCodexUuidFromFilename` to parse `.jsonl.zst` and `rollout-<ts>-<sessionId>_<rolloutId>` filenames (#46).
- **Bounded streaming `.jsonl.zst` cold Codex rollout support**: Added zero-dependency Zstandard decompression in `src/scanner.ts` via native `node:zlib` (`createZstdDecompress` / `zstdDecompressSync`) with runtime feature detection and graceful single-warning fallback on older runtimes. Supports single-frame and concatenated multi-frame `.jsonl.zst` rollouts, enforces both 16 MiB per-line and 256 MiB per-file decompressed limits with safe stream teardown and cancel/disable race guards, prefers same-directory `.jsonl` siblings without redundant decompression, explicitly skips `.jsonl.zst` during `pollHotFiles` for sub-millisecond live polling, and reuses `historicalSessions.v7` `isUnchangedState` caching so cold archives are not re-decompressed across scans (#47).

### Notes

- **Rollback note**: No manifest capabilities (still 6), settings, UI panels, or external dependencies changed in `v0.3.2`; rolling back is a clean `git revert`.

## [0.3.1] - 2026-12-15

### Added

- **Header icon-only theme switcher dropdown (`Follow Orca` / `Terminal` / `Low-Vision 3A`)**: Added a compact icon-only theme dropdown in the top-right header (`src/panel/app.ts`, `src/panel/styles.css`, `src/panel/race.ts`) to switch on demand between **Follow Orca** (automatically synced with Orca's dark/light appearance), **Terminal** (fixed dark charcoal monospace telemetry monitor), and **Low-Vision 3A** (pure `#000000` high-contrast dark mode achieving WCAG AAA `11.11:1`–`21.0:1` contrast ratios, enlarged typography, reduced motion, and explicit text status tags so state never relies on color alone), persisted via `localStorage` (`tp.theme`) and applied synchronously on module load (`data-tp-theme`) for CSP-safe zero-FOUC rendering across narrow `360px` and `640px` layouts (#42).
- **6-locale theme i18n & unit test coverage**: Localized all theme menu labels, descriptions, tooltips, and Low-Vision 3A status tags across `zh-TW`, `zh-CN`, `en`, `ja`, `ko`, and `cs` (`src/panel/i18n.ts`), and added `src/theme-switcher.test.ts` (#42).

### Changed

- **Refreshed showcase screenshots**: Updated README and directory showcase screenshots to reflect the `v0.3.0` de-carded UI and F1 Live Race track (#41).

### Notes

- **Rollback note**: No manifest capabilities (still 6) or persisted worker storage schemas changed in `v0.3.1`; rolling back is a clean `git revert`.

## [0.3.0] - 2026-12-11

### Changed

- **Full 4-tab de-carded hairline telemetry redesign (`Live`, `Sessions`, `Stats`, `Quotas` & Live I/O detail)**: Replaced nested rounded boxes and metadata pill clutter with flat full-bleed layouts, `1px` hairline dividers, `2px` left status/agent accent rails, compact `34px` sticky 4-tab navigation, right-aligned `tabular-nums` metrics, native block-level `…` metadata truncation at 360px narrow width, and full native dark + `html.light` Orca CSS variable support (#39).
- **Frameless top-down F1 Live Race track & 4-phase checkered finish animation**: Upgraded the Live Race strip in `src/panel/race.ts` to a borderless asphalt track with top-down F1 formula race car SVGs, miniature F1 subagent wingmen (up to 3 + `+N` overflow), distinct `working` / `thinking` (violet radar halo) / `waiting` / `blocked` indicators, text-underline Orcabot filters, and a dedicated scale ruler below the track. Added a data-driven 4-phase checkered finish state machine (`boost` → `flash` + sparks → `coast` → `fadeout`, 5.2s TTL) with `prefers-reduced-motion` support and `document.hidden` / `pagehide` timer cleanup (#39).
- **Sessions cost-focus layout & `TODAY` / `EARLIER` time grouping**: Redesigned the Sessions tab with a frameless workspace cost header, single-line text-underline scope/sort/source switches, `TODAY` and `EARLIER` grouping under `Newest` sort (preserving global cost ordering under `Cost` sort), inline 3-color micro-bars, and non-truncating relative timestamps (#39).
- **Stats chart-first layout, 50/50 mix split & horizontal ranked bars**: Reordered Stats to surface the dual-focus Cost/Token header directly above the frameless hourly/daily stacked bar chart, followed by a 50/50 `TOKEN MIX` / `SOURCE MIX` split band (expanding `TOKEN MIX` full width when single-source) and horizontal ranked breakdown bars across `Agent`, `Model`, `Project`, and `Orcabot` (#39).
- **Quotas unified compact horizontal 240° micro-arc gauges**: Unified Codex, Antigravity model pools, and Claude onto frameless horizontal 240° micro-arc gauge modules with severity-colored percentages and reset countdowns, clean separate `Local 5h` / `7d` and `Accounts` rows, and frameless degraded `Local only` charts and reset credits (#39).

### Added

- **6-locale i18n parity & UI redesign test suite**: Localized all 10 new UI strings (`TODAY`/`EARLIER`, `TOKEN MIX`/`SOURCE MIX`, F1 race ruler and state badges) across `zh-TW`, `zh-CN`, `en`, `ja`, `ko`, and `cs`, and added `src/ui-redesign-f1.test.ts` covering F1 SVGs, 4-phase finish state transitions, TTL cleanup, Sessions grouping, Quotas gauges, and 6-locale parity (#39).

### Notes

- **Rollback note**: No manifest capabilities (still 6) or persisted storage schemas changed in `v0.3.0`; rolling back is a clean `git revert`.

## [0.2.16] - 2026-12-10

### Added

- **DeepSeek online & offline model pricing**: Added `deepseek` catalog ingestion to both `models.dev` and OpenRouter sync parsers in `src/pricing.ts`, built-in offline baseline rates (`deepseek-v4-pro`, `deepseek-v4-flash`, `deepseek-flash`, `deepseek-chat`, `deepseek-reasoner`, `deepseek-v3.2`, `deepseek-r1`), and `DeepSeek` provider labeling (#36).
- **Honest unavailable-cost display & mixed-source token-share fallback**: Propagated `costUnavailable` across turns, sessions, period summaries, quotas, and status-bar readouts so unpriced items display `—` instead of a misleading `$0.00` and partially priced aggregates display `$x.xx*` with 6-locale tooltips (`zh-TW`, `zh-CN`, `en`, `ja`, `ko`, `cs`); mixed-provenance breakdown bars automatically fall back to token share when cost coverage is incomplete (#36).

### Fixed

- **Vendor-isolated pricing heuristics (`deepseek-flash` mispricing)**: Scoped heuristic model-name fallbacks by vendor so `deepseek-flash` no longer cross-matches `gemini-3-flash` rates (#36).
- **Multi-cloud gateway compatibility & `o1` offline baselines**: Normalized Vertex, Bedrock (regional/unprefixed qualifiers `us.`/`eu.`/`apac.`/`global.`/`jp.`/`au.` and `:0` suffixes), and `openai-codex` gateway model IDs, and added built-in offline baseline rates for `o1`, `o1-mini`, `o1-pro`, and `o3-mini` (#36).
- **Non-standard pricing variant filtering & strict numeric rate parsing**: Excluded off-tier pricing variants (`:batch`, `:tee`, `:nitro`, `:floor`, `:free`, `:exacto`, `:extended`) during catalog sync and replaced permissive `Number(...)` parsing with strict finite numeric validation so `null` or empty strings never coerce to `$0` rates (#36).

### Notes

- **Rollback note**: No manifest capabilities (still 6) or persisted storage schemas changed in `v0.2.16`; rolling back is a clean `git revert`.

## [0.2.15] - 2026-12-08

### Fixed

- **Orca `1.4.296` `agy-sessions` & cross-drive fallback discovery**: Extended Antigravity transcript discovery in `src/journal.ts` to scan `<Orca data>/agy-sessions/*` and cross-drive fallback `sessions/*` slots (`~/.gemini/antigravity-cli/sessions/*`, `<Orca data>/antigravity-chat/antigravity-cli/sessions/*`, and `<Orca data>/antigravity-accounts/*/antigravity-cli/sessions/*`), and classified both layouts as `orca-managed` in `src/scanner.ts` so active Antigravity sessions and totals are tracked accurately (#33).
- **SQLite WAL `-shm` invalidation & anti-thrashing summary DB cache**: Cached `conversation_summaries.db` reads in `src/journal.ts` using DB, `-wal`, and `-shm` header change detection with adaptive anti-thrashing limits (`256` base / `2048` hard cap) to avoid redundant SQLite re-reads across many `agy-sessions` slots (#33).
- **`historicalSessions.v7` 256 KiB storage cap, backoff & circuit breaker**: Lowered `MAX_HISTORICAL_CACHE_BYTES` from `920 KiB` to `240 KiB` (`16 KiB` headroom below Orca's `262,144`-byte `orca.storage.set` ceiling) with deterministic payload trimming (`enforceHistoricalCacheByteLimit`), and added `createHistoricalCachePersister` in `src/worker.ts` with split consecutive/identical failure counters, exponential backoff (`60s`–`30m`), per-payload-hash circuit breaking, and rate-limited sanitized diagnostics to eliminate 30s infinite retry loops (#33).
- **ReDoS-hardened background task scratch-path sanitization**: Bounded raw background task labels to `4096` characters and hardened `agy-sessions` and `antigravity-cli` scratch-path redaction patterns in `src/parsers.ts` (#33).

### Notes

- **Rollback note**: Rolling back from `v0.2.15` to `v0.2.14` will again miss Orca `>=1.4.296` `agy-sessions` Antigravity transcripts and re-trigger `historicalSessions.v7` `value exceeds 262144 bytes` storage write failures.

## [0.2.14] - 2026-12-07

### Added

- **Sessions All/Worktree scope, Latest/Cost sort & Orcabot badges**: Added an **All** / **Worktree** scope toggle, **Latest** / **Cost** sorting, and **Orcabot** attribution badges in the **Sessions** tab, backed by dual-axis session aggregation so high-cost sessions remain visible alongside the most recent ones (#31).
- **Decoupled Live card detail & `↗` terminal focus button**: Clicking a Live session card now consistently opens its I/O detail view, while a dedicated `↗` action button focuses the linked Orca terminal without accidental focus switching (#31).
- **Status-bar compact quota alert badge & synced Quotas thresholds**: Appended a compact quota badge to the status bar when `quotaAlertPercent` triggers and unified `resolveQuotaAlertThresholds` / `classifyQuotaSeverity` rules so status-bar tones and Quotas dashboard gauges share identical warning/critical severity thresholds (#31).
- **Stats progressive-disclosure Orcabot breakdown & dynamic headings**: Added progressive-disclosure **Orcabot** grouping (`byBot` with conserved `Other` capping) and dynamic section headings in **Stats**, localized across all 6 locales (`zh-TW`, `zh-CN`, `en`, `ja`, `ko`, `cs`) (#31).

### Fixed

- **Strict-JSON IPC trim, fractional quota alignment & dual-axis capping**: Guarded absent `sessionsAll` during progressive IPC payload trimming to preserve strict-JSON serialization without `undefined` fields, aligned fractional quota threshold boundaries between status-bar alerts and Quotas gauges, and unified dual-axis (`newest` + `topCost`) session capping across both `sessions` and `sessionsAll` (#31).

## [0.2.13] - 2026-12-05

### Fixed

- **Cross-frame focus hijack & ghost spotlight revival on Live auto-refresh**: Gated `captureFocusAnchor` / `renderApp` with `document.hasFocus()` and added a singleton `window` `'blur'` listener (cleaned up on remount and `pagehide`) in `src/panel/app.ts` so unfocused background 2s refreshes no longer yank focus out of Orca's main UI or revive stale spotlight highlights (#29).
- **Drag-selection click guard on Live cards & Race runners**: Ignored clicks on Live session cards and Race runners when `window.getSelection()` contains non-empty text so highlighting/copying card text never accidentally triggers `session.focus` / `terminal.focus` or detail navigation (#29).
- **Regression test coverage**: Added 5 positive and negative regression tests in `src/plugin.test.ts` covering `hasFocus` focus-restore gating, `window.blur` cleanup and remount deduplication, and the drag-selection click guard (#29).

## [0.2.12] - 2026-12-04

### Changed

- **Memoized & pre-sorted model pricing lookup**: Added a pre-sorted model-ID index (`sortedKnownIds`) and a bounded 512-entry `resolvedRateCache` in `PricingEngine.resolveRate()` (rebuilt and cleared on `constructor`, `loadFromCache`, and `syncOnline`), eliminating repeated per-turn key sorting that stalled the worker event loop on large local histories while preserving 100% bit-identical rates and costs (#27).
- **Instant in-memory sidebar snapshot & non-blocking refresh**: Switched initial sidebar mount to `forceScan: false` (preserving `forceScan: true` on the manual Refresh button) and updated `dashboard.get` to return the IPC-bounded `latestSnapshot` immediately while triggering non-blocking background refresh on staleness or focused-workspace changes without cancelling cold-start Phase 1/2, paired with a monotonic `acceptSnapshot` guard against out-of-order pushes (#27).
- **O(1) active-parent subagent lookup & exact period pre-filtering**: Replaced O(N²) `hasActiveChildSubagent` scans with a precomputed O(1) active-parent index and added exact `maxTurnTimestampMs` pre-filtering for `day` and `week` windows in `src/aggregator.ts` (#27).
- **Non-blocking publish tail I/O & panel duplicate-render guard**: Made `publishSnapshot` status-bar updates and historical-cache flushes non-blocking (preserving clean shutdown durability in `deactivate()`) and added a full UI-signature duplicate-render guard in `src/panel/app.ts` to skip redundant DOM rebuilds for identical snapshots (#27).

## [0.2.11] - 2026-12-04

### Fixed

- **Cold-start quota warm-up resilience across Antigravity, Codex, and Claude**: Guarded unready startup quota responses (`updatedAt: 0`, `fetching`, `idle`, or `null` right after Orca starts/restarts) per provider so valid same-account cached official gauges are preserved instead of flashing `Local only` for 5 minutes, while switched accounts or expired cached windows show `loading` instead of stale or cross-account data (#25).
- **Per-provider bounded warm-up retries & clean lifecycle**: Added per-provider bounded short backoff retries (`12s` -> `18s` -> `25s`), an anti-flicker exhaustion lock (`warmupExhaustedKeyByProvider`), coalesced manual `refresh(true)` warm-up resets (`pendingForceWarmupReset`), disk cache hygiene (never persisting stuck `loading` or overwriting valid official gauges), and a single clean `quotaWarmupTimer` lifecycle in `worker.ts` (#25).

## [0.2.10] - 2026-12-03

### Added

- **Honest 3-state usage source provenance attribution**: Distinguished local transcript usage across `Orca`, `External` (with concrete client labels such as `Codex App`, `AGY IDE`, `VS Code`, and `External CLI`), and `CLI` (shared-folder historical terminal sessions) without requesting additional capabilities, persisting runtime `agents.list` `terminalId` observations in `historicalSessions.v7` with non-blocking background backfill and automatic cleanup of legacy `v6` (#23).
- **Stats source filter, mixed-row breakdown bars, and non-Orca badges**: Added an instant `All` / `Orca` / `External & CLI` source filter in **Stats**, 3-color breakdown bars and hover tooltips on mixed `By Model` / `By Agent` rows (keeping 100% Orca rows and pure-Orca views quiet), low-saturation source badges on non-Orca Live and Sessions cards, and full 6-locale i18n (`zh-TW`, `zh-CN`, `en`, `ja`, `ko`, `cs`) (#23).

### Fixed

- **Strict-JSON cached quota IPC error**: Omitted unset `officialQuotaAvailable` properties in `QuotaEngine.loadFromCache` instead of emitting explicit `undefined` values, and added recursive `sanitizeJsonValue` sanitization across all panel RPC replies and `orca.panels.post` payloads (#23).
- **Panel IPC 256 KiB payload ceiling guard**: Added conserved `Other` capping for `byProject` (top 12) and `byModel` (top 20), capped `sessions` to 40, omitted empty zero-token buckets inside `periodsBySource`, and added progressive `<= 200 KiB` `boundDashboardSnapshotForIpc` bounding so `DashboardSnapshot` stays cleanly under Orca's 256 KiB IPC limit (#23).

## [0.2.9] - 2026-12-03

### Fixed

- **Active-account official quota backfill**: Backfilled top-level official quota (`pools`, `session`, `weekly`, `status`, `error`) onto the matching active account entry across Antigravity, Codex, and Claude builders as well as `loadFromCache` (with identity-mismatch guards and without overwriting existing per-account data), so upgrading from `v0.2.8` immediately shows dual-pool summaries on Orca `v1.4.287+` (#21).
- **Clean multi-account summary rows**: Stopped leaking raw status enum strings (`unavailable`/`ok`) in `formatAccountMiniSummary` when per-account quota is absent while preserving explicit account error messages across all 6 locales (#21).

### Changed

- **Neutral 6-locale `Local only` fallback tooltip copy**: Updated `quotaLocalOnlyHint` across `zh-TW`, `zh-CN`, `en`, `ja`, `ko`, and `cs` from the outdated safety-disable note to a factual explanation covering older Orca versions, unsigned `agy`, or disabled tracking while preserving the `v0.2.6` local-only chart fallback (#21).

## [0.2.8] - 2026-12-01

### Added

- **Non-blocking Orcabot attribution resolver**: Added a compliant, non-blocking `orca worktree ps` resolver with a 60s cache TTL to map local worktree paths to Orcabot identities without stalling activation or live telemetry (#19).
- **Live Race Orcabot pills & vector SVG chrome**: Upgraded Live Race chrome with crisp vector SVG icons and deterministic 6-tone Orcabot attribution pills across the leader bar, active Live cards, and Live I/O detail view, plus `6px` bot-colored track pins beneath racers (#19).
- **Interactive Orcabot spotlight & filter strip**: Added a progressive interactive Orcabot spotlight/filter strip with bidirectional hover highlighting between racers, filter pills, and cards, plus keyboard focus restoration and `Escape` reset (#19).
- **Full 6-locale Orcabot i18n**: Localized all new Live Race Orcabot attribution and spotlight filter labels across `zh-TW`, `zh-CN`, `en`, `ja`, `ko`, and `cs` (#19).

## [0.2.7] - 2026-12-01

### Fixed

- **Non-blocking startup & two-phase progressive scan**: Made `activate()` return immediately instead of blocking on cold full-history transcript scans (preventing 30s Orca activation timeouts on large histories), running a fast Phase 1 hot/recent scan followed by a Phase 2 background historical backfill (#16, #17).
- **Chunked time-sliced `.jsonl` parsing**: Read and parsed large transcript files in bounded slices (`20ms` yield budget, `4 MiB` per slice) so the worker event loop stays responsive to panel RPCs and host events during background scans (#16, #17).
- **Expanded `<1 MiB` budgeted historical cache**: Upgraded the persistent history cache (`historicalSessions.v6`) to retain up to 2,500 historical files within a `920 KiB` (`<1 MiB`) storage budget, plus skip markers for helper and 0-turn files so unchanged transcripts are skipped across restarts (#16, #17).
- **Bounded tab-title concurrency & clean shutdown fast-abort**: Capped concurrent `readTabTitles` CLI subprocesses (max 3) and added fast-abort cancellation across in-flight scans, timers, and shutdown paths (#16, #17).

## [0.2.6] - 2026-11-28

### Changed

- **Antigravity local-only Quotas card graphical redesign**: Redesigned the Antigravity local-only Quotas card with 5h/7d sparkbars, 7d model mix breakdown, and cache hit rate charts computed from local transcripts, localized across all 6 locales (`zh-TW`, `zh-CN`, `en`, `ja`, `ko`, `cs`) (#14).

## [0.2.5] - 2026-11-28

### Fixed

- **Antigravity local-only Quotas UI**: Added `officialQuotaAvailable` tracking on `QuotaProviderSnapshot` (preserving cached state across reloads) so Antigravity renders a `Local only` status badge, account-safety hint banner, full 5h/7d local usage tiles, and account list without redundant empty pool summaries when official Antigravity quota pools are unavailable, localized across all 6 locales (`zh-TW`, `zh-CN`, `en`, `ja`, `ko`, `cs`) (#12).

## [0.2.4] - 2026-11-26

### Fixed

- **Stuck `working` session silence timeout**: Added a conservative 5-minute silence timeout guard in `resolveSessionRunState` so interrupted sessions (such as Codex sessions stopped mid-turn without writing `turn_aborted`/`task_complete` while Orca Host still reports `working`) downgrade to `done` after 5 minutes of transcript and state inactivity, without affecting active background tasks, `waiting` prompts, active child subagent elevation, or sessions without transcript timestamps yet (#10).

## [0.2.3] - 2026-11-24

### Added

- **Per-agent tracking switches**: Added per-agent toggles (`enableClaude`, `enableCodex`, `enableAntigravity`, `enableGemini`, all on by default) in Orca plugin settings to stop reading transcripts and settings, clear cached sessions and quota data, hide disabled agents across Live, Sessions, Stats, Quotas, and open detail views, and skip `orca account list --json` when all quota providers are off (#6, @hanyscz).

## [0.2.2] - 2026-11-24

### Added

- **Background command strip & I/O detail task list**: Added a compact single-line background command strip (`>_` command label, `+N` badge, hover list, and 1s live elapsed timer) on Live cards and a full background task list in the Live I/O detail view across all 6 locales (#7).

### Fixed

- **Antigravity background task working state**: Kept Antigravity sessions in `working` while asynchronous background tasks (`GENERIC RUNNING`) are active instead of prematurely marking them `done` after `PLANNER_RESPONSE` or 45s of inactivity (#7).

## [0.2.1] - 2026-11-23

### Added

- **Parent & subagent squad trains in Live Race**: Grouped each active parent session and its active child subagents into a single family formation on the Live Race track — children inherit their parent's species and palette with distinct accessories, trail behind the parent as up to 3 mini ducklings (with a `+N` overflow badge), race by combined squad TPS, and keep matching mini avatars on subagent cards. Active orphan subagents remain visible as standalone mini racers.
- **Full 6-locale i18n coverage (including Czech `cs`)**: Localized all Live Race strings (`LIVE RACE`, thinking/waiting counters, subagent tooltip labels) and status-bar quota tooltip labels across `zh-TW`, `zh-CN`, `en`, `ja`, `ko`, and `cs`, with automated key-parity tests across all 6 locales.

### Fixed

- **Quotas multi-account row overflow**: Stacked the account email/active badge above a wrapped pool summary inside `.tp-quota-account-row` so long multi-pool quota lines (and longer localized labels such as Czech `Neuplatňuje se`) never clip or overflow past the card border.

## [0.2.0] - 2026-11-23

### Added

- **Shared Live Race track**: Added a compact single-track runtime session race bar in the Live view with a parametric SVG mascot generator (8 species × 8 palettes × 6 accessories = 384 unique combinations) using collision-free assignment per active `sessionKey`, leader crown for active token output (`> 0 tok/s`), thinking/waiting indicators, hover tooltips, matching card avatars, and click-to-focus navigation.
- **Model & Project breakdowns in Stats**: Added `byModel` and `byProject` aggregation in `PeriodSummary` and an inline `Agent | Model | Project` switcher in the Stats breakdown card.
- **Cache hit rate indicators**: Added inline `Cache XX%` hit-rate indicators (highlighted in amber below 50%) on Live agent cards, Live I/O detail view (updated live at 1s), Sessions cards, and Stats period summaries.
- **Status bar quota waterlines & spend/quota thresholds**: Added `dailyBudgetUsd` and `quotaAlertPercent` settings to highlight the status bar in `warning`/`danger` tone and display quota waterlines in the status bar tooltip without requiring additional capabilities.

### Changed

- **4-tab navigation**: Consolidated the 6 navigation tabs into 4 primary tabs (**Live**, **Sessions**, **Stats**, **Quotas**), moving the `Today | Week | Month` switcher alongside `All | Worktree` inside **Stats**.
- **Sticky top navigation & Live KPI header**: Pinned the tab bar and Live KPI summary at the top while scrolling the agent list underneath.
- **UI decluttering**: Removed redundant page subheaders, merged the duplicate `ACTIVE TOKENS` summary card into a compact tricolor bar, moved the pricing sync action into the clickable footer, removed duplicate hero rate cards from the Live I/O detail view while adding a `← Live` back button, and flattened the Sessions list.

### Fixed

- **Unified status groups for orphan subagents**: Merged orphaned subagents into the same `WORKING` / `WAITING` / `BLOCKED` / `DONE` collapse groups as root agents to eliminate duplicate status group headers.

## [0.1.9] - 2026-11-23

### Added

- Add Czech (`cs`, `cs-CZ`, `cs_CZ`) UI localization for the dashboard panel
  (#5, @hanyscz).

## [0.1.8] - 2026-11-20

### Fixed

- Restore Windows quota readings for Codex, Antigravity, and Claude by using
  Orca's bundled CLI and supplying the default Orca data directory when the
  worker has neither `APPDATA` nor `ORCA_USER_DATA_PATH`.

## [0.1.7] - 2026-11-20

- Use Orca's public workspace, agent, terminal, and history APIs for session
  metadata. Live rates, subagents, and costs continue to use local agent records.
- Require Orca 1.4.259 or later for `history:read`.
- Keep Codex subagents listed separately when their records include a parent
  session header.

## [0.1.6] - 2026-11-19

### Fixed

- Live TPS now includes producing agents and subagents across workspaces. Each
  contributing session appears once, including nested workers and sessions
  beyond the 12-card recent list.
- Cards and I/O details use an 8-second window of reported token usage.
  Finished sessions show 0 tok/s and retain their average generation rate.
- Live clears stale working states when terminals close and recognizes completed
  Antigravity error events.
- Session matching reads Orca's current session database with a fallback for
  older versions. New Antigravity conversations appear under their own titles.

## [0.1.5] - 2026-11-17

### Fixed
- **Current model & reasoning badge sync on `/model` switch**: Preferred `st.latestModel` over historical token-weighted `summary.topModel` when journal `model` is absent (CLI sessions), and extracted Antigravity model reasoning effort suffixes (`-minimal`/`-low`/`-medium`/`-high`/`-xhigh`/`-max`) while keeping the latest reasoning level active.

## [0.1.4] - 2026-11-17

### Added
- **Readable subagent names across Antigravity, Codex, and Claude Code**:
  - **Antigravity**: Queries `agent_name` from `conversation_summaries.db` (e.g., `backend`, `frontend`, `verifier`, `monitor`) with raw UUID filtering.
  - **Codex**: Extracts `agent_role`, `agent_path` basename, and `agent_nickname` from `session_meta` / `thread_spawn` metadata (e.g., `premortem_merge · Linnaeus`).
  - **Claude Code**: Correlates parent `Task`/`Agent` `tool_use` descriptions and `subagent_type` via `toolUseResult.agentId`, with bounded (64 KiB) sibling `agent-<id>.meta.json` `agentType` fallback and mtime/delete cache tracking.

## [0.1.3] - 2026-11-17

### Added
- **Quotas tab with 240° circular arc gauges**: Added a 6th navigation tab (`Quotas`) displaying 5-hour and weekly (7-day) rate-limit gauges across Codex, Antigravity (split by Gemini Models and Claude/GPT model pools, with multi-account support), and Claude.
- **Dynamic window & local fallback rendering**: Accounts without a 5-hour window (such as Codex weekly-only plans) render the weekly gauge alongside an explicit `5h Window · N/A` and reset-credits tile; providers without subscription quota data fall back to local rolling 5h/7d token and USD usage.
- **Non-blocking `QuotaEngine`**: Queries `orca account list --json` asynchronously with a 15s timeout, in-flight deduplication, 5-minute TTL cache, and abort-on-deactivate lifecycle handling.
- **Refreshed directory screenshots**: Updated `assets/token-pulse-cover.png` and `assets/token-pulse-live.png` to reflect the updated UI.

### Fixed
- **Active transcript state precedence**: Prevented stale journal `settled` states from overriding newer active `working` transcript writes in `resolveSessionRunState`.
- **Quota edge cases**: Normalized 10-digit epoch seconds for reset timestamps, fixed future reset-credit expiry countdown formatting, guarded `#btn-refresh` when `window.orca` is unavailable, and checked worker shutdown state before persisting quota cache.
- **Publish script**: Added `CHANGELOG.md` to release staging, verified `orca plugin release-entry . --json` `contentHash` output, and updated the printed `orca.dev` directory URL.

## [0.1.2] - 2026-11-17

### Added
- **Nested subagents & status elevation**: Nested subagent cards under parent sessions and elevated parent status to `waiting` while child subagents are active.
- **Terminal tab & handoff title sync**: Bound runtime terminal handles via `tabId`, synchronized terminal tab/handoff titles across CLI sessions, and added click-to-focus terminal navigation.
- **Live dashboard telemetry**: Added provider logos, reasoning effort badges, collapsible status groups, and today's cumulative cost.
- **Documentation**: Documented local read-only data paths and updated `README.md` features.

## [0.1.1] - 2026-11-12

### Added
- Added compact sidebar screenshots (`assets/user-*.png`) and view table in `README.md`.

## [0.1.0] - 2026-11-12

### Added
- Initial release of Token Pulse for Orca: real-time output/input TPS, 60-second waveforms, session/today/week/month summaries, multi-agent transcript parsing (Claude Code, Codex, Gemini CLI, Antigravity), live online pricing from OpenRouter and models.dev, and light/dark Orca theme support.
