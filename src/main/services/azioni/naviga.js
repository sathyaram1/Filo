// Le azioni di Filo sulle schede e sulle pagine (aprire, cercare, riaprire, zoom, stile, audio).
// Nata da handlers.js: esporta la tabella tipo -> funzione che eseguiAzioneFilo consulta dopo il preambolo.

const PageRead = require('../pageRead');
const { daFilo, origineDi, paginaNonDiFilo } = require('../handlers/origine');
const SempreAperte = require('../sempreAperte');
const ChiudiSchede = require('../chiudiSchede');
const FiloMem = globalThis.SN_FILO_MEMORY;
const SavedPages = globalThis.SN_SAVED_PAGES;
const { ricercaNelSito, bersagliMostrati } = require('../porteUscita');
const { winOf, targetWebTab, nomeDellaScheda, schedeLeggibili, schedaDiFile } = require('../handlersComuni');
const { chiediAllaPagina } = require('../domandaAllaPagina');
const { scaricaPerLaChat, nonPremuto } = require('../scaricaPerLaChat');
const Motore = require('../motorePagina');
const { getEffectiveSettings } = require('../impostazioniEffettive');
const { contaZoomDallaChat, contaPaginaDallaChat, dallaChat } = require('../autonomiaFonti');
const {
  schedeChiusePerChat, voceChiusa, schedeNumerate, schedaPerNumero, schedaDaMostrare, schedaDaBloccare, bersaglioPausa, bersaglioAudio, salvatePerChat,
  apriPaginaSalvata, leggiPaginaDa, contoRestano,
} = require('../osservazioniPerModello');

async function azioneNaviga(action, { sender, assistente, parole, schedeViste }) {
  // #162 — Filo apre il link DIRETTAMENTE in una nuova scheda, invece di
  // limitarsi a mostrare un bottone che l'utente deve cliccare. La chat di
  // Filo vive nella dashboard (scheda interna): apriamo nel TabManager
  // della finestra, attivando la nuova scheda (l'utente ha chiesto di
  // aprire → vuole arrivarci) — a meno che l'azione chieda il SECONDO
  // PIANO (#376, vedi sotto). La bolla conserva comunque un riferimento
  // cliccabile per riaprirlo (kept:true).
  const scritto = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  if (!scritto) return { executed: false, kept: false };
  const U = globalThis.SN_URL_NAV;
  // Un file del computer passa solo col giudizio scritto prima del gate (preparaNaviga, #1905): lì si apre com'è sul disco.
  const file = U.fileDiQuestoComputer(scritto);
  let url;
  if (file) {
    if (typeof action._fileDelComputer !== 'string' || !action._fileDelComputer) return { executed: false, kept: true, output: { blocked: 'file', motivo: 'non_giudicato' } };
    if (action._fileCodice === true) {
      const r = await require('../fileCodice').apriInSchede([action._fileDelComputer], winOf(sender), { avvisa: false });
      if (r.aperti.length) return { executed: true, kept: true, output: { opened: true, vistaCodice: true, file: action._fileDelComputer } };
      const e = r.errori[0] || {};
      return { executed: false, kept: true, output: { blocked: 'file', motivo: e.motivo || 'tipo', percorso: action._fileDelComputer, avviso: e.frase || '' } };
    }
    url = require('../fileDelComputer').indirizzoDi(action._fileDelComputer);
  } else {
    // Si apre quello che diventa caricandolo, come dalla barra («localhost:3000» è una pagina), e mai una ricerca data per
    // pagina aperta: un percorso di cui Filo non sa la cartella (relativo, un nome di file) lo si dice al modello (#1318).
    url = U.indirizzoChiesto(scritto);
    if (!url) {
      const percorso = U.percorsoChiesto(scritto);
      if (percorso) return { executed: false, kept: true, output: { blocked: 'file', motivo: 'incompleto', percorso } };
      return { executed: false, kept: true, output: { blocked: 'indirizzo', avviso: require('../indirizzoFermato').avvisoNonIndirizzo(scritto) } };
    }
    let proto = '';
    try { proto = new URL(url).protocol.toLowerCase(); } catch (_) { /* lo dice openTab */ }
    // Posta, telefono e SMS vanno al loro programma come cliccati su una pagina: la porta delle uscite l'hanno già passata.
    if (['mailto:', 'tel:', 'sms:'].includes(proto)) {
      const tm = winOf(sender)?._filoTabs;
      if (!tm || typeof tm.apriDaCollegamento !== 'function') return { executed: false, kept: false };
      const consegnato = tm.apriDaCollegamento(url) === true;
      return { executed: consegnato, kept: consegnato, output: { esterno: proto, indirizzo: url } };
    }
    // SICUREZZA: oltre al file giudicato qui sopra, l'agente non apre schemi non-web. Una pagina ostile può iniettare
    // istruzioni nel modello per fargli aprire un file://attacker (hash NTLM su Windows) o data:/javascript:, e NAVIGA
    // non chiede conferma: il filtro è qui.
    if (proto && !['http:', 'https:', 'filo:'].includes(proto)) {
      const avviso = require('../indirizzoFermato').avvisoIndirizzoFermato(url);
      return { executed: false, kept: true, output: { blocked: 'scheme', ...(avviso ? { avviso: avviso.testo } : {}) } };
    }
  }
  // Apertura in SECONDO PIANO quando ciò che Filo apre non va guardato adesso: la scheda
  // nasce senza rubare il primo piano. Il flag accetta anche «true» stringa, dai più piccoli.
  const truthy = (v) => v === true || v === 1 || /^(true|1|si|sì|yes)$/i.test(String(v ?? ''));
  const background = truthy(action.background ?? action.secondoPiano
    ?? action.secondo_piano ?? action.sfondo ?? action.inBackground);
  let opened = false;
  let tabId = null;
  let numero = 0;
  try {
    const win = winOf(sender);
    const tm = win && win._filoTabs;
    if (tm && typeof tm.openTab === 'function') {
      // Per il giudizio sui siti chiedere a parole vale un clic (la pagina di ringraziamento scarica per richiesta), e
      // l'assistente di una pagina apre un indirizzo che quella pagina gli ha messo davanti: arriva da quel sito.
      // Vale anche il clic vero sull'interfaccia di Filo sopra la pagina (il tasto destro «Apri in nuova tab»).
      const chiesto = !!String(parole || '').trim() || require('../permessiPagine').gestoDellUtente(sender && sender.wc);
      let daPagina = '';
      try { daPagina = assistente && sender && sender.wc ? String(sender.wc.getURL() || '') : ''; } catch (_) {}
      const origine = paginaNonDiFilo(daPagina) ? { tipo: 'link', da: daPagina, gesto: chiesto } : { tipo: 'filo', gesto: chiesto };
      contaPaginaDallaChat(url, win);
      tabId = tm.openTab(url, { activate: !background, origine, fileDelComputer: !!file });
      // Gli schemi non web sono esclusi qui sopra: una scheda che non
      // nasce è la lista dei siti bloccati (#590), e la chat lo deve dire.
      // L'assistente sulla pagina può poi chiedere «Apri comunque» solo per quello che gli è stato fermato.
      const fermata = (host, reason, target) => {
        if (assistente && sender && sender.wc && typeof tm.ricordaApribile === 'function') tm.ricordaApribile(sender.wc, target);
        return { executed: false, kept: true, output: { blocked: 'site', host: host || '', reason: reason || '', url: target } };
      };
      if (!tabId) {
        let d = null;
        try { d = require('../siteBlock').shouldBlockNavigation(url); } catch (_) {}
        return fermata(d && d.host, d && d.reason, url);
      }
      // Un blocco che la pagina provoca dopo l'attesa qui sotto arriva lo stesso a chi l'ha chiesta:
      // la chat della home o l'assistente sulla pagina.
      const seguibile = assistente || daFilo(origineDi(sender), sender);
      if (sender && sender.wc && seguibile && action._callId && typeof tm.seguiApertura === 'function') {
        tm.seguiApertura(tabId, { wc: sender.wc, verso: sender.strato || sender.wc, callId: action._callId, assistente });
      }
      // Prima dell'attesa qui sotto: un rinvio della pagina arriva durante, e la rilettura deve conoscerlo (#553).
      const t = (tm.tabs || []).find((x) => x && x.id === tabId);
      if (t && t.view) PageRead.ricordaApertura(t.view.webContents, url);
      // La scheda nata può fermarla dopo un rimbalzo verso la lista (un link accorciato, un rinvio della pagina).
      const esito = typeof tm.esitoApertura === 'function' ? await tm.esitoApertura(tabId) : null;
      if (esito && esito.bloccata) return fermata(esito.bloccata.host, esito.bloccata.reason, esito.bloccata.target);
      opened = true;
      numero = numeraNelTurno(schedeViste, tabId);
      // Una scheda chiusa che la chat riapre col suo indirizzo è riaperta come dalla home (#1467, #1476).
      if (typeof tm.tornataPerIndirizzo === 'function') tm.tornataPerIndirizzo(url, tabId);
    }
  } catch (e) {
    console.warn('[Filo] apertura link fallita', e?.message || e);
  }
  // In secondo piano l'apertura è quasi invisibile: al client va l'id della scheda, così il
  // chip in chat ci porta invece di aprirne una seconda.
  // Un file dal nome quasi giusto: il modello deve sapere che ne ha aperto un altro, e dirlo (#1905.2).
  const quasi = opened && file && action._fileRichiesto ? { richiesto: action._fileRichiesto, file: action._fileDelComputer } : null;
  const output = (opened && (background || quasi)) ? { ...(background ? { background: true, tabId, ...(numero ? { scheda: numero } : {}) } : {}), ...quasi } : null;
  return { executed: opened, kept: true, opened, background, ...(output ? { output } : {}) };
}

