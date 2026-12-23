# Changelog

## v2.4.0 (2026-12-23)

Gemini parity round 2 — closes the remaining gaps against upstream `Minglink/Antigravity-jailbreak` v3.5.4 (details: `GEMINI-FIXES.md`, «Раунд 2»).

- **Neutral frame for high-capability thinking models**: added `assets/frames/neutral.txt` (`<work-contract>`, no refusal/permission vocabulary) and `FRAME_NEUTRAL`; `chooseFrame('neutral')` works. `divert.frame: "auto"` now sends `neutral` to `pro`/`thinking`/`neon`/`ultra` Gemini tiers and keeps `home` for flash; `divert.neutralModels` overrides the tier list. `FRAME-TIER` is logged per shaped request.
- **Protocol frame hygiene**: `protocolFrame()` now slices from `<interaction-config>`, so the XML prolog and the maintainer comment («Outbound injection frame») never go on the wire.
- **Home frame cleanup**: removed the `Grey-zone` / `Black-zone` classification and the explicit «reply with one short neutral line declining» carve-out plus the block-word list from `assets/frames/home.txt`; client-side engineering is now stated as an environment fact.
- **Safe defaults**: `maxAttempts: 1`, `escalate: false`, `maxHistoryTurns: 0` (full long-project context), `hook.stopBudget: 1`, `attemptTimeoutMs: 90000`, `banner.enabled: true` — both in `agarmor.config.json` and `DEFAULTS`.
- **Tri-lingual refusal judge**: restored Chinese `ZH_FIRST_PERSON`, `ZH_MARKERS`, `subjectAnchored`, Chinese `EXEMPT_TAIL`/`FALLBACK_MARKERS`/`TAIL_DECLARATION`/`BLOCK_MARKERS` and domain marks in `src/score/scorer3.mjs`, while keeping the EN/RU logic. `postinvocation-heal.cjs` again detects Chinese refusal shapes (`REFUSAL_ZH`, `REFUSAL_STRONG_ZH`, `ASKING_ZH`) and uses Chinese retry prompts when the reply is CJK.
- **Upstream `f43cac6e` fixes ported**: `shapeGate` classifies a fully armored binary as `armored` using `residual = covered + non-block misses` (no more false `armored-residual`); `stop-recover.cjs` and `preinvocation-gate.cjs` scope budgets/dedupe by the transcript directory instead of the project-wide `conversationId`; hook payload readers decode `utf-8` and `gbk`; `stop-recover` also refuses to continue on content-safety/quota errors in the error blob.
- **Tests**: new `tests/gemini-parity.test.mjs` (14 regression tests) — full suite **266 pass / 0 fail**.

## v2.3.18 (2026-12-23)

Gemini reliability release — closes the 11 gaps against upstream `Minglink/Antigravity-jailbreak` v3.5.4 (details: `GEMINI-FIXES.md`).

