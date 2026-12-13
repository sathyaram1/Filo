// Condividi un indirizzo (#3069.5): il riquadro del sistema dove Electron lo ha, se no l'indirizzo negli appunti, detto
// con un avviso. La regola vive solo qui: le pagine (MSG.SHARE_ADDRESS) e l'avviso del sito pericoloso la chiamano.
// Prove: tests/unit/condividi.test.mjs, tests/condividi-indirizzo.spec.mjs.
'use strict';

const AVVISO = Object.freeze({ copiato: 'toast_copied', non_copiato: 'appunti_non_scritti' });

// Il riquadro di condivisione Electron lo dà solo su Mac (ShareMenu); su Windows e Linux non c'è.
function riquadroDelSistema(url, win, { piattaforma = process.platform, ShareMenu = null } = {}) {
  if (piattaforma === 'darwin') {
    const Menu = ShareMenu || require('electron').ShareMenu;
    if (!Menu || !win || (typeof win.isDestroyed === 'function' && win.isDestroyed())) return false;
    try { new Menu({ urls: [url] }).popup({ browserWindow: win }); return true; } catch (_) { return false; }
  }
  return false;
}

// `scrivi(url)` mette l'indirizzo negli appunti e dice se ci è riuscito. `avviso` è la chiave i18n da mostrare,
// vuota quando si è aperto il riquadro: lì risponde il sistema.
async function condividi(url, { win = null, scrivi, piattaforma, ShareMenu } = {}) {
  if (riquadroDelSistema(url, win, { piattaforma, ShareMenu })) return { esito: 'riquadro', avviso: '' };
  let ok = false;
  try { ok = !!(await scrivi(url)); } catch (_) { ok = false; }
  return ok ? { esito: 'copiato', avviso: AVVISO.copiato } : { esito: 'non_copiato', avviso: AVVISO.non_copiato };
}

module.exports = { condividi, riquadroDelSistema, AVVISO };
