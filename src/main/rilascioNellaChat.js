// Le immagini lasciate sulla fila delle schede o sulla barra laterale (#1623) vanno alla chat della scheda davanti, come
// se le avessero lasciate lì: la home nel suo campo, le altre pagine all'Aiuto. Legge dal disco solo per un rilascio
// della nostra interfaccia, e solo immagini; gli altri file si aprono (`consegna`).

'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { IMMAGINE_IN_LINEA: IN_LINEA } = require('./services/storiaAiuto');
require('../shared/tipiImmagine.js');
require('../shared/lettoreAudio.js');
require('../shared/lettoreVideo.js');

const CASA = /^filo:\/\/(newtab|dashboard)\b/i;

const allegati = () => globalThis.SN_CONST?.ALLEGATI_CHAT || {};
const tetto = () => allegati().tettoImmagineByte || 4 * 1024 * 1024;
const tettoLettura = () => allegati().tettoLetturaByte || 64 * 1024 * 1024;
const byteDi = (dataUrl) => Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4);

// `voci`: [{ nome, percorso }] dal disco, [{ nome, dataUrl }] per le immagini senza file (da un'altra finestra),
// [{ nome, altro: true }] per un file che non è un'immagine e non ha percorso. Sopra il tetto un file entra col
// percorso nella home, che lo sa aprire; all'Aiuto, o senza percorso, va l'immagine intera, e la chat la rimpicciolisce. Un file che non è
// un'immagine nella home entra col percorso come lasciato lì; all'Aiuto si conta, e il conto diventa un avviso.
// [{ nome, url }] è un'immagine presa da una pagina (#1623.1): la scarica `scarica`, e chi non arriva porta il motivo.
async function prepara(voci, { casa, scarica = null }) {
  const immagini = [];
  const file = [];
  let grandi = 0;
  let altri = 0;
  let nonScaricate = 0;
  let motivo = '';
  const lista = Array.isArray(voci) ? voci : [];
  // Gli scaricamenti partono insieme: l'attesa è quella del più lento, non la somma.
  const scaricate = lista.map((v) => (v && typeof v.url === 'string' && !v.percorso && scarica
    ? Promise.resolve(scarica(v.url)).catch(() => ({ ok: false })) : null));
  for (const [i, v] of lista.entries()) {
    const nome = v && typeof v.nome === 'string' ? v.nome.slice(0, 260) : '';
    const percorso = v && typeof v.percorso === 'string' ? v.percorso : '';
    if (scaricate[i]) {
      const esito = await scaricate[i];
      if (esito && esito.ok && IN_LINEA.test(String(esito.dataUrl || ''))) immagini.push({ dataUrl: esito.dataUrl, nome, percorso: '' });
      else {
        nonScaricate += 1;
        motivo = motivo || String((esito && esito.motivo) || '');
      }
      continue;
    }
    if (percorso) {
      if (!path.isAbsolute(percorso)) continue;
      const mime = globalThis.SN_TIPI_IMMAGINE.mimeDi(percorso);
      const st = await fs.stat(percorso).catch(() => null);
      if (!st || !st.isFile()) continue;
      if (!mime) {
        if (casa) file.push(percorso);
        else altri += 1;
        continue;
      }
      if (st.size > tetto() && (casa || st.size > tettoLettura())) {
        if (casa) file.push(percorso);
        else grandi += 1;
        continue;
      }
      const dati = await fs.readFile(percorso).catch(() => null);
      if (dati) immagini.push({ dataUrl: `data:${mime};base64,${dati.toString('base64')}`, nome: nome || path.basename(percorso), percorso: casa ? percorso : '' });
      continue;
    }
    if (v && v.altro === true) {
      if (!casa) altri += 1;
      continue;
    }
    const dataUrl = v && typeof v.dataUrl === 'string' ? v.dataUrl : '';
    if (!IN_LINEA.test(dataUrl)) continue;
    const byte = byteDi(dataUrl);
    if (byte > tettoLettura()) grandi += 1;
    else immagini.push({ dataUrl, nome, percorso: '' });
  }
  return { immagini, file, grandi, altri, nonScaricate, motivo };
}

