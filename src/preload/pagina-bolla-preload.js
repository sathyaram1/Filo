// La porta di una pagina nella chat (#2385): mondo isolato, in sandbox, nessun modulo di Filo. Espone solo azione,
// chiedi e leggi, e dice al main quanto è alta, che è viva (un ciclo infinito ferma anche questo battito), la rotella
// che non usa e se un Invio cade su un bottone. Regole: src/main/services/portaPagine.js, src/shared/pagineBolle.js.

const { contextBridge, ipcRenderer } = require('electron');

const chiama = (op, a, b) => ipcRenderer.invoke('pagina-bolla:porta', { op, a, b });

contextBridge.exposeInMainWorld('filo', Object.freeze({
  azione: (tipo, parametri) => chiama('azione', String(tipo == null ? '' : tipo), parametri == null ? {} : parametri),
  chiedi: (testo) => chiama('chiedi', String(testo == null ? '' : testo)),
  leggi: (cosa) => chiama('leggi', String(cosa == null ? '' : cosa)),
}));

// Un'origine opaca non ha salvataggio locale e lo dice con un errore che ferma lo script: i modelli lo usano spesso nei
// piccoli strumenti. Qui ne ha uno in memoria, che muore con la pagina: niente sopravvive alla ripartenza.
try {
  contextBridge.executeInMainWorld({
    func: () => {
      const memoria = () => {
        const m = new Map();
        return Object.freeze({
          getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
          setItem: (k, v) => { m.set(String(k), String(v)); },
          removeItem: (k) => { m.delete(String(k)); },
          clear: () => { m.clear(); },
          key: (i) => { const c = [...m.keys()][i]; return c === undefined ? null : c; },
          get length() { return m.size; },
        });
      };
      for (const nome of ['localStorage', 'sessionStorage']) {
        try { Object.defineProperty(window, nome, { value: memoria(), configurable: true, enumerable: true }); } catch (_) {}
      }
    },
  });
} catch (_) {}

// L'altezza del contenuto: <html> cresce col contenuto (margini compresi), e quello che sborda dal body lo dice
// scrollHeight.
function misura() {
  const b = document.body;
  const s = getComputedStyle(b);
  const margini = (parseFloat(s.marginTop) || 0) + (parseFloat(s.marginBottom) || 0);
  return Math.ceil(Math.max(document.documentElement.getBoundingClientRect().height, b.scrollHeight + margini));
}
// Gli elementi alti quanto la vista (100vh, 100%): la vista l'ha appena scelta la chat, e contarli la farebbe crescere
// da sola. I vh arrivano già in pixel: un valore cambiato con la vista la segue, uno rimasto uguale no.
const visti = new WeakMap(); // elemento → { proprietà: { v, px, segue } }
function segueLaVista(el, v, radice) {
  let stile;
  try { stile = el.computedStyleMap(); } catch (_) { return false; }
  const r = visti.get(el) || {};
  let si = false;
  for (const p of ['height', 'min-height']) {
    const x = stile.get(p);
    if (!x || typeof x.value === 'string') continue;
    if (x.unit !== 'px') { si = si || radice; continue; }
    if (!x.value) continue;
    const prima = r[p];
    const segue = !prima ? Math.abs(x.value - v) <= 1 : prima.v !== v ? prima.px !== x.value : prima.segue;
    r[p] = { v, px: x.value, segue };
    si = si || segue;
  }
  visti.set(el, r);
  return si;
}
function seguaci(v) {
  const out = [];
  const pila = [document.documentElement];
  while (pila.length) {
    const el = pila.pop();
    if (segueLaVista(el, v, el === document.documentElement || el === document.body)) out.push(el);
    for (const f of el.children) if (f.offsetHeight >= v / 2) pila.push(f);
  }
  return out;
}
const scorsi = new Set();
let cambiata = true;
const TUTTA = 100000; // il main la riduce alla colonna
function altezza() {
  if (!document.body) return 0;
  const v = window.innerHeight;
  const alti = v > 0 ? seguaci(v) : [];
  if (!alti.length) return misura();
  if (!cambiata) return detta;
  cambiata = false;
  for (const el of scorsi) if (!el.isConnected) scorsi.delete(el);
  const dove = [...scorsi].map((el) => [el, el.scrollTop]);
  // Un'altezza animata si leggerebbe a metà strada; un'altra animazione in corso (un colore) non si tocca.
  const stili = alti.map((el) => [el, el.getAttribute('style'), /all|height/.test(getComputedStyle(el).transitionProperty) ? 'transition:none!important;' : '']);
  for (const [el, s, ferma] of stili) el.style.cssText = `${s || ''};${ferma}height:auto!important;min-height:0!important`;
  const h = misura();
  for (const [el, s, ferma] of stili) el.style.cssText = `${s || ''};${ferma}`;
  document.body.getBoundingClientRect();
  for (const [el, s] of stili) { if (s == null) el.removeAttribute('style'); else el.setAttribute('style', s); }
  for (const [el, y] of dove) el.scrollTop = y;
  osservaCambi.takeRecords();
  // Tutta fuori dal flusso (un gioco a tutta finestra): un'altezza sua non ce l'ha, vuole la finestra intera.
  return h < 40 ? TUTTA : h;
}
let detta = -1;
function dici() {
  const h = altezza();
  if (h === detta) return;
  detta = h;
  ipcRenderer.send('pagina-bolla:altezza', h);
}
let presto = 0;
function cambia() {
  cambiata = true;
  if (!presto) presto = setTimeout(() => { presto = 0; dici(); }, 100);
}
const osservaCambi = new MutationObserver(cambia);
for (const t of ['resize', 'input', 'change', 'click', 'toggle', 'transitionend', 'animationend', 'load', 'error']) window.addEventListener(t, cambia, true);
document.addEventListener('scroll', (e) => { if (e.target && e.target.nodeType === 1) scorsi.add(e.target); }, true);

