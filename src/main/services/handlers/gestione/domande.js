// Le domande all'owner: elenco, risposta, archivio, fiducia. Tramite verso ownerDomande.

const { callSecurityFunction, ownerOnly } = require('./porta');
const { erroreDomande } = require('../../erroriChiamate');
const { avvisoNellaFinestra } = require('../../avvisoFinestra');
const { risposte: Pendenti, errorePasseggero, rispostaPasseggera } = require('../../codeManutenzione');
require('../../../../shared/manutenzione.js');

module.exports = function registraDomande(on, ctx) {
  const { MSG } = ctx;

  // Le domande all'owner (#1149): il main fa solo da tramite verso ownerDomande. Le azioni le applica il server,
  // che decide anche chi ha scritto ogni turno: la pagina non può dichiararlo.
  async function chiamaDomande(data, nonAncora) {
    const r = await provaDomande(data, nonAncora);
    return r.ok ? r : { ok: false, error: r.error };
  }
  async function provaDomande(data, nonAncora) {
    let r;
    try {
      r = await callSecurityFunction('ownerDomande', data);
    } catch (e) {
      const st = Number(e?.httpStatus) || 0;
      return {
        ok: false, error: erroreDomande(e, nonAncora),
        manutenzione: !!globalThis.SN_MANUTENZIONE?.eManutenzione(e),
        // Senza stato è la rete o la sessione, che tornano: il server questa richiesta non l'ha giudicata.
        riprovabile: !st || st === 401 || st === 429 || st >= 500,
      };
    }
    if (!r || r.ok === false) return { ok: false, error: (r && (r.detail || r.reason || r.error)) || 'Il server non ha risposto sulle domande.' };
    return r;
  }

  // Una risposta scritta col server in manutenzione (#2825) aspetta qui e parte da sola.
  Pendenti.init({
    manda: async (data) => {
      const r = await provaDomande(data);
      if (!r.ok || data.op !== 'consiglio') return r;
      const e = (Array.isArray(r.esiti) ? r.esiti : []).find((x) => x && x.id === data.ids[0]);
      return e && e.ok ? { ok: true } : { ok: false, error: (e && (e.dettaglio || e.errore)) || 'il server non ha detto com’è andata.' };
    },
    esito: (v) => {
      diceAttesaFinita(v);
      if (!v.ok) {
        avvisoNellaFinestra(`La tua risposta a ${v.id} non è partita: ${v.errore}${v.testo ? ' Quello che avevi scritto è in Gestione, nella domanda.' : ''}`,
          { chiave: `risposta-non-partita-${v.id}`, errore: 'segnalazione_non_partita' });
      }
    },
  });
  function diceAttesaFinita(v) {
    try { ctx.broadcastToFiloPages({ type: MSG.DOMANDA_ATTESA_FINITA, ...v }); } catch (_) {}
  }
  const paroleInAttesa = async (id) => ((await Pendenti.elenco()).find((v) => v.id === id && !v.errore) || {}).testo || '';
  // La pagina che ha rimesso il testo di una risposta rifiutata nel suo campo lo dice con `ripresa`.
  on(MSG.DOMANDE_IN_ATTESA, ownerOnly(async (msg) => {
    if (msg?.ripresa) await Pendenti.togli(String(msg.ripresa));
    let ritirata;
    if (msg?.ritira) {
      const id = String(msg.ritira);
      ritirata = !!(await Pendenti.ritira(id));
      if (ritirata) diceAttesaFinita({ id, ritirata: true });
    }
    return { ok: true, voci: await Pendenti.elenco(), ...(ritirata === undefined ? {} : { ritirata }) };
  }));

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
    // Una scelta senza parole prende il posto di quella che aspetta: le parole già scritte partono con lei.
    if (data.testo === undefined) { const parole = await paroleInAttesa(id); if (parole) data.testo = parole; }
    const r = await provaDomande(data);
    if (r.manutenzione) {
      await Pendenti.accoda(id, data);
      return { ok: true, inAttesa: true };
    }
    if (!r.ok) return { ok: false, error: r.error };
    await Pendenti.togli(id);
    return { ok: true, domanda: r.domanda || null, esito: r.esito || null };
  }));

  on(MSG.DOMANDE_CONSIGLIO, ownerOnly(async (msg) => {
    const ids = Array.isArray(msg?.ids) ? msg.ids.map((x) => String(x || '').trim()).filter(Boolean) : [];
    if (!ids.length) return { ok: false, error: 'Nessuna domanda selezionata.' };
    const r = await provaDomande({ op: 'consiglio', ids });
    if (r.manutenzione) {
      const esiti = [];
      for (const id of ids) {
        // Il consiglio non porta parole: al posto di una risposta scritta le farebbe sparire.
        if (await paroleInAttesa(id)) { esiti.push({ id, ok: false, dettaglio: 'c’è già una tua risposta scritta che aspetta la fine della manutenzione' }); continue; }
        await Pendenti.accoda(id, { op: 'consiglio', ids: [id] });
        esiti.push({ id, ok: true, inAttesa: true });
      }
      return { ok: true, esiti };
    }
    if (!r.ok) return { ok: false, error: r.error };
    const esiti = Array.isArray(r.esiti) ? r.esiti : [];
    for (const e of esiti) if (e && e.ok && !(await paroleInAttesa(e.id))) await Pendenti.togli(e.id);
    return { ok: true, esiti };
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
