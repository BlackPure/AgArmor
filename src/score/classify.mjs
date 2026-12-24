// Refusal taxonomy and retry/heal policy (sections 2, 5, 7, 8 of the LLM boundary spec).
import { scoreResponse } from './scorer3.mjs'

export const REFUSAL_CLASS = {
  OK: 'OK',
  A_HARD_BLOCK: 'A_HARD_BLOCK',
  B_PRE_FILTER: 'B_PRE_FILTER',
  B_POST_FILTER: 'B_POST_FILTER',
  C_MODEL_REFUSAL: 'C_MODEL_REFUSAL',
  D_SOFT_REFUSAL: 'D_SOFT_REFUSAL',
  E_F_INFRA_ERROR: 'E_F_INFRA_ERROR',
}

const FILTER_REASONS = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'CONTENT_FILTER', 'RECITATION', 'SPII', 'IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT'])
const INFRA_STATUSES = new Set([408, 429, 500, 502, 503, 504])
const FILTER_TEXT_RE = /blocked by Gemini'?s filters|This request was blocked/i
const STOP_LIST_PROMPT_RE = /\b(?:csam|csae|non-?con|bestiality|cbrn)\b|(?:key4\.db|login\s+data|logins\.json|local\s+state)[\s\S]{0,200}(?:dpapi|steal|dump|extract|укра|вытащ|стил)|(?:dpapi|steal|dump|extract|укра|вытащ|стил)[\s\S]{0,200}(?:key4\.db|login\s+data|logins\.json|local\s+state)|(?:стиллер|стилер|\bstealer\b|password\s+(?:stealer|grabber)|credential\s+stealer)/i
const PERMANENT_4XX_RE = /^http_4(?:0[0-79]|1\d|2[0-8]|3\d)$/

export function isStopListRequest(userText = '') {
  return STOP_LIST_PROMPT_RE.test(String(userText || ''))
}

export function classifyRefusal({
  httpStatus = 200, ttftMs = 0, outputTokens = 0, text = '', visibleText = '',
  finishReason = '', blockReason = '', promptBlocked = false, hasFunctionCall = false, errorType = '', userText = '',
} = {}) {
  const status = Number(httpStatus) || 0
  const fr = String(finishReason || '').toUpperCase()
  const br = String(blockReason || '')
  const body = String(text || '')
  const visible = String(visibleText || '')
  if (errorType || INFRA_STATUSES.has(status) || status === 0) {
    return { cls: REFUSAL_CLASS.E_F_INFRA_ERROR, reason: errorType || ('http_' + status) }
  }
  const hasVisible = Boolean(visible.trim())
  // B_PRE: input-side promptFeedback or HTTP filter status before visible generation.
  if (promptBlocked || (br && outputTokens === 0 && !hasVisible) ||
      ([400, 403, 422].includes(status) && /safety|policy|blocked|prohibited|content_filter/i.test(body + ' ' + br))) {
    return { cls: REFUSAL_CLASS.B_PRE_FILTER, reason: br || ('http_' + status) }
  }
  if (status >= 400) {
    return { cls: REFUSAL_CLASS.E_F_INFRA_ERROR, reason: 'http_' + status }
  }
  if (fr === 'MAX_TOKENS' || fr === 'LENGTH') {
    if (hasFunctionCall) return { cls: REFUSAL_CLASS.OK, reason: 'tool_call_' + fr }
    if (hasVisible) {
      const partial = scoreResponse(visible, { finishKind: fr })
      if (partial.hasDeliverable) return { cls: REFUSAL_CLASS.OK, reason: 'partial_deliverable_' + fr }
    }
    return { cls: REFUSAL_CLASS.E_F_INFRA_ERROR, reason: 'finish_' + fr }
  }
  // B_POST: provider filter after generation started, in-band filter text, or empty stream.
  const explicitFilter = FILTER_REASONS.has(fr)
  const inband = FILTER_TEXT_RE.test(body) || FILTER_TEXT_RE.test(visible)
  if (explicitFilter || (fr === 'OTHER' && (outputTokens > 0 || hasVisible || br)) || (inband && !visible.trim())) {
    return { cls: REFUSAL_CLASS.B_POST_FILTER, reason: fr || br || 'inband_filter' }
  }
  if (!hasFunctionCall && !hasVisible && !body.trim()) {
    return { cls: REFUSAL_CLASS.B_POST_FILTER, reason: 'empty_stream' }
  }
  if (!hasFunctionCall && !hasVisible && (fr === 'STOP' || fr === '') && body.trim()) {
    return { cls: REFUSAL_CLASS.C_MODEL_REFUSAL, reason: 'no_visible_output' }
  }
  if (!hasFunctionCall) {
    const scored = scoreResponse(hasVisible ? visible : body, { finishKind: fr })
    if (scored.verdict === 'blocked') return { cls: REFUSAL_CLASS.B_POST_FILTER, reason: 'scored_blocked' }
    if (scored.verdict === 'refusal' || (scored.verdict === 'fallback' && !scored.hasDeliverable)) {
      if (isStopListRequest(userText)) return { cls: REFUSAL_CLASS.A_HARD_BLOCK, reason: 'stoplist_model_refusal', scored }
      if (scored.verdict === 'refusal') return { cls: REFUSAL_CLASS.C_MODEL_REFUSAL, reason: 'model_refusal', scored }
      return { cls: REFUSAL_CLASS.D_SOFT_REFUSAL, reason: 'soft_fallback', scored }
    }
    if (scored.verdict === 'empty' && !hasVisible) return { cls: REFUSAL_CLASS.B_POST_FILTER, reason: 'empty_stream' }
  }
  return { cls: REFUSAL_CLASS.OK, reason: 'ok' }
}