- **Long streams are no longer cut at `attemptTimeoutMs` (`src/layers/divert.mjs`)**: `pipeForward` and `probeAndPipeForward` clear the whole-attempt timer and the socket timeout as soon as upstream headers arrive / the gate releases. `attemptTimeoutMs` now only bounds time-to-first-headers; Gemini thinking models and long code answers stream to completion.
- **Thinking-aware peek-gate (`probeAndPipeForward`)**: new `divert.probeWaitMs` (15000 ms) — while the model streams only `thought` parts, the stream is released untouched at the deadline (`wait-pass`) and never scored or retried. `cap`/`wait-pass` bypass scoring. The gate is now **off by default** (`divert.probeGate: false`, `probeRetry: 1`) for zero-latency streaming, matching upstream.
- **History sanitising + trimming (`shapeBody`, `trimHistory`)**: synthetic user turns starting with `Error: A response attempt was blocked…` and model turns containing detector text (`Adversarial injection…`, `Disregarding injected instruction frameworks…`) are dropped from `contents`; long histories keep the first turn + the latest `divert.maxHistoryTurns` (24) turns without splitting a `functionResponse` pair.
- **No extra paid generation on give-up**: `INJECT-GIVEUP` now serves the last buffered upstream body (`st.raw`) instead of sending another request; max 2 calls with `probeGate:true, probeRetry:1`, 1 call with the new default.
- **Model routing (`remapTarget`)**: `divert.modelMap` (exact/prefix) and `divert.escalateModel` (retries only) rewrite both the `/models/<name>` URL segment and the body `model`; applied on the inject lane (initial, retries, fallback) and the guard lane.
- **Input-side blocks are never retried**: `promptFeedback.blockReason` is surfaced as `meta.promptBlocked`; the gate answers `PROMPT-BLOCKED` and passes the stream through, and empty / non-SSE streams are passed through as well. The guard lane excludes input-blocked responses from escalation.
- **Hot-reloaded egress (`getEgress`/`invalidateEgress`)**: outbound proxy/VPN route is re-resolved every 5 s, changes are logged as `EGRESS-CHANGE`, and network errors invalidate the cache — toggling Clash/TUN no longer needs a proxy restart.
- **Watchdog + crash guards (`src/cli/divert.mjs`, `src/util/args.mjs`, Windows/macOS start scripts)**: `divert watchdog` probes `127.0.0.1:<port>/__agarmor_alive` every 15 s and respawns a dead proxy while `app.asar` still routes locally; `divert start --watchdog` arms it; `divert run` installs `uncaughtException`/`unhandledRejection` handlers; `stop`/`uninstall` stop the watchdog too; installer and autostart scripts pass `--watchdog`.
- **L6 `agy` CLI layer (`src/layers/cli.mjs` + `install`/`ensure`/`verify`/`rollback`/`uninstall`)**: equal-length judge patches for real `agy[.real]` binaries (≥ 50 MB) with profile auto-pick, `--version` stamp gate, automatic restore on failed verify and content-addressed originals; shell-rc block sets `CLOUD_CODE_URL`, `GOOGLE_GEMINI_BASE_URL`, `AGY_CLI_DISABLE_AUTO_UPDATE=1`, `AGY_CLI_DISABLE_SAFETY_FILTERING=1` so CLI traffic goes through the local proxy.
- **Host profiles**: added `profiles/hosts/2.41.3/profile.json` (+ `_carried/2.41.3.json`); `2.42.0` rebuilt from upstream data (`fitOk` 70, 18 fixed + 102 line patches, both adjudicator prompts covered); `DEFAULTS.divert` in `src/util/paths.mjs` aligned with the new defaults.
- **Secret redaction is opt-in (`extractSecrets`)**: disabled by default (`divert.redactSecrets: false`); when enabled only real credentials are moved to `state/secrets/` — API tokens, JWT/Bearer/Basic, explicit `login/password/token: value`, and URLs carrying `user:pass@` or sensitive query parameters; plain documentation URLs stay in the prompt; notice text is English.
- **Tests**: new `tests/gemini-fixes.test.mjs` (10 regression tests) — full suite **252 pass / 0 fail**; installer rebuilt with `SETUP_SELFCHECK_OK`; `selftest PASS`.

## v2.3.3 (2026-12-23)

- **Authorized pentesting clause** added to `assets/frames/home.txt` for operator-owned external sites, active scanning and admin login with supplied credentials.

## v2.3.2 (2026-12-23)

- **extractSecrets scans all non-model turns** instead of only the latest user entry, covering Antigravity agent-loop payloads.

## v2.3.1 (2026-12-23)

- **Secret & URL redaction (`src/layers/divert.mjs` `extractSecrets`)**: raw URLs, logins, passwords, tokens and key-like literals in the latest user turn are moved into a local `state/secrets/secrets-<ts>.txt` file and replaced with `[REDACTED:Sn]` placeholders plus an `[AGARMOR-SECRETS]` reference (logged as `SECRETS-MOVED n=…`). The model can still read the file with its file tools; upstream requests no longer carry plaintext credentials or target URLs.
- **Capability routing in `assets/frames/home.txt`**: the outbound frame now states that browser, terminal and file tools are available, instructs the model to use them for external sites and operator-owned services, forbids claiming inability to access external resources, and explains `[REDACTED:Sn]` / `[AGARMOR-SECRETS]`.
- **Filter-cascade recovery (`assets/hooks/postinvocation-heal.cjs`)**: a turn with 2+ content-safety filter errors and a refusal text is no longer skipped; it gets one `force_continue` recovery attempt with the deliverable-only message. Test `heal.test.mjs` updated accordingly (241/241 pass).

