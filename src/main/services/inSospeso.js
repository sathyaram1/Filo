// Cosa aspetta un sì dell'utente e cosa è stato fermato (#4505), in un elenco solo per le Preferenze e la chat. Niente copie:
// si ricava da riflessione, posta, ricordi in attesa e conversazioni. La pagina manda solo l'id, l'azione resta qui.
// Prove: tests/guardiano.spec.mjs (fermate) e tests/riflessione.spec.mjs (proposte).

'use strict';

const { createHash } = require('node:crypto');
const Disco = require('../shim/storage');
const Ricordi = require('./ricordiGuardati');

const Riflessione = () => require('./riflessione');
const Avvisi = () => require('./postaAvvisi');
const Compattazione = () => require('./compattazioneFilo');
const Storage = () => globalThis.SN_STORAGE;
const Chats = () => globalThis.SN_FILO_CHATS;
const Esito = () => globalThis.SN_ESITO;

const GIORNI = 30;
const DURATA = GIORNI * 24 * 3600 * 1000;
const STATO = 'filo_sospesi';
const SPARITA = 'Questa riga non c\'è più: intanto è stata decisa da un\'altra parte.';
const NON_RIUSCITO = 'Non ci sono riuscito: riprova.';
const no = (error, altro = {}) => ({ ok: false, error, ...altro });

// Un gesto legato alla pagina o al pannello di allora non si ripete da qui: riparte la conversazione.
const LEGATE_ALLA_PAGINA = new Set(['CLICCA', 'SCRIVI_NELLA_PAGINA', 'USA_COMPUTER', 'PULISCI_TAB', 'CANCELLA_ARCHIVIO', 'ELEMENTI_PAGINA', 'STILE_PAGINA', 'TRADUCI_PAGINA', 'ZOOM_PAGINA']);
const RIPRESA = '[L\'utente ha fatto partire lo stesso l\'azione che il controllo automatico aveva fermato in questa conversazione: '
  + 'com\'è andata è scritto sotto. Se la sua richiesta ha altri passi, continua con quelli che mancano. Se è già compiuta non '
  + 'scrivere niente, o al massimo una riga.]';
const RIPRENDI = 'L\'azione che è stata fermata la voglio fare: riprendi da lì.';

const _dip = {
  annuncia: () => {},
  esegui: (action, opzioni) => require('./autonomiaFonti').executeFiloAction(action, opzioni),
  turno: (richiesta) => require('./turnoChat').handleFiloChat(richiesta),
  adesso: () => Date.now(),
};
function imposta(d) { Object.assign(_dip, d || {}); }
const annuncia = () => { try { _dip.annuncia(); } catch (_) {} };

// ── Cosa si ricorda a parte ─────────────────────────────────────────────────
// `via`: i blocchi fatti partire o tolti dall'elenco, con l'ora. `ricordiDa`: i ricordi fermati prima sono dimenticati.
async function leggiStato() {
  const s = (await Storage().getRaw(STATO, null)) || {};
  return { via: s.via && typeof s.via === 'object' ? s.via : {}, ricordiDa: Number(s.ricordiDa) || 0 };
}
let coda = Promise.resolve();
function cambiaStato(fn) {
  const p = coda.then(async () => {
    const s = await leggiStato();
    fn(s);
    const limite = _dip.adesso() - DURATA;
    s.via = Object.fromEntries(Object.entries(s.via).filter(([, t]) => t > limite));
    await Storage().setRaw(STATO, s);
  });
  coda = p.catch(() => {});
  return p;
}
const segna = (ids) => cambiaStato((s) => { for (const id of ids) s.via[id] = _dip.adesso(); });
const togliSegno = (ids) => cambiaStato((s) => { for (const id of ids) delete s.via[id]; });
const dimenticaRicordi = () => {
  // «Annulla» li riporterebbe.
  for (const [id, d] of disfare) if (d.riga.tipo === 'ricordo' || d.riga.tipo === 'attesa') disfare.delete(id);
  return cambiaStato((s) => { s.ricordiDa = _dip.adesso(); }).then(annuncia);
};

