// Le modifiche a una foto come dati (#2347): rotazione, specchio, ritaglio, regolazioni, filtro, e la loro storia.
// Logica pura, niente DOM: chi disegna è src/shared/fotoRitocco.js. L'originale non si tocca mai: si ridisegna dallo stato.

(function (global) {
  'use strict';

  const REGOLAZIONI = Object.freeze(['luce', 'contrasto', 'saturazione', 'calore']);
  const FILTRI = Object.freeze([
    Object.freeze({ id: 'nessuno', nome: 'Originale', css: '' }),
    Object.freeze({ id: 'bn', nome: 'Bianco e nero', css: 'grayscale(1)' }),
    Object.freeze({ id: 'seppia', nome: 'Seppia', css: 'sepia(0.85)' }),
    Object.freeze({ id: 'vivido', nome: 'Vivido', css: 'saturate(1.45) contrast(1.08)' }),
    Object.freeze({ id: 'sbiadito', nome: 'Sbiadito', css: 'contrast(0.82) saturate(0.7) brightness(1.08)' }),
  ]);
  const PROPORZIONI = Object.freeze([
    Object.freeze({ id: 'libera', nome: 'Libera', r: 0 }),
    Object.freeze({ id: '1:1', nome: '1:1', r: 1 }),
    Object.freeze({ id: '4:3', nome: '4:3', r: 4 / 3 }),
    Object.freeze({ id: '16:9', nome: '16:9', r: 16 / 9 }),
  ]);
  // Un ritaglio più piccolo di così (in frazione del lato) è un clic sfuggito, non una scelta.
  const MIN_LATO = 0.02;
  const TETTO_STORIA = 200;

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const limita = (v, a, b) => Math.min(b, Math.max(a, v));
  const r4 = (v) => Math.round(v * 10000) / 10000;

  function iniziale() {
    return { rot: 0, specchioH: false, specchioV: false, ritaglio: null, luce: 0, contrasto: 0, saturazione: 0, calore: 0, filtro: 'nessuno' };
  }

  function rettangolo(r) {
    if (!r || typeof r !== 'object') return null;
    let x = limita(num(r.x), 0, 1);
    let y = limita(num(r.y), 0, 1);
    let w = limita(num(r.w, 1), 0, 1 - x);
    let h = limita(num(r.h, 1), 0, 1 - y);
    if (w < MIN_LATO || h < MIN_LATO) return null;
    x = r4(x); y = r4(y); w = r4(w); h = r4(h);
    // L'immagine intera non è un ritaglio: lo stato torna «originale».
    if (x === 0 && y === 0 && w >= 0.9999 && h >= 0.9999) return null;
    return { x, y, w, h };
  }

  function normalizza(s) {
    const o = s && typeof s === 'object' ? s : {};
    const out = iniziale();
    out.rot = ((Math.round(num(o.rot) / 90) * 90) % 360 + 360) % 360;
    out.specchioH = o.specchioH === true;
    out.specchioV = o.specchioV === true;
    out.ritaglio = rettangolo(o.ritaglio);
    for (const k of REGOLAZIONI) out[k] = Math.round(limita(num(o[k]), -100, 100));
    out.filtro = FILTRI.some((f) => f.id === o.filtro) ? o.filtro : 'nessuno';
    return out;
  }

  function uguali(a, b) { return JSON.stringify(normalizza(a)) === JSON.stringify(normalizza(b)); }
  function eOriginale(s) { return uguali(s, iniziale()); }

  // Ruotare la foto che si vede: il ritaglio gira con lei, e uno specchio orizzontale diventa verticale (e viceversa),
  // perché lo stato tiene prima la rotazione e poi lo specchio.
  function ruota(s, verso) {
    const p = normalizza(s);
    const orario = num(verso) >= 0;
    const r = p.ritaglio;
    return normalizza({
      ...p,
      rot: p.rot + (orario ? 90 : -90),
      specchioH: p.specchioV,
      specchioV: p.specchioH,
      ritaglio: r ? (orario ? { x: 1 - r.y - r.h, y: r.x, w: r.h, h: r.w } : { x: r.y, y: 1 - r.x - r.w, w: r.h, h: r.w }) : null,
    });
  }

  function capovolgi(s, asse) {
    const p = normalizza(s);
    const r = p.ritaglio;
    if (asse === 'v') return normalizza({ ...p, specchioV: !p.specchioV, ritaglio: r ? { ...r, y: 1 - r.y - r.h } : null });
    return normalizza({ ...p, specchioH: !p.specchioH, ritaglio: r ? { ...r, x: 1 - r.x - r.w } : null });
  }

  function ritaglia(s, r) { return normalizza({ ...normalizza(s), ritaglio: r }); }

  function regola(s, campo, valore) {
    if (!REGOLAZIONI.includes(campo)) return normalizza(s);
    return normalizza({ ...normalizza(s), [campo]: valore });
  }

  function filtra(s, id) { return normalizza({ ...normalizza(s), filtro: id }); }

  // Il filtro del canvas (ctx.filter): regolazioni e filtro scelto, nell'ordine in cui li legge Chromium.
  function filtroCanvas(s) {
    const p = normalizza(s);
    const parti = [];
    if (p.luce) parti.push(`brightness(${r4(1 + p.luce / 100 * 0.8)})`);
    if (p.contrasto) parti.push(`contrast(${r4(1 + p.contrasto / 100 * 0.8)})`);
    if (p.saturazione) parti.push(`saturate(${r4(1 + p.saturazione / 100)})`);
    const f = FILTRI.find((x) => x.id === p.filtro);
    if (f && f.css) parti.push(f.css);
    return parti.length ? parti.join(' ') : 'none';
  }

  // Il calore è una velatura arancio o azzurra in luce soffusa: il filtro del canvas non ha un «calore» suo.
  function velaturaCalore(s) {
    const c = normalizza(s).calore;
    if (!c) return null;
    const a = r4(Math.abs(c) / 100 * 0.45);
    return c > 0 ? { colore: `rgba(255, 138, 40, ${a})` } : { colore: `rgba(40, 130, 255, ${a})` };
  }

  // Misure della foto girata, e della parte che esce dopo il ritaglio, in pixel della sorgente.
  function misureOrientate(w, h, s) {
    const p = normalizza(s);
    return p.rot % 180 ? { w: Math.max(1, Math.round(h)), h: Math.max(1, Math.round(w)) } : { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
  }
  function areaRitaglio(w, h, s) {
    const o = misureOrientate(w, h, s);
    const r = normalizza(s).ritaglio || { x: 0, y: 0, w: 1, h: 1 };
    const x = Math.round(r.x * o.w);
    const y = Math.round(r.y * o.h);
    return { x, y, w: Math.max(1, Math.min(o.w - x, Math.round(r.w * o.w))), h: Math.max(1, Math.min(o.h - y, Math.round(r.h * o.h))) };
  }

  // Il riquadro di ritaglio che si trascina: `maniglia` fra n, s, e, o, ne, no, se, so, o «sposta». dx e dy in frazioni.
  // `prop` è il rapporto larghezza/altezza in pixel della foto girata (0 = libero), `aspetto` quello della foto girata.
  function trascinaRitaglio(r0, maniglia, dx, dy, prop = 0, aspetto = 1) {
    const r = r0 ? { ...r0 } : { x: 0, y: 0, w: 1, h: 1 };
    if (maniglia === 'sposta') {
      r.x = limita(r.x + dx, 0, 1 - r.w);
      r.y = limita(r.y + dy, 0, 1 - r.h);
      return r;
    }
    let x1 = r.x; let y1 = r.y; let x2 = r.x + r.w; let y2 = r.y + r.h;
    if (maniglia.includes('o')) x1 = limita(x1 + dx, 0, x2 - MIN_LATO);
    if (maniglia.includes('e')) x2 = limita(x2 + dx, x1 + MIN_LATO, 1);
    if (maniglia.includes('n')) y1 = limita(y1 + dy, 0, y2 - MIN_LATO);
    if (maniglia.includes('s')) y2 = limita(y2 + dy, y1 + MIN_LATO, 1);
    let out = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    if (prop > 0) out = conProporzione(out, prop, aspetto, maniglia);
    return out;
  }

  // Stringe il riquadro alla proporzione chiesta, tenendo fermo il lato opposto alla maniglia, dentro la foto.
  function conProporzione(r, prop, aspetto = 1, maniglia = 'se') {
    const k = prop / (aspetto > 0 ? aspetto : 1);
    let w = r.w;
    let h = r.h;
    if (w / h > k) w = h * k; else h = w / k;
    const daDestra = maniglia.includes('o');
    const daSotto = maniglia.includes('n');
    let x = daDestra ? r.x + r.w - w : r.x;
    let y = daSotto ? r.y + r.h - h : r.y;
    if (maniglia === 'centro') { x = r.x + (r.w - w) / 2; y = r.y + (r.h - h) / 2; }
    x = limita(x, 0, 1 - w);
    y = limita(y, 0, 1 - h);
    return { x, y, w, h };
  }

  // ── la storia: ogni gesto finito è un passo; annullare e rifare non perdono niente finché non si cambia strada ──
  function storia(s) { return { passi: [normalizza(s)], i: 0 }; }
  function corrente(st) { return st.passi[st.i]; }
  function aggiungi(st, s) {
    const n = normalizza(s);
    if (uguali(n, corrente(st))) return st;
    const passi = st.passi.slice(0, st.i + 1).concat([n]);
    const via = Math.max(0, passi.length - TETTO_STORIA);
    return { passi: passi.slice(via), i: passi.length - 1 - via };
  }
  const puoIndietro = (st) => st.i > 0;
  const puoAvanti = (st) => st.i < st.passi.length - 1;
  function indietro(st) { return puoIndietro(st) ? { ...st, i: st.i - 1 } : st; }
  function avanti(st) { return puoAvanti(st) ? { ...st, i: st.i + 1 } : st; }

  // Il nome della copia salvata: quello della foto, con «modificata» e l'estensione del formato che esce.
  function nomeCopia(nome, tipo) {
    const base = String(nome || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\.[a-z0-9]{1,5}$/i, '').trim().slice(0, 80) || 'foto';
    return `${base} modificata.${tipo === 'image/jpeg' ? 'jpg' : 'png'}`;
  }
  // Una foto JPEG resta JPEG (una PNG sarebbe molte volte più pesante); il resto esce PNG, che tiene la trasparenza.
  function tipoUscita(tipo) { return /^image\/jpe?g$/i.test(String(tipo || '')) ? 'image/jpeg' : 'image/png'; }

  global.SN_FOTO_MODIFICHE = Object.freeze({
    REGOLAZIONI, FILTRI, PROPORZIONI, MIN_LATO,
    iniziale, normalizza, uguali, eOriginale,
    ruota, capovolgi, ritaglia, regola, filtra,
    filtroCanvas, velaturaCalore, misureOrientate, areaRitaglio, trascinaRitaglio, conProporzione,
    storia, corrente, aggiungi, puoIndietro, puoAvanti, indietro, avanti,
    nomeCopia, tipoUscita,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
