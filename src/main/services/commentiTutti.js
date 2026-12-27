// Tutti i commenti di una pagina per la chat e per l'Aiuto (#3063): li raccoglie (YouTube con le sue pagine di commenti,
// altrove una copia nascosta che scorre) e ne dà al modello un riassunto o i più votati, come dicono le Preferenze.
// Prove: tests/unit/commentiTutti.test.mjs e tests/commenti-tutti.spec.mjs.

'use strict';

const PageRead = require('./pageRead');
const Youtube = require('./commentiYoutube');
const Trascrizione = require('./trascrizioneYoutube');

const R = () => globalThis.SN_COMMENTI_RACCOLTA;

const TEMPO_COPIA_MS = 60000;
// Apertura della pagina, avvisi dei cookie e raccolta: oltre, la copia si lascia andare.
const SCADENZA_COPIA_MS = 110000;
// La pagina, il suo riquadro dei commenti e le altre pagine di commenti insieme.
const TEMPO_TUTTO_MS = 150000;
const TEMPO_MINIMO_MS = 8000;
const PAGINE_INSIEME = 3;
const MAX_PAGINE = 40;
// Meno di una frase non sono i commenti di un riquadro.
const TESTO_MINIMO = 40;
// Sta in un turno come una pagina letta: sotto questa misura i commenti arrivano tutti, senza un modello in mezzo.
const TETTO_TESTO = 28000;
const PEZZO = 60000;
const MAX_PEZZI = 12;
const PEZZI_INSIEME = 6;
const RIASSUNTI = 18000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 10;
const MONDO = 1757;

const cache = new Map();
const dip = {
  rendi: (url, o) => require('./paginaResa').rendi(url, o),
  accessi: () => require('./paginaResa').accessi(),
  scarica: (u, o) => PageRead._dip.scarica(u, o),
  chiedi: (o) => require('./chiamateModello').handleAIRequest(o),
  impostazioni: () => require('./impostazioniEffettive').getEffectiveSettings(),
  // Una scheda che tace (un avviso del sito aperto, una pagina occupata) non tiene ferma la raccolta.
  tempoScheda: 10000,
  // Quanto si aspettano, dopo «Ferma», i commenti già raccolti.
  attesaStop: 1000,
};
const MODI = () => globalThis.SN_CONST.COMMENTI_TUTTI;
const PERICOLO = 'sito segnalato come pericoloso';
const INTERROTTA = 'la raccolta è stata interrotta';

let sorgenti = '';
function codiceDellaRaccolta() {
  if (!sorgenti) {
    const leggi = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'shared', f), 'utf8');
    sorgenti = `${leggi('commentiPagina.js')}\n${leggi('commentiRaccolta.js')}\n;0`;
  }
  return sorgenti;
}
const STATO = '(globalThis.__filoCommenti = globalThis.__filoCommenti || {})';

// Nella copia nascosta: un giro dopo l'altro finché la pagina ne dà, poi il conto di quello che ha raccolto.
function scorriLaCopia({ segnale, avanzamento, tempo }) {
  return async ({ wc, rete, nelMondo, pausa, fermate = [] }) => {
    await nelMondo(codiceDellaRaccolta());
    const fine = Date.now() + tempo;
    let motivo = 'il tempo per raccoglierli è finito';
    let fermi = 0;
    while (Date.now() < fine && !wc.isDestroyed()) {
      if (segnale && segnale.aborted) { motivo = INTERROTTA; break; }
      const p = await nelMondo(`SN_COMMENTI_RACCOLTA.passo(document, ${STATO})`);
      if (avanzamento) avanzamento(p.raccolti, 0);
      if (p.pieno) { motivo = 'sono troppi per leggerli tutti'; break; }
      // Una pagina che chiede dati di continuo non è mai a rete ferma: dopo dieci giri a vuoto conta lo stesso come finita.
      fermi = p.nuovi || p.premuti || p.mosso ? 0 : fermi + 1;
      if (fermi >= 10 || (fermi >= 3 && (!rete || rete.ferma(Date.now())))) { motivo = ''; break; }
      await pausa(p.premuti ? 500 : 350);
    }
    // `dove` nasce insieme al testo: una pagina che cambia mentre si legge non presta il suo indirizzo a un'altra.
    const e = await nelMondo(`({ ...SN_COMMENTI_RACCOLTA.esito(document, ${STATO}), dove: location.href })`);
    // Un tasto che voleva portare la copia su un'altra pagina porta di solito alla prossima di commenti.
    return { ...e, pagine: [...(e.pagine || []), ...fermate], motivo };
  };
}