// ── Le righe ────────────────────────────────────────────────────────────────
// { id, tipo: 'proposta' | 'attesa' | 'ricordo' | 'fermata', testo, perche, origine, quando, … }. `ricordo` e `testo` restano
// separati: di un ricordo fermato il modello non deve rivedere il testo.
const daPosta = (r) => `Posta: da ${r.da.nome || r.da.indirizzo || 'un mittente sconosciuto'}${r.oggetto ? `, «${r.oggetto}»` : ''}`;

async function dallaRiflessione(stato) {
  const perGiorno = await Riflessione().tutte();
  return perGiorno.flatMap((e) => (e.voci || []).filter((v) => v.k === 'proposta' && v.stato === stato).map((v) => ({
    id: `r:${e.giorno}:${v.id}`, tipo: 'proposta', testo: v.testo, perche: v.perche || '', origine: v.titolo || '',
    dettagli: v.fonte || '', quando: e.ts, da: 'riflessione',
  })));
}
async function dallaPosta(stato) {
  const voci = await require('./postaArchivio').voci();
  return voci.filter((r) => r.avviso).flatMap((r) => (r.proposte || []).filter((p) => p.stato === stato).map((p) => ({
    id: `p:${r.id}:${p.id}`, tipo: 'proposta', testo: p.testo, perche: [r.avviso.cosa, r.avviso.serve].filter(Boolean).join(' '),
    origine: daPosta(r), dettagli: '', quando: r.letta || r.data, da: 'posta',
  })));
}
function testoRicordo(mossa, testo, prima) {
  if (mossa === 'correggi') return `Correggere un ricordo: «${prima}» diventa «${testo}»`;
  return mossa === 'dimentica' ? `Dimenticare: «${testo}»` : `Ricordare: «${testo}»`;
}
async function ricordiInAttesa() {
  return (await Compattazione().inAttesa()).map((p) => ({
    id: `a:${p.id}`, tipo: 'attesa', mossa: p.mossa || 'scrivi', testo: testoRicordo(p.mossa, p.testo, p.prima || ''), ricordo: p.testo,
    perche: p.soloUtente ? 'Non so se vale ancora: decidi tu.' : 'Il controllo automatico non risponde: lo rifaccio appena posso.',
    origine: '', quando: p.ts, chat: p.chat || '',
  }));
}

// Ricordi e azioni fermati nelle conversazioni degli ultimi trenta giorni. Delle nascoste no: l'utente non le vuole vedere.
async function fermate() {
  const limite = _dip.adesso() - DURATA;
  const { via, ricordiDa } = await leggiStato();
  const copri = (t) => require('./postaGiro').copri(t, []);
  const righe = [];
  for (const c of await Chats().list()) {
    if (c.updatedAt && Date.parse(c.updatedAt) < limite) continue;
    const titolo = (globalThis.SN_CHAT_ARCHIVE.toIndexEntry(c) || {}).title || '';
    const visti = new Set();
    for (const m of (c.messages || []).slice().reverse()) {
      const t = Date.parse(m && m.ts);
      for (const [i, v] of (Array.isArray(m && m.esiti) ? m.esiti : []).entries()) {
        if (!v) continue;
        if (v.type === 'LEZIONE_IMPARATA' && v.ridisegno) {
          const o = (Esito().azioneRiaperta(v) || {})._output;
          const idR = o && o.imparato ? globalThis.SN_RIGHE_ATTIVITA.idRicordo(o) : '';
          // L'ultima scrittura di una riga è com'è adesso.
          if (!idR || visti.has(idR)) continue;
          visti.add(idR);
          const nato = Date.parse(o.imparato.ts) || t;
          const id = `m:${c.id}:${idR}`;
          if (o.stato !== 'bloccato' || o.motivo === Ricordi.SCELTA_TUA || via[id] || nato < limite || nato <= ricordiDa) continue;
          righe.push({
            id, tipo: 'ricordo', mossa: o.mossa || 'scrivi', testo: copri(testoRicordo(o.mossa, o.imparato.text, o.prima || '')), ricordo: o.imparato.text,
            perche: copri(o.motivo || ''), origine: titolo, quando: o.imparato.ts || m.ts, chat: c.id, riga: o,
          });
        } else if (v.rifai && t >= limite) {
          const id = `b:${c.id}:${m.ts}:${i}`;
          if (via[id]) continue;
          righe.push({
            id, tipo: 'fermata', testo: copri(v.rifai.testo), perche: copri(v.rifai.motivo || ''), origine: titolo, quando: m.ts, chat: c.id,
            azione: v.rifai.azione ? { ...v.rifai.azione, type: v.type } : null, riprendi: !v.rifai.azione || LEGATE_ALLA_PAGINA.has(v.type),
          });
        }
      }
    }
  }
  return righe;
}

