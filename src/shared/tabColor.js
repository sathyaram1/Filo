// Logica pura del colore delle tab: decide se un colore «ha identità» (croma sufficiente
// per rappresentare il brand) o è chrome neutra da non usare come tinta. È la stessa regola
// del campionatore favicon, qui perché theme-color, manifest e shell la applichino uguale.

(function (global) {
  'use strict';

  // Soglia di croma (max-min sui canali RGB): sotto, il colore è grigio/bianco/nero e
  // non ha identità.
  const IDENTITY_CHROMA_MIN = 24;

  // NON risolve named/hex: i chiamanti passano rgb() già risolto da getComputedStyle.
  function parseRgb(str) {
    const m = /rgba?\(([^)]+)\)/.exec(str || '');
    if (!m) return null;
    const p = m[1].split(',').map((s) => parseFloat(s.trim()));
    if (p.length < 3 || p.some((n) => Number.isNaN(n))) return null;
    return [p[0], p[1], p[2]];
  }

  // Croma = differenza fra canale massimo e minimo. 0 = grigio puro.
  function chroma(str) {
    const p = parseRgb(str);
    if (!p) return 0;
    return Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]);
  }

  // Esempi: bianco/nero/grigio → false; rosso YouTube → true.
  function hasIdentity(str) {
    return chroma(str) >= IDENTITY_CHROMA_MIN;
  }

  // Estrazione del colore identità dai pixel del favicon. Due strade: cromatica (cluster per
  // tinta, così giallo e blu non si annullano) e acromatica, così Wikipedia resta bianca.

  // I tre parametri dell'ESTRAZIONE dal favicon. Saturazione e luminosità si
  // applicano solo a schermo (adaptIdentity): il colore salvato del sito tiene la
  // tinta anche se l'utente passa da saturazione 0 (#821).
  const IDENTITY_PARAMS = {
    soglia_saturazione: 0.30, // 0–0.5: sotto questa saturazione il pixel è ignorato dal path cromatico
    peso_centralita: 5.0,     // 0–10: forza del bias gaussiano verso il centro del favicon
    bucket_tinta: 2,          // 2–48: divisioni della ruota cromatica per il clustering
  };

  // Meta dei SEI parametri: è l'unica fonte di verità per i default, i range, le
  // etichette e i commenti mostrati nelle Preferenze avanzate (la "zona codice")
  // e per la validazione quando li si cambia (a voce dalla chat o nelle prefs).
  // `stage`: 'extract' = estrazione dal favicon; 'adapt' e 'blend' = applicati a
  // schermo, sul colore salvato del sito.
  const IDENTITY_PARAM_META = [
    { key: 'soglia_saturazione', def: 0.30, min: 0, max: 0.5, step: 0.01, stage: 'extract',
      label: 'Soglia saturazione',
      comment: 'Sotto questa saturazione un pixel del favicon è considerato grigio e ignorato. Alzala se la tab prende un colore sbagliato da uno sfondo poco saturo (es. il giallo chiaro di Poste invece del verde del logo).' },
    { key: 'peso_centralita', def: 5.0, min: 0, max: 10, step: 0.1, stage: 'extract',
      label: 'Peso centralità',
      comment: 'Quanto contano di più i pixel vicini al centro del favicon. Alzalo per dare priorità al logo centrale rispetto a bordi/cornici.' },
    { key: 'bucket_tinta', def: 2, min: 2, max: 48, step: 1, stage: 'extract',
      label: 'Bucket tinta',
      comment: 'In quante fasce si divide la ruota dei colori per scegliere la tinta dominante. Pochi bucket = colori raggruppati; molti = distinzione più fine fra tinte simili.' },
    { key: 'saturazione_tab', def: 1.0, min: 0, max: 1, step: 0.05, stage: 'adapt',
      label: 'Saturazione tab',
      comment: 'Quanto è viva la tinta finale applicata alla tab. 0 = grigia, 1 = piena.' },
    { key: 'luminosita_tab', def: 0.5, min: 0, max: 1, step: 0.05, stage: 'adapt',
      label: 'Luminosità tab',
      comment: 'Quanto è chiara la tinta finale. 0 = scura, 1 = chiara.' },
    { key: 'opacita_tab', def: 0.6, min: 0, max: 1, step: 0.05, stage: 'blend',
      label: 'Opacità tab',
      comment: 'Quanto il colore copre lo sfondo della barra delle schede. 0 = nessun colore, 1 = tinta piena.' },
  ];

  function defaultParams() {
    const o = {};
    for (const m of IDENTITY_PARAM_META) o[m.key] = m.def;
    return o;
  }

  // Riempie i mancanti coi default e riporta dentro i range; `bucket_tinta` arrotondato.
  function clampParams(params) {
    const out = {};
    for (const m of IDENTITY_PARAM_META) {
      let v = params && params[m.key];
      v = (typeof v === 'number' && Number.isFinite(v)) ? v : m.def;
      v = Math.max(m.min, Math.min(m.max, v));
      if (m.step >= 1) v = Math.round(v);
      out[m.key] = v;
    }
    return out;
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const l = (mx + mn) / 2;
    let h = 0, s = 0;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }

  function hslToRgb(h, s, l) {
    if (s === 0) {
      const v = Math.round(l * 255);
      return [v, v, v];
    }
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [
      Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
      Math.round(hue2rgb(p, q, h) * 255),
      Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
    ];
  }

  // pixels: RGBA di un'immagine width×height. null se il favicon è vuoto o tutto trasparente.
  function extractIdentityFromPixels(pixels, width, height, opts) {
    if (!pixels || !width || !height) return null;
    const p = Object.assign({}, IDENTITY_PARAMS, opts || {});
    const bucketCount = Math.max(2, Math.round(p.bucket_tinta));
    const buckets = new Array(bucketCount);
    for (let i = 0; i < bucketCount; i++) buckets[i] = { score: 0, r: 0, g: 0, b: 0 };
    const cx = (width - 1) / 2, cy = (height - 1) / 2;
    const halfW = Math.max(1, (width - 1) / 2), halfH = Math.max(1, (height - 1) / 2);
    let lumSum = 0, lumCount = 0, anyChroma = false;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        if (pixels[idx + 3] < 128) continue;
        const r = pixels[idx], g = pixels[idx + 1], b = pixels[idx + 2];
        const [h, s, l] = rgbToHsl(r, g, b);
        lumSum += l; lumCount++;
        // Pixel cromatico: saturazione sopra soglia e non quasi-bianco/quasi-nero.
        if (s >= p.soglia_saturazione && l >= 0.07 && l <= 0.93) {
          anyChroma = true;
          const dx = (x - cx) / halfW, dy = (y - cy) / halfH; // [-1, 1]
          const centrality = Math.exp(-(dx * dx + dy * dy) * p.peso_centralita);
          const score = s * centrality;
          let bi = Math.floor(h * bucketCount);
          if (bi >= bucketCount) bi = bucketCount - 1;
          const bk = buckets[bi];
          bk.score += score; bk.r += r * score; bk.g += g * score; bk.b += b * score;
        }
      }
    }

    if (!lumCount) return null; // favicon interamente trasparente

    if (anyChroma) {
      let win = buckets[0];
      for (let i = 1; i < bucketCount; i++) if (buckets[i].score > win.score) win = buckets[i];
      if (win.score > 0) {
        // Media pesata del bucket vincente → tinta brand, salvata piena (s 1, l 0,5):
        // saturazione_tab e luminosita_tab le applica chi la mostra (adaptIdentity).
        const [h] = rgbToHsl(win.r / win.score, win.g / win.score, win.b / win.score);
        const [ar, ag, ab] = hslToRgb(h, 1, 0.5);
        return `rgb(${ar}, ${ag}, ${ab})`;
      }
    }

    // Fallback acromatico: nessuna centralità — per un sito acromatico conta l'impressione
    // d'area, non il logo centrale.
    const v = Math.round((lumSum / lumCount) * 255);
    return `rgb(${v}, ${v}, ${v})`;
  }

  // ------------------------------------------------------------
  // Fondo di una scheda non attiva (spec, Pipeline 3-4) e suo inchiostro
  // ------------------------------------------------------------
  // Unica regola per la barra e per la Cronologia: nessuna attenuazione oltre
  // ai parametri, così saturazione_tab e opacita_tab pesano per intero.

  function toRgb(c) {
    return Array.isArray(c) ? (c.length >= 3 ? [c[0], c[1], c[2]] : null) : parseRgb(c);
  }

  // Pipeline 3: la tinta resta quella del sito, saturazione e luminosità le
  // decidono i parametri; un acromatico passa com'è. Riapplicarla a un colore
  // già adattato non lo cambia, e adatta anche i ripieghi theme-color/manifest.
  function adaptIdentity(color, params) {
    const c = toRgb(color);
    if (!c) return null;
    if (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < IDENTITY_CHROMA_MIN) {
      return c.map((v) => Math.round(v));
    }
    const p = clampParams(params);
    const [h] = rgbToHsl(c[0], c[1], c[2]);
    return hslToRgb(h, p.saturazione_tab, p.luminosita_tab);
  }

  // Pipeline 4: finale = sopra × alpha + sotto × (1 − alpha), per canale.
  function blendRgb(top, bottom, alpha) {
    const a = Math.max(0, Math.min(1, Number(alpha) || 0));
    return [0, 1, 2].map((i) => Math.round(top[i] * a + bottom[i] * (1 - a)));
  }

  // null = la scheda resta sul neutro della barra (nessuna identità o colore spento).
  // Un acromatico non si stacca dalla barra più di una tinta: dal lato opposto alla barra si ferma a
  // luminosita_tab, sennò il marchio bianco al buio (o nero in chiaro) fa la scheda più accesa di tutte (#429).
  function inactiveTabBackground(identity, bar, params) {
    let adapted = adaptIdentity(identity, params);
    const b = toRgb(bar);
    if (!adapted || !b) return null;
    const p = clampParams(params);
    if (Math.max(...adapted) - Math.min(...adapted) < IDENTITY_CHROMA_MIN) {
      const tetto = 255 * p.luminosita_tab;
      const barraScura = (b[0] + b[1] + b[2]) / 3 < 128;
      adapted = adapted.map((v) => Math.round(barraScura ? Math.min(v, tetto) : Math.max(v, tetto)));
    }
    return blendRgb(adapted, b, p.opacita_tab);
  }

  function relativeLuminance(color) {
    const c = toRgb(color);
    if (!c) return 0;
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  }

  function contrastRatio(a, b) {
    const la = relativeLuminance(a), lb = relativeLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  // Il titolo deve reggere `min` (4,5:1, #710) su ogni fondo dato: vince
  // l'inchiostro col contrasto più alto; se nessuno ci arriva, nero o bianco
  // (su un fondo solo uno dei due supera sempre 4,58:1).
  function readableInk(backgrounds, inks, min) {
    const need = typeof min === 'number' ? min : 4.5;
    const bgs = (backgrounds || []).map(toRgb).filter(Boolean);
    if (!bgs.length) return null;
    const worst = (ink) => Math.min(...bgs.map((bg) => contrastRatio(ink, bg)));
    let best = null, bestScore = -1;
    const pick = (list) => {
      for (const raw of list) {
        const ink = toRgb(raw);
        if (!ink) continue;
        const sc = worst(ink);
        if (sc > bestScore) { best = ink; bestScore = sc; }
      }
    };
    pick(inks || []);
    if (bestScore < need) pick([[0, 0, 0], [255, 255, 255]]);
    return best.map((v) => Math.round(v));
  }

  // Inchiostro della scheda e suo fondo di hover: l'hover va verso il polo del
  // tema lontano dall'inchiostro, così passarci sopra non abbassa mai il contrasto.
  function inkAndHover(bg, fg, page) {
    const ink = readableInk([bg], [fg, page]);
    const far = toRgb(contrastRatio(ink, page) >= contrastRatio(ink, fg) ? page : fg);
    return { ink, hover: blendRgb(bg, far, 0.85) };
  }

  // ------------------------------------------------------------
  // L'icona che si vede sulla sua scheda (#4472)
  // ------------------------------------------------------------
  // La luminosità più vicina a quella di `c` per cui `va(colore)` è vero, tinta e saturazione ferme; se nessuna va, quella
  // col `voto` più alto.
  function spostaLuce(c, va, voto) {
    if (va(c)) return c;
    const [h, s, l] = rgbToHsl(c[0], c[1], c[2]);
    let migliore = c;
    let punti = voto(c);
    for (let d = 0.01; d <= 1; d += 0.01) {
      for (const x of [l + d, l - d]) {
        if (x < 0 || x > 1) continue;
        const prova = hslToRgb(h, s, x);
        if (va(prova)) return prova;
        const v = voto(prova);
        if (v > punti) { migliore = prova; punti = v; }
      }
    }
    return migliore;
  }

  // Un colore che si legge (`min`, 3:1 per un'icona) su tutti i fondi dati.
  function coloreLeggibile(color, fondi, min = 3) {
    const c = toRgb(color);
    const bgs = (fondi || []).map(toRgb).filter(Boolean);
    if (!c || !bgs.length) return c;
    const peggio = (x) => Math.min(...bgs.map((bg) => contrastRatio(x, bg)));
    return spostaLuce(c, (x) => peggio(x) >= min, peggio);
  }

  // I colori che fanno un'icona, dai suoi pixel RGBA: [{ c: [r,g,b], peso }], il peso sulla parte opaca. Una sfumatura o un
  // bordo ammorbidito stanno in un pugno di gradini: oltre i primi otto il resto è rumore.
  const TAVOLOZZA_MAX = 8;
  function tavolozza(pixels) {
    const gradini = new Map();
    let tot = 0;
    for (let i = 0; i + 3 < (pixels || []).length; i += 4) {
      if (pixels[i + 3] < 128) continue;
      const k = (pixels[i] >> 5) * 64 + (pixels[i + 1] >> 5) * 8 + (pixels[i + 2] >> 5);
      const g = gradini.get(k) || [0, 0, 0, 0];
      g[0] += pixels[i]; g[1] += pixels[i + 1]; g[2] += pixels[i + 2]; g[3] += 1;
      gradini.set(k, g);
      tot += 1;
    }
    return [...gradini.values()].sort((a, b) => b[3] - a[3]).slice(0, TAVOLOZZA_MAX)
      .map((g) => ({ c: [0, 1, 2].map((j) => Math.round(g[j] / g[3])), peso: g[3] / tot }));
  }

  // Tinta e vivacità di un colore come le vede l'occhio (OKLab, senza la luminosità).
  function tintaVista(c) {
    const lin = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    const l = Math.cbrt(0.4122214708 * lin[0] + 0.5363325363 * lin[1] + 0.0514459929 * lin[2]);
    const m = Math.cbrt(0.2119034982 * lin[0] + 0.6806995451 * lin[1] + 0.1073969566 * lin[2]);
    const s = Math.cbrt(0.0883024619 * lin[0] + 0.2817188376 * lin[1] + 0.6299787005 * lin[2]);
    return [1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  // Un pezzo d'icona si stacca se è più chiaro o più scuro del fondo, o di tutt'altra tinta; l'icona, se si stacca la gran
  // parte di lei: il bianco del telefono di WhatsApp si vede sempre, è il fumetto verde che spariva.
  const STACCO_LUCE = 2;
  const STACCO_TINTA = 0.17;
  const STACCO_PARTE = 0.6;
  function parteStaccata(bg, colori) {
    const t = tintaVista(bg);
    let n = 0;
    for (const { c, peso } of colori) {
      const u = tintaVista(c);
      if (contrastRatio(bg, c) >= STACCO_LUCE || Math.hypot(t[0] - u[0], t[1] - u[1]) >= STACCO_TINTA) n += peso;
    }
    return n;
  }

  // Il fondo della scheda su cui l'icona si vede: lo stesso, o più chiaro o più scuro di quanto basta. `tavolozze`: una per
  // ogni aspetto che l'icona ha avuto, così un contatore che va e viene non fa cambiare il fondo ogni volta.
  function fondoCheStacca(bg, tavolozze) {
    const b = toRgb(bg);
    const tutte = (tavolozze || []).filter((p) => p && p.length);
    if (!b || !tutte.length) return b;
    const parte = (x) => Math.min(...tutte.map((p) => parteStaccata(x, p)));
    return spostaLuce(b, (x) => parte(x) >= STACCO_PARTE, parte);
  }

  // ------------------------------------------------------------
  // Ordine arcobaleno della barra: /riordina e la riapertura (§1.3)
  // ------------------------------------------------------------
  // La chiave è il colore salvato, cioè quello estratto: l'adattamento a schermo non sposta nessuno.
  // Grigi chiari in testa e scuri in coda, dal più chiaro al più scuro; i senza colore dopo, com'erano.
  // Il cerchio si taglia a metà fra magenta e rosso (330°): un rosso che tende al magenta (Netflix, Pinterest)
  // apre l'arcobaleno accanto al rosso pieno, invece di chiuderlo dopo il viola (#822.1).
  const TAGLIO_ARCOBALENO = 330 / 360;
  function rainbowKey(color) {
    const c = toRgb(color);
    if (!c || !c.every(Number.isFinite)) return [3, 0];
    const mx = Math.max(c[0], c[1], c[2]), mn = Math.min(c[0], c[1], c[2]);
    if (mx - mn >= IDENTITY_CHROMA_MIN) {
      const h = rgbToHsl(c[0], c[1], c[2])[0];
      return [1, h >= TAGLIO_ARCOBALENO ? h - 1 : h];
    }
    const l = (mx + mn) / 510;
    return [l >= 0.5 ? 0 : 2, -l];
  }

  // 0 a parità: l'ordine di prima lo tiene il sort, che è stabile.
  function compareRainbow(a, b) {
    const ka = rainbowKey(a), kb = rainbowKey(b);
    return (ka[0] - kb[0]) || (ka[1] - kb[1]);
  }

  function rgbCss(c) {
    return `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})`;
  }

  // L'unica funzione col DOM: risolve un'espressione CSS (anche var(--x), un
  // color-mix o un token dell'utente) nel colore mostrato, via canvas.
  let probeCanvas = null;
  function resolveCssColor(doc, expr) {
    try {
      const probe = doc.createElement('span');
      probe.style.display = 'none';
      probe.style.color = expr;
      (doc.body || doc.documentElement).appendChild(probe);
      const value = doc.defaultView.getComputedStyle(probe).color;
      probe.remove();
      if (!probeCanvas || probeCanvas.ownerDocument !== doc) {
        probeCanvas = doc.createElement('canvas');
        probeCanvas.width = probeCanvas.height = 1;
      }
      const ctx = probeCanvas.getContext('2d', { willReadFrequently: true });
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    } catch (_) { return null; }
  }

  global.SN_TAB_COLOR = {
    IDENTITY_CHROMA_MIN, parseRgb, chroma, hasIdentity,
    IDENTITY_PARAMS, IDENTITY_PARAM_META, defaultParams, clampParams,
    rgbToHsl, hslToRgb, extractIdentityFromPixels,
    adaptIdentity, blendRgb, inactiveTabBackground,
    relativeLuminance, contrastRatio, readableInk, inkAndHover,
    coloreLeggibile, tavolozza, fondoCheStacca, rainbowKey, compareRainbow,
    rgbCss, resolveCssColor,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