const origineDi = (u) => { try { return new URL(u).origin; } catch (_) { return ''; } };
// Lo stesso posto anche dopo i rimandi che ogni sito fa verso di sé: da http a https, col www o senza. Un sottodominio no:
// chiunque può averne uno (sites.google.com e mail.google.com).
function stessoPosto(a, b) {
  if (!origineDi(a) || !origineDi(b)) return false;
  if (origineDi(a) === origineDi(b)) return true;
  const [x, y] = [new URL(a), new URL(b)];
  const nudo = (u) => u.hostname.replace(/^www\./, '');
  return !x.port && !y.port && nudo(x) === nudo(y);
}

// Quello che la scheda dell'utente ha già caricato: coi suoi accessi, e senza toccarla. `{ muta: true }` se non risponde.
// `vale(indirizzo)`: se intanto la scheda è andata su un altro sito, quello che mostra adesso non è di questa pagina.
async function giaNellaScheda(wc, vale) {
  let t;
  try {
    if (!wc || wc.isDestroyed()) return null;
    const r = await Promise.race([
      wc.executeJavaScriptInIsolatedWorld(MONDO, [{
        code: `${codiceDellaRaccolta()};({ ...(SN_COMMENTI_PAGINA.leggi(document, SN_COMMENTI_RACCOLTA.LETTURA) || {}), titolo: document.title, dove: location.href })`,
      }], false),
      new Promise((ok) => { t = setTimeout(() => ok({ muta: true }), dip.tempoScheda); }),
    ]);
    return r && (r.muta || vale(r.dove)) ? r : null;
  } catch (_) { return null; } finally { clearTimeout(t); }
}

// Allo stop si aspettano un attimo i commenti già raccolti, poi la risposta torna comunque: il turno aspetta l'esito.
function oSiFerma(promessa, segnale) {
  if (!segnale) return promessa;
  let t;
  let via;
  const stop = new Promise((ok) => {
    via = () => { t = setTimeout(() => ok({ errore: 'fermato', dettaglio: INTERROTTA }), dip.attesaStop); };
    if (segnale.aborted) via();
    else segnale.addEventListener('abort', via, { once: true });
  });
  return Promise.race([promessa, stop]).finally(() => { clearTimeout(t); segnale.removeEventListener('abort', via); });
}

async function daYoutube(id, { wc, segnale, avanzamento }) {
  const conto = avanzamento && ((n, totale) => avanzamento(n, R().numeroVoti(totale)));
  let r = null;
  if (wc && Trascrizione.sullaPaginaDiYoutube(wc)) {
    r = await Youtube.raccogli(Trascrizione.scaricaDallaPagina(wc), id, { segnale, avanzamento: conto });
    // Coi suoi accessi: può essere un video che vedono in pochi.
    r.riservata = true;
  }
  if (!r || r.errore) {
    const scarica = Trascrizione.soloAnonime(Trascrizione.scaricatoreRete((u, o) => dip.scarica(u, o), { headers: PageRead.intestazioni() }));
    const rete = await Youtube.raccogli(scarica, id, { anonima: true, segnale, avanzamento: conto });
    r = r && rete.errore ? r : rete;
  }
  return r;
}

