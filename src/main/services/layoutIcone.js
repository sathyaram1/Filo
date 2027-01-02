// La disposizione delle icone (barra laterale, fila del tasto destro e i loro «Altro…») letta e scritta da UN posto:
// barra, menu delle schede, chat e annullo ci passano, e ogni scrittura si mette in fila dietro la precedente.
// Regole: patterns/globale-nella-barra-contestuale-nel-tasto-destro.md

const { BrowserWindow } = require('electron');
const storage = require('../shim/storage');
const Registro = require('./registroCambi');
const { spingiAllaScheda } = require('./impostazioniPerOrigine');
const { vistePerAnnunci } = require('../tabs/riservaNuovaScheda');

const CHIAVE = 'sn_icon_layout';

// Una coda per contesto: l'incognito scrive nella sua memoria, e non aspetta le finestre normali.
const code = { normale: Promise.resolve(), incognito: Promise.resolve() };

const D = () => globalThis.SN_DISPOSIZIONE_ICONE;
const nelContesto = (incognito, fn) => (incognito ? storage.runIncognito(fn) : fn());

function inFila(incognito, lavoro) {
  const k = incognito ? 'incognito' : 'normale';
  const giro = code[k].then(() => nelContesto(incognito, lavoro));
  code[k] = giro.catch(() => {});
  return giro;
}

// Riscrivere un salvato di prima nella forma di adesso non l'ha chiesto nessuno: non è un cambio (ESCLUSIONI.migrazione).
async function leggiEMigra() {
  const out = await storage.get(CHIAVE);
  const r = D().migra(out && out[CHIAVE]);
  if (r.scrivi) await Registro.con({ via: 'migrazione' }, () => storage.set({ [CHIAVE]: r.layout }));
  return r.layout;
}

function leggi({ incognito = false } = {}) {
  const giro = inFila(incognito, leggiEMigra);
  giro.then((l) => contaDisposizione(l, incognito), () => {});
  return giro;
}

// Dove arriva un'icona trascinata, nei nomi dei contatori (#1471): la fila del tasto destro è la «riga» di prima.
const DESTINAZIONE = Object.freeze({ bar: 'barra', basso: 'barra', secondary: 'altro_menu', fila: 'riga_menu', altro: 'altro_menu' });
// Le zone nei contatori di uno spostamento: quelle che esistevano quando sono nati (#1471).
const ZONA_CONTATA = (z) => (z === 'basso' ? 'bar' : z === 'bar' || z === 'secondary' ? z : /^(fila|altro):/.test(String(z)) ? 'primary' : '');

// `cambia(prima)` → la disposizione nuova, o null. `mossa` dice al registro dei cambi quale icona si è spostata.
async function riscrivi(cambia, { incognito = false, mossa = null } = {}) {
  const layout = await inFila(incognito, async () => {
    const prima = await leggiEMigra();
    const dopo = cambia(prima);
    if (!dopo || !D().valida(dopo)) return null;
    await Registro.conDettaglio(mossa ? { mossa } : {}, () => storage.set({ [CHIAVE]: dopo }));
    return dopo;
  });
  if (layout) annuncia(layout, { incognito });
  return layout;
}

// `via`: 'trascina', 'rimessa_nel_menu' (tasto destro su un'icona della barra) o 'chat'. `origine`: chi l'ha
// trascinata, per i contatori ('icona_barra', 'icona_menu'); niente se non è un trascinamento.
async function posa(drop, { incognito = false, via = 'trascina', origine = '' } = {}) {
  const d = drop || {};
  let da = '';
  let ferma = false;
  const layout = await riscrivi((prima) => {
    da = D().TUTTE.find((z) => Array.isArray(prima[z]) && prima[z].includes(d.id)) || '';
    const dopo = D().applicaPosa(prima, d);
    ferma = !!dopo && D().TUTTE.every((z) => String(prima[z] || '') === String(dopo[z] || ''));
    return dopo;
  }, { incognito, mossa: d.id || null });
  if (layout) {
    contaPosa(d, da, { incognito, via, origine, ferma });
    // Trascinata o chiesta alla chat, è la stessa azione nel filo (#1561).
    const parametri = { icona: d.id, ...D().doveDaZona(d.target), ...(d.beforeId ? { prima_di: d.beforeId } : {}) };
    try { require('./accaduti').azioneFatta('SPOSTA_ICONA', parametri, { eseguita: true }, { incognito }); } catch (_) {}
  }
  return layout;
}

