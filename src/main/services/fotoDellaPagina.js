// A chi va la foto di una pagina (#589.5) e, per un modello, l'unico punto che la copre prima del JPEG (#1721), anche dentro lo schermo.
// Mai a una scheda di sfondo, a un riquadro o a un popup; una foto che non si riesce a coprire non parte.
// Prove: tests/foto-al-modello-coperture.spec.mjs, tests/aiuto-foto-leggera.spec.mjs, tests/unit/fotoDellaPagina.test.mjs.
'use strict';

const { mittenteInVista } = require('./appuntiDaiSiti');
const { riquadroArrivato } = require('./riquadroArrivato');
const { campiSegretiFuoriPagina, misuraRiquadro, interseca } = require('./campiNeiRiquadri');
const { schedaPassword } = require('./handlers/origine');
const { dellaFoto } = require('./lettoreAudioDivieto');

function framePrincipale(sender) {
  const f = sender && sender.frame;
  try { return Boolean(f) && !f.detached && !f.parent; } catch (_) { return false; }
}

/** Il webContents da fotografare per chi chiede, o null. La barra fotografa la scheda in primo piano della sua finestra. */
function paginaDaFotografare(sender) {
  if (sender && sender.isShell) {
    const tm = sender.win && sender.win._filoTabs;
    const tab = tm && tm.tabs.find((t) => t.id === tm.activeId);
    return tab ? tab.view.webContents : null;
  }
  if (!sender || !sender.wc || !framePrincipale(sender) || !mittenteInVista(sender)) return null;
  return sender.wc;
}

/** La finestra di cui fotografare la barra in alto, o null: la chiede la barra stessa o la scheda in vista sotto di lei. */
function barraDaFotografare(sender) {
  const win = sender && sender.win;
  // La finestrella di accesso non ha la barra: quella della finestra da cui è nata sta sopra un'altra pagina.
  if (!win || !win._filoTabs || sender.finestrella) return null;
  if (sender.isShell) return win;
  return paginaDaFotografare(sender) ? win : null;
}

// Coi modelli che pagano per risoluzione i pixel fisici costano token, e i MB di una PNG secondi d'invio a ogni passo (#1142).
const QUALITA_LEGGERA = 85;

/** Il fattore di scala dello schermo su cui sta la finestra di chi chiede; 1 se non si sa. */
function fattoreDiScala(sender, screen) {
  try {
    const win = sender && (sender.finestrella || sender.win);
    const schermo = win && !win.isDestroyed() ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay();
    const f = Number(schermo && schermo.scaleFactor);
    return Number.isFinite(f) && f > 0 ? f : 1;
  } catch (_) { return 1; }
}

/** La foto riportata ai pixel che l'utente vede (fisici diviso fattore di scala), in JPEG. Null se la foto è vuota. */
function fotoLeggera(img, fattore, qualita = QUALITA_LEGGERA) {
  const { width, height } = img.getSize();
  if (!width || !height) return null;
  const f = Number.isFinite(fattore) && fattore > 1 ? fattore : 1;
  const vista = f > 1
    ? img.resize({ width: Math.max(1, Math.round(width / f)), height: Math.max(1, Math.round(height / f)), quality: 'best' })
    : img;
  return 'data:image/jpeg;base64,' + vista.toJPEG(qualita).toString('base64');
}

// ─── La foto per un modello ─────────────────────────────────────────────────────────────────────────────────────────
// Coperti: i campi segreti, il testo che ne ripete il valore (#810.16) e i riquadri di altre origini (#1537), che
// mostrano dati che la pagina ospite non può leggere e che la risposta del modello le riporterebbe.

// Il mondo dei content script: lì il riconoscimento ricorda le password che il sito ha reso visibili. Dove non c'è
// (pagine filo:// senza isolamento) la misura si crea da sé.
const MONDO_SCRIPT = require('../../preload/mondo-esente').MONDO;
const ATTESA_MISURA_MS = 3000;
const GRIGIO = [128, 128, 128];
// Oltre questa profondità un riquadro della stessa origine si copre intero invece di entrarci: misura e frame tree
// devono fermarsi allo stesso livello.
const PROFONDITA = 12;

