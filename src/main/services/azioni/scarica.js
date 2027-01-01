// Lo scaricamento di un file chiesto in chat (#426, #1829): da un indirizzo, o dal pulsante di una pagina aperta. Il file lo
// prende il gestore degli scaricamenti (downloads.js); chi aspetta di sapere com'è andata è scaricaPerLaChat.js.

const PageRead = require('../pageRead');
const { bersagliMostrati } = require('../porteUscita');
const { winOf, schedeLeggibili } = require('../handlersComuni');
const { scaricaPerLaChat, controlloDelSito, nonPremuto } = require('../scaricaPerLaChat');
const Motore = require('../motorePagina');

const webAperto = (wc) => (wc && !wc.isDestroyed() ? wc : null);

// Un file chiesto in chat scende come da un clic sul suo link: dalla scheda dello stesso sito, se c'è (porta i suoi
// accessi, come il clic dell'utente lì), se no dalla pagina della chat.
function daDoveScende(url, sender) {
  let host = '';
  try { host = new URL(url).hostname; } catch (_) {}
  const tm = winOf(sender)?._filoTabs;
  const delSito = tm && host ? tm.tabs.find((t) => {
    try { return !t.isInternal && t.view && new URL(t.url || '').hostname === host; } catch (_) { return false; }
  }) : null;
  return webAperto(delSito && delSito.view.webContents) || webAperto(sender && sender.wc);
}

// L'àncora di solito è un punto della stessa pagina; nelle app che ci scrivono la vista («#/decks/2») è un'altra pagina.
function stessaVista(a, b) {
  const vista = (u) => (/#(!?\/.*)$/.exec(String(u || '')) || [])[1] || '';
  return vista(a) === vista(b);
}

// Il pulsante si preme solo nella pagina chiesta: in un'altra dello stesso sito scaricherebbe il file sbagliato (#1829,
// giro 3), e Filo crederebbe di averlo dato.
function schedaDelPulsante(url, sender) {
  const scheda = PageRead.trovaScheda(url, schedeLeggibili(sender).filter((s) => !s.file && stessaVista(url, s.url)));
  return webAperto(scheda && scheda.wc);
}

// Le scritte tornano al modello come una lettura: ciò che l'utente ha appena immesso nella pagina si registra prima (#810.8).
async function cercaEsportazione(wc, opzioni) {
  try { require('../segretiLetti').primaDiLeggere(wc); } catch (_) {}
  return Motore.esporta(wc, opzioni);
}

async function azioneScaricaFile(action, { sender }) {
  const url = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  // La scritta vera, trovata da preparaPulsante: si preme solo quella, e la pagina la rigiudica nello stesso passo.
  const pulsante = action._pulsante || '';
  const no = (causa) => ({ executed: false, kept: true, output: { avviato: false, causa, url, ...(pulsante ? { pulsante } : {}) } });
  if (!/^https?:\/\//i.test(url)) return no('indirizzo');
  if (!pulsante) {
    const wc = daDoveScende(url, sender);
    if (!wc) return no('nessuna_pagina');
    const r = await scaricaPerLaChat(wc, url, { fermo: controlloDelSito(sender, wc) });
    return { executed: !!r.avviato, kept: true, output: { ...r, url } };
  }
  const swc = schedaDelPulsante(url, sender);
  if (!swc) return no('nessuna_scheda');
  const fermo = controlloDelSito(sender, swc);
  let link = '';
  let cambiata = false;
  const r = await scaricaPerLaChat(swc, null, {
    fermo,
    premi: async () => {
      // Il clic lo chiede l'utente in chat: vale come un gesto sull'interfaccia di Filo per lo scaricamento che ne parte,
      // e alla pagina non regala l'attivazione (tests/unit/gestoNonRegalato.test.mjs).
      try { require('../permessiPagine').gestoSulloStrato(swc); } catch (_) {}
      const p = await cercaEsportazione(swc, { voluto: pulsante, esatto: true, premi: true, altrove: action._link });
      if (p && p.cambiata) cambiata = true;
      else if (p && !p.premuto && p.link) link = p.link;
      return p;
    },
    dopo: () => cercaEsportazione(swc),
  });
  if (cambiata) return no('cambiata');
  if (link) {
    const dalLink = await scaricaPerLaChat(swc, link, { fermo });
    return { executed: !!dalLink.avviato, kept: true, output: { ...dalLink, url: link, pulsante } };
  }
  return { executed: !!r.avviato, kept: true, output: { ...r, url, pulsante } };
}

// Prima della domanda: quale pulsante si premerà davvero. Uno che compra, invia o accede si ferma qui e torna al modello,
// che ha il clic normale con la sua conferma. `_pulsante` e `_link` (il file sta su un altro sito) li scrive solo questo
// punto; al sì devono essere quelli che la domanda ha mostrato.
async function preparaPulsante(action, { sender = null, confirmed = false } = {}) {
  const visti = confirmed ? bersagliMostrati(sender, action) || {} : null;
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
  const link = r.altrove || '';
  if (visti && ((visti.pulsante || '') !== r.testo || (visti.link || '') !== link)) return fermo({ avviato: false, causa: 'cambiata' });
  action._pulsante = r.testo;
  if (link) action._link = link;
  return null;
}

// L'indirizzo da scaricare si completa come per NAVIGA prima che la porta lo giudichi (come un NAVIGA).
async function preparaScaricaFile(action, opzioni) {
  const grezzo = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  const url = globalThis.SN_URL_NAV.indirizzoChiesto(grezzo);
  if (!/^https?:\/\//i.test(url)) return { executed: false, kept: true, output: { avviato: false, causa: 'indirizzo', url: grezzo } };
  action.url = url;
  return preparaPulsante(action, opzioni);
}

// Dopo la porta e prima della domanda: un sito che Filo fermerebbe non si chiede nemmeno. I rimandi si vedono solo a file
// in arrivo, e li guarda chi lo riceve.
async function preparaSitoDelFile(action, { sender }) {
  const url = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  const pulsante = action._pulsante || '';
  const controlla = controlloDelSito(sender, pulsante ? schedaDelPulsante(url, sender) : daDoveScende(url, sender));
  const no = controlla(url) || controlla(action._link);
  return no ? { executed: false, kept: true, output: { ...no, url, ...(pulsante ? { pulsante } : {}) } } : null;
}

module.exports = {
  SCARICA_FILE: azioneScaricaFile,
  primaDellUscita: { SCARICA_FILE: preparaScaricaFile },
  prepara: { SCARICA_FILE: preparaSitoDelFile },
};
