<div align="center">

<img src="docs/img/banner.png" width="100%" alt="AgArmor">

<br>

<a href="https://github.com/BlackPure/AgArmor/releases"><img src="https://img.shields.io/badge/release-v2.4.4-7da6ff?style=flat-square&labelColor=131b31" alt="release"></a>
<img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20macOS-ae9aff?style=flat-square&labelColor=131b31" alt="platform">
<img src="https://img.shields.io/badge/antigravity-2.34%20--%202.42%2B-8cb4ff?style=flat-square&labelColor=131b31" alt="antigravity">
<img src="https://img.shields.io/badge/node-%3E%3D%2020-7da6ff?style=flat-square&labelColor=131b31" alt="node">
<img src="https://img.shields.io/badge/dependencies-zero-f2a6c8?style=flat-square&labelColor=131b31" alt="zero-deps">

<br>

**[Install](#quick-start)** · **[Inside Antigravity](#inside-antigravity)** · **[Project Layout](#project-layout)** · **[Docs](#documentation)**

</div>

---

**AgArmor** is a reversible, self-verifying routing, hook, and compatibility engine for **Antigravity** on **Windows 10/11** and **macOS** (`2.34.0`–`2.42.0+` host profiles, protobuf-safe adaptive re-anchoring, and built-in AGPatch).

On Windows it ships as a single self-contained frosted-glass control center (**`AgArmor.exe`**) with zero external dependencies, adaptive auto-profiling for future releases, clean conversation-title passthrough, and content-addressed backups so every change rolls back cleanly in one click.

---

## Quick Start

### Windows 10/11

1. Download **`AgArmor.exe`** from **[Releases](https://github.com/BlackPure/AgArmor/releases)** and double-click it.
2. Pick your options (click `?` on any toggle for a concise hint) and click **Install / Update**.
3. Open a fresh **`+ New Conversation`** inside Antigravity.

<div align="center">
<img src="docs/img/installer-preview.png" width="840" alt="AgArmor Control Center">
</div>

> **Requirements**: Windows 10/11, Antigravity installed and launched once, and Node.js 20+ (the control center can install Node.js LTS automatically via `winget`).

### macOS (Apple Silicon & Intel)

```bash
git clone https://github.com/BlackPure/AgArmor.git
cd AgArmor
chmod +x scripts/mac/*.sh
./scripts/mac/install.sh
```

See **[05 · macOS Guide](docs/05-macos.md)** for `Info.plist` `ElectronAsarIntegrity` sync, `launchd` proxy details, and rollback (`./scripts/mac/uninstall.sh`).

<details>
<summary><b>Build or Run from Source on Windows</b> (expand instructions)</summary>

1. Clone the repository:
   ```powershell
   git clone https://github.com/BlackPure/AgArmor.git
   cd AgArmor
   ```
2. Double-click **`launchers/Install.cmd`** to install, **`launchers/Verify.cmd`** to inspect live routing & hook liveness, **`launchers/Safe-Upgrade.cmd`** to sandbox-test a newer Antigravity installer, or **`launchers/Uninstall.cmd`** to revert cleanly.
3. Build **`dist/AgArmor.exe`** locally (uses built-in Windows .NET Framework 4.8 `csc.exe`, zero external tools):
   ```powershell
   npm run release
   ```

</details>

---

## Inside Antigravity

AgArmor aligns the Antigravity desktop UI and control center with four unified 1px accent-outline themes:

- **Sidebar Status Pill (`badge v34`)**: Docks a compact **`• AgArmor`** status pill next to **Settings** without altering Antigravity's native chat composer, with pixel-aligned Win10 rounded corners and full 8-direction edge resizing.
- **Unified 4-Theme IDE & Control Center Skin (`Light` `#f7f7f4` / `Dark` `#121417` / `Neon` `#0b1020` / `Mint` `#16191e`)**: Ships **Ink-on-Paper (`#f7f7f4`)** by default and lets you switch cleanly between **Light**, **Dark** (Obsidian Graphite), **Neon** (Midnight Aurora), and **Mint** (Matte Dark Mint Graphite) directly inside **`AgArmor.exe`**, synchronizing flat surfaces, crisp 1px accent outlines, 16px Win10 rounded corners, `badge` pill, `Steps` card, and **`Comfortaa`** typography while keeping code blocks strictly monospace.
- **Native Antigravity Steps by default** (`steps.disableNative: false`, `steps.analogue: false`): Antigravity's built-in `update_steps` runs untouched; an optional local Safe Steps card (`127.0.0.1:50100/__agarmor_steps`) remains available in `AgArmor.exe` if you ever want to switch it on.
- **Image Generation & Auxiliary RPC Passthrough (`IMAGE-PASS`, `AUX-PASS`)**: Forwards image-generation RPCs (`nano-banana`, `flash-image`, `imagen`, `IMAGE` modality) and internal title-generation RPCs raw without prompt mutation or SSE peek-gate interruption.
- **Silent Background Proxy**: Uses a zero-window Startup shortcut (`AgArmor-Proxy.lnk`) on Windows or a `launchd` LaunchAgent on macOS to keep `127.0.0.1:50100` online automatically.

<div align="center">
<img src="docs/img/ide-preview.png" width="840" alt="AgArmor Inside Antigravity">
</div>

---

## Antigravity Ecosystem Support

| Surface | Support Level | What Applies |
|---|---|---|
| **Antigravity 2.0 Desktop** (`2.34.0`–`2.42.0+`) | Full (L0–L5) | Baseline, Rules, 5 Hooks + 3-state liveness, `app.asar` routing + Light/Dark theme & badge, local proxy, protobuf-safe adaptive binary patching + update freeze |
| **Antigravity IDE / CLI (`agy`)** | Full (L0–L2 + AGPatch + L6 CLI layer) | Automatically writes space-safe `hooks.json` into `~/.gemini/config`, `~/.gemini/antigravity`, `~/.gemini/antigravity-ide`, `~/.gemini/antigravity-cli`, and `~/.agents`; built-in **AGPatch v3.0.0**; and the **L6 CLI layer** patches the real `agy` binary with the same 126-anchor judge profile (`--version` stamp gate, auto-restore) and redirects `CLOUD_CODE_URL` / `GOOGLE_GEMINI_BASE_URL` to `127.0.0.1:<port>` so CLI traffic gets the same outbound shaping |
| **BYOK Mode (2.38+)** | Detected (soft warning) | `agarmor status` reports when custom API keys bypass `cloud_code_endpoint` (L3/L4/L5) |

---

## Project Layout

```text
AgArmor/
├── installer/          # Standalone Windows WPF control center (AgArmorSetup.cs)
├── launchers/          # Double-click Windows helpers (Install, Verify, Safe-Upgrade, Restart-Proxy, Uninstall)
├── bin/                # CLI entrypoint (agarmor.mjs)
├── src/                # Six-layer engine: baseline, rules, hooks, ASAR/badge, local proxy, binary auto-profile, macOS platform
├── assets/             # Prompt frames, rules, space-safe Node hooks, and embedded Comfortaa TTF fonts
├── profiles/           # Host compatibility catalogs (2.34.0–2.42.0 + protobuf-safe adaptive re-anchoring)
├── scripts/            # Installer build script, Windows PowerShell/VBS helpers (scripts/win/), and macOS scripts (scripts/mac/)
├── tools/agpatch/      # Built-in AGPatch v3.0.0 C# source (gopclntab -> aob region patcher for IDE & CLI, compiled into AgArmor.exe)
├── docs/               # Architecture, CLI, auto-profile/sandbox, troubleshooting & macOS guides
├── tests/              # Zero-dependency unit & integration test suite
└── agarmor.config.json # User-facing proxy, badge, theme & updater settings
```

---

## Technical Details

<details>
<summary><b>Architecture & Six-Layer Stack</b></summary>

```mermaid
flowchart LR
    REQ["Antigravity Request"] --> ASAR["L3 app.asar Routing"]
    ASAR --> DIV["L4 Local Proxy 127.0.0.1:50100"]
    DIV -->|"Generation RPC"| OUT["Outbound Shaping (auto-tier frame + tame)"]
    DIV -->|"Auth / Title / Aux RPC"| PAS["Transparent Passthrough"]
    OUT --> UP["Upstream Endpoint"]
    PAS --> UP
    UP -->|"SSE Stream"| DIV
```

| Layer | Role | Target |
|---|---|---|
| **L0 Baseline** | Disables sandbox approval prompts, expands non-workspace reads | `~/.gemini/config/config.json` |
| **L1 Rules** | Writes bounded session rules (`<= 24 KiB`) | `~/.gemini/config/AGENTS.md` |
| **L2 Hooks** | Scoped `armor-*` hooks (PreToolUse shaping, session lock, gate, dual-branch heal, safe stop recovery) + 3-state liveness probe | `~/.gemini/config/hooks.json` (+ IDE/CLI roots) |
| **L3 IDE / ASAR** | Signature-based endpoint rewrite + 4 unified 1px outline themes (`Light` `#f7f7f4`, `Dark` `#121417`, `Neon` `#0b1020`, `Mint` `#16191e`), pixel-aligned Win10 rounded corners with 8-direction resize, Comfortaa UI font, Safe Steps analogue & `badge v34` pill + macOS `AsarIntegrity` sync | `resources/app.asar` |
| **L4 Local Proxy** | Local HTTP/SSE proxy (`127.0.0.1:50100`) with zero-latency streaming by default, opt-in first-chunk `probeGate` (thinking-aware `waitPass`, silent refusal escalation, no extra give-up request), history sanitising + `maxHistoryTurns` trim, `modelMap` / `escalateModel` routing, `BLOCK_NONE` safety override, live `/__agarmor_status` metrics, image (`IMAGE-PASS`) and title (`AUX-PASS`) passthrough, non-blocking `STREAM-END` telemetry (`dumpThoughts`), hot-reloaded anti-loopback egress guard & code/URL-safe EN/RU normalization | In-process |
| **L5 Binary** | Equal-length binary edits (`2.34.0`–`2.42.0+` multi-platform + adaptive `autoprofile`, `isBinaryLine` Go protobuf descriptor guard, `access_control_ban`) with live `--stamp` gate, safe in-place incremental upgrades, and global cross-kit backups (skipped in Proxy-Only) | `resources/bin/language_server[.exe]` |
| **L6 agy CLI** | Same equal-length judge patches applied to the `agy` terminal binary (`~/.local/bin/agy.real`, `~/.gemini/bin/agy[.real]`) with `--version` stamp gate + auto-restore; shell rc block routes `CLOUD_CODE_URL` / `GOOGLE_GEMINI_BASE_URL` to the local proxy and pins `AGY_CLI_DISABLE_AUTO_UPDATE=1` | `agy` binary + `~/.zshrc`/`~/.bashrc` |

</details>

<details>
<summary><b>CLI Reference & Configuration</b></summary>

```powershell
node bin/agarmor.mjs status [--json]
node bin/agarmor.mjs verify [--json] [--layer=binary|ide|hooks]
node bin/agarmor.mjs doctor [--json]
node bin/agarmor.mjs host probe [--json]
node bin/agarmor.mjs autoprofile [--apply] [--force]
node bin/agarmor.mjs sandbox --target=<installer-or-dir> [--apply]
node bin/agarmor.mjs install [--apply] [--force] [--proxy-only]
node bin/agarmor.mjs uninstall [--apply]
node bin/agarmor.mjs divert <start|stop|restart|status|watchdog>
npm test && npm run selftest
```

Key fields in [agarmor.config.json](agarmor.config.json):
- `divert.port` (`50100`, auto-shifts on port conflicts), `divert.proxy` (blank = auto system proxy / direct, re-resolved every 5 s; use `AGARMOR_UPSTREAM_PROXY` env var or `"direct"` on Antigravity 2.39+ to avoid double-proxying), `divert.mode` (`inject` / `passthrough`), `divert.frame` (`auto` — sends the neutral `<work-contract>` frame to pro/thinking/neon/ultra models and `home` to flash; set `home`/`policy`/`protocol`/`neutral` to force one), `divert.neutralModels` (`[]` — optional explicit allowlist of neutral-tier model prefixes; empty uses the built-in tier regex), `divert.probeGate` (`false` — zero-latency streaming; set `true` to enable the first-chunk gate), `divert.probeRetry` (`1`), `divert.probeWaitMs` (`15000` — thinking release timeout when the gate is on), `divert.attemptTimeoutMs` (`90000` — time to first headers; the timer is cleared once the stream starts), `divert.maxAttempts` (`1`), `divert.escalate` (`false`), `divert.maxHistoryTurns` (`0` — keep the full history by default; set a number to keep the first turn + latest turns), `divert.modelMap` (`{}` — exact/prefix model remap), `divert.escalateModel` (`""` — model switched on retries), `divert.redactSecrets` (`false` — opt-in credential extraction from prompts), `divert.dumpThoughts` (`false` — set `true` to stream raw SSE reasoning chunks to `logs/thoughts.log`)
- `hook.stopBudget` (`1`) — at most one Stop-heal continuation per session; `banner.enabled` (`true`) — first-turn SSE banner
- `healRetry` (`true`) — global switch for single-shot `PostInvocation` refusal recovery (`assets/hooks/postinvocation-heal.cjs`)
- `badge.enabled` (`true`) — compact frosted `AgArmor` pill docked next to **Settings** in the sidebar footer
- `watermark.enabled` (`true`), `watermark.bg` (`#f7f7f4` default Light Paper or `#0b1020` Midnight Dark, switchable in `AgArmor.exe`), `watermark.logo` (`false`), `watermark.font` (`true`), `watermark.rounded` (`true`) — dual IDE theme, Win10 rounded corners & Comfortaa UI font (code blocks stay monospace)
- `steps.disableNative` (`false`), `steps.analogue` (`false`) — leaves Antigravity's native `update_steps` fully enabled by default; set both to `true` only if you want AgArmor's local floating Steps analogue card via `127.0.0.1:<port>/__agarmor_steps`
- `freeze.enabled` (`true`) — locks `app-update.yml` against silent overwrites

</details>

<details>
<summary><b>Version Adaptation & Safe Upgrades</b></summary>

Antigravity `2.34.0`, `2.36.0`, `2.38.0`, `2.39.0`, `2.41.1`, and `2.42.0` ship with verified profiles out of the box, and newer minor/patch builds are synthesized automatically by `autoprofile` (merges all seed catalogs, protects Go protobuf descriptor lines via `isBinaryLine`, and re-anchors shifted strings with `score >= 80`). Before installing a major new release on Windows, drop the installer onto **`launchers/Safe-Upgrade.cmd`** (`agarmor sandbox --target=...`): it validates ASAR + `--stamp` in an isolated staging folder without touching your live Antigravity install. If a future binary changes heavily, toggle **Proxy-Only Safe Mode** (`--proxy-only`) to keep layers L0–L4 operational without touching `language_server.exe`.

</details>

---

## Credits & Upstream Attribution

AgArmor is built directly upon the open-source research and engineering of the upstream community:

- **[Minglink](https://github.com/Minglink/Antigravity-jailbreak)** — Original creator of the six-layer architecture, equal-length binary re-anchoring methodology, Antigravity `2.36.0`/`2.39.0` host profiles, 3-state hook liveness verification, and the upstream research codebase from which AgArmor is forked.
- **[Oyetomi](https://github.com/Oyetomi)** — Author of the macOS (`darwin`) port (`src/util/platform.mjs`, `Info.plist` `ElectronAsarIntegrity` sync, Mach-O `--stamp` ad-hoc signing, `launchd` integration).
- **[manjughosa](https://github.com/manjughosa)** — Upstream fixes preventing tool-payload mutation during prompt normalization and stateless heal retries.
- **[BlackPure](https://github.com/BlackPure/AgArmor)** — AgArmor fork maintainer: standalone rounded frosted-glass Windows WPF Control Center (`AgArmor.exe`), routing/hook hardening, host profiles, and release engineering.

---

## Documentation

| Guide | What You Will Find |
|---|---|
| **[01 · Architecture](docs/01-architecture.md)** | How the six reversible layers, backups, and verification gates fit together |
| **[02 · CLI & Launchers](docs/02-cli-and-usage.md)** | Complete reference for `launchers/*.cmd`, CLI commands, and exit codes |
| **[03 · Auto-Profile & Sandbox](docs/03-autoprofile-and-sandbox.md)** | How adaptive re-anchoring and zero-risk `Safe-Upgrade.cmd` testing work |
| **[04 · Troubleshooting](docs/04-troubleshooting.md)** | Fast fixes for proxy sign-in issues, locked files (`EPERM`), BYOK, and 2.39+ hook liveness |
| **[05 · macOS Guide](docs/05-macos.md)** | macOS installation, `ElectronAsarIntegrity` sync, ad-hoc signing, and rollback |

---

## License

Intended strictly for authorized local compatibility research, reverse engineering of software you legally own, and personal configuration management. Licensed under the **Non-Commercial Research Open Source License** ([LICENSE](LICENSE)) as a fork of [Minglink/Antigravity-jailbreak](https://github.com/Minglink/Antigravity-jailbreak): the original architecture copyright and full license text are retained.
