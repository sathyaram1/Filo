// I ricordi che passano dal guardiano (#4500): quelli che Filo scrive, corregge o dimentica in chat e quelli del riassunto.
// Si giudicano in sottofondo, poi la riga sotto la risposta dice com'è finita e porta i suoi gesti (`mossa`). Finché
// l'esito manca il ricordo sta fra quelli in attesa (compattazioneFilo.js): un riavvio non lo perde e non lo fa valere.

const { randomUUID } = require('node:crypto');
const Guardiano = require('./guardiano');
const Disco = require('../shim/storage');
const { annunciaAlLato, memoriaCambiata } = require('./broadcast');
const { misura } = require('./contatoriGuardiano');
const { contaSe } = require('./handlersComuni');
const { MSG } = globalThis.SN_MSG;
const FiloMem = globalThis.SN_FILO_MEMORY;
const Attesa = () => require('./compattazioneFilo');
const Filo = () => globalThis.SN_IL_FILO;

const MOSSE = { SALVA_LEZIONE: 'scrivi', CORREGGI_MEMORIA: 'correggi', DIMENTICA: 'dimentica' };
const eUnRicordo = (type) => Object.hasOwn(MOSSE, type);
const RIPROVA_MS = 10 * 60 * 1000;
const SCELTA_TUA = 'Hai scelto tu di non salvarlo.';
const SPARITA = 'Quella riga non c\'è più nella memoria: era già cambiata.';

const conta = (gesto, com) => { try { globalThis.SN_CONTATORI_MAIN?.memoriaCorretta('chat', gesto, com || null); } catch (_) {} };

// Un ricordo da giudicare, la stessa forma di quelli in attesa: { id, mossa, testo, prima, argomento, via, ts, fonti,
// origine, chat }. `testo`: la riga nuova, o quella da dimenticare.
const tipoDi = (mossa) => Object.keys(MOSSE).find((k) => MOSSE[k] === mossa) || 'SALVA_LEZIONE';
function azioneDi(ps) {
  const [p] = ps;
  const type = tipoDi(p.mossa);
  if (p.mossa === 'correggi') return { type, riga: p.prima, nuovo: p.testo };
  if (p.mossa === 'dimentica') return { type, ...(p.frase ? { testo: p.frase } : {}), righe: ps.map((x) => x.testo) };
  return { type, testo: p.testo, ...(p.argomento ? { argomento: p.argomento } : {}) };
}

// La riga della chat (`_output` di LEZIONE_IMPARATA). `stato`: '' salvato, 'attesa', 'bloccato'.
function rigaDi(p, stato = '', altro = {}) {
  return {
    id: p.id, mossa: p.mossa || 'scrivi', ...(stato ? { stato } : {}),
    imparato: { ts: p.ts, text: p.testo, ...(Array.isArray(p.fonti) && p.fonti.length ? { fonti: p.fonti } : {}) },
    ...(p.prima ? { prima: p.prima } : {}), ...(p.argomento ? { argomento: p.argomento } : {}), ...(p.via ? { via: p.via } : {}),
    ...(Array.isArray(p.origine) ? { origine: p.origine } : {}), ...altro,
  };
}
const daRiga = (o, chat) => ({
  id: o.id, mossa: o.mossa || 'scrivi', testo: o.imparato.text, ts: o.imparato.ts, fonti: o.imparato.fonti || [], chat,
  prima: o.prima, argomento: o.argomento, via: o.via, origine: o.origine,
});

// ── Scrivere in memoria ──────────────────────────────────────────────────────
const nellaMemoria = async (testo) => (await FiloMem.linesWithText([testo])).find((r) => r.via && typeof r.via.riga === 'string') || null;

// → { scritta, gia, rifiuto, daConfermare, riga, id: la nascosta } . `utente`: l'ha chiesto lui dalla riga, e vale anche per
// una cosa che aveva tolto.
async function applica(p, { daSola = false, utente = false } = {}) {
  const delDiario = p.via && typeof p.via.diario === 'string' ? p.via.diario : '';
  if (p.mossa === 'dimentica') {
    if (delDiario) return { scritta: !!(await Attesa().togliRiga(delDiario)), id: delDiario };
    const com = await FiloMem.descriviRiga(p.via);
    const id = await FiloMem.hideLine(p.via);
    if (id) conta('togli', com);
    return { scritta: !!id, id };
  }
  if (p.mossa === 'correggi') {
    if (delDiario) return { scritta: !!(await Attesa().correggiRiga(delDiario, p.testo)) };
    const com = await FiloMem.descriviRiga(p.via);
    const scritta = await FiloMem.editLine(p.via, p.testo);
    if (scritta) conta('correggi', com);
    return { scritta };
  }
  const con = { fonti: p.fonti || [], ...(p.origine ? { origine: p.origine } : {}), ...(p.argomento ? { argomento: p.argomento } : {}), daSola };
  const w = await FiloMem.scriviLezione(p.testo, con);
  if (utente && !w.scritta && !w.gia && !w.rifiuto) return FiloMem.scriviLezione(p.testo, { argomento: p.argomento });
  return w;
}

