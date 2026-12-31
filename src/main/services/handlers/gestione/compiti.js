// I compiti delle routine, i ricorrenti e i loro ambiti. Tramite verso ownerCompiti.

const { callSecurityFunction, ownerOnly, emailOwner } = require('./porta');
const { erroreCompiti } = require('../../erroriChiamate');

module.exports = function registraCompiti(on, ctx) {
  const { MSG } = ctx;

  // I compiti delle routine (SPEC-DOMANDE.md §6): il main fa da tramite verso ownerCompiti e rifà il controllo della
  // pagina (SN_COMPITI); fiducia e numeri li decide il server. Dalla finestra scrive l'owner, mai una sessione.
  async function chiamaCompiti(data, nonAncora) {
    let r;
    try {
      r = await callSecurityFunction('ownerCompiti', data);
    } catch (e) {
      return { ok: false, error: erroreCompiti(e, nonAncora) };
    }
    if (nonAncora && r && r.ok === false && r.errore === 'op_sconosciuta') return { ok: false, error: nonAncora };
    if (!r || r.ok === false) return { ok: false, error: (r && (r.dettaglio || r.errore || r.detail)) || 'Il server non ha risposto sui compiti.' };
    return r;
  }
  // La scheda Compiti si rilegge ogni minuto (#2468): dopo una lettura intera il main chiede al server solo i compiti
  // cambiati e li fonde nella sua copia, così la pagina riceve sempre l'elenco intero. Ogni tanto si rilegge tutto:
  // gli ambienti dei riservati cambiano il segno anche dei compiti non toccati.
  const COMPITI_RILETTURA_MS = 10 * 60 * 1000;
  let compitiInMano = null;   // { chi, storico, intera, adesso, aperti: Map, chiusi, nChiusi, altri, ambiti, scala }
  // I numeri di confronto del campo Urgenza: un server che non li manda ancora lascia l'aiuto senza numeri (SN_COMPITI.urgenzaAiuto).
  const scalaDi = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
  const perUrgenza = (a, b) => (Number(b.urgenza) - Number(a.urgenza)) || ((Number(a.creatoIl) || 0) - (Number(b.creatoIl) || 0))
    || ((Number(a.numero) || 0) - (Number(b.numero) || 0));
  function rispostaCompiti(m) {
    return { ok: true, aperti: [...m.aperti.values()], storico: m.chiusi.slice(), altri: m.altri, adesso: m.adesso, ambiti: m.ambiti.slice(), scala: m.scala };
  }
  function fondiCompiti(m, r, n) {
    for (const c of (Array.isArray(r.aperti) ? r.aperti : [])) if (c && c.id) m.aperti.set(String(c.id), c);
    for (const c of (Array.isArray(r.storico) ? r.storico : [])) {
      if (!c || !c.id) continue;
      m.aperti.delete(String(c.id));
      m.chiusi = [c].concat(m.chiusi.filter((x) => x.id !== c.id));
    }
    m.aperti = new Map([...m.aperti].sort(([, a], [, b]) => perUrgenza(a, b)));
    m.chiusi.sort((a, b) => (Number(b.chiusoIl) || 0) - (Number(a.chiusoIl) || 0));
    if (m.chiusi.length > n) { m.chiusi = m.chiusi.slice(0, n); m.altri = true; }
    m.adesso = Number(r.adesso) || m.adesso;
    if (Array.isArray(r.ambiti)) m.ambiti = r.ambiti;
    if (scalaDi(r.scala)) m.scala = r.scala;
  }
  on(MSG.COMPITI_ELENCO, ownerOnly(async (msg) => {
    const data = { op: 'elenco' };
    if (Number.isInteger(msg?.storico) && msg.storico > 0) data.storico = msg.storico;
    if (Number.isFinite(msg?.prima) && msg.prima > 0) data.prima = msg.prima;
    // Gli ultimi già visti allo stesso istante del cursore: senza, una pagina che si chiude lì ne salterebbe.
    if (data.prima && Array.isArray(msg?.visti)) data.visti = msg.visti.filter((x) => /^C-\d{1,9}$/.test(String(x))).slice(0, 500);
    const chi = emailOwner();
    const m = compitiInMano;
    const aDelta = !data.prima && m && m.chi === chi && m.storico === (data.storico || 0) && m.adesso > 0
      && Date.now() - m.intera < COMPITI_RILETTURA_MS;
    if (aDelta) data.dopo = m.adesso;
    const r = await chiamaCompiti(data);
    if (!r.ok) return r;
    if (aDelta && r.delta === true) {
      fondiCompiti(m, r, Number(data.storico) || m.nChiusi);
      return rispostaCompiti(m);
    }
    const out = {
      ok: true,
      aperti: Array.isArray(r.aperti) ? r.aperti : [],
      storico: Array.isArray(r.storico) ? r.storico : [],
      // Oltre la pagina dello storico il server lo dice: la scheda non deve credere di vederli tutti.
      altri: r.altri === true,
      adesso: Number(r.adesso) || 0,
      ambiti: Array.isArray(r.ambiti) ? r.ambiti : [],
      scala: scalaDi(r.scala),
    };
    // Solo la prima pagina fa da copia: quelle dei più vecchi (`prima`) sono un'altra vista.
    if (!data.prima) {
      compitiInMano = {
        chi, storico: data.storico || 0, intera: Date.now(), adesso: out.adesso,
        aperti: new Map(out.aperti.filter((c) => c && c.id).map((c) => [String(c.id), c])), chiusi: out.storico.slice(), nChiusi: out.storico.length, altri: out.altri, ambiti: out.ambiti, scala: out.scala,
      };
    }
    return out;
  }));
  on(MSG.COMPITO_CREA, ownerOnly(async (msg) => {
    const K = globalThis.SN_COMPITI;
    const v = K.validaNuovo(msg?.compito);
    if (!v.ok) return { ok: false, error: v.testo };
    const r = await chiamaCompiti({ op: 'crea', compito: v.compito });
    if (!r.ok) return r;
    const q = K.confermaNonPrimaDi(v.compito.nonPrimaDi, r.nonPrimaDi);
    return Object.assign({ ok: true, id: String(r.id || '') }, q.ok ? {} : { avviso: K.frase(q.testo) });
  }));
  on(MSG.COMPITO_ANNULLA, ownerOnly(async (msg) => {
    const id = String(msg?.id || '').trim();
    if (!/^C-\d{1,9}$/.test(id)) return { ok: false, error: 'Manca il compito da annullare.' };
    const r = await chiamaCompiti({ op: 'annulla', id });
    if (!r.ok) return r;
    return { ok: true, id };
  }));
  on(MSG.COMPITO_SBLOCCA, ownerOnly(async (msg) => {
    const id = String(msg?.id || '').trim();
    if (!/^C-\d{1,9}$/.test(id)) return { ok: false, error: 'Manca il compito da sbloccare.' };
    const r = await chiamaCompiti({ op: 'sblocca', id }, 'Sbloccare un compito da qui non è ancora sul server: arriva col prossimo aggiornamento del server.');
    if (!r.ok) return r;
    return { ok: true, id };
  }));

  // I compiti ricorrenti (SPEC-DOMANDE.md §4.1): li scrive solo l'owner. Il main rifà i controlli della scheda
  // (ricorrenti.js per i campi suoi, SN_COMPITI per le scelte); un ambito non ancora attivo vale: il ricorrente lo aspetta.
  const NON_ANCORA_RICORRENTI = 'I compiti ricorrenti non sono ancora sul server: arrivano col prossimo aggiornamento del server.';
  const idRicorrente = (v) => {
    const s = typeof v === 'string' ? v.trim() : '';
    return /^[A-Za-z0-9_.:-]{1,200}$/.test(s) ? s : '';
  };
  on(MSG.RICORRENTI_ELENCO, ownerOnly(async () => {
    const r = await chiamaCompiti({ op: 'ricorrenti' }, NON_ANCORA_RICORRENTI);
    if (!r.ok) return r;
    return {
      ok: true,
      adesso: Number(r.adesso) || 0,
      ricorrenti: Array.isArray(r.ricorrenti) ? r.ricorrenti : [],
      ambiti: Array.isArray(r.ambiti) ? r.ambiti : [],
      scala: scalaDi(r.scala),
    };
  }));
  on(MSG.RICORRENTE_SALVA, ownerOnly(async (msg) => {
    const raw = msg?.ricorrente;
    const K = globalThis.SN_COMPITI;
    const c = globalThis.SN_RICORRENTI.validaCampi(raw);
    if (!c.ok) return { ok: false, error: K.frase(c.dettaglio) };
    const s = K.validaScelte(raw, undefined, { spenti: true });
    if (!s.ok) return { ok: false, error: s.testo };
    const ricorrente = Object.assign({}, c.campi, s.scelte);
    if (raw.id !== undefined && raw.id !== null && raw.id !== '') {
      ricorrente.id = idRicorrente(raw.id);
      if (!ricorrente.id) return { ok: false, error: 'Il ricorrente da salvare non ha un identificativo valido.' };
    }
    const r = await chiamaCompiti({ op: 'ricorrente_salva', ricorrente }, NON_ANCORA_RICORRENTI);
    if (!r.ok) return r;
    return { ok: true, id: String(r.id || ricorrente.id || '') };
  }));
  on(MSG.RICORRENTE_TOGLI, ownerOnly(async (msg) => {
    const id = idRicorrente(msg?.id);
    if (!id) return { ok: false, error: 'Manca il ricorrente da togliere.' };
    const r = await chiamaCompiti({ op: 'ricorrente_togli', id }, NON_ANCORA_RICORRENTI);
    if (!r.ok) return r;
    return { ok: true, id };
  }));
  on(MSG.RICORRENTE_AVVIA, ownerOnly(async (msg) => {
    const id = idRicorrente(msg?.id);
    if (!id) return { ok: false, error: 'Manca il ricorrente da avviare.' };
    const r = await chiamaCompiti({ op: 'ricorrente_avvia', id }, NON_ANCORA_RICORRENTI);
    if (!r.ok) return r;
    return { ok: true, id, compitoId: String(r.compitoId || '') };
  }));
  // Chi può aggiungere un ambito (sì a una domanda) deve poterlo togliere: gli iniziali e quelli in uso li rifiuta il server.
  on(MSG.AMBITO_TOGLI, ownerOnly(async (msg) => {
    const nome = typeof msg?.nome === 'string' ? msg.nome.trim() : '';
    if (!/^[a-z][a-z_]{2,30}$/.test(nome)) return { ok: false, error: 'Manca l’ambito da togliere.' };
    const r = await chiamaCompiti({ op: 'ambito_togli', nome }, 'Togliere un ambito non è ancora sul server: arriva col prossimo aggiornamento del server.');
    if (!r.ok) return r;
    return { ok: true, nome };
  }));
};
