// Le copie fatte negli altri programmi, e quelle dei siti che non passano da Filo, entrano nella cronologia (#2557).
// Electron non avvisa quando gli appunti cambiano: si guardano a intervalli, più radi se leggerli costa. Non scrive mai
// gli appunti e non li manda a nessuno. Prove: tests/unit/guardiaAppunti.test.mjs, tests/appunti-altri-programmi.spec.mjs.
'use strict';

const crypto = require('node:crypto');

const PASSO_MS = 1000;
// Una lettura non deve mai pesare: la pausa è almeno tante volte la sua durata (2% del tempo col testo; un'immagine 4K
// senza testo si decodifica nel processo principale, 55 ms, e si riguarda ogni 11 secondi).
const RIPOSO = 50;
const RIPOSO_IMMAGINE = 200;

// I segni con cui un gestore di password chiede di non conservare la copia. Si guardano tutti ovunque: costa 0,2 ms.
const RISERVATI = Object.freeze([
  'ExcludeClipboardContentFromMonitorProcessing',
  'org.nspasteboard.ConcealedType',
  'org.nspasteboard.TransientType',
  'x-kde-passwordManagerHint',
]);
const formatoDiSistema = (nome) => `electron application/osclipboard;format="${nome}"`;

const impronta = (parti) => {
  const h = crypto.createHash('sha1');
  for (const p of parti) { h.update(p); h.update('\u0000'); }
  return h.digest('hex');
};

const tipoImmagine = (tipi) => tipi.find((t) => t === 'image/png') || tipi.find((t) => t.startsWith('image/')) || '';

/** La voce di cronologia di ciò che c'è negli appunti; `byte` quelli dell'immagine, se chi chiama li ha già letti. */
async function voceDi(f, byte = null) {
  const tipo = tipoImmagine(f.tipi);
  const html = f.tipi.includes('text/html') ? await f.html() : '';
  const d = globalThis.SN_FORME.leggi({ testo: f.testo, html, immagine: !!tipo });
  if (tipo && d.cosa === 'immagine') {
    const b = byte || await f.immagine();
    if (b && b.length) return { type: 'image', dataUrl: `data:${tipo};base64,${b.toString('base64')}`, description: '', html: d.html };
  }
  return f.testo ? { type: 'text', text: f.testo, html: d.html } : null;
}

/**
 * `amb`: { foto() → { tipi, testo, html(), immagine() }, riservati(), dove(win) → { da, incognito, filo }, registra(voce,
 * dove), adesso(), fra(fn, ms) → annulla }.
 */
