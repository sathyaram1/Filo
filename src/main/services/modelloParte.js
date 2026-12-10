// Se un modello partirebbe adesso per una funzione, con le impostazioni in vigore (#1698.1): la regola sola che dicono
// la chat prima dell'OK, la riga della pagina Modelli, l'avviso della griglia e la cifra accanto al modello. Non chiama
// modelli: la chiamata vera applica gli stessi cancelli (openrouter.js). Prove: tests/modelli-per-funzione.spec.mjs.

'use strict';

const ATTESA_HOST_MS = 3000;

// Paga Filo se la chiave che parte non è dell'utente; senza nessuna chiave ancora (prima dell'accesso) pagherebbe Filo.
async function pagaFilo(apiKey) {
  if (!apiKey) return true;
  const K = globalThis.SN_WALLET_MAIN;
  if (!K || typeof K.keySourceOf !== 'function') return false;
  try { return ['personal', 'factory'].includes(await K.keySourceOf(apiKey)); } catch (_) { return false; }
}
// Chi paga, il giudizio solo dell'avviso sotto la catena, della cifra accanto al modello e della chat (#1694.1): la pagina
// dei Modelli predefiniti sceglie per chi paga coi crediti; una chiave propria scritta nella pagina, non salvata, paga lei.
async function pagaFiloPer(eff, { predefiniti = false, chiavePropria = false } = {}) {
  if (predefiniti) return true;
  if (chiavePropria) return false;
  return pagaFilo((eff && eff.apiKeys && eff.apiKeys.openrouter) || '');
}

const audioDi = (action) => {
  const A = globalThis.SN_CONST.ACTIONS;
  return action === A.TTS || action === A.TRANSCRIBE_AUDIO;
};

/**
 * `entry` { provider, model, weights }; `eff` le impostazioni effettive. `pesi: false` salta «solo pesi aperti» (la griglia
 * lo dice sotto l'interruttore); `hostSempre: false` chiede chi serve il modello solo per voce e dettatura.
 * `tettoHostMs` 0 = senza tetto. → { ok: true } | { ok: false, motivo: 'pesi' | 'crediti' | 'host', reason?, excluded?, incerto? }
 */
async function verdetto(entry, { action, eff = {}, routing, filoPays, pesi = true, hostSempre = true, tettoHostMs = ATTESA_HOST_MS } = {}) {
  const C = globalThis.SN_CONST;
  const e = entry || {};
  if (!e.model) return { ok: true };
  if (pesi && C.openWeightsBlockKind(eff.openWeightsOnly === true, e)) return { ok: false, motivo: 'pesi' };
  if ((e.provider || 'openrouter') !== 'openrouter') return { ok: true };
  const apiKey = (eff.apiKeys && eff.apiKeys.openrouter) || '';
  const paga = typeof filoPays === 'boolean' ? filoPays : await pagaFiloPer(eff);
  if (paga && !(await C.creditsAllowModelLetto(e.model, e.weights))) return { ok: false, motivo: 'crediti' };
  const audio = audioDi(action);
  // Per il testo il router evita da sé gli host esclusi: non parte solo se lo servono soltanto loro.
  if (!audio && !hostSempre) return { ok: true };
  const Gate = globalThis.SN_MODEL_GATE;
  if (!Gate || typeof Gate.hostVerdict !== 'function') return { ok: true };
  const chiesta = Gate.hostVerdict({
    provider: 'openrouter', apiKey, model: e.model, filoPays,
    providerRouting: routing || C.providerRoutingFor(eff, undefined, e.weights),
  }).catch(() => null);
  const v = tettoHostMs > 0
    ? await Promise.race([chiesta, new Promise((res) => { const t = setTimeout(() => res(null), tettoHostMs); if (t.unref) t.unref(); })])
    : await chiesta;
  if (!v || v.ok) return { ok: true };
  if (!audio && v.reason !== 'excluded') return { ok: true };
  // `incerto`: chi lo serve non si è saputo adesso. Si avvisa, ma non si respinge una scelta per una rete che manca.
  const incerto = v.reason === 'unknown' || v.reason === 'zdrunknown';
  return { ok: false, motivo: 'host', reason: v.reason, excluded: v.excluded || [], ...(incerto ? { incerto } : {}) };
}

// La frase di un verdetto negativo: «Con «kimi» questa funzione non parte …».
function frase(v, label, action) {
  const I18n = globalThis.SN_I18N;
  const A = globalThis.SN_CONST.ACTIONS;
  const fn = I18n.t(action === A.TTS ? 'audio_host_fn_tts' : (action === A.TRANSCRIBE_AUDIO ? 'audio_host_fn_stt' : 'audio_host_fn_altra'));
  if (v.motivo === 'pesi') return I18n.t('audio_host_warn_pesi', label, fn);
  if (v.motivo === 'crediti') return I18n.t('audio_host_warn_crediti', label, fn);
  const esclusi = v.excluded || [];
  const key = v.reason === 'unknown' ? 'audio_host_warn_unknown' : `audio_host_warn_${v.reason}${esclusi.length > 1 ? '_many' : ''}`;
  return I18n.t(key, label, fn, new Intl.ListFormat('it', { type: 'conjunction' }).format(esclusi));
}

module.exports = { verdetto, frase, pagaFilo, pagaFiloPer, ATTESA_HOST_MS };
