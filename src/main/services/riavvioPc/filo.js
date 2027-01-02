// La parte di Filo nel riavvio del computer (#4308): cosa non tornerebbe, e il salvataggio prima di spegnere. Cosa si perde lo
// dice l'elenco di chi aggiorna Filo da solo (src/main/impedimentiAggiornamento.js): un caso nuovo va scritto lì.
// Windows che si spegne non fa passare Filo dalla sua uscita normale: ciò che quella scrive si scrive qui, e si controlla.
'use strict';

const fs = require('node:fs');

const Storage = () => require('../../shim/storage');
const finestre = () => require('electron').BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w._filoTabs);
const schede = () => finestre().flatMap((w) => w._filoTabs.tabs.map((t) => ({ w, t })));
const prova = (fn, altrimenti) => { try { return fn(); } catch (_) { return altrimenti; } };

/** Cosa si sente o si vede nelle schede, e quante finestre in incognito si chiuderebbero. */
function fatti() {
  const { suona, riprende } = require('../../tabs/mediaInUso');
  const tutte = schede();
  return {
    incognito: finestre().filter((w) => w._filoIncognito).length,
    suona: tutte.some(({ t }) => suona(t)),
    ascolta: tutte.some(({ t }) => prova(() => riprende(t), true)),
  };
}

/** Ciò che in Filo si perde o si interrompe. Il testo che torna da solo non conta. */
function perse(o) {
  const { impedimenti, FONTI } = require('../../impedimentiAggiornamento');
  return impedimenti(FONTI, { tornano: true, ...o });
}

const principale = () => finestre().find((w) => !w._filoIncognito) || null;
const quanteSchede = () => { const w = principale(); return w ? w._filoTabs.tabs.length : 0; };
/** La finestra, i video fermi, l'audio tolto, la chat accanto: ciò che la sessione da sola non rimette. */
async function comeEra() {
  const w = principale();
  return w ? require('../../chiusuraPerAggiornare').comeEra(w) : null;
}

const TETTO_MS = 10000;
const conTetto = (p) => { let t; return Promise.race([Promise.resolve(p).then(() => true), new Promise((ok) => { t = setTimeout(() => ok(false), TETTO_MS); })]).finally(() => clearTimeout(t)); };
/** Tutto sul disco, con `altro` (lo stato del riavvio). Falso se qualcosa non c'è arrivato: allora non si riavvia. */
async function salva(altro) {
  const disco = Storage();
  const { congedaSchede } = require('../../tabs/chiusuraConCaselle');
  // Il congedo toglie l'audio alle pagine che aspetta: se poi il riavvio non parte, lo riprendono.
  const pagine = schede().map(({ t }) => t.view && t.view.webContents).filter((wc) => wc && prova(() => !wc.isDestroyed(), false));
  const muti = pagine.filter((wc) => prova(() => !wc.isAudioMuted(), false));
  for (const w of finestre()) prova(() => w._filoTabs.visite.scriviTutte());
  const attese = [...finestre().map((w) => prova(() => congedaSchede(w._filoTabs), null)), Promise.resolve().then(() => globalThis.SN_IL_FILO.quandoFermo())].filter(Boolean);
  const tutto = await conTetto(Promise.all(attese)).catch(() => false);
  for (const wc of muti) prova(() => wc.setAudioMuted(false));
  if (!tutto) return false;
  // Ciò che una pagina tiene nella memoria del browser (le bozze di Chat pura e Ricorrenti) arriva sul disco solo così.
  for (const s of new Set(pagine.map((wc) => prova(() => wc.session, null)))) prova(() => s.flushStorageData());
  require('../testoDeiCampi').scriviSubito();
  const w = principale();
  const aperte = w && w._filoTabs.statoPerLUscita();
  const chiave = globalThis.SN_CONST.STORAGE_KEYS.OPEN_TABS;
  disco.setSync({ ...(aperte ? { [chiave]: aperte } : {}), ...altro });
  // setSync non dice se il disco ha rifiutato: si rilegge il file.
  const scritto = prova(() => JSON.parse(fs.readFileSync(disco.percorso(), 'utf8')), null);
  return !!scritto && Object.entries({ ...(aperte ? { [chiave]: aperte } : {}), ...altro }).every(([k, v]) => JSON.stringify(scritto[k]) === JSON.stringify(v));
}

module.exports = { fatti, perse, quanteSchede, comeEra, salva };