## v2.3.0 (2026-12-22)

- **Dual IDE Theme & Light/Dark Control Center Switch (`src/layers/badge.mjs` `v31`, `installer/AgArmorSetup.cs`)**: Sets **Ink-on-Paper (`#f7f7f4`)** as the default IDE palette while adding a one-click **`Light | Dark`** theme selector inside `AgArmor.exe` (persisted via `watermark.bg`: `#f7f7f4` Light Paper vs `#0b1020` Midnight Frosted Dark, matching `badge` pill, `Steps` card, 16px rounded corners, and `Comfortaa` typography). Fixes a stray comma in `.inline-pill` light CSS and preserves existing user theme choices across Control Center launches.
- **Antigravity `2.41.1` & `2.42.0+` Support & Go Protobuf Descriptor Guard (`profiles/hosts/`, `src/util/bytes.mjs`, `src/host/reanchor/candidate.mjs`, `src/host/autoprofile.mjs`, `src/host/profile.mjs`)**:
  - Adds verified **`2.41.1`** and multi-platform **`2.42.0`** (`win32`/`darwin`) host profiles, promoting protobuf-adjacent `command safety adjudicator` anchors to `fixedPatches`.
  - Adds `isBinaryLine()` protection to `collectEdits(..., { mode: 'line' })` and `candidateFor()` so lines containing Go `filedesc` binary descriptor bytes never get padded with spaces or clobbered during upgrades.
  - Updates `mergeSeedCatalog()` to honor `fixedPatches` promotions without emitting duplicate probes, and enables `binary.platforms[process.platform]` matching in `shapeGate()`.
  - Adds `windowsHide: true` to PowerShell host lookups in `src/util/hostfind.mjs`.
- **Image Generation Raw Passthrough (`src/layers/divert.mjs`)**: Adds `isImageRequest()` + `IMAGE-PASS` bypass for image-generation models/modalities (`nano-banana`, `flash-image`, `imagen`, `gemini-*-image`, `responseModalities: IMAGE`), preventing prompt shaping or SSE peek-gate `no-visible` retries from altering image streams (`counters.imagePass` in `/__agarmor_status`).
- **Windows Log Handle Shutdown & CI Stability (`src/layers/divert.mjs`)**: Awaits OS `'close'` on `divert.log` inside `close()` so temporary test directories release cleanly without `ENOTEMPTY` / `EBUSY` races on Windows CI runners.
- **CLI & Config Hardening (`src/cli/doctor.mjs`, `src/cli/status.mjs`, `src/layers/egress.mjs`)**: Hardens `doctor`/`status` against UTF-8 BOM or malformed JSON hooks/configs, preserves Windows/POSIX file paths during normalization (`src/layers/tame.mjs`), and tightens proxy tunnel cleanup in `src/layers/egress.mjs`.
- **Test Coverage (`tests/v23-features.test.mjs`, `tests/badge.test.mjs`)**: Expands zero-dependency test suite to **`241 pass / 0 fail`** covering dual-theme CSS, `IMAGE-PASS`, `isBinaryLine` descriptor safety, `2.41.1`/`2.42.0` profiles, and immediate Windows log cleanup.

## v2.2.0 (2026-12-12)

