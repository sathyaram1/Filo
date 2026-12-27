// Le modifiche a una foto come dati (#2347, #3489): rotazione, raddrizzamento, ritaglio, luce, filtro, coperture, segni,
// uscita, e la loro storia. Logica pura, niente DOM: disegna src/shared/fotoDisegno.js. L'originale non si tocca mai.
// Coperture e segni stanno in frazioni della foto SORGENTE: ritagliare o girare dopo non li stacca dal loro punto.

(function (global) {
  'use strict';

  const REGOLAZIONI = Object.freeze(['luce', 'contrasto', 'saturazione', 'calore']);
  const FILTRI = Object.freeze([
    Object.freeze({ id: 'nessuno', nome: 'Nessuno', css: () => '' }),
    Object.freeze({ id: 'bn', nome: 'Bianco e nero', css: (f) => `grayscale(${r4(f)})` }),
    Object.freeze({ id: 'seppia', nome: 'Seppia', css: (f) => `sepia(${r4(0.85 * f)})` }),
    Object.freeze({ id: 'vivido', nome: 'Vivido', css: (f) => `saturate(${r4(1 + 0.45 * f)}) contrast(${r4(1 + 0.08 * f)})` }),
    Object.freeze({ id: 'sbiadito', nome: 'Sbiadito', css: (f) => `contrast(${r4(1 - 0.18 * f)}) saturate(${r4(1 - 0.3 * f)}) brightness(${r4(1 + 0.08 * f)})` }),
  ]);
  const PROPORZIONI = Object.freeze([
    Object.freeze({ id: 'libera', nome: 'Libera', r: 0 }),
    Object.freeze({ id: '1:1', nome: '1:1', r: 1 }),
    Object.freeze({ id: '4:3', nome: '4:3', r: 4 / 3 }),
    Object.freeze({ id: '16:9', nome: '16:9', r: 16 / 9 }),
  ]);
  const FORME = Object.freeze([
    Object.freeze({ id: 'penna', nome: 'Penna' }),
    Object.freeze({ id: 'freccia', nome: 'Freccia' }),
    Object.freeze({ id: 'riquadro', nome: 'Riquadro' }),
    Object.freeze({ id: 'testo', nome: 'Testo' }),
  ]);
  // In frazione del lato lungo della foto: un segno pesa uguale su una foto grande e su una piccola.
  const SPESSORI = Object.freeze([
    Object.freeze({ id: 'sottile', nome: 'Sottile', v: 0.0025 }),
    Object.freeze({ id: 'medio', nome: 'Medio', v: 0.005 }),
    Object.freeze({ id: 'grosso', nome: 'Grosso', v: 0.01 }),
  ]);
  const COLORI = Object.freeze([
    Object.freeze({ id: '#e5352b', nome: 'Rosso' }),
    Object.freeze({ id: '#f2a900', nome: 'Giallo' }),
    Object.freeze({ id: '#1f8a4c', nome: 'Verde' }),
    Object.freeze({ id: '#1d6fd1', nome: 'Blu' }),
    Object.freeze({ id: '#111111', nome: 'Nero' }),
    Object.freeze({ id: '#ffffff', nome: 'Bianco' }),
  ]);
  const FORMATI = Object.freeze([
    Object.freeze({ id: 'image/jpeg', nome: 'JPG', est: 'jpg' }),
    Object.freeze({ id: 'image/png', nome: 'PNG', est: 'png' }),
    Object.freeze({ id: 'image/webp', nome: 'WebP', est: 'webp' }),
  ]);
  // Un ritaglio più piccolo di così (in frazione del lato) è un clic sfuggito, non una scelta.
  const MIN_LATO = 0.02;
  // Oltre, raddrizzare è girare: c'è «Ruota».
  const MAX_ANGOLO = 45;
  const TETTO_STORIA = 200;
  // Una foto non ne porta mai tanti: oltre è un errore in serie, non un lavoro.
  const TETTO_OGGETTI = 1000;
  const TETTO_PUNTI = 5000;
  const TETTO_TESTO = 2000;

  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const limita = (v, a, b) => Math.min(b, Math.max(a, v));
  const r4 = (v) => Math.round(v * 10000) / 10000;
  const r5 = (v) => Math.round(v * 100000) / 100000;

  function iniziale() {
    return {
      rot: 0, angolo: 0, specchioH: false, specchioV: false, ritaglio: null, luce: 0, contrasto: 0, saturazione: 0, calore: 0,
      filtro: 'nessuno', forza: 100, coperture: [], segni: [], uscita: { maxByte: 0, formato: '', lato: 0 }, posizione: false,
    };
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

  const coloreValido = (c, d) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? String(c).toLowerCase() : d);
  const idValido = (v) => (/^[\w-]{1,40}$/.test(String(v || '')) ? String(v) : '');
  function punti(v, max) {
    const out = [];
    for (const p of Array.isArray(v) ? v.slice(0, max) : []) {
      if (!Array.isArray(p) || !Number.isFinite(Number(p[0])) || !Number.isFinite(Number(p[1]))) continue;
      // Un segno può sporgere dalla foto, non finire lontano da lei.
      out.push([r5(limita(Number(p[0]), -1, 2)), r5(limita(Number(p[1]), -1, 2))]);
    }
    return out;
  }
  function coperture(v) {
    const out = [];
    for (const c of Array.isArray(v) ? v.slice(0, TETTO_OGGETTI) : []) {
      const p = c && punti(c.p, 4);
      if (!p || p.length !== 4) continue;
      out.push({ id: idValido(c.id) || `c${out.length + 1}`, p, colore: coloreValido(c.colore, '#111111'), tipo: typeof c.tipo === 'string' ? c.tipo.slice(0, 40) : '' });
    }
    return out;
  }
  const MIN_PUNTI = { penna: 2, freccia: 2, riquadro: 4, testo: 1 };
  function segni(v) {
    const out = [];
    for (const s of Array.isArray(v) ? v.slice(0, TETTO_OGGETTI) : []) {
      if (!s || !MIN_PUNTI[s.forma]) continue;
      const p = punti(s.p, s.forma === 'penna' ? TETTO_PUNTI : MIN_PUNTI[s.forma]);
      if (p.length < MIN_PUNTI[s.forma]) continue;
      const testo = typeof s.testo === 'string' ? s.testo.slice(0, TETTO_TESTO) : '';
      if (s.forma === 'testo' && !testo.trim()) continue;
      const q = punti([s.q], 1)[0] || null;
      out.push({
        id: idValido(s.id) || `s${out.length + 1}`, forma: s.forma, p, testo, q,
        colore: coloreValido(s.colore, '#e5352b'), spessore: SPESSORI.some((x) => x.id === s.spessore) ? s.spessore : 'medio',
      });
    }
    return out;
  }
  function uscita(v) {
    const o = v && typeof v === 'object' ? v : {};
    return {
      maxByte: Math.round(limita(num(o.maxByte), 0, 1e10)),
      formato: FORMATI.some((f) => f.id === o.formato) ? o.formato : '',
      lato: Math.round(limita(num(o.lato), 0, 100000)),
    };
  }

  function normalizza(s) {
    const o = s && typeof s === 'object' ? s : {};
    const out = iniziale();
    out.rot = ((Math.round(num(o.rot) / 90) * 90) % 360 + 360) % 360;
    // `+ 0`: un angolo di «meno zero» non è diverso da zero.
    out.angolo = Math.round(limita(num(o.angolo), -MAX_ANGOLO, MAX_ANGOLO) * 100) / 100 + 0;
    out.specchioH = o.specchioH === true;
    out.specchioV = o.specchioV === true;
    out.ritaglio = rettangolo(o.ritaglio);
    for (const k of REGOLAZIONI) out[k] = Math.round(limita(num(o[k]), -100, 100));
    out.filtro = FILTRI.some((f) => f.id === o.filtro) ? o.filtro : 'nessuno';
    out.forza = out.filtro === 'nessuno' ? 100 : Math.round(limita(num(o.forza, 100), 5, 100));
    out.coperture = coperture(o.coperture);
    out.segni = segni(o.segni);
    out.uscita = uscita(o.uscita);
    out.posizione = o.posizione === true;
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
    if (asse === 'v') return normalizza({ ...p, angolo: -p.angolo, specchioV: !p.specchioV, ritaglio: r ? { ...r, y: 1 - r.y - r.h } : null });
    return normalizza({ ...p, angolo: -p.angolo, specchioH: !p.specchioH, ritaglio: r ? { ...r, x: 1 - r.x - r.w } : null });
  }

  function ritaglia(s, r) { return normalizza({ ...normalizza(s), ritaglio: r }); }
  function raddrizza(s, angolo) { return normalizza({ ...normalizza(s), angolo }); }

  function regola(s, campo, valore) {
    if (!REGOLAZIONI.includes(campo)) return normalizza(s);
    return normalizza({ ...normalizza(s), [campo]: valore });
  }

  function filtra(s, id, forza = 100) { return normalizza({ ...normalizza(s), filtro: id, forza }); }
  function esci(s, parti) { const p = normalizza(s); return normalizza({ ...p, uscita: { ...p.uscita, ...parti } }); }

  // ── coperture e segni: una lista per campo, stesso modo di mettere, cambiare e togliere ──
  let progressivo = 0;
  function nuovoId(campo) { progressivo += 1; return `${campo[0]}${Date.now().toString(36)}${progressivo.toString(36)}`; }
  function metti(s, campo, oggetto) {
    const p = normalizza(s);
    const id = idValido(oggetto && oggetto.id) || nuovoId(campo);
    return normalizza({ ...p, [campo]: [...p[campo].filter((x) => x.id !== id), { ...oggetto, id }] });
  }
  function cambia(s, campo, id, parti) {
    const p = normalizza(s);
    return normalizza({ ...p, [campo]: p[campo].map((x) => (x.id === id ? { ...x, ...parti, id } : x)) });
  }
  function leva(s, campo, id) {
    const p = normalizza(s);
    const via = Array.isArray(id) ? id : [id];
    return normalizza({ ...p, [campo]: p[campo].filter((x) => !via.includes(x.id)) });
  }

  // ── geometria: dalla foto sorgente al piano che si vede (girato, specchiato, raddrizzato; il ritaglio viene dopo) ──
  const RAD = Math.PI / 180;
  // Raddrizzando la foto si ingrandisce quanto basta a non lasciare angoli vuoti: il piano resta della stessa misura.
  function ingrandimento(w, h, angolo) {
    const a = Math.abs(angolo) * RAD;
    return Math.cos(a) + Math.max(w / h, h / w) * Math.sin(a);
  }
  // [a, b, c, d, e, f] come il canvas: x' = a·x + c·y + e, y' = b·x + d·y + f, in pixel della sorgente e del piano.
  function matrice(w, h, s) {
    const p = normalizza(s);
    const o = misureOrientate(w, h, p);
    const k = ingrandimento(o.w, o.h, p.angolo);
    const [ca, sa] = [Math.cos(p.angolo * RAD) * k, Math.sin(p.angolo * RAD) * k];
    const [cr, sr] = [Math.round(Math.cos(p.rot * RAD)), Math.round(Math.sin(p.rot * RAD))];
    const mx = p.specchioH ? -1 : 1;
    const my = p.specchioV ? -1 : 1;
    const [a1, b1, c1, d1] = [mx * cr, my * sr, -mx * sr, my * cr];
    const a = ca * a1 - sa * b1;
    const b = sa * a1 + ca * b1;
    const c = ca * c1 - sa * d1;
    const d = sa * c1 + ca * d1;
    return [a, b, c, d, o.w / 2 - (a * w + c * h) / 2, o.h / 2 - (b * w + d * h) / 2];
  }
  // Un punto in frazioni della sorgente → in frazioni del piano, e ritorno.
  function alPiano(w, h, s, pt) {
    const m = matrice(w, h, s);
    const o = misureOrientate(w, h, s);
    const x = pt[0] * w;
    const y = pt[1] * h;
    return [(m[0] * x + m[2] * y + m[4]) / o.w, (m[1] * x + m[3] * y + m[5]) / o.h];
  }
  function allaSorgente(w, h, s, pt) {
    const m = matrice(w, h, s);
    const o = misureOrientate(w, h, s);
    const x = pt[0] * o.w - m[4];
    const y = pt[1] * o.h - m[5];
    const det = m[0] * m[3] - m[1] * m[2];
    return [(m[3] * x - m[2] * y) / det / w, (m[0] * y - m[1] * x) / det / h];
  }
  // Un rettangolo del piano (frazioni) come i suoi quattro angoli sulla sorgente.
  function quattroAngoli(w, h, s, r) {
    return [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map((p) => allaSorgente(w, h, s, p));
  }

  // Il filtro del canvas (ctx.filter): regolazioni e filtro scelto, nell'ordine in cui li legge Chromium.
  function filtroCanvas(s) {
    const p = normalizza(s);
    const parti = [];
    if (p.luce) parti.push(`brightness(${r4(1 + p.luce / 100 * 0.8)})`);
    if (p.contrasto) parti.push(`contrast(${r4(1 + p.contrasto / 100 * 0.8)})`);
    if (p.saturazione) parti.push(`saturate(${r4(1 + p.saturazione / 100)})`);
    const f = FILTRI.find((x) => x.id === p.filtro);
    const css = f ? f.css(p.forza / 100) : '';
    if (css) parti.push(css);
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
    const rot = s ? num(s.rot) : 0;
    return rot % 180 ? { w: Math.max(1, Math.round(h)), h: Math.max(1, Math.round(w)) } : { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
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

  // L'angolo che manda una linea tracciata sulla foto (in pixel del piano) in orizzontale o in verticale, il più vicino,
  // sommato a quello che la foto ha già.
  function angoloDaLinea(dx, dy, giaAngolo = 0) {
    if (Math.hypot(dx, dy) < 1) return giaAngolo;
    let a = Math.atan2(dy, dx) / RAD;
    a = ((a + 45) % 90 + 90) % 90 - 45;
    return limita(giaAngolo - a, -MAX_ANGOLO, MAX_ANGOLO);
  }

  // ── la storia: ogni gesto finito è un passo; annullare e rifare non perdono niente finché non si cambia strada ──
  function storia(s) { return { passi: [normalizza(s)], i: 0, nomi: [''] }; }
  function corrente(st) { return st.passi[st.i]; }
  function aggiungi(st, s, nome = '') {
    const n = normalizza(s);
    if (uguali(n, corrente(st))) return st;
    const passi = st.passi.slice(0, st.i + 1).concat([n]);
    const nomi = st.nomi.slice(0, st.i + 1).concat([nome || differenza(corrente(st), n)]);
    const via = Math.max(0, passi.length - TETTO_STORIA);
    return { passi: passi.slice(via), nomi: nomi.slice(via), i: passi.length - 1 - via };
  }
  const puoIndietro = (st) => st.i > 0;
  const puoAvanti = (st) => st.i < st.passi.length - 1;
  function indietro(st) { return puoIndietro(st) ? { ...st, i: st.i - 1 } : st; }
  function avanti(st) { return puoAvanti(st) ? { ...st, i: st.i + 1 } : st; }
  function vai(st, i) { return Number.isInteger(i) && i >= 0 && i < st.passi.length ? { ...st, i } : st; }
  const nomePasso = (st) => st.nomi[st.i] || '';

  // Una storia letta dal disco: quello che non si capisce si scarta, e senza passi buoni si riparte dall'originale.
  function storiaSalvata(v) {
    const passi = v && Array.isArray(v.passi) ? v.passi.slice(0, TETTO_STORIA) : [];
    if (!passi.length) return null;
    const nomi = passi.map((_, i) => (v.nomi && typeof v.nomi[i] === 'string' ? v.nomi[i].slice(0, 80) : ''));
    return { passi: passi.map(normalizza), nomi, i: limita(Math.round(num(v.i, passi.length - 1)), 0, passi.length - 1) };
  }

  // Il nome di un passo dalle sue conseguenze: lo leggono l'hover di «Annulla» e l'elenco dei passi.
  function differenza(a, b) {
    const x = normalizza(a);
    const y = normalizza(b);
    const cambiato = (k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]);
    if (eOriginale(y)) return 'Tolte tutte le modifiche';
    if (cambiato('coperture')) return y.coperture.length > x.coperture.length ? 'Copri' : y.coperture.length < x.coperture.length ? 'Copertura tolta' : 'Copertura cambiata';
    if (cambiato('segni')) return y.segni.length > x.segni.length ? 'Segna' : y.segni.length < x.segni.length ? 'Segno tolto' : 'Segno cambiato';
    if (cambiato('specchioH') !== cambiato('specchioV') && !cambiato('rot')) return 'Specchia';
    if (cambiato('rot')) return 'Ruota';
    if (cambiato('angolo')) return 'Raddrizza';
    if (cambiato('ritaglio')) return y.ritaglio ? 'Ritaglia' : 'Foto intera';
    if (cambiato('luce')) return y.luce > x.luce ? 'Schiarisci' : 'Scurisci';
    if (cambiato('contrasto')) return 'Contrasto';
    if (cambiato('saturazione')) return 'Saturazione';
    if (cambiato('calore')) return 'Calore';
    if (cambiato('filtro') || cambiato('forza')) return 'Filtro';
    if (cambiato('uscita')) return 'Peso e formato';
    if (cambiato('posizione')) return 'Posizione dello scatto';
    return 'Modifica';
  }

  // Il nome della copia dice cosa la distingue dall'originale: chi la manda deve capire qual è quella coperta.
  function nomeCopia(nome, tipo, s) {
    const base = String(nome || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\.[a-z0-9]{1,5}$/i, '').trim().slice(0, 120) || 'foto';
    const est = (FORMATI.find((f) => f.id === tipo) || FORMATI[1]).est;
    // Un trattino semplice: la lineetta la rifiutano certi siti, e un sistema senza UTF-8 butta via tutto il nome.
    return `${base} - ${s && normalizza(s).coperture.length ? 'coperta' : 'modificata'}.${est}`;
  }
  // Una foto JPEG o WebP resta com'è (una PNG sarebbe molte volte più pesante); il resto esce PNG, che tiene la trasparenza.
  function tipoUscita(tipo, s) {
    const chiesto = s ? normalizza(s).uscita.formato : '';
    if (chiesto) return chiesto;
    if (/^image\/jpe?g$/i.test(String(tipo || ''))) return 'image/jpeg';
    return /^image\/webp$/i.test(String(tipo || '')) ? 'image/webp' : 'image/png';
  }

  global.SN_FOTO_MODIFICHE = Object.freeze({
    REGOLAZIONI, FILTRI, PROPORZIONI, FORME, SPESSORI, COLORI, FORMATI, MIN_LATO, MAX_ANGOLO,
    iniziale, normalizza, uguali, eOriginale, rettangolo,
    ruota, capovolgi, ritaglia, raddrizza, regola, filtra, esci, metti, cambia, leva, nuovoId,
    matrice, alPiano, allaSorgente, quattroAngoli, angoloDaLinea, ingrandimento,
    filtroCanvas, velaturaCalore, misureOrientate, areaRitaglio, trascinaRitaglio, conProporzione,
    storia, corrente, aggiungi, puoIndietro, puoAvanti, indietro, avanti, vai, nomePasso, storiaSalvata, differenza,
    nomeCopia, tipoUscita,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