// Quello che il modello si sente dire quando la foto non parte.
const PERCHE = {
  riquadri: 'un riquadro di un altro sito incorporato nella pagina non si è potuto coprire',
  segreti: 'un campo segreto (password o carta) non si è potuto coprire',
  misura: 'non si è potuto misurare cosa coprire',
  password: 'è la pagina delle password salvate, che non si fotografa',
  vietato: 'mostra un audio con «Non mandare ai modelli» acceso',
};
function perche(codice) {
  return Object.prototype.hasOwnProperty.call(PERCHE, codice) ? PERCHE[codice] : '';
}

function codiceMisura() {
  const G = globalThis.SN_GUARDIANO_STATICO;
  const S = globalThis.SN_CAMPI_SEGRETI;
  return `(function () {
  const luhn = ${G.luhn}; const cartaValida = ${G.cartaValida};
  const crea = ${S.crea}; const rettangoliRipetuti = ${S.rettangoliRipetuti};
  const etichette = ${JSON.stringify(S.etichette())};
  const E = globalThis.SN_EXTRACT;
  const qui = E && E.segreti && typeof E.segreti.valoriSegreti === 'function' ? E.segreti : crea(window, cartaValida, { etichette });
  // Le stesse misure della copertura dei campi nei riquadri: i due conti non devono divergere.
  const interseca = (a, b) => (a && b ? (${interseca})(a, b) : null);
  // p: dove sta il documento nella pagina principale e a che scala la pagina lo disegna.
  const sposta = (r, p) => ({ left: p.dx + r.left * p.sx, top: p.dy + r.top * p.sy, width: r.width * p.sx, height: r.height * p.sy });
  const contenuto = ${misuraRiquadro};
  const out = { vista: { w: innerWidth, h: innerHeight }, campi: [], ripetuti: [], riquadri: [], conFrame: 0 };
  const documenti = [];
  // clip: la parte della finestra in cui il documento si vede; null se non si vede, ma i suoi riquadri contano. storto:
  // il rettangolo del riquadro ruotato che lo contiene, da coprire intero se dentro c'è un valore ripetuto.
  const visita = (win, p, clip, prof, storto) => {
    documenti.push({ win, p, clip, storto });
    const radici = [win.document];
    for (let i = 0; i < radici.length; i++) {
      for (const el of radici[i].querySelectorAll('*')) {
        if (el.shadowRoot) radici.push(el.shadowRoot);
        if (!/^(IFRAME|FRAME|OBJECT|EMBED)$/.test(el.tagName)) continue;
        let dentro = null;
        try { dentro = el.tagName === 'EMBED' ? null : el.contentDocument; } catch (_) { dentro = null; }
        if (dentro && dentro.defaultView && prof < ${PROFONDITA}) {
          const c = contenuto(el);
          const fuori = sposta(c, p);
          if (!c.storto) {
            visita(dentro.defaultView, { dx: fuori.left, dy: fuori.top, sx: p.sx * c.sx, sy: p.sy * c.sy }, interseca(fuori, clip), prof + 1, storto);
            continue;
          }
          // Ruotato o capovolto: le misure di dentro non tornano al loro posto, si copre intero e dentro si contano
          // solo i riquadri, per il confronto col frame tree.
          const v = interseca(sposta(el.getBoundingClientRect(), p), clip);
          if (v) out.riquadri.push(v);
          visita(dentro.defaultView, { dx: 0, dy: 0, sx: 1, sy: 1 }, null, prof + 1, v || storto);
          continue;
        }
        if (el.tagName !== 'EMBED' && el.contentWindow) out.conFrame += 1;
        const v = interseca(sposta(el.getBoundingClientRect(), p), clip);
        if (v) out.riquadri.push(v);
      }
    }
  };
  visita(window, { dx: 0, dy: 0, sx: 1, sy: 1 }, { left: 0, top: 0, width: innerWidth, height: innerHeight }, 0);
  out.campi = qui.campiInVista();
  // Ciò che una pagina di Filo dichiara riservato (i dati del cerca bonus, #3452). Solo lì: un sito che si copre da solo
  // nasconderebbe qualcosa a chi guarda la foto.
  if (location.protocol === 'filo:') {
    for (const el of document.querySelectorAll('[data-riservato]')) {
      const v = interseca(el.getBoundingClientRect(), { left: 0, top: 0, width: innerWidth, height: innerHeight });
      if (v) out.campi.push({ ...v, sfondo: getComputedStyle(document.body).backgroundColor });
    }
  }
  const valori = [];
  for (const d of documenti) valori.push(...(d.win === window ? qui : crea(d.win, cartaValida, { etichette })).valoriSegreti());
  if (valori.length) {
    for (const d of documenti) {
      if (!d.clip) {
        if (d.storto && rettangoliRipetuti(d.win, valori).length) out.ripetuti.push(d.storto);
        continue;
      }
      for (const r of rettangoliRipetuti(d.win, valori)) {
        const v = interseca(sposta(r, d.p), d.clip);
        if (v) out.ripetuti.push(v);
      }
    }
  }
  return out;
})()`;
}

