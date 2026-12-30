// Le domande all'owner: elenco, risposta, archivio, fiducia. Tramite verso ownerDomande.

const { callSecurityFunction, ownerOnly } = require('./porta');
const { erroreDomande } = require('../../erroriChiamate');

module.exports = function registraDomande(on, ctx) {
  const { MSG } = ctx;

  // Le domande all'owner (#1149): il main fa solo da tramite verso ownerDomande. Le azioni le applica il server,
  // che decide anche chi ha scritto ogni turno: la pagina non può dichiararlo.
  async function chiamaDomande(data, nonAncora) {
    let r;
    try {
      r = await callSecurityFunction('ownerDomande', data);
    } catch (e) {
      return { ok: false, error: erroreDomande(e, nonAncora) };
    }
    if (!r || r.ok === false) return { ok: false, error: (r && (r.detail || r.reason || r.error)) || 'Il server non ha risposto sulle domande.' };
    return r;
  }

  on(MSG.DOMANDE_ELENCO, ownerOnly(async (msg) => {
    const data = { op: 'elenco' };
    if (Number.isFinite(msg?.dopo) && msg.dopo > 0) data.dopo = msg.dopo;
    if (msg?.tutte === true) data.tutte = true;
    const r = await chiamaDomande(data);
    if (!r.ok) return r;
    return {
      ok: true,
      domande: Array.isArray(r.domande) ? r.domande : [],
      riferimenti: r.riferimenti && typeof r.riferimenti === 'object' ? r.riferimenti : {},
      adesso: Number(r.adesso) || 0,
      // Oltre il tetto dell'elenco il server lo dice: la pagina non deve credere di vederle tutte.
      altre: r.altre === true,
    };
  }));

  on(MSG.DOMANDA_MOSTRA, ownerOnly(async (msg) => {
    const id = String(msg?.id || '').trim();
    if (!id) return { ok: false, error: 'Manca la domanda da mostrare.' };
    const r = await chiamaDomande({ op: 'mostra', id });
    if (!r.ok) return r;
    return { ok: true, domanda: r.domanda || null, riferimenti: r.riferimenti || {} };
  }));

  on(MSG.DOMANDA_RISPONDI, ownerOnly(async (msg) => {
    const id = String(msg?.id || '').trim();
    if (!id) return { ok: false, error: 'Manca la domanda a cui rispondere.' };
    const data = { op: 'rispondi', id };
    if (Number.isInteger(msg?.scelta)) data.scelta = msg.scelta;
    if (typeof msg?.testo === 'string' && msg.testo.trim()) data.testo = msg.testo;
    if (data.scelta === undefined && data.testo === undefined) return { ok: false, error: 'Scegli un’opzione o scrivi una risposta.' };
    const r = await chiamaDomande(data);
    if (!r.ok) return r;
    return { ok: true, domanda: r.domanda || null, esito: r.esito || null };
  }));

  on(MSG.DOMANDE_CONSIGLIO, ownerOnly(async (msg) => {
    const ids = Array.isArray(msg?.ids) ? msg.ids.map((x) => String(x || '').trim()).filter(Boolean) : [];
    if (!ids.length) return { ok: false, error: 'Nessuna domanda selezionata.' };
    const r = await chiamaDomande({ op: 'consiglio', ids });
    if (!r.ok) return r;
    return { ok: true, esiti: Array.isArray(r.esiti) ? r.esiti : [] };
  }));

  // «Annulla» (#1926) vale per una risposta registrata da una sessione: il server la riapre e rimette i feedback
  // che aveva toccato com'erano prima.
  const ANNULLA_NON_ANCORA = 'Il server non sa ancora annullare una risposta: arriva col prossimo aggiornamento del server. Intanto puoi riaprirla.';
  for (const [tipo, op] of [[MSG.DOMANDA_ARCHIVIA, 'archivia'], [MSG.DOMANDA_RIAPRI, 'riapri'], [MSG.DOMANDA_ANNULLA, 'annulla']]) {
    on(tipo, ownerOnly(async (msg) => {
      const id = String(msg?.id || '').trim();
      if (!id) return { ok: false, error: 'Manca la domanda.' };
      const r = await chiamaDomande({ op, id }, op === 'annulla' ? ANNULLA_NON_ANCORA : undefined);
      if (!r.ok) return r;
      // Riaprire una risposta disfa quello che ha applicato dove si può (§3.6): il resto lo dice il server, e si legge.
      const resoconto = typeof r.resoconto === 'string' ? r.resoconto.trim() : '';
      const out = resoconto ? { ok: true, domanda: r.domanda || null, resoconto } : { ok: true, domanda: r.domanda || null };
      if (op !== 'annulla') return out;
      out.ripristino = (Array.isArray(r.ripristino) ? r.ripristino : []).map((x) => ({ ok: x?.ok === true, num: String(x?.num || '') }));
      // Il compito nato dalla risposta non lo disfa «annulla»: la pagina lo deve dire.
      if (/^C-\d{1,9}$/.test(String(r.compito || ''))) out.compito = String(r.compito);
      return out;
    }));
  }

  // «Segna fidata» su una domanda aperta o chiusa (#2078, #2982), `fidata: false` per toglierla: la scrive solo il server.
  on(MSG.DOMANDA_FIDUCIA, ownerOnly(async (msg) => {
    const id = String(msg?.id || '').trim();
    if (!id) return { ok: false, error: 'Manca la domanda.' };
    const r = await chiamaDomande({ op: 'fiducia', id, fidata: msg?.fidata !== false },
      'Il server non sa ancora dare fiducia a una domanda: arriva col prossimo aggiornamento del server.');
    if (!r.ok) return r;
    return { ok: true, fiducia: r.fiducia === 'fidato' ? 'fidato' : 'non_fidato', domanda: r.domanda || null };
  }));

  // Il rimedio di #2982: l'elenco lo prepara il server a secco, e le segna fidate solo questo gesto dell'owner.
  on(MSG.DOMANDE_RIMEDIO, ownerOnly(async () => {
    const r = await chiamaDomande({ op: 'rimedio_fiducia' }, 'Il server non conosce ancora questo rimedio.');
    if (!r.ok) return r;
    return { ok: true, voci: Array.isArray(r.voci) ? r.voci : [] };
  }));

  on(MSG.DOMANDE_RIMEDIO_SANA, ownerOnly(async (msg) => {
    const ids = Array.isArray(msg?.ids) ? [...new Set(msg.ids.map((x) => String(x || '').trim()).filter(Boolean))] : [];
    if (!ids.length) return { ok: false, error: 'Nessuna domanda da segnare.' };
    const r = await chiamaDomande({ op: 'rimedio_fiducia_sana', ids }, 'Il server non conosce ancora questo rimedio.');
    if (!r.ok) return r;
    return { ok: true, sanate: Array.isArray(r.sanate) ? r.sanate : [], saltate: Array.isArray(r.saltate) ? r.saltate : [] };
  }));
};
