// Le copie fatte negli altri programmi, e quelle dei siti che non passano da Filo, entrano nella cronologia (#2557).
// Electron non avvisa quando gli appunti cambiano: si guardano a intervalli, più radi se leggerli costa. Non scrive mai
// gli appunti e non li manda a nessuno. Prove: tests/unit/guardiaAppunti.test.mjs, tests/appunti-altri-programmi.spec.mjs.
'use strict';

const crypto = require('node:crypto');

const PASSO_MS = 1000;
// Una lettura non deve mai pesare: la pausa è almeno tante volte la sua durata (2% del tempo). I pixel di un'immagine
// senza testo si decodificano nel processo principale (55 ms in 4K): finché tipi e testo non cambiano si rileggono più di
// rado (ogni 11 secondi), e intanto una copia di altro si vede lo stesso al passo normale.
const RIPOSO = 50;
const RIPOSO_IMMAGINE = 200;
// Quanto può metterci una copia ad arrivare negli appunti dopo Ctrl+C: fin lì è ancora della scheda appena lasciata.
const LASCIATA_MS = 250;

// I segni con cui un gestore di password chiede di non conservare la copia, per sistema: il primo è quello che scrive Filo.
// Si guardano tutti ovunque: costa 0,2 ms.
const SEGNI = Object.freeze({
  win32: ['ExcludeClipboardContentFromMonitorProcessing'],
  darwin: ['org.nspasteboard.ConcealedType', 'org.nspasteboard.TransientType'],
  linux: ['x-kde-passwordManagerHint'],
});
const RISERVATI = Object.freeze(Object.values(SEGNI).flat());
const formatoDiSistema = (nome) => `electron application/osclipboard;format="${nome}"`;
/** Il segno di quel sistema, per la parola che Filo scrive e che nessuna cronologia deve tenere. */
const segnoRiservato = (piattaforma = process.platform) => formatoDiSistema((SEGNI[piattaforma] || SEGNI.linux)[0]);

const impronta = (parti) => {
  const h = crypto.createHash('sha1');
  for (const p of parti) { h.update(p); h.update('\u0000'); }
  return h.digest('hex');
};

const { daVoci, eImmagine } = require('./immagineAppunti');
const haImmagine = (tipi) => tipi.some(eImmagine);
const dataUrlDi = (img) => (img ? `data:${img.tipo};base64,${img.byte.toString('base64')}` : '');

/** La voce di cronologia di ciò che c'è negli appunti; `img` è { tipo, byte }, se chi chiama li ha già letti. */
async function voceDi(f, img = null) {
  const html = f.tipi.includes('text/html') ? await f.html() : '';
  const d = globalThis.SN_FORME.leggi({ testo: f.testo, html, immagine: haImmagine(f.tipi) });
  if (d.cosa === 'immagine') {
    const dataUrl = dataUrlDi(img || await f.immagine());
    if (dataUrl) return { type: 'image', dataUrl, description: '', html: d.html };
  }
  return f.testo ? { type: 'text', text: f.testo, html: d.html } : null;
}

/**
 * `amb`: { foto() → { tipi, testo, html(), immagine() → { tipo, byte } | null }, riservati(), dove(win) → { da, incognito,
 * filo }, registra(voce, dove), adesso(), fra(fn, ms) → annulla }.
 */
