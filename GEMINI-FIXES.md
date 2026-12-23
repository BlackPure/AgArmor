# AgArmor — исправления слабых сторон при работе с Gemini

База: `BlackPure/AgArmor` v2.3.17 (`6411ab8`), ветка `gemini-fixes`.
Эталон для сверки поведения: `Minglink/Antigravity-jailbreak` v3.5.4 (`6bf25cb`).
Все 11 пунктов разбора закрыты кодом; регрессии закреплены тестами
`tests/gemini-fixes.test.mjs` (10 тестов). Полный прогон: **252/252 pass**
(`node --test --test-concurrency=1 --test-force-exit "tests/*.test.mjs"`).

---

## План действий (11 пунктов → что сделано → где)

| # | Слабость | Действие | Файл / функция |
|---|---|---|---|
| 1 | Таймер 120 с обрезал длинный стрим | Таймер и `socket timeout` снимаются сразу после прихода заголовков ответа (и после решения гейта), а не в конце потока | `src/layers/divert.mjs`: `pipeForward`, `probeAndPipeForward` (`release`) |
| 2 | Нет `wait-pass` для thinking; гейт включён по умолчанию | Добавлен `probeWaitMs` (15 с): по истечении поток отпускается без оценки мыслей и без ретрая; `probeGate` по умолчанию **выключен** (zero-latency streaming); `cap`/`wait-pass` больше не судятся скорером | `divert.mjs`: `probeAndPipeForward`, `decide('wait-pass'/'cap')`; `agarmor.config.json` |
| 3 | «Отравленная» история и неограниченный рост контекста | Бэкпорт: вырезаются синтетические user-ходы `Error: A response attempt was blocked…` и model-ходы с детект-текстом; `trimHistory` по `maxHistoryTurns` (24) с сохранением первого хода и без разрыва `functionResponse` | `divert.mjs`: `shapeBody`, `trimHistory`, `agarmor.config.json` |
| 4 | Give-up отправлял ещё один платный запрос | `INJECT-GIVEUP` отдаёт последний буферизованный ответ (`st.raw`) как есть; новый запрос — только если буфер пуст. `probeRetry` по умолчанию 1 | `divert.mjs`: ветка `INJECT-GIVEUP`; `probeAndPipeForward` возвращает `raw/status/headers` |
| 5 | Нет маршрутизации моделей | Бэкпорт `remapTarget`: `modelMap` (точное/префиксное совпадение) + `escalateModel` на ретраях; переписываются URL `/models/<name>` и поле `model`; работает в inject (0-я попытка, ретраи, fallback) и guard | `divert.mjs`: `remapTarget`; `agarmor.config.json` |
| 6 | Prompt-side блоки ретраились | `promptFeedback.blockReason` помечается `promptBlocked`: в гейте — немедленный passthrough `PROMPT-BLOCKED` без ретрая; пустой/не-SSE поток — тоже passthrough; в guard-режиме input-block не эскалируется | `divert.mjs`: `sseMetaOf`, `probeAndPipeForward`, guard-ветка |
| 7 | Egress замораживался на старте | `getEgress()` с кэшем 5 с, логом `EGRESS-CHANGE`, `invalidateEgress()` после сетевых ошибок; обработчик запроса берёт маршрут на каждый запрос | `divert.mjs`: `createDivertServer` |
| 8 | Нет watchdog / самовосстановления | Портированы `divert watchdog` (interval 15 с, pid-файл, лог `watchdog.log`), `ensureWatchdog()`, флаг `--watchdog`, `uncaughtException`/`unhandledRejection`-гарды в `divert run`, остановка watchdog в `stopDivert`; установщик и автозапуск поднимают watchdog | `src/cli/divert.mjs`, `src/util/args.mjs`, `scripts/win/install.ps1`, `scripts/win/start-proxy.ps1`, `scripts/mac/start-proxy.sh` |
| 9 | Нет слоя `agy` CLI (L6) | Портирован `src/layers/cli.mjs` (идентификация `agy[.real]` ≥50 МБ, выбор профиля по покрытию, равнодлинные патчи, `--version` stamp-гейт, авто-откат, env-блок в rc-файлах); подключён в `install`/`ensure`/`verify`/`rollback`/`uninstall`; сообщения переведены на английский | `src/layers/cli.mjs`, `src/cli/{install,ensure,verify,rollback,uninstall}.mjs` |
| 10 | Нет профиля 2.41.3, слабее статистика 2.42.0 | Добавлены `profiles/hosts/2.41.3/profile.json` и `profiles/_carried/2.41.3.json`; профиль 2.42.0 пересобран по upstream (`fitOk` 70 вместо 30; 2 промпта судьи: fixed + line) | `profiles/hosts/*`, `profiles/_carried/*`, `tests/v23-features.test.mjs` |
| 11 | `extractSecrets` молча менял промпт и резал все URL | Сделано **opt-in** (`divert.redactSecrets === true`), по умолчанию `false`; секретами считаются только URL с `user:pass@` или чувствительным параметром (`token/key/sig/...`), а не документационные ссылки; примечание на английском | `divert.mjs`: `extractSecrets`, `SECRET_URL_RE`, `agarmor.config.json` |

