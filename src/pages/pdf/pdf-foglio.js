// Il foglio del lettore PDF (#3490): le pagine le disegna il visore di pdf.js (src/vendor/pdfjs), qui stanno la misura,
// i salti con il loro Indietro, il punto da ricordare e i segni sul testo. Regole:
// patterns/un-pdf-e-una-pagina-di-filo-con-l-indirizzo-del-documento.md

(function (global) {
  'use strict';

  const T = global.SN_TESTO_PDF;
  // Oltre una volta e mezza la carta vera una riga non si segue più con l'occhio: su uno schermo largo il foglio si ferma lì.
  const TETTO_LARGO = 1.5;
  const MARGINE = 20;
  // Gli stessi passi e limiti delle altre pagine di Filo.
  const Z = global.SN_ZOOM;
  const ZOOM_MIN = Z.MIN_PERCENTUALE / 100;
  const ZOOM_MAX = Z.MAX_PERCENTUALE / 100;
  const PASSO = Z.BASE ** Z.PASSO;

  // Le frasi che il visore cercherebbe nei suoi file di lingua: qui non servono.
  const SENZA_LINGUE = { getLanguage: () => 'it', getDirection: () => 'ltr', get: async (_i, _a, f) => f || '', translate: async () => {}, translateOnce: async () => {}, pause() {}, resume() {}, destroy() {} };

  let motore = null;
  // Il motore si carica una volta: `pdf.min.mjs` si mette su globalThis, e il visore lo cerca lì.
  function carica() {
    if (!motore) {
      motore = import('filo://pdf/motore/pdf.min.mjs').then(async (lib) => {
        lib.GlobalWorkerOptions.workerSrc = 'filo://pdf/motore/pdf.worker.min.mjs';
        return { lib, visore: await import('filo://pdf/motore/pdf_viewer.mjs') };
      });
    }
    return motore;
  }

  // opts: { foglio, carte, suPosto(), suStrato(n, div), suScarica(byte, nome), suVicino(percorso) }
  function crea({ lib, visore }, opts) {
    const { foglio, carte } = opts;
    const bus = new visore.EventBus();
    const link = new visore.PDFLinkService({ eventBus: bus, externalLinkTarget: visore.LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer', ignoreDestinationZoom: true });
    const vista = new visore.PDFViewer({
      container: foglio, viewer: carte, eventBus: bus, linkService: link, l10n: SENZA_LINGUE,
      downloadManager: { downloadData: (dati, nome) => opts.suScarica(dati, nome), openOrDownloadData: (dati, nome) => { opts.suScarica(dati, nome); return false; }, download() {} },
      annotationEditorMode: lib.AnnotationEditorType.DISABLE, imageResourcesPath: 'filo://pdf/motore/images/',
      removePageBorders: true, supportsPinchToZoom: false, maxCanvasPixels: 2 ** 25,
    });
    link.setViewer(vista);

    let doc = null;
    // 0: adattato alla larghezza, il modo in cui un documento si apre.
    let zoom = 0;
    let due = false;
    let iniziale = null;
    let toccato = false;
    const testi = new Map();
    const letti = new Map();
    const pronta = Promise.withResolvers();

    const paginaVista = (n) => vista.getPageView(n - 1);
    const quante = () => (doc ? doc.numPages : 0);
    const corrente = () => vista.currentPageNumber || 1;

    // ── la misura ──
    // Quanto si vede davvero: la colonna aperta e la chat coprono la destra del foglio.
    const largoVisto = () => foglio.clientWidth - (parseFloat(document.documentElement.style.getPropertyValue('--pd-spinta')) || 0);
    function scalaLarga() {
      let largo = 0;
      const p = corrente() - 1;
      for (const i of due ? [p - (p % 2), p - (p % 2) + 1] : [p]) {
        const v = vista.getPageView(i);
        if (v) largo += v.width / v.scale + (due ? 10 : 0);
      }
      if (!largo) return 1;
      return Math.max(ZOOM_MIN, Math.min(TETTO_LARGO, (largoVisto() - MARGINE * 2) / largo));
    }
    function dichiara() {
      try { document.documentElement.dataset.filoOwnZoomPercent = String(Math.round(vista.currentScale * 100)); } catch (_) {}
    }
    function applica({ origine = null, detto = false } = {}) {
      if (!doc) return;
      const nuova = zoom || scalaLarga();
      const prima = vista.currentScale;
      if (Math.abs(nuova - prima) > 0.001) {
        if (origine && prima > 0) vista.updateScale({ scaleFactor: nuova / prima, origin: origine, drawingDelay: 250 });
        else vista.currentScale = nuova;
      }
      if (!zoom) inVista(corrente());
      dichiara();
      if (detto) document.dispatchEvent(new Event('filo:zoom-proprio'));
      opts.suPosto();
    }
    function ingrandisci(v, origine = null) {
      toccato = true;
      zoom = v ? Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v)) : 0;
      applica({ origine, detto: true });
    }
    const passo = (n, origine) => ingrandisci(vista.currentScale * PASSO ** n, origine);

    // ── dove si è ──
    // y: quanta parte della pagina è già passata sopra il bordo. Vale a ogni misura e a ogni giro.
    function posto() {
      const alto = foglio.scrollTop;
      let n = corrente();
      // Il filo di aria sopra una pagina appena raggiunta è suo, non di quella prima.
      while (n > 1 && paginaVista(n).div.offsetTop > alto + 14) n -= 1;
      const v = paginaVista(n);
      if (!v) return { p: 1, y: 0, x: 0 };
      const { div } = v;
      const rel = (alto - div.offsetTop) / Math.max(1, div.offsetHeight);
      return { p: n, y: Math.max(-1, Math.min(1, rel)), x: foglio.scrollWidth > foglio.clientWidth ? foglio.scrollLeft / (foglio.scrollWidth - foglio.clientWidth) : 0 };
    }
    // Le pagine stanno in mezzo alla più larga: una sola fuori misura porterebbe le altre oltre il bordo. Chi ha già la
    // pagina davanti, o ci sta dentro ingrandita, resta dov'è.
    function inVista(n) {
      const v = paginaVista(n);
      if (!v || foglio.scrollWidth <= foglio.clientWidth) return;
      const f = foglio.getBoundingClientRect();
      const b = (v.div.closest('.spread') || v.div).getBoundingClientRect();
      const visto = largoVisto();
      const da = b.left - f.left;
      if (b.width <= visto) { if (da < 0 || da + b.width > visto) foglio.scrollLeft += da - (visto - b.width) / 2; }
      else if (da > 0 || da + b.width < visto) foglio.scrollLeft += da > 0 ? da : da + b.width - visto;
    }
    function mettiti({ p = 1, y = 0, x = null }) {
      const v = paginaVista(Math.max(1, Math.min(quante(), p)));
      if (!v) return;
      foglio.scrollTop = v.div.offsetTop + y * v.div.offsetHeight - (y ? 0 : 8);
      if (x !== null && foglio.scrollWidth > foglio.clientWidth) foglio.scrollLeft = x * (foglio.scrollWidth - foglio.clientWidth);
      if (x === null || !zoom) inVista(v.id);
    }

    // ── i salti: Indietro della scheda riporta dov'era ──
    const stato = () => ({ pdf: posto() });
    function segnaSalto() {
      try { history.replaceState(stato(), ''); history.pushState(stato(), ''); } catch (_) {}
    }
    let fermo = null;
    const segnaPosto = () => { clearTimeout(fermo); fermo = setTimeout(() => { try { history.replaceState(stato(), ''); } catch (_) {} }, 300); };
    window.addEventListener('popstate', (e) => { if (e.state && e.state.pdf) mettiti(e.state.pdf); });
    link.setHistory({ pushCurrentPosition: segnaSalto, push() {}, pushPage() {}, back: () => history.back(), forward: () => history.forward() });

    async function testoDi(n) {
      if (testi.has(n)) return testi.get(n);
      const giro = (async () => {
        const pagina = await doc.getPage(n);
        const c = await pagina.getTextContent({ disableNormalization: true });
        return { testo: T.testoDiPagina(c.items), pezzi: c.items.filter((i) => i.str !== undefined) };
      })();
      testi.set(n, giro);
      giro.then((t) => letti.set(n, t), () => testi.delete(n));
      return giro;
    }
    // Il testo di una pagina già letta, coi capoversi distinti dalle righe che stanno da sole; undefined se non lo è.
    function capoversiOra(n) {
      const t = letti.get(n);
      if (t && t.capoversi === undefined) t.capoversi = T.capoversi(t.testo, t.pezzi);
      return t && t.capoversi;
    }
    const capoversiDi = (n) => testoDi(n).then(() => capoversiOra(n));

    // Lo strato di testo di una pagina, se è disegnato: { div, span, pezzi }. Senza attese, per chi risponde a un evento.
    function strato(n) {
      const v = paginaVista(n);
      const div = v && v.textLayer && v.textLayer.div;
      if (!div || !div.isConnected || !div.querySelector('.endOfContent')) return null;
      return { div, span: div._pezzi || (div._pezzi = [...div.querySelectorAll('span:not(.markedContent)')].filter((s) => s.firstChild && s.firstChild.nodeType === 3)), pezzi: (letti.get(n) || {}).pezzi || null };
    }
    function indiceOra(n, nodo, offset) {
      const s = strato(n);
      if (!s || !s.pezzi) return -1;
      let i = 0;
      let k = 0;
      for (const p of s.pezzi) {
        if (p.str) { if (s.span[k] && s.span[k].firstChild === nodo) return i + offset; k++; }
        i += p.str.length + (p.hasEOL ? 1 : 0);
      }
      return -1;
    }
    // La riga del carattere i, dal suo inizio alla sua fine: [da, a), o null se la pagina non è ancora letta.
    function rigaOra(n, i) {
      const t = letti.get(n);
      if (!t) return null;
      const da = t.testo.lastIndexOf('\n', i - 1) + 1;
      const a = t.testo.indexOf('\n', i);
      return [da, a < 0 ? t.testo.length : a];
    }
    // Il contrario: dov'è a schermo il carattere i della pagina, [nodo, posto], o null se la pagina non è disegnata.
    function nodoOra(n, i) {
      const s = strato(n);
      if (!s || !s.pezzi) return null;
      let da = 0;
      let k = 0;
      let ultimo = null;
      for (const p of s.pezzi) {
        const nodo = p.str && s.span[k] ? s.span[k].firstChild : null;
        if (p.str) k++;
        if (nodo) {
          if (i <= da + p.str.length) return [nodo, Math.max(0, Math.min(nodo.length, i - da))];
          ultimo = [nodo, nodo.length];
        }
        da += p.str.length + (p.hasEOL ? 1 : 0);
      }
      return ultimo;
    }

    // Un pezzo di testo [da, a) della pagina come intervallo dello strato disegnato; null se la pagina non è disegnata.
    // Lo strato porta uno span per ogni pezzo non vuoto, nello stesso ordine.
    async function intervallo(n, da, a) {
      if (!strato(n)) return null;
      const { pezzi } = await testoDi(n);
      const qui = strato(n);
      if (!qui) return null;
      const { span } = qui;
      const r = new Range();
      let i = 0;
      let k = 0;
      let messo = false;
      for (const p of pezzi) {
        const fine = i + p.str.length;
        if (p.str) {
          const s = span[k++];
          if (!s || s.firstChild.data.length !== p.str.length) return null;
          if (!messo && da < fine) { r.setStart(s.firstChild, Math.max(0, da - i)); messo = true; }
          if (messo && a <= fine) { r.setEnd(s.firstChild, Math.max(0, a - i)); return r; }
          if (messo) r.setEnd(s.firstChild, p.str.length);
        }
        i = fine + (p.hasEOL ? 1 : 0);
        // La fine cade sull'a capo: basta l'ultimo pezzo.
        if (messo && a <= i && p.str) return r;
      }
      return messo ? r : null;
    }

    // Il punto dello strato sotto il mouse, nel testo della pagina: { n, i } o null.
    function puntoOra(x, y) {
      const c = document.caretPositionFromPoint ? document.caretPositionFromPoint(x, y) : null;
      const nodo = c && c.offsetNode;
      const div = nodo && nodo.nodeType === 3 && nodo.parentElement.closest('.textLayer');
      if (!div) return null;
      const n = Number(div.closest('.page').dataset.pageNumber);
      return { n, i: indiceOra(n, nodo, c.offset) };
    }
    async function puntoSotto(x, y) {
      const q = puntoOra(x, y);
      if (!q || q.i >= 0) return q;
      await testoDi(q.n);
      return puntoOra(x, y);
    }

    const pronto = (n) => new Promise((ok) => {
      const v = paginaVista(n);
      if (v && v.textLayer && v.textLayer.div.querySelector('.endOfContent')) { ok(true); return; }
      const fine = (e) => { if (e.pageNumber !== n) return; bus.off('textlayerrendered', fine); clearTimeout(t); ok(!e.error); };
      const t = setTimeout(() => { bus.off('textlayerrendered', fine); ok(false); }, 8000);
      bus.on('textlayerrendered', fine);
    });

    // Porta al pezzo [da, a) della pagina n, al centro di ciò che si vede.
    let ultimoSalto = 0;
    async function vaiA(n, da = null, a = null, { salto = true } = {}) {
      const mio = ++ultimoSalto;
      toccato = true;
      if (salto) segnaSalto();
      if (da === null) { mettiti({ p: n }); return null; }
      const v = paginaVista(n);
      if (!v) return null;
      const visibile = v.div.offsetTop < foglio.scrollTop + foglio.clientHeight && v.div.offsetTop + v.div.offsetHeight > foglio.scrollTop;
      if (!visibile) mettiti({ p: n });
      if (!(await pronto(n)) || mio !== ultimoSalto) return null;
      const r = await intervallo(n, da, Math.max(da + 1, a || da + 1));
      if (!r || mio !== ultimoSalto) return r;
      const b = r.getBoundingClientRect();
      const f = foglio.getBoundingClientRect();
      if (b.top < f.top + 40 || b.bottom > f.bottom - 120) foglio.scrollTop += b.top - f.top - foglio.clientHeight * 0.35;
      if (b.left < f.left || b.right > f.left + largoVisto())foglio.scrollLeft += b.left - f.left - 60;
      return r;
    }

    // Un punto a cui l'autore ha dato un nome; false se il documento non ce l'ha.
    async function vaiAlNome(nome, { salto = true } = {}) {
      const dove = await doc.getDestination(nome).catch(() => null);
      if (!Array.isArray(dove) || !dove[0]) return false;
      const n = typeof dove[0] === 'object' ? await doc.getPageIndex(dove[0]).then((i) => i + 1, () => 0) : Number(dove[0]) + 1;
      if (!paginaVista(n)) return false;
      ultimoSalto++;
      toccato = true;
      if (salto) segnaSalto();
      vista.scrollPageIntoView({ pageNumber: n, destArray: dove, ignoreDestinationZoom: true });
      return true;
    }

    // Il segno breve sul punto a cui si è arrivati: resta finché si tocca il documento.
    const segni = {};
    function segna(nome, intervalli) {
      const H = global.CSS && global.CSS.highlights;
      if (!H || typeof global.Highlight !== 'function') return;
      segni[nome] = intervalli.filter(Boolean);
      if (segni[nome].length) H.set(nome, new global.Highlight(...segni[nome]));
      else H.delete(nome);
    }

    bus.on('pagesinit', () => {
      const i = iniziale || {};
      vista.pagesRotation = i.giro || 0;
      if (i.due) { due = true; vista.spreadMode = visore.SpreadMode.ODD; }
      zoom = i.zoom || 0;
      vista.currentScale = zoom || scalaLarga();
      dichiara();
      if (i.p) mettiti(i);
      pronta.resolve();
    });
    // Le pagine prima hanno preso la loro misura vera: chi non si è ancora mosso resta sul suo punto.
    bus.on('pagesloaded', () => {
      if (!zoom) applica();
      if (iniziale && iniziale.p && !toccato) mettiti(iniziale);
    });
    bus.on('updateviewarea', () => { opts.suPosto(); segnaPosto(); });
    bus.on('textlayerrendered', (e) => { if (!e.error) { const v = paginaVista(e.pageNumber); if (v && v.textLayer) { v.textLayer.div._pezzi = null; opts.suStrato(e.pageNumber, v.textLayer.div); } } });
    // Un rimando a un altro PDF («allegato B.pdf»): pdf.js non ha un indirizzo da dargli, lo apre Filo.
    bus.on('annotationlayerrendered', async (e) => {
      const v = paginaVista(e.pageNumber);
      if (!v || !v.annotationLayer || !v.annotationLayer.div) return;
      const note = await v.pdfPage.getAnnotations({ intent: 'display' });
      if (!v.annotationLayer) return;
      // Le parole del collegamento sono già sotto il puntatore: ripeterle accanto all'anteprima è rumore.
      for (const a of v.annotationLayer.div.querySelectorAll('.linkAnnotation a[title]')) if (!/^https?:/i.test(a.href)) a.removeAttribute('title');
      for (const n of note) {
        if (n.url || !n.unsafeUrl || !opts.suVicino) continue;
        const posto = v.annotationLayer.div.querySelector(`[data-annotation-id="${CSS.escape(n.id)}"]`);
        if (!posto) continue;
        const a = posto.querySelector('a') || posto.appendChild(document.createElement('a'));
        a.title = String(n.unsafeUrl).slice(0, 300);
        a.href = '#';
        a.onclick = (ev) => { ev.preventDefault(); opts.suVicino(String(n.unsafeUrl)); };
      }
    });
    for (const ev of ['wheel', 'keydown', 'pointerdown']) foglio.addEventListener(ev, () => { toccato = true; }, { passive: true });

    foglio.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      passo(-Z.scattoRotella(e, 1) / 100, [e.clientX, e.clientY]);
    }, { passive: false });
    document.documentElement.dataset.filoOwnZoom = '1';
    document.addEventListener('filo:zoom-in', () => passo(1));
    document.addEventListener('filo:zoom-out', () => passo(-1));
    document.addEventListener('filo:zoom-reset', () => ingrandisci(0));
    document.addEventListener('filo:zoom-set', () => {
      const v = parseFloat(document.documentElement.dataset.filoZoomTarget || '');
      if (v > 0) ingrandisci(v / 100);
    });
    let largoPrima = 0;
    let cartePrima = 0;
    new ResizeObserver(() => {
      if (!doc) return;
      const eraLarga = cartePrima;
      cartePrima = carte.offsetWidth;
      if (largoVisto() !== largoPrima) { largoPrima = largoVisto(); if (!zoom) applica(); }
      // Una pagina più larga appena arrivata sposta di lato tutte le altre.
      else if (cartePrima !== eraLarga) inVista(corrente());
    }).observe(carte);

    return {
      bus, link, vista, pronta: pronta.promise, quante, corrente, posto, mettiti, vaiA, vaiAlNome, ingrandisci, testoDi, capoversiDi, capoversiOra, intervallo, indiceOra, rigaOra, nodoOra, puntoOra, puntoSotto, disegnata: (n) => !!strato(n), pronto, segna,
      get doc() { return doc; },
      zoom: () => zoom,
      due: () => due,
      giro: () => vista.pagesRotation,
      apri(d, da) { doc = d; iniziale = da; link.setDocument(d); vista.setDocument(d); },
      gira(verso = 1) { const qui = posto(); vista.pagesRotation = (vista.pagesRotation + (verso > 0 ? 90 : 270)) % 360; applica(); mettiti({ p: qui.p }); },
      affianca(si) {
        const qui = posto();
        due = !!si;
        // Chi affianca vuole vederle tutte e due: a una misura scelta prima una resterebbe fuori.
        zoom = 0;
        vista.spreadMode = due ? visore.SpreadMode.ODD : visore.SpreadMode.NONE;
        applica();
        mettiti({ p: qui.p });
      },
      vista_: () => ({ ...posto(), zoom, giro: vista.pagesRotation, due }),
    };
  }

  global.SN_PDF_FOGLIO = { carica, crea };
})(window);
