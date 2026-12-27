// I dati personali che si riconoscono dalla loro forma (#3489): email, IBAN, codice fiscale, telefono, carta. Li cerca il
// codice e non il modello perché coprirli deve funzionare anche senza rete, e perché il testo di una cattura non esca dal
// computer. Nomi e indirizzi, che una forma non ce l'hanno, li trova il modello (PHOTO_DATA).

(function (global) {
  'use strict';

  // L'ordine è quello in cui si nominano nelle proposte.
  const TIPI = Object.freeze(['nome', 'codice fiscale', 'data di nascita', 'indirizzo', 'telefono', 'email', 'IBAN', 'carta', 'documento', 'targa', 'firma', 'password']);
  // Oltre, è una pagina di soli dati (una rubrica): la copre comunque tutta fin qui, e il modello di norma ne dà poche decine.
  const TETTO = 800;

  function guardiano() {
    if (!global.SN_GUARDIANO_STATICO && typeof require === 'function') require('./guardianoStatico.js');
    return global.SN_GUARDIANO_STATICO;
  }

  const FORME = [
    { tipo: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g },
    { tipo: 'codice fiscale', re: /(?<![A-Za-z0-9])[A-Z]{6}[ ]?\d{2}[A-Z]\d{2}[ ]?[A-Z]\d{3}[A-Z](?![A-Za-z0-9])/gi },
    { tipo: 'IBAN', re: /(?<![A-Za-z0-9])[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}(?![A-Za-z0-9])/gi, ok: (t) => guardiano().ibanValido(t), accorcia: true },
    { tipo: 'carta', re: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, ok: (t) => guardiano().cartaValida(t) },
    // Prefisso internazionale, cellulare italiano, fisso col prefisso staccato, forma americana: un numero di fattura o
    // una partita IVA non ne ha nessuna.
    { tipo: 'telefono', re: /(?<![\w+])(?:(?:\+|00)[1-9]\d{0,2}[ .\-/]?(?:\(?\d{1,4}\)?[ .\-/]?){2,5}\d{2,4}|3\d{2}[ .\-/]?\d{3}[ .\-]?\d{3,4}|3\d{2}(?:[ .\-]\d{2,3}){3}|0[1-9]\d{0,2}[ .\-/]\d{2,4}(?:[ .\-]?\d{2,4}){1,2}|\(0\d{1,3}\)[ ]?\d{5,8}|\(\d{3}\)[ ]?\d{3}-\d{4})(?!\w)/g,
      ok: (t) => { const n = t.replace(/\D/g, '').length; return n >= 8 && n <= 15; } },
  ];

  // [{ tipo, da, a }] nel testo, senza sovrapposizioni: vince la forma più in alto nell'elenco.
  function trova(testo) {
    const s = String(testo || '');
    const out = [];
    const libero = (da, a) => !out.some((x) => da < x.a && a > x.da);
    for (const f of FORME) {
      f.re.lastIndex = 0;
      for (const m of s.matchAll(f.re)) {
        let t = m[0];
        // «IT60 X054… intestato a»: la parola dopo può restare attaccata al codice; si toglie finché i conti tornano.
        while (f.ok && !f.ok(t) && f.accorcia && t.includes(' ')) t = t.slice(0, t.lastIndexOf(' '));
        if (f.ok && !f.ok(t)) continue;
        if (libero(m.index, m.index + t.length)) out.push({ tipo: f.tipo, da: m.index, a: m.index + t.length });
        if (out.length >= TETTO) return out;
      }
    }
    return out.sort((a, b) => a.da - b.da);
  }

  // ── nella pagina catturata: dove stanno, in pixel della finestra ──
  const SALTA = /^(script|style|noscript|template|textarea|select|option|svg|canvas|iframe)$/i;
  function inPagina(win) {
    const doc = win.document;
    const vw = win.innerWidth;
    const vh = win.innerHeight;
    const out = [];
    const metti = (tipo, r) => {
      const x = Math.max(0, r.left); const y = Math.max(0, r.top);
      const w = Math.min(vw, r.right) - x; const h = Math.min(vh, r.bottom) - y;
      if (w >= 2 && h >= 2 && out.length < TETTO) out.push({ tipo, x, y, w, h });
    };
    // Coperto da un altro elemento (una finestra della pagina) nella foto non c'è: coprirlo nasconderebbe altro.
    const siVede = (el, r) => {
      const x = Math.min(vw - 1, Math.max(0, (r.left + r.right) / 2));
      const y = Math.min(vh - 1, Math.max(0, (r.top + r.bottom) / 2));
      const radice = el.getRootNode && el.getRootNode();
      const sopra = (radice && radice.elementFromPoint ? radice : doc).elementFromPoint(x, y);
      return !sopra || sopra === el || el.contains(sopra) || sopra.contains(el);
    };
    const cerca = (nodi) => {
      const testo = nodi.map((n) => n.data).join('');
      if (testo.length < 8) return;
      for (const t of trova(testo)) {
        const punto = (pos, fine) => {
          let k = 0;
          for (const n of nodi) { if (pos < k + n.data.length || (fine && pos === k + n.data.length)) return [n, pos - k]; k += n.data.length; }
          return null;
        };
        const a = punto(t.da, false);
        const b = punto(t.a, true);
        if (!a || !b) continue;
        const rg = doc.createRange();
        rg.setStart(a[0], a[1]);
        rg.setEnd(b[0], b[1]);
        for (const r of rg.getClientRects()) if (r.width && siVede(a[0].parentElement, r)) metti(t.tipo, r);
      }
    };
    // Un IBAN può essere spezzato fra più pezzi colorati della stessa riga: si legge per blocchi, non per nodi.
    const radici = [doc.body];
    for (let i = 0; i < radici.length; i++) {
      if (!radici[i]) continue;
      const giro = doc.createTreeWalker(radici[i], win.NodeFilter.SHOW_ELEMENT | win.NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (n.nodeType === 1 && (SALTA.test(n.localName) || n.hasAttribute('data-sn-ui')) ? win.NodeFilter.FILTER_REJECT : win.NodeFilter.FILTER_ACCEPT),
      });
      let nodi = [];
      let blocco = null;
      for (let n = giro.nextNode(); n; n = giro.nextNode()) {
        if (n.nodeType === 1) {
          if (n.shadowRoot) radici.push(n.shadowRoot);
          if (n.localName === 'br') { cerca(nodi); nodi = []; }
          continue;
        }
        let el = n.parentElement;
        while (el && el.parentElement && /^inline$|^contents$/.test(win.getComputedStyle(el).display)) el = el.parentElement;
        if (el !== blocco) { cerca(nodi); nodi = []; blocco = el; }
        nodi.push(n);
      }
      cerca(nodi);
      for (const c of radici[i].querySelectorAll('input, textarea')) {
        if (/^(password|hidden|checkbox|radio|file|range|color|image)$/i.test(c.type) || !c.value) continue;
        const trovati = trova(c.value);
        if (!trovati.length) continue;
        const r = c.getBoundingClientRect();
        if (siVede(c, r)) metti(trovati[0].tipo, r);
      }
    }
    return out;
  }

  // Da pixel della finestra a frazioni della foto catturata (`pezzo` = la parte scelta col mirino).
  function inFrazioni(dati, vista, pezzo = null) {
    const p = pezzo || { x: 0, y: 0, w: vista.w, h: vista.h };
    return pulisci((dati || []).map((d) => ({ tipo: d.tipo, x: (d.x - p.x) / p.w, y: (d.y - p.y) / p.h, w: d.w / p.w, h: d.h / p.h })));
  }

  // Riquadri che arrivano da una pagina o da un modello: solo tipi noti e numeri dentro la foto.
  function pulisci(v) {
    const out = [];
    for (const d of Array.isArray(v) ? v.slice(0, TETTO * 2) : []) {
      if (!d || ![d.x, d.y, d.w, d.h].every((n) => Number.isFinite(n))) continue;
      const tipo = TIPI.find((t) => t.toLowerCase() === String(d.tipo || '').trim().toLowerCase());
      if (!tipo) continue;
      const x = Math.max(0, d.x); const y = Math.max(0, d.y);
      const w = Math.min(1, d.x + d.w) - x; const h = Math.min(1, d.y + d.h) - y;
      // Sotto il millesimo non è un dato: è il bordo di uno che sta fuori dal ritaglio.
      if (w < 0.001 || h < 0.001) continue;
      out.push({ tipo, x, y, w, h });
      if (out.length >= TETTO) break;
    }
    return out;
  }

  // Una scritta sola per lo stesso dato trovato due volte (dalla forma e dal modello): conta quanto si coprono a vicenda.
  function unisci(primi, altri) {
    const out = [...primi];
    for (const d of altri) {
      const doppio = primi.some((p) => {
        const w = Math.min(p.x + p.w, d.x + d.w) - Math.max(p.x, d.x);
        const h = Math.min(p.y + p.h, d.y + d.h) - Math.max(p.y, d.y);
        return w > 0 && h > 0 && w * h > 0.6 * Math.min(p.w * p.h, d.w * d.h);
      });
      if (!doppio) out.push(d);
    }
    return out;
  }

  // «email e IBAN», «nome, telefono e IBAN».
  const tipiDi = (dati) => TIPI.filter((t) => (dati || []).some((d) => d.tipo === t));
  const elenco = (nomi) => (nomi.length < 2 ? nomi.join('') : `${nomi.slice(0, -1).join(', ')} e ${nomi[nomi.length - 1]}`);

  global.SN_DATI_PERSONALI = Object.freeze({ TIPI, TETTO, trova, inPagina, inFrazioni, pulisci, unisci, tipiDi, elenco });
})(typeof globalThis !== 'undefined' ? globalThis : this);