// Il parere sul sito si chiede prima di aprirlo e sull'indirizzo d'arrivo: può essere un altro (un rimando), e di un sito
// alla prima visita il verdetto arriva mentre la pagina si carica. Gli accessi (`con`) valgono solo dove si è chiesto: chi
// rimanda a un altro sito farebbe leggere una pagina privata dell'utente al posto dei commenti, quindi si riapre senza.
function apritore({ con, segnale, avanzamento, analizza }) {
  const fine = Date.now() + TEMPO_TUTTO_MS;
  const contati = new Map();
  const no = (p) => ({ ok: false, errore: 'pericoloso', dettaglio: PERICOLO, motivo: p.motivo });
  const apri = async (u, senzaAccessi) => {
    const prima = PageRead.pericoloso(u, analizza);
    if (prima) return no(prima);
    const resto = fine - Date.now();
    if (resto < TEMPO_MINIMO_MS) return { ok: false, errore: 'tempo', dettaglio: 'il tempo per raccoglierli è finito' };
    const conta = avanzamento && ((n) => {
      contati.set(u, n);
      avanzamento([...contati.values()].reduce((a, b) => a + b, 0), 0);
    });
    let r = null;
    try {
      r = await dip.rendi(u, {
        lavoro: scorriLaCopia({ segnale, avanzamento: conta, tempo: Math.min(TEMPO_COPIA_MS, resto - TEMPO_MINIMO_MS / 2) }),
        senzaAccessi, scadenza: Math.min(SCADENZA_COPIA_MS, resto),
      });
    } catch (_) {}
    if (letta(r)) r = { ...r, url: r.esito.dove || r.url };
    const dopo = r && r.url && PageRead.pericoloso(r.url, analizza);
    return dopo ? no(dopo) : r;
  };
  return async (u, { accessi = true } = {}) => {
    const suoi = !!con && accessi;
    const r = await apri(u, !suoi);
    if (!letta(r) || (suoi && stessoPosto(u, r.url))) return r;
    return { ...(suoi ? await apri(u, true) : r), anonima: true };
  };
}

const letta = (r) => !!(r && r.ok && r.esito);

// I commenti di molti articoli stanno in un riquadro di un altro sito (Disqus): è una pagina sua, e si apre lui.
async function coiRiquadri(esito, apri) {
  if (!esito.riquadri.length) return esito;
  const aperti = await Promise.all(esito.riquadri.map((u) => apri(u)));
  const letti = aperti.filter(letta).map((r) => r.esito);
  const testi = letti.filter((q) => !q.commenti.length && String(q.testo || '').trim().length >= TESTO_MINIMO);
  const sua = letti.find((q) => q.commenti.length);
  const out = { ...esito, altroveSenza: aperti.some((r) => letta(r) && r.anonima) };
  for (const q of letti) out.commenti = R().accoda(out.commenti, q.commenti);
  if (sua) { out.totale = out.totale || sua.totale; out.testo = ''; }
  // Se i commenti non si riconoscono nemmeno lì, il testo del riquadro vale più di quello dell'articolo che lo ospita.
  if (!out.commenti.length && testi.length) { out.testo = testi.map((q) => q.testo).join('\n'); out.riquadro = true; }
  out.motivo = out.motivo || (letti.find((q) => q.motivo) || {}).motivo
    || (letti.length < aperti.length ? 'il riquadro dei commenti, che sta su un altro sito, non si è lasciato aprire' : '')
    || (out.commenti.length && testi.length ? 'nella pagina c\'è anche un riquadro di commenti di un altro sito che Filo non sa leggere' : '');
  return out;
}

// Le altre pagine di commenti dello stesso sito («Commenti meno recenti», 1 2 3), ognuna in una copia sua.
async function conLeAltrePagine(esito, apri, segnale, viste) {
  const origine = origineDi(esito.url);
  if (!origine) return esito;
  const out = { ...esito };
  const coda = [];
  const accetta = (lista) => {
    for (const u of lista || []) {
      const k = PageRead.chiaveConfronto(u);
      if (!k || viste.has(k) || origineDi(u) !== origine) continue;
      viste.add(k);
      coda.push(u);
    }
  };
  accetta(esito.pagine);
  let saltate = 0;
  let aperte = 0;
  while (coda.length && aperte < MAX_PAGINE && out.commenti.length < R().MAX_COMMENTI && !(segnale && segnale.aborted)) {
    const gruppo = await Promise.all(coda.splice(0, PAGINE_INSIEME).map((u) => apri(u)));
    aperte += gruppo.length;
    for (const r of gruppo) {
      if (!letta(r)) { saltate++; continue; }
      out.altroveSenza = out.altroveSenza || !!r.anonima;
      out.commenti = R().accoda(out.commenti, r.esito.commenti);
      out.testo = out.commenti.length ? '' : R().unisciRighe(out.testo, r.esito.testo);
      out.totale = out.totale || r.esito.totale;
      out.motivo = out.motivo || r.esito.motivo;
      accetta(r.esito.pagine);
    }
  }
  if (!out.motivo && segnale && segnale.aborted) out.motivo = INTERROTTA;
  if (!out.motivo && saltate + coda.length) out.motivo = `${quanti(saltate + coda.length, 'pagina di commenti non è stata letta', 'pagine di commenti non sono state lette')}`;
  return out;
}

