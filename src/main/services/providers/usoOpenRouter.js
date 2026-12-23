// Legge il conto di una risposta di OpenRouter: costo, cache, ragionamento e chi ha servito. Pura, niente rete.
// La usano openrouter.js e openrouterImmagini.js. Prove: tests/unit/openrouterUsage.test.mjs e i test del costo.

'use strict';

// Il costo in dollari che il router dichiara, null se non lo dice. Con una chiave del fornitore data a OpenRouter
// (BYOK, #1582) `cost` è solo la sua commissione: il resto, `upstream_inference_cost`, conta lo stesso nel tetto.
const numeroDetto = (v) => (v == null || v === '' ? NaN : Number(v));
function costoDichiarato(cost, byok, upstream, parti) {
  const c = Number(cost);
  const base = Number.isFinite(c) ? c : null;
  if (byok !== true) return base;
  let up = numeroDetto(upstream);
  if (!Number.isFinite(up)) up = (parti || []).map(numeroDetto).filter(Number.isFinite).reduce((a, b) => a + b, 0);
  return up > 0 ? (base || 0) + up : base;
}

function costoDaUsage(usage) {
  const u = usage && typeof usage === 'object' ? usage : {};
  const d = u.cost_details && typeof u.cost_details === 'object' ? u.cost_details : {};
  return costoDichiarato(u.cost, u.is_byok, d.upstream_inference_cost, [d.upstream_inference_prompt_cost, d.upstream_inference_completions_cost]);
}

// 0 se assente: chi lo legge sa che deve stimare.
function costUsdOf(usage) {
  const c = costoDaUsage(usage);
  return Number.isFinite(c) && c > 0 ? c : 0;
}

// I token letti dalla cache del fornitore (#422): senza questo numero «riuso a zero» e «riuso pieno» sono
// indistinguibili, ed è la sola prova che il prefisso immutabile dei prompt funziona. 0 o assente = nessun riuso.
function cachedPromptTokens(usage) {
  if (!usage || typeof usage !== 'object') return 0;
  const d = usage.prompt_tokens_details || usage.promptTokensDetails || null;
  const v = (d && (d.cached_tokens != null ? d.cached_tokens : d.cachedTokens))
    != null ? (d.cached_tokens != null ? d.cached_tokens : d.cachedTokens)
    : usage.cached_tokens;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// L'host dice quanta parte del contesto ha letto dalla cache? Uno zero detto e un campo assente sono due cose (#1464).
function cacheDetta(usage) {
  if (!usage || typeof usage !== 'object') return false;
  const d = usage.prompt_tokens_details || usage.promptTokensDetails || null;
  return Boolean(d && (d.cached_tokens != null || d.cachedTokens != null)) || usage.cached_tokens != null;
}

// I token di ragionamento della risposta; null se l'host non li dice (#1464).
function reasoningTokensOf(usage) {
  const d = usage && typeof usage === 'object' ? (usage.completion_tokens_details || usage.completionTokensDetails || null) : null;
  const v = d ? (d.reasoning_tokens != null ? d.reasoning_tokens : d.reasoningTokens) : null;
  const n = v == null ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// I token SCRITTI in cache (i modelli coi punti espliciti): con le letture dicono se la cache scatta davvero.
function cacheWriteTokens(usage) {
  if (!usage || typeof usage !== 'object') return 0;
  const d = usage.prompt_tokens_details || usage.promptTokensDetails || {};
  const n = Number(d.cache_write_tokens != null ? d.cache_write_tokens : d.cacheWriteTokens);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Chi ha DAVVERO servito la risposta (#421): di norma `provider` in cima, a volte dentro la choice.
function extractServedBy(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const v = obj.provider || obj.choices?.[0]?.provider || null;
  return (typeof v === 'string' && v.trim()) ? v.trim() : null;
}

module.exports = { costoDichiarato, costoDaUsage, costUsdOf, cachedPromptTokens, cacheDetta, reasoningTokensOf, cacheWriteTokens, extractServedBy };