function crea(amb) {
  let scelta = 'spenta';
  let vista = null; // { segno, pixel }; null: il primo sguardo prende nota e non registra (ciò che c'era prima non è una copia nuova)
  let versione = 0;
  let scrivendo = 0;
  let inCorso = null;
  let annulla = null;
  let passo = PASSO_MS;
  let prossimiPixel = 0;
  let lasciato = null; // la scheda o la finestra appena lasciata: fino a LASCIATA_MS dopo, ciò che arriva negli appunti è suo

  const segnoDi = (f) => impronta([f.tipi.join('|'), f.testo]);
  // Senza testo due immagini diverse si distinguono solo dai pixel.
  const soloImmagine = (f) => !f.testo && haImmagine(f.tipi);
  async function pixelDi(f) {
    if (!soloImmagine(f)) return { img: null, pixel: '' };
    const t0 = amb.adesso();
    const img = await f.immagine();
    prossimiPixel = amb.adesso() + (amb.adesso() - t0) * RIPOSO_IMMAGINE;
    return { img, pixel: img ? impronta([img.byte]) : '' };
  }

  async function giro(dove, subito) {
    if (scrivendo) return;
    const mia = versione;
    const t0 = amb.adesso();
    const f = await amb.foto();
    const segno = segnoDi(f);
    passo = Math.max(PASSO_MS, (amb.adesso() - t0) * RIPOSO);
    const stessoSegno = !!vista && vista.segno === segno;
    if (stessoSegno && !(soloImmagine(f) && (subito || amb.adesso() >= prossimiPixel))) return;
    const { img, pixel } = await pixelDi(f);
    if (versione !== mia || (stessoSegno && vista.pixel === pixel)) return;
    const prima = vista;
    vista = { segno, pixel };
    if (prima === null || (scelta === 'filo' && !dove.filo)) return;
    // Prima e dopo aver letto: un gestore può mettere il segno un attimo dopo il testo.
    if (await amb.riservati(f)) return;
    const voce = await voceDi(f, img);
    if (!voce || versione !== mia || (await amb.riservati(null))) return;
    await amb.registra(voce, dove);
  }

  const doveOra = () => (lasciato ? lasciato.dove : amb.dove(null));

  // Un giro alla volta; chi arriva durante un giro ne aspetta uno suo, col suo «dove».
  // `subito`: anche i pixel, che a riposo si rileggono di rado.
  function guarda(dove, { subito = false } = {}) {
    if (scelta === 'spenta') return Promise.resolve();
    const lavoro = () => giro(dove || doveOra(), subito).catch((e) => console.warn('[appunti] guardia:', e?.message || e));
    const p = (inCorso || Promise.resolve()).then(lavoro);
    inCorso = p;
    p.then(() => { if (inCorso === p) inCorso = null; });
    return p;
  }

  // Una copia ci mette un attimo ad arrivare negli appunti: si guarda subito e di nuovo dopo LASCIATA_MS.
  function lascia(win, subito) {
    if (scelta === 'spenta') return Promise.resolve();
    if (!lasciato) {
      const qui = { dove: amb.dove(win) };
      lasciato = qui;
      amb.fra(() => { lasciato = null; return guarda(qui.dove, { subito }); }, LASCIATA_MS);
    }
    return guarda(lasciato.dove, { subito });
  }

  function programma() {
    if (annulla) annulla();
    annulla = null;
    if (scelta === 'spenta') return;
    annulla = amb.fra(async () => {
      const dove = doveOra();
      if (scelta === 'tutti' || dove.filo) await guarda(dove);
      programma();
    }, passo);
  }

  return {
    /** L'impostazione: accesa di nuovo, ciò che sta negli appunti in quel momento non è una copia nuova. */
    segui(nuova) {
      if (nuova === scelta) return;
      const eraSpenta = scelta === 'spenta';
      scelta = nuova;
      if (eraSpenta) { vista = null; guarda(); }
      programma();
    },
    /** La finestra davanti perde il fuoco o si chiude: ciò che è cambiato fin qui è stato copiato in `win`. */
    fuocoPerso: (win) => lascia(win, true),
    /** Filo lo riprende: ciò che è cambiato viene da fuori, salvo passare da una finestra di Filo all'altra. */
    fuocoPreso: () => guarda(lasciato ? lasciato.dove : { da: 'programma', incognito: false, filo: false }, { subito: true }),
    /** La scheda davanti sta per cambiare, chiudersi o andare altrove: ciò che è appena stato copiato lì resta suo. */
    lasciata: (win) => lascia(win, false),
    /** Una scrittura di Filo: la sua voce la registra chi la fa, la guardia la dà per vista. */
    async mentreScrivo(fn) {
      scrivendo++;
      versione++;
      try { return await fn(); } finally {
        if (scelta !== 'spenta') try { const f = await amb.foto(); vista = { segno: segnoDi(f), pixel: (await pixelDi(f)).pixel }; } catch (_) {}
        versione++;
        scrivendo--;
      }
    },
    guarda,
    get passo() { return passo; },
  };
}

async function fotoDiSistema() {
  const { clipboard } = require('electron');
  const voci = await clipboard.read();
  const tipi = voci.flatMap((v) => v.types).map(String).sort();
  return {
    tipi,
    testo: tipi.length ? String((await clipboard.readText()) || '') : '',
    html: async () => { const v = voci.find((x) => x.types.includes('text/html')); return v ? (await v.getType('text/html')).text() : ''; },
    immagine: () => daVoci(voci),
  };
}

/** Negli appunti di adesso c'è il segno di un gestore di password? */
async function riservati(foto = null) {
  if (foto && foto.tipi.some((t) => RISERVATI.some((r) => t.includes(r)))) return true;
  const { clipboard } = require('electron');
  const c = await Promise.all(RISERVATI.map(async (r) => { try { return !!(await clipboard.has(formatoDiSistema(r))); } catch (_) { return false; } }));
  return c.some(Boolean);
}