const recenti = (a, b) => (Date.parse(b.quando) || 0) - (Date.parse(a.quando) || 0);
// Lo stesso blocco ripetuto è una riga sola: vale l'ultima, e un gesto le vale tutte.
function unite(righe) {
  const per = new Map();
  for (const r of righe) {
    const k = JSON.stringify([r.tipo, r.chat, r.azione && r.azione.type, r.testo]);
    const gia = per.get(k);
    if (gia) { gia.ids.push(r.id); gia.volte += 1; } else per.set(k, { ...r, ids: [r.id], volte: 1 });
  }
  return [...per.values()];
}

// Ciò che si è visto dopo una domanda rifatta: il sì di dopo vale per questo.
const mostrate = new Map();

async function tutte({ scartate = false } = {}) {
  if (Disco.inIncognito()) return [];
  const stato = scartate ? 'no' : 'attesa';
  const leggi = (fn) => fn().catch((e) => { console.warn('[Filo] elenco in sospeso:', e?.message || e); return []; });
  const proposte = (await Promise.all([leggi(() => dallaRiflessione(stato)), leggi(() => dallaPosta(stato))])).flat();
  if (scartate) return proposte.filter((r) => Date.parse(r.quando) > _dip.adesso() - DURATA).sort(recenti);
  const [attese, ferme] = await Promise.all([leggi(ricordiInAttesa), leggi(fermate)]);
  return [...[...proposte, ...attese].sort(recenti), ...unite(ferme.sort(recenti))]
    .map((r) => ({ ...r, ...(mostrate.has(r.id) ? { testo: mostrate.get(r.id).testo, cambiata: mostrate.get(r.id).detto } : {}) }));
}
// Come il modello e la chat salvata nominano una riga: l'id vero può portare il testo di un ricordo fermato.
const sigla = (id) => createHash('sha256').update(String(id)).digest('hex').slice(0, 8);
// Alla pagina non servono l'azione né la riga dell'archivio.
const perLaPagina = ({ azione, riga, ids, ...r }) => ({ ...r, sigla: sigla(r.id) });
// `decise`: quelle decise in questa sessione che si possono ancora annullare, per chi ne mostra una in chat.
const elenco = async () => ({
  ok: true, righe: (await tutte()).map(perLaPagina),
  decise: Disco.inIncognito() ? [] : [...disfare.values()].map((d) => ({ riga: perLaPagina(d.riga), esito: d.esito })),
});