// Quante immagini sono in arrivo: la chat ne mostra subito i segnaposti, prima di leggere o scaricare (#1623.4).
function inArrivo(voci, { casa }) {
  let n = 0;
  for (const v of Array.isArray(voci) ? voci : []) {
    if (!v || v.altro === true) continue;
    if (typeof v.percorso === 'string' && v.percorso) {
      if (globalThis.SN_TIPI_IMMAGINE.mimeDi(v.percorso)) n += 1;
      continue;
    }
    if (typeof v.url === 'string' || typeof v.dataUrl === 'string') n += 1;
  }
  return n;
}

let lotti = 0;

// Un video lasciato sulla fila, sulla barra o sulla home a riposo si apre nel suo lettore (#3491), uno per scheda.
async function apriVideo(win, percorsi) {
  const FD = require('./services/fileDelComputer');
  let aperti = false;
  for (const p of percorsi) aperti = (await FD.apriDaUnClic(win, FD.indirizzoDi(p))).ok || aperti;
  return aperti;
}

// Quanti audio lasciati insieme si aprono: ognuno è una scheda. Gli altri della cartella stanno già nella coda.
const AUDIO_MAX = 10;
const suoDelLettore = (p) => typeof p === 'string' && path.isAbsolute(p) && (globalThis.SN_LETTORE_AUDIO.eAudio(p) || globalThis.SN_LETTORE_AUDIO.eAudioMuto(p));

/** Gli audio lasciati nella finestra si aprono nel lettore (#3492): il primo davanti, gli altri dietro. */
async function audio(win, percorsi) {
  const F = require('./services/fileDelComputer');
  const suoi = (Array.isArray(percorsi) ? percorsi : []).filter(suoDelLettore);
  for (const [i, p] of suoi.slice(0, AUDIO_MAX).entries()) await F.apriDaUnClic(win, F.indirizzoDi(p), { attiva: i === 0 });
  if (suoi.length > AUDIO_MAX) {
    win.webContents.send('shell:toast', { text: `Aperti i primi ${AUDIO_MAX} audio di ${suoi.length}: gli altri della stessa cartella sono nella coda del lettore`, opts: { unica: 'rilascio-audio', tipo: 'audio_rilasciati' } });
  }
}

// Un PDF lasciato fuori da una casella si apre in una scheda, come con «Apri con» (#3490). Vero se ce n'era uno.
function apriPdf(win, percorsi) {
  const lista = (Array.isArray(percorsi) ? percorsi : [])
    .filter((p) => typeof p === 'string' && path.isAbsolute(p) && globalThis.SN_TIPI_IMMAGINE.ePdf({ percorso: p }));
  if (lista.length) require('./services/fileDelComputer').apriDalSistema(lista, win).catch(() => {});
  return lista.length > 0;
}

// Dalla fila delle schede o dalla barra laterale. Audio e video vanno nel loro lettore. File senza neanche un'immagine:
// l'utente li vuole aperti (#3494), con le regole di «Apri con». Torna se qualcosa è arrivato.
async function consegna(win, tutte) {
  const arrivate = Array.isArray(tutte) ? tutte : [];
  const daAprire = win ? arrivate.filter((v) => v && suoDelLettore(v.percorso)) : [];
  if (daAprire.length) await audio(win, daAprire.map((v) => v.percorso));
  const tabs = win && win._filoTabs;
  const video = arrivate.filter((v) => v && typeof v.percorso === 'string' && path.isAbsolute(v.percorso) && globalThis.SN_LETTORE_VIDEO.eVideo(v.percorso));
  const aperti = tabs ? await apriVideo(win, video.map((v) => v.percorso)) : false;
  const lista = arrivate.filter((v) => !daAprire.includes(v) && !video.includes(v));
  if (!lista.length) return daAprire.length > 0 || aperti;
  const fogli = await soloFogli(lista);
  if (fogli && await require('./services/fogli').apriInSchede(fogli, win)) return true;
  const file = lista.map((v) => (v && typeof v.percorso === 'string' && path.isAbsolute(v.percorso) ? v.percorso : '')).filter(Boolean);
  if (file.length && !inArrivo(lista, { casa: false })) {
    await require('./services/fileDelComputer').apriDalSistema(file.slice(0, 50), win);
    return true;
  }
  const tab = tabs && tabs.tabs.find((t) => t.id === tabs.activeId);
  return allaScheda(tab, lista, { incognito: !!(win && win._filoIncognito) });
}

