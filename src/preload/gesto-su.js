// Su cosa è caduto il gesto dell'utente, in due parole: serve a giudicare la scheda che la pagina apre con lui (#3254).
// Mai quello che l'utente ha scritto né il tasto premuto: di un campo esce solo il nome che gli dà la pagina.

const TESTO_MAX = 80;

const CAMPO = /^(?:text|search|email|url|tel|password|number|date|datetime-local|month|week|time|color|range|file)$/i;
const RUOLO_PULSANTE = /^(?:button|tab|menuitem|switch|option)$/i;
const IMMAGINE = /^(?:img|picture|svg|canvas|image)$/i;

const corto = (s) => {
  const t = String(s == null ? '' : s).slice(0, 2000).replace(/\s+/g, ' ').trim();
  return t.length > TESTO_MAX ? `${t.slice(0, TESTO_MAX - 1)}…` : t;
};
const attr = (n, a) => { try { return n.getAttribute(a) || ''; } catch (_) { return ''; } };
const nomeDato = (n) => corto(attr(n, 'aria-label') || attr(n, 'title') || attr(n, 'alt'));

let regoleCampi = null;
// Il nome che la pagina dà al campo, senza quello che ci si scrive: la regola è quella di src/shared/campiSegreti.js.
function nomeDelCampo(n) {
  let etichetta = '';
  try {
    if (!regoleCampi) {
      if (!globalThis.SN_CAMPI_SEGRETI) require('../shared/campiSegreti.js');
      regoleCampi = globalThis.SN_CAMPI_SEGRETI.crea(n.ownerDocument.defaultView, () => false);
    }
    etichetta = regoleCampi.etichettaCollegata(n);
  } catch (_) {}
  return corto(etichetta || attr(n, 'aria-label') || attr(n, 'placeholder') || attr(n, 'aria-placeholder'));
}

function testoDi(n) {
  const dato = nomeDato(n);
  if (n.localName === 'input') return corto(n.value) || dato;
  const suo = corto(n.textContent);
  if (suo) return suo;
  if (dato) return dato;
  try { const im = n.querySelector('img[alt],[aria-label],[title]'); return im ? nomeDato(im) : ''; } catch (_) { return ''; }
}

const testoProprio = (n) => {
  let t = '';
  for (const c of n.childNodes || []) if (c.nodeType === 3) t += c.nodeValue;
  return corto(t);
};

function suUnVideo(e, doc) {
  if (typeof e.clientX !== 'number') return false;
  // Il lettore di un sito mette i suoi comandi, o la pubblicità, sopra il video: conta quello che l'utente vede lì.
  try { return doc.elementsFromPoint(e.clientX, e.clientY).some((n) => n.localName === 'video'); } catch (_) { return false; }
}

// ── quello che l'utente ha scritto ──────────────────────────────────────────
// Va al main, mai al modello: serve a togliere quelle parole dal titolo e dal testo, dove un sito le ripete (#3254).
const SI_SCRIVE = /^(?:text|search|email|url|tel|number)$/i;
// A ogni tasto si rilegge solo il campo in uso, e oltre questa misura si aspetta il prossimo clic.
const A_OGNI_TASTO = 20000;
let campoInUso = null;

const siScrive = (n) => n.localName === 'textarea' || (n.localName === 'input' && SI_SCRIVE.test(n.type || 'text'));
const editorDi = (percorso) => percorso.filter((n) => n.isContentEditable).pop() || null;

function valoreDi(n) {
  if (!n.isContentEditable) return String(n.value || '');
  const righe = [];
  const w = n.ownerDocument.createTreeWalker(n, 4);
  while (w.nextNode()) righe.push(w.currentNode.nodeValue);
  return righe.join(' ');
}

function scrittoFinQui(e, percorso, doc) {
  const suo = (percorso[0].isContentEditable && editorDi(percorso)) || percorso.find(siScrive);
  if (suo) campoInUso = new WeakRef(suo);
  const inUso = campoInUso && campoInUso.deref();
  const parole = new Set();
  const leggi = (n) => {
    const v = valoreDi(n);
    const p = v.match(/\p{L}+|\p{N}+/gu) || [];
    if (n === inUso && /[\p{L}\p{N}]$/u.test(v)) p[p.length - 1] += '*';
    for (const x of p) parole.add(x);
  };
  // Il tasto che manda via il testo (Invio, Tab) conta come un clic: dopo, il campo può essere vuoto o la pagina un'altra.
  const restano = e.type !== 'keydown' || e.key === 'Enter' || e.key === 'Tab';
  if (!restano) {
    if (inUso && valoreDi(inUso).length <= A_OGNI_TASTO) leggi(inUso);
    return { parole: [...parole], restano };
  }
  const tutti = new Set([...doc.querySelectorAll('input,textarea,[contenteditable]')].filter((n) => n.isContentEditable || siScrive(n)));
  if (inUso) tutti.add(inUso);
  for (const n of tutti) leggi(n);
  return { parole: [...parole], restano };
}