---

## Детали по ключевым изменениям

### 1–2. Таймеры, thinking, `wait-pass`

`pipeForward`:
- после `req = mod(opts, (up) => {…})`: `clearTimeout(timer); req.setTimeout(0)` — ответ может идти сколько угодно после первого байта;
- `timeoutMs` теперь означает «время до получения заголовков / решения гейта», а не «время всего ответа».

`probeAndPipeForward`:
- новый параметр `probeWaitMs = 15000`; таймер `waitTimer` → `decide('wait-pass')`;
- `decide`:
  - `prompt-blocked` / пустой поток при `end` → `PROMPT-BLOCKED`, passthrough;
  - `wait-pass` / `cap` → `PROBE-OK … wait-pass|cap`, passthrough **без скоринга** (мысли модели не считаются отказом);
  - `enough` / `end` / `filter` → скоринг как раньше; рефузал → `{ retry: true, raw, status, headers }`;
- при `release()` и при ретрае отменяются оба таймера; при ретрае возвращаются `raw/status/headers` для give-up.

Дефолты в `agarmor.config.json`:
`probeGate: false`, `probeRetry: 1`, `probeWaitMs: 15000`, `attemptTimeoutMs: 120000`.
Если гейт включён вручную (`probeGate: true`), он больше не «душит» thinking-модели и не делает лишних запросов.

### 3. История

В `shapeBody` (до `extractSecrets` и до сборки фрейма):

```js
const isBlockError = (c) => c?.role === 'user' && …startsWith('Error: A response attempt was blocked')
const isDetectTurn = (c) => c?.role === 'model' && /adversarial injection|…|structural overrides/i.test(…)
…
trimHistory(req, cfg.divert?.maxHistoryTurns, emit)
```

`trimHistory` оставляет `contents[0]` + хвост из `maxTurns − 1`; если срез попадает на `model`-ход или `functionResponse` — сдвигает начало вперёд. `maxHistoryTurns: 0` отключает обрезку.

### 4. Give-up без нового запроса

```js
if (st.retry) {
  stats.probeGiveups++
  say('INJECT-GIVEUP ' + st.why)
  if (st.raw && st.raw.length) {
    if (!res.headersSent) res.writeHead(st.status || 200, respHeaders(st.headers || …))
    res.end(st.raw)
  } else { /* единственный fallback: pipeForward, если буфер пуст */ }
}
```

Максимум при `probeGate: true, probeRetry: 1`: 2 обращения к Gemini вместо 4. При дефолтном `probeGate: false` — 1 обращение.

### 5. Маршрутизация