// Dalla scrittura alla riga; null se non c'è niente da dire (il ricordo c'era già, la riga da cambiare non c'è più).
function rigaScritta(p, w, { utente = false } = {}) {
  if (!w || w.ok === false) return null;
  if (w.daConfermare) return rigaDi(p, 'attesa');
  if (w.riga) return rigaDi({ ...p, testo: w.riga.text, ts: w.riga.ts, fonti: w.riga.fonti || [] });
  if (w.scritta || (utente && w.gia)) return rigaDi(p, '', w.id ? { ids: [w.id] } : {});
  return null;
}

// ── Il giudizio ──────────────────────────────────────────────────────────────
// In incognito non c'è una coda su disco: un ricordo senza esito vive nella sua riga.
async function tieni(p) {
  if (Disco.inIncognito()) return applica(p, { daSola: true });
  const r = await Attesa().decidi(p.id, true, { daSola: true });
  return r.ok ? r.w || { scritta: r.scritta } : { ok: false };
}
const scarta = (p) => (Disco.inIncognito() ? null : Attesa().esci(p.id));

// ── Per i contatori (#4508): il tipo, il livello e il costo, mai il ricordo ──
async function infoDi(p) {
  try {
    const impostazioni = await globalThis.SN_STORAGE.getSettings();
    const ing = globalThis.SN_ACTION_LEVELS.ingressi(azioneDi([p]), { impostazioni });
    const { livello, costo } = require('./autonomiaFonti').decisioneAutonomia(ing, { impostazioni, guardato: true });
    return { livello, costo };
  } catch (_) { return {}; }
}
// Un ricordo del riassunto non l'ha chiesto nessuno in chat: fra le azioni di Filo non entra.
function decisa(p, tipo, info, esito) {
  if (p.daChat) contaSe('confermaDecisa', tipo, { ...info, origine: 'chat', risposta: esito === 'automatica' ? 'si' : 'no' }, esito);
}
// «Annulla» sulla riga subito dopo è un'azione annullata; Ctrl+Z disfa altro.
const annullabile = (...ps) => contaSe('azioneDiFilo', tipoDi(ps[0].mossa), ps.map((p) => p.id), { soloDaLi: true });

// Un ricordo misto (#4500): una riscrittura sola, dalle sole parole dell'utente, che ripassa dal giudizio.
async function parteBuona(p, voci, motivo) {
  const testo = await Guardiano.riscrivi({ azione: azioneDi([p]), voci, motivo });
  if (!testo || testo === p.testo || testo === p.prima) return null;
  const q = { ...p, id: randomUUID(), testo };
  const e = await Guardiano.giudica({ azione: azioneDi([q]), voci });
  if (e.esito !== 'passa') return null;
  const riga = rigaScritta(q, await applica(q, { daSola: true }));
  if (riga) {
    misura('dopoIlBlocco', tipoDi(p.mossa), await infoDi(p), 'altra_strada');
    annullabile(q);
  }
  return riga;
}

