// Il motore del movimento delle icone (SN_MOTO): esegue quello che ogni icona dichiara accanto al disegno (icons.js).
// Nessun posto anima un'icona da sé. Regole: src/styles/ICONS.md § Movimento; sentinella tests/unit/iconeMoto.test.mjs.

(function (global) {
  'use strict';

  const TETTO_MS = 500;

  // Un gesto: `ms` e `e` (andatura) valgono per ogni parte che non ha i suoi. Una parte: `k` i fotogrammi (percento →
  // proprietà), `o` il perno in unità del disegno, `d` il ritardo, `tratto` se la linea si disegna. Gli estremi che
  // mancano sono il disegno fermo: così nessun gesto finisce con uno scatto.
  const T = (transform) => ({ transform });
  const O = (opacity) => ({ opacity });
  const D = (strokeDashoffset) => ({ strokeDashoffset });
  const IO = 'ease-in-out';
  const EO = 'ease-out';
  const MEZZO = '12px 12px';
  const p = (k, o, altro) => ({ p: { k, o, ...altro } });
  const daFuori = (y) => p({ 0: { ...T(`translateY(${y}px)`), ...O(0) }, 35: O(1) });
  const aGiri = (gradi, o) => p({ 100: T(`rotate(${gradi}deg)`) }, o);
  const archi = (spento) => ({ k: { 0: O(0.18), [spento]: O(0.18), [spento + 1]: O(1) } });

  const CORSO = {
    gira: { ms: 900, e: 'linear', parti: aGiri(360, '12.8px 12px') },
    giraInv: { ms: 900, e: 'linear', parti: aGiri(-360, '11.2px 12px') },
    scende: { ms: 750, e: EO, parti: daFuori(-6) },
    sale: { ms: 750, e: EO, parti: daFuori(6) },
    pulsa: { ms: 450, e: IO, alterna: true, parti: p({ 100: T('scale(1.16)') }, '12px 8.5px') },
    posto: {
      ms: 1700,
      e: IO,
      parti: {
        p1: { k: { 8: T('none'), 28: T('translate(12px, 0px)'), 48: T('translate(12px, 9.75px)'), 58: T('translate(12px, 9.75px)'), 78: T('translate(0px, 9.75px)'), 98: T('none') } },
        p2: { k: { 8: T('none'), 28: T('translate(-12px, 0px)'), 48: T('translate(-12px, -9.75px)'), 58: T('translate(-12px, -9.75px)'), 78: T('translate(0px, -9.75px)'), 98: T('none') } },
      },
    },
    onde: { ms: 900, e: IO, parti: { p1: { k: { 45: O(0.12) } }, p2: { k: { 45: O(0.12) }, d: 200 } } },
    barre: {
      ms: 500,
      e: IO,
      alterna: true,
      parti: {
        p1: { k: { 100: T('scaleY(.35)') }, o: '4px 12px' },
        p2: { k: { 100: T('scaleY(.35)') }, o: '7.5px 12px', d: -250 },
        p3: { k: { 100: T('scaleY(.35)') }, o: '11px 12px', d: -400 },
        r1: { ms: 2000, e: 'linear', alterna: false, tratto: true, k: { 0: D(1), 25: D(0) } },
        r2: { ms: 2000, e: 'linear', alterna: false, tratto: true, k: { 0: D(1), 25: D(1), 50: D(0) } },
        r3: { ms: 2000, e: 'linear', alterna: false, tratto: true, k: { 0: D(1), 50: D(1), 75: D(0) } },
      },
    },
    lampo: { ms: 1000, e: 'step-end', parti: p({ 50: O(0.15) }) },
    // A mezzo giro la clessidra è uguale a sé stessa: il giro ricomincia da lì senza che si veda.
    clessidra: { ms: 1300, e: IO, parti: p({ 45: T('rotate(180deg)'), 100: T('rotate(180deg)') }, MEZZO) },
    cerca: { ms: 900, e: 'linear', parti: p({ 25: T('translate(1.2px, -1.2px)'), 50: T('translate(2.4px, 0px)'), 75: T('translate(1.2px, 1.2px)') }) },
    archi: { ms: 1100, e: 'linear', parti: { p1: archi(14), p2: archi(39), p3: archi(64) } },
    respira: { ms: 900, e: IO, parti: p({ 50: O(0.25) }) },
    rullo: { ms: 800, e: IO, parti: p({ 25: T('translateX(-2px)'), 75: T('translateX(2px)') }) },
    scorre: { ms: 900, e: 'linear', parti: p({ 25: T('translate(-1.5px, -1.2px)'), 50: T('translate(-3px, 0px)'), 75: T('translate(-1.5px, 1.2px)') }) },
  };

  const colpo = (transform, o) => p({ 40: T(transform) }, o);
  const segna = { tratto: true, k: { 0: D(1) } };
  const onda = (quanti, passo, k, altro) => Object.fromEntries(Array.from({ length: quanti }, (_, i) => [`d${i}`, { k, d: i * passo, ...altro }]));

  const CLIC = {
    copia: {
      ms: 1000,
      e: 'ease',
      parti: {
        p1: { o: MEZZO, k: { 14: { ...O(0), ...T('scale(.7)') }, 82: { ...O(0), ...T('scale(.7)') } } },
        spunta: { tratto: true, k: { 0: { ...O(0), ...D(1) }, 12: { ...O(0), ...D(1) }, 14: { ...O(1), ...D(1) }, 34: { ...O(1), ...D(0) }, 80: { ...O(1), ...D(0) }, 100: { ...O(0), ...D(0) } } },
      },
      aggiunte: { spunta: 'M4.5 12.5l5 5 10-11' },
    },
    vola: { ms: 600, e: 'ease-in', parti: p({ 45: { ...T('translate(11px, -11px)'), ...O(0) }, 46: { ...T('translate(-9px, 9px)'), ...O(0) } }) },
    cala: { ms: 380, e: EO, parti: p({ 0: { ...T('translateY(-8px)'), ...O(0.2) }, 65: { ...T('translateY(1.5px)'), ...O(1) } }) },
    coperchio: { ms: 550, e: IO, parti: p({ 40: T('rotate(-22deg) translateY(-1px)'), 60: T('rotate(-22deg) translateY(-1px)') }, '4px 7px') },
    taglia: {
      ms: 450,
      e: IO,
      parti: {
        p1: { o: '13px 12px', k: { 25: T('rotate(-8deg)'), 50: T('none'), 75: T('rotate(-8deg)') } },
        p2: { o: '13px 12px', k: { 25: T('rotate(8deg)'), 50: T('none'), 75: T('rotate(8deg)') } },
      },
    },
    incolla: { ms: 380, e: EO, parti: p({ 0: { ...T('translateY(-6px)'), ...O(0) } }) },
    scatto: { ms: 320, e: IO, parti: { p1: { o: MEZZO, k: { 45: T('scale(.8)') } }, p2: { o: MEZZO, k: { 45: T('scale(.55)') } } } },
    pianta: { ms: 320, e: EO, parti: p({ 0: T('translateY(-4px)'), 60: T('translateY(1.5px)') }) },
    suona: { ms: 700, e: IO, parti: p({ 15: T('rotate(14deg)'), 35: T('rotate(-12deg)'), 55: T('rotate(8deg)'), 75: T('rotate(-5deg)') }, '12px 4px') },
    spinta: { ms: 280, e: EO, parti: colpo('translateX(-3.5px)') },
    spintaD: { ms: 280, e: EO, parti: colpo('translateX(3.5px)') },
    su: { ms: 280, e: EO, parti: colpo('translateY(-3px)') },
    diag: { ms: 280, e: EO, parti: colpo('translate(2.5px, -2.5px)') },
    traccia: { ms: 320, e: EO, parti: { p: segna } },
    traccia2: { ms: 450, e: EO, parti: { p1: { tratto: true, k: { 0: D(1), 50: D(0) } }, p2: { tratto: true, k: { 0: D(1), 45: D(1) } } } },
    traccia3: { ms: 200, e: EO, parti: { p1: segna, p2: { ...segna, d: 130 }, p3: { ...segna, d: 260 } } },
    sesto: { ms: 400, e: IO, parti: aGiri(60, MEZZO) },
    preme: { ms: 250, e: EO, parti: colpo('scale(.78)', MEZZO) },
    tocco: { ms: 250, e: EO, parti: colpo('scale(.78)', '5px 3.5px') },
    tasto: { ms: 250, e: EO, parti: colpo('translateY(1.6px)') },
    centro: { ms: 350, e: EO, parti: p({ 0: { ...T('scale(2.7)'), ...O(0) } }, MEZZO) },
    due: {
      ms: 400,
      e: EO,
      parti: {
        p1: { k: { 0: T('translate(2px, 2px)'), 25: T('translate(2px, 2px)') } },
        p2: { k: { 0: T('translate(-2px, -2px)'), 25: T('translate(-2px, -2px)') } },
        p3: { k: { 0: O(0), 65: O(0) } },
      },
    },
    espande: { ms: 300, e: EO, parti: colpo('scale(1.15)', MEZZO) },
    piu: { ms: 300, e: EO, parti: colpo('scale(1.4)', '11px 11px') },
    opposti: { ms: 300, e: EO, parti: { p1: { k: { 40: T('translateX(3.5px)') } }, p2: { k: { 40: T('translateX(-3.5px)') } } } },
    lancette: { ms: 600, e: IO, parti: aGiri(360, '12px 13px') },
    lancetteTimer: { ms: 600, e: IO, parti: aGiri(360, '12px 13.5px') },
    lancetteInv: { ms: 600, e: IO, parti: aGiri(-360, MEZZO) },
    otturatore: { ms: 300, e: IO, parti: p({ 45: T('scale(.55)') }, '12px 14px') },
    gomma: { ms: 400, e: IO, parti: p({ 25: T('translateX(-1.6px)'), 75: T('translateX(1.6px)') }) },
    scopa: { ms: 450, e: IO, parti: p({ 30: T('rotate(-9deg)'), 70: T('rotate(7deg)') }, '20px 4px') },
    chiave: { ms: 400, e: IO, parti: p({ 45: T('rotate(-18deg)') }, '8px 15px') },
    batte: { ms: 300, e: IO, parti: p({ 45: T('scaleY(.12)') }, '12px 14px') },
    punti: { ms: 300, e: IO, parti: onda(3, 70, { 45: T('translateY(-3px)') }) },
    griglia: { ms: 300, e: IO, parti: onda(5, 45, { 45: T('scale(.5)') }, { o: 'center', box: 'fill-box' }) },
    fuori: { ms: 300, e: EO, parti: p({ 0: { ...T('scale(.4)'), ...O(0) } }, '15px 14.25px') },
    scrittura: {
      ms: 800,
      e: IO,
      parti: {
        p: { k: { 11: T('translate(.8px, -.8px)'), 22: T('translate(1.6px, 0px)'), 33: T('translate(2.4px, -.8px)'), 45: T('translate(3.2px, 0px)'), 68: T('none') } },
        riga: { tratto: true, k: { 0: { ...D(1), ...O(1) }, 45: { ...D(0), ...O(1) }, 72: { ...D(0), ...O(1) }, 100: { ...D(0), ...O(0) } } },
      },
      aggiunte: { riga: 'M4 21.2h3.6' },
    },
    // Le frecce strisciano lungo il giro: per il tempo del gesto il disegno fermo lascia il posto a una pista tratteggiata
    // con due punte che la seguono. Le misure del tratteggio sono quelle del disegno fermo.
    striscia: {
      ms: 600,
      e: IO,
      sostituisce: true,
      parti: {
        pista: { lungo: 2, dash: '.7336 .2664', k: { 0: D(-0.2664), 100: D(-1.2664) } },
        t1: { via: 'M20 6V14a4 4 0 0 1-4 4H4V10a4 4 0 0 1 4-4H20', k: { 0: { offsetDistance: '0%' }, 100: { offsetDistance: '50%' } } },
        t2: { via: 'M4 18V10a4 4 0 0 1 4-4H20V14a4 4 0 0 1-4 4H4', k: { 0: { offsetDistance: '0%' }, 100: { offsetDistance: '50%' } } },
      },
      aggiunte: { pista: 'M20 6V14a4 4 0 0 1-4 4H4V10a4 4 0 0 1 4-4H20z', t1: 'M-3 -3l3 3-3 3', t2: 'M-3 -3l3 3-3 3' },
    },
  };

  // Il passaggio fra i due stati di una coppia: il disegno nuovo è già al suo posto, il gesto ci arriva dal vecchio.
  const STATO = {
    barra: { ms: 260, e: 'ease' },
    scambio: { ms: 140, e: 'ease' },
    pomo: { ms: 200, e: 'ease' },
    volta: { ms: 220, e: 'ease' },
    lingue: { ms: 500, e: IO },
    pannello: { ms: 200, e: 'ease' },
  };
  const ERRORE = { ms: 360, e: IO, k: { 15: -2.6, 35: 2.6, 55: -2.6, 75: 2.6 } };

  // Quanto dura un gesto dall'inizio alla fine, ritardi compresi: è la misura che ha un tetto.
  function durataTotale(g) {
    return Math.max(...Object.values(g.parti || { solo: {} }).map((x) => (x.d || 0) + (x.ms || g.ms)));
  }

  // ── Le impostazioni: arrivano come token d'aspetto (themeTokens.js), quindi come variabili sulla pagina ──

  const SVGNS = 'http://www.w3.org/2000/svg';
  const VAR_TIPO = { corso: '--sn-icone-corso', clic: '--sn-icone-clic', stato: '--sn-icone-stato' };
  function numero(stile, nome) {
    const s = stile.getPropertyValue(nome).trim();
    const n = Number(s);
    return s && Number.isFinite(n) && n >= 0 ? n : 1;
  }
  // Di quanto si moltiplicano le durate di un tipo; 0 = le icone non si muovono.
  function fattore(tipo) {
    try {
      const stile = getComputedStyle(document.documentElement);
      const scelta = stile.getPropertyValue('--sn-icone-movimento').trim() || 'sistema';
      if (scelta === 'spento') return 0;
      if (scelta === 'sistema' && matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
      return numero(stile, '--sn-motion') * (VAR_TIPO[tipo] ? numero(stile, VAR_TIPO[tipo]) : 1);
    } catch (_) { return 0; }
  }

  // ── Far partire un gesto ──

  const Icone = () => global.SN_ICONS_UTIL || {};
  const chiaveDi = (svg) => (svg && svg.getAttribute ? svg.getAttribute('data-ic') || '' : '');
  const motoDi = (svg) => (Icone().moto && Icone().moto(chiaveDi(svg))) || null;
  const eIcona = (n) => !!n && n.nodeType === 1 && n.localName === 'svg' && n.hasAttribute('data-ic');
  const pezzi = (svg) => [...svg.children].filter((x) => !x.hasAttribute('data-moto-extra'));

  const FERMO = { transform: 'none', opacity: 1, strokeDashoffset: 0 };
  function fotogrammi(k, easing) {
    const passi = Object.keys(k).map(Number).sort((a, b) => a - b);
    const prop = [...new Set(passi.flatMap((n) => Object.keys(k[n])))];
    const di = (n) => {
      const f = { offset: n / 100, easing, ...(k[n] || {}) };
      if (n === 0 || n === 100) for (const x of prop) if (!(x in f)) f[x] = FERMO[x];
      return f;
    };
    return [...new Set([0, ...passi, 100])].map(di);
  }

  // svg → { tipo, gesto, animazioni, pulisci, … }: un gesto per volta su ogni icona.
  const vivi = new WeakMap();
  const giri = new Set();

  function smetti(svg) {
    const v = vivi.get(svg);
    if (!v) return;
    vivi.delete(svg);
    giri.delete(v);
    for (const a of v.animazioni) { try { a.cancel(); } catch (_) {} }
    // All'indietro: due gesti sullo stesso elemento rimettono ciascuno quello che ha trovato.
    for (const f of v.pulisci.reverse()) f();
  }

  // Chromium scrive l'attributo solo quando qualcuno lo legge: tolto senza leggerlo, sul disegno resta style="".
  const viaLoStile = (el) => { if (el.hasAttribute('style')) el.removeAttribute('style'); };

  function prepara(el, x, pulisci) {
    const stile = el.getAttribute('style');
    const lungo = el.getAttribute('pathLength');
    el.style.transformBox = x.box || 'view-box';
    if (x.o) el.style.transformOrigin = x.o;
    if (x.tratto || x.lungo) {
      el.setAttribute('pathLength', String(x.lungo || 1));
      el.style.strokeDasharray = x.dash || '1';
    }
    if (x.via) {
      el.style.offsetPath = `path("${x.via}")`;
      el.style.offsetRotate = 'auto';
    }
    pulisci.push(() => {
      if (stile == null) viaLoStile(el); else el.setAttribute('style', stile);
      if (lungo == null) el.removeAttribute('pathLength'); else el.setAttribute('pathLength', lungo);
    });
  }

  function aggiungi(svg, el, pulisci) {
    el.setAttribute('data-moto-extra', '');
    svg.appendChild(el);
    pulisci.push(() => el.remove());
    return el;
  }

  // `lista`: [elemento, parte]. Fa partire le parti insieme e rimette il disegno fermo quando finiscono.
  function esegui(svg, { tipo, gesto, g, lista, giro = false, t0 = null, pulisci = [] }) {
    const f = fattore(tipo);
    if (!f) { for (const x of pulisci) x(); return null; }
    const v = { svg, tipo, gesto, f, animazioni: [], pulisci, t0 };
    for (const [el, x] of lista) {
      prepara(el, x, pulisci);
      const alterna = x.alterna ?? g.alterna;
      const a = el.animate(fotogrammi(x.k, x.e || g.e), {
        duration: (x.ms || g.ms) * f,
        delay: (x.d || 0) * f,
        iterations: giro ? Infinity : 1,
        direction: alterna ? 'alternate' : 'normal',
        fill: 'both',
      });
      if (giro) {
        if (v.t0 == null) v.t0 = document.timeline.currentTime;
        // Una pagina che non ha ancora disegnato non ha un tempo: con `null` l'icona resterebbe ferma.
        if (v.t0 != null) a.startTime = v.t0;
      }
      v.animazioni.push(a);
    }
    vivi.set(svg, v);
    if (giro) giri.add(v);
    Promise.all(v.animazioni.map((a) => a.finished)).then(() => { if (vivi.get(svg) === v) smetti(svg); }, () => {});
    return v;
  }

  function parti(svg, g, dove, pulisci) {
    const lista = [];
    const classi = String(dove || '').split(' ');
    if (!g.sostituisce) {
      pezzi(svg).forEach((el, i) => {
        for (const c of (dove === '*' ? 'p' : classi[i] || '.').split('+')) if (g.parti[c]) lista.push([el, g.parti[c]]);
      });
    } else {
      for (const el of pezzi(svg)) { el.style.visibility = 'hidden'; pulisci.push(() => viaLoStile(el)); }
    }
    for (const [c, d] of Object.entries(g.aggiunte || {})) {
      const el = document.createElementNS(SVGNS, 'path');
      el.setAttribute('d', d);
      lista.push([aggiungi(svg, el, pulisci), g.parti[c]]);
    }
    return lista;
  }

  function alClic(svg) {
    const m = motoDi(svg);
    if (!m || !m.clic || !fattore('clic')) return false;
    const v = vivi.get(svg);
    if (v && v.tipo === 'corso') return false;
    smetti(svg);
    const g = CLIC[m.clic.gesto];
    const pulisci = [];
    return !!esegui(svg, { tipo: 'clic', gesto: m.clic.gesto, g, lista: parti(svg, g, m.clic.parti, pulisci), pulisci });
  }

  // Il menu che resta un attimo aperto (menuIcone.chiusura) chiede se l'icona premuta ha una conferma da mostrare; da
  // tastiera, dove un clic non c'è stato, la fa partire qui.
  function conferma(host) {
    const svg = iconaIn(host);
    const v = svg && vivi.get(svg);
    return !!svg && ((!!v && v.tipo === 'clic') || alClic(svg));
  }

  // ── In corso ──

  const iconaIn = (host) => (eIcona(host) ? host : host.querySelector('svg[data-ic]'));

  function avviaGiro(svg) {
    const m = motoDi(svg);
    if (!m || !m.corso || !fattore('corso')) return false;
    const v = vivi.get(svg);
    if (v && v.tipo === 'corso') {
      if (v.finisce) {
        v.finisce = false;
        for (const a of v.animazioni) a.effect.updateTiming({ iterations: Infinity });
        if (v.animazioni.every((a) => a.playState === 'running')) return true;
      } else if (v.f === fattore('corso')) return true;
    }
    smetti(svg);
    // Lo stesso gesto già in corso altrove, o sul disegno appena rifatto, dà il tempo: un elenco che si ridisegna non
    // fa ripartire il giro da capo.
    const compagno = [...giri].find((x) => x.gesto === m.corso.gesto && x.f === fattore('corso'));
    for (const x of [...giri]) if (!x.svg.isConnected) smetti(x.svg);
    const g = CORSO[m.corso.gesto];
    const pulisci = [];
    return !!esegui(svg, {
      tipo: 'corso', gesto: m.corso.gesto, g, lista: parti(svg, g, m.corso.parti, pulisci), giro: true, t0: compagno ? compagno.t0 : null, pulisci,
    });
  }

  // La cosa è finita: l'icona completa il giro e si ferma sul disegno fermo (chi va e torna completa il ritorno).
  function finisciGiro(svg) {
    const v = vivi.get(svg);
    if (!v || v.tipo !== 'corso' || v.finisce) return;
    v.finisce = true;
    for (const a of v.animazioni) {
      const t = a.effect.getComputedTiming();
      if (t.currentIteration == null) { smetti(svg); return; }
      let n = t.currentIteration + 1;
      if (t.direction === 'alternate' && n % 2) n += 1;
      a.effect.updateTiming({ iterations: n });
    }
  }

  // `data-moto` sull'ospite dice che l'icona si sta muovendo davvero: la rotella di prima si nasconde solo allora.
  function applicaCorso(host) {
    // Una riga può avere più icone (la rete e il suo segnale): si muove quella che ha un «in corso».
    const svg = eIcona(host) ? host : [...host.querySelectorAll('svg[data-ic]')].find((s) => motoDi(s)?.corso);
    const mosso = host.hasAttribute('data-in-corso') && !!svg && avviaGiro(svg);
    if (mosso) { if (host.getAttribute('data-moto') !== 'corso') host.setAttribute('data-moto', 'corso'); return; }
    if (host.hasAttribute('data-moto')) host.removeAttribute('data-moto');
    if (svg) finisciGiro(svg);
  }

  function inCorso(host, si) {
    if (!host || !host.toggleAttribute) return;
    if (host.hasAttribute('data-in-corso') !== !!si) host.toggleAttribute('data-in-corso', !!si);
    if (!coperto(host)) applicaCorso(host);
  }

  // Dove una rotella dice da sola che qualcosa va avanti: finché dura c'è l'icona della cosa, e la rotella torna se le
  // icone non si muovono (theme.css, .sn-moto-segno).
  function alPosto(rotella, chiave, px) {
    const segno = document.createElement('span');
    segno.className = 'sn-moto-segno';
    segno.setAttribute('aria-hidden', 'true');
    segno.innerHTML = global.SN_ICONS[chiave](px);
    rotella.before(segno);
    inCorso(rotella.parentNode, true);
  }

  // ── Due stati ──

  const firma = (el) => {
    const c = el.cloneNode(true);
    for (const a of ['style', 'pathLength', 'data-moto-extra']) c.removeAttribute(a);
    return c.outerHTML;
  };

  const da = (transform, e) => ({ e, k: { 0: T(transform) } });
  function passaggio(coppia, versoB, nuovo, usciti, entrati, pulisci) {
    const copia = (el) => aggiungi(nuovo, el.cloneNode(true), pulisci);
    switch (coppia.tipo) {
      case 'barra':
        return versoB ? entrati.map((el) => [el, { tratto: true, k: { 0: D(1) } }])
          : usciti.map((el) => [copia(el), { tratto: true, k: { 100: D(1) } }]);
      case 'scambio': {
        const o = coppia.centro || MEZZO;
        const via = { ...O(0), ...T('scale(.55)') };
        return [...entrati.map((el) => [el, { o, k: { 0: via } }]), ...usciti.map((el) => [copia(el), { o, k: { 100: via } }])];
      }
      case 'pomo': return entrati.map((el) => [el, da(`translateX(${versoB ? 9 : -9}px)`)]);
      case 'volta': return entrati.map((el) => [el, { o: MEZZO, ...da(`rotate(${versoB ? -180 : 180}deg)`) }]);
      // Chi sta in alto a sinistra alla fine arriva da in basso a destra, e viceversa: prima di lato, poi in verticale.
      case 'lingue': return pezzi(nuovo).map((el, i) => {
        const cinese = versoB ? i >= 2 : i < 4;
        const [x, y] = cinese ? [12, 10] : [-11.5, -9.5];
        const s = versoB ? -1 : 1;
        return [el, { k: { 0: T(`translate(${s * x}px, ${s * y}px)`), 50: T(`translate(0px, ${s * y}px)`) } }];
      });
      default: return [];
    }
  }

  // Il disegno `nuovo` ha preso il posto di `vecchio` nello stesso ospite: se sono i due stati di una coppia, ci passa;
  // se è la stessa icona ridisegnata, il gesto che stava facendo continua.
  function passa(vecchio, nuovo) {
    const kv = chiaveDi(vecchio);
    const kn = chiaveDi(nuovo);
    const era = vivi.get(vecchio);
    if (kv === kn) {
      if (era && era.tipo === 'clic') {
        const dove = era.animazioni[0] && era.animazioni[0].currentTime;
        smetti(vecchio);
        if (alClic(nuovo)) for (const a of vivi.get(nuovo).animazioni) a.currentTime = dove;
      }
      return;
    }
    const nome = motoDi(nuovo)?.stato;
    const coppia = nome && nome === motoDi(vecchio)?.stato ? Icone().COPPIE[nome] : null;
    if (!coppia || !fattore('stato')) return;
    const fermoVecchio = pezzi(vecchio);
    const fermoNuovo = pezzi(nuovo);
    const di = new Set(fermoVecchio.map(firma));
    const a = new Set(fermoNuovo.map(firma));
    const usciti = fermoVecchio.filter((el) => !a.has(firma(el)));
    const entrati = fermoNuovo.filter((el) => !di.has(firma(el)));
    smetti(vecchio);
    smetti(nuovo);
    const pulisci = [];
    const lista = passaggio(coppia, coppia.b.includes(kn), nuovo, usciti, entrati, pulisci);
    if (lista.length) esegui(nuovo, { tipo: 'stato', gesto: coppia.tipo, g: STATO[coppia.tipo], lista, pulisci });
  }

  // ── Errore ──

  // L'ultima icona premuta: se l'azione non riesce è lei che si scuote. Un clic altrove la dimentica.
  const RICORDO_MS = 8000;
  let premuta = null;
  function scuoti(svg) {
    const f = fattore('errore');
    if (!f || !svg) return false;
    const unita = (svg.getBoundingClientRect().width || 20) / 24;
    const k = Object.fromEntries(Object.entries(ERRORE.k).map(([n, x]) => [n, T(`translateX(${Math.round(x * unita * 100) / 100}px)`)]));
    svg.animate(fotogrammi(k, ERRORE.e), { duration: ERRORE.ms * f, id: 'sn-moto-errore' });
    return true;
  }
  function errore(host) {
    if (host) return scuoti(iconaIn(host));
    // Chi mostra l'avviso può stare in un altro mondo della stessa pagina (lo script della pagina e quello di Filo).
    if (coperto(null) && !seguiti.has(document)) { document.dispatchEvent(new Event('sn-moto-errore')); return true; }
    const u = premuta;
    premuta = null;
    if (!u || Date.now() - u.quando > RICORDO_MS) return false;
    const svg = u.svg.isConnected ? u.svg : u.host.isConnected ? iconaIn(u.host) : null;
    return scuoti(svg);
  }

  // ── Guardare una radice: i clic, le icone sostituite, gli ospiti «in corso» ──

  const seguiti = new WeakSet();
  const PREMIBILE = 'button, a[href], summary, label, [role="button"], [role="menuitem"], [role="menuitemcheckbox"], [role="tab"], [role="switch"], [role="option"]';

  // Nelle pagine di Filo la pagina intera la guarda uno solo dei due mondi (script della pagina o preload): il segno sta
  // sul documento, che è comune.
  const reclamato = () => typeof document !== 'undefined' && document.documentElement?.getAttribute('data-sn-moto') === '1' && (suPaginaDiFilo || seguiti.has(document));
  function coperto(el) {
    if (reclamato() && (!el || !el.getRootNode || !(el.getRootNode() instanceof ShadowRoot))) return true;
    for (let n = el; n; n = n.parentNode) if (seguiti.has(n)) return true;
    return false;
  }

  const eventiVisti = new WeakSet();
  function suClic(e) {
    if (eventiVisti.has(e)) return;
    const el = e.composedPath().find((n) => n && n.nodeType === 1);
    const host = el && el.closest(PREMIBILE);
    premuta = null;
    if (!host || host.getAttribute('aria-disabled') === 'true') return;
    const dentro = el.closest('svg[data-ic]');
    const tutte = dentro ? [dentro] : [...host.querySelectorAll('svg[data-ic]')];
    if (tutte.length !== 1) return;
    // Solo qui: sul documento un clic dentro una radice chiusa si vede sull'ospite, e tocca a chi guarda quella radice.
    eventiVisti.add(e);
    premuta = { svg: tutte[0], host, quando: Date.now() };
    alClic(tutte[0]);
  }

  const eStileToken = (n) => !!n && n.id === 'sn-theme-tokens';
  function suMutazioni(righe) {
    const scambi = new Map();
    const ospiti = new Set();
    let impostazioni = false;
    for (const r of righe) {
      if (r.type === 'attributes') { ospiti.add(r.target); continue; }
      if (eStileToken(r.target)) impostazioni = true;
      for (const n of r.removedNodes) {
        if (eIcona(n)) { const s = scambi.get(r.target) || { via: [], qua: [] }; s.via.push(n); scambi.set(r.target, s); }
        else if (eStileToken(n)) impostazioni = true;
      }
      for (const n of r.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (eIcona(n)) {
          const s = scambi.get(r.target) || { via: [], qua: [] };
          s.qua.push(n);
          scambi.set(r.target, s);
          const h = n.closest('[data-in-corso]');
          if (h) ospiti.add(h);
        } else if (eStileToken(n)) impostazioni = true;
        else {
          if (n.hasAttribute('data-in-corso')) ospiti.add(n);
          else { const h = n.closest('[data-in-corso]'); if (h) ospiti.add(h); }
          for (const h of n.querySelectorAll('[data-in-corso]')) ospiti.add(h);
        }
      }
    }
    for (const { via, qua } of scambi.values()) {
      const n = qua.filter((x) => x.isConnected);
      if (via.length && n.length === 1 && !via.includes(n[0])) passa(via[0], n[0]);
    }
    if (impostazioni) aggiorna();
    for (const h of ospiti) applicaCorso(h);
  }

  function guarda(radice) {
    if (!radice || seguiti.has(radice)) return radice;
    if (radice !== document && !(radice instanceof ShadowRoot) && reclamato()) return radice;
    seguiti.add(radice);
    radice.addEventListener('click', suClic, true);
    new MutationObserver(suMutazioni).observe(radice, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-in-corso'] });
    if (radice.querySelectorAll) for (const h of radice.querySelectorAll('[data-in-corso]')) applicaCorso(h);
    return radice;
  }

  // Le impostazioni sono cambiate: chi è in corso si ferma, riparte, o cambia passo.
  function aggiorna() {
    const ospiti = new Set();
    for (const v of [...giri]) {
      const h = v.svg.closest('[data-in-corso]');
      if (h) ospiti.add(h);
      if (v.f !== fattore('corso')) smetti(v.svg);
    }
    try { for (const h of document.querySelectorAll('[data-in-corso]')) ospiti.add(h); } catch (_) {}
    for (const h of ospiti) applicaCorso(h);
  }

  const conDocumento = typeof document !== 'undefined' && typeof MutationObserver === 'function';
  const suPaginaDiFilo = conDocumento && (location.protocol === 'filo:' || !!document.currentScript);

  function reclama() {
    if (document.documentElement.getAttribute('data-sn-moto') === '1') return;
    guarda(document);
    document.documentElement.setAttribute('data-sn-moto', '1');
    document.addEventListener('sn-moto-errore', () => errore());
    // Le viste della cornice (la barra, gli avvisi) ricevono le impostazioni come variabili scritte sull'elemento radice.
    const scelte = () => ['corso', 'clic', 'stato'].map(fattore).join();
    let prima = scelte();
    new MutationObserver(() => {
      const ora = scelte();
      if (ora === prima) return;
      prima = ora;
      aggiorna();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  }

  global.SN_MOTO = {
    TETTO_MS, CORSO, CLIC, STATO, ERRORE, durataTotale, guarda, conferma, inCorso, alPosto, passa, errore, aggiorna, fattore,
  };

  if (conDocumento) {
    try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', aggiorna); } catch (_) {}
    // Uno <script> della pagina arriva sempre prima di DOMContentLoaded: il preload prende la pagina solo se lei non ha
    // caricato il motore.
    if (document.currentScript) reclama();
    else if (suPaginaDiFilo) {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', reclama, { once: true });
      else reclama();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
