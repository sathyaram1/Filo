// #1448 — la ricerca di un segnaposto del correttore: le fonti le prende il main (Wikipedia e Wikidata, poi il web se
// è acceso), il modello del controllo ragionato ne legge il valore, e la riga torna con la fonte vera. Da una pagina
// delicata, o con un dato riservato nella ricerca, non si cerca. Regole: tests/unit/fontiSegnaposto.test.mjs.

'use strict';

const R = require('../correttoreRiservati');

const SENZA_VALORE = '[][][][nessuno]';
// Le fonti da cui un segnaposto ha avuto il suo valore, per sito e domanda: la stessa x richiesta con altre parole, o
// precisata, si rilegge prima lì e ripaga la ricerca solo se lì il dato non c'è. Dati che cambiano: durano mezz'ora.
const FONTI_LETTE_MAX = 200;
const FONTI_LETTE_MS = 30 * 60 * 1000;

module.exports = function creaSegnaposto({ getEffectiveSettings, handleAIRequest, controllaUscita, sitoDi }) {
  const { SN_CONST } = globalThis;

  async function segnapostoDaPagina(payload) {
    const s = payload && payload.segnaposto;
    if (!s || typeof s !== 'object') return null;
    const dove = typeof s.dove === 'string' && /^(?:web|wiki:[a-z]{2,3})$/.test(s.dove) ? s.dove : 'wiki:en';
    const g = s.giaLette && typeof s.giaLette === 'object' ? s.giaLette : null;
    const conGiaLette = g && typeof g.domanda === 'string' && typeof g.dove === 'string';
    const testi = [s.pezzo, s.frase, s.domanda, conGiaLette ? g.domanda : ''].map((v) => (typeof v === 'string' ? v : ''));
    const [pezzo, frase, domanda, primaDomanda] = await R.oscuraTesti(testi);
    return {
      pezzo: pezzo.slice(0, 40), frase: frase.slice(0, 2000), domanda: domanda.slice(0, 200), dove, suRichiesta: s.suRichiesta === true,
      giaLette: conGiaLette ? { domanda: primaDomanda.slice(0, 200), dove: g.dove } : null,
    };
  }

  const fontiLette = new Map();
  const chiaveLette = (sito, domanda, dove) => [sito, dove, String(domanda).toLowerCase().replace(/\s+/g, ' ').trim()].join('\u0000');
  async function cercaSegnaposto(sp, { sender, origin, delicata }) {
    const settings = await getEffectiveSettings();
    const corr = settings.correttore || {};
    if (corr.segnaposti === false) return { ok: false, code: 'SEGNAPOSTI_SPENTI' };
    if (!sp.domanda.trim()) return { text: SENZA_VALORE };
    // Una ricerca non fatta non è un dato che non c'è: la pagina dice perché. Da una pagina delicata parte solo col
    // clic di chi scrive; con un dato riservato, o fermata dalla porta delle uscite, non parte mai.
    if (sp.domanda.includes(R.SEGNAPOSTO)) return { ok: false, code: 'RICERCA_BLOCCATA' };
    if (delicata && !sp.suRichiesta) return { ok: false, code: 'PAGINA_DELICATA' };
    const u = await controllaUscita({ type: 'CERCA_WEB', query: sp.domanda }, { sender });
    if (u.blocca) return { ok: false, code: 'RICERCA_BLOCCATA' };
    const F = globalThis.SN_FONTI_SEGNAPOSTO;
    const sito = sitoDi(String(sender?.tab?.url || sender?.url || ''));
    const ricorda = (fonti) => {
      const k = chiaveLette(sito, sp.domanda, sp.dove);
      fontiLette.delete(k);
      fontiLette.set(k, { fonti, alle: Date.now() });
      while (fontiLette.size > FONTI_LETTE_MAX) fontiLette.delete(fontiLette.keys().next().value);
    };
    const lette = sp.giaLette && fontiLette.get(chiaveLette(sito, sp.giaLette.domanda, sp.giaLette.dove));
    if (lette && Date.now() - lette.alle < FONTI_LETTE_MS) {
      const r = await handleAIRequest({ action: SN_CONST.ACTIONS.SPELLCHECK_CONTEXT, payload: { segnaposto: sp, fonti: lette.fonti }, origin });
      const riga = F.ricomponi(r && r.text, lette.fonti);
      if (riga) { ricorda(lette.fonti); return { ...r, text: riga }; }
    }
    let ultima = null;
    let fallita = '';
    for (const giro of F.giri(sp.dove, corr.segnapostiWeb !== false)) {
      let fonti = [];
      try {
        fonti = giro === 'web'
          ? await F.web(sp.domanda, settings.apiKeys?.tavily || '')
          : await F.wikipedia(sp.domanda, giro.replace(/^wiki:/, ''));
      } catch (e) {
        fallita = String(e?.message || e);
        console.warn('[SN] segnaposto, fonti:', fallita);
      }
      if (!fonti.length) continue;
      const r = await handleAIRequest({ action: SN_CONST.ACTIONS.SPELLCHECK_CONTEXT, payload: { segnaposto: sp, fonti }, origin });
      ultima = r;
      const riga = F.ricomponi(r && r.text, fonti);
      if (riga) { ricorda(fonti); return { ...r, text: riga }; }
    }
    // Fonti che non hanno risposto non dicono che il dato non c'è: la ricerca è fallita, e si può rifare.
    if (!ultima && fallita) return { ok: false, code: 'FONTI_NON_RAGGIUNTE', error: fallita };
    return { ...(ultima || {}), text: SENZA_VALORE };
  }

  return { segnapostoDaPagina, cercaSegnaposto };
};