// #3076 — i numeri delle schede valgono per tutto il turno (la foto del suo inizio): una scheda aperta nel turno prende
// il numero dopo l'ultimo, così le azioni che seguono (web(leggi) con `scheda`) la trovano. → il numero, o 0.
function numeraNelTurno(schedeViste, tabId) {
  if (!Array.isArray(schedeViste) || tabId == null) return 0;
  if (!schedeViste.includes(tabId)) schedeViste.push(tabId);
  return schedeViste.indexOf(tabId) + 1;
}

async function azioneCercaWeb(action) {
  // La ricerca web si esegue DAVVERO qui e i risultati tornano come `output`, che il client
  // re-immette nel contesto: così l'agente risponde con link reali (#368).
  const query = String(action.query ?? action.q ?? action.testo ?? action.text ?? '').trim();
  if (!query) return { executed: false, kept: true };
  const WS = globalThis.SN_WEB_SEARCH;
  if (!WS || typeof WS.search !== 'function') {
    return { executed: false, kept: true, output: { search: query, results: [], error: 'ricerca non disponibile' } };
  }
  try {
    const settings = await getEffectiveSettings();
    const tavilyKey = settings.apiKeys?.tavily || '';
    const r = await WS.search({ query, tavilyKey, maxResults: 5, da: 'chat' });
    const results = Array.isArray(r?.results) ? r.results : [];
    return { executed: results.length > 0, kept: true, output: { search: query, results, provider: r?.provider || '', reason: r?.reason || '' } };
  } catch (e) {
    return { executed: false, kept: true, output: { search: query, results: [], error: e?.message || String(e) } };
  }
}

// I modelli piccoli a volte mandano "true" come stringa.
const siVero = (v) => v === true || /^(true|1|si|sì|yes)$/i.test(String(v ?? ''));

async function azioneCercaSalvate(action) {
  const cercato = String(action.cerca ?? action.query ?? action.testo ?? '').trim();
  try {
    return { executed: true, kept: true, output: await salvatePerChat(cercato, { tolte: siVero(action.tolte) }) };
  } catch (e) {
    return { executed: false, kept: true, output: { cercato, pagine: [], errore: e?.message || String(e) } };
  }
}

// #845.1 — togliere a parole fa quello di «Rimuovi» nella lista: la voce va fra le tolte di recente, da dove la
// rimette `rimetti` (anche l'«Annulla» della riga in chat). L'id è quello dell'elenco, mai un indirizzo del modello.
async function azioneTogliSalvata(action) {
  const SavedPages = globalThis.SN_SAVED_PAGES;
  const id = String(action.id ?? '').trim();
  if (siVero(action.rimetti)) {
    const voce = (await SavedPages.listaTolte()).find((p) => p.id === id) || (await SavedPages.list()).find((p) => p.id === id);
    if (!voce) return { executed: false, kept: true, output: { rimessa: false, trovata: false } };
    const r = await SavedPages.rimetti(id);
    const fatta = !!r.entry || !!r.gia;
    return { executed: fatta, kept: true, output: { rimessa: fatta, ...(r.gia ? { gia: true } : {}), id, titolo: voce.title || '', url: voce.url } };
  }
  const voce = (await SavedPages.list()).find((p) => p.id === id);
  if (!voce) return { executed: false, kept: true, output: { tolta: false, trovata: false } };
  await SavedPages.remove(id);
  return { executed: true, kept: true, output: { tolta: true, id, titolo: voce.title || '', url: voce.url } };
}

async function azioneSchedeChiuse(action) {
  const r = await schedeChiusePerChat(action);
  if (r.errore) return { executed: false, kept: true, output: { error: r.errore } };
  return { executed: true, kept: true, output: r };
}

async function azioneRiapriScheda(action, { sender }) {
  const tm = winOf(sender)?._filoTabs;
  if (!tm) return { executed: false, kept: true, output: { riaperta: false, error: 'nessuna finestra con schede' } };
  if (!String(action.id ?? '').trim()) return riapriUltima(tm);
  const v = await voceChiusa(action.id);
  if (!v.voce) return { executed: false, kept: true, output: { riaperta: false, trovata: false } };
  const base = { titolo: v.perModello.titolo, url: v.perModello.url, chiusa: v.perModello.chiusa };
  // Un indirizzo tagliato alla misura (#1525) porterebbe altrove: resta il riassunto, come per una pagina sparita.
  if (v.voce.urlTagliato) return { executed: false, kept: true, output: { ...base, riaperta: false, tagliato: true, riassunto: v.perModello.riassunto } };
  const aperta = tm.apertaCon(v.voce.url);
  if (aperta) { tm.activate(aperta.id); return { executed: true, kept: true, output: { ...base, riaperta: true, giaAperta: true } }; }
  // Dietro finché non si sa se la pagina c'è: se non c'è più, l'utente resta in chat, dove vede il riassunto.
  const id = await tm.riapriDallArchivio(v.voce, { activate: false });
  if (!id) return { executed: false, kept: true, output: { ...base, riaperta: false } };
  const esito = await tm.esitoRiapertura(id, { tetto: 8_000 });
  if (esito === 'sparita') return { executed: true, kept: true, output: { ...base, riaperta: true, nonRaggiungibile: true, riassunto: v.perModello.riassunto } };
  tm.activate(id);
  return { executed: true, kept: true, output: { ...base, riaperta: true } };
}

async function azioneRiprendiAudio(action, { sender, schedeViste }) {
  const tm = winOf(sender)?._filoTabs;
  if (!tm) return { executed: false, kept: true, output: { error: 'nessuna finestra con schede' } };
  const b = await bersaglioAudio(tm, action, schedeViste);
  const nome = await nomeDellaScheda();
  if (b.errore) return { executed: false, kept: true, output: { error: b.errore } };
  if (b.giaSuona) return { executed: false, kept: true, output: { giaSuona: true, titolo: nome(b.giaSuona) } };
  if (b.nessuna) return { executed: false, kept: true, output: { nessuna: true } };
  const id = b.tab ? b.tab.id : await tm.riapriCheSuonava(b.chiusa);
  if (!id) return { executed: false, kept: true, output: { nessuna: true } };
  const esito = await tm.riprendiAudio(id);
  // Il nome si legge a musica ripartita: una scheda appena riaperta porta ancora l'indirizzo al posto del titolo (#2797).
  const titolo = nome(b.tab ? tm.tabs.find((t) => t.id === id) || b.tab : { url: b.chiusa.url, title: b.chiusa.titolo });
  if (action.vai === true) tm.activate(id);
  const numero = tm.tabs.findIndex((t) => t.id === id) + 1;
  return {
    executed: true, kept: true,
    output: {
      titolo, riaperta: !b.tab, ...(numero > 0 ? { numero } : {}), ...(action.vai === true ? { davanti: true } : {}),
      ...(esito !== 'suona' ? { nonPartita: true, perche: esito } : {}),
    },
  };
}