// Una rotella vera che niente nella pagina può scorrere in quel verso passa alla chat (scorre una sola cosa alla volta).
function scorreIn(el, dy) {
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const radice = n === document.documentElement || n === document.body;
    const oy = getComputedStyle(n).overflowY;
    if (!radice && oy !== 'auto' && oy !== 'scroll') continue;
    const s = radice ? (document.scrollingElement || n) : n;
    if (s.scrollHeight <= s.clientHeight + 1) continue;
    if (dy < 0 ? s.scrollTop > 0 : s.scrollTop + s.clientHeight < s.scrollHeight - 1) return true;
  }
  return false;
}
window.addEventListener('wheel', (e) => {
  if (!e.isTrusted || e.ctrlKey || e.metaKey || !e.deltaY || scorreIn(e.target, e.deltaY)) return;
  const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
  setTimeout(() => { if (!e.defaultPrevented) ipcRenderer.send('pagina-bolla:rotella', { dy: e.deltaY * k }); }, 0);
}, { capture: true, passive: true });

// Invio o spazio su un bottone o un link valgono un clic; scritti in un campo no.
const ATTIVABILI = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'image', 'color', 'file']);
const RUOLI = new Set(['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'option']);
function attivabile(el) {
  if (!el || el.nodeType !== 1 || el.isContentEditable) return false;
  const t = el.tagName;
  if (t === 'BUTTON' || t === 'SUMMARY' || (t === 'A' && el.hasAttribute('href'))) return true;
  if (t === 'INPUT') return ATTIVABILI.has(String(el.type || '').toLowerCase());
  if (t === 'TEXTAREA' || t === 'SELECT') return false;
  return RUOLI.has(String(el.getAttribute('role') || '').toLowerCase());
}
window.addEventListener('keydown', (e) => {
  if (!e.isTrusted || (e.key !== 'Enter' && e.key !== ' ') || !attivabile(document.activeElement)) return;
  ipcRenderer.send('pagina-bolla:tasto');
}, true);

setInterval(() => {
  ipcRenderer.send('pagina-bolla:battito');
  dici();
}, 1000);
window.addEventListener('DOMContentLoaded', () => {
  dici();
  try { new ResizeObserver(() => { cambiata = true; dici(); }).observe(document.body); } catch (_) {}
  osservaCambi.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
});
window.addEventListener('load', () => { cambiata = true; dici(); });
