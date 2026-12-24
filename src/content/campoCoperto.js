// Un campo della pagina che l'utente non vede: trasparente, senza niente da mostrare, o sotto un velo che lascia passare
// i clic. Freni per la proposta dell'email (src/content/propostaEmail.js), che decide chi la riceve.
// Regole: patterns/una-conferma-su-un-sito-sta-fuori-dal-suo-documento.md

(function (global) {
  'use strict';
  if (global.SN_CAMPO_COPERTO) return;

  const NODI_MAX = 20000;
  const VELO_MS = 1000;
  // Ombre, contorni e contenuti aggiunti escono dal loro nodo: oltre questa distanza dal campo non si cercano.
  const VICINO = 300;
  const MEZZO = 0.5;

  // Opacità vista dall'utente: quella di tutti gli antenati, anche attraverso gli shadow root, filtri compresi.
  function opacita(el) {
    let o = 1;
    for (let n = el, i = 0; n && i < 256; i++) {
      if (n.nodeType === 1) {
        const cs = stile(n);
        if (cs) {
          if (n === el && (cs.visibility === 'hidden' || cs.visibility === 'collapse')) return 0;
          o *= opacitaPropria(cs);
        }
      }
      n = n.assignedSlot || n.parentElement || (n.parentNode && n.parentNode.host) || null;
    }
    return o;
  }

  function opacitaPropria(cs) {
    let o = 1;
    const v = parseFloat(cs.opacity);
    if (Number.isFinite(v)) o *= v;
    for (const m of String(cs.filter || '').matchAll(/opacity\(\s*([\d.]+)\s*(%?)\s*\)/g)) {
      const f = parseFloat(m[1]);
      if (Number.isFinite(f)) o *= m[2] ? f / 100 : f;
    }
    return o;
  }

  function stile(n, pseudo) {
    try { return n.ownerDocument.defaultView.getComputedStyle(n, pseudo || null); } catch (_) { return null; }
  }

  const px = (v) => parseFloat(v) || 0;

  // L'alfa di un colore calcolato (rgb(), rgba(), color(… / a), transparent); una forma ignota vale opaca.
  function alfa(c) {
    const s = String(c || '').trim();
    if (!s || s === 'transparent') return 0;
    const m = s.match(/^rgba?\(([^)]*)\)$/);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean);
      return p.length >= 4 ? parsePct(p[3]) : 1;
    }
    const b = s.match(/\/\s*([\d.]+%?)\s*\)$/);
    return b ? parsePct(b[1]) : 1;
  }
  function parsePct(v) {
    const f = parseFloat(v);
    if (!Number.isFinite(f)) return 1;
    return /%$/.test(v) ? f / 100 : f;
  }
  const visto = (c) => alfa(c) > 0.1;
  const LATI = ['Top', 'Right', 'Bottom', 'Left'];

  // Un campo dove non si vedrebbero né il testo né il cursore non è fatto per scriverci, qualunque fondo abbia; e uno che
  // non disegna niente di suo (fondo, bordo, contorno, ombra, testo, segnaposto) non si vede.
  function spoglio(el) {
    const cs = stile(el);
    if (!cs) return false;
    const testo = visto(cs.color) && visto(cs.webkitTextFillColor || cs.color);
    const cursore = visto(!cs.caretColor || cs.caretColor === 'auto' ? cs.color : cs.caretColor);
    if (!testo && !cursore) return true;
    if (visto(cs.backgroundColor) || (cs.backgroundImage && cs.backgroundImage !== 'none')) return false;
    for (const lato of LATI) {
      const st = cs[`border${lato}Style`];
      if (st !== 'none' && st !== 'hidden' && px(cs[`border${lato}Width`]) > 0 && visto(cs[`border${lato}Color`])) return false;
    }
    if (cs.outlineStyle !== 'none' && px(cs.outlineWidth) > 0 && visto(cs.outlineColor)) return false;
    if (ombre(cs).some((o) => visto(o.colore))) return false;
    if (el.value && testo) return false;
    if (!el.value && el.placeholder) {
      const ph = stile(el, '::placeholder');
      if (!ph || visto(ph.color)) return false;
    }
    return !cursore;
  }

  // «rgb(…) 0px 0px 0px 30px inset, …»: il valore calcolato mette il colore davanti e le misure in px.
  function ombre(cs) {
    const s = String(cs.boxShadow || '');
    if (!s || s === 'none') return [];
    return s.split(/,(?![^(]*\))/).map((pezzo) => {
      const colore = (pezzo.match(/[a-z-]+\([^)]*\)/) || ['rgb(0,0,0)'])[0];
      const [x = 0, y = 0, , largo = 0] = (pezzo.replace(/[a-z-]+\([^)]*\)/, '').match(/-?[\d.]+px/g) || []).map(px);
      return { colore, x, y, largo, dentro: /\binset\b/.test(pezzo) };
    });
  }

  const inRett = (p, l, t, r, b) => p.x >= l && p.x < r && p.y >= t && p.y < b;

  // Quanto un riquadro `b` con lo stile `cs` copre il punto `p` (0 = niente, 1 = tutto), con qualunque parte dipinga:
  // fondo, bordo, ombra, contorno. Il testo non conta: sopra un campo vero ci sta la sua etichetta.
  function tinta(cs, b, p, sostituito) {
    let passa = 1;
    const copri = (a) => { passa *= 1 - Math.min(1, Math.max(0, a)); };
    const bordo = LATI.map((l) => (/^(none|hidden)$/.test(cs[`border${l}Style`]) ? 0 : px(cs[`border${l}Width`])));
    if (inRett(p, b.left, b.top, b.right, b.bottom)) {
      if (sostituito || (cs.backgroundImage && cs.backgroundImage !== 'none')) copri(1);
      copri(alfa(cs.backgroundColor));
      const lontano = [p.y - b.top, b.right - p.x, b.bottom - p.y, p.x - b.left];
      const lato = LATI.findIndex((_, i) => bordo[i] > 0 && lontano[i] <= bordo[i]);
      if (lato >= 0) copri(cs.borderImageSource && cs.borderImageSource !== 'none' ? 1 : alfa(cs[`border${LATI[lato]}Color`]));
      for (const o of ombre(cs)) {
        if (o.dentro && !inRett(p, b.left + bordo[3] + o.largo + o.x, b.top + bordo[0] + o.largo + o.y,
          b.right - bordo[1] - o.largo + o.x, b.bottom - bordo[2] - o.largo + o.y)) copri(alfa(o.colore));
      }
    } else {
      for (const o of ombre(cs)) {
        if (!o.dentro && inRett(p, b.left - o.largo + o.x, b.top - o.largo + o.y, b.right + o.largo + o.x, b.bottom + o.largo + o.y)) copri(alfa(o.colore));
      }
    }
    if (cs.outlineStyle && cs.outlineStyle !== 'none') {
      const s = px(cs.outlineOffset); const e = s + px(cs.outlineWidth);
      if (inRett(p, b.left - e, b.top - e, b.right + e, b.bottom + e)
        && !inRett(p, b.left - s, b.top - s, b.right + s, b.bottom + s)) copri(alfa(cs.outlineColor));
    }
    return 1 - passa;
  }

  // Dove sta un ::before o ::after: il DOM non lo dice, lo si ricava dallo stile usato e dal blocco che lo contiene.
  function rettAggiunto(n, b, cs, win) {
    const bordi = (l, r) => px(cs[`padding${l}`]) + px(cs[`padding${r}`]) + px(cs[`border${l}Width`]) + px(cs[`border${r}Width`]);
    const intero = cs.boxSizing === 'border-box';
    const w = px(cs.width) + (intero ? 0 : bordi('Left', 'Right'));
    const h = px(cs.height) + (intero ? 0 : bordi('Top', 'Bottom'));
    let left = b.left; let top = b.top;
    if (cs.position === 'fixed') { left = px(cs.left); top = px(cs.top); } else if (cs.position === 'absolute') {
      let q = n; let qs = stile(q);
      while (q && qs && qs.position === 'static' && qs.transform === 'none' && q.parentElement) { q = q.parentElement; qs = stile(q); }
      const qb = q && qs && (qs.position !== 'static' || qs.transform !== 'none') ? q.getBoundingClientRect() : { left: -win.scrollX, top: -win.scrollY };
      left = qb.left + (qs ? px(qs.borderLeftWidth) : 0) + px(cs.left) + px(cs.marginLeft);
      top = qb.top + (qs ? px(qs.borderTopWidth) : 0) + px(cs.top) + px(cs.marginTop);
    }
    return { left, top, right: left + w, bottom: top + h };
  }

  function etichetteDi(el) {
    try { return Array.from(el.labels || []); } catch (_) { return []; }
  }

  const SOSTITUITO = /^(img|canvas|video|svg|picture|iframe|object|embed)$/i;

  // Un velo che lascia passare i clic (pointer-events: none) non risponde ai punti: la ricerca per punti non lo vede,
  // eppure copre il campo. Si cerca fra i nodi del documento, sommando quello che ognuno copre di ogni punto: vale ciò
  // che finisce sopra il campo, non il modo in cui è colorato. L'etichetta del campo prende il clic e glielo passa: idem.
  const veli = new WeakMap();
  function velato(el, r, win, xs, ys, { dubbio = true } = {}) {
    const ora = performance.now();
    const k = [r.left, r.top, r.width, r.height].map(Math.round).join(',');
    const prima = veli.get(el);
    if (prima && ora - prima.t < VELO_MS && prima.k === k) return prima.v;
    const v = cercaVelo(el, r, win, xs, ys, dubbio);
    veli.set(el, { t: ora, v, k });
    return v;
  }

  function cercaVelo(el, r, win, xs, ys, dubbio) {
    const punti = [];
    for (const fy of ys) for (const fx of xs) {
      const x = r.left + r.width * fx; const y = r.top + r.height * fy;
      if (x >= 0 && y >= 0 && x < win.innerWidth && y < win.innerHeight) punti.push({ x, y, passa: 1 });
    }
    if (!punti.length) return false;
    const doc = el.ownerDocument;
    const etichette = etichetteDi(el);
    // Il campo dentro uno shadow root sta, per il documento, al posto del suo host.
    let cima = el;
    for (let i = 0; i < 32; i++) { const h = cima.getRootNode && cima.getRootNode().host; if (!h) break; cima = h; }
    const csCima = stile(cima);
    const posCima = !!csCima && csCima.position !== 'static';
    const zCima = csCima ? (parseInt(csCima.zIndex, 10) || 0) : 0;
    const sopra = (dopo, pos, z) => !(pos && z < 0) && (dopo ? !(posCima && zCima > z) : (pos && (!posCima || z > zCima)));
    const copri = (cs, b, forza, sostituito) => {
      if (forza <= 0) return false;
      for (const p of punti) p.passa *= 1 - tinta(cs, b, p, sostituito) * forza;
      return punti.every((p) => p.passa < MEZZO);
    };
    let walker;
    try { walker = doc.createTreeWalker(doc.documentElement, 1); } catch (_) { return false; }
    let contati = 0;
    for (let n = walker.currentNode; n; n = walker.nextNode()) {
      if (++contati > NODI_MAX) return dubbio;
      if (n === cima || cima.contains(n)) continue;
      let b;
      try { b = n.getBoundingClientRect(); } catch (_) { continue; }
      if (b.left > r.right + VICINO || b.right < r.left - VICINO || b.top > r.bottom + VICINO || b.bottom < r.top - VICINO) continue;
      const cs = stile(n);
      if (!cs || cs.display === 'none') continue;
      const antenato = n.contains(cima);
      const dopo = !antenato && !!(cima.compareDocumentPosition(n) & 4);
      const pos = cs.position !== 'static';
      const z = parseInt(cs.zIndex, 10) || 0;
      let forza = -1;
      const quanto = () => { if (forza < 0) forza = opacita(n); return forza; };
      if (!antenato && cs.visibility === 'visible' && (cs.pointerEvents === 'none' || etichette.some((l) => l.contains(n)))
        && sopra(dopo, pos, z) && punti.some((p) => tinta(cs, b, p, SOSTITUITO.test(n.tagName || '')) > 0)
        && copri(cs, b, quanto(), SOSTITUITO.test(n.tagName || ''))) return true;
      for (const quale of ['::before', '::after']) {
        const cp = stile(n, quale);
        if (!cp || cp.content === 'none' || cp.content === 'normal' || cp.display === 'none' || cp.visibility !== 'visible') continue;
        if (cp.pointerEvents !== 'none') continue;
        const posP = cp.position !== 'static';
        // In un antenato il contenuto aggiunto sta prima o dopo il campo secondo il nome; senza posizione gli sta accanto.
        if (antenato && !posP) continue;
        const zP = parseInt(cp.zIndex, 10) || (antenato ? 0 : z);
        if (!sopra(antenato ? quale === '::after' : dopo, posP || pos, zP)) continue;
        const bp = rettAggiunto(n, b, cp, win);
        if (punti.some((p) => tinta(cp, bp, p, false) > 0) && copri(cp, bp, (antenato ? 1 : quanto()) * opacitaPropria(cp), false)) return true;
      }
    }
    return false;
  }

  // Un clic sull'etichetta posata dentro il campo («Email» al posto del segnaposto) è un clic nel campo, se in quel punto
  // il campo si vede: un'etichetta fuori dal campo, o che lo copre, la pagina la disegna dove vuole.
  function clicSullEtichetta(g, el) {
    const etichette = etichetteDi(el);
    const fino = g.p.findIndex((n) => etichette.includes(n));
    if (fino < 0) return false;
    let r;
    try { r = el.getBoundingClientRect(); } catch (_) { return false; }
    const p = { x: g.x, y: g.y };
    if (!inRett(p, r.left, r.top, r.right, r.bottom)) return false;
    let passa = 1;
    for (const n of g.p.slice(0, fino + 1)) {
      if (n.nodeType !== 1 || n.contains(el)) continue;
      const cs = stile(n);
      if (cs) passa *= 1 - tinta(cs, n.getBoundingClientRect(), p, SOSTITUITO.test(n.tagName || '')) * opacitaPropria(cs);
    }
    return passa >= MEZZO;
  }

  global.SN_CAMPO_COPERTO = { opacita, spoglio, velato, clicSullEtichetta };
})(typeof globalThis !== 'undefined' ? globalThis : self);