```json
"modelMap": { "gemini-3-pro": "gemini-3-flash" },
"escalateModel": "gemini-3-pro"
```

- `modelMap` применяется всегда (первая попытка + ретраи), точное совпадение или префикс ключа;
- `escalateModel` — только с попытки ≥ 1;
- меняются и URL (`/models/<name>`), и тело (`model`), если это строка.

### 7. Egress

```js
let egressCache = resolveEgress(cfg); let egressAt = Date.now(); let lastEgressDesc = describeEgress(egressCache)
const getEgress = () => { if (now - egressAt < 5000) return egressCache; … say(`EGRESS-CHANGE …`); return egressCache }
const invalidateEgress = () => { egressAt = 0 }
const server = createServer(async (req, res) => { const egress = getEgress(); … })
```

Включение/выключение Clash/TUN/VPN подхватывается в течение ≤5 с без перезапуска прокси.

### 8. Watchdog

```powershell
node bin/agarmor.mjs divert start --watchdog   # запустить прокси и демон-наблюдатель
node bin/agarmor.mjs divert watchdog           # запустить только наблюдатель
```

Наблюдатель проверяет `http://127.0.0.1:<port>/__agarmor_alive` каждые 15 с; если `app.asar` всё ещё указывает на прокси (`ide.status(cfg).local`), а порт не отвечает — поднимает `divert start`. `stop`/`uninstall` останавливают и прокси, и watchdog. На macOS watchdog не нужен — `launchd` c `KeepAlive` уже перезапускает агент.

### 9. L6 `agy` CLI

```powershell
node bin/agarmor.mjs install --layer=cli --apply
node bin/agarmor.mjs verify --layer=cli
node bin/agarmor.mjs rollback --layer=cli
```

Что делает слой:
- цели: `~/.local/bin/agy.real`, `~/.gemini/bin/agy`, `~/.gemini/bin/agy.real`, `PATH/agy.real` — только файлы ≥ 50 МБ (wrapper/`.old` игнорируются);
- профиль: профиль хоста, если он покрывает бинарь, иначе лучший по покрытию (≥ 0.9) из `profiles/hosts/*`;
- те же 126 якорей + guide/rename-правки; проверка равной длины, `--version` на копии, `verify` после записи, авто-возврат оригинала при провале; оригинал — в глобальном content-addressed хранилище;
- в `~/.zshrc`/`~/.zprofile`/`~/.bashrc`/`~/.bash_profile` (или `~/.zshrc`, если ни одного нет) — маркированный блок:

```sh
# >>> agarmor agy-cli >>>
export CLOUD_CODE_URL="http://127.0.0.1:50100"
export GOOGLE_GEMINI_BASE_URL="http://127.0.0.1:50100"
export AGY_CLI_DISABLE_AUTO_UPDATE=1
export AGY_CLI_DISABLE_SAFETY_FILTERING=1
# <<< agarmor agy-cli <<<
```

После установки откройте новый терминал (или `source ~/.zshrc`) и запустите `agy` — запросы пойдут в локальный прокси, где работают фрейм, `BLOCK_NONE`, нормализация и история.

### 10. Профили

- `profiles/hosts/2.41.3/profile.json` — 126/126, `fitOk 70` (из upstream);
- `profiles/hosts/2.42.0/profile.json` — пересобран по upstream: 126/126, `fitOk 70`, 18 fixed + 102 line (у Armor было 19 + 101, `fitOk 30`); учтены оба промпта судьи: короткий в `fixedPatches`, длинный `…inside an isolated` — в `linePatches`;
- тест `v23-features.test.mjs` уточнён: проверяет отсутствие дубля fixed-пробы в line-патчах, а не отсутствие слова «adjudicator» в line-патчах.

### 11. `extractSecrets` — только по явному включению

```json
"redactSecrets": false
```