async function dallaCopia(url, opzioni) {
  const apri = apritore(opzioni);
  const r = await apri(url);
  if (!letta(r)) {
    const stato = Number(r && r.stato) || 0;
    return {
      errore: (r && r.errore) || 'rete', stato, ...(r && r.motivo ? { motivo: r.motivo } : {}),
      dettaglio: (r && r.dettaglio) || (stato ? `il sito ha risposto con un rifiuto (${stato})` : 'la pagina non si è lasciata aprire'),
    };
  }
  const viste = new Set([PageRead.chiaveConfronto(url), PageRead.chiaveConfronto(r.url)]);
  // Gli indirizzi dei riquadri e delle altre pagine li scrive la pagina letta: coi suoi accessi si apre solo la sua origine.
  const figlia = (u) => apri(u, { accessi: !r.anonima && origineDi(u) === origineDi(r.url) });
  const esito = await conLeAltrePagine(await coiRiquadri({ ...r.esito, url: r.url }, figlia), figlia, opzioni.segnale, viste);
  return { ...esito, anonima: !!r.anonima };
}

// → { commenti, testo, titolo, dichiarati, motivo, fonte, riservata } o { errore, dettaglio }
async function raccogli(url, { wc, indirizzoScheda, incognito, analizza, segnale, avanzamento }) {
  const id = Trascrizione.idVideo(url);
  if (id) {
    const r = await daYoutube(id, { wc, segnale, avanzamento });
    if (!r.errore) return { commenti: r.commenti, testo: '', titolo: r.titolo, dichiarati: R().numeroVoti(r.totale), motivo: r.motivo, fonte: 'rete', riservata: !!r.riservata };
    const qui = await giaNellaScheda(wc, (dove) => Trascrizione.idVideo(dove) === id);
    if (!qui || !qui.commenti || !qui.commenti.length) return { errore: 'commenti', dettaglio: r.errore };
    return { commenti: qui.commenti, testo: '', titolo: qui.titolo, dichiarati: R().numeroVoti(qui.totale), motivo: `${r.errore}: ho solo quelli già caricati nella scheda`, fonte: 'scheda', riservata: true, ripiego: true };
  }
  const con = !incognito && (await dip.accessi()) === 'con';
  const [copia, qui] = await Promise.all([
    dallaCopia(url, { con, segnale, avanzamento, analizza }), giaNellaScheda(wc, (dove) => stessoPosto(indirizzoScheda || url, dove)),
  ]);
  // Un sito pericoloso non si legge nemmeno dalla scheda, come ogni altra pagina.
  if (copia.errore === 'pericoloso') return copia;
  const caricati = qui && Array.isArray(qui.commenti) ? qui.commenti : [];
  const trovati = copia.commenti || [];
  // La scheda aperta fa da base: ha l'ordine e gli accessi dell'utente, la copia aggiunge quelli che non aveva caricato.
  const tutti = caricati.length ? R().unisci(caricati, trovati).commenti : trovati;
  const massimo = R().MAX_COMMENTI;
  const commenti = tutti.slice(0, massimo);
  // Dove i commenti non si riconoscono (X, Facebook) vale la stessa regola col testo: la copia senza accessi trova l'invito a entrare.
  const daScheda = commenti.length || copia.riquadro ? '' : String((qui && qui.pagina && qui.pagina.testo) || '').trim();
  if (copia.errore && !caricati.length && !daScheda) return copia;
  const scheda = caricati.length > 0 || !!daScheda;
  return {
    commenti, testo: commenti.length ? '' : R().unisciRighe(daScheda, copia.testo), titolo: copia.titolo || (qui && qui.titolo) || '',
    url: copia.url || url, dichiarati: R().numeroVoti(copia.totale) || R().numeroVoti(qui && qui.totale), fonte: scheda ? 'scheda' : 'copia', riservata: con || scheda,
    motivo: copia.errore ? `${copia.dettaglio}: ho solo ${daScheda ? 'quello che era già caricato' : 'quelli già caricati'} nella scheda`
      : copia.motivo || (tutti.length > massimo ? 'sono troppi per leggerli tutti' : ''),
    senzaAccessi: !!copia.anonima, altroveSenza: !!copia.altroveSenza, ripiego: !!copia.errore, riquadro: !!copia.riquadro, schedaMuta: !!(qui && qui.muta),
  };
}