// Solo fogli di calcolo: sulla fila delle schede chiedono una scheda, non la chat (#3495). In mezzo ad altri file seguono loro.
async function soloFogli(voci) {
  const percorsi = (Array.isArray(voci) ? voci : []).map((v) => (v && typeof v.percorso === 'string' && path.isAbsolute(v.percorso) ? v.percorso : ''));
  if (!percorsi.length) return null;
  for (const p of percorsi) if (!p || !(await require('./services/fogli').inFilo(p))) return null;
  return percorsi;
}

// Da un riquadro incorporato in un sito, al pannello della sua pagina: solo immagini già lette, mai un percorso,
// che il main andrebbe a leggere per conto di un sito.
function dalRiquadro(tab, voci, { incognito = false } = {}) {
  const lette = (Array.isArray(voci) ? voci : []).map((v) => ({ nome: v && v.nome, dataUrl: v && v.dataUrl, altro: !!(v && v.altro === true) }));
  return allaScheda(tab, lette, { incognito });
}

// Il rilascio arrivato a una chat dal main (#1471.2): qui la pagina non vede l'evento, e lo conta chi consegna. Un
// indirizzo o un'immagine segnata `daPagina` viene da un sito; il resto sono file.
function contaRilascio(voci, casa, preso, incognito) {
  const lista = Array.isArray(voci) ? voci : [];
  if (!lista.length) return;
  const daPagina = lista.some((v) => v && (typeof v.url === 'string' || v.daPagina === true));
  const G = globalThis.SN_GESTI;
  const ev = G && G.rilascio(daPagina ? 'immagine' : 'file_disco', casa ? 'chat_home' : 'chat_aiuto', preso);
  try { if (ev) globalThis.SN_CONTATORI_MAIN?.gesto?.(ev.gesto, ev, { incognito }); } catch (_) {}
}

// Per conto di chi scarica un'immagine presa da una pagina senza il segno del suo dragstart: la scheda davanti.
function comeMittente(tab, wc) {
  let url = '';
  try { url = wc.getURL(); } catch (_) { url = ''; }
  return { wc, frame: wc.mainFrame || null, url, tab: { id: tab.id, url: tab.url || url } };
}

async function allaScheda(tab, voci, { incognito = false } = {}) {
  const wc = tab && tab.view && tab.view.webContents;
  if (!wc || wc.isDestroyed()) return false;
  let url = tab.url || '';
  try { url = wc.getURL() || url; } catch (_) {}
  const casa = CASA.test(url);
  const preso = await consegnaAllaScheda(tab, wc, casa, voci);
  contaRilascio(voci, casa, preso, incognito);
  return preso;
}

async function consegnaAllaScheda(tab, wc, casa, voci) {
  const tipo = globalThis.SN_MSG?.MSG?.CHAT_ALLEGA || 'chat_allega';
  const dove = casa ? 'casa' : 'aiuto';
  const manda = (dati) => { try { wc.mainFrame.send('filo:broadcast', { type: tipo, dove, ...dati }); return true; } catch (_) { return false; } };
  lotti += 1;
  const lotto = `m${lotti}`;
  const attese = inArrivo(voci, { casa });
  if (attese) manda({ lotto, attese });
  const scarica = (u) => require('./immagineTrascinata').scarica(u, comeMittente(tab, wc));
  const cosa = await prepara(voci, { casa, scarica });
  if (wc.isDestroyed()) return false;
  if (!cosa.immagini.length && !cosa.file.length && !cosa.grandi && !cosa.altri && !cosa.nonScaricate) {
    if (attese) manda({ lotto, fine: true });
    return false;
  }
  try { wc.focus(); } catch (_) {}
  return manda({ ...cosa, lotto, fine: true });
}

module.exports = { consegna, dalRiquadro, prepara, audio, apriVideo, apriPdf };
