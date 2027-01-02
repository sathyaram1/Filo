// Le miniature dell'app File (#4486): poche alla volta, prima quelle che si guardano, e ognuna tiene il posto che avrà.
// Prima la miniatura del sistema, che è già pronta; dove non c'è la foto si rimpicciolisce qui, dritta come l'ha scattata
// la fotocamera. Un file che sta solo nel cloud resta la sua icona: disegnarlo vorrebbe dire scaricarlo.
(function (global) {
  'use strict';

  const INSIEME = 4;
  const TENUTE = 800;
  const fatte = new Map();
  const attese = new Map();
  const inVolo = new Set();
  let sistema = '';
  // Dove il sistema non fa miniature (Linux) non glielo si richiede a ogni foto.
  let delSistema = true;

  const A = () => global.SN_FILE_APP;
  const chiave = (v) => `${v.p}|${v.d}|${v.s}`;
  const url = (host, v) => `filo://${host}/${v.g}/${encodeURIComponent(v.n)}?m=${Math.round(v.d || 0)}`;
  const adatta = (v) => !v.c && !v.w && (v.t === 'foto' || v.t === 'video' || (delSistema && v.t === 'pdf'));

  // La cache è per uso: la più vecchia esce, e con lei la sua memoria.
  function ricorda(k, bm) {
    fatte.set(k, bm);
    if (fatte.size <= TENUTE) return;
    const prima = fatte.keys().next().value;
    const via = fatte.get(prima);
    fatte.delete(prima);
    if (via && via.close) via.close();
  }

  async function daFoto(blob, lato) {
    const intera = await createImageBitmap(blob);
    const k = Math.min(1, (lato * 2) / Math.max(intera.width, intera.height));
    if (k === 1) return intera;
    const piccola = await createImageBitmap(intera, { resizeWidth: Math.max(1, Math.round(intera.width * k)), resizeHeight: Math.max(1, Math.round(intera.height * k)), resizeQuality: 'medium' });
    intera.close();
    return piccola;
  }
  // `createImageBitmap` non apre un SVG: lo disegna un'immagine.
  function daImmagine(src) {
    return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  }
  function daVideo(src) {
    return new Promise((ok, no) => {
      const v = document.createElement('video');
      const fine = (r) => { clearTimeout(t); v.removeAttribute('src'); v.load(); if (r) ok(r); else no(new Error('niente')); };
      const t = setTimeout(() => fine(null), 6000);
      v.muted = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
      v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
      v.onseeked = () => createImageBitmap(v).then(fine, () => fine(null));
      v.onerror = () => fine(null);
      v.src = src;
    });
  }
  async function fai(v, lato) {
    if (delSistema) {
      const r = await fetch(`${url('file-miniatura', v)}&l=${Math.round(lato * 2)}`);
      if (r.ok) return createImageBitmap(await r.blob());
      if (r.status === 404 && sistema === 'linux') delSistema = false;
    }
    if (v.t === 'video') return daVideo(url('file-anteprima', v));
    if (!A().FOTO_IN_PAGINA.has(A().estensione(v.n))) return null;
    if (A().estensione(v.n) === 'svg') return daImmagine(url('file-anteprima', v));
    const r = await fetch(url('file-anteprima', v));
    return r.ok ? daFoto(await r.blob(), lato) : null;
  }

  function disegna(n, k, bm) {
    const q = n._ico;
    const c = document.createElement('canvas');
    c.width = bm.naturalWidth || bm.width || 300;
    c.height = bm.naturalHeight || bm.height || 300;
    try { c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); } catch (_) { return; }
    q.textContent = '';
    q.appendChild(c);
    n._mini = k;
  }
  function gira() {
    while (inVolo.size < INSIEME) {
      const libere = [...attese.values()].flat().filter((x) => x.n.isConnected && !inVolo.has(x.k));
      const prossima = libere.find((x) => !x.lontano) || libere[0];
      if (!prossima) return;
      const { k, v } = prossima;
      inVolo.add(k);
      fai(v, 160).catch(() => null).then((bm) => {
        ricorda(k, bm);
        for (const [chi, coda] of attese) {
          if (bm) for (const x of coda) if (x.k === k && x.n.isConnected && chiave(x.n._v) === k) disegna(x.n, k, bm);
          attese.set(chi, coda.filter((x) => x.k !== k));
        }
      }).finally(() => { inVolo.delete(k); gira(); });
    }
  }
  // Chi si guarda adesso passa davanti; chi non si guarda più esce dalla coda. L'elenco e la pila hanno ognuno la sua:
  // mostrano spesso gli stessi file, e uno solo li legge.
  function vista(nodi, { cima, alta, chi = 'elenco' }) {
    const coda = [];
    for (const n of nodi) {
      const v = n._v;
      const k = chiave(v);
      if (!v.g || n._mini === k || !adatta(v)) continue;
      if (fatte.has(k)) { const bm = fatte.get(k); if (bm) { fatte.delete(k); fatte.set(k, bm); disegna(n, k, bm); } continue; }
      const y = Number((/,\s*([\d.]+)px/.exec(n._dove || '') || [])[1] || 0);
      coda.push({ n, v, k, lontano: y < cima - 40 || y > cima + alta });
    }
    attese.set(chi, coda);
    gira();
  }

  global.SN_DASH_FILE_MINI = {
    vista, url, daFoto,
    uguale: (n, v) => n._mini === chiave(v) && !!n._ico.firstChild,
    sistema(s) { sistema = s; delSistema = s !== 'linux'; },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
