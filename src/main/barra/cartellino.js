// Il cartellino della barra laterale si vede una volta sola in tutto (#4318): chi l'ha visto, o usa già la barra, non lo
// rivede finché non lo chiede (Preferenze, o «fammi rivedere il cartellino»).

const storage = require('../shim/storage');
const Registro = require('../services/registroCambi');

const CHIAVE = 'sn_barra_cartellino_visto';
let visto = null;
let lettura = null;

const scrivi = (v) => Registro.con({ via: 'migrazione' }, () => storage.set({ [CHIAVE]: v })).catch(() => {});

// Chi ha spostato un'icona o cambiato una preferenza della barra la conosce già.
async function laUsaGia() {
  const C = globalThis.SN_CONST;
  const s = await globalThis.SN_STORAGE.getSettings();
  const o = C.opzioniBarraLaterale(s && s.barraLaterale);
  const serie = C.opzioniBarraLaterale(null);
  if (Object.keys(serie).some((k) => o[k] !== serie[k])) return true;
  return !(await require('../services/layoutIcone').sceltaBarra()).partenza;
}

// Da sapere subito, senza aspettare: null finché non è stato letto.
function giaVisto() {
  if (visto === null && !lettura) {
    lettura = (async () => {
      const r = await storage.get(CHIAVE);
      if (r && typeof r[CHIAVE] === 'boolean') { visto = r[CHIAVE]; return; }
      visto = await laUsaGia();
      if (visto) await scrivi(true);
    })().catch(() => { visto = true; });
  }
  return visto;
}
const pronto = () => { giaVisto(); return lettura || Promise.resolve(); };

function segnaVisto() {
  if (visto === true) return;
  visto = true;
  lettura = Promise.resolve();
  scrivi(true);
}

// `false` scritto, non tolto: chi l'ha chiesto di nuovo lo rivede anche se usa già la barra.
function dimentica() {
  visto = false;
  lettura = Promise.resolve();
  return scrivi(false);
}

// Di nuovo il cartellino, chiesto da Preferenze o a parole: in ogni finestra, al prossimo sito o su quello davanti.
function rivedi() {
  dimentica();
  try {
    for (const w of require('electron').BrowserWindow.getAllWindows()) w._filoTabs?.barra?._forseInvito?.();
  } catch (_) {}
}

module.exports = { rivedi, giaVisto, pronto, segnaVisto, dimentica, CHIAVE };