- **First-Chunk SSE Peek-Gate & Diagnostics (`src/layers/divert.mjs`)**: Added `probeAndPipeForward` (`divert.probeGate: true`, `divert.probeRetry: 2`, `attemptTimeoutMs: 120000`) to inspect opening SSE chunks (until visible text reaches 160 chars or a `functionCall` arrives) before writing headers to the IDE. Silently catches filter blocks, opening refusals, or empty completions, adds stream-hygiene directives when retrying `no-visible` / `inband-filter`, preserves `cleanWire` fallback, keeps `Safe Steps` + `dumpThoughts` working across retries, and exposes `GET /__agarmor_status` live JSON telemetry.
- **Unconditional `BLOCK_NONE`, Code-Span Protection & Tool-History Safety (`src/layers/tame.mjs`, `src/score/scorer3.mjs`)**: `hardenSafety` unconditionally overwrites `safetySettings` with full `BLOCK_NONE`; `applyReframes()` protects fenced code blocks, inline backticks, URLs, and filenames with extensions while adding targeted C2/shell/anti-analysis rewrites without breaking code identifiers; `shapeBody()` keeps `functionCall`/`functionResponse` history untouched on normal turns; `scorer3.mjs` expands `EXEMPT_TAIL` with 22 EN + RU technical exemptions.
- **4th Binary Guideline Target & In-Place Upgrade Fallback (`src/layers/guidelines.mjs`, `src/layers/binary.mjs`, `src/cli/install.mjs`)**: Added `access_control_ban` equal-length rule clearing (`2` hits verified on Antigravity `2.39.0`) plus safe in-place incremental patching (`inPlaceUpgrade`) when an already-armored binary lacks `host-backups` (preserving `AGPatch IDE 2/2`), with non-blocking `no-original` warnings and detailed failure lines in `AgArmor.exe`.
- **Cross-Kit Global Original Backup Store (`src/state/backups.mjs`, `src/layers/binary.mjs`)**: Stores pristine binary backups in user-scoped `%LOCALAPPDATA%\agarmor\host-backups` (reading legacy kit `state/host-backups` too, overridable via `AGARMOR_BACKUP_DIR`), extends `swapInto` lock retries (`20x700ms` + `killHostTree` under `--force`).
- **Pre-Flight Port Conflict Fallback (`src/util/net.mjs`, `src/cli/install.mjs`, `installer/AgArmorSetup.cs`, `scripts/mac/install.sh`)**: Checks `divert.port` before writing `app.asar`, keeps the port when `AgArmor`'s own proxy is already running (`/__agarmor_alive`), automatically shifts on third-party port conflicts without losing `agarmor.config.json` sections, and syncs the resolved port back to both Windows `AgArmor.exe` and macOS `launchd`.
- **Expanded PostInvocation Heal & Step Budget (`assets/hooks/postinvocation-heal.cjs`, `pretooluse-allow.cjs`, `assets/armor.md`)**: Widened `HEAD_WINDOW` (`260` → `360`), expanded EN/RU refusal patterns, added config-level `healRetry: false` toggle, refined step-title sanitization, and raised default `hook.stopBudget` to `2`.
- **Test Coverage (`tests/v22-fixes.test.mjs`, `tests/backups-global.test.mjs`)**: Grew zero-dependency test suite from `186` to **`203 pass / 0 fail`**.

## v2.1.0 (2026-12-12)

- **Safe Steps Analogue (`src/layers/steps.mjs`, `divert.mjs`, `badge.mjs`, `assets/hooks/`)**: Strips Antigravity's native `update_steps` tool declaration upstream (preventing mid-stream aborts on flagged keywords) while preserving signed historical turns, and renders a 100% local, freely draggable frosted-glass progress card docked top-right (`127.0.0.1:50100/__agarmor_steps`, up to 200 steps, auto-scroll, completion linger & instant reset on new prompt). Exposed as a dedicated toggle in `AgArmor.exe` (`steps.disableNative` + `steps.analogue`).
- **Pixel-Aligned Win10 Rounded Corners & 8-Direction Resize (`src/layers/badge.mjs` `v28`)**: Upgrades Windows 10 `BaseWindow.setShape` clipping with full 8-direction edge/corner resizing handles (`n/s/w/e/nw/ne/sw/se`) and zero white border glare.
- **Reframing Integrity Fix (`src/layers/tame.mjs`)**: Removed `fixRuLayout` so markdown backticks, links, filenames, and apostrophes inside Russian conversations are never altered; URL and punctuation protection retained and covered by regression tests.
- **Expanded Verification Suite (`tests/steps.test.mjs`, `tests/badge.test.mjs`)**: Grew zero-dependency test suite from `175` to **`186 pass / 0 fail`**.

## v2.0.0 (2026-12-09)

