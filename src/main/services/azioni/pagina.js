// Le azioni di Filo dentro una pagina aperta (#575, #1656): guarda (anche scorrendo o aspettando), clicca, scrivi, anche
// in una scheda dietro. Il motore è src/main/services/motorePagina.js; costo e conferme dal registro (actionLevels.js), i giudizi sui
// clic dalle regole fisse di src/shared/agirePagina.js. Qui non si decide se un clic compra: lo si legge.

'use strict';

const Motore = require('../motorePagina');
const PageRead = require('../pageRead');
const Schede = require('../schedeAperte');
const Storage = globalThis.SN_STORAGE;
const { winOf, targetWebTab, schedeLeggibili, schedaDelWc } = require('../handlersComuni');
const { schedaPerNumero } = require('../osservazioniPerModello');
const { bersagliMostrati } = require('../porteUscita');

const R = () => globalThis.SN_AGIRE_PAGINA;
// I venditori da cui l'utente ha già comprato con Filo: lo scontrino lo dice. Un tetto largo, i più vecchi escono.
const MAX_VENDITORI = 1000;

function riferimento(action) {
  const n = Number(action && (action.elemento ?? action.rif ?? action.riferimento));
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Nelle righe della chat; il riquadro e il guardiano la scritta la hanno intera.
const inBreve = (s) => (s.length > 80 ? `${s.slice(0, 79)}…` : s);

// La scheda su cui agire: per numero di TAB APERTE, per indirizzo (anche quello da cui è partita), o la web davanti.
async function schedaPerAgire(action, { sender, schedeViste }) {
  if (!(await Schede.abilitata())) return { errore: `${Schede.SPENTA}: se l'utente vuole, riaccendila con impostazioni(imposta) leggere_schede true` };
  const tm = winOf(sender)?._filoTabs;
  let tab = null;
  let gestore = tm;
  if (action.scheda != null) {
    if (!tm) return { errore: 'nessuna finestra con schede' };
    const b = await schedaPerNumero(tm, action, schedeViste);
    if (!b) return { errore: 'numero di scheda non valido' };
    if (b.errore) return { errore: b.errore };
    tab = b.tab;
  } else if (globalThis.SN_ACTION_LEVELS.indirizzoDi(action)) {
    const s = PageRead.trovaScheda(globalThis.SN_ACTION_LEVELS.indirizzoDi(action), schedeLeggibili(sender));
    const x = s && schedaDelWc(s.wc);
    if (!x) return { errore: 'nessuna scheda aperta su quell\'indirizzo: aprila con scheda(apri), anche con background: true', perche: 'quella pagina non è più aperta' };
    tab = x.tab;
    gestore = x.tm;
  } else {
    const t = targetWebTab(sender);
    tab = t.tab;
    gestore = t.tm;
  }
  const wc = tab && tab.view && tab.view.webContents;
  if (!wc || wc.isDestroyed()) return { errore: 'nessuna pagina web aperta su cui agire' };
  let url = '';
  try { url = wc.getURL(); } catch (_) {}
  if (!/^https?:/i.test(url)) return { errore: 'Filo agisce solo nelle pagine web (http o https)' };
  if (Schede.vietata(url)) return { errore: Schede.VIETATA };
  return { tab, tm: gestore, wc, url };
}

async function impostazioniAcquisti() {
  let s = {};
  try { s = (await Storage.getSettings()).acquistiPagina || {}; } catch (_) {}
  return { tetto: Number(s.tettoPerAcquisto) > 0 ? Number(s.tettoPerAcquisto) : 0, venditori: Array.isArray(s.venditori) ? s.venditori : [] };
}

async function ricordaVenditore(sito) {
  if (!sito) return;
  try {
    const { venditori } = await impostazioniAcquisti();
    if (venditori.includes(sito)) return;
    await Storage.updateSettings({ acquistiPagina: { venditori: [...venditori, sito].slice(-MAX_VENDITORI) } });
  } catch (_) {}
}

// Prima del cancello dei livelli (fase `prepara` di tabellaAzioni.js): quanto costa il clic lo leggono le regole fisse
// sulla pagina, mai il modello; `_bersaglio` e `_scontrino` li scrive solo questo punto. Un campo di credenziali si
// ferma qui e mostra la scheda; un acquisto oltre il tetto pure. → esito o null.
async function preparaNellaPagina(action, { type, sender, schedeViste, confirmed = false, perEsecuzione = {} } = {}) {
  // Il sì vale per ciò che la SUA domanda ha mostrato: viaggia con lei (`_visto`), così una domanda più recente sullo
  // stesso pulsante non la cambia, e non scade.
  const visto = confirmed ? (bersagliMostrati(sender, action) || {}).clic || null : null;
  perEsecuzione.visto = visto;
  if (!confirmed) delete action._visto;
  delete action._bersaglio;
  delete action._scontrino;
  if (type !== 'CLICCA' && type !== 'SCRIVI_NELLA_PAGINA') return null;
  const rif = riferimento(action);
  if (!rif) return null;
  const s = await schedaPerAgire(action, { sender, schedeViste });
  if (s.errore) return null;
  const r = await Motore.tratti(s.wc, rif);
  if (!r || !r.ok) return null;
  const A = R();
  const sito = A.sitoDi(s.url);
  // Intera com'è letta: l'accorcia chi la mostra, e l'hover la ridà tutta.
  const etichetta = String((r.tratti && r.tratti.testo) || '');
  // Quello che il guardiano deve sapere per dire quanto è grave.
  perEsecuzione.tratti = r.tratti;
  const incerto = (g) => (A.gravitaIncerta(g) ? {
    incerto: true, minimo: A.gravitaMinima(r.tratti, g), link: g.perche === A.LINK_GRAVE, modulo: !!r.tratti.modulo, ricerca: A.moduloDiRicerca(r.tratti.modulo), prezzi: r.tratti.prezzi || [],
    carta: A.chiedePagamento(r.tratti), cartaSalvata: !!r.tratti.cartaSalvata, chiedeAccesso: String(r.tratti.chiedeAccesso || ''), scritti: A.inSospeso(r.tratti).map((c) => String(c.nome || '').slice(0, 80)),
  } : {});
  // Se il pulsante è un altro lo ferma e lo racconta l'esecuzione: rifare la domanda qui proporrebbe un'azione che
  // nessuno ha chiesto.
  const confronta = (b) => {
    const impronta = A.impronta(r.tratti, b);
    if (visto && (b.costo > visto.costo || !A.stessaImpronta(visto.impronta, impronta))) perEsecuzione.siConfronta = true;
    if (confirmed) return;
    action._visto = { genere: b.genere, costo: b.costo, importo: action._scontrino ? action._scontrino.importo : null, destinatari: b.destinatari || null, etichetta: inBreve(etichetta), impronta };
    perEsecuzione.visto = action._visto;
  };
  if (type === 'SCRIVI_NELLA_PAGINA') {
    if (r.credenziale) {
      try { s.tm.activate(s.tab.id); } catch (_) {}
      return { executed: false, kept: true, output: { paginaAgita: true, credenziale: true, etichetta: inBreve(etichetta), sito, mostrata: true } };
    }
    // Una scelta che il sito manda appena cambia è un invio: chiede come il pulsante che invia.
    // Una casella fuori da un modulo Filo non sa cosa accende: chiede anche lei.
    const invia = A.sceltaCheInvia(r.tratti);
    action._bersaglio = invia ? { genere: invia.genere, costo: invia.costo, etichetta, sito, scelta: true, ...(invia.verbo ? { verbo: invia.verbo } : {}), ...incerto(invia) }
      : { genere: 'scrivi', costo: 0, etichetta, sito };
    if (visto && visto.paga) {
      const fermo = await conScontrino(action, r.tratti);
      if (fermo) return fermo;
    }
    confronta(action._bersaglio);
    return null;
  }
  const g = r.giudizio || { genere: 'naviga', costo: 0 };
  action._bersaglio = {
    genere: g.genere, costo: g.costo, etichetta, sito, ...(g.verbo ? { verbo: g.verbo } : {}), ...(g.perche === 'consenso' ? { consenso: true } : {}), ...incerto(g),
  };
  if (g.genere === 'invio' && r.tratti.destinatari) action._bersaglio.destinatari = r.tratti.destinatari;
  if (g.genere === 'acquisto' || (visto && visto.paga)) {
    const fermo = await conScontrino(action, r.tratti);
    if (fermo) return fermo;
  }
  confronta(action._bersaglio);
  return null;
}

// Lo scontrino nell'azione, e il tetto di spesa. → l'esito che la ferma, o null.
async function conScontrino(action, tratti) {
  const imp = await impostazioniAcquisti();
  const sc = R().scontrino(tratti, { venditori: imp.venditori });
  action._scontrino = sc;
  const fermo = R().fermoDalTetto(sc, imp.tetto);
  if (!fermo) return null;
  const perche = { valuta: 'il prezzo non è in euro, e hai messo un tetto di spesa', importo: 'non trovo il prezzo, e hai messo un tetto di spesa' }[fermo] || `supera il tuo tetto di ${imp.tetto} €`;
  return { executed: false, kept: true, output: { paginaAgita: true, oltreTetto: true, motivo: fermo, tetto: imp.tetto, scontrino: sc, perche } };
}

// Un clic che il codice non riconosce e che il guardiano dice che paga (#4502) vale come un acquisto: scontrino, tetto, e
// l'importo che non deve cambiare dopo il sì.
async function pagaSecondoIlGuardiano(action, { perEsecuzione = {} } = {}) {
  if (!perEsecuzione.tratti) return null;
  const fermo = await conScontrino(action, perEsecuzione.tratti);
  if (!fermo && action._visto) Object.assign(action._visto, { paga: true, importo: action._scontrino.importo });
  return fermo;
}

// Un gesto libero e mai domandato non ha niente da confrontare: una pagina viva può cambiare fra la lettura e il clic.
const improntaDaTenere = (visto, ctx) => (visto && (ctx.confirmed || visto.costo > 0) ? visto.impronta : null);
// Il sì vale per il pulsante e la pagina mostrati (#3783): se adesso c'è altro si dice cosa c'era e cosa c'è. Le scritte sono
// del sito: in `errore`, che il modello legge come voce di Filo, non entrano; per lui stanno in `etichetta` e `indirizzo`,
// per l'utente nei riquadri di `perche`.
function cambiata(visto, r, verbo, url) {
  const era = visto && visto.impronta;
  const ora = r.adesso;
  const nome = (x) => globalThis.SN_ESITO.fra(globalThis.SN_LIVELLI_COMUNI.breve(x)) || 'un pulsante senza scritta';
  const esito = (detto, pezzi, delSito = {}) => errore(`la pagina è cambiata: ${detto}. ${verbo}: rileggila con scheda(guarda) e, se serve ancora, richiedi`,
    { cambiata: true, perche: ['pagina cambiata: ', ...pezzi], ...delSito });
  if (!era || !ora) return esito('adesso quel comando chiede un\'altra conferma', ['adesso quel comando chiede un\'altra conferma']);
  const delSito = { etichetta: ora.etichetta, url };
  if (era.scritta !== ora.scritta) return esito('la scritta di quel comando non è più la stessa', ['c\'era ', nome(visto.etichetta), ', adesso c\'è ', nome(ora.etichetta)], delSito);
  if (era.indirizzo !== ora.indirizzo) {
    return esito('quel comando adesso sta in un\'altra pagina',
      [nome(visto.etichetta), ' era su ', { citazione: era.indirizzo, nuda: true }, ', adesso è su ', { citazione: ora.indirizzo, nuda: true }], { ...delSito, indirizzo: ora.indirizzo });
  }
  return esito('quel comando adesso fa un\'altra cosa', [nome(visto.etichetta), ' adesso fa un\'altra cosa'], delSito);
}
const cifra = (n) => globalThis.SN_NUMERI.cifra(n, 2);

const sitoDi = (url) => globalThis.SN_CONTESTO_AZIONI.hostDi(url);
// Prima della porta delle uscite, che gira prima di `prepara`: il sito del campo, per sapere se il testo ci torna.
async function sitoDelCampo(action, ctx) {
  delete action._hostArrivo;
  const s = await schedaPerAgire(action, ctx);
  if (!s.errore) action._hostArrivo = sitoDi(s.url);
}

const errore = (testo, extra = {}) => ({ executed: false, kept: true, output: { paginaAgita: true, errore: testo, ...extra } });
// Il sì a un pagamento vale per l'importo mostrato. → l'esito che lo ferma, o null.
function importoCambiato(action, visto) {
  const ora = action._scontrino;
  if (!visto || !ora || !(visto.genere === 'acquisto' || visto.paga) || ora.importo === visto.importo) return null;
  return errore('l\'importo è cambiato dopo la tua conferma: non l\'ho fatto. Rileggi la pagina e richiedi',
    { cambiata: true, perche: `importo cambiato: era ${cifra(visto.importo)}, adesso è ${cifra(ora.importo)}` });
}
const senzaScheda =(s) => errore(s.errore, s.perche ? { perche: s.perche } : {});
const DETTI = {
  rif: 'quel numero non indica più niente: la pagina è cambiata o il numero è sbagliato. Rileggila con scheda(guarda)',
  tempo: 'la pagina non ha risposto in tempo',
  pagina: 'la pagina non si lascia leggere',
  scheda: 'la scheda non c\'è più',
  non_campo: 'quell\'elemento non è un campo in cui scrivere',
  voce: 'la tendina non ha quella voce',
  media: 'il video non è partito',
};
// Le voci di una tendina le scrive il sito: l'esito dice quale, come una lettura.
const fallito = (r, url = '') => {
  const detto = DETTI[r && r.errore];
  const perche = r && r.errore === 'rif' ? 'quel punto della pagina non c\'è più' : detto;
  return errore(detto || 'non riuscito', { ...(perche ? { perche } : {}), ...(r && r.voci ? { voci: r.voci, url } : {}) });
};

const VERSI = Object.freeze({ giu: 'giu', 'giù': 'giu', su: 'su', inizio: 'inizio', fine: 'fine' });

// Guardare comprende scorrere (`verso`, o fino all'elemento) e aspettare che compaia un testo (`cerca`): tutte letture.
async function azioneGuarda(action, ctx) {
  const s = await schedaPerAgire(action, ctx);
  if (s.errore) return errore(s.errore);
  try { require('../segretiLetti').primaDiLeggere(s.wc); } catch (_) {}
  const cerca = String(action.cerca ?? '').trim();
  const verso = VERSI[String(action.verso ?? '').trim().toLowerCase()] || '';
  let r;
  if (cerca) r = await Motore.aspetta(s.wc, { cerca, ms: Motore.ATTESA_MAX_MS });
  else if (verso || riferimento(action)) r = await Motore.scorri(s.wc, { verso: verso || 'giu', rif: verso ? null : riferimento(action) });
  else r = await Motore.leggi(s.wc, { da: Number(action.da) || 0 });
  if (!r.ok) return fallito(r);
  return { executed: true, kept: true, output: { paginaAgita: true, ...r } };
}

async function azioneClicca(action, ctx) {
  const rif = riferimento(action);
  if (!rif) return errore('manca il numero dell\'elemento: lo dà scheda(guarda)');
  const s = await schedaPerAgire(action, ctx);
  if (s.errore) return senzaScheda(s);
  const b = action._bersaglio || null;
  let costoMax = b && Number.isInteger(b.costo) ? b.costo : 0;
  const visto = ctx.visto || null;
  // Al sì vale quello che la domanda ha mostrato: un clic che adesso costa di più, o un importo cambiato, non parte.
  if (ctx.confirmed) {
    costoMax = visto ? visto.costo : 0;
    if (importoCambiato(action, visto)) return importoCambiato(action, visto);
    if (visto && !globalThis.SN_DESTINATARI.uguali(visto.destinatari, b && b.destinatari)) {
      return errore('i destinatari sono cambiati dopo la tua conferma: non ho inviato. Rileggi la pagina e richiedi',
        { cambiata: true, perche: 'i destinatari sono cambiati dopo il tuo sì' });
    }
  }
  try { require('../segretiLetti').primaDiLeggere(s.wc); } catch (_) {}
  const r = await Motore.clicca(s.wc, rif, { costoMax, visto: improntaDaTenere(visto, ctx) });
  if (r.cambiata) return cambiata(visto, r, 'Non ho cliccato', s.url);
  if (!r.ok) return fallito(r);
  if (b && ((r.giudizio && r.giudizio.genere === 'acquisto') || (visto && visto.paga))) await ricordaVenditore(b.sito);
  return { executed: true, kept: true, output: { paginaAgita: true, ...r, cliccato: b ? inBreve(b.etichetta) : '', genere: r.giudizio ? r.giudizio.genere : '' } };
}

async function azioneScrivi(action, ctx) {
  const rif = riferimento(action);
  if (!rif) return errore('manca il numero del campo: lo dà scheda(guarda)');
  const s = await schedaPerAgire(action, ctx);
  if (s.errore) return senzaScheda(s);
  // La porta ha giudicato il testo per quel sito: se intanto la scheda è altrove, lì non si scrive.
  if (action._hostArrivo && action._hostArrivo !== sitoDi(s.url)) return errore('la scheda è passata a un altro sito: rileggila con scheda(guarda) e riprova', { cambiata: true, perche: 'la scheda è passata a un altro sito' });
  const b = action._bersaglio || null;
  let costoMax = b && Number.isInteger(b.costo) ? b.costo : 0;
  // Al sì vale quello che la domanda ha mostrato, come per il clic.
  const visto = ctx.visto || null;
  if (ctx.confirmed) costoMax = visto ? visto.costo : 0;
  if (ctx.confirmed && importoCambiato(action, visto)) return importoCambiato(action, visto);
  const r = await Motore.scrivi(s.wc, rif, String(action.testo ?? ''), { costoMax, visto: improntaDaTenere(visto, ctx) });
  if (r.cambiata) return cambiata(visto, r, 'Non ho scritto', s.url);
  if (r.credenziale) {
    try { s.tm.activate(s.tab.id); } catch (_) {}
    return { executed: false, kept: true, output: { paginaAgita: true, credenziale: true, etichetta: r.etichetta || '', mostrata: true } };
  }
  if (!r.ok) return fallito(r, s.url);
  return { executed: true, kept: true, output: { paginaAgita: true, scritto: true, valore: r.valore, url: s.url } };
}

const PREPARA = {
  CLICCA: preparaNellaPagina,
  SCRIVI_NELLA_PAGINA: preparaNellaPagina,
};

module.exports = {
  sePaga: { CLICCA: pagaSecondoIlGuardiano, SCRIVI_NELLA_PAGINA: pagaSecondoIlGuardiano },
  ELEMENTI_PAGINA: azioneGuarda,
  CLICCA: azioneClicca,
  SCRIVI_NELLA_PAGINA: azioneScrivi,
  primaDellUscita: { SCRIVI_NELLA_PAGINA: sitoDelCampo },
  prepara: PREPARA,
};