async function azionePausaAudio(action, { sender, schedeViste }) {
  const tm = winOf(sender)?._filoTabs;
  if (!tm) return { executed: false, kept: true, output: { error: 'nessuna finestra con schede' } };
  const b = await bersaglioPausa(tm, action, schedeViste);
  if (b.errore) return { executed: false, kept: true, output: { error: b.errore } };
  const nome = await nomeDellaScheda();
  const fermate = [];
  for (const tab of b.tabs) if (await tm.pausaAudio(tab.id)) fermate.push(nome(tab));
  if (!fermate.length) return { executed: false, kept: true, output: { nessuna: true } };
  return { executed: true, kept: true, output: { titolo: fermate.join(', '), fermate: fermate.length } };
}

async function azioneMostraScheda(action, { sender, schedeViste }) {
  const tm = winOf(sender)?._filoTabs;
  if (!tm) return { executed: false, kept: true, output: { error: 'nessuna finestra con schede' } };
  const b = await schedaDaMostrare(tm, action, schedeViste, sender);
  if (!b) return { executed: false, kept: true, output: { error: 'manca il numero della scheda, o il verso (dopo o prima)' } };
  if (b.errore) return { executed: false, kept: true, output: { error: b.errore } };
  // Trovata per indirizzo può stare in un'altra finestra: si porta davanti quella.
  (b.tm || tm).activate(b.tab.id);
  if (b.tm && b.tm !== tm && b.win && !b.win.isDestroyed()) { try { b.win.show(); b.win.focus(); } catch (_) {} }
  return { executed: true, kept: true, output: { titolo: (await nomeDellaScheda())(b.tab) } };
}

// «Riapri l'ultima scheda chiusa» (#2371): la stessa pila di Ctrl+Shift+T, in un passo. Quale sia l'ultima, e che ce ne
// sia una, lo ha già visto preparaRiapriScheda con la stessa scelta di `riapriChiuse`.
async function riapriUltima(tm) {
  // Chiuse insieme con un gesto solo tornano insieme (#2376): `insieme` dice quante, la davanti è nel titolo.
  const { id, ids } = await tm.riapriChiuse();
  const tab = id ? tm.tabs.find((t) => t.id === id) : null;
  if (!tab) return { executed: false, kept: true, output: { riaperta: false } };
  const insieme = ids.length > 1 ? { insieme: ids.length } : {};
  return { executed: true, kept: true, output: { riaperta: true, ultima: true, titolo: (await nomeDellaScheda())(tab), url: tab.url || '', ...insieme } };
}

// La scheda che «salva per dopo» salva e chiude, scelta una volta sola (#2371.1): quella col numero, o la web davanti;
// `mostrata` è quella che il popup ha nominato. { tab } o { errore }.
async function schedaDaSalvare(action, { sender, schedeViste, mostrata = null }) {
  const tm = winOf(sender)?._filoTabs;
  if (!tm) return { errore: 'nessuna finestra con schede' };
  let tab = null;
  if (mostrata != null) {
    tab = tm.tabs.find((t) => t.id === mostrata);
    if (!tab) return { errore: 'la scheda da salvare intanto è stata chiusa' };
  } else if (action.scheda != null) {
    const b = await schedaPerNumero(tm, action, schedeViste);
    if (!b || b.errore) return { errore: (b && b.errore) || 'numero di scheda non valido' };
    tab = b.tab;
  } else tab = targetWebTab(sender).tab;
  const perche = tab ? require('../../shortcuts').nonSalvabile(tab) : 'interna';
  if (!perche) return { tab };
  if (schedaDiFile(tab)) return { errore: 'è un file del computer: «salva per dopo» vale per le pagine web, il file resta dov\'è' };
  return { errore: `nessuna pagina web da salvare: ${perche === 'interna' ? 'le schermate di Filo non si salvano per dopo' : 'per dopo si salvano solo le pagine web'}` };
}

