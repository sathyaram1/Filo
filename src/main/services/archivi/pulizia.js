// Quando se ne vanno le copie aperte da dentro un archivio (#3496): quelle di un archivio con password alla chiusura
// delle sue schede, quelle dell'incognito con la finestra, le altre dopo qualche giorno. Una copia nell'Editor con una
// modifica in sospeso resta sempre.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const R = require('./registro');
const Testi = require('./testi');
const { dentro } = require('../dentroCartella');

const togliCartella = (dir) => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} };
const cartelle = () => { try { return fs.readdirSync(R.cartellaCopie()); } catch (_) { return []; } };

/** Toglie le copie vecchie, tranne quelle in una scheda, e quelle aperte nell'Editor: ci può essere una modifica in sospeso. */
async function pulisci({ giorni = 7 } = {}) {
  let aperti = [];
  try { aperti = [...(await require('../fileCodice').elenco()).map((f) => f.percorso), ...(await inVista()).file]; } catch (_) {}
  for (const n of cartelle()) {
    const dir = path.join(R.cartellaCopie(), n);
    if (R.orfana(n) && !R.eModificata(dir)) { togliCartella(dir); continue; }
    try {
      const st = await fs.promises.stat(dir);
      if (!n.startsWith('incognito-') && Date.now() - st.mtimeMs < giorni * 86400000) continue;
      if (aperti.some((p) => dentro(dir, p))) continue;
      await fs.promises.rm(dir, { recursive: true, force: true });
    } catch (_) {}
  }
}

// Cosa mostrano le schede di tutte le finestre: gli archivi aperti (col loro primo) e i file del disco.
async function inVista() {
  const archivi = new Set();
  const file = [];
  for (const w of require('electron').BrowserWindow.getAllWindows()) {
    const tabs = (!w.isDestroyed() && w._filoTabs && w._filoTabs.tabs) || [];
    for (const t of tabs) {
      const url = String(t.url || '');
      if (url.startsWith('file:')) { file.push(require('../fileDelComputer').percorsoDi(url)); continue; }
      const lettore = LETTORI[(/^filo:\/\/([a-z]+)\//.exec(url) || [])[1]];
      const q = lettore || url.startsWith(R.URL_PAGINA) ? new URL(url).searchParams : null;
      if (lettore && q.get('f')) file.push(await lettore(q.get('f'), w));
      else if (q && !lettore) { const v = await R.voce(q.get('id')); if (v) archivi.add(R.radice(v).id); }
    }
  }
  return { archivi, file: file.filter(Boolean) };
}
// Il file che una pagina di Filo sta mostrando, dal suo indirizzo.
const LETTORI = {
  editor: (id) => require('../fileCodice').percorsoDi(id),
  documento: async (id, w) => ((await require('../documentiAperti').voceDi(id, !!w._filoIncognito)) || {}).percorso,
  foglio: async (id, w) => { const F = require('../fogli'); return ((await F.voceDi(id, F.ambitoDi(w))) || {}).percorso; },
};

let attesa = null;
/** Una scheda si è chiusa: poco dopo, le copie degli archivi con password che nessuna scheda usa più se ne vanno. */
function schedaChiusa() {
  if (!R.protette.size || attesa) return;
  attesa = setTimeout(async () => {
    attesa = null;
    try {
      const x = await inVista();
      R.togliProtette(({ dir, radice, senzaScheda }) => senzaScheda || x.archivi.has(radice) || x.file.some((p) => dentro(dir, p)));
    } catch (e) { console.warn('[Filo] copie degli archivi:', e && e.message); }
  }, 1000);
  attesa.unref?.();
}

/** L'uscita di Filo: di un archivio con password non resta niente, tranne ciò che ha una modifica in sospeso. */
const allUscita = () => R.togliProtette();

function dimenticaAmbito(ambito) {
  if (!ambito) return;
  for (const id of R.dimenticaAmbito(ambito)) Testi.dimentica(id);
  // Un'altra finestra in incognito aperta riprende le copie dal suo archivio.
  for (const n of cartelle()) if (n.startsWith('incognito-')) togliCartella(path.join(R.cartellaCopie(), n));
}

module.exports = { pulisci, schedaChiusa, allUscita, dimenticaAmbito };
