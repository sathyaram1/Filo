// Il segnaposto di un riquadro di un sito della lista dei bloccati (#1277.1): al posto del riquadro «Contenuto di <sito>
// bloccato · Mostra». Non decide cosa fermare (services/riquadriBloccati.js): «Mostra» lo chiede al main, che lo lascia
// passare una volta, e il riquadro ricarica. Prove: tests/liste-siti-eccezioni.spec.mjs.

const SEGNO = 'data-filo-riquadro-bloccato';

function indirizzoDi(f) {
  try {
    const s = f.getAttribute('src');
    return s ? new URL(s, document.baseURI).href : '';
  } catch (_) { return ''; }
}

function misure(f) {
  let r = null;
  try { r = f.getBoundingClientRect(); } catch (_) {}
  const num = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? n : 0; };
  const w = (r && r.width) || num(f.getAttribute('width')) || 300;
  const h = (r && r.height) || num(f.getAttribute('height')) || 150;
  return { w: Math.round(w), h: Math.round(Math.max(h, 48)) };
}

const STILE = `
:host { all: initial; display: block; }
.box { box-sizing: border-box; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
  gap: 6px; flex-wrap: wrap; padding: 8px 12px; border: 1px dashed rgba(128,128,128,.45); border-radius: 8px;
  background: rgba(128,128,128,.10); color: inherit; font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
  text-align: center; }
.testo { opacity: .8; overflow-wrap: anywhere; }
button { font: inherit; color: inherit; background: transparent; border: 1px solid rgba(128,128,128,.5); border-radius: 6px;
  padding: 2px 10px; cursor: pointer;
  transition: background-color calc(.15s * var(--sn-motion, 1)) ease, border-color calc(.15s * var(--sn-motion, 1)) ease; }
button:hover { background: rgba(128,128,128,.18); border-color: rgba(128,128,128,.8); }
button:disabled { cursor: default; opacity: .6; }
`;

function riquadroBloccato({ ipcRenderer }) {
  if (!ipcRenderer || typeof document === 'undefined') return;

  function segnaposto(f, { sito, chiave }) {
    if (f.hasAttribute(SEGNO)) return;
    const { w, h } = misure(f);
    const host = document.createElement('filo-riquadro-bloccato');
    host.style.setProperty('display', 'block', 'important');
    host.style.setProperty('width', `${w}px`, 'important');
    host.style.setProperty('max-width', '100%', 'important');
    host.style.setProperty('height', `${h}px`, 'important');
    // Aperta: la pagina potrebbe comunque toglierla dal suo documento, e «Mostra» vale solo col clic vero.
    const ombra = host.attachShadow({ mode: 'open' });
    const stile = document.createElement('style');
    stile.textContent = STILE;
    const box = document.createElement('div');
    box.className = 'box';
    const testo = document.createElement('span');
    testo.className = 'testo';
    testo.textContent = `Contenuto di ${sito} bloccato ·`;
    const mostra = document.createElement('button');
    mostra.type = 'button';
    mostra.textContent = 'Mostra';
    mostra.title = `Carica ${sito} qui, solo questa volta`;
    mostra.addEventListener('click', (e) => {
      // Solo il clic dell'utente: una pagina non lo preme per lui.
      if (!e.isTrusted || mostra.disabled) return;
      mostra.disabled = true;
      Promise.resolve(ipcRenderer.invoke('filo:riquadro-mostra', chiave)).then((ok) => {
        if (!ok) { mostra.disabled = false; return; }
        host.remove();
        f.removeAttribute(SEGNO);
        f.style.removeProperty('display');
        const src = f.getAttribute('src');
        if (src) f.setAttribute('src', src);
      }, () => { mostra.disabled = false; });
    });
    box.append(testo, mostra);
    ombra.append(stile, box);
    f.setAttribute(SEGNO, '');
    f.style.setProperty('display', 'none', 'important');
    f.parentNode.insertBefore(host, f);
  }

  ipcRenderer.on('filo:riquadro-bloccato', (_e, dati) => {
    const urls = dati && Array.isArray(dati.urls) ? dati.urls.filter((u) => typeof u === 'string' && u) : [];
    const sito = dati && typeof dati.sito === 'string' ? dati.sito.slice(0, 120) : '';
    if (!urls.length || !sito) return;
    let riquadri = [];
    try { riquadri = [...document.querySelectorAll('iframe, frame')]; } catch (_) {}
    for (const f of riquadri) {
      if (f.parentNode && urls.includes(indirizzoDi(f))) segnaposto(f, { sito, chiave: dati.chiave });
    }
  });
}

module.exports = riquadroBloccato;