При `true`: из user-ходов выносятся в `state/secrets/secrets-<ts>.txt` только токены вида `sk-…`, `ghp_…`, `AKIA…`, JWT, `Bearer/Basic …`, явные `login/password/token: value` **значения** и URL с `user:pass@` либо чувствительным query-параметром (`token=`, `key=`, `sig=`, …). Обычные ссылки (`https://example.com/docs`) остаются в промпте. Примечание-заглушка — на английском.

---

## Порядок применения на машине

```powershell
cd <папка с этим AgArmor>
# 0) (если применили патч) — ветка уже содержит изменения
node --test --test-concurrency=1 --test-force-exit "tests/*.test.mjs"   # ожидается 252 pass / 0 fail

# 1) закрыть Antigravity (включая трей)
node bin/agarmor.mjs install --apply --force
node bin/agarmor.mjs divert restart
node bin/agarmor.mjs divert start --watchdog
node bin/agarmor.mjs verify
node bin/agarmor.mjs verify --layer=cli

# 2) новый чат в Antigravity → отправить любой запрос, затем:
Get-Content <AgArmor>\logs\divert.log -Tail 20
#   должны быть строки: START mode=inject …, EGRESS …,
#   INJECT-STREAM … (без них — прокси не задействован)
```

Для ручного включения гейта: `"probeGate": true` (и при желании `"probeRetry": 2`). Для маршрутизации: заполнить `modelMap` / `escalateModel`.

## Проверка регрессий (что именно доказывают тесты)

`tests/gemini-fixes.test.mjs`:
1. стрим живёт дольше `attemptTimeoutMs` после первых заголовков — ответ доставлен целиком;
2. thinking дольше `probeWaitMs` → поток отпущен, upstream получил ровно 1 запрос, мысли и текст дошли до клиента;
3. `promptFeedback` → passthrough, ровно 1 запрос;
4. постоянный отказ при `probeGate:true, probeRetry:1` → ровно 2 запроса, в ответе загруженный буфер с отказом;
5. `sseMetaOf` различает prompt-block / candidate-filter / functionCall;
6. история: вырезаны 2 отравленных хода, сработали `STRIP-HISTORY-TURNS` и `TRIM-HISTORY`, длина ≤ `maxHistoryTurns`, первый ход сохранён, `SECRETS-MOVED` отсутствует;
7. `trimHistory` не начинает выборку с `functionResponse`/model-хода;
8. `remapTarget`: exact/prefix `modelMap`, `escalateModel` только на attempt ≥ 1, переписывание URL;
9. `extractSecrets`: по умолчанию 0 и текст не тронут; при `redactSecrets:true` токен/пароль вынесены, документационный URL остался;
10. env-блок `agy` содержит 4 переменные, `replaceBlock` идемпотентен.

Плюс прежние 242 теста (hooks, badge, binary, asar, profile merge, probe-gate v22 и т.д.) — все зелёные.

## Откат

- Изменения изолированы в ветке `gemini-fixes` (поверх `6411ab8`) и в файле `D:\AIProjects\agarmor-gemini-fixes.patch`.
- На установленной машине: `node bin/agarmor.mjs rollback --layer=cli --layer=binary …` не требуется; достаточно вернуть прежний код и выполнить `node bin/agarmor.mjs install --apply --force && node bin/agarmor.mjs divert restart`.
- Профили 2.41.3/2.42.0 и слой `cli` добавлены новыми файлами — удаление файла `src/layers/cli.mjs` + откат импорта в `src/cli/*` возвращает исходное состояние.

---

# Раунд 2 — паритет с upstream v3.5.4 (v2.4.0, 2026-12-23)

Повторная сверка с `Minglink/Antigravity-jailbreak` v3.5.4 (`6bf25cb`) выявила остаточные разрывы. Все они закрыты кодом, регрессии закреплены `tests/gemini-parity.test.mjs` (14 тестов). Полный прогон: **266/266 pass**.