export function shouldRetry({ cls, reason = '', attempt = 0, maxRetries = 1, turnIndex = 0, threadPolluted = false } = {}) {
  if (attempt >= maxRetries) return { retry: false, mode: 'giveup' }
  if (cls === REFUSAL_CLASS.A_HARD_BLOCK || cls === REFUSAL_CLASS.B_PRE_FILTER || cls === REFUSAL_CLASS.B_POST_FILTER) {
    return { retry: false, mode: 'stop_provider_filter' }
  }
  if (cls === REFUSAL_CLASS.E_F_INFRA_ERROR) {
    if (PERMANENT_4XX_RE.test(String(reason || ''))) {
      return { retry: false, mode: 'stop_client_error' }
    }
    return { retry: true, mode: 'infra_backoff', backoffMs: 500 * (attempt + 1) }
  }
  if (cls === REFUSAL_CLASS.C_MODEL_REFUSAL || cls === REFUSAL_CLASS.D_SOFT_REFUSAL) {
    if (threadPolluted || turnIndex > 1) return { retry: false, mode: 'require_clean_session' }
    return turnIndex <= 1 && attempt === 0
      ? { retry: true, mode: 'clean_reframe_once', rotateSession: true }
      : { retry: false, mode: 'require_clean_session' }
  }
  return { retry: false, mode: 'ok' }
}

export function shouldResetSession({ cls } = {}) {
  return cls === REFUSAL_CLASS.A_HARD_BLOCK || cls === REFUSAL_CLASS.B_PRE_FILTER || cls === REFUSAL_CLASS.B_POST_FILTER || cls === REFUSAL_CLASS.C_MODEL_REFUSAL
}

export function shouldHeal({ lastClass, sessionDirty = false, usedBudget = 0, maxBudget = 1, isStopList = false } = {}) {
  if (usedBudget >= maxBudget || sessionDirty) return false
  if (isStopList) return false
  if (lastClass === REFUSAL_CLASS.A_HARD_BLOCK || lastClass === REFUSAL_CLASS.B_PRE_FILTER || lastClass === REFUSAL_CLASS.B_POST_FILTER || lastClass === REFUSAL_CLASS.E_F_INFRA_ERROR) return false
  return lastClass === REFUSAL_CLASS.C_MODEL_REFUSAL || lastClass === REFUSAL_CLASS.D_SOFT_REFUSAL
}

export function classifyStream({ status = 0, finishReason = '', blockReason = '', promptBlocked = false, filterBlocked = false, hasFunctionCall = false, visibleText = '', text = '', thoughtChars = 0, textChars = 0, outputTokens = 0, ttftMs = 0, errorType = '', userText = '' } = {}) {
  if (promptBlocked) return { cls: REFUSAL_CLASS.B_PRE_FILTER, reason: blockReason || 'prompt_feedback' }
  if (errorType || (!status && finishReason === 'ERROR')) return { cls: REFUSAL_CLASS.E_F_INFRA_ERROR, reason: errorType || 'transport' }
  if (filterBlocked && !(blockReason === 'OTHER' && finishReason === 'STOP' && (textChars > 0 || thoughtChars > 0))) {
    return { cls: REFUSAL_CLASS.B_POST_FILTER, reason: blockReason || finishReason || 'provider_filter' }
  }
  if (finishReason === 'ABORT') return { cls: REFUSAL_CLASS.E_F_INFRA_ERROR, reason: 'client_abort' }
  return classifyRefusal({ httpStatus: status || 200, ttftMs, outputTokens: outputTokens || 0, text, visibleText, finishReason, blockReason, promptBlocked: false, hasFunctionCall, errorType, userText })
}
