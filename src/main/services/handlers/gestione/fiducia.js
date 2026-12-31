// «Segna fidato» su feedback, radici, rami e note. La fiducia la scrive solo il server (ownerFiducia).

const { callSecurityFunction, ownerOnly } = require('./porta');

module.exports = function registraFiducia(on, ctx) {
  const { MSG } = ctx;

  // «Segna fidato» (#1148), e `fidato: false` per toglierla: la fiducia la scrive solo il server, mai la pagina né il main col token.
  // Con `radice` (#1918) il timbro va sulla radice, e il server ricalcola tutto ciò che la porta.
  async function chiamaFiducia(data) {
    try {
      return { r: await callSecurityFunction('ownerFiducia', data) };
    } catch (e) {
      if (e?.httpStatus === 404) return { error: 'La funzione «segna fidato» non è ancora pubblicata sul server.' };
      if (String(e?.code || '').toUpperCase() === 'PERMISSION_DENIED') return { error: 'Il server dice che questo account non può segnare fidato: serve quello del proprietario.' };
      if (e?.name === 'TypeError') return { error: 'Il server non risponde: controlla la connessione e riprova.' };
      return { error: e?.detail || e?.message || 'Non riuscito.' };
    }
  }
  async function segnaFidato(feedbackId, togli, radice = '') {
    if (!feedbackId && !radice) return { ok: false, error: 'Manca il feedback da segnare fidato.' };
    const { r, error } = await chiamaFiducia(Object.assign({ op: togli ? 'togli' : 'segna' }, radice ? { radice } : { feedbackId }));
    if (error) return { ok: false, error };
    if (!r || r.ok === false) {
      // Una radice: il server di prima non la conosce, e risponde come se mancasse il feedback.
      if (radice && r && r.reason === 'feedback_non_valido') return { ok: false, error: 'Il server non sa ancora timbrare una radice: arriva col prossimo aggiornamento del server.' };
      return { ok: false, error: (r && (r.detail || r.reason)) || (togli ? 'Il server non ha tolto la fiducia.' : 'Il server non l’ha segnato fidato.') };
    }
    if (radice) return { ok: true, radice: String(r.radice || radice), timbrata: r.timbrata === true, cambiati: r.cambiati || {} };
    const fiducia = r.fiducia === 'fidato' || r.fiducia === 'non_fidato' ? r.fiducia : (togli ? 'non_fidato' : 'fidato');
    return Object.assign({ ok: true, fiducia }, r.rimessoInCoda === true ? { rimessoInCoda: true } : {}, r.inCoda === true ? { inCoda: true } : {});
  }
  on(MSG.FIDUCIA_SEGNA, ownerOnly(async (msg) => segnaFidato(String(msg?.feedbackId || '').trim(), msg?.fidato === false,
    typeof msg?.radice === 'string' ? msg.radice.trim() : '')));

  // «Segna fidati» in blocco sui feedback filtrati in Gestione (#1926): uno per uno, come il tasto sulla scheda, e
  // un esito per ognuno. Pochi alla volta: il server tiene un limite di richieste.
  const BLOCCO_MAX = 2000;
  on(MSG.FIDUCIA_SEGNA_BLOCCO, ownerOnly(async (msg) => {
    const ids = [...new Set((Array.isArray(msg?.feedbackIds) ? msg.feedbackIds : []).map((x) => String(x || '').trim()).filter(Boolean))];
    if (!ids.length) return { ok: false, error: 'Nessun feedback da segnare fidato.' };
    if (ids.length > BLOCCO_MAX) return { ok: false, error: `${ids.length} feedback, il massimo in una volta è ${BLOCCO_MAX}: stringi il filtro.` };
    const esiti = new Array(ids.length);
    let prossimo = 0;
    const lavora = async () => {
      while (prossimo < ids.length) {
        const i = prossimo++;
        const r = await segnaFidato(ids[i], false);
        esiti[i] = Object.assign({ feedbackId: ids[i], ok: !!r.ok }, r.ok
          ? Object.assign({}, r.rimessoInCoda ? { rimessoInCoda: true } : {}, r.inCoda ? { inCoda: true } : {})
          : { error: r.error });
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, lavora));
    return { ok: true, esiti };
  }));

  // Le radici di un feedback o di una domanda per il cartellino della fiducia (#1918): le legge solo il server.
  on(MSG.FIDUCIA_RADICI, ownerOnly(async (msg) => {
    const feedbackId = String(msg?.feedbackId || '').trim();
    const domandaId = String(msg?.domandaId || '').trim();
    if (!feedbackId && !domandaId) return { ok: false, error: 'Manca il feedback o la domanda.' };
    const { r, error } = await chiamaFiducia(Object.assign({ op: 'radici' }, domandaId ? { domandaId } : { feedbackId }));
    if (error) return { ok: false, error };
    if (!r || r.ok === false) {
      if (r && r.reason === 'op_sconosciuta') return { ok: false, error: 'Il server non sa ancora dire le radici: arriva col prossimo aggiornamento del server.' };
      return { ok: false, error: (r && (r.detail || r.reason)) || 'Il server non ha detto le radici.' };
    }
    return { ok: true, fiducia: r.fiducia === 'fidato' ? 'fidato' : 'non_fidato', radici: Array.isArray(r.radici) ? r.radici : [] };
  }));

  // I non fidati di prima di #4388: elenco, gesto unico e annulla. Il main passa la forma, cosa segnare lo rigiudica il server.
  const lista = (v) => (Array.isArray(v) ? v : []);
  const testo = (v) => String(v || '').trim();
  const righeDi = (v) => lista(v).map((x) => ({ id: testo(x?.id), impronta: testo(x?.impronta) })).filter((x) => x.id && x.impronta);
  const ARRETRATO = {
    elenco: () => ({ op: 'arretrato' }),
    segna: (msg) => { const righe = righeDi(msg.righe); return righe.length ? { op: 'segnaArretrato', righe } : null; },
    annulla: (msg) => {
      const ids = lista(msg.ids).map(testo).filter(Boolean);
      return ids.length && Number(msg.il) > 0 ? { op: 'annullaArretrato', ids, il: Number(msg.il) } : null;
    },
  };
  on(MSG.FIDUCIA_ARRETRATO, ownerOnly(async (msg) => {
    const data = Object.hasOwn(ARRETRATO, testo(msg?.op)) ? ARRETRATO[testo(msg.op)](msg) : null;
    if (!data) return { ok: false, error: 'Manca cosa segnare o annullare.' };
    const { r, error } = await chiamaFiducia(data);
    if (error) return { ok: false, error };
    if (r && r.reason === 'op_sconosciuta') return { ok: false, error: 'Il server non sa ancora farlo: arriva col prossimo aggiornamento del server.' };
    if (!r || r.ok === false) return { ok: false, error: (r && (r.detail || r.reason)) || 'Il server non ha risposto.' };
    if (msg.op === 'annulla') return { ok: true, annullati: lista(r.annullati).map(testo) };
    if (msg.op === 'segna') {
      return { ok: true, il: Number(r.il) || 0, segnati: lista(r.segnati).map(testo), saltati: lista(r.saltati).map((x) => ({ id: testo(x?.id), perche: testo(x?.perche) })) };
    }
    return { ok: true, fidati: lista(r.fidati).map((x) => ({ id: testo(x?.id), impronta: testo(x?.impronta), perche: lista(x?.perche).map(testo) })), ignoti: righeDi(r.ignoti) };
  }));

  // Ramo e note di un lavoro dichiarati fidati com'erano (#2258): il main passa solo la forma; cosa e se lo decide il server.
  const SHA_RE = /^[0-9a-f]{40}$/;
  function vistoDi(v) {
    if (!v || typeof v !== 'object' || !Number.isInteger(v.stato) || v.stato < 0) return null;
    const out = { stato: v.stato };
    for (const repo of ['app', 'server']) {
      if (v[repo] === undefined) continue;
      if (!SHA_RE.test(String(v[repo]))) return null;
      out[repo] = String(v[repo]);
    }
    return out;
  }
  on(MSG.FIDUCIA_DICHIARA, ownerOnly(async (msg) => {
    const feedbackId = String(msg?.feedbackId || '').trim();
    if (!feedbackId) return { ok: false, error: 'Manca il feedback da dichiarare fidato.' };
    const prova = msg?.prova === true;
    const visto = prova ? null : vistoDi(msg?.visto);
    if (!prova && !visto) return { ok: false, error: 'Manca quello che hai guardato: riapri il controllo e riprova.' };
    let r;
    try {
      r = await callSecurityFunction('ownerFiducia', prova ? { op: 'dichiara', feedbackId, prova: true } : { op: 'dichiara', feedbackId, visto });
    } catch (e) {
      if (e?.httpStatus === 404) return { ok: false, error: 'La funzione della fiducia non è ancora pubblicata sul server.' };
      if (String(e?.code || '').toUpperCase() === 'PERMISSION_DENIED') return { ok: false, error: 'Il server dice che questo account non può farlo: serve quello del proprietario.' };
      if (e?.name === 'TypeError') return { ok: false, error: 'Il server non risponde: controlla la connessione e riprova.' };
      return { ok: false, error: e?.detail || e?.message || 'Non riuscito.' };
    }
    if (r && r.ok === false && r.reason === 'op_sconosciuta') return { ok: false, error: 'Il server non sa ancora farlo: arriva col prossimo aggiornamento del server.' };
    if (!r || r.ok === false) return { ok: false, error: (r && (r.detail || r.reason)) || 'Il server non l’ha dichiarato fidato.' };
    if (r.niente === true) return { ok: true, niente: true };
    const rami = (Array.isArray(r.rami) ? r.rami : []).filter((x) => x && (x.repo === 'app' || x.repo === 'server') && SHA_RE.test(String(x.punta)))
      .map((x) => ({ repo: x.repo, punta: String(x.punta), motivo: String(x.motivo || '').slice(0, 400) }));
    const out = { ok: true, rami, stato: Number.isInteger(r.stato) ? r.stato : 0 };
    if (prova) {
      out.visto = vistoDi(r.visto);
      out.scritti = (Array.isArray(r.scritti) ? r.scritti : []).filter((x) => x && Number(x.at) > 0)
        .map((x) => ({ at: Number(x.at), ruolo: String(x.ruolo || '').slice(0, 40) }));
    }
    return out;
  }));
};
