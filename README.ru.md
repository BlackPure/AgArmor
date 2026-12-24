<div align="center">

<img src="docs/img/banner.png" width="100%" alt="AgArmor">

<br>

**[English](README.md)** · **Русский** · **[Для ИИ-агентов (`llms.txt`)](llms.txt)**

<br>

<a href="https://github.com/BlackPure/AgArmor/releases"><img src="https://img.shields.io/badge/release-v2.4.4-7da6ff?style=flat-square&labelColor=131b31" alt="release"></a>
<img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20macOS-ae9aff?style=flat-square&labelColor=131b31" alt="platform">
<img src="https://img.shields.io/badge/antigravity-2.34%20--%202.42%2B-8cb4ff?style=flat-square&labelColor=131b31" alt="antigravity">
<img src="https://img.shields.io/badge/node-%3E%3D%2020-7da6ff?style=flat-square&labelColor=131b31" alt="node">
<img src="https://img.shields.io/badge/dependencies-zero-f2a6c8?style=flat-square&labelColor=131b31" alt="zero-deps">

<br>

**[Зачем нужен AgArmor](#зачем-нужен-agarmor)** · **[Темы и интерфейс](#темы-и-визуальный-обзор)** · **[Режимы и ограничения](#режимы-работы-и-честные-границы)** · **[Старт за 30 секунд](#быстрый-старт-за-30-секунд)** · **[Технические детали](#технические-детали)**

</div>

---

**AgArmor** — обратимый центр управления и локальный движок маршрутизации для **Antigravity IDE** (`2.34`–`2.42+`) и терминального **Antigravity CLI (`agy`)** на **Windows 10/11** и **macOS**.

Вместо ручного копания в конфигах, тихо отваливающихся после обновлений хуков и обрывающихся длинных ответов — один самодостаточный файл **`AgArmor.exe`** (на Windows) или 3 команды в терминале (на macOS), встроенная живая диагностика и полный откат к оригиналу в один клик.

---

## Зачем нужен AgArmor

1. **Установка без ручной правки файлов** — на Windows работает из одного **`AgArmor.exe`** без внешних зависимостей (Node.js 20+ при необходимости ставится сам через `winget`); на macOS скрипт сам синхронизирует `ElectronAsarIntegrity`, переподписывает бандл и поднимает `launchd`-сервис.
2. **Полная связка IDE + CLI и встроенный AGPatch** — одновременно обслуживает десктопный Antigravity и терминальный **`agy`** (через `HKCU\Environment` на Windows и shell rc на macOS), а встроенный **AGPatch v3.0.0** сам ставит региональный патч для IDE и CLI с сохранением `.orig`.
3. **Стабильные длинные ответы и умное восстановление** — локальный прокси (`127.0.0.1:50100`) стримит длинные thinking-ответы без таймаутов, автоматически выбирает фрейм под модель (`neutral` для Pro/Thinking/Neon/Carbon/Hydrogen/Helium/Ultra, `home` для Flash), не трогает генерацию картинок (`IMAGE-PASS`) и заголовки (`AUX-PASS`), а 5 хуков (`EN/RU/ZH`) проверяются 3-статусным контролем живости.
4. **4 единые темы с чёткой 1px обводкой** — **Мята**, **Тёмная**, **Светлая** и **Неон** переключаются в один клик в `AgArmor.exe` и сразу применяются в Antigravity IDE вместе со шрифтом **Comfortaa** (код остаётся моноширинным), скруглёнными углами Win10 и компактной пилюлей `• AgArmor` у **Settings**.
5. **Защита от неожиданных обновлений** — заморозка `app-update.yml`, адаптивный `autoprofile` с защитой Go protobuf-дескрипторов, песочница **`Safe-Upgrade.cmd`** для проверки новых версий без риска сломать рабочий IDE и безопасный режим **Proxy-Only**.
6. **100% обратимость в один клик** — оригиналы сохраняются в контент-адресуемых **SHA-256** бэкапах, а кнопка **Удалить** полностью возвращает Antigravity в исходное состояние.

---

## Темы и визуальный обзор

### Панель управления (`AgArmor.exe` v2.4.4 — флагманская матовая тёмная «Мята»)

<div align="center">
<img src="docs/img/installer-preview.png" width="840" alt="Панель управления AgArmor v2.4.4">
</div>

### Единая 1px дизайн-система из 4 тем

Во всех 4 темах используются плоские матовые поверхности без лишнего свечения и чёткая 1px акцентная обводка карточек, кнопок, пузырей сообщений пользователя, поля ввода, активной строки сайдбара и тумблеров в `Settings`:

| Тема | Фон (`bg` / `shell`) | Карточка | 1px обводка | Характер палитры |
| :--- | :--- | :--- | :--- | :--- |
| **Мята** *(флагман)* | `#16191E` / `#111317` | `#1E2228` | `#CDE8D7` | Матовый нейтральный графит и мягкий мятный контур |
| **Тёмная** | `#121417` / `#0D0F12` | `#1B1F24` | `#E8E6DF` | Обсидиановый графит и тёплая бумажная обводка |
| **Светлая** | `#F7F7F4` / `#EFECE5` | `#FFFFFF` | `#2A3038` | Бумажный светлый фон и строгий графитовый контур |
| **Неон** | `#0B1020` / `#080C18` | `#141E36` | `#86A6E8` | Глубокий ночной синий и спокойная стальная обводка |

<div align="center">
<img src="docs/img/themes-gallery.png" width="880" alt="Галерея 4 тем AgArmor v2.4.4 с 1px обводкой">
</div>

### Внутри Antigravity IDE

Живой интерфейс Antigravity в матовой тёмной теме «Мята» (`#16191E` / `#CDE8D7`), 1px обводка пузыря пользователя и composer, шрифт Comfortaa (моноширинный код) и компактный индикатор `• AgArmor` рядом с **Settings**:

<div align="center">
<img src="docs/img/ide-preview.png" width="880" alt="AgArmor внутри Antigravity IDE">
</div>

---

## Режимы работы и честные границы

### Три режима использования

| Режим | Кому подходит | Что настраивается |
| :--- | :--- | :--- |
| **Стандартный (Полный)** *(по умолчанию)* | Основной режим для Antigravity IDE + CLI | Все 7 слоёв (`L0`–`L6`): базовый конфиг, правила, 5 хуков, `app.asar` (маршрутизация + 4 темы), локальный прокси `:50100`, `language_server`, `agy` CLI и встроенный `AGPatch` |
| **Proxy-Only Safe Mode** | После выхода совсем свежей версии Antigravity или без правки бинарников | Только слои `L0`–`L4` (конфиг, правила, хуки, `app.asar` и локальный прокси) — исполняемые файлы `language_server` и `agy` не затрагиваются |
| **CLI-Ready (`agy` + AGPatch)** | Работа из терминала и автоматизация | Патчинг `agy.exe`/`agy.real`, постоянные переменные окружения (`HKCU\Environment` на Windows / shell rc на macOS) и `AGPatch CLI` |

### Что AgArmor делает и чего он НЕ делает

- **Только экосистема Antigravity (IDE + CLI `agy`)** — инструмент не подключается к веб-ChatGPT, веб-Claude.ai, Cursor, Windsurf или Copilot (для Android развивается отдельный APK-порт).
- **Не обходит серверные блокировки и лимиты аккаунта** — квоты Google, ошибки `429`, баны аккаунта, жёсткие серверные отсечки API (`PROHIBITED_CONTENT` / `promptFeedback`) и безусловные хард-лимиты (категория CSAM) локальный прокси не отменяет и бесплатных лимитов не добавляет.
- **Режим BYOK (Antigravity `2.38+`)** — собственные API-ключи в настройках Antigravity идут напрямую в публичный Gemini Developer API мимо слоёв `L3`–`L5` (`agarmor status` выводит предупреждение).
- **Платформы и требования** — графический `AgArmor.exe` доступен только для **Windows 10/11**; на **macOS** установка идёт через терминальные скрипты с ad-hoc переподписью `.app` (снимает Apple notarization до переустановки DMG); **Linux** в этот релиз не входит. Нужны установленный и авторизованный Antigravity + **Node.js 20+**. После крупных апдейтов Antigravity может потребоваться `autoprofile`, проверка через `Safe-Upgrade.cmd` или временный `--proxy-only`.

---

## Быстрый старт за 30 секунд

### Windows 10/11

1. Скачай **`AgArmor.exe`** со страницы **[Releases v2.4.4](https://github.com/BlackPure/AgArmor/releases/tag/v2.4.4)** (при желании сверь хеш по `SHA256SUMS.txt`) и запусти.
2. Выбери тему (`Мята` / `Тёмная` / `Светлая` / `Неон`) и нужные параметры (кнопка `?` рядом с каждым тумблером открывает короткую справку), затем нажми **Установить**.
3. Нажми **Проверить** (`Прокси :50100 Активен`, `AGPatch IDE + CLI`, хуки `5/5`) и открой новый диалог **`+ New Conversation`** в Antigravity.

### macOS (Apple Silicon и Intel)

```bash
git clone https://github.com/BlackPure/AgArmor.git
cd AgArmor
chmod +x scripts/mac/*.sh
./scripts/mac/install.sh
```

Полный откат на macOS: `./scripts/mac/uninstall.sh`. Подробности про `Info.plist` `ElectronAsarIntegrity`, ad-hoc подпись и `launchd` — в **[05 · macOS Guide](docs/05-macos.md)**.

<details>
<summary><b>Запуск или сборка из исходников на Windows</b> (развернуть)</summary>

```powershell
git clone https://github.com/BlackPure/AgArmor.git
cd AgArmor
```

- Двойной клик по **`launchers/Install.cmd`** (установка), **`launchers/Verify.cmd`** (диагностика), **`launchers/Safe-Upgrade.cmd`** (проверка новой версии Antigravity в песочнице) или **`launchers/Uninstall.cmd`** (полный откат).
- Локальная сборка **`dist/AgArmor.exe`** (использует встроенный .NET Framework 4.8 `csc.exe`, без сторонних утилит):
  ```powershell
  npm run release
  ```

</details>

---

## Технические детали

> Для ИИ-агентов и автоматизации в корне репозитория лежит плотная машинно-читаемая спецификация **[`llms.txt`](llms.txt)**.

<details>
<summary><b>Архитектура и стек слоёв (L0–L6)</b></summary>

```mermaid
flowchart LR
    REQ["Antigravity IDE / agy CLI"] --> ASAR["L3 app.asar / L6 CLI Env"]
    ASAR --> DIV["L4 Локальный прокси 127.0.0.1:50100"]
    DIV -->|"Generation RPC"| OUT["Шейпинг запросов (auto-фрейм + tame)"]
    DIV -->|"Auth / Image / Title RPC"| PAS["Прямой проброс (IMAGE-PASS / AUX-PASS)"]
    OUT --> UP["Upstream Endpoint"]
    PAS --> UP
    UP -->|"SSE-поток"| DIV
```

| Слой | Роль | Цель |
| :--- | :--- | :--- |
| **L0 Baseline** | Настройка базовых политик автозапуска/чтения без потери пользовательских ключей | `~/.gemini/config/config.json` |
| **L1 Rules** | Запись ограниченных по размеру (`<= 24 KiB`) правил сессии | `~/.gemini/config/AGENTS.md` |
| **L2 Hooks** | 5 изолированных `armor-*` хуков с 3-статусной проверкой живости и аудитом UTF-8 BOM/ключей | `~/.gemini/config/hooks.json` (+ IDE/CLI корни) |
| **L3 IDE / ASAR** | Сигнатурная маршрутизация + 4 единые 1px темы (`Мята` `#16191E`, `Тёмная` `#121417`, `Светлая` `#F7F7F4`, `Неон` `#0B1020`), шрифт `Comfortaa`, скругления Win10, `badge v34`, опциональный Safe Steps + `AsarIntegrity` на macOS | `resources/app.asar` |
| **L4 Local Proxy** | Локальный HTTP/SSE прокси (`127.0.0.1:50100`, WMI-изолированный watchdog на Windows / `launchd` на macOS): zero-latency стриминг, auto-фреймы (`neutral` для `pro/thinking/neon/carbon/hydrogen/helium/ultra`, `home` для `flash`/self-maint), прямые `/v1*/models/*:(stream)generateContent`, `IMAGE-PASS`/`AUX-PASS`, `BLOCK_NONE`, автоподхват VPN, `/__agarmor_status`, `CLIENT-ABORT` телеметрия, EN/RU/ZH нормализация и скоринг с защитой кода и диалогов | В памяти (`127.0.0.1:50100`) |
| **L5 Binary** | Равнодлинные правки (`2.34.0`–`2.42.0+` вкл. `2.41.3`, адаптивный `autoprofile`, защита Go protobuf `isBinaryLine`, `access_control_ban`), `--stamp` самопроверка и глобальные SHA-256 бэкапы (пропускается в `--proxy-only`) | `resources/bin/language_server[.exe]` |
| **L6 agy CLI** | Равнодлинные правки `agy.exe`/`agy.real` (≥50 МБ) с `--version` stamp-гейтом, фолбэком на бандл-профили без IDE, автоматическим `AGPatch CLI` и переменными окружения (`HKCU\Environment` на Windows / `~/.zshrc`, `~/.bashrc` на macOS) | `agy[.exe]` + `HKCU\Environment` / shell rc |

</details>

<details>
<summary><b>CLI-команды, конфигурация и структура проекта</b></summary>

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

- Пользовательский конфиг [agarmor.config.json](agarmor.config.json) сохраняется при обновлении через `AgArmor.exe`. Legacy-цвета старой светлой «Мяты» (включая `#e8f7ef`) автоматически маппятся в новую матовую `#16191e`.
- Полная документация: [01 · Architecture](docs/01-architecture.md), [02 · CLI & Launchers](docs/02-cli-and-usage.md), [03 · Auto-Profile & Sandbox](docs/03-autoprofile-and-sandbox.md), [04 · Troubleshooting](docs/04-troubleshooting.md), [05 · macOS Guide](docs/05-macos.md), [`llms.txt`](llms.txt).

</details>

---

## Авторы и благодарности

Проект развивается на базе open-source исследований и наработок сообщества:

- **[Minglink](https://github.com/Minglink/Antigravity-jailbreak)** — автор исходной многослойной архитектуры, методики равнодлинного бинарного перепривязывания, профилей `2.36.0`/`2.39.0`, 3-статусной проверки хуков и апстрим-репозитория, от которого создан форк AgArmor.
- **[Oyetomi](https://github.com/Oyetomi)** — автор порта под macOS (`darwin`: `src/util/platform.mjs`, синхронизация `Info.plist` `ElectronAsarIntegrity`, ad-hoc Mach-O `--stamp` подпись, интеграция с `launchd`).
- **[manjughosa](https://github.com/manjughosa)** — апстрим-исправления целостности tool-пейлоадов при нормализации и stateless heal-повторов.
- **[BlackPure](https://github.com/BlackPure/AgArmor)** — мейнтейнер форка AgArmor: автономный Windows WPF Control Center (`AgArmor.exe`), единая 4-темная система с 1px обводкой, слой Windows L6 CLI + встроенный AGPatch, QA-харденинг и релизная инженерия.

---

## Лицензия

Предназначено исключительно для авторизованных локальных исследований совместимости, анализа принадлежащего вам ПО и управления личной конфигурацией. Распространяется под **Non-Commercial Research Open Source License** ([LICENSE](LICENSE)) как форк [Minglink/Antigravity-jailbreak](https://github.com/Minglink/Antigravity-jailbreak) с сохранением оригинального авторства и текста лицензии.