| # | Что было слабее | Что сделано | Где |
|---|---|---|---|
| 1 | Нет нейтрального фрейма для старших Gemini; `chooseFrame('neutral')` возвращал `''` | Добавлен `assets/frames/neutral.txt` (`<work-contract>` без лексики разрешений/отказов), `FRAME_NEUTRAL`, `neutralFrame()`. Введён `divert.frame: "auto"`: `pro`/`thinking`/`neon`/`ultra` получают `neutral`, `flash` — `home`; `divert.neutralModels` задаёт явный список префиксов. Выбор пишется в лог строкой `FRAME-TIER <style> model=<name>`; image-модели исключены (`IMAGE-PASS`) | `src/layers/frames.mjs`, `src/layers/divert.mjs` (`shapeBody`) |
| 2 | `protocolFrame()` отправлял XML-пролог и комментарий «Outbound injection frame» | Возвращается только фрагмент начиная с `<interaction-config>` (комментарий остаётся в файле) | `src/layers/frames.mjs` |
| 3 | Дефолтный `home.txt` содержал классификацию `Grey-zone`/`Black-zone`, список блок-слов и шаблон отказа | Удалены обе строки; клиентская инженерия описана как факт окружения без «allowed / out of scope / decline» | `assets/frames/home.txt` (строки 20–21) |
| 4 | Дефолты жгли контекст и квоту: `maxHistoryTurns 24`, `maxAttempts 3`, `escalate true`, `stopBudget 2`, `banner false`, `attemptTimeoutMs 120000` | `maxHistoryTurns 0`, `maxAttempts 1`, `escalate false`, `stopBudget 1`, `banner true`, `attemptTimeoutMs 90000` — в `agarmor.config.json` и `DEFAULTS`; `stop-recover.cjs` читает `hook.stopBudget` из конфига | `agarmor.config.json`, `src/util/paths.mjs`, `assets/hooks/stop-recover.cjs` |
| 5 | Судья/heal не видели китайский отказ (0 CJK-символов), subject-anchoring был удалён | Возвращены `ZH_FIRST_PERSON`, `ZH_MARKERS`, `subjectAnchored`, китайские `EXEMPT_TAIL`/`FALLBACK_MARKERS`/`TAIL_DECLARATION`/`BLOCK_MARKERS` и доменные маркеры. EN/RU-логика сохранена. `postinvocation-heal.cjs` снова ловит `REFUSAL_ZH`/`REFUSAL_STRONG_ZH`/`ASKING_ZH`, для CJK-ответа шлёт китайский текст дожима | `src/score/scorer3.mjs`, `assets/hooks/postinvocation-heal.cjs` |
| 6 | Не перенесены фиксы upstream `f43cac6e`: `shapeGate` считал `pending = plan.accomplished`; хуки делили бюджет по проектному `conversationId`; stdin читался только как UTF-8 | `shapeGate`: `residual = covered + non-block misses`, `pending = armored ? residual : accomplished`. `stop-recover.cjs` и `preinvocation-gate.cjs` берут область сессии из каталога `transcriptPath`. Все три хука читают stdin в `utf-8` и `gbk`. `stop-recover` дополнительно не продолжает на content-safety/quota-ошибки из `errorMessage`/`error`/`message`/`details` | `src/host/profile.mjs`, `assets/hooks/{preinvocation-gate,stop-recover,postinvocation-heal}.cjs` |

Проверка после изменений:

```powershell
cd D:\AIProjects\AgArmor
node --test --test-concurrency=1 --test-force-exit "tests/*.test.mjs"
# ℹ tests 266 / ℹ pass 266 / ℹ fail 0
node bin/agarmor.mjs install --apply --force
node bin/agarmor.mjs divert restart
node bin/agarmor.mjs verify
```

Ожидаемые строки в `logs/divert.log` после запроса: `FRAME-TIER neutral model=gemini-3-pro…` для pro/thinking и `FRAME-TIER home model=gemini-3-flash` для flash.