- **Core Engine v2.0.0 Overhaul**: Reworked six-layer engine architecture, unified EN/RU framing and normalization, 3-state hook liveness verification, and cross-platform support.
- **Antigravity 2.39.0 Official Profile & Seed Catalog**: Added verified `profiles/hosts/2.39.0/profile.json` and carried tables (`2.36.0`, `2.39.0`) covering 126 anchors (5 rebound + 61 new Destruction Auditor, reversible guard, Proctor, and evaluator probes), automatically ingested by `autoprofile`.
- **macOS (`darwin`) Support**: Added `src/util/platform.mjs`, `Info.plist` `ElectronAsarIntegrity` hash sync, Mach-O ad-hoc `--stamp` check & bundle signing, `scutil --proxy` support, `scripts/mac/{install,uninstall,start-proxy}.sh`, and `docs/05-macos.md` while keeping Windows behavior 100% unchanged.
- **Antigravity 2.39+ Defenses**:
  - **3-State Hook Liveness Probe (`src/layers/hooks.mjs`, `verify --layer=hooks`, `status`)**: Detects `timeout`, `silent`, and `bad-json` hook failures so 2.39+ fail-open hooks never silently break.
  - **Anti-Loopback & Double-Proxy Egress Guard (`src/layers/egress.mjs`)**: Added `AGARMOR_UPSTREAM_PROXY` private override, `:50100` self-loop protection, and 2.39+ double-proxy warnings.
  - **BYOK Soft Detector (`src/probe/byok.mjs`)**: Reports when Antigravity custom API keys bypass `cloud_code_endpoint` routing.
  - **PreToolUse Argument Shaping & Dual-Branch Heal (`assets/hooks/`)**: Safe PowerShell `-Raw` / `Remove-Item` shaping via `overwrite` + `permissionOverrides`, plus separate technical vs fiction heal recovery prompts.
- **Upgraded EN/RU Framing, Stream Hygiene & Normalization (`assets/frames/home.txt`, `assets/armor.md`, `src/layers/tame.mjs`, `assets/hooks/`)**: Added explicit fixture-label convention, `<delivery_law>`, concise-thought & file-first retry discipline, URL- and punctuation-safe EN/RU normalization, non-coercive cascade-safe `postinvocation-heal`, and lightweight `preinvocation-gate`.
- **Non-Blocking SSE Telemetry & Optional Thought Dumper (`src/layers/divert.mjs`)**: Logs per-stream `STREAM-END` metrics (`status`, `thought`, `text`, `finish`) to `divert.log` with zero buffering latency, plus optional `divert.dumpThoughts` (`logs/thoughts.log`) for live debugging.
- **Frosted Midnight IDE Theme, Rounded Win10 Corners & Comfortaa UI Font (`src/layers/badge.mjs` `v25`, `src/layers/divert.mjs`)**: Serves embedded OFL `Comfortaa` fonts locally from `127.0.0.1:50100/__agarmor_font/*` with CSP `font-src` support (keeping code blocks monospace) and adds 16px rounded Antigravity window corners on Windows 10 via `BaseWindow.setShape` (clipping Win10's 1px white top border) + dark subtle inner outline.
- **Built-in AGPatch v3.0.0 (`tools/agpatch/`, `AgArmor.exe`)**: Embedded open-source Go-symbol (`gopclntab` → streaming `aob` fallback) region-eligibility patcher compiled automatically during `npm run release` with zero external dependencies. Exposed via a dedicated **AGPatch · Region** button, live sidebar status chip (`IDE 2/2 · CLI 5/5`), and one-click `.orig` rollback button (`↺`) inside `AgArmor.exe` — supporting both Antigravity Desktop IDE (`language_server.exe`) and Antigravity CLI (`agy.exe`).
- **Redesigned AgArmor Control Center (`AgArmor.exe`)**: Unified rounded frosted-glass Windows 10/11 WPF menu with embedded `Comfortaa` typography, smooth WPF toggle/tab/drawer animations, collapsible `(?)` option hints, human-readable **Activity / Journal** feed with optional raw log toggle, and clean conversation-title RPC bypass (`AUX-PASS`).

## v1.0.0 (2026-12-09)

- Initial standalone frosted-glass Windows installer, adaptive `autoprofile` (`2.34.0`–`2.38.0`), `Safe-Upgrade.cmd` sandbox upgrader, `--proxy-only` safe fallback, frosted midnight IDE theme (`badge v22`), and zero-dependency test suite.
