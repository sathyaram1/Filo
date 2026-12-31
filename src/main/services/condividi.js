// Condividi un indirizzo (#3069.5): il riquadro del sistema dove Electron lo ha, se no l'indirizzo negli appunti, detto
// con un avviso. Il riquadro solo per una voce che si chiama Condividi (MSG.SHARE_ADDRESS); una che dice «Copia» copia
// su ogni sistema (#3069.2): qui `copia`, nelle pagine SN_ACTIONS.copyUrlToClipboard. Prove: tests/unit/condividi.test.mjs.
'use strict';

require('../../shared/i18n');

const AVVISO = Object.freeze({ appunti: 'toast_copied', fallito: 'appunti_non_scritti' });

// Il riquadro di condivisione Electron lo dà solo su Mac (ShareMenu); su Windows e Linux non c'è.
function riquadroDelSistema(cosa, win, { piattaforma = process.platform, ShareMenu = null } = {}) {
  if (piattaforma === 'darwin') {
    const Menu = ShareMenu || require('electron').ShareMenu;
    if (!Menu || !win || (typeof win.isDestroyed === 'function' && win.isDestroyed())) return false;
    try { new Menu(cosa).popup({ browserWindow: win }); return true; } catch (_) { return false; }
  }
  return false;
}

// `scrivi(url)` mette l'indirizzo negli appunti e dice se ci è riuscito. `avviso` è la chiave i18n da mostrare.
async function copia(url, { scrivi } = {}) {
  let ok = false;
  try { ok = !!(await scrivi(url)); } catch (_) { ok = false; }
  return ok ? { esito: 'appunti', avviso: AVVISO.appunti } : { esito: 'fallito', avviso: AVVISO.fallito };
}

// Una copia fatta da un menu del main non è mai muta. L'esito si legge nella barra della finestra, che c'è anche quando
// la pagina o il menu di Filo dentro di lei non funzionano; una finestra senza barra (un accesso) lo mostra nella pagina.
async function copiaDicendolo(fa, { win = null, wc = null, detto = '' } = {}) {
  const { esito, avviso } = await copia('', { scrivi: fa });
  const text = (esito === 'appunti' && detto) || globalThis.SN_I18N.t(avviso);
  if (win && !win.isDestroyed() && (win._filoTabs || !wc)) {
    win.webContents.send('shell:toast', { text, opts: { unica: 'copia-dal-menu', tipo: 'indirizzo_copiato' } });
  } else if (wc && !wc.isDestroyed()) {
    require('./impostazioniPerOrigine').spingiAllaScheda(wc, { type: globalThis.SN_MSG.MSG.SHOW_TOAST, text, tipo: 'indirizzo_copiato' }, { inVista: true });
  }
  return esito === 'appunti';
}

// Aperto il riquadro, `avviso` è vuoto: lì risponde il sistema.
async function condividi(url, { win = null, scrivi, piattaforma, ShareMenu } = {}) {
  if (riquadroDelSistema({ urls: [url] }, win, { piattaforma, ShareMenu })) return { esito: 'riquadro', avviso: '' };
  return copia(url, { scrivi });
}

// Un file del computer si manda lui: il suo indirizzo fuori da qui non apre niente. Senza riquadro lo si mostra già
// scelto nella sua cartella, pronto da allegare o trascinare (`mostra`).
function condividiFile(percorso, { win = null, mostra, piattaforma, ShareMenu } = {}) {
  if (riquadroDelSistema({ filePaths: [percorso] }, win, { piattaforma, ShareMenu })) return { esito: 'riquadro' };
  mostra(percorso);
  return { esito: 'cartella' };
}

module.exports = { condividi, condividiFile, copia, copiaDicendolo, riquadroDelSistema, AVVISO };