// «Disposizione di partenza» e «Rimetti la mia» (#4318): prima di tornare a quella di partenza, la barra dell'utente si
// tiene da parte, anche per domani.
const CHIAVE_MIA = 'sn_icon_layout_mia';
const diPartenza = (l) => D().ZONE.every((z) => String(l[z]) === String(D().DEFAULT[z]));
async function laMia({ incognito = false } = {}) {
  const v = await nelContesto(incognito, () => storage.get(CHIAVE_MIA));
  return (v && v[CHIAVE_MIA]) || null;
}
// Torna { partenza, mia }: se la barra è quella di partenza, e se ce n'è una da rimettere.
async function sceltaBarra({ incognito = false } = {}) {
  const l = await leggi({ incognito });
  return { partenza: diPartenza(l), mia: !!(await laMia({ incognito })) };
}
async function ripristina({ incognito = false, mia = false } = {}) {
  const tenuta = mia ? await laMia({ incognito }) : null;
  if (mia && !tenuta) return null;
  let prima = null;
  const layout = await riscrivi((l) => {
    prima = l;
    return D().conBarra(l, tenuta || D().DEFAULT);
  }, { incognito });
  if (layout && !diPartenza(prima)) {
    const zone = Object.fromEntries(D().ZONE.map((z) => [z, prima[z]]));
    await nelContesto(incognito, () => storage.set({ [CHIAVE_MIA]: zone }));
  }
  return layout;
}

// ── L'ordine dall'uso (#2556) ────────────────────────────────────────────────────────────────────────────────────────
// I conti stanno solo qui, in un magazzino loro: niente li manda da nessuna parte. L'incognito non conta.
const CHIAVE_USI = 'sn_icon_usi';
const O = () => globalThis.SN_ORDINE_ICONE;
const leggiUsi = async () => O().statoDi((await storage.get(CHIAVE_USI))[CHIAVE_USI]);
const ordineAcceso = (settings) => globalThis.SN_CONST.opzioniMenuIcone(settings && settings.menuIcone).ordineUso;

// Un ordine che cambia da sé non l'ha scelto nessuno: non è un cambio del filo (ESCLUSIONI.migrazione).
async function riscriviOrdine(cambia) {
  const prima = await leggiEMigra();
  const dopo = cambia(prima);
  if (D().TUTTE.every((z) => String(prima[z]) === String(dopo[z]))) return null;
  await Registro.con({ via: 'migrazione' }, () => storage.set({ [CHIAVE]: dopo }));
  return dopo;
}

// Un'azione scelta nel tasto destro. Il ricalcolo parte dal primo uso di un giorno nuovo, mai due volte nello stesso.
async function usata(contesto, id, { incognito = false, adesso = new Date() } = {}) {
  const chiave = O().chiaveUso(String(contesto || ''), String(id || ''));
  if (!chiave || incognito) return false;
  const layout = await inFila(false, async () => {
    if (!ordineAcceso(await globalThis.SN_STORAGE.getSettings())) return null;
    const usi = O().conUso(await leggiUsi(), chiave);
    const giorno = O().giornoDi(adesso);
    const nuovo = O().daRicalcolare(usi, giorno) ? await riscriviOrdine((l) => O().riordina(l, usi)) : null;
    await storage.set({ [CHIAVE_USI]: { ...usi, giorno } });
    return nuovo;
  });
  if (layout) annuncia(layout, { ordine: true });
  return true;
}

// Spento, le icone non bloccate tornano all'ordine fisso; riacceso, ritrovano quello dei conti senza aspettare domani.
async function seguiImpostazioni(settings) {
  const acceso = ordineAcceso(settings);
  const layout = await inFila(false, () => storage.runNormale(async () => {
    const salvati = (await storage.get(CHIAVE_USI))[CHIAVE_USI];
    const spento = !!(salvati && salvati.spento);
    if (acceso === !spento) return null;
    const usi = await leggiUsi();
    await storage.set({ [CHIAVE_USI]: { ...usi, ...(acceso ? {} : { spento: true }) } });
    return riscriviOrdine((l) => (acceso ? O().riordina(l, usi) : O().diPartenza(l)));
  }));
  if (layout) annuncia(layout, { ordine: true });
}

