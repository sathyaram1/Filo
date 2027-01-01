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

// Falso se qualcosa non è finito sul disco: allora Filo non si chiude.
async function chiudiBene(versione) {
  const win = finestraNormale();
  if (!win) return false;
  const tabs = win._filoTabs;
  const video = await tabs.videoFermi();
  const stato = tabs.statoPerLUscita();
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
  return Riapertura.scrivi({ versione, ora: Date.now(), finestra: Riapertura.fotografa(win), video });
}

// All'avvio: la versione cambiata si ricorda con la sua ora, e quella installata da sola lascia una riga nel filo.
async function allAvvio({ versione = electron().app.getVersion(), segno = Riapertura.segno(), ora = Date.now() } = {}) {
  const S = globalThis.SN_STORAGE;
  const prima = await ultimoAggiornamento();
  if (!prima || prima.versione !== versione) {
    const daSolo = !!segno && segno.versione === versione;
    await S.setRaw(CHIAVI().ULTIMO_AGGIORNAMENTO, { versione, ...(prima ? { ora } : {}), ...(daSolo ? { daSolo } : {}) });
    if (daSolo) await require('./services/accaduti').annota(globalThis.SN_FILO_EVENTI.TIPI.SISTEMA, { cosa: 'aggiornamento', versione }, { incognito: false, via: null, autore: 'automazione' });
  }
}

// { versione, ora?, daSolo? }: senza `ora` è la prima versione che Filo ha visto su questo computer.
async function ultimoAggiornamento() {
  try {
    const u = await globalThis.SN_STORAGE.getRaw(CHIAVI().ULTIMO_AGGIORNAMENTO, null);
    return u && typeof u.versione === 'string' ? u : null;
  } catch (_) { return null; }
}

// Il riquadro delle novità non copre la pagina che l'utente ritrova: aspetta una home aperta da lui.
function riquadroDaRimandare(tabId) {
  const s = Riapertura.segno();
  if (!s) return false;
  const win = finestraNormale();
  const t = win && win._filoTabs.tabs.find((x) => x.id === tabId);
  return !!(t && t.ripristinata);
}

module.exports = { chiudiBene, allAvvio, ultimoAggiornamento, riquadroDaRimandare };
