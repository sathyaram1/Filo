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

// L'altezza del contenuto, non della vista: <html> cresce col contenuto (margini compresi), e quello che sborda dal
// body lo dice scrollHeight.
function altezza() {
  const b = document.body;
  if (!b) return 0;
  const s = getComputedStyle(b);
  const margini = (parseFloat(s.marginTop) || 0) + (parseFloat(s.marginBottom) || 0);
  return Math.ceil(Math.max(document.documentElement.getBoundingClientRect().height, b.scrollHeight + margini));
}
let detta = -1;
function dici() {
  const h = altezza();
  if (h === detta) return;
  detta = h;
  ipcRenderer.send('pagina-bolla:altezza', h);
}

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
  try { new ResizeObserver(dici).observe(document.body); } catch (_) {}
});
window.addEventListener('load', dici);