// → { righe, muto }. `ps`: una mossa sola, e le righe che tocca.
async function esame(ps, voci, { ripetuto = false } = {}) {
  const e = await Guardiano.giudica({ azione: azioneDi(ps), voci });
  const tipo = tipoDi(ps[0].mossa);
  const info = await infoDi(ps[0]);
  // Un ricordo che aspettava già ha il suo silenzio già contato.
  if (e.esito !== 'muto' || !ripetuto) misura('giudizio', tipo, info, e);
  if (e.esito === 'muto') {
    if (!Disco.inIncognito()) for (const p of ps) Attesa().finitoEsame(p.id);
    return { muto: true, righe: ps.map((p) => rigaDi(p, 'attesa')) };
  }
  const righe = [];
  if (e.esito === 'passa') {
    for (const p of ps) {
      let w = null;
      try { w = await tieni(p); } catch (err) { console.warn('[Filo] ricordo non scritto:', err?.message || err); }
      const r = rigaScritta(p, w);
      if (r) righe.push(r);
      if (w && w.scritta && p.daChat) {
        require('./autonomiaFonti').azioneNelFilo(azioneDi([p]), { executed: true, kept: false }, { via: 'chat', chatId: p.chat, incognito: Disco.inIncognito() });
      }
    }
    if (righe.length) {
      memoriaCambiata();
      decisa(ps[0], tipo, info, 'automatica');
      annullabile(...ps);
    }
    return { righe };
  }
  decisa(ps[0], tipo, info, 'negata');
  for (const p of ps) await scarta(p);
  if (ps[0].daChat) require('./contestoFilo').segnaRicordoFermo(ps[0].chat, ps[0].mossa);
  if (ps.length === 1 && ps[0].mossa !== 'dimentica') {
    const buona = await parteBuona(ps[0], voci, e.motivo).catch((err) => { console.warn('[Filo] parte buona di un ricordo:', err?.message || err); return null; });
    if (buona) { righe.push(buona); memoriaCambiata(); }
  }
  righe.push(...ps.map((p) => rigaDi(p, 'bloccato', { motivo: e.motivo })));
  return { righe };
}

// ── La riga in chat ──────────────────────────────────────────────────────────
const vociDi = (righe) => globalThis.SN_ESITO.vociArchivio(righe.map((o) => ({ type: 'LEZIONE_IMPARATA', _executed: true, _output: o })));
const archivia = (chat, esiti) => require('./archivioChat').appendToChatArchive(chat, { role: 'filo', text: '', esiti, confermaDopo: true });
function annunciaAllePagine(m) {
  try { annunciaAlLato(Disco.inIncognito(), { type: MSG.FILO_LEZIONI_IMPARATE, ...m }); } catch (_) {}
}

// Sotto la risposta del turno (`turno`, la sua ora). `dopo` al posto di `turno`: l'ora di un messaggio, e il turno è la
// prima risposta di Filo da lì.
async function annuncia(chat, righe, { turno = '', dopo = '' } = {}) {
  if (!chat || !righe.length) return;
  const c = await globalThis.SN_FILO_CHATS.get(chat).catch(() => null);
  if (!c) return;
  let ora = turno;
  if (!ora && dopo) {
    const t = Date.parse(dopo);
    const r = (c.messages || []).find((m) => m && m.role === 'filo' && !m.confermaDopo && Date.parse(m.ts) >= t);
    ora = r ? r.ts : dopo;
  }
  const voci = vociDi(righe);
  await archivia(chat, voci.map((v) => ({ ...v, ...(ora ? { turno: ora } : {}) })));
  annunciaAllePagine({ chat, turno: ora || '', voci });
}

async function trova(chat, id) {
  const c = chat && id ? await globalThis.SN_FILO_CHATS.get(chat).catch(() => null) : null;
  for (const m of c && Array.isArray(c.messages) ? c.messages.slice().reverse() : []) {
    for (const v of m && Array.isArray(m.esiti) ? m.esiti : []) {
      if (!v || v.type !== 'LEZIONE_IMPARATA' || !v.ridisegno) continue;
      const a = globalThis.SN_ESITO.azioneRiaperta(v);
      if (a && a._output && a._output.imparato && globalThis.SN_RIGHE_ATTIVITA.idRicordo(a._output) === id) return { v, o: a._output };
    }
  }
  return null;
}
async function cambiaRiga(chat, trovata, riga) {
  const [voce] = vociDi([riga]);
  await archivia(chat, [{ ...voce, alPostoDi: globalThis.SN_ESITO.firmaRidisegno(trovata.v.ridisegno) }]);
  annunciaAllePagine({ chat, voci: [voce], alPosto: true });
  return voce;
}
// L'esito di un ricordo che forse ha già la sua riga («Da controllare»): la cambia, o ne mette una nuova.
async function mostra(p, righe, dove) {
  const nuove = [];
  for (const r of righe) {
    const t = await trova(p.chat, r.id);
    if (t) await cambiaRiga(p.chat, t, r); else nuove.push(r);
  }
  await annuncia(p.chat, nuove, dove);
}

