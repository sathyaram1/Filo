// Gli elementi dei pannelli di destra delle app di Filo, letti e scritti da UN posto: la pagina manda la mossa, il main
// la mette in fila dietro la precedente e annuncia il risultato a tutte le pagine di Filo aperte.
// Regole: patterns/globale-nella-barra-contestuale-nel-tasto-destro.md

const { BrowserWindow } = require('electron');
const storage = require('../shim/storage');
const { spingiAllaScheda } = require('./impostazioniPerOrigine');
const { vistePerAnnunci } = require('../tabs/riservaNuovaScheda');

const CHIAVE = 'sn_pannelli_app';
// La collezione dell'Editor rispecchiata dalla pagina: da lì arrivano le configurazioni dei vecchi moduli (#1433).
const COLLEZIONE_EDITOR = 'filo.editor.collection';

const P = () => globalThis.SN_PANNELLI_APP;
const dellaMossaPrima = new Map();
let coda = Promise.resolve();

function inFila(lavoro) {
  const giro = coda.then(lavoro);
  coda = giro.catch(() => {});
  return giro;
}

async function tutti() {
  const out = await storage.get([CHIAVE]);
  const v = out && out[CHIAVE];
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

// La prima lettura porta dentro i vecchi moduli, una volta, dalla copia della collezione. Una copia senza moduli può
// essere più vecchia di quella della pagina: allora aspetta la pagina, che manda la sua (op 'migra').
async function leggiEMigra(app) {
  const salvati = await tutti();
  const stato = P().normalizza(app, salvati[app]);
  if (!stato || stato.migrato) return stato;
  let collezione = null;
  if (app === 'editor') {
    try { collezione = (await storage.get([COLLEZIONE_EDITOR]))[COLLEZIONE_EDITOR] || null; } catch (_) { collezione = null; }
  }
  const files = collezione && Array.isArray(collezione.files) ? collezione.files : [];
  if (!files.some((f) => f && Array.isArray(f.modules) && f.modules.length)) return stato;
  const migrato = P().migra(app, stato, collezione) || stato;
  await storage.set({ [CHIAVE]: { ...salvati, [app]: migrato } });
  // Migrato da una lettura che non è della pagina: senza annuncio lei resterebbe con le regolazioni di prima.
  annuncia(app, migrato);
  return migrato;
}

function leggi(app) {
  if (!P() || !P().catalogo(app)) return Promise.resolve(null);
  return inFila(() => leggiEMigra(app));
}

// op: { op: 'posa'|'togli'|'scambia'|'rimetti'|'configura'|'migra'|'conosci', id, primaDi?, con?, config? }; per un'app a griglia quelle di
// mossaGriglia (src/shared/pannelliApp.js). null se la mossa non vale (elemento ignoto, già fuori).
async function modifica(app, op) {
  if (!P() || !P().catalogo(app) || !op || typeof op !== 'object') return null;
  const esito = await inFila(async () => {
    const prima = await leggiEMigra(app);
    const id = String(op.id || '');
    let dopo = null;
    // «Annulla» a parole: la griglia di prima dell'ultima mossa, che non è di chi l'ha fatta (il mouse, la chat).
    const chiave = `${storage.inIncognito() ? 'incognito ' : ''}${app}`;
    if (P().catalogo(app).ospite) dopo = op.op === 'blocca' ? { ...prima, bloccato: op.bloccato === true } : null;
    else if (op.op === 'conosci') dopo = { ...prima, conosciuta: true };
    else if (P().catalogo(app).griglia && op.op === 'annulla') dopo = P().mossaGriglia(app, prima, { op: 'disponi', griglia: dellaMossaPrima.get(chiave) });
    else if (P().catalogo(app).griglia) dopo = P().mossaGriglia(app, prima, { ...op, id });
    else if (op.op === 'posa') dopo = P().posa(app, prima, id, op.primaDi ? String(op.primaDi) : null);
    else if (op.op === 'scambia') dopo = P().scambia(app, prima, id, String(op.con || op.primaDi || ''));
    else if (op.op === 'togli') dopo = P().togli(app, prima, id);
    else if (op.op === 'rimetti') dopo = P().rimetti(app, prima);
    else if (op.op === 'configura') dopo = P().configura(app, prima, id, op.config);
    else if (op.op === 'migra') dopo = P().migraConfig(app, prima, op.config);
    if (!dopo) return { stato: prima, prima, cambiato: false, valida: false };
    if (JSON.stringify(dopo) === JSON.stringify(prima)) return { stato: prima, prima, cambiato: false, valida: true };
    const salvati = await tutti();
    await storage.set({ [CHIAVE]: { ...salvati, [app]: dopo } });
    if (prima.griglia && op.op !== 'blocca' && op.op !== 'conosci')dellaMossaPrima.set(chiave, prima.griglia);
    if (P().catalogo(app).ospite) require('./carteHome').ricordaLucchetto(prima.bloccato);
    return { stato: dopo, prima, cambiato: true, valida: true };
  });
  if (esito.cambiato) annuncia(app, esito.stato);
  return esito;
}

// Il cartellino riacceso riparte per tutti i tipi di contenuto.
async function dimenticaConosciute() {
  const cambiati = await inFila(async () => {
    const salvati = await tutti();
    const apps = Object.keys(salvati).filter((a) => P().catalogo(a) && salvati[a] && salvati[a].conosciuta);
    if (!apps.length) return [];
    const dopo = { ...salvati };
    for (const a of apps) { dopo[a] = { ...salvati[a] }; delete dopo[a].conosciuta; }
    await storage.set({ [CHIAVE]: dopo });
    return apps.map((a) => [a, P().normalizza(a, dopo[a])]);
  });
  for (const [a, stato] of cambiati) annuncia(a, stato);
}

// A ogni pagina di Filo aperta, in ogni finestra: un pannello con la copia vecchia, alla prima mossa, la riscriverebbe.
function annuncia(app, stato) {
  const tipo = globalThis.SN_MSG?.MSG?.PANNELLO_APP_CAMBIATO || 'pannello_app_cambiato';
  const soloFilo = (url) => String(url || '').startsWith('filo://');
  // In incognito i cambi restano nella sua memoria: le finestre normali non li devono vedere, né il contrario.
  const incognito = !!storage.inIncognito();
  for (const win of BrowserWindow.getAllWindows()) {
    const tabs = win && !win.isDestroyed() && win._filoTabs;
    if (!tabs || !!win._filoIncognito !== incognito) continue;
    for (const { wc, inVista } of vistePerAnnunci(tabs)) {
      try { spingiAllaScheda(wc, { type: tipo, app, stato }, { inVista, soloFrame: soloFilo }); } catch (_) {}
    }
  }
  // Il lettore video non è una pagina di Filo: è la scheda del video, anche sull'indirizzo di un sito.
  if (app === 'video') require('./lettoreVideo').aiLettori({ type: tipo, app, stato });
  try { require('../shortcuts').seguiPannelli(); } catch (_) {}
}

module.exports = { leggi, modifica, dimenticaConosciute, annuncia, CHIAVE, COLLEZIONE_EDITOR };