// ── l'indirizzo scritto come testo ──────────────────────────────────────────
const INDIRIZZO = /^(?:https?:\/\/)?[^\s/?#@:]+\.[^\s/?#@:.]{2,}(?:[/?#:]\S*)?$/i;
const daIndirizzo = (s) => {
  const t = String(s || '').replace(/^[\s([{<«"'“‘]+|[\s)\]}>»"'”’.,;!…]+$/g, '');
  return t.length <= 4096 && INDIRIZZO.test(t) ? t : '';
};

// La parola che l'utente vede sotto il puntatore, non quella più vicina: un clic a lato di un indirizzo non è su di lui.
function parolaSotto(e, primo) {
  if (typeof e.clientX !== 'number') return '';
  const doc = primo.ownerDocument;
  const radice = primo.getRootNode();
  const p = doc.caretPositionFromPoint(e.clientX, e.clientY, radice === doc ? {} : { shadowRoots: [radice] });
  const n = p && p.offsetNode;
  if (!n || n.nodeType !== 3 || !primo.contains(n)) return '';
  const testo = n.nodeValue;
  let da = p.offset;
  let a = p.offset;
  while (da > 0 && !/\s/.test(testo[da - 1])) da--;
  while (a < testo.length && !/\s/.test(testo[a])) a++;
  const r = doc.createRange();
  r.setStart(n, da);
  r.setEnd(n, a);
  const dentro = [...r.getClientRects()].some((q) => e.clientX >= q.left - 2 && e.clientX <= q.right + 2 && e.clientY >= q.top - 2 && e.clientY <= q.bottom + 2);
  return dentro ? testo.slice(da, a) : '';
}

// Un indirizzo spezzato in più elementi, o scelto con la tastiera, è tutto il testo dell'elemento.
function indirizzoToccato(e, primo, testo) {
  try { return daIndirizzo(parolaSotto(e, primo)) || daIndirizzo(testo); } catch (_) { return daIndirizzo(testo); }
}

// { tipo, testo, indirizzo, scritto }: `tipo` dall'elenco di COSA (src/main/services/schedeGiudizio.js), vuoto se non si sa.
function gestoSu(e) {
  const g = cosaTocca(e);
  try {
    const percorso = (typeof e.composedPath === 'function' ? e.composedPath() : [e.target]).filter((n) => n && n.nodeType === 1);
    if (!percorso.length) return g;
    if (g.tipo !== 'campo' && g.tipo !== 'scelta') g.indirizzo = indirizzoToccato(e, percorso[0], g.testo);
    g.scritto = scrittoFinQui(e, percorso, percorso[0].ownerDocument);
  } catch (_) {}
  return g;
}

function cosaTocca(e) {
  try {
    const percorso = (typeof e.composedPath === 'function' ? e.composedPath() : [e.target]).filter((n) => n && n.nodeType === 1);
    const primo = percorso[0];
    if (!primo) return { tipo: '', testo: '' };
    const doc = primo.ownerDocument;
    if (primo.isContentEditable) {
      // Il nome sta sull'editor intero, e il gesto cade su un suo paragrafo.
      const editor = percorso.filter((n) => n.isContentEditable).pop();
      return { tipo: 'campo', testo: nomeDelCampo(editor) };
    }
    for (const n of percorso) {
      const nome = n.localName;
      if (nome === 'textarea' || (nome === 'input' && CAMPO.test(n.type || 'text'))) return { tipo: 'campo', testo: nomeDelCampo(n) };
      if (nome === 'select' || (nome === 'input' && /^(?:checkbox|radio)$/i.test(n.type))) return { tipo: 'scelta', testo: nomeDelCampo(n) };
      if (nome === 'button' || nome === 'input' || nome === 'summary' || RUOLO_PULSANTE.test(attr(n, 'role'))) return { tipo: 'pulsante', testo: testoDi(n) };
      if ((nome === 'a' || nome === 'area') && n.href) return { tipo: 'collegamento', testo: testoDi(n) };
      if (nome === 'video') return { tipo: 'video', testo: nomeDato(n) };
    }
    if (e.type === 'keydown') return { tipo: '', testo: '' };
    if (suUnVideo(e, doc)) return { tipo: 'video', testo: '' };
    const suo = testoProprio(primo);
    let manina = false;
    try { manina = doc.defaultView.getComputedStyle(primo).cursor === 'pointer'; } catch (_) {}
    if (manina && (suo || nomeDato(primo))) return { tipo: 'pulsante', testo: suo || nomeDato(primo) };
    const immagine = percorso.slice(0, 6).find((n) => IMMAGINE.test(n.localName));
    if (immagine) return { tipo: 'immagine', testo: nomeDato(immagine) };
    if (suo) return { tipo: 'paragrafo', testo: suo };
    return { tipo: 'vuoto', testo: '' };
  } catch (_) { return { tipo: '', testo: '' }; }
}

module.exports = { gestoSu, TESTO_MAX };