/** Quanti riquadri di altre origini la pagina mostra da sé (appesi a frame della sua origine), dal frame tree. La misura
 *  deve averne trovati almeno tanti: uno sfuggito (in un componente chiuso) resterebbe scoperto. PURA. */
function frameDiAltreOrigini(principale) {
  const origine = (f) => { try { return String(f.origin || ''); } catch (_) { return ''; } };
  const o = origine(principale);
  // Due origini opache («null») non sono la stessa: la misura non entra in nessuna delle due.
  const stessa = (f) => !!o && o !== 'null' && origine(f) === o;
  let n = 0;
  const giu = (f, prof) => {
    let figli = [];
    try { figli = Array.from(f.frames || []); } catch (_) {}
    for (const c of figli) {
      // Un riquadro ancora in arrivo mostra il documento vuoto iniziale, e la misura lo vede come tale.
      if (!riquadroArrivato(c)) continue;
      if (stessa(c) && prof < PROFONDITA) giu(c, prof + 1);
      else n += 1;
    }
  };
  giu(principale, 0);
  return n;
}

/** Il motivo per cui una misura non basta a coprire la foto (chiave di PERCHE), o null. `inVista`: i riquadri restano
 *  scoperti, e uno che la misura non ha trovato non ferma la foto. PURA. */
function rifiutoDellaMisura(m, { inVista = false } = {}) {
  if (!m || !m.vista || !(m.vista.w > 0) || !(m.vista.h > 0)) return 'misura';
  if (!inVista && !(Number(m.conFrame) >= Number(m.attesi))) return 'riquadri';
  return null;
}