// ── I gesti ─────────────────────────────────────────────────────────────────
// → { ok, esito, detto?, annulla?, chat? }, o { ok: false, error, … }: 'conferma' con `digita` (la frase da scrivere),
// 'cambiata' (si rilegge la riga e si chiede di nuovo), `nonVale` (resta solo da toglierla), o la frase da mostrare.
const disfare = new Map();
const inCorso = new Set();
const MAX_DISFARE = 200;
const conAnnulla = (r, esito, fn, altro = {}) => {
  disfare.set(r.id, { fn, riga: r, esito });
  while (disfare.size > MAX_DISFARE) disfare.delete(disfare.keys().next().value);
  return { ok: true, esito, annulla: true, ...altro };
};
async function annullaCambi(ids) {
  const Registro = require('./registroCambi');
  for (const id of ids.slice().reverse()) {
    const r = await Registro.annulla(id, { ...(Registro.corrente() || { via: 'interfaccia' }) });
    if (!r.ok && r.motivo !== 'già annullato') return no(r.motivo === 'conferma' ? 'Questo si annulla da «Com\'era prima», nella home.' : r.motivo || NON_RIUSCITO);
  }
  return { ok: true };
}
// Ciò che un'azione ha fatto e si può disfare: i cambi nel registro, i file nel cestino, i nomi di prima. Null se niente.
function comeSiDisfa(o, cambi) {
  const tutti = (esiti) => { const male = esiti.find((e) => !e || !e.ok); return male === undefined ? { ok: true } : no((male && (male.perche || male.frase)) || NON_RIUSCITO); };
  if (Array.isArray(o.cestinati) && o.cestinati.length) return async () => tutti(await require('./cestino').rimetti(o.cestinati));
  if (Array.isArray(o.rinominati) && o.rinominati.length) return async () => tutti(await require('./nomiFile').rimetti(o.rinominati.map((x) => ({ attuale: x.a, prima: x.prima }))));
  return cambi.length ? () => annullaCambi(cambi) : null;
}

const parti =(id) => String(id).split(':');
const dopoI = (id, n) => parti(id).slice(n).join(':');

async function decidiProposta(r, si, { confermato }, sender) {
  const [da, dove] = parti(r.id);
  const quale = dopoI(r.id, 2);
  const riflessione = da === 'r';
  const arg = riflessione ? { giorno: dove, voce: quale } : { id: dove, proposta: quale };
  const e = riflessione ? await Riflessione().rispondi({ ...arg, si, confermato }, sender) : await Avvisi().proposta({ ...arg, si, confermato }, sender);
  const ripensa = (stato) => (riflessione ? Riflessione() : Avvisi()).ripensa({ ...arg, da: stato });
  if (!e.ok) {
    if (e.error === 'conferma') return no('conferma', { digita: e.digita && e.digita.testo ? e.digita : { testo: `${r.testo}\n\n${r.origine}.` } });
    if (e.nonVale) return no('Intanto è cambiato qualcosa: questa proposta non vale più.', { nonVale: true });
    return no(e.error || NON_RIUSCITO);
  }
  if (!si) return conAnnulla(r, 'scartata', () => ripensa('no'));
  const cambi = e.cambi || (riflessione ? ((await Riflessione().vocePer(arg)) || {}).cambi : null) || [];
  const detto = e.detto || '';
  if (!cambi.length) return { ok: true, esito: 'fatto', detto };
  return conAnnulla(r, 'fatto', async () => { const x = await annullaCambi(cambi); return x.ok ? ripensa('fatta') : x; }, { detto });
}

const senzaACapo = (t) => String(t || '').replace(/\s*[\r\n]+\s*/g, ' ');
async function decidiAttesa(r, tieni, testo) {
  const id = dopoI(r.id, 1);
  let nuovo = '';
  if (tieni && testo) {
    const l = globalThis.SN_PREF.lezioneDaAzione({ testo: senzaACapo(testo) }, { cosa: 'la correzione' });
    if (l.rifiuto || !l.testo) return no(l.rifiuto || 'Scrivi qualcosa da ricordare.');
    nuovo = l.testo;
  }
  const d = await Compattazione().decidi(id, tieni, nuovo ? { testo: nuovo } : {});
  if (!d.ok) return no(SPARITA);
  require('./broadcast').memoriaCambiata();
  if (d.rifiuto) return no(d.rifiuto);
  await Ricordi.decisoDalQuaderno(d.p, tieni ? d.w : null);
  if (tieni) return { ok: true, esito: 'salvato' };
  return conAnnulla(r, 'scartata', async () => {
    const p = await Compattazione().rimettiProposta(id);
    if (!p) return no('Non si può più rimettere: è stata scartata un\'altra dopo.');
    await Ricordi.tornatoInAttesa(p);
    return { ok: true };
  });
}