/** L'origine di una copia fatta in Filo: il sito della scheda davanti, o Filo stesso. */
function origineDi(url) {
  try {
    const u = new URL(String(url || ''));
    return /^https?:$/.test(u.protocol) && u.hostname ? `sito:${u.hostname.replace(/^www\./, '')}` : 'filo';
  } catch (_) { return 'filo'; }
}

function doveSiamo(win) {
  const { BrowserWindow } = require('electron');
  const w = win || BrowserWindow.getFocusedWindow();
  if (!w) return { da: 'programma', incognito: false, filo: false };
  // Chiusa mentre si copiava: di una finestra in incognito non resta niente, nemmeno sul disco.
  if (w.isDestroyed && w.isDestroyed()) return { da: 'filo', incognito: !!w._filoIncognito, filo: true, win: w };
  let url = '';
  try {
    const schede = w._filoTabs;
    const t = schede ? schede.tabs.find((x) => x.id === schede.activeId) : null;
    const wc = t ? t.view.webContents : (schede ? null : w.webContents);
    // La pagina che si vede: durante una navigazione getURL() dice già quella in arrivo.
    url = wc ? (wc.mainFrame && wc.mainFrame.url) || wc.getURL() : '';
  } catch (_) { url = ''; }
  const { incognitoDi } = require('../mittente');
  let incognito = false;
  try { incognito = !!incognitoDi(w.webContents, w); } catch (_) { incognito = !!w._filoIncognito; }
  return { da: origineDi(url), incognito, filo: true, win: w };
}

async function registraIn(voce, dove, via) {
  // Adesso, non quando si è copiato: la finestra può essersi chiusa mentre si leggevano gli appunti.
  if (dove.incognito && dove.win && dove.win.isDestroyed && dove.win.isDestroyed()) return null;
  const Storage = require('../shim/storage');
  const scrivi = () => require('./cronologiaAppunti').aggiungi(voce, { via, da: dove.da });
  return dove.incognito ? Storage.runIncognito(scrivi) : Storage.runNormale(scrivi);
}

let diFilo = null;
function perFilo() {
  if (!diFilo) {
    diFilo = crea({
      foto: fotoDiSistema, riservati, dove: doveSiamo, registra: (voce, dove) => registraIn(voce, dove, 'guardia'), adesso: () => performance.now(),
      fra: (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return () => clearTimeout(t); },
    });
  }
  return diFilo;
}

/** Vedi `lasciata` di crea(): `tab` è la scheda che se ne va, e conta solo se è quella davanti. Con Filo dietro un altro
 * programma, una scheda che cambia da sola non ha copiato niente. */
function lasciata(win, tab) {
  try {
    if (!diFilo || !tab || win._filoTabs.activeId !== tab.id) return;
    if (require('electron').BrowserWindow.getFocusedWindow() === win) diFilo.lasciata(win);
  } catch (e) { console.warn('[appunti] scheda lasciata:', e?.message || e); }
}

let avviata = false;
function seguiImpostazioni(s) {
  const g = perFilo();
  if (!avviata) {
    avviata = true;
    const { app, BrowserWindow } = require('electron');
    // Una finestra distrutta non dice sempre di aver perso il fuoco: senza guardare alla chiusura, l'ultima copia fatta in
    // incognito finirebbe alla finestra che viene davanti dopo, cioè nella cronologia normale.
    let davanti = BrowserWindow.getFocusedWindow();
    const segui = (win) => {
      const via = () => { if (davanti === win) g.fuocoPerso(win); };
      win.on('close', via);
      win.on('closed', via);
    };
    BrowserWindow.getAllWindows().forEach(segui);
    app.on('browser-window-created', (_e, win) => segui(win));
    app.on('browser-window-blur', (_e, win) => { if (davanti === win) davanti = null; g.fuocoPerso(win); });
    app.on('browser-window-focus', (_e, win) => { davanti = win; g.fuocoPreso(); });
  }
  g.segui(globalThis.SN_CONST.sceltaAppunti(s && s.cronologiaAppunti));
}

module.exports = {
  crea, seguiImpostazioni, lasciata, fotoDiSistema, riservati, segnoRiservato, origineDi, voceDi, haImmagine, dataUrlDi, SEGNI, RISERVATI, PASSO_MS,
  /** Un incolla in quella finestra: la voce è ciò che gli appunti hanno, non la forma incollata. Da dove viene non si sa. */
  incollata: (voce, win) => registraIn(voce, { ...doveSiamo(win), da: '' }, 'paste'),
  mentreScrivo: (fn) => perFilo().mentreScrivo(fn),
  /** La voce di una copia fatta da Filo in quella finestra (o in quella davanti). */
  registra: (voce, win = null) => registraIn(voce, doveSiamo(win), ''),
};
