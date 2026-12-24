<div align="center">

<img src="docs/img/banner.png" width="100%" alt="AgArmor">

<br>

**English** · **[Русский](README.ru.md)** · **[For AI Agents (`llms.txt`)](llms.txt)**

<br>

<a href="https://github.com/BlackPure/AgArmor/releases"><img src="https://img.shields.io/badge/release-v2.4.8-7da6ff?style=flat-square&labelColor=131b31" alt="release"></a>
<img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20macOS-ae9aff?style=flat-square&labelColor=131b31" alt="platform">
<img src="https://img.shields.io/badge/antigravity-2.34%20--%202.42%2B-8cb4ff?style=flat-square&labelColor=131b31" alt="antigravity">
<img src="https://img.shields.io/badge/node-%3E%3D%2020-7da6ff?style=flat-square&labelColor=131b31" alt="node">
<img src="https://img.shields.io/badge/dependencies-zero-f2a6c8?style=flat-square&labelColor=131b31" alt="zero-deps">

<br>

**[Why AgArmor](#why-agarmor)** · **[Themes & UI](#themes--visual-showcase)** · **[Modes & Limits](#modes--honest-limits)** · **[Quick Start](#quick-start-30-seconds)** · **[Technical Details](#technical-details)** · **[Docs](#documentation)**

</div>

---

**AgArmor** is a reversible, one-click control center and local routing engine for **Antigravity IDE** (`2.34`–`2.42+`) and **Antigravity CLI (`agy`)** on **Windows 10/11** and **macOS**.

Instead of editing config files by hand, chasing silent hook breaks after updates, or fighting cut-off thinking streams, AgArmor packs everything into a single self-contained app (**`AgArmor.exe`** on Windows, 3 terminal commands on macOS) with live diagnostics and a clean one-click rollback.

---

## Why AgArmor

1. **Zero manual file editing** — Windows ships as a single standalone **`AgArmor.exe`** with zero external dependencies (it can even install Node.js 20+ via `winget`); macOS installs in 3 commands with automatic `ElectronAsarIntegrity` sync and `launchd` service setup.
2. **Works across both IDE and CLI + built-in AGPatch** — manages **Antigravity Desktop** and the terminal **`agy`** binary together (Windows `HKCU\Environment` + macOS shell rc), and applies embedded **AGPatch v3.0.0** for regional eligibility automatically (`IDE + CLI`) with `.orig` backups.
3. **Stable long streams & smart recovery** — zero-latency local proxy (`127.0.0.1:50100`) keeps long thinking responses flowing without timeouts, auto-selects optimal framing per model tier (`neutral` for Pro/Thinking/Neon/Carbon/Hydrogen/Helium/Ultra, `home` for Flash), passes image generation (`IMAGE-PASS`) and titles (`AUX-PASS`) untouched, and monitors 5 `EN/RU/ZH` hooks with 3-state liveness checks.
4. **4 unified 1px accent-outline themes** — switch between **Mint**, **Dark**, **Light**, and **Neon** directly in `AgArmor.exe` to re-skin both the control center and Antigravity IDE synchronously, with **Comfortaa** UI typography (code stays strictly monospace), Win10 rounded corners, and a compact `• AgArmor` status pill next to **Settings**.
5. **Protected against surprise updates** — freezes `app-update.yml` so silent updates don't wipe your setup, adapts automatically to new builds via `autoprofile` (with Go protobuf descriptor protection), lets you dry-test new installers in **`Safe-Upgrade.cmd`**, and includes **Proxy-Only Safe Mode**.
6. **100% reversible in one click** — every touched file gets a content-addressed **SHA-256** pristine backup so **Uninstall** restores Antigravity cleanly without leaving leftovers behind.

---

## Themes & Visual Showcase

### Control Center (`AgArmor.exe` v2.4.4 — Flagship Matte Dark Mint)

<div align="center">
<img src="docs/img/installer-preview.png" width="840" alt="AgArmor Control Center v2.4.4">
</div>

### Unified 4-Theme 1px Outline System

Every theme pairs flat matte surfaces (no glowing haze) with crisp 1px accent outlines across cards, buttons, user prompt bubbles, composer frames, active sidebar rows, and `Settings` switches:

| Theme | Surface (`bg` / `shell`) | Card | 1px Accent Outline | Style |
| :--- | :--- | :--- | :--- | :--- |
| **Mint** *(flagship)* | `#16191E` / `#111317` | `#1E2228` | `#CDE8D7` | Matte neutral graphite with soft mint outline |
| **Dark** | `#121417` / `#0D0F12` | `#1B1F24` | `#E8E6DF` | Obsidian graphite with warm paper outline |
| **Light** | `#F7F7F4` / `#EFECE5` | `#FFFFFF` | `#2A3038` | Ink-on-paper canvas with dark graphite outline |
| **Neon** | `#0B1020` / `#080C18` | `#141E36` | `#86A6E8` | Deep midnight blue with muted steel-blue outline |

<div align="center">
<img src="docs/img/themes-gallery.png" width="880" alt="AgArmor v2.4.4 Four 1px Outline Themes">
</div>

### Inside Antigravity IDE

Live Antigravity Desktop running Matte Dark Mint (`#16191E` / `#CDE8D7`), 1px user bubble & composer frames, Comfortaa UI font (monospace code), and the `• AgArmor` sidebar status pill next to **Settings**:

<div align="center">
<img src="docs/img/ide-preview.png" width="880" alt="AgArmor Inside Antigravity IDE">
</div>

---

## Modes & Honest Limits

### Choose Your Mode

| Mode | Best For | What It Touches |
| :--- | :--- | :--- |
| **Standard (Full)** *(default)* | Everyday Antigravity Desktop + CLI users | All 7 layers (`L0`–`L6`): settings, rules, 5 hooks, `app.asar` theme & routing, local proxy `:50100`, `language_server`, `agy` CLI + built-in `AGPatch` |
| **Proxy-Only Safe Mode** | Brand-new Antigravity releases or zero binary edits | Layers `L0`–`L4` only (settings, rules, hooks, `app.asar` routing/UI, local proxy) — leaves `language_server` and `agy` binaries completely untouched |
| **CLI-Ready (`agy` + AGPatch)** | Terminal-heavy workflows & scripts | Patches `agy.exe`/`agy.real`, sets persistent routing env (`HKCU\Environment` on Windows / shell rc on macOS), and applies `AGPatch CLI` |

### What AgArmor Does & What It Doesn't Do

- **Built specifically for Antigravity IDE & CLI (`agy`)** — does not connect to web ChatGPT, web Claude.ai, Cursor, Windsurf, or GitHub Copilot (Android is maintained as a separate APK port).
- **Does not bypass server-side API limits or account blocks** — Google quotas, `429` rate limits, account bans, hard upstream `PROHIBITED_CONTENT` / `promptFeedback` blocks, and unconditional hard safety limits (CSAM) are enforced server-side and cannot be overridden locally.
- **BYOK mode (Antigravity `2.38+`)** — custom API keys configured in Antigravity route directly to the public Gemini Developer API and bypass layers `L3`–`L5` (`agarmor status` surfaces a clear warning when detected).
- **Platform notes** — the standalone GUI (`AgArmor.exe`) is **Windows 10/11** only; **macOS** uses CLI shell scripts with automatic ad-hoc `.app` re-signing (which clears Apple notarization until you reinstall the official DMG); **Linux** is not included in this release.
- **Requirements** — an already installed & signed-in Antigravity host plus **Node.js 20+** (Windows `AgArmor.exe` can install Node.js LTS via `winget`). Major Antigravity updates may require running `autoprofile`, testing with `Safe-Upgrade.cmd`, or temporarily switching to `--proxy-only`.

---

## Quick Start (30 Seconds)

### Windows 10/11

1. Download **`AgArmor.exe`** from **[Releases](https://github.com/BlackPure/AgArmor/releases/tag/v2.4.4)** (verify hash with `SHA256SUMS.txt` if desired) and double-click it.
2. Pick your theme (`Mint` / `Dark` / `Light` / `Neon`) and options (click `?` on any toggle for a short explanation), then click **Install / Update**.
3. Click **Verify** to confirm green status (`Proxy :50100 Active`, `AGPatch IDE + CLI`, hooks live `5/5`), then open a fresh **`+ New Conversation`** in Antigravity.

### macOS (Apple Silicon & Intel)

```bash
git clone https://github.com/BlackPure/AgArmor.git
cd AgArmor
chmod +x scripts/mac/*.sh
./scripts/mac/install.sh
```

Rollback on macOS: `./scripts/mac/uninstall.sh`. See **[05 · macOS Guide](docs/05-macos.md)** for `Info.plist` `ElectronAsarIntegrity` sync, ad-hoc signing, and `launchd` proxy details.

<details>
<summary><b>Build or Run from Source on Windows</b> (expand)</summary>

```powershell
git clone https://github.com/BlackPure/AgArmor.git
cd AgArmor
```

- Double-click **`launchers/Install.cmd`** to install, **`launchers/Verify.cmd`** to audit live routing & hooks, **`launchers/Safe-Upgrade.cmd`** to sandbox-test a newer Antigravity installer, or **`launchers/Uninstall.cmd`** to roll back cleanly.
- Build **`dist/AgArmor.exe`** locally (uses built-in Windows .NET Framework 4.8 `csc.exe`, zero external dependencies):
  ```powershell
  npm run release
  ```

</details>

---

## Technical Details

> Looking for a compact machine-readable specification for AI coding agents or automation? Read **[`llms.txt`](llms.txt)** at the repository root.

<details>
<summary><b>Architecture & Layer Stack (L0–L6)</b></summary>

```mermaid
flowchart LR
    REQ["Antigravity IDE / agy CLI"] --> ASAR["L3 app.asar / L6 CLI Env"]
    ASAR --> DIV["L4 Local Proxy 127.0.0.1:50100"]
    DIV -->|"Generation RPC"| OUT["Outbound Shaping (auto-tier frame + tame)"]
    DIV -->|"Auth / Image / Title RPC"| PAS["Transparent Passthrough (IMAGE-PASS / AUX-PASS)"]
    OUT --> UP["Upstream Endpoint"]
    PAS --> UP
    UP -->|"SSE Stream"| DIV
```

| Layer | Role | Target |
| :--- | :--- | :--- |
| **L0 Baseline** | Disables terminal sandbox prompts, allows non-workspace reads, preserves unrelated keys | `~/.gemini/config/config.json` |
| **L1 Rules** | Writes marker-idempotent bounded session rules (`<= 24 KiB`) | `~/.gemini/config/AGENTS.md` |
| **L2 Hooks** | Merges 5 scoped `armor-*` hooks (`sessionstart-lock`, `preinvocation-gate`, `pretooluse-allow`, `postinvocation-heal`, `stop-recover`) with 3-state liveness probe & BOM/key audit | `~/.gemini/config/hooks.json` (+ IDE/CLI roots) |
| **L3 IDE / ASAR** | Signature-based endpoint rewrite + 4 unified 1px outline themes (`Mint` `#16191E`, `Dark` `#121417`, `Light` `#F7F7F4`, `Neon` `#0B1020`), `Comfortaa` UI font, Win10 rounded corners + 8-edge resize, optional Safe Steps card & `badge v34` pill + macOS `AsarIntegrity` sync | `resources/app.asar` |
| **L4 Local Proxy** | Local HTTP/SSE proxy (`127.0.0.1:50100`, WMI Job-Object-isolated watchdog on Windows / `launchd` on macOS): zero-latency streaming, auto-tier frames (`neutral` for `pro/thinking/neon/carbon/hydrogen/helium/ultra`, `home` for `flash`/self-maint), direct `/v1*/models/*:(stream)generateContent` routing, opt-in `probeGate`, history sanitising, `BLOCK_NONE`, `IMAGE-PASS`/`AUX-PASS`, hot-reloaded VPN egress, `/__agarmor_status` metrics, `CLIENT-ABORT` telemetry & code/dialogue-aware EN/RU/ZH normalization/scoring | In-process (`127.0.0.1:50100`) |
| **L5 Binary** | Equal-length binary edits (`2.34.0`–`2.42.0+` incl. `2.41.3`, adaptive `autoprofile`, `isBinaryLine` Go protobuf descriptor guard, `access_control_ban`) with `--stamp` self-check, in-place incremental upgrades, and global SHA-256 original backups (skipped in `--proxy-only`) | `resources/bin/language_server[.exe]` |
| **L6 agy CLI** | Same equal-length judge patches on `agy.exe`/`agy.real` (≥50 MB) with `--version` stamp gate, bundled-profile fallback when IDE is absent, automatic `AGPatch CLI`, and persistent routing env (`HKCU\Environment` via `setx`/`reg` on Windows; `~/.zshrc`/`~/.bashrc` on macOS) setting `CLOUD_CODE_URL`, `GOOGLE_GEMINI_BASE_URL`, `AGY_CLI_DISABLE_AUTO_UPDATE=1`, `AGY_CLI_DISABLE_SAFETY_FILTERING=1` | `agy[.exe]` + `HKCU\Environment` / shell rc |

</details>

<details>
<summary><b>CLI Reference & Configuration (<code>agarmor.config.json</code>)</b></summary>

```powershell
node bin/agarmor.mjs status [--json]
node bin/agarmor.mjs verify [--json] [--layer=binary|ide|hooks|cli]
node bin/agarmor.mjs doctor [--json]
node bin/agarmor.mjs host probe [--json]
node bin/agarmor.mjs autoprofile [--apply] [--force]
node bin/agarmor.mjs sandbox --target=<installer-or-dir> [--apply]
node bin/agarmor.mjs install [--apply] [--force] [--proxy-only]
node bin/agarmor.mjs uninstall [--apply]
node bin/agarmor.mjs divert <start|stop|restart|status|watchdog>
npm test; npm run selftest
```

Key fields in [agarmor.config.json](agarmor.config.json) (preserved across installer upgrades):
- `divert.port` (`50100`, auto-shifts on conflict), `divert.proxy` (blank = auto system proxy/direct, re-resolved every 5 s; use `AGARMOR_UPSTREAM_PROXY` or `"direct"` to avoid double-proxying), `divert.mode` (`inject` / `passthrough`), `divert.frame` (`auto` — `neutral` for `pro/thinking/neon/carbon/hydrogen/helium/ultra`, `home` for `flash` & self-maintenance), `divert.neutralModels` (`[]`), `divert.probeGate` (`false`), `divert.probeRetry` (`1`), `divert.probeWaitMs` (`15000`), `divert.attemptTimeoutMs` (`90000`), `divert.injectTimeoutMs` (`300000`), `divert.maxAttempts` (`1`), `divert.escalate` (`false`), `divert.maxHistoryTurns` (`0`), `divert.modelMap` (`{}`), `divert.escalateModel` (`""`), `divert.redactSecrets` (`false`), `divert.dumpThoughts` (`false`)
- `watermark.enabled` (`true`), `watermark.bg` (`#f7f7f4` Light, `#121417` Dark, `#0b1020` Neon, `#16191e` Matte Dark Mint — legacy Mint hexes such as `#e8f7ef` auto-map to `#16191e`), `watermark.logo` (`false`), `watermark.font` (`true`), `watermark.rounded` (`true`)
- `badge.enabled` (`true`), `banner.enabled` (`true`), `freeze.enabled` (`true`), `healRetry` (`true`), `hook.stopBudget` (`1`), `hook.healBudget` (`1`), `hook.selfHealBudget` (`2`), `steps.disableNative` (`false`), `steps.analogue` (`false`)

</details>

<details>
<summary><b>Version Adaptation, Safe Upgrades & Project Layout</b></summary>

Verified profiles ship out of the box for Antigravity **`2.34.0`** (`_carried`), **`2.36.0`**, **`2.38.0`**, **`2.39.0`**, **`2.41.1`**, **`2.41.3`**, and **`2.42.0`**, while newer builds are synthesized by `autoprofile` (merges all seed catalogs, protects Go protobuf descriptor lines via `isBinaryLine`, and promotes shifted anchors scoring `>= 80`). Before installing a major new release on Windows, drop it onto **`launchers/Safe-Upgrade.cmd`** (`agarmor sandbox --target=...`) to verify ASAR + `--stamp` without touching your live IDE.

```text
AgArmor/
├── llms.txt            # Machine-readable architecture, config & CLI specification for AI agents
├── installer/          # Standalone Windows WPF Control Center (AgArmorSetup.cs)
├── launchers/          # Double-click Windows helpers (Install, Verify, Safe-Upgrade, Restart-Proxy, Uninstall)
├── bin/                # CLI entrypoint (agarmor.mjs)
├── src/                # Seven-layer engine (L0–L6), ASAR/badge v34, proxy, auto-profile, scorer, macOS platform
├── assets/             # Prompt frames, rules, space-safe Node hooks, embedded Comfortaa TTF fonts
├── profiles/           # Host compatibility catalogs (2.34.0–2.42.0 + adaptive re-anchoring)
├── scripts/            # Installer build script (build-installer.mjs), scripts/win/ & scripts/mac/
├── tools/agpatch/      # Embedded AGPatch v3.0.0 C# source (compiled into AgArmor.exe)
├── docs/               # Architecture, CLI, auto-profile/sandbox, troubleshooting & macOS guides
├── tests/              # Zero-dependency unit & integration test suite (309 pass / 0 fail)
└── agarmor.config.json # User-facing proxy, badge, theme & updater settings
```

</details>

---

## Documentation

| Guide | Audience | What You Will Find |
| :--- | :--- | :--- |
| **[README.ru.md](README.ru.md)** | Humans (RU) | Полное описание, преимущества, 4 темы и быстрый старт на русском |
| **[`llms.txt`](llms.txt)** | AI Agents / Tools | Deterministic machine-readable spec: modules, L0–L6 matrix, config schema, CLI grammar, HTTP endpoints & invariants |
| **[01 · Architecture](docs/01-architecture.md)** | Developers | How reversible layers, backups, and verification gates fit together |
| **[02 · CLI & Launchers](docs/02-cli-and-usage.md)** | Power Users | Complete reference for `launchers/*.cmd`, CLI commands, and exit codes |
| **[03 · Auto-Profile & Sandbox](docs/03-autoprofile-and-sandbox.md)** | Developers | Adaptive re-anchoring and zero-risk `Safe-Upgrade.cmd` testing |
| **[04 · Troubleshooting](docs/04-troubleshooting.md)** | Everyone | Fast fixes for proxy sign-in, locked files (`EPERM`), BYOK, and 2.39+ hook liveness |
| **[05 · macOS Guide](docs/05-macos.md)** | macOS Users | macOS installation, `ElectronAsarIntegrity` sync, ad-hoc signing, and rollback |

---

## Credits & Upstream Attribution

AgArmor is built directly upon the open-source research and engineering of the upstream community:

- **[Minglink](https://github.com/Minglink/Antigravity-jailbreak)** — Original creator of the layered architecture, equal-length binary re-anchoring methodology, Antigravity `2.36.0`/`2.39.0` host profiles, 3-state hook liveness verification, and the upstream research codebase from which AgArmor is forked.
- **[Oyetomi](https://github.com/Oyetomi)** — Author of the macOS (`darwin`) port (`src/util/platform.mjs`, `Info.plist` `ElectronAsarIntegrity` sync, Mach-O `--stamp` ad-hoc signing, `launchd` integration).
- **[manjughosa](https://github.com/manjughosa)** — Upstream fixes preventing tool-payload mutation during prompt normalization and stateless heal retries.
- **[BlackPure](https://github.com/BlackPure/AgArmor)** — AgArmor fork maintainer: standalone Windows WPF Control Center (`AgArmor.exe`), unified 4-theme 1px outline design system, L6 Windows CLI + embedded AGPatch integration, QA hardening, and release engineering.

---

## License

Intended strictly for authorized local compatibility research, reverse engineering of software you legally own, and personal configuration management. Licensed under the **Non-Commercial Research Open Source License** ([LICENSE](LICENSE)) as a fork of [Minglink/Antigravity-jailbreak](https://github.com/Minglink/Antigravity-jailbreak): the original architecture copyright and full license text are retained.
