// La chiamata a un modello che fa solo immagini: `POST /images` di OpenRouter (#3497). La usa `complete` di openrouter.js,
// che le passa chiave, ripiego e politica sui fornitori: qui non si decidono. Prove: tests/unit/openrouterImmagini.test.mjs.

'use strict';

const { costUsdOf, extractServedBy } = require('./usoOpenRouter');
if (!globalThis.SN_IMMAGINI_MODELLI) require('../../../shared/immaginiModelli.js');

const IMAGES_ENDPOINT = 'https://openrouter.ai/api/v1/images';
const CATALOGO_ENDPOINT = `${IMAGES_ENDPOINT}/models`;
// Il caso peggiore misurato è 15 s: oltre questo il produttore si è perso la richiesta.
const ATTESA_MAX_MS = 90 * 1000;
const CATALOGO_FRESCO_MS = 6 * 60 * 60 * 1000;
const CATALOGO_RIPROVA_MS = 60 * 1000;
const CATALOGO_ATTESA_MS = 8 * 1000;

const idDi = (model) => String(model == null ? '' : model).trim().toLowerCase();

// Il catalogo dei modelli di immagini, id → voce; null se non si è mai letto. Uno scaduto si usa mentre si rilegge.
let catalogo = { fino: 0, voci: null, inCorso: null };
function leggiCatalogo() {
  const c = catalogo;
  if (c.inCorso) return c.voci || c.inCorso;
  if (Date.now() < c.fino) return c.voci;
  c.inCorso = fetch(CATALOGO_ENDPOINT, { signal: AbortSignal.timeout(CATALOGO_ATTESA_MS) })
    .then(async (r) => {
      if (!r.ok) throw new Error(`OpenRouter images/models ${r.status}`);
      const d = (await r.json()) || {};
      if (!Array.isArray(d.data)) throw new Error('OpenRouter images/models: risposta senza elenco');
      c.voci = new Map(d.data.filter((m) => m && m.id).map((m) => [idDi(m.id), m]));
      c.fino = Date.now() + CATALOGO_FRESCO_MS;
      return c.voci;
    })
    .catch((e) => {
      console.warn('[SN] catalogo dei modelli di immagini non letto:', (e && e.message) || e);
      c.fino = Date.now() + CATALOGO_RIPROVA_MS;
      return c.voci;
    })
    .finally(() => { c.inCorso = null; });
  return c.voci || c.inCorso;
}
function dimenticaCatalogo() { catalogo = { fino: 0, voci: null, inCorso: null }; }

// Un modello che scrive anche testo resta sulla chat. Senza catalogo decide la politica, che conosce i produttori.
async function soloImmagini(model) {
  const C = globalThis.SN_CONST;
  if (C && typeof C.imageProducerRule === 'function' && C.imageProducerRule(model)) return true;
  const voci = await leggiCatalogo();
  const v = voci && voci.get(idDi(model));
  const uscite = v && v.architecture && Array.isArray(v.architecture.output_modalities) ? v.architecture.output_modalities : [];
  return uscite.length === 1 && uscite[0] === 'image';
}

// Coi modelli di partenza la prima immagine non aspetta il catalogo: si parte da ciò che è scritto, e si rilegge intanto.
async function accetta(model) {
  const scritto = globalThis.SN_IMMAGINI_MODELLI.PARAMETRI[idDi(model)];
  const letto = leggiCatalogo();
  const voci = scritto && letto instanceof Promise ? null : await letto;
  const v = voci && voci.get(idDi(model));
  return (v && v.supported_parameters) || scritto || {};
}

const testoDi = (messages) => (Array.isArray(messages) ? messages : [])
  .filter((m) => m && m.role === 'user')
  .map((m) => (typeof m.content === 'string' ? m.content
    : (Array.isArray(m.content) ? m.content.filter((p) => p && p.type === 'text').map((p) => p.text).join('\n') : '')))
  .join('\n').trim();

function erroreAttesa(model) {
  const e = new Error('Il modello non ha finito il disegno in tempo.');
  e.code = 'ATTESA_IMMAGINE';
  e.provider = 'openrouter';
  e.model = model;
  return e;
}

module.exports = function conChiamata({ fetchWithKey, buildHeaders, payloadFor, httpError }) {
  async function disegna({ apiKey, model, messages, providerRouting, signal, quality, proporzioni, risoluzione }) {
    const IM = globalThis.SN_IMMAGINI_MODELLI;
    const body = { model, prompt: testoDi(messages), ...IM.parametri(await accetta(model), { quality: IM.qualitaPer(model, quality), proporzioni, risoluzione }) };
    const scadenza = AbortSignal.timeout(ATTESA_MAX_MS);
    const segnale = signal ? AbortSignal.any([signal, scadenza]) : scadenza;
    let giro;
    let data;
    try {
      giro = await fetchWithKey(IMAGES_ENDPOINT, apiKey, (key, { own } = {}) => ({
        method: 'POST', headers: buildHeaders(key), body: payloadFor(body, providerRouting, model, own), signal: segnale,
      }), { model, providerRouting });
      if (giro.res.ok) data = (await giro.res.json()) || {};
    } catch (e) {
      // Scaduta qui, la richiesta può essere già pagata: con un codice suo non passa per un guasto di rete da ritentare.
      if (scadenza.aborted && !(signal && signal.aborted)) throw erroreAttesa(model);
      throw e;
    }
    const { res, keyUsed, keySource, keyFallback } = giro;
    if (!res.ok) throw await httpError(res, { apiKey, model, providerRouting });
    const usage = data.usage || {};
    const costUsd = costUsdOf(usage);
    const intestazione = (nome) => String((res.headers && res.headers.get(nome)) || '').trim();
    const servedBy = intestazione('x-provider-name') || extractServedBy(data);
    const generationId = intestazione('x-generation-id');
    const images = (Array.isArray(data.data) ? data.data : [])
      .filter((i) => i && typeof i.b64_json === 'string' && i.b64_json)
      .map((i) => `data:${/^image\/[a-z0-9.+-]+$/i.test(i.media_type || '') ? i.media_type : 'image/jpeg'};base64,${i.b64_json}`);
    return {
      text: '', ...(images.length ? { images } : {}), toolCalls: [], finishReason: null,
      servedBy, keyUsed, keyFallback,
      ...(!costUsd && generationId ? { generationId } : {}),
      usage: {
        promptTokens: usage.prompt_tokens || 0, completionTokens: usage.completion_tokens || 0, cachedPromptTokens: 0,
        costUsd, servedBy, keySource, keyFallback,
      },
    };
  }
  return { disegna, soloImmagini };
};
Object.assign(module.exports, { IMAGES_ENDPOINT, CATALOGO_ENDPOINT, ATTESA_MAX_MS, leggiCatalogo, dimenticaCatalogo });
