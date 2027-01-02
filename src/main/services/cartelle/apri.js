// Portare l'utente a una cartella nell'app File (#4486), e aprire un file dall'app: in Filo, o col suo programma. Di qui
// passa ogni «Mostra nella cartella» di Filo. Prove: tests/file-app.spec.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Posti = require('./posti');

const HOME = /^filo:\/\/(newtab|dashboard)\//i;
const shell = () => require('electron').shell;
const davanti = (win) => { const t = win && !win.isDestroyed() && win._filoTabs; return t ? t.tabs.find((x) => x.id === t.activeId) || null : null; };

function finestra(win) {
  if (win && !win.isDestroyed() && win._filoTabs) return win;
  const { BrowserWindow } = require('electron');
  if (!BrowserWindow) return null;
  const tutte = BrowserWindow.getAllWindows().filter((w) => w._filoTabs && !w.isDestroyed());
  const f = BrowserWindow.getFocusedWindow();
  return tutte.find((w) => w === f || (f && f.getParentWindow && f.getParentWindow() === w)) || tutte[0] || null;
}

async function accesa() {
  try { const s = await globalThis.SN_STORAGE.getSettings(); return !(s.appFile && s.appFile.attiva === false); } catch (_) { return true; }
}

/** L'indirizzo di una home con File aperto su `dir`. */
const indirizzo = (dir, scelti = []) => `filo://newtab/?${new URLSearchParams([['file', dir], ...scelti.map((p) => ['scelto', path.basename(p)])])}`;

/** Apre File su `dir` coi file `scelti`: nella home che si ha davanti, se no in una scheda nuova. */
function vai(dir, { scelti = [], win = null, nuova = false } = {}) {
  const w = finestra(win);
  if (!w) return false;
  const t = davanti(w);
  if (t && !nuova && HOME.test(t.url || '')) {
    try { t.view.webContents.mainFrame.send('filo:broadcast', { type: globalThis.SN_MSG.MSG.CARTELLE_VAI, p: dir, scelti }); return true; } catch (_) {}
  }
  w._filoTabs.openTab(indirizzo(dir, scelti), { origine: { tipo: 'filo', gesto: true } });
  return true;
}

/**
 * «Mostra nella cartella»: la cartella in File col file scelto. Dove File non entra, o è spento, il programma del
 * computer: meglio uscire che restare fermi. Non esegue mai niente, nemmeno un .app.
 */
async function mostra(percorso, win = null) {
  const p = path.resolve(String(percorso || ''));
  const dir = path.dirname(p);
  let qui = false;
  try { qui = !Posti.chiusa(dir) && !Posti.chiusa(fs.realpathSync(dir)) && fs.statSync(dir).isDirectory(); } catch (_) {}
  if (qui && await accesa() && vai(dir, { scelti: [p], win })) return true;
  shell().showItemInFolder(p);
  return true;
}
/** «Apri la cartella»: la cartella stessa. → false se non si è aperta. */
async function cartella(dir, win = null, opz = {}) {
  const p = path.resolve(String(dir || ''));
  // Su Mac aprire una cartella .app lancia il programma, e il percorso può averlo scritto un modello: la si mostra.
  if (/\.app$/i.test(p)) { shell().showItemInFolder(p); return true; }
  if (!Posti.chiusa(p) && await accesa() && vai(p, { win, ...opz })) return true;
  return !(await shell().openPath(p));
}

const CHIUSE = { rete: 'sta su un altro computer', filo: 'è un file interno di Filo', sistema: 'è del sistema' };
const senzaProgramma = { ok: false, frase: 'Il computer non ha un programma per aprire questo file.' };

/** Apre un file: in Filo se lo sa mostrare, se no col suo programma. `fuori`: subito col programma. */
async function file(p, win, { fuori = false, confermato = false } = {}) {
  const no = Posti.chiusa(p);
  if (no) return { ok: false, frase: `Da qui non si apre: ${CHIUSE[no]}.` };
  try { await fs.promises.stat(p); } catch (_) { return { ok: false, frase: 'Questo file non c’è più.' }; }
  const FD = require('../fileDelComputer');
  if (!fuori && !/\.app$/i.test(p)) {
    const url = FD.indirizzoDi(p);
    const g = await FD.giudica(url);
    const inFilo = g.ok || (g.motivo === 'tipo' && ((await FD.lettoreDi(p, {})) || FD.diDocumento(g) || await FD.perIlLettore(g)));
    if (inFilo) { const r = await FD.apriDaUnClic(win, url); if (!r || r.ok !== false) return { ok: true }; }
    const r = await require('../archivi/contenuto').apri(p, win);
    if (r.ok) return { ok: true };
    if (r.motivo !== 'programma') return { ok: false, frase: r.frase };
  }
  const E = globalThis.SN_ESEGUIBILI;
  const nome = path.basename(p);
  if (!confermato && (E.eEseguibile(nome) || /\.app$/i.test(nome))) {
    // Un programma arrivato da un sito fa la stessa domanda dei Download; uno che sta già sul computer parte, come ovunque.
    const DL = require('../downloads');
    const da = DL.provenienzaDi(p, DL.scopeOfWindow(win));
    if (da && DL.chiedeConferma(da.sito, da.incerto, da.servito)) {
      return { ok: false, conferma: { titolo: E.titoloApri(nome), testo: E.testoApri(nome, da.sito, da.incerto, da.servito) } };
    }
  }
  try { return (await shell().openPath(p)) ? senzaProgramma : { ok: true, fuori: true }; } catch (_) { return senzaProgramma; }
}

/** La cartella nel programma del computer, perché lo si chiede. */
async function esplora(p) {
  if (Posti.chiusa(p) === 'rete') return { ok: false, frase: 'Sta su un altro computer.' };
  return (await shell().openPath(p)) ? { ok: false, frase: 'Il computer non ha aperto la cartella.' } : { ok: true };
}

module.exports = { vai, mostra, cartella, file, esplora, indirizzo, accesa };