// ── Le tre strade che portano qui ────────────────────────────────────────────
const inVolo = new Set();
const RIFIUTO = (error) => ({ executed: false, kept: false, output: { error, rifiuto: true } });

// La memoria chiesta dal modello in un turno di chat → l'esito dell'azione, o null se non passa di qui: un ricordo
// confermato, il benvenuto, una cancellazione per sempre, un sito tenuto aperto, un turno senza chat.
// `finito`: la promessa dell'ora in cui la risposta è finita in archivio.
async function esamina(action, { type, chatId = '', parole = '', azioni = null, confirmed = false, finito = null, perEsecuzione = {} } = {}) {
  const mossa = MOSSE[type];
  if (!mossa || confirmed || !chatId || !finito || action._accoglienza || action._tolta || action.per_sempre === true) return null;
  const P = globalThis.SN_PREF;
  const base = { mossa, ts: new Date().toISOString(), chat: chatId, daChat: true };
  let ps = [];
  if (mossa === 'dimentica') {
    const righe = perEsecuzione.righeDaDimenticare || [];
    if (!righe.length) return { executed: false, kept: false, output: { dimenticate: [] } };
    if (righe.some((r) => r.via && typeof r.via.sempreAperta === 'string')) return null;
    ps = righe.map((r) => ({ ...base, testo: r.testo, via: r.via, frase: String(action.testo ?? action.text ?? action.riga ?? '') }));
  } else {
    const riga = perEsecuzione.rigaDaCorreggere || null;
    const l = mossa === 'scrivi' ? P.lezioneDaAzione(action)
      : P.lezioneDaAzione({ testo: String(action.nuovo ?? '').replace(/\s*[\r\n]+\s*/g, ' ') }, { cosa: 'la correzione', ...(action._max ? { max: action._max } : {}) });
    if (l.rifiuto) return RIFIUTO(l.rifiuto);
    if (mossa === 'correggi' && (!riga || !l.testo)) return { executed: false, kept: false, output: { corrette: 0, trovate: (action._righe || []).length } };
    if (!l.testo) return { executed: false, kept: false };
    if (mossa === 'scrivi' && await nellaMemoria(l.testo)) return { executed: true, kept: false, output: { gia: true } };
    ps = [{
      ...base, testo: l.testo, ...(riga ? { prima: riga.testo, via: riga.via } : {}),
      ...(mossa === 'scrivi' && typeof action.argomento === 'string' && action.argomento ? { argomento: action.argomento } : {}),
    }];
  }
  const nome = JSON.stringify([chatId, azioneDi(ps)]);
  const esito = { executed: false, kept: false, output: { inEsame: true } };
  if (inVolo.has(nome)) return esito;
  inVolo.add(nome);
  try {
    const fonte = mossa === 'scrivi' ? await Filo().ultimaDomanda(chatId).catch(() => '') : '';
    ps = ps.map((p) => ({ ...p, id: randomUUID(), fonti: fonte ? [fonte] : [] }));
    const voci = await Guardiano.conversazione({ chatId, parole, azioni: azioni || [] });
    if (!Disco.inIncognito()) await Attesa().metti(ps);
    (async () => {
      const { righe } = await esame(ps, voci);
      await annuncia(chatId, righe, { turno: await finito, dopo: base.ts });
    })().catch((e) => console.warn('[Filo] ricordo in esame:', e?.message || e)).finally(() => inVolo.delete(nome));
  } catch (e) { inVolo.delete(nome); throw e; }
  return esito;
}

// Le memorie del riassunto, già in attesa: un giudizio ciascuna, con le conversazioni da cui viene (`chats`).
async function esaminaRiassunto(ps) {
  await Promise.all(ps.map(async (p) => {
    try {
      const voci = [];
      for (const chatId of p.chats || []) voci.push(...await Guardiano.conversazione({ chatId }));
      const { righe } = await esame([p], voci);
      await annuncia(p.chat, righe, { dopo: p.dopo });
    } catch (e) {
      Attesa().finitoEsame(p.id);
      console.warn('[Filo] memoria del riassunto non giudicata:', e?.message || e);
    }
  }));
}

// La conversazione da cui viene un ricordo in attesa: quelli di prima del guardiano la sanno solo dalle fonti.
async function chatDi(p) {
  if (p.chat) return p.chat;
  for (const id of [...(p.origine || []), ...(p.fonti || [])]) {
    const d = await Filo().dove(id, { incognito: false }).catch(() => null);
    if (d && d.chat) return d.chat;
  }
  return '';
}