async function riassumi(pezzi, { domanda, commenti, segnale, origin }) {
  const massimo = Math.floor(RIASSUNTI / pezzi.length);
  const fatti = new Array(pezzi.length).fill('');
  let prossimo = 0;
  let errore = null;
  const lavora = async () => {
    while (prossimo < pezzi.length && !(segnale && segnale.aborted)) {
      const i = prossimo++;
      try {
        const r = await dip.chiedi({
          action: globalThis.SN_CONST.ACTIONS.COMMENTI_RIASSUNTO, origin, signal: segnale, senzaRagionamento: true,
          payload: { messages: R().richiesta({ testo: pezzi[i], domanda, parte: i + 1, parti: pezzi.length, commenti, massimo: Math.min(massimo, 6000) }) },
        });
        const testo = String((r && r.text) || '').trim();
        const Err = globalThis.SN_CHAT_ERRORS;
        fatti[i] = testo && Err && Err.troncata && Err.troncata(r.finishReason) ? `${testo} [… riassunto interrotto qui]` : testo;
      } catch (e) { errore = e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PEZZI_INSIEME, pezzi.length) }, lavora));
  return { fatti, errore };
}

const quanti = (n, uno, piu) => (n === 1 ? `1 ${uno}` : `${n} ${piu}`);
// Accanto ai modi delle Preferenze: ci stanno tutti, e il modello li legge com'erano.
const MODO_TUTTI = 'tutti';
// Il conto del sito tiene dentro anche i commenti cancellati o in attesa: sotto il tre per cento non manca niente.
const TOLLERANZA = 1.03;