async function salvaRicordo(r, testo) {
  const dove = { chat: r.chat, id: dopoI(r.id, 2) };
  const e = await Ricordi.mossa({ ...dove, cosa: 'salva', testo });
  if (!e.ok) return no(e.error);
  const altre = r.ids.slice(1);
  if (altre.length) await segna(altre);
  return conAnnulla(r, 'salvato', async () => {
    if (altre.length) await togliSegno(altre);
    return Ricordi.mossa({ ...dove, cosa: 'riferma', prima: r.riga });
  });
}

// Il lavoro continua da dove si era fermato, nella sua conversazione: il sì dell'utente è già nell'esito.
async function riprendi(chat, richiesta) {
  if (require('./turniVivi').occupata(chat)) return;
  const annunciaHome = () => { try { require('./broadcast').broadcastToTabs({ type: globalThis.SN_MSG.MSG.OSSERVA_AGGIORNATA, chat }, { soloNormali: true }); } catch (_) {} };
  annunciaHome();
  try { await _dip.turno({ chatId: chat, threadHistory: [], sender: null, ...richiesta }); } catch (e) { console.warn('[Filo] ripresa dopo un blocco:', e?.message || e); }
  annunciaHome();
}

async function falloLoStesso(r, { confermato }, sender) {
  if (r.riprendi) {
    await segna(r.ids);
    riprendi(r.chat, { userMessage: RIPRENDI });
    return { ok: true, esito: 'ripresa', chat: r.chat };
  }
  const prima = mostrate.get(r.id) || null;
  if (prima && prima.digita && !confermato) return no('conferma', { digita: prima.digita });
  const azione = { ...r.azione, ...(prima ? prima.mostrati : {}), _livelloChiesto: prima && prima.digita ? 3 : 2 };
  const e = (await _dip.esegui(azione, { confirmed: true, sender, nelFilo: 'conferma', chatNelFilo: r.chat })) || {};
  if (e.needsConfirm) {
    const digita = e.needsConfirm === 3 ? { testo: e.describe || r.testo, avviso: e.avviso || '', guardiano: r.perche } : null;
    // Un riquadro che mostra già com'è adesso non ha bisogno di dire prima che qualcosa è cambiato.
    mostrate.set(r.id, { testo: digita ? r.testo : e.describe || r.testo, mostrati: e.mostrati || {}, digita, detto: digita ? '' : e.richiesta || 'Intanto è cambiato qualcosa: rileggila.' });
    return digita ? no('conferma', { digita }) : no('cambiata');
  }
  const o = e.output || {};
  if (!e.executed) {
    const suoi = [o.falliti, o.saltati].find((l) => Array.isArray(l) && l.length) || [];
    // Un oggetto sparito non torna riprovando: resta solo da togliere la riga.
    if (suoi.length) return no(suoi.map((f) => `«${f.nome}»: ${f.perche}`).join('; '), { nonVale: suoi.every((f) => /^non c'è/.test(f.perche)) });
    return no(String(e.error || o.frase || o.error || o.dettaglio || o.errore || NON_RIUSCITO));
  }
  mostrate.delete(r.id);
  await segna(r.ids);
  try { require('./contatoriSicurezza').misura('siDopoIlBlocco', 'azione'); } catch (_) {}
  const fatto = String(globalThis.SN_ACTION_LEVELS.describeDone({ ...azione, _output: o }) || '').split('\n')[0];
  const nota = await require('./notaDellaChat').esitoSenzaPagina(azione, { ...e, fatto }, { chat: r.chat, ambito: false }).catch(() => null);
  if (nota && nota.ok) {
    const c = await Chats().get(r.chat);
    const ultimo = c && c.messages[c.messages.length - 1];
    const eseguita = { ...azione, _output: o, _executed: true };
    // Ciò che ha letto arriva al modello dalla conversazione, come l'esito di ogni azione confermata.
    if (ultimo) require('./contestoFilo').ricordaEsiti(r.chat, ultimo.ts, { azioni: [eseguita] });
    riprendi(r.chat, { userMessage: RIPRESA, internal: true, dopoOk: [eseguita] });
  }
  const disfa = comeSiDisfa(o, (e.cambi || []).map((c) => c.id).filter(Boolean));
  if (!disfa) return { ok: true, esito: 'fatto', detto: fatto };
  return conAnnulla(r, 'fatto', async () => { const x = await disfa(); if (x.ok) await togliSegno(r.ids); return x; }, { detto: fatto });
}

async function togli(r) {
  await segna(r.ids);
  return conAnnulla(r, 'tolta', async () => { await togliSegno(r.ids); return { ok: true }; });
}

const GESTI = {
  approva: (r, m, sender) => (r.tipo === 'proposta' ? decidiProposta(r, true, m, sender) : r.tipo === 'attesa' ? decidiAttesa(r, true, '') : null),
  scarta: (r, m, sender) => (r.tipo === 'proposta' ? decidiProposta(r, false, m, sender) : r.tipo === 'attesa' ? decidiAttesa(r, false) : togli(r)),
  fallo: (r, m, sender) => (r.tipo === 'fermata' ? falloLoStesso(r, m, sender) : r.tipo === 'ricordo' ? salvaRicordo(r, '') : null),
  correggi: (r, m) => (r.mossa === 'dimentica' || !m.testo ? null : r.tipo === 'ricordo' ? salvaRicordo(r, m.testo) : r.tipo === 'attesa' ? decidiAttesa(r, true, m.testo) : null),
};

async function gesto({ cosa, id, confermato = false, testo = '' }, sender) {
  if (Disco.inIncognito()) return no('In incognito questo elenco non c\'è.');
  const nome = String(id || '');
  if (inCorso.has(nome)) return no('La sto già facendo.');
  inCorso.add(nome);
  try {
    if (cosa === 'annulla') {
      const d = disfare.get(nome);
      if (!d) return no('Non si può più annullare.');
      const e = await d.fn();
      if (e.ok) disfare.delete(nome);
      return e.ok ? { ok: true } : no(e.error || NON_RIUSCITO);
    }
    if (!Object.hasOwn(GESTI, cosa)) return no('richiesta sconosciuta');
    const r = (await tutte()).find((x) => x.id === nome);
    if (!r) return no(SPARITA, { sparita: true });
    return (await GESTI[cosa](r, { confermato: confermato === true, testo: String(testo || '') }, sender)) || no('richiesta sconosciuta');
  } catch (e) {
    console.warn('[Filo] elenco in sospeso:', e?.message || e);
    return no(NON_RIUSCITO);
  } finally { inCorso.delete(nome); annuncia(); }
}

// ── A parole ────────────────────────────────────────────────────────────────
// Si scarta e si rimette ciò che era stato scartato o tolto; approvare resta al clic dell'utente. Una proposta scartata si
// recupera per trenta giorni, anche dopo un riavvio.
const soloNo = () => [...disfare.values()].filter((d) => d.esito === 'scartata' || d.esito === 'tolta').map((d) => d.riga);
async function perSigla(s, { decise = false } = {}) {
  const cerca = (righe) => righe.find((r) => sigla(r.id) === String(s)) || null;
  return decise ? cerca(soloNo()) || cerca(await tutte({ scartate: true })) : cerca(await tutte());
}
async function scartaSigla(s, sender) {
  const r = await perSigla(s);
  return r ? gesto({ cosa: 'scarta', id: r.id }, sender) : no(SPARITA);
}
async function rimettiSigla(s, sender) {
  const r = Disco.inIncognito() ? null : await perSigla(s, { decise: true });
  if (!r) return no(SPARITA);
  if (soloNo().includes(r)) return gesto({ cosa: 'annulla', id: r.id }, sender);
  const [da, dove] = parti(r.id);
  const e = da === 'r' ? await Riflessione().ripensa({ giorno: dove, voce: dopoI(r.id, 2) }) : await Avvisi().ripensa({ id: dove, proposta: dopoI(r.id, 2) });
  annuncia();
  return e.ok ? e : no(SPARITA);
}

module.exports = { GIORNI, elenco, tutte, gesto, sigla, perSigla, scartaSigla, rimettiSigla, dimenticaRicordi, inIncognito: () => Disco.inIncognito(), imposta, _dip };