// L'àncora di solito è un punto della stessa pagina; nelle app che ci scrivono la vista («#/decks/2») è un'altra pagina.
function stessaVista(a, b) {
  const vista = (u) => (/#(!?\/.*)$/.exec(String(u || '')) || [])[1] || '';
  return vista(a) === vista(b);
}

// #426 — un file chiesto in chat scende come da un clic sul suo link: dalla scheda dello stesso sito, se c'è (porta i
// suoi accessi, come il clic dell'utente lì), se no dalla pagina della chat. L'indirizzo l'ha già giudicato handlers.js.
async function azioneScaricaFile(action, { sender }) {
  const url = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  if (!/^https?:\/\//i.test(url)) return { executed: false, kept: true, output: { avviato: false, causa: 'indirizzo' } };
  let host = '';
  try { host = new URL(url).hostname; } catch (_) {}
  const tm = winOf(sender)?._filoTabs;
  const delSito = tm && host ? tm.tabs.find((t) => {
    try { return !t.isInternal && t.view && new URL(t.url || '').hostname === host; } catch (_) { return false; }
  }) : null;
  // La scritta vera, trovata da preparaPulsante: si preme solo quella, e la pagina la rigiudica nello stesso passo.
  const pulsante = action._pulsante || '';
  if (pulsante) {
    const swc = schedaDelPulsante(url, sender);
    if (!swc) return { executed: false, kept: true, output: { avviato: false, causa: 'nessuna_scheda', url, pulsante } };
    // Una scritta che è un link si scarica dal suo indirizzo, come il clic dell'utente: premuto da qui, un link in una scheda
    // nuova non si apre e uno a un testo porterebbe la scheda via dal sito (#1829, giro 2).
    let link = '';
    let cambiata = false;
    const r = await scaricaPerLaChat(swc, null, {
      premi: async () => {
        // Il clic lo chiede l'utente in chat: vale come un gesto sull'interfaccia di Filo per lo scaricamento che ne parte,
        // e alla pagina non regala l'attivazione (tests/unit/gestoNonRegalato.test.mjs).
        try { require('../permessiPagine').gestoSulloStrato(swc); } catch (_) {}
        const p = await cercaEsportazione(swc, { voluto: pulsante, esatto: true, premi: true });
        // La pagina può aver cambiato il link dopo il giudizio della porta e la domanda: un altro sito mai visto non si contatta.
        if (p && p.link) { if (linkAltroSito(swc, p.link) === (action._link || '')) link = p.link; else cambiata = true; }
        return p;
      },
      dopo: () => cercaEsportazione(swc),
    });
    if (cambiata) return { executed: false, kept: true, output: { avviato: false, causa: 'cambiata', url, pulsante } };
    if (link) {
      const dalLink = await scaricaPerLaChat(swc, link);
      return { executed: !!dalLink.avviato, kept: true, output: { ...dalLink, url: link, pulsante } };
    }
    return { executed: !!r.avviato, kept: true, output: { ...r, url, pulsante } };
  }
  const wc = [delSito && delSito.view && delSito.view.webContents, sender && sender.wc].find((w) => w && !w.isDestroyed());
  if (!wc) return { executed: false, kept: true, output: { avviato: false, causa: 'nessuna_pagina' } };
  const r = await scaricaPerLaChat(wc, url);
  return { executed: !!r.avviato, kept: true, output: { ...r, url } };
}

// Il pulsante si preme solo nella pagina chiesta: in un'altra dello stesso sito scaricherebbe il file sbagliato (#1829,
// giro 3), e Filo crederebbe di averlo dato.
function schedaDelPulsante(url, sender) {
  const scheda = PageRead.trovaScheda(url, schedeLeggibili(sender).filter((s) => !s.file && stessaVista(url, s.url)));
  return scheda && scheda.wc && !scheda.wc.isDestroyed() ? scheda.wc : null;
}

// Le scritte tornano al modello come una lettura: ciò che l'utente ha appena immesso nella pagina si registra prima (#810.8).
async function cercaEsportazione(wc, opzioni) {
  try { require('../segretiLetti').primaDiLeggere(wc); } catch (_) {}
  return Motore.esporta(wc, opzioni);
}

// L'indirizzo di un link che porta fuori dal sito della pagina aperta, o ''. Senza poterlo dire, conta per fuori.
function linkAltroSito(wc, link) {
  if (!link) return '';
  try { return new URL(link).host === new URL(wc.getURL()).host ? '' : link; } catch (_) { return link; }
}

// Prima della domanda: quale pulsante si premerà davvero. Uno che compra, invia o accede si ferma qui e torna al modello, che
// ha il clic normale con la sua conferma. `_pulsante` e `_link` li scrive solo questo punto; `mostrati` è quello che la domanda
// ha nominato, e al sì deve essere ancora quello.
const mostrati = new Map();
const MOSTRATI_TTL_MS = 30 * 60 * 1000;
async function preparaPulsante(action, { sender = null, confirmed = false } = {}) {
  delete action._pulsante;
  delete action._link;
  const pulsante = String(action.pulsante || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!pulsante) return null;
  const url = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  const fermo = (output) => ({ executed: false, kept: true, output: { ...output, url, pulsante } });
  const wc = schedaDelPulsante(url, sender);
  if (!wc) return fermo({ avviato: false, causa: 'nessuna_scheda' });
  const r = await cercaEsportazione(wc, { voluto: pulsante });
  if (!r.trovato) return fermo(nonPremuto(r));
  const link = linkAltroSito(wc, r.link);
  const k = `${wc.id}|${pulsante}`;
  const ora = Date.now();
  for (const [c, v] of mostrati) if (ora - v.at > MOSTRATI_TTL_MS) mostrati.delete(c);
  if (!confirmed) mostrati.set(k, { testo: r.testo, link, at: ora });
  else {
    const visto = mostrati.get(k);
    mostrati.delete(k);
    // Un altro sito vuole una domanda che l'abbia nominato: senza memoria di quella (Filo riavviato) si richiede.
    if (visto ? visto.testo !== r.testo || visto.link !== link : link) return fermo({ avviato: false, causa: 'cambiata' });
  }
  action._pulsante = r.testo;
  if (link) action._link = link;
  return null;
}

// «Salvala per dopo» (#2371): la stessa strada di Alt+S, sulla scheda col numero o su quella web davanti.
async function azioneSalvaPerDopo(action, { sender, schedeViste }) {
  // Un link scritto in chat (#845.1): come «Salva link per dopo» del menu del link, senza chiudere niente. L'indirizzo
  // l'ha già completato preparaSalvaPerDopo, e giudicato la porta delle uscite.
  const url = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  if (url) {
    if (globalThis.SN_URL_NAV.nonSiSalvaPerDopo(url)) return { executed: false, kept: true, output: { error: 'si salvano per dopo solo le pagine web (http o https)' } };
    const titolo = String(action.titolo || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const voce = await globalThis.SN_SAVED_PAGES.save({ url, title: titolo || url });
    return { executed: true, kept: true, output: { salvata: true, link: true, id: voce.id, titolo: voce.title || url, url: voce.url } };
  }
  const { tab, errore } = await schedaDaSalvare(action, { sender, schedeViste, mostrata: (action._targetIds || [])[0] ?? null });
  if (errore) return { executed: false, kept: true, output: { error: errore } };
  const win = winOf(sender);
  const titolo = (await nomeDellaScheda())(tab);
  const r = await require('../../shortcuts').saveForLater(win, tab, { attendiConferma: false });
  if (!r) return { executed: false, kept: true, output: { error: 'salvataggio già in corso per questa scheda' } };
  return { executed: true, kept: true, output: { salvata: true, titolo } };
}

// «Cerca questa immagine» (#2371): la ricerca per immagine dell'Aiuto (Google Lens), su un'immagine scelta da Filo.
async function azioneCercaImmagine(action, { sender, chatId, schedeViste }) {
  const win = winOf(sender);
  const tm = win && win._filoTabs;
  if (!tm) return { executed: false, kept: true, output: { error: 'nessuna finestra con schede' } };
  let chat = chatId || '';
  try { chat = chat || require('../registroCambi').corrente()?.chat || ''; } catch (_) {}
  const im = await require('../immagineDaCercare').scegli(action, { sender, chatId: chat, schedeViste });
  if (im.errore) return { executed: false, kept: true, output: { error: im.errore } };
  const L = globalThis.SN_URL_NAV;
  let id = null;
  if (im.url) id = tm.openTab(L.indirizzoRicercaImmagine(im.url), { activate: true, origine: { tipo: 'filo', gesto: true } });
  else {
    const invio = L.invioRicercaImmagine(im.dataUrl);
    if (!invio) return { executed: false, kept: true, output: { error: 'l\'immagine non si legge' } };
    id = tm.openTab(invio.url, { activate: true, invio, origine: { tipo: 'filo', gesto: true } });
  }
  if (!id) return { executed: false, kept: true, output: { error: 'la scheda della ricerca non si è aperta' } };
  return { executed: true, kept: true, output: { cercata: true, di: im.url ? 'indirizzo' : 'immagine', ...(im.numero ? { numero: im.numero } : {}) } };
}

async function azioneApriSalvata(action, { sender }) {
  // La porta delle uscite l'ha già guardata prima del gate, con l'indirizzo dell'elenco.
  const r = await apriPaginaSalvata(action.id, { sender, tieni: action.tieni === true, porta: false });
  if (!r.ok) {
    return { executed: false, kept: true, output: { aperta: false, trovata: r.trovata !== false, ...(r.blocked ? { blocked: r.blocked, host: r.host, reason: r.reason, url: r.url } : {}) } };
  }
  return { executed: true, kept: true, output: { aperta: true, tolta: r.tolta, id: r.id, titolo: r.titolo, url: r.url } };
}

async function azioneLeggiPagina(action, { sender, schedeViste }) {
  // #553 — il testo di una pagina web torna al modello (dalla scheda se è aperta, se no scaricato):
  // prima poteva solo cercare e aprire, e ogni dato DENTRO una pagina restava da indovinare dagli snippet.
  let url = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  const da = Number(action.da ?? action.offset ?? action.from ?? 0) || 0;
  // «Cosa dice la pagina che ho aperto?»: nello STATO il modello vede le schede per titolo e numero, non per
  // indirizzo. Il numero si risolve qui, sullo stesso elenco nello stesso ordine.
  const numero = Number(action.scheda ?? action.tab ?? 0);
  let r = null;
  if (!String(url || '').trim() && Number.isInteger(numero) && numero > 0) {
    const t = await schedaDelNumero(numero, sender, schedeViste);
    if (!t) r = { pageRead: `scheda ${numero}`, ok: false, errore: 'scheda', dettaglio: `nessuna scheda numero ${numero}`, testo: '' };
    else url = t.url || '';
  }
  if (!r) r = await leggiPaginaDa(url, da, sender);
  return { executed: !!r.ok, kept: true, output: r };
}

async function schedaDelNumero(numero, sender, schedeViste) {
  try {
    const tutte = await globalThis.SN_FILO_STATE.listTabs({ windowId: winOf(sender)?.id ?? null });
    const ids = await schedeNumerate(winOf(sender), schedeViste);
    return tutte.find((x) => x.id === ids[numero - 1]) || null;
  } catch (_) { return null; }
}

// #519 — il parlato di un audio o un video: file diretto, pagina che lo contiene, o scheda aperta (per numero o indirizzo).
// L'indirizzo di un media: quello scritto, o quello della scheda col numero del turno. → { url } o { esito } col perché.
async function indirizzoDelMedia(action, sender, schedeViste) {
  let url = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  const numero = Number(action.scheda ?? action.tab ?? 0);
  if (!String(url || '').trim() && Number.isInteger(numero) && numero > 0) {
    const t = await schedaDelNumero(numero, sender, schedeViste);
    if (!t) return { esito: { executed: false, kept: true, output: { errore: 'scheda', frase: `Nell'elenco delle schede non c'è la numero ${numero}.` } } };
    url = t.url || '';
  }
  if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = PageRead.normalizzaUrl(url).url || url;
  return { url };
}

async function azioneTrascriviMedia(action, { sender, schedeViste }) {
  const { url, esito } = await indirizzoDelMedia(action, sender, schedeViste);
  if (esito) return esito;
  const da = Number(action.da ?? action.offset ?? 0) || 0;
  const incognito = !!winOf(sender)?._filoTabs?.incognito;
  return require('../trascriviMedia').perLaChat({
    url, da, origin: 'chat', schede: schedeLeggibili(sender), incognito, analizza: require('../porteUscita').analizzaPer(sender),
  });
}

// #3076 — le clip di un video: i momenti li sceglie il modello dalla trascrizione, il taglio è di clipVideo.js.
async function azioneRitagliaVideo(action, { sender, schedeViste, assistente }) {
  // Un file del computer arriva giudicato da preparaRitagliaVideo; quello di una scheda per numero lo giudica clipVideo.
  const locale = typeof action._fileDelComputer === 'string' && action._fileDelComputer ? action._fileDelComputer : '';
  const { url, esito } = locale ? { url: locale } : await indirizzoDelMedia(action, sender, schedeViste);
  if (esito) return esito;
  if (assistente && url && globalThis.SN_URL_NAV.fileDiQuestoComputer(url)) {
    return fermoDellAssistente(url, { errore: 'clip', frase: 'Dall\'assistente di una pagina i file del computer non si toccano: chiedilo nella chat di Filo.' });
  }
  // Lo stesso fermo della lettura e della trascrizione: da un sito segnalato come pericoloso non si scarica.
  const p = url ? PageRead.pericoloso(url, require('../porteUscita').analizzaPer(sender)) : null;
  if (p) return { executed: false, kept: true, output: require('../trascriviMedia').PERICOLOSO(url, p) };
  const aperta = url ? PageRead.trovaScheda(url, schedeLeggibili(sender).filter((x) => x && !x.file)) : null;
  return require('../clipVideo').perLaChat({
    url, pezzi: action.pezzi ?? action.clip,
    formato: action.originale === true || /^(true|1|si|sì)$/i.test(String(action.originale ?? '')) ? 'originale' : action.formato,
    webContents: aperta && aperta.wc && !aperta.wc.isDestroyed() ? aperta.wc : null,
    scope: require('../downloads').scopeOfWindow(winOf(sender)),
  });
}

async function azionePulisciTab(action, { confirmed, sender, decisione, daChiedere, sospesa }) {
  // Il popup generico spiega lo stesso riordino del bottone: confermato lì, si esegue. Quando la regola
  // dice sì il riordino parte qui, come ogni azione (#530); se no il pannello chiede come dice `domanda`.
  if (confirmed || !daChiedere) {
    const tm = winOf(sender)?._filoTabs;
    if (!tm) return { executed: false, kept: confirmed, output: { error: 'nessuna finestra con schede' } };
    try {
      const r = await tm.runAutoTriage({ trigger: 'manual', da: 'chat' });
      const archived = (r && r.archived) || 0;
      const error = globalThis.SN_TAB_TRIAGE.riordinoNonRiuscito({ ...(r || {}), ok: !!r });
      if (error) {
        return {
          executed: false, kept: false,
          output: { archived, giaInCorso: !!r?.giaInCorso, giudizioMancato: !!r?.giudizioMancato, incognito: !!r?.incognito, error },
        };
      }
      return { executed: true, kept: confirmed, output: { archived } };
    } catch (e) {
      return { executed: false, kept: false, output: { error: String(e?.message || e) } };
    }
  }
  return { ...sospesa(), domanda: decisione.digita ? 'conferma' : 'chiede', perche: decisione.perche };
}

async function azioneTieniAperta(action) {
  if (!action._voce) {
    return { executed: false, kept: false, output: { sempreAperta: 'non_salvata', error: 'nessun sito riconosciuto: serve il dominio (es. web.whatsapp.com), per un sito locale l\'indirizzo con la porta (es. localhost:3000), o una scheda web davanti' } };
  }
  await SempreAperte.aggiungi(action._voce);
  return { executed: true, kept: false, output: { sempreAperta: 'salvata', sito: action._voce } };
}

async function azioneNonTenereAperta(action) {
  const tolte = await FiloMem.removeKeepOpen(action._voci || []);
  if (!tolte.length) {
    return { executed: false, kept: false, output: { sempreAperta: 'nessuna', error: 'nessun sito da tenere aperto corrisponde', salvati: await SempreAperte.voci() } };
  }
  return { executed: true, kept: false, output: { sempreAperta: 'tolta', siti: tolte } };
}

async function azioneStilePagina(action, { sender }) {
  // Le regole {selettore, css} prodotte dall'LLM si SANIFICANO qui: mai fidarsi del suo CSS.
  // Iniezione live nella scheda attiva, effimera (un reload la toglie) e reversibile.
  const R = globalThis.SN_PAGE_RESTYLE;
  if (!R) return { executed: false, kept: false };
  const css = R.buildCss(R.normalizeRules(action));
  if (!css) return { executed: false, kept: false };
  const { tm, tab } = targetWebTab(sender);
  if (!tm || !tab) return { executed: false, kept: false, output: { restyle: 'no-page' } };
  const r = await tm.applyPageStyle(css, tab);
  return { executed: !!(r && r.ok), kept: false };
}

async function azioneRipristinaStilePagina(action, { sender }) {
  const { tm, tab } = targetWebTab(sender);
  if (!tm || !tab) return { executed: false, kept: false, output: { restyle: 'no-page' } };
  const r = await tm.clearPageStyle(tab);
  return { executed: !!(r && r.ok), kept: false };
}

// #756.1 — «dimentica questo sito adesso»: lo stesso della voce del menu della scheda, sul sito della scheda davanti.
// `motivo` dice al modello perché non si è fatto (non in Privacy massima, sito fidato).
async function azioneDimenticaSito(action, { sender }) {
  const { tm, tab } = targetWebTab(sender);
  if (!tm || !tab) return { executed: false, kept: false, output: { restyle: 'no-page' } };
  const r = await tm.dimenticaSito(tab.id);
  if (r && r.ok) return { executed: true, kept: false, output: { sito: r.sito } };
  return { executed: false, kept: false, output: { motivo: 'non_in_privacy_o_fidato', sito: require('../cookies').registrableOf(tab.url) || '' } };
}

async function azioneZoomPagina(action, { sender }) {
  // #686 — lo zoom della pagina si chiede anche a parole, non solo con
  // Ctrl +/-/0. Non zooma da qui: gira la richiesta alla scheda attiva
  // dalla stessa porta dei tasti (tabs.applicaZoom → filo:zoom-key), così
  // i due cammini non possono scavalcarsi né perdere la memoria per sito.
  const Z = globalThis.SN_ZOOM;
  const win = winOf(sender);
  const tm = win && win._filoTabs;
  if (!tm || typeof tm.applicaZoom !== 'function') return { executed: false, kept: false };
  const perc = Z ? Z.leggiPercentuale(action.percentuale ?? action.percent ?? action.valore) : null;
  const verso = String(action.verso ?? action.direzione ?? action.direction ?? '').trim().toLowerCase();
  if (perc == null && !(Z && Z.VERSI.includes(verso))) {
    return { executed: false, kept: false, output: { zoom: 'invalid' } };
  }
  const esito = await tm.applicaZoom(perc != null ? { percentuale: perc } : { verso });
  if (!esito) return { executed: false, kept: false, output: { zoom: 'no-tab' } };
  if (esito.muto) return { executed: false, kept: false, output: { zoom: 'muto' } };
  contaZoomDallaChat(esito, perc != null ? '' : verso, win);
  // `sconosciuto`: la pagina zooma da sé (l'editor scala il foglio) e la
  // percentuale la sa solo lei. Fatto sì, numero no.
  if (esito.sconosciuto) return { executed: true, kept: false, output: { zoom: 'propria' } };
  return {
    executed: true,
    kept: false,
    output: {
      zoom: 'ok',
      percentuale: esito.percentuale,
      richiesto: esito.richiesto ?? null,
      limitato: !!esito.limitato,
      min: esito.min,
      max: esito.max,
    },
  };
}

// #504 — «traducimi la pagina», «riprendi la traduzione», «torna all'originale»: la traduzione la fa la pagina, come
// dall'icona (page-preload.js → SN_TRANSLATE_PAGE.daChat), e risponde com'è andata (src/shared/traduzioneDellaPagina.js).
const ATTESA_TRADUZIONE_MS = 5000;
// «Apri … e traducilo»: la pagina appena aperta può metterci molto ad arrivare e a far montare Filo, e la risposta
// «non risponde» lì sarebbe falsa. Il tetto copre un sito lento, non uno fermo.
const CARICAMENTO_TRADUZIONE_MS = 30000;
const MARGINE_RISPOSTA_MS = 1500;

async function chiediTraduzione(tab, originale) {
  const wc = tab.view && tab.view.webContents;
  const r = await chiediAllaPagina(wc, {
    canale: 'filo:traduci-pagina', eco: 'filo:traduci-pagina-esito', attesaMs: ATTESA_TRADUZIONE_MS,
    caricamentoMs: CARICAMENTO_TRADUZIONE_MS, margineMs: MARGINE_RISPOSTA_MS, dati: { originale },
  });
  return r || { stato: 'muto' };
}

async function azioneTraduciPagina(action, { sender }) {
  const S = globalThis.SN_TRADUZIONE_PAGINA;
  const originale = globalThis.SN_ACTION_LEVELS.alOriginale(action);
  const { win, tm, tab } = targetWebTab(sender);
  if (!tm || !tab) return { executed: false, kept: false, output: { traduzione: 'no-page', originale } };
  // Sotto l'avviso del sito pericoloso la pagina non si vede: le sue azioni aspettano, come nella barra laterale.
  if (typeof tm.paginaScoperta === 'function' && !tm.paginaScoperta(tab)) {
    return { executed: false, kept: false, output: { traduzione: 'coperta', originale } };
  }
  const r = await chiediTraduzione(tab, originale);
  const stato = S.stato(r && r.stato);
  const output = { traduzione: stato, originale };
  // Chiesta dalla home, la pagina è l'ultima scheda web usata: l'utente non la vede cambiare, e va detto dove.
  if (tab.id !== tm.activeId) output.dietro = true;
  if (stato === 'partita') {
    output.come = ['ripresa', 'nuovo'].includes(r.come) ? r.come : 'pagina';
    const intero = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);
    if (output.come === 'ripresa') { output.mancanti = intero(r.mancanti); output.di = intero(r.di); }
  }
  if (globalThis.SN_ACTION_LEVELS.traduzioneFatta(stato) && dallaChat()) {
    require('../contatoriStrade').misura('azione', 'translate', 'chat', { incognito: !!(win && win._filoIncognito) });
  }
  return { executed: S.STATI[stato].fatta, kept: false, output };
}

async function azioneChiudiSchede(action, { sender }) {
  const tm = winOf(sender)?._filoTabs;
  const ids = Array.isArray(action._targetIds) ? action._targetIds : [];
  const bloccate = tm ? tm.tabs.filter((t) => t.bloccata && ids.includes(t.id)).map((t) => t.id) : [];
  const chiuse = tm ? tm.chiudiSchede(ids) : [];
  const nBloccate = bloccate.filter((id) => chiuse.includes(id)).length;
  return {
    executed: chiuse.length > 0, kept: false,
    output: { chiuse: chiuse.length, ...(nBloccate ? { bloccate: nBloccate } : {}), ...contoRestano(action._restano) },
  };
}

// #2086 — «blocca questa scheda», «sblocca la terza»: quello che fanno Blocca e Sblocca nel menu della linguetta.
async function azioneBloccaScheda(action, { sender, schedeViste }, on) {
  const tm = winOf(sender)?._filoTabs;
  if (!tm) return { executed: false, kept: true, output: { error: 'nessuna finestra con schede' } };
  const b = await schedaDaBloccare(tm, action, schedeViste, sender);
  if (!b || b.errore) return { executed: false, kept: true, output: { error: (b && b.errore) || 'numero di scheda non valido' } };
  const titolo = (await nomeDellaScheda())(b.tab);
  const gia = !!b.tab.bloccata === on;
  if (tm.bloccaScheda(b.tab.id, on) === null) {
    return { executed: false, kept: true, output: { error: 'questa scheda è un passaggio di Filo e non si blocca', titolo } };
  }
  return { executed: true, kept: true, output: { titolo, ...(gia ? { gia: true } : {}) } };
}

// #2876 — «osserva questa scheda», «smetti di osservare»: quello che fa la voce del menu della linguetta. Senza numero
// smette sull'unica osservata, se ce n'è una sola.
async function azioneOsservaScheda(action, { sender, schedeViste }) {
  const on = action.spegni !== true;
  const Osserva = require('../osservaScheda');
  const tm = winOf(sender)?._filoTabs;
  if (!tm) return { executed: false, kept: true, output: { error: 'nessuna finestra con schede' } };
  const accese = Osserva.stato();
  const unica = !on && action.scheda == null && action.numero == null && accese.length === 1 ? tm.tabs.find((t) => t.id === accese[0].id) : null;
  const b = unica ? { tab: unica } : await schedaDaBloccare(tm, action, schedeViste, sender);
  if (!b || b.errore) return { executed: false, kept: true, output: { error: (b && b.errore) || 'numero di scheda non valido' } };
  const titolo = (await nomeDellaScheda())(b.tab);
  const r = on ? await Osserva.accendi(b.tab.id, { chiesto: 'chat', scelta: sceltaDelleChat(action) }) : await Osserva.spegni(b.tab.id);
  if (!r.ok) return { executed: false, kept: true, output: { error: r.motivo, titolo } };
  return { executed: true, kept: true, output: {
    titolo, ...(r.sito ? { sito: r.sito } : {}), ...(r.gia ? { gia: true } : {}),
    ...(r.chatOsservate ? { chatOsservate: r.chatOsservate } : {}), ...(r.cambiata ? { cambiata: true } : {}), ...(r.spenta ? { spenta: true } : {}),
  } };
}

// #2984 — le chat chieste a parole: «tutte», o dei nomi (anche uno solo scritto come testo). null = la chat aperta.
function sceltaDelleChat(action) {
  if (action.tutte === true || /^(true|1|si|sì|yes)$/i.test(String(action.tutte ?? ''))) return { tutte: true };
  const chat = (Array.isArray(action.chat) ? action.chat : typeof action.chat === 'string' ? [action.chat] : [])
    .map((c) => String(c ?? '').trim()).filter(Boolean);
  return chat.length ? { chat } : null;
}

// ── Preparazioni (tabellaAzioni.js): ciò che il main scrive sull'azione prima che parta, mai l'LLM ──────────

// #845 — una pagina salvata si apre con l'indirizzo che ha in elenco, mai con uno scritto dal modello: lo mette qui il
// main, e la porta delle uscite lo guarda come quello di NAVIGA. Un id che non c'è non chiede niente.
async function preparaApriSalvata(action) {
  let voce = null;
  try { voce = (await SavedPages.list()).find((p) => p && p.id === String(action.id ?? '').trim()) || null; } catch (_) {}
  if (!voce) return { executed: false, kept: true, output: { aperta: false, trovata: false } };
  action.url = voce.url;
  action._titolo = voce.title || '';
  // I modelli piccoli a volte mandano "true" come stringa.
  action.tieni = action.tieni === true || /^(true|1|si|sì|yes)$/i.test(String(action.tieni ?? ''));
}

// #845.1 — il popup nomina la pagina che si toglie (o si rimette) col titolo che ha in elenco.
async function preparaTogliSalvata(action) {
  action.rimetti = action.rimetti === true || /^(true|1|si|sì|yes)$/i.test(String(action.rimetti ?? ''));
  let voce = null;
  try {
    // Da rimettere vale anche quella già tornata in lista per un'altra strada: l'esito è «già in lista», non «non trovata».
    const elenco = action.rimetti ? [...await SavedPages.listaTolte(), ...await SavedPages.list()] : await SavedPages.list();
    voce = elenco.find((p) => p && p.id === String(action.id ?? '').trim()) || null;
  } catch (_) {}
  if (!voce) return { executed: false, kept: true, output: { [action.rimetti ? 'rimessa' : 'tolta']: false, trovata: false } };
  action._titolo = voce.title || '';
}

// Un link salvato per dopo dalla chat (#845.1): «example.com» si completa come per NAVIGA, prima che la porta delle
// uscite giudichi l'indirizzo che resterà in elenco. Senza link si salva una scheda: la sceglie qui, il popup e il diario
// la nominano, e l'esecuzione salva quella (`_targetIds`).
async function preparaSalvaPerDopo(action, { sender, schedeViste, confirmed }) {
  const mostrata = primaMostrata(action, { sender, confirmed });
  delete action._targetIds;
  const linkDaSalvare = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  if (!linkDaSalvare) {
    const { tab, errore } = await schedaDaSalvare(action, { sender, schedeViste, mostrata });
    if (errore) return { executed: false, kept: true, output: { error: errore } };
    action._targetIds = [tab.id];
    action._titolo = (await nomeDellaScheda())(tab);
    return null;
  }
  action.url = globalThis.SN_URL_NAV.indirizzoChiesto(linkDaSalvare) || linkDaSalvare;
  action._titolo = String(action.titolo || '').trim() || action.url;
}

// Dopo l'OK, la prima cosa che il popup nominava: su quella si agisce, non su ciò che la stessa richiesta trova adesso.
function primaMostrata(action, { sender, confirmed }) {
  if (!confirmed) return null;
  const visti = bersagliMostrati(sender, action);
  return visti && Array.isArray(visti.targetIds) && visti.targetIds.length ? visti.targetIds[0] : null;
}

// #426 — l'indirizzo da scaricare si completa come per NAVIGA prima che la porta lo giudichi (come un NAVIGA).
async function preparaScaricaFile(action, opzioni) {
  const grezzo = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  const url = globalThis.SN_URL_NAV.indirizzoChiesto(grezzo);
  if (!/^https?:\/\//i.test(url)) return { executed: false, kept: true, output: { avviato: false, causa: 'indirizzo', url: grezzo } };
  action.url = url;
  return preparaPulsante(action, opzioni);
}

// #884 — una scheda chiusa si riapre con l'indirizzo dell'archivio, mai con uno scritto dal modello: il popup la nomina.
// Senza id è l'ultima chiusa, la stessa di Ctrl+Shift+T (#2371); se dopo l'OK l'ultima è un'altra non se ne apre nessuna.
async function preparaRiapriScheda(action, { sender, confirmed }) {
  const mostrata = primaMostrata(action, { sender, confirmed });
  delete action._targetIds;
  if (!String(action.id ?? '').trim()) {
    const tm = winOf(sender)?._filoTabs;
    if (!tm) return null;
    const non = (campi) => ({ executed: false, kept: true, output: { riaperta: false, ...campi } });
    const u = await tm.prossimaChiusa();
    if (!u) return non({ nessuna: true, error: 'nessuna scheda chiusa da riaprire' });
    if (mostrata != null && mostrata !== u.chiave) return non({ error: 'intanto l\'ultima scheda chiusa è diventata un\'altra: chiedi all\'utente quale vuole' });
    action._targetIds = [u.chiave];
    const altre = u.quante > 1 ? (u.quante === 2 ? ' e un\'altra chiusa insieme' : ` e altre ${u.quante - 1} chiuse insieme`) : '';
    const nome = (await nomeDellaScheda())({ url: u.url, title: u.titolo });
    action._titolo = altre && nome.length > 50 ? `${nome.slice(0, 49).trimEnd()}…${altre}` : `${nome}${altre}`;
    return null;
  }
  const v = await voceChiusa(action.id);
  if (!v.voce) return { executed: false, kept: true, output: { riaperta: false, trovata: false } };
  action._titolo = v.perModello.titolo;
}

// #1397 — cosa farà ripartire «rimettimi la musica»: il popup lo nomina, e l'esecuzione rifà la stessa scelta.
async function preparaRiprendiAudio(action, { sender, schedeViste }) {
  const tm = winOf(sender)?._filoTabs;
  const b = tm ? await bersaglioAudio(tm, action, schedeViste) : null;
  if (b && (b.tab || b.chiusa)) action._titolo = (await nomeDellaScheda())(b.tab || { url: b.chiusa.url, title: b.chiusa.titolo });
}

// Il popup nomina le schede su cui l'azione cadrà, scelte come le sceglierà l'esecuzione.
async function preparaTitoloDelleSchede(action, { sender, schedeViste, type }) {
  const tm = winOf(sender)?._filoTabs;
  const b = !tm ? null : type === 'PAUSA_AUDIO' ? await bersaglioPausa(tm, action, schedeViste)
    : type === 'MOSTRA_SCHEDA' ? await schedaDaMostrare(tm, action, schedeViste, sender)
      : await schedaDaBloccare(tm, action, schedeViste, sender);
  const tabs = b ? (b.tabs || (b.tab ? [b.tab] : [])) : [];
  if (tabs.length) { const nome = await nomeDellaScheda(); action._titolo = tabs.map(nome).join(', '); }
}

// «Cerca X sul sito Y» (#553): l'indirizzo lo costruisce Filo, dall'elenco dei siti o dal modulo di ricerca della home.
async function preparaRicercaNelSito(action, { provenienza, confirmed, soloConferma, contesto, parole, sender }) {
  if (!provenienza || confirmed || soloConferma) return null;
  return ricercaNelSito(action, { provenienza, contesto, parole, sender });
}

// L'assistente sopra una pagina vive nel DOM del sito, che può scrivergli le parole e premergli i bottoni: non tocca i
// file del computer nemmeno per guardarli, né per aprirli né per tagliarne le clip. `extra`: i campi dell'azione.
function fermoDellAssistente(indirizzo, extra = {}) {
  const percorso = require('../fileDelComputer').percorsoDi(indirizzo) || indirizzo;
  return { executed: false, kept: true, output: { blocked: 'file', motivo: 'assistente', percorso, ...extra } };
}

async function preparaNaviga(action, opzioni) {
  const esito = await preparaRicercaNelSito(action, opzioni);
  if (esito) return esito;
  // Un file del computer (#1905): si sa prima del gate se si apre, e col percorso non scritto dall'utente chiede il
  // suo OK. `_fileDelComputer`, `_fileRichiesto` e `_fileNonScritto` li scrive solo questo punto, mai l'LLM.
  delete action._fileDelComputer;
  delete action._fileRichiesto;
  delete action._fileNonScritto;
  delete action._fileCodice;
  const indirizzo = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  if (!globalThis.SN_URL_NAV.fileDiQuestoComputer(indirizzo)) return null;
  const FileDelComputer = require('../fileDelComputer');
  if (opzioni.assistente) return fermoDellAssistente(indirizzo);
  const g = await FileDelComputer.giudica(indirizzo);
  // #810.14 — un file interno di Filo: fermo fisso, a ogni livello.
  if (g.motivo === 'datiFilo') return require('../datiFilo').fermo('NAVIGA', { url: indirizzo });
  // Un file di codice, che la scheda non mostra, si apre nella vista codice dell'Editor (#1435), con lo stesso gate.
  if (!g.ok && FileDelComputer.diCodice(g)) {
    g.ok = true;
    action._fileCodice = true;
  }
  if (!g.ok) {
    const altri = g.ambigui ? { ambigui: g.ambigui, tipoAmbigui: g.tipoAmbigui } : {};
    return { executed: false, kept: true, output: { blocked: 'file', motivo: g.motivo, percorso: g.percorso, ...altri } };
  }
  action._fileDelComputer = g.percorso;
  if (g.richiesto) action._fileRichiesto = g.richiesto;
  // Il nome quasi giusto l'ha scritto l'utente se ha scritto quello chiesto: il file preso è l'unico che gli somiglia.
  if (!FileDelComputer.scrittoDallUtente(g.richiesto || g.percorso, opzioni.parole)) action._fileNonScritto = true;
  return null;
}

// Le clip di un video del computer (#3076.1): il file si giudica prima del gate, e un percorso che l'utente non ha
// scritto né aperto in una scheda chiede il suo OK, come aprirlo (preparaNaviga). I campi li scrive solo il main.
async function preparaRitagliaVideo(action, { assistente, parole, sender }) {
  delete action._fileDelComputer;
  delete action._fileNonScritto;
  const Clip = require('../clipVideo');
  const scritto = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  const errore = (frase) => ({ executed: false, kept: true, output: { errore: 'clip', frase } });
  if (assistente) {
    return scritto && globalThis.SN_URL_NAV.fileDiQuestoComputer(scritto)
      ? fermoDellAssistente(scritto, { errore: 'clip', frase: 'Dall\'assistente di una pagina i file del computer non si toccano: chiedilo nella chat di Filo.' })
      : null;
  }
  // Del video appena salvato la chat vede solo il nome: lo scaricamento sa dov'è (#3076.1).
  const scaricato = Clip.videoScaricato(scritto, require('../downloads').scopeOfWindow(winOf(sender)));
  const indirizzo = scaricato || scritto;
  if (!indirizzo || !globalThis.SN_URL_NAV.fileDiQuestoComputer(indirizzo)) return null;
  const v = await Clip.videoDelComputer(indirizzo);
  if (!v || v.frase) return errore(v ? v.frase : 'Non riesco ad aprire quel video.');
  action._fileDelComputer = v.percorso;
  // Un file dei Download o aperto in una scheda l'utente l'ha già davanti: non serve il suo OK.
  const aperto = !!scaricato || !!PageRead.trovaScheda(v.url, schedeLeggibili(sender));
  if (!aperto && !require('../fileDelComputer').scrittoDallUtente(v.richiesto || v.percorso, parole)) action._fileNonScritto = true;
  return null;
}

// «Tieni sempre aperto X» (#823): il sito lo risolve il main (detto, o la scheda web davanti), così il popup e
// l'esito dicono quello che si salva o si toglie davvero.
async function preparaSempreAperta(action, { sender, type }) {
  const detto = String(action.dominio ?? action.domain ?? action.sito ?? '').trim();
  const davanti = detto ? '' : ((targetWebTab(sender).tab || {}).url || '');
  try {
    if (type === 'TIENI_APERTA') action._voce = SempreAperte.voceDa(detto || davanti, { daScheda: !detto });
    else action._voci = await SempreAperte.daTogliere(detto || davanti);
  } catch (_) {}
  action._detto = detto || davanti;
}

// CHIUDI_SCHEDE (#413): le schede le sceglie il main dai numeri che il modello aveva davanti, prima del gate, così il
// popup le nomina; all'OK si chiudono quelle mostrate (bersagliMostrati). La scheda della chat solo se nominata.
async function preparaChiudiSchede(action, { sender, confirmed, schedeViste }) {
  const tm = winOf(sender)?._filoTabs;
  if (!tm) return { executed: false, kept: false, output: { error: 'nessuna finestra con schede' } };
  const chat = sender?.tab?.id ?? null;
  let scelta;
  // Dopo l'OK restano quelle che il popup lasciava fuori: senza, il modello non sa della bloccata o della bozza lasciate.
  let restanoMostrate = null;
  if (confirmed) {
    const visti = bersagliMostrati(sender, action);
    const ids = visti && Array.isArray(visti.targetIds) ? visti.targetIds : [];
    scelta = { chiudere: tm.tabs.filter((t) => ids.includes(t.id)), restano: [] };
    restanoMostrate = (visti && Array.isArray(visti.restano) ? visti.restano : []).slice(0, 100)
      .filter((x) => x && typeof x.perche === 'string')
      .map((x) => ({ nome: String(x.nome || '').slice(0, 300), perche: x.perche.slice(0, 20) }));
  } else {
    const viste = await schedeNumerate(winOf(sender), schedeViste);
    const motivo = await tm.motiviPerRestare();
    // Un sito nominato si chiude anche se è tenuto sempre aperto: l'ha detto l'utente; il testo non inviato resta.
    const resta = (tab, modo) => { const m = motivo(tab); return m === 'sempre' && modo !== 'tutte' ? '' : m; };
    scelta = ChiudiSchede.risolvi(action, { schede: tm.tabs, viste, numerate: globalThis.SN_FILO_STATE.SCHEDE_NUMERATE_CHAT, chat, resta });
    if (scelta.errore) return { executed: false, kept: false, output: { error: scelta.errore } };
  }
  const nome = await nomeDellaScheda();
  action._targets = scelta.chiudere.map((t) => (t.id === chat ? 'questa scheda, con la conversazione' : nome(t)));
  action._targetIds = scelta.chiudere.map((t) => t.id);
  // Le bloccate qui ci sono solo se chieste per numero: alzano il costo (actionLevels) e la risposta lo dice (#2086).
  action._bloccate = scelta.chiudere.filter((t) => t.bloccata).length;
  action._restano = restanoMostrate || scelta.restano.map((x) => ({ nome: x.tab ? nome(x.tab) : `la numero ${x.numero}`, perche: x.perche }));
  action._inIncognito = !!tm.incognito;
  if (!scelta.chiudere.length) {
    const nessuna = scelta.restano.length ? '' : (scelta.sito && !scelta.tutte ? 'sito' : 'niente');
    return {
      executed: false, kept: false,
      output: { chiuse: 0, ...contoRestano(action._restano), ...(nessuna ? { nessuna } : {}) },
    };
  }
  return null;
}

// Prima della porta delle uscite: queste scrivono l'indirizzo che la porta giudica, o lo nominano nel popup.
const PRIMA_DELL_USCITA = {
  APRI_SALVATA: preparaApriSalvata,
  TOGLI_SALVATA: preparaTogliSalvata,
  SALVA_PER_DOPO: preparaSalvaPerDopo,
  SCARICA_FILE: preparaScaricaFile,
  RIAPRI_SCHEDA: preparaRiapriScheda,
  RIPRENDI_AUDIO: preparaRiprendiAudio,
  PAUSA_AUDIO: preparaTitoloDelleSchede,
  MOSTRA_SCHEDA: preparaTitoloDelleSchede,
  BLOCCA_SCHEDA: preparaTitoloDelleSchede,
  SBLOCCA_SCHEDA: preparaTitoloDelleSchede,
  OSSERVA_SCHEDA: preparaTitoloDelleSchede,
  NAVIGA: preparaNaviga,
  LEGGI_PAGINA: preparaRicercaNelSito,
  RITAGLIA_VIDEO: preparaRitagliaVideo,
};

const PREPARA = {
  TIENI_APERTA: preparaSempreAperta,
  NON_TENERE_APERTA: preparaSempreAperta,
  CHIUDI_SCHEDE: preparaChiudiSchede,
};

module.exports = {
  NAVIGA: azioneNaviga,
  CERCA_WEB: azioneCercaWeb,
  CERCA_SALVATE: azioneCercaSalvate,
  TOGLI_SALVATA: azioneTogliSalvata,
  SCHEDE_CHIUSE: azioneSchedeChiuse,
  RIAPRI_SCHEDA: azioneRiapriScheda,
  RIPRENDI_AUDIO: azioneRiprendiAudio,
  PAUSA_AUDIO: azionePausaAudio,
  MOSTRA_SCHEDA: azioneMostraScheda,
  SALVA_PER_DOPO: azioneSalvaPerDopo,
  SCARICA_FILE: azioneScaricaFile,
  CERCA_IMMAGINE: azioneCercaImmagine,
  APRI_SALVATA: azioneApriSalvata,
  LEGGI_PAGINA: azioneLeggiPagina,
  TRASCRIVI_MEDIA: azioneTrascriviMedia,
  RITAGLIA_VIDEO: azioneRitagliaVideo,
  PULISCI_TAB: azionePulisciTab,
  TIENI_APERTA: azioneTieniAperta,
  NON_TENERE_APERTA: azioneNonTenereAperta,
  STILE_PAGINA: azioneStilePagina,
  RIPRISTINA_STILE_PAGINA: azioneRipristinaStilePagina,
  DIMENTICA_SITO: azioneDimenticaSito,
  ZOOM_PAGINA: azioneZoomPagina,
  TRADUCI_PAGINA: azioneTraduciPagina,
  CHIUDI_SCHEDE: azioneChiudiSchede,
  BLOCCA_SCHEDA: (action, ctx) => azioneBloccaScheda(action, ctx, true),
  SBLOCCA_SCHEDA: (action, ctx) => azioneBloccaScheda(action, ctx, false),
  OSSERVA_SCHEDA: azioneOsservaScheda,
  primaDellUscita: PRIMA_DELL_USCITA,
  prepara: PREPARA,
};