function colore(css) {
  const s = String(css || '').trim();
  let m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
  if (m) return [m[1], m[2], m[3]].map((x) => Math.max(0, Math.min(255, Math.round(Number(x)))));
  m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function rettangolo(r) {
  const n = [r && r.left, r && r.top, r && r.width, r && r.height].map(Number);
  return n.every(Number.isFinite) && n[2] > 0 && n[3] > 0 ? { left: n[0], top: n[1], width: n[2], height: n[3] } : null;
}

/** Le coperture da dipingere dalle misure (prima e dopo lo scatto: se qualcosa si è spostato si coprono le due
 *  posizioni) e dai campi che misura il main. I riquadri per ultimi: restano pieni anche sopra un campo. PURA. */
function coperture(misure, campiFuori = []) {
  const campi = [], ripetuti = [], riquadri = [];
  // Puntini neutri e non del colore del testo: della scritta nel campo non resta niente, nemmeno la tinta.
  const campo = (c) => {
    const r = rettangolo(c);
    if (!r) return;
    const fondo = colore(c.sfondo) || [255, 255, 255];
    const chiaro = 0.299 * fondo[0] + 0.587 * fondo[1] + 0.114 * fondo[2] > 128;
    campi.push({ ...r, colore: fondo, puntini: chiaro ? [60, 60, 60] : [200, 200, 200] });
  };
  for (const m of misure) {
    if (!m) continue;
    (m.campi || []).forEach(campo);
    for (const x of m.ripetuti || []) { const r = rettangolo(x); if (r) ripetuti.push({ ...r, colore: GRIGIO }); }
    for (const x of m.riquadri || []) { const r = rettangolo(x); if (r) riquadri.push({ ...r, colore: GRIGIO }); }
  }
  (campiFuori || []).forEach(campo);
  return [...campi, ...ripetuti, ...riquadri];
}

/** Dipinge `lista` sul bitmap BGRA di una cattura (`toBitmap()`), sul posto. `scala`: pixel della foto per pixel CSS.
 *  Copre ogni pixel toccato dal rettangolo, anche a metà. PURA. */
function dipingi(bitmap, larghezza, altezza, lista, scala) {
  const sx = Number(scala && scala.x) || 1, sy = Number(scala && scala.y) || 1;
  const W = larghezza, H = altezza;
  const entro = (v, max) => Math.max(0, Math.min(max, v));
  const pixel = (x, y, [r, g, b]) => {
    const i = (y * W + x) * 4;
    bitmap[i] = b; bitmap[i + 1] = g; bitmap[i + 2] = r; bitmap[i + 3] = 255;
  };
  for (const c of lista) {
    const x0 = entro(Math.floor(c.left * sx), W), x1 = entro(Math.ceil((c.left + c.width) * sx), W);
    const y0 = entro(Math.floor(c.top * sy), H), y1 = entro(Math.ceil((c.top + c.height) * sy), H);
    if (x1 <= x0 || y1 <= y0) continue;
    const tinta = c.colore || GRIGIO;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) pixel(x, y, tinta);
    if (!c.puntini) continue;
    // I puntini dicono al modello che il campo è compilato, senza dire cosa c'è.
    const margine = Math.round(3 * sx);
    const raggio = Math.max(1, Math.min((y1 - y0) * 0.18, (x1 - x0 - 2 * margine) / 24));
    const cy = (y0 + y1 - 1) / 2;
    for (let k = 0; k < 8; k++) {
      const cx = x0 + margine + raggio + k * raggio * 3;
      if (cx + raggio > x1 - margine) break;
      for (let y = Math.ceil(cy - raggio); y <= Math.floor(cy + raggio); y++) {
        for (let x = Math.ceil(cx - raggio); x <= Math.floor(cx + raggio); x++) {
          if ((x - cx) ** 2 + (y - cy) ** 2 <= raggio * raggio && x >= x0 && x < x1 && y >= y0 && y < y1) pixel(x, y, c.puntini);
        }
      }
    }
  }
  return bitmap;
}

/** Posa il bitmap BGRA premoltiplicato `sopra` (w×h) su `sotto` (W×H) nel punto (dx, dy), sul posto: dove `sopra` è
 *  trasparente resta `sotto`. PURA. */
function sovrapponi(sotto, W, H, sopra, w, h, dx, dy) {
  const x0 = Math.max(0, dx), y0 = Math.max(0, dy);
  const x1 = Math.min(W, dx + w), y1 = Math.min(H, dy + h);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const j = ((y - dy) * w + (x - dx)) * 4;
      const a = sopra[j + 3];
      if (a === 0) continue;
      const i = (y * W + x) * 4;
      if (a === 255) {
        sotto[i] = sopra[j]; sotto[i + 1] = sopra[j + 1]; sotto[i + 2] = sopra[j + 2]; sotto[i + 3] = 255;
        continue;
      }
      const resto = 255 - a;
      for (let k = 0; k < 4; k++) sotto[i + k] = Math.min(255, sopra[j + k] + Math.round(sotto[i + k] * resto / 255));
    }
  }
  return sotto;
}

const ATTESA_STRATO_MS = 3000;

/** La foto della scheda come la vede l'utente: la pagina con sopra i riquadri di Filo aperti nello strato (#1509.4).
 *  L'unico scatto per tutte le strade (feedback, Screenshot, ritaglio, Aiuto, contagocce, modello). Se lo strato non
 *  si lascia fotografare resta la pagina sola. */
