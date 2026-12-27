// I rimandi del testo (#3490): «fig. 3», «nota 12», «v. p. 94», e i collegamenti interni che il PDF ha già. Fermandosi
// sopra si vede il punto, il clic ci va, Indietro riporta. Un rimando che non trova il suo punto resta testo normale.

(function (global) {
  'use strict';

  const T = global.SN_TESTO_PDF;
  const ATTESA_MS = 280;
  // Il riquadro tiene una riga intera di una pagina larga; la finestra piccola lo stringe.
  const LARGO = 880;
  const ALTO = 380;

  // opts: { foglio, cerca, etichette(), numero(p), apriMenu(e, voci, nodo), apriAParte(ancora, sfondo) }
  function crea(opts) {
    const F = opts.foglio;
    // n → [{ da, a, dove: { p, da } }], solo quelli che portano da qualche parte.
    const trovati = new Map();

    async function diPagina(n) {
      if (trovati.has(n)) return trovati.get(n);
      const { testo, pezzi } = await F.testoDi(n);
      const tutti = T.rimandi(testo, pezzi);
      if (!tutti.length) { trovati.set(n, []); return []; }
      // Una figura o una nota si cercano in tutto il libro: si aspetta che sia letto.
      await opts.cerca.indicizza();
      const buoni = tutti.map((r) => ({ da: r.da, a: r.a, dove: T.arrivo(r, opts.cerca.testi, { p: n, da: r.da }, opts.etichette()) })).filter((r) => r.dove);
      trovati.set(n, buoni);
      return buoni;
    }

    let giro = 0;
    async function sottolinea() {
      const mio = ++giro;
      const righe = [];
      for (const s of document.querySelectorAll('.page .textLayer')) {
        const n = Number(s.closest('.page').dataset.pageNumber);
        for (const r of await diPagina(n)) righe.push(await F.intervallo(n, r.da, r.a));
      }
      if (mio === giro) F.segna('pdf-rimando', righe);
    }
    F.bus.on('textlayerrendered', () => { sottolinea().catch(() => {}); });

    const rimandoIn = (q) => {
      const r = q && q.i >= 0 && (trovati.get(q.n) || []).find((v) => q.i >= v.da && q.i <= v.a);
      return r ? { n: q.n, ...r } : null;
    };
    const sotto = async (x, y) => rimandoIn(await F.puntoSotto(x, y));
    const INTERNO = '.annotationLayer a[data-internal-link], .annotationLayer a[href^="#"]';
    const interno = (e) => (e.target.closest ? e.target.closest(INTERNO) : null);

    // Un collegamento interno del PDF: la sua destinazione, come punto di una pagina.
    async function destinazione(a) {
      const sez = a.closest('section[data-annotation-id]');
      const n = Number(a.closest('.page').dataset.pageNumber);
      const v = F.vista.getPageView(n - 1);
      const nota = sez && v && (await v.pdfPage.getAnnotations({ intent: 'display' })).find((x) => x.id === sez.dataset.annotationId);
      if (!nota || !nota.dest) return null;
      return puntoDi(nota.dest);
    }
    async function puntoDi(dest) {
      const d = typeof dest === 'string' ? await F.doc.getDestination(dest) : dest;
      if (!Array.isArray(d)) return null;
      const p = typeof d[0] === 'number' ? d[0] + 1 : (await F.doc.getPageIndex(d[0])) + 1;
      const alto = d[1] && d[1].name === 'XYZ' ? d[3] : d[1] && /^FitB?H$/.test(d[1].name) ? d[2] : d[1] && d[1].name === 'FitR' ? d[5] : null;
      return { p, alto: typeof alto === 'number' ? alto : null };
    }

    // ── il riquadro ──
    const box = document.createElement('div');
    box.className = 'pdf-anteprima';
    box.setAttribute('role', 'tooltip');
    box.hidden = true;
    const tela = document.createElement('canvas');
    const piede = document.createElement('div');
    piede.className = 'pdf-anteprima-pagina';
    box.append(tela, piede);
    document.body.append(box);
    let mostra = 0;
    let compito = null;

    // Il ritaglio della pagina attorno al punto: si disegna quello, non tutta la pagina.
    async function disegna({ p, da = null, alto = null }, x, y) {
      const mio = ++mostra;
      const pagina = await F.doc.getPage(p);
      const uno = pagina.getViewport({ scale: 1 });
      // Si legge senza andarci: poco meno del foglio, e mai così piccolo da non leggersi.
      const scala = Math.max(1.1, Math.min(1.9, F.vista.currentScale * (96 / 72) * 0.85));
      const largo = Math.min(LARGO, uno.width * scala, global.innerWidth - 32);
      // Sopra o sotto il puntatore, mai sulla riga che si sta leggendo.
      const alto_ = Math.min(ALTO, uno.height * scala, Math.max(y - 60, global.innerHeight - y - 70));
      let cima = 0;
      let sinistra = 0;
      if (alto !== null) cima = uno.convertToViewportPoint(0, alto)[1];
      else if (da) {
        const { pezzi } = await F.testoDi(p);
        let i = 0;
        for (const q of pezzi) {
          i += q.str.length + (q.hasEOL ? 1 : 0);
          if (i > da) { const [vx, vy] = uno.convertToViewportPoint(q.transform[4], q.transform[5] + (q.height || 10)); cima = vy; sinistra = vx; break; }
        }
      }
      // La didascalia sta di solito sotto la figura: il ritaglio comincia un po' sopra.
      const prima = da ? alto_ * 0.45 : 14;
      const y0 = Math.max(0, Math.min(uno.height * scala - alto_, cima * scala - prima));
      const resto = uno.width * scala - largo;
      const x0 = sinistra ? Math.max(0, Math.min(resto, sinistra * scala - 40)) : resto / 2;
      const d = global.devicePixelRatio || 1;
      const nuova = document.createElement('canvas');
      nuova.width = Math.round(largo * d);
      nuova.height = Math.round(alto_ * d);
      const vp = pagina.getViewport({ scale: scala * d, offsetX: -x0 * d, offsetY: -y0 * d });
      if (compito) compito.cancel();
      compito = pagina.render({ canvas: nuova, viewport: vp });
      try { await compito.promise; } catch (_) { return; }
      if (mio !== mostra) return;
      tela.width = nuova.width;
      tela.height = nuova.height;
      tela.style.width = `${nuova.width / d}px`;
      tela.style.height = `${nuova.height / d}px`;
      tela.getContext('2d').drawImage(nuova, 0, 0);
      piede.textContent = `Pagina ${opts.numero(p)}`;
      box.hidden = false;
      const r = box.getBoundingClientRect();
      box.style.left = `${Math.max(8, Math.min(global.innerWidth - r.width - 8, x - r.width / 2))}px`;
      box.style.top = `${y - r.height - 16 > 8 ? y - r.height - 16 : Math.min(global.innerHeight - r.height - 8, y + 20)}px`;
    }
    function nascondi() {
      clearTimeout(attesa);
      mostra += 1;
      box.hidden = true;
    }

    let attesa = 0;
    let sopra = null;
    let tela_ = 0;
    F.vista.container.addEventListener('mousemove', (e) => {
      if (e.buttons) { nascondi(); return; }
      const { clientX: x, clientY: y, target } = e;
      const mio = ++tela_;
      (async () => {
        const a = interno({ target });
        const r = a ? null : await sotto(x, y);
        if (mio !== tela_) return;
        F.vista.container.classList.toggle('pdf-su-rimando', !!r);
        const k = a || (r ? `${r.n}:${r.da}` : null);
        if (k === sopra) return;
        sopra = k;
        nascondi();
        if (!k) return;
        attesa = setTimeout(async () => {
          const d = a ? await destinazione(a).catch(() => null) : r.dove;
          if (d && sopra === k) disegna(d, x, y).catch(() => {});
        }, ATTESA_MS);
      })().catch(() => {});
    });
    F.vista.container.addEventListener('mouseleave', () => { sopra = null; tela_ += 1; nascondi(); });
    F.vista.container.addEventListener('scroll', () => { sopra = null; nascondi(); }, { passive: true });

    let giu = null;
    F.vista.container.addEventListener('mousedown', (e) => { giu = { x: e.clientX, y: e.clientY }; nascondi(); }, true);
    F.vista.container.addEventListener('click', async (e) => {
      if (e.button || !giu || Math.hypot(e.clientX - giu.x, e.clientY - giu.y) > 4 || e.detail > 1) return;
      if (e.ctrlKey || e.metaKey) return;
      const r = await sotto(e.clientX, e.clientY);
      if (r) vai(r.dove);
    });
    const rigaDi = async ({ p, da }) => { const { testo } = await F.testoDi(p); const fine = testo.indexOf('\n', da); return { testo, fine: fine < 0 ? testo.length : fine }; };
    async function vai(dove) {
      const arrivo = await F.vaiA(dove.p, dove.da || null, null);
      // Arrivati, si vede quale riga è: la figura o la nota, non la pagina intera.
      if (arrivo && dove.da) F.segna('pdf-arrivo', [await F.intervallo(dove.p, dove.da, (await rigaDi(dove)).fine)]);
    }

    // ── come un collegamento del web: tasto destro, clic centrale, Ctrl+clic ──
    async function aParte(dove, sfondo) {
      const { testo, fine } = dove.da ? await rigaDi(dove) : {};
      opts.apriAParte(T.ancora(dove.p, dove.da ? testo.slice(dove.da, fine) : ''), sfondo);
    }
    F.vista.container.addEventListener('contextmenu', (e) => {
      const a = interno(e);
      const r = a || !global.getSelection().isCollapsed ? null : rimandoIn(F.puntoOra(e.clientX, e.clientY));
      if (!a && !r) return;
      e.preventDefault();
      nascondi();
      const menu = (dove) => opts.apriMenu(e, dove ? [
        { label: `Vai a pagina ${opts.numero(dove.p)}`, icona: 'forward', onClick: () => (a ? a.click() : vai(dove)) },
        { label: 'Apri in nuova tab', icona: 'openTab', onClick: () => aParte(dove) },
      ] : [{ label: 'Apri', icona: 'openTab', onClick: () => a.click() }], a);
      if (r) menu(r.dove); else destinazione(a).catch(() => null).then(menu);
    }, true);
    const aParteDalClic = (e) => {
      if (!(e.button === 1 || (!e.button && (e.ctrlKey || e.metaKey)))) return;
      const a = interno(e);
      const r = a ? null : rimandoIn(F.puntoOra(e.clientX, e.clientY));
      if (!a && !r) return;
      e.preventDefault();
      e.stopPropagation();
      if (r) aParte(r.dove, true);
      else destinazione(a).catch(() => null).then((d) => (d ? aParte(d, true) : a.click()));
    };
    F.vista.container.addEventListener('click', aParteDalClic, true);
    F.vista.container.addEventListener('auxclick', aParteDalClic, true);

    return { sotto, puntoDi, nascondi };
  }

  global.SN_PDF_RIMANDI = { crea };
})(window);