function crea(amb) {
  let scelta = 'spenta';
  let vista = null; // null: il primo sguardo prende nota e non registra (ciò che c'era prima non è una copia nuova)
  let versione = 0;
  let scrivendo = 0;
  let inCorso = null;
  let annulla = null;
  let passo = PASSO_MS;

  async function firmaDi(f) {
    const soloImmagine = !f.testo && f.tipi.some((t) => t.startsWith('image/'));
    const byte = soloImmagine ? await f.immagine() : null;
    return { firma: impronta([f.tipi.join('|'), f.testo, byte || '']), byte, soloImmagine };
  }

  async function giro(dove) {
    if (scrivendo) return;
    const mia = versione;
    const t0 = amb.adesso();
    const f = await amb.foto();
    const { firma, byte, soloImmagine } = await firmaDi(f);
    passo = Math.max(PASSO_MS, (amb.adesso() - t0) * (soloImmagine ? RIPOSO_IMMAGINE : RIPOSO));
    if (versione !== mia || firma === vista) return;
    const prima = vista;
    vista = firma;
    if (prima === null || (scelta === 'filo' && !dove.filo)) return;
    // Prima e dopo aver letto: un gestore può mettere il segno un attimo dopo il testo.
    if (await amb.riservati(f)) return;
    const voce = await voceDi(f, byte);
    if (!voce || versione !== mia || (await amb.riservati(null))) return;
    await amb.registra(voce, dove);
  }

  // Un giro alla volta; chi arriva durante un giro ne aspetta uno suo, col suo «dove».
  function guarda(dove) {
    if (scelta === 'spenta') return Promise.resolve();
    const lavoro = () => giro(dove || amb.dove(null)).catch((e) => console.warn('[appunti] guardia:', e?.message || e));
    const p = (inCorso || Promise.resolve()).then(lavoro);
    inCorso = p;
    p.then(() => { if (inCorso === p) inCorso = null; });
    return p;
  }

  function programma() {
    if (annulla) annulla();
    annulla = null;
    if (scelta === 'spenta') return;
    annulla = amb.fra(async () => {
      const dove = amb.dove(null);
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
    /** Filo perde il fuoco: ciò che è cambiato fin qui è stato copiato in `win`. */
    fuocoPerso: (win) => guarda(amb.dove(win)),
    /** Filo lo riprende: ciò che è cambiato viene da fuori. */
    fuocoPreso: () => guarda({ da: 'programma', incognito: false, filo: false }),
    /** Una scrittura di Filo: la sua voce la registra chi la fa, la guardia la dà per vista. */
    async mentreScrivo(fn) {
      scrivendo++;
      versione++;
      try { return await fn(); } finally {
        if (scelta !== 'spenta') try { vista = (await firmaDi(await amb.foto())).firma; } catch (_) {}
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
  const leggi = async (quale) => {
    for (const v of voci) {
      const t = v.types.find(quale);
      if (t) return Buffer.from(await (await v.getType(t)).arrayBuffer());
    }
    return null;
  };
  return {
    tipi,
    testo: tipi.length ? String((await clipboard.readText()) || '') : '',
    html: async () => { const b = await leggi((t) => t === 'text/html'); return b ? b.toString('utf8') : ''; },
    immagine: async () => (await leggi((t) => t === 'image/png')) || leggi((t) => t.startsWith('image/')),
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
  if (w.isDestroyed && w.isDestroyed()) return { da: 'filo', incognito: !!w._filoIncognito, filo: true, chiusa: true };
  let url = '';
  try {
    const schede = w._filoTabs;
    const t = schede ? schede.tabs.find((x) => x.id === schede.activeId) : null;
    url = t ? t.view.webContents.getURL() : (schede ? '' : w.webContents.getURL());
  } catch (_) { url = ''; }
  const { incognitoDi } = require('../mittente');
  let incognito = false;
  try { incognito = !!incognitoDi(w.webContents, w); } catch (_) { incognito = !!w._filoIncognito; }
  return { da: origineDi(url), incognito, filo: true };
}

async function registraIn(voce, dove, via) {
  if (dove.chiusa && dove.incognito) return null;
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

let avviata = false;
function seguiImpostazioni(s) {
  const g = perFilo();
  if (!avviata) {
    avviata = true;
    const { app } = require('electron');
    app.on('browser-window-blur', (_e, win) => { g.fuocoPerso(win); });
    app.on('browser-window-focus', () => { g.fuocoPreso(); });
  }
  g.segui(globalThis.SN_CONST.sceltaAppunti(s && s.cronologiaAppunti));
}

module.exports = {
  crea, seguiImpostazioni, fotoDiSistema, riservati, origineDi, voceDi, tipoImmagine, RISERVATI, PASSO_MS,
  /** Un incolla in quella finestra: la voce è ciò che gli appunti hanno, non la forma incollata. Da dove viene non si sa. */
  incollata: (voce, win) => registraIn(voce, { ...doveSiamo(win), da: '' }, 'paste'),
  mentreScrivo: (fn) => perFilo().mentreScrivo(fn),
  /** La voce di una copia fatta da Filo in quella finestra (o in quella davanti). */
  registra: (voce, win = null) => registraIn(voce, doveSiamo(win), ''),
};