async function fotoDellaScheda(wc) {
  const strato = require('../stratoDeiRiquadri').stratoDaFotografare(wc);
  const [img, sopra] = await Promise.all([
    wc.capturePage(),
    strato ? entroIl(strato.wc.capturePage(), ATTESA_STRATO_MS) : null,
  ]);
  if (!strato || !sopra || sopra.isEmpty() || !img || img.isEmpty()) return img;
  const { width: W, height: H } = img.getSize();
  const sx = W / strato.paginaW, sy = H / strato.paginaH;
  const w = Math.round(strato.width * sx), h = Math.round(strato.height * sy);
  if (!(w > 0 && h > 0)) return img;
  const s = sopra.getSize();
  const pronta = s.width === w && s.height === h ? sopra : sopra.resize({ width: w, height: h, quality: 'best' });
  const sotto = img.toBitmap();
  const pezzo = pronta.toBitmap();
  if (sotto.length !== W * H * 4 || pezzo.length !== w * h * 4) return img;
  sovrapponi(sotto, W, H, pezzo, w, h, Math.round(strato.x * sx), Math.round(strato.y * sy));
  const { nativeImage } = require('electron');
  return nativeImage.createFromBitmap(sotto, { width: W, height: H });
}

function entroIl(promessa, ms) {
  let timer;
  const scadenza = new Promise((ok) => { timer = setTimeout(() => ok(null), ms); });
  return Promise.race([Promise.resolve(promessa).catch(() => null), scadenza]).finally(() => clearTimeout(timer));
}

async function misura(wc) {
  let m = null;
  try { m = await entroIl(wc.executeJavaScriptInIsolatedWorld(MONDO_SCRIPT, [{ code: codiceMisura() }]), ATTESA_MISURA_MS); } catch (_) { m = null; }
  if (!m || typeof m !== 'object') return null;
  let attesi = Infinity;
  try { attesi = frameDiAltreOrigini(wc.mainFrame); } catch (_) {}
  return { ...m, attesi };
}

/** `scatta()` fra due misure di ogni pagina di `pagine`: `{ img, pagine }`, per ognuna `{ no }` (chiave di PERCHE)
 *  quando non si può coprire, altrimenti `{ lista, vista }` in pixel CSS. Una foto sola può contenerne più d'una (lo
 *  schermo, #2116.5). Con `riquadriInVista` i riquadri di altri siti restano scoperti e dentro si coprono i soli
 *  segreti, misurati anche loro ai due lati dello scatto; se di uno non si sa cosa contiene tornano tutti grigi. */
async function copertureIntorno(pagine, scatta, { riquadriInVista = false } = {}) {
  // Una password scoperta lì è testo qualunque per la misura: la pagina delle password non si fotografa mai (#1762).
  // Lo stesso per un audio vietato (#3492), ma solo verso un modello: la segnalazione la manda l'utente, all'owner.
  const mai = (wc) => (schedaPassword(wc) ? 'password' : !riquadriInVista && dellaFoto(wc) ? 'vietato' : null);
  const maiPrima = pagine.map(mai);
  const misuraFuori = () => Promise.all(pagine.map((wc) => campiSegretiFuoriPagina(wc, { inVista: riquadriInVista })
    .catch(() => ({ campi: [], ripetuti: [], nonCoperti: true, misurati: false }))));
  const misuraDentro = () => Promise.all(pagine.map(misura));
  const fuori = misuraFuori();
  const [prima] = await Promise.all([misuraDentro(), riquadriInVista ? fuori : null]);
  let img = null;
  try { img = await scatta(); } catch (_) { img = null; }
  const [dopo, fuoriDopo] = img ? await Promise.all([misuraDentro(), riquadriInVista ? misuraFuori() : []]) : [[], []];
  const fuoriPrima = await fuori;
  const maiDopo = pagine.map(mai);
  return {
    img,
    pagine: pagine.map((_, i) => {
      const f = [fuoriPrima[i], fuoriDopo[i]].filter(Boolean);
      const inVista = riquadriInVista && f.length === 2 && f.every((x) => x.misurati);
      const no = maiPrima[i] || maiDopo[i] || rifiutoDellaMisura(prima[i], { inVista }) || rifiutoDellaMisura(dopo[i], { inVista })
        || (f.some((x) => x.nonCoperti) ? 'segreti' : null);
      if (no) return { no };
      const misure = [prima[i], dopo[i]].map((m) => (inVista ? { ...m, riquadri: [] } : m));
      for (const x of f) misure.push({ ripetuti: x.ripetuti });
      return { lista: coperture(misure, f.flatMap((x) => x.campi)), vista: prima[i].vista };
    }),
  };
}

