// Prima e dopo un aggiornamento fatto da solo (#4296): si salva tutto e si lascia il segno della riapertura, e all'avvio
// dopo lo si legge, con la riga nel filo della home e la data che la chat dice a «quando ti sei aggiornato?».
'use strict';

const Riapertura = require('./riaperturaDopoAggiornamento');

const electron = () => require('electron');
const Storage = () => require('./shim/storage');
const CHIAVI = () => globalThis.SN_CONST.STORAGE_KEYS;

function finestraNormale() {
  return electron().BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w._filoTabs && !w._filoIncognito) || null;
}

// Ciò che la sessione da sola non rimette. Lo usa anche il riavvio del computer (services/riavvioPc/).
async function comeEra(win) {
  const tabs = win._filoTabs;
  const [video, punti] = await Promise.all([tabs.videoFermi(), tabs.puntiDiLettura()]);
  const mute = tabs.tabs.filter((t) => t.muted).map((t) => t.id);
  return { finestra: Riapertura.fotografa(win), video, punti, mute, accanto: !!tabs.chatAccanto?.aperta };
}

// Falso se qualcosa non è finito sul disco: allora Filo non si chiude.
async function chiudiBene(versione) {
  const win = finestraNormale();
  if (!win) return false;
  const com = await comeEra(win);
  const stato = win._filoTabs.statoPerLUscita();
  if (!stato) return false;
  try {
    Storage().setSync({ [CHIAVI().OPEN_TABS]: stato });
    require('./services/testoDeiCampi').scriviSubito();
  } catch (e) {
    console.error('[updater] schede non salvate prima di aggiornare:', e?.message || e);
    return false;
  }
  const disco = Storage().statoDisco();
  if (disco.solaMemoria || disco.ultimoErrore) return false;
  const mute = tabs.tabs.filter((t) => t.muted).map((t) => t.id);
  return Riapertura.scrivi({ versione, ora: Date.now(), finestra: Riapertura.fotografa(win), video, punti, mute, accanto: !!tabs.chatAccanto?.aperta });
}

// All'avvio: la versione cambiata si ricorda con la sua ora, e quella installata da sola lascia una riga nel filo.
async function allAvvio({ versione = electron().app.getVersion(), segno = Riapertura.segno(), ora = Date.now() } = {}) {
  const S = globalThis.SN_STORAGE;
  const prima = await ultimoAggiornamento();
  if (!prima || prima.versione !== versione) {
    const daSolo = !!segno && segno.versione === versione;
    await S.setRaw(CHIAVI().ULTIMO_AGGIORNAMENTO, { versione, ...(prima ? { ora } : {}), ...(daSolo ? { daSolo } : {}) });
    if (daSolo) await require('./services/accaduti').aggiornato(versione);
  }
}

// { versione, ora?, daSolo? }: senza `ora` è la prima versione che Filo ha visto su questo computer.
async function ultimoAggiornamento() {
  try {
    const u = await globalThis.SN_STORAGE.getRaw(CHIAVI().ULTIMO_AGGIORNAMENTO, null);
    return u && typeof u.versione === 'string' ? u : null;
  } catch (_) { return null; }
}

// Il riquadro delle novità non copre la home che l'utente ritrova: aspetta la prima aperta, o ricaricata, da lui.
const giaRimandato = new Set();
function riquadroDaRimandare(tabId) {
  if (!Riapertura.segno() || giaRimandato.has(tabId)) return false;
  const win = finestraNormale();
  const t = win && win._filoTabs.tabs.find((x) => x.id === tabId);
  if (!t || !t._dallaSessione) return false;
  giaRimandato.add(tabId);
  return true;
}

module.exports = { chiudiBene, allAvvio, ultimoAggiornamento, riquadroDaRimandare };