// Torna i conti di prima, che `rimetti` riprende: azzerare si annulla.
async function azzeraUsi(rimetti = null) {
  const { prima, layout } = await inFila(false, () => storage.runNormale(async () => {
    const salvati = (await storage.get(CHIAVE_USI))[CHIAVE_USI] || {};
    const nuovi = rimetti ? O().statoDi(rimetti) : { conti: {}, giorno: O().giornoDi() };
    await storage.set({ [CHIAVE_USI]: { ...nuovi, ...(salvati.spento ? { spento: true } : {}) } });
    return { prima: O().statoDi(salvati), layout: await riscriviOrdine((l) => (salvati.spento ? l : rimetti ? O().riordina(l, nuovi) : O().diPartenza(l))) };
  }));
  if (layout) annuncia(layout, { ordine: true });
  if (rimetti) contiDiPrima = null;
  else if (Object.keys(prima.conti).length) contiDiPrima = prima;
  return prima;
}

// A chiederlo a Filo i conti di prima non viaggiano: li tiene il main, finché resta aperto.
let contiDiPrima = null;
async function rimettiUsi() {
  if (!contiDiPrima) return false;
  await azzeraUsi(contiDiPrima);
  return true;
}

// Dal menu di un'icona: ferma dov'è, o di nuovo dell'uso. Con l'ordine spento, sbloccarla la rimanda al suo posto.
async function blocca(id, si, { incognito = false } = {}) {
  const acceso = ordineAcceso(await globalThis.SN_STORAGE.getSettings());
  return riscrivi((prima) => {
    const dopo = D().conBlocco(prima, id, si);
    return dopo && !si && !acceso ? O().diPartenza(dopo) : dopo;
  }, { incognito });
}

// Le azioni di un contesto della fila non sono nel catalogo dei contatori: si conta solo il trascinamento. `ferma`:
// l'ordine non è cambiato, chi l'ha presa ci ha ripensato (#1471.2): un trascinamento annullato, nessuno spostamento.
function contaPosa({ id, target }, da, { incognito, via, origine, ferma = false }) {
  const K = globalThis.SN_CONTATORI_MAIN;
  if (!K) return;
  try {
    if (ferma) {
      if (origine) K.gesto('trascinamento', { da: origine, a: 'nessuna', esito: 'annullato' }, { incognito });
      return;
    }
    const a = ZONA_CONTATA(target);
    if (da && D().noto(id) && ZONA_CONTATA(da) && a) K.gesto('icona_spostata', { icona: id, da: ZONA_CONTATA(da), a, via }, { incognito });
    const dest = DESTINAZIONE[target] || DESTINAZIONE[String(target).split(':')[0]];
    if (origine && dest) K.gesto('trascinamento', { da: origine, a: dest, esito: 'posato' }, { incognito });
  } catch (_) {}
}

// Solo quella delle finestre normali: l'incognito non si conta.
function contaDisposizione(layout, incognito) {
  if (incognito || !layout) return;
  try { globalThis.SN_CONTATORI_MAIN?.disposizioneIcone?.(layout); } catch (_) {}
}

// Alle schede e alle barre delle finestre dello stesso tipo: un menu o una barra con la disposizione vecchia, al primo
// trascinamento, la riscriverebbe. `ordine`: cambiata dall'uso, un menu aperto la tiene per la prossima volta.
function annuncia(layout, { incognito = false, ordine = false } = {}) {
  contaDisposizione(layout, incognito);
  const tipo = globalThis.SN_MSG?.MSG?.ICON_LAYOUT_CHANGED || 'icon_layout_changed';
  for (const win of BrowserWindow.getAllWindows()) {
    const tabs = win && !win.isDestroyed() && win._filoTabs;
    if (!tabs || !!win._filoIncognito !== !!incognito) continue;
    for (const { wc, inVista } of vistePerAnnunci(tabs)) {
      try { spingiAllaScheda(wc, { type: tipo, layout, ...(ordine ? { ordine: true } : {}) }, { inVista }); } catch (_) {}
    }
    try { tabs.barra?.disposizione(layout); } catch (_) {}
  }
}

module.exports = { leggi, posa, sceltaBarra, ripristina, riscrivi, annuncia, usata, seguiImpostazioni, azzeraUsi, rimettiUsi, blocca, CHIAVE, CHIAVE_USI };
globalThis.SN_LAYOUT_ICONE = module.exports;