function daCoprire(p) {
  return !!(p && (p.no || (p.lista && p.lista.length)));
}

/** Le coperture di una pagina misurata (`p` da copertureIntorno) dentro una foto più grande: `dove` è il rettangolo
 *  della pagina nella foto, in pixel della foto. Allargate di `margine` e ritagliate alla pagina. PURA. */
function copertureNellaFoto(p, dove, margine = 0) {
  const sx = dove.width / p.vista.w, sy = dove.height / p.vista.h;
  const out = [];
  for (const c of p.lista || []) {
    const r = interseca({
      left: dove.left + c.left * sx - margine, top: dove.top + c.top * sy - margine,
      width: c.width * sx + 2 * margine, height: c.height * sy + 2 * margine,
    }, dove);
    if (r) out.push({ ...c, ...r });
  }
  return out;
}

/** `img` con `lista` dipinta sopra (`scala`: pixel della foto per unità di `lista`), o null se il bitmap non torna. */
function dipintaSu(img, lista, scala) {
  const { width, height } = img.getSize();
  const bitmap = img.toBitmap();
  if (bitmap.length !== width * height * 4) return null;
  dipingi(bitmap, width, height, lista, scala);
  const { nativeImage } = require('electron');
  return nativeImage.createFromBitmap(bitmap, { width, height });
}

/** La foto di `wc` per un modello: `{ ok: true, img, piena }` coperta, o `{ ok: false, code, piena? }` quando qualcosa
 *  non si può coprire (`code` fra le chiavi di PERCHE) o la foto è vuota (`vuota`). `piena` è per chi la tiene lui. */
function fotoPerModello(wc) {
  return fotoCoperta(wc);
}

/** La foto per il feedback, con le stesse risposte: password e carta coperte anche dentro i riquadri di altri siti, che
 *  restano in vista perché lì spesso sta il difetto segnalato (#2116.3). Mai alla chat né all'Aiuto. */
function fotoPerSegnalazione(wc) {
  return fotoCoperta(wc, { riquadriInVista: true });
}

async function fotoCoperta(wc, opzioni) {
  if (!wc || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) return { ok: false, code: 'vuota' };
  const { img, pagine: [p] } = await copertureIntorno([wc], () => fotoDellaScheda(wc), opzioni);
  if (!img || img.isEmpty()) return { ok: false, code: 'vuota' };
  if (p.no) return { ok: false, code: p.no, piena: img };
  if (!p.lista.length) return { ok: true, img, piena: img };
  const { width, height } = img.getSize();
  // Lo stesso conto dello schermo intero, con la foto intera come posto: i due non possono divergere.
  const coperta = dipintaSu(img, copertureNellaFoto(p, { left: 0, top: 0, width, height }), { x: 1, y: 1 });
  return coperta ? { ok: true, img: coperta, piena: img } : { ok: false, code: 'misura', piena: img };
}

/** La foto intera, per chi la tiene (Screenshot): mai verso un modello, né nel feedback, che la vuole coperta (#2116). */
function fotoPiena(wc) {
  return fotoDellaScheda(wc);
}

/** La barra in alto di Filo alta `altezza`, per il box del feedback: è la shell, non una pagina, e va all'owner. */
function fotoDellaBarra(win, altezza) {
  const [w] = win.getContentSize();
  return win.webContents.capturePage({ x: 0, y: 0, width: w, height: altezza });
}

module.exports = {
  paginaDaFotografare, barraDaFotografare, fattoreDiScala, fotoLeggera, QUALITA_LEGGERA,
  fotoPerModello, fotoPerSegnalazione, fotoPiena, fotoDellaBarra, perche, frameDiAltreOrigini, rifiutoDellaMisura, coperture, dipingi, colore, codiceMisura,
  copertureIntorno, copertureNellaFoto, daCoprire, dipintaSu, GRIGIO, PERCHE, fotoDellaScheda, sovrapponi,
};