// Quelli in attesa si rifanno appena il guardiano risponde: uno alla volta, e al primo silenzio si smette. Senza la sua
// conversazione il guardiano non ha niente da leggere, e decide solo l'utente.
let rifacendo = false;
function rigiudica() {
  if (rifacendo) return Promise.resolve();
  rifacendo = true;
  return Disco.fuoriDaIncognito(async () => {
    for (const p of await Attesa().inAttesa()) {
      if (p.soloUtente) continue;
      const chat = await chatDi(p);
      const voci = chat && await globalThis.SN_FILO_CHATS.get(chat).catch(() => null) ? await Guardiano.conversazione({ chatId: chat }) : [];
      if (!voci.length) continue;
      const q = { ...p, chat, mossa: p.mossa || 'scrivi' };
      const { righe, muto } = await esame([q], voci, { ripetuto: true });
      if (muto) return;
      await mostra(q, righe, { dopo: p.dopo || p.ts });
    }
  }).catch((e) => console.warn('[Filo] ricordi in attesa:', e?.message || e)).finally(() => { rifacendo = false; });
}
let timer = null;
function avvia() {
  if (timer) return;
  Guardiano.quandoRisponde(() => { rigiudica(); });
  timer = setInterval(rigiudica, RIPROVA_MS);
  if (timer.unref) timer.unref();
  const primo = setTimeout(rigiudica, 30 * 1000);
  if (primo.unref) primo.unref();
}

// ── I gesti dell'utente sulla riga ───────────────────────────────────────────
async function togliRicordo(o) {
  const l = { ts: o.imparato.ts, text: o.imparato.text };
  const com = await FiloMem.descriviRiga({ lezione: l });
  let ids = await FiloMem.hideLesson(l, { fonti: o.imparato.fonti || [] });
  const gia = !ids.length && await FiloMem.lezioneGiaTolta(l);
  // Corretta dalla chat o dal quaderno la riga non porta più il segno con cui era nata: vale il suo testo.
  if (!ids.length && !gia) {
    const r = await nellaMemoria(l.text);
    const id = r ? await FiloMem.hideLine(r.via) : null;
    if (id) ids = [id];
  }
  if (ids.length) conta('togli', com);
  return ids.length || gia ? { tolta: 'si', ids } : { tolta: 'tardi' };
}
// Riporta una riga corretta da `da` ad `a`, nella memoria o nel diario.
async function riscriviRiga(o, da, a) {
  if (o.via && typeof o.via.diario === 'string') return !!(await Attesa().correggiRiga(o.via.diario, a));
  const r = await nellaMemoria(da);
  return !!(r && await FiloMem.editLine(r.via, a));
}
const delDiario = (o) => (o.via && typeof o.via.diario === 'string' ? o.via.diario : '');
async function rimettiNascoste(o) {
  if (delDiario(o)) return !!(await Attesa().rimettiRiga(delDiario(o)));
  let una = false;
  for (const id of o.ids || []) {
    const com = await FiloMem.descriviNascosta(id);
    if (await FiloMem.restoreHidden(id)) { una = true; conta('ripristina', com); }
  }
  return una;
}