// Cosa arriva al modello: `testo` (di altri, va imbustato) e `nota` (di Filo: conti e limiti, mai parole del sito).
async function componi(racc, { modo, domanda, segnale, origin, avanzamento }) {
  const { commenti } = racc;
  const daCommenti = commenti.length > 0;
  const righe = daCommenti ? R().righeDi(commenti) : racc.testo.split('\n').filter(Boolean);
  const intero = righe.join('\n');
  const mancano = daCommenti && !racc.motivo && racc.dichiarati > commenti.length * TOLLERANZA ? racc.dichiarati - commenti.length : 0;
  const completo = !racc.motivo && !mancano;
  const conto = daCommenti
    ? `Commenti raccolti, risposte comprese: ${commenti.length}${racc.dichiarati ? ` (il sito ne dichiara ${racc.dichiarati})` : ''}. `
      + (racc.motivo ? `Non sono tutti: ${racc.motivo}. Dillo all'utente. `
        : mancano ? `Non sono tutti: ${mancano === 1 ? 'ne manca 1 che nella pagina non è comparso' : `ne mancano ${mancano} che nella pagina non sono comparsi`}. Dillo all'utente. ` :'La pagina non ne dava altri. ')
    : `Nella pagina Filo non ha riconosciuto commenti scritti come tali: qui c'è ${racc.riquadro ? 'il testo del riquadro dei commenti, che sta su un altro sito'
      : racc.fonte === 'scheda' ? 'il testo che la scheda dell\'utente aveva già caricato, poi quello in più trovato scorrendo una copia della pagina'
        : 'il testo che la pagina ha caricato scorrendola'}${racc.motivo ? `, non fino in fondo (${racc.motivo})` : ''}. `;
  const accessi = (racc.schedaMuta ? 'La scheda aperta su questa pagina non ha risposto: quello che l\'utente ci aveva già caricato può mancare. ' : '')
    + (!racc.senzaAccessi ? (racc.altroveSenza ? 'La parte dei commenti che sta su un altro sito è stata letta senza gli accessi dell\'utente: quello che si vede solo dopo l\'accesso manca. ' : '') : racc.fonte === 'scheda'
      ? 'Oltre a quello già caricato nella scheda, la copia della pagina è stata letta senza gli accessi dell\'utente: qualcosa può mancare. '
      : 'La copia della pagina è stata letta senza gli accessi dell\'utente: quello che si vede solo dopo l\'accesso manca. ');
  const fatto = (testo, come, usato) => ({ testo, intero, completo, modo: usato, nota: `${conto}${accessi}${come}`.trim() });

  if (intero.length <= TETTO_TESTO) return fatto(intero, !daCommenti ? '' : completo ? 'Qui sotto ci sono tutti.' : 'Qui sotto c\'è ognuno di quelli raccolti.', MODO_TUTTI);

  const soloVotati = (premessa = '') => {
    if (!daCommenti) return fatto(intero.slice(0, TETTO_TESTO), `${premessa}Qui sotto ci sono i primi ${TETTO_TESTO} caratteri su ${intero.length}: dillo all'utente.`, MODI().VOTATI);
    const v = R().piuVotati(commenti, TETTO_TESTO);
    return fatto(v.testo, `${premessa}Qui sotto ci sono solo ${quanti(v.presi, 'commento', 'commenti')}, ${v.conVoti ? 'i più votati' : 'scelti fra quelli con più risposte'}: `
      + 'se la domanda riguarda tutti, di\' che gli altri non li hai letti.', MODI().VOTATI);
  };
  if (modo !== MODI().RIASSUNTO) return soloVotati();

  let daLeggere = righe;
  let esclusi = '';
  if (intero.length > PEZZO * MAX_PEZZI) {
    if (daCommenti) {
      const v = R().piuVotati(commenti, PEZZO * MAX_PEZZI * 0.95);
      daLeggere = v.testo.split('\n');
      esclusi = `Il riassunto copre ${v.presi} commenti, i più votati: gli altri ${commenti.length - v.presi} non li ha letti nessuno. `;
    } else {
      daLeggere = R().pezzi(righe, PEZZO).slice(0, MAX_PEZZI);
      esclusi = `Il riassunto copre i primi ${PEZZO * MAX_PEZZI} caratteri su ${intero.length}. `;
    }
  }
  const pezzi = R().pezzi(daLeggere, PEZZO);
  if (avanzamento) avanzamento(commenti.length, commenti.length, MODI().RIASSUNTO);
  const { fatti, errore } = await riassumi(pezzi, { domanda, commenti: daCommenti, segnale, origin });
  const riusciti = fatti.filter(Boolean).length;
  if (!riusciti) {
    if (errore) console.warn('[Filo] riassunto dei commenti non riuscito:', errore.message || errore);
    return soloVotati('Il riassunto non è riuscito (il modello non ha risposto). ');
  }
  const riassunto = fatti.map((t, i) => (t ? `${pezzi.length > 1 ? `— Riassunto, parte ${i + 1} di ${pezzi.length} —` : '— Riassunto —'}\n${t}` : '')).filter(Boolean).join('\n\n');
  const v = daCommenti ? R().piuVotati(commenti, Math.max(4000, TETTO_TESTO - riassunto.length)) : null;
  const mancanti = riusciti < pezzi.length ? `Di ${pezzi.length} parti ne sono state riassunte ${riusciti}: le altre mancano, dillo all'utente. ` : '';
  return fatto(
    `${riassunto}${v && v.presi ? `\n\n— Commenti parola per parola —\n${v.testo}` : ''}`,
    `${esclusi}${mancanti}Qui sotto c'è un riassunto fatto da un modello che li ha letti a pezzi`
      + `${v && v.presi ? `, poi ${quanti(v.presi, 'commento', 'commenti')} parola per parola, ${v.conVoti ? 'i più votati' : 'scelti fra quelli con più risposte'}` : ''}. `
      + 'I conti del riassunto sono stime: riportali con «circa», e cita fra virgolette solo parole che trovi qui.', MODI().RIASSUNTO,
  );
}

/**
 * Tutti i commenti di `url`, nella stessa forma di una lettura di pagina (pageRead.leggiPagina) più `commenti`:
 * `{ raccolti, dichiarati, completo, modo, nota }`. `wc`: la scheda aperta su quella pagina, se c'è,
 * e `indirizzoScheda` dove sta (`url` se manca).
 */
function leggiCommenti(input, opzioni = {}) {
  // Un modello può chiederli due volte nello stesso turno (per indirizzo e per numero di scheda): si raccoglie e si paga una volta.
  const { segnale } = opzioni;
  if (!segnale) return leggiDavvero(input, opzioni);
  const n = PageRead.normalizzaUrl(String(input == null ? '' : input).trim());
  const chiave = `${n.url ? PageRead.chiaveConfronto(n.url) : input}|${opzioni.domanda || ''}`;
  if (!delTurno.has(segnale)) delTurno.set(segnale, new Map());
  const qui = delTurno.get(segnale);
  if (!qui.has(chiave)) qui.set(chiave, leggiDavvero(input, opzioni).finally(() => qui.delete(chiave)));
  return qui.get(chiave);
}
const delTurno = new WeakMap();

