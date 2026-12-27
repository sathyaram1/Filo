// I fotogrammi del lettore video (#3491): figurine della barra, inizio e fine di un pezzo, il fotogramma da copiare.
// Li prende da un secondo <video> nascosto, così il video che si guarda non si muove; per un file del computer legge i
// byte da filo://video-aperto, perché da un file: Chromium non lascia leggere le immagini.

(function (global) {
  'use strict';

  const LARGA = 192;
  const FIGURINE = 100;
  const ATTESA_MS = 8000;

  function crea({ sorgente, durata }) {
    let v = null;
    let url = '';
    let coda = Promise.resolve();
    let chiuso = false;
    let urgenti = 0;
    const figurine = new Map();

    const passo = () => Math.max(1, (durata() || 0) / FIGURINE);
    const casella = (t) => Math.round(t / passo());

    function video() {
      const s = sorgente();
      if (v && url === s) return v;
      if (v) { v.removeAttribute('src'); v.load(); }
      if (url !== s) figurine.clear();
      url = s;
      v = document.createElement('video');
      v.muted = true;
      v.preload = 'auto';
      // Con l'origine dichiarata la tela resta leggibile; se chi serve il file non la concede, le figurine mancano e basta.
      if (new URL(s, location.href).origin !== location.origin || location.protocol === 'file:') v.crossOrigin = 'anonymous';
      v.src = s;
      return v;
    }
    const evento = (el, buoni, ms = ATTESA_MS) => new Promise((ok, no) => {
      const via = () => { clearTimeout(t); for (const e of [...buoni, 'error']) el.removeEventListener(e, su); };
      const su = (e) => { via(); if (e.type === 'error') no(new Error('video')); else ok(); };
      const t = setTimeout(() => { via(); no(new Error('tempo')); }, ms);
      for (const e of [...buoni, 'error']) el.addEventListener(e, su);
    });
    async function vai(t) {
      const el = video();
      if (el.error) throw new Error('video');
      if (el.readyState < 1) await evento(el, ['loadedmetadata']);
      const meta = Math.max(0, Math.min(t, (Number.isFinite(el.duration) ? el.duration : t) - 0.05));
      if (Math.abs(el.currentTime - meta) < 0.001 && el.readyState >= 2) return el;
      const fatto = evento(el, ['seeked']);
      el.currentTime = meta;
      await fatto;
      if (el.readyState < 2) await evento(el, ['loadeddata', 'canplay']);
      return el;
    }
    // Il video nascosto è uno: chi lo usa sta in fila.
    function inFila(fai) {
      const p = coda.then(() => (chiuso ? null : fai()));
      coda = p.catch(() => {});
      return p;
    }
    function tela(el, larga = 0) {
      const w = el.videoWidth;
      const h = el.videoHeight;
      if (!w || !h) throw new Error('vuoto');
      const k = larga ? Math.min(1, larga / Math.max(w, h)) : 1;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d', { willReadFrequently: !!larga }).drawImage(el, 0, 0, c.width, c.height);
      return c;
    }

    // La figurina più vicina a `t`, o quella giusta appena c'è. `pronta(t)`: quella già in memoria.
    const pronta = (t) => figurine.get(casella(t)) || null;
    async function figurina(t, { urgente = true } = {}) {
      const c = casella(t);
      if (figurine.has(c)) return figurine.get(c);
      if (urgente) urgenti += 1;
      try {
        return await inFila(async () => {
          if (figurine.has(c)) return figurine.get(c);
          const f = tela(await vai(c * passo()), LARGA);
          figurine.set(c, f);
          return f;
        });
      } finally { if (urgente) urgenti -= 1; }
    }
    // L'immagine esatta di un istante, piccola: i bordi di un pezzo.
    const istante = (t, larga = LARGA) => inFila(async () => tela(await vai(t), larga));

    // Tutte le figurine, dalle più vicine al punto in cui sei; cedono il passo a chi ne aspetta una.
    async function prepara(da) {
      const n = Math.floor((durata() || 0) / passo());
      const qui = casella(da());
      const giro = [...Array(n + 1).keys()].sort((a, b) => Math.abs(a - qui) - Math.abs(b - qui));
      for (const c of giro) {
        if (chiuso) return;
        while (urgenti > 0 || document.hidden) { await new Promise((ok) => setTimeout(ok, 300)); if (chiuso) return; }
        try { await figurina(c * passo(), { urgente: false }); } catch (_) { return; }
        await new Promise((ok) => (global.requestIdleCallback ? global.requestIdleCallback(ok, { timeout: 500 }) : setTimeout(ok, 60)));
      }
    }

    // Quanto è netta un'immagine: la varianza dei suoi salti fra pixel vicini.
    function nitidezza(c) {
      const k = Math.min(1, 320 / c.width);
      const p = document.createElement('canvas');
      p.width = Math.max(3, Math.round(c.width * k));
      p.height = Math.max(3, Math.round(c.height * k));
      const x = p.getContext('2d', { willReadFrequently: true });
      x.drawImage(c, 0, 0, p.width, p.height);
      const d = x.getImageData(0, 0, p.width, p.height).data;
      const g = (i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      let somma = 0;
      let quadri = 0;
      let n = 0;
      for (let y = 1; y < p.height - 1; y++) {
        for (let q = 1; q < p.width - 1; q++) {
          const i = (y * p.width + q) * 4;
          const l = 4 * g(i) - g(i - 4) - g(i + 4) - g(i - p.width * 4) - g(i + p.width * 4);
          somma += l;
          quadri += l * l;
          n += 1;
        }
      }
      const m = somma / n;
      return quadri / n - m * m;
    }

    // I fotogrammi attorno a `t` e, fra loro, il più nitido: quello che si vede vince se la differenza è poca.
    async function vicini(t, fps) {
      const dt = 1 / (fps || 30);
      return inFila(async () => {
        const out = [];
        for (const k of [-3, -2, -1, 0, 1, 2, 3]) {
          const q = t + k * dt;
          if (q < 0) continue;
          const c = tela(await vai(q));
          out.push({ t: q, tela: c, netta: nitidezza(c), qui: k === 0 });
        }
        const qui = Math.max(0, out.findIndex((x) => x.qui));
        let migliore = qui;
        out.forEach((x, i) => { if (x.netta > out[migliore].netta * (migliore === qui ? 1.15 : 1)) migliore = i; });
        return { lista: out, scelto: migliore };
      });
    }

    function chiudi() {
      chiuso = true;
      figurine.clear();
      if (v) { v.removeAttribute('src'); v.load(); v = null; }
    }

    return { figurina, pronta, istante, prepara, vicini, chiudi };
  }

  // Il fotogramma come lo si vede: girato e specchiato.
  function conModifiche(tela, { ruota = 0, specchia = false } = {}) {
    if (!ruota && !specchia) return tela;
    const dritto = ruota % 180 === 0;
    const c = document.createElement('canvas');
    c.width = dritto ? tela.width : tela.height;
    c.height = dritto ? tela.height : tela.width;
    const x = c.getContext('2d');
    x.translate(c.width / 2, c.height / 2);
    if (specchia) x.scale(-1, 1);
    x.rotate((ruota * Math.PI) / 180);
    x.drawImage(tela, -tela.width / 2, -tela.height / 2);
    return c;
  }

  global.SN_LETTORE_FOTOGRAMMI = { crea, conModifiche };
})(typeof globalThis !== 'undefined' ? globalThis : self);