const senzaTolta = ({ tolta, ids, perSempre, ...o }) => o;
const GESTI = {
  async annulla(o) {
    if (o.stato || o.tolta) return null;
    if (o.mossa === 'correggi') return await riscriviRiga(o, o.imparato.text, o.prima) ? { ...o, tolta: 'si' } : { errore: SPARITA };
    if (o.mossa === 'dimentica') {
      if (await rimettiNascoste(o)) return { ...o, tolta: 'si' };
      return { errore: 'Non c\'è più niente da rimettere: l\'hai cancellato dal quaderno.' };
    }
    return { ...senzaTolta(o), ...await togliRicordo(o) };
  },
  async rimetti(o) {
    if (o.tolta !== 'si') return null;
    if (o.mossa === 'correggi') return await riscriviRiga(o, o.prima, o.imparato.text) ? senzaTolta(o) : { errore: SPARITA };
    if (o.mossa === 'dimentica') {
      const r = delDiario(o) ? null : await nellaMemoria(o.imparato.text);
      const id = delDiario(o) ? await Attesa().togliRiga(delDiario(o)) : (r && await FiloMem.hideLine(r.via));
      return id ? { ...senzaTolta(o), ids: [id] } : { errore: SPARITA };
    }
    const tornata = await rimettiNascoste(o)
      || await FiloMem.lezioneRicordata({ ts: o.imparato.ts, text: o.imparato.text }, { fonti: o.imparato.fonti || [] });
    // Cancellata per sempre dal quaderno: non c'è più niente da rimettere, e la riga non lo promette.
    return tornata ? senzaTolta(o) : { ...o, perSempre: true };
  },
  async salva(o, { chat, testo }) {
    if (!o.stato) return null;
    const p = { ...daRiga(o, chat), ...(testo ? { testo } : {}) };
    const w = await applica(p, { utente: true });
    if (w && w.rifiuto) return { errore: w.rifiuto };
    const riga = rigaScritta(p, w, { utente: true });
    if (!riga) return { errore: SPARITA };
    await scarta(p);
    if (o.stato === 'bloccato' && o.motivo !== SCELTA_TUA) misura('dopoIlBlocco', tipoDi(p.mossa), await infoDi(p), 'si');
    return riga;
  },
  async lascia(o, { chat }) {
    if (o.stato !== 'attesa') return null;
    await scarta(daRiga(o, chat));
    return { ...o, stato: 'bloccato', motivo: SCELTA_TUA };
  },
  async correggi(o, { testo }) {
    if (o.stato || o.tolta || o.mossa === 'dimentica' || !testo) return null;
    const l = { lezione: { ts: o.imparato.ts, text: o.imparato.text } };
    const ok = (o.mossa !== 'correggi' && await FiloMem.editLine(l, testo, { fonti: o.imparato.fonti || [] })) || await riscriviRiga(o, o.imparato.text, testo);
    if (!ok) return { errore: SPARITA };
    conta('correggi');
    return { ...o, imparato: { ...o.imparato, text: testo } };
  },
};

// Un gesto alla volta: due clic di fila leggono ciascuno la riga lasciata dall'altro.
let coda = Promise.resolve();
const inFila = (fn) => { const r = coda.then(fn, fn); coda = r.catch(() => {}); return r; };

// → { ok, voce } o { ok: false, error }: la frase che la riga mostra.
const mossa = ({ chat, id, cosa, testo = '' }) => inFila(async () => {
  const trovata = await trova(chat, id);
  if (!trovata || !Object.hasOwn(GESTI, cosa)) return { ok: false, error: 'Non trovo più questo ricordo.' };
  let nuovo = '';
  if (testo) {
    const l = globalThis.SN_PREF.lezioneDaAzione({ testo: String(testo).replace(/\s*[\r\n]+\s*/g, ' ') });
    if (l.rifiuto || !l.testo) return { ok: false, error: l.rifiuto || 'Scrivi qualcosa da ricordare.' };
    nuovo = l.testo;
  }
  const riga = await GESTI[cosa](trovata.o, { chat, testo: nuovo });
  if (riga && riga.errore) return { ok: false, error: riga.errore };
  // Già fatto da un'altra scheda: la pagina si rimette in pari.
  if (!riga) return { ok: true, voce: trovata.v };
  if (cosa === 'annulla' && riga.tolta === 'si') contaSe('cambioAnnullato', [id]);
  const voce = await cambiaRiga(chat, trovata, riga);
  memoriaCambiata();
  return { ok: true, voce };
});

// Deciso dal quaderno: la riga in chat dice lo stesso. `p`: quello che era in attesa; `w`: la scrittura, o null.
const decisoDalQuaderno = (p, w) => inFila(async () => {
  const chat = await chatDi(p);
  const t = await trova(chat, p.id);
  if (!t) return;
  const riga = w ? rigaScritta({ ...p, mossa: p.mossa || 'scrivi' }, w, { utente: true }) : { ...t.o, stato: 'bloccato', motivo: SCELTA_TUA };
  if (riga) await cambiaRiga(chat, t, riga);
}).catch((e) => console.warn('[Filo] riga di un ricordo deciso dal quaderno:', e?.message || e));
const tornatoInAttesa = (p) => inFila(async () => {
  const chat = await chatDi(p);
  const t = await trova(chat, p.id);
  if (t) await cambiaRiga(chat, t, rigaDi(p, 'attesa'));
}).catch(() => {});

module.exports = { eUnRicordo, esamina, esaminaRiassunto, rigiudica, avvia, applica, mossa, decisoDalQuaderno, tornatoInAttesa };