async function leggiDavvero(input, { domanda = '', wc = null, indirizzoScheda = '', incognito = false, analizza = null, segnale = null, avanzamento = null, origin = '' } = {}) {
  const vuoto = {
    pageRead: String(input == null ? '' : input).trim(), ok: false, url: '', titolo: '', testo: '', fonte: '', da: 0, fino: 0, totale: 0,
    troncata: false, soloJavaScript: false, sospetto: '', errore: null, dettaglio: '', stato: 0, schedaNonRisponde: false,
  };
  const s = await dip.impostazioni();
  const modo = globalThis.SN_CONST.modoCommentiTutti(s && s.commentiTutti && s.commentiTutti.modo);
  if (modo === MODI().SPENTO) return { ...vuoto, errore: 'spento', dettaglio: 'la raccolta di tutti i commenti è spenta nelle Preferenze' };
  const n = PageRead.normalizzaUrl(vuoto.pageRead);
  if (n.errore) return { ...vuoto, errore: n.errore, dettaglio: n.errore === 'schema' ? 'non è una pagina web' : 'indirizzo non valido' };
  const url = n.url;
  // In incognito niente resta da parte, nemmeno in memoria.
  const chiave = incognito ? '' : PageRead.chiaveConfronto(url);
  // La stessa regola di una pagina letta (pageRead.leggiPagina): prima, sull'arrivo, e su quello che era da parte.
  const pericolo = (...indirizzi) => {
    const p = indirizzi.map((u) => u && PageRead.pericoloso(u, analizza)).find(Boolean);
    if (p && chiave) cache.delete(chiave);
    return p ? { ...vuoto, url, errore: 'pericoloso', dettaglio: PERICOLO, motivo: p.motivo } : null;
  };
  const primo = pericolo(url);
  if (primo) return primo;

  const tenuta = chiave && cache.get(chiave);
  let racc = tenuta && Date.now() - tenuta.t <= CACHE_TTL_MS ? tenuta.racc : null;
  if (!racc) {
    racc = await oSiFerma(raccogli(url, { wc, indirizzoScheda, incognito, analizza, segnale, avanzamento }), segnale);
    if (racc.errore) return pericolo(url) || { ...vuoto, url, errore: racc.errore, dettaglio: racc.dettaglio || 'commenti non raccolti', stato: racc.stato || 0, ...(racc.motivo ? { motivo: racc.motivo } : {}) };
    const dopo = pericolo(url, racc.url);
    if (dopo) return dopo;
    if (!racc.commenti.length && !racc.testo.trim()) return { ...vuoto, url, errore: 'commenti', dettaglio: 'nella pagina non ci sono commenti' };
    // Una raccolta andata male non si tiene: chi richiede subito dopo la riprova davvero.
    if (chiave && !racc.ripiego && !(segnale && segnale.aborted)) {
      cache.delete(chiave);
      cache.set(chiave, { t: Date.now(), racc });
      while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    }
  }
  const c = await componi(racc, { modo, domanda: String(domanda || '').trim().slice(0, 2000), segnale, origin, avanzamento });
  // Il riassunto prende secondi: il verdetto può essere arrivato adesso.
  const ultimo = pericolo(url, racc.url);
  if (ultimo) return ultimo;
  if (racc.riservata) PageRead.ricordaLetturaRiservata(c.intero, url);
  const esito = {
    ...vuoto, ok: true, url, titolo: String(racc.titolo || '').replace(/\s+/g, ' ').trim().slice(0, 300), testo: c.testo,
    fonte: racc.fonte === 'scheda' ? 'scheda' : 'resa', fino: c.testo.length, totale: c.testo.length,
    sospetto: PageRead.sospettoDi(racc.url || url, analizza) || PageRead.sospettoDi(url, analizza),
    commenti: { raccolti: racc.commenti.length, dichiarati: racc.dichiarati || 0, completo: c.completo,modo: c.modo, nota: c.nota },
  };
  // La citazione di una risposta si controlla sui commenti veri, non sul riassunto (come per una pagina letta).
  Object.defineProperty(esito, 'testoIntero', { value: c.intero, enumerable: false });
  Object.defineProperty(esito, 'lettaIl', { value: new Date().toISOString(), enumerable: false });
  return esito;
}

module.exports = { leggiCommenti, componi, TETTO_TESTO, _dip: dip, _cache: cache };
