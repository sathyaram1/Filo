// La colonna degli strumenti del lettore PDF (#3490): il pannello di destra di Filo nella forma stretta, con l'indice, le
// miniature e i risultati che si aprono di fianco alle icone, uno alla volta.

(function (global) {
  'use strict';

  const el = (tag, classe, testo) => { const e = document.createElement(tag); if (classe) e.className = classe; if (testo !== undefined) e.textContent = testo; return e; };

  // opts: { foglio, cerca, rimandi, stampa(), copia(), numero(p), trascina(e, cosa), paginaIntera(p) → { titolo, testo }, menuPunto, apriMenu(e, voci, nodo), apriAParte(ancora) }
  function crea(opts) {
    const F = opts.foglio;
    const icona = (nome) => (size) => global.SN_ICONS[nome](size);
    const giraDi = (verso) => { F.gira(verso); pannello.aggiorna(); opts.cambiata(); };
    const affianca = () => { F.affianca(!F.due()); pannello.aggiorna(); opts.cambiata(); };

    const strumenti = {
      cerca: { icona: icona('search'), fa: () => elenco('cerca') },
      indice: { icona: icona('indice'), fa: () => elenco('indice') },
      miniature: { icona: icona('miniature'), fa: () => elenco('miniature') },
      stampa: { icona: icona('stampa'), fa: () => opts.stampa(), voci: () => [{ etichetta: `Stampa solo la pagina ${opts.numero(F.corrente())}`, fa: () => opts.stampa([F.corrente()]) }] },
      copia: { icona: icona('download'), fa: () => opts.copia() },
      gira: { icona: icona('ruota'), fa: () => giraDi(1), voci: () => [{ etichetta: 'Gira dall\'altra parte', fa: () => giraDi(-1) }] },
      due: { icona: icona('duePagine'), fa: affianca, acceso: () => F.due() },
    };
    const pannello = global.SN_PANNELLO_DESTRO.crea({ app: 'pdf', elementi: strumenti, scorrimento: () => F.vista.container, riquadroAperto: opts.riquadroAperto });

    function elenco(id, testo = '') {
      if (pannello.elencoAperto() === id) { pannello.chiudiElenco(); return; }
      if (id === 'cerca') {
        pannello.mostraElenco({ id, nodo: opts.cerca.nodo, alChiudere: () => opts.cerca.chiudi() });
        opts.cerca.apri(testo || opts.selezione());
      } else if (id === 'indice') { pannello.mostraElenco({ id, nodo: indice.nodo, alChiudere: null }); indice.prepara(); } else {
        pannello.mostraElenco({ id, nodo: miniature.nodo, alChiudere: null });
        miniature.prepara();
      }
    }

    // ── l'indice ──
    const indice = (() => {
      const nodo = el('div', 'pdf-elenco');
      const lista = el('div', 'pdf-lista pdf-indice');
      nodo.append(lista);
      let fatto = false;
      let voci = [];
      async function prepara() {
        if (fatto) { segnaCorrente(); return; }
        fatto = true;
        lista.replaceChildren(el('p', 'pdf-vuoto', 'Leggo i titoli…'));
        try {
          const suo = await F.doc.getOutline();
          voci = suo && suo.length ? piatte(suo, 0) : (await opts.cerca.titoliDelDocumento()).map((t) => ({ testo: t.testo, livello: t.livello, dove: { p: t.p, da: t.da } }));
        } catch (_) { voci = []; }
        const allegati = await F.doc.getAttachments().catch(() => null);
        lista.replaceChildren(...voci.map(rigaDi));
        for (const [k, a] of allegati instanceof Map ? allegati : Object.entries(allegati || {})) lista.append(rigaAllegato(a, k));
        if (!lista.children.length) lista.replaceChildren(el('p', 'pdf-vuoto', 'Questo documento non ha titoli da mettere in un indice.'));
        // Le pagine dell'indice di un libro si trovano una per una: le righe ci sono già, i numeri arrivano.
        for (const v of voci) {
          if (!v.dove && v.dest) v.dove = await opts.rimandi.puntoDi(v.dest).catch(() => null);
          if (v.dove) v.nodo.lastChild.textContent = opts.numero(v.dove.p);
        }
        segnaCorrente();
      }
      const piatte = (l, livello) => l.flatMap((v) => [{ testo: String(v.title || '').trim() || 'Senza titolo', livello, dest: v.dest, url: v.url, forte: v.bold }, ...piatte(v.items || [], livello + 1)]);
      function rigaDi(v) {
        const b = el('button', 'pdf-voce');
        b.type = 'button';
        b.draggable = true;
        b.style.setProperty('--livello', Math.min(v.livello, 5));
        b.classList.toggle('pdf-primo', v.livello === 0);
        const t = el('span', 'pdf-voce-testo', v.testo);
        b.append(t, el('span', 'pdf-voce-pagina', v.dove ? opts.numero(v.dove.p) : ''));
        v.nodo = b;
        b.addEventListener('click', async () => {
          if (v.dove && v.dove.da !== undefined) F.vaiA(v.dove.p, v.dove.da, v.dove.da + 1);
          else if (v.dest) F.link.goToDestination(v.dest);
          else if (v.url) global.open(v.url, '_blank', 'noopener');
        });
        b.addEventListener('dragstart', (e) => opts.trascina(e, opts.daQuiAlPunto(v, successiva(v))));
        b.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          const cosa = opts.daQuiAlPunto(v, successiva(v));
          opts.apriMenu(e, [
            ...(v.dove ? [{ label: 'Apri in nuova tab', onClick: () => opts.apriAParte(global.SN_TESTO_PDF.ancora(v.dove.p, v.dove.da !== undefined ? v.testo : '')) }] : []),
            { label: 'Copia il titolo', onClick: () => opts.copiaTesto(v.testo) },
            { label: 'Metti in chat', onClick: () => opts.inChat(cosa) },
          ], b);
        });
        return b;
      }
      // La sezione finisce dove ne comincia un'altra dello stesso livello o più alto.
      const successiva = (v) => voci.slice(voci.indexOf(v) + 1).find((x) => x.livello <= v.livello && x.dove) || null;
      function rigaAllegato(a, k) {
        const b = el('button', 'pdf-voce');
        b.type = 'button';
        b.title = 'Scarica l\'allegato';
        b.append(el('span', 'pdf-voce-testo', String(a.filename || 'Allegato')), el('span', 'pdf-voce-pagina', 'allegato'));
        b.addEventListener('click', async () => {
          const dati = a.content || (await F.doc.getAttachmentContent(a.id ?? k).catch(() => null));
          if (dati) opts.scarica(dati, a.filename);
        });
        return b;
      }
      function segnaCorrente() {
        if (!nodo.isConnected) return;
        const p = F.corrente();
        let qui = null;
        for (const v of voci) if (v.dove && v.dove.p <= p) qui = v;
        for (const v of voci) v.nodo.classList.toggle('pdf-scelto', v === qui);
        if (qui) qui.nodo.scrollIntoView({ block: 'nearest' });
      }
      return { nodo, prepara, segnaCorrente };
    })();

    // ── le miniature ──
    const miniature = (() => {
      const nodo = el('div', 'pdf-elenco');
      const lista = el('div', 'pdf-lista pdf-miniature');
      nodo.append(lista);
      let fatte = false;
      let coda = Promise.resolve();
      const vicine = new Set();
      const guarda = new IntersectionObserver((l) => {
        for (const x of l) {
          if (!x.isIntersecting) { vicine.delete(x.target); continue; }
          vicine.add(x.target);
          coda = coda.then(() => (vicine.has(x.target) ? disegna(x.target) : null)).catch(() => {});
        }
      }, { root: lista, rootMargin: '600px 0px' });
      async function disegna(b) {
        const n = Number(b.dataset.p);
        const giro = F.giro();
        if (b.dataset.giro === String(giro)) return;
        const pagina = await F.doc.getPage(n);
        const r = (pagina.rotate + giro) % 360;
        const uno = pagina.getViewport({ scale: 1, rotation: r });
        const d = global.devicePixelRatio || 1;
        const vp = pagina.getViewport({ scale: (118 * d) / uno.width, rotation: r });
        const c = document.createElement('canvas');
        c.width = Math.round(vp.width);
        c.height = Math.round(vp.height);
        await pagina.render({ canvas: c, viewport: vp }).promise;
        const telaio = b.querySelector('.pdf-miniatura-foglio');
        telaio.style.aspectRatio = `${uno.width} / ${uno.height}`;
        telaio.replaceChildren(c);
        b.dataset.giro = String(giro);
      }
      function prepara() {
        if (!fatte) {
          fatte = true;
          const v = F.vista.getPageView(0);
          for (let n = 1; n <= F.quante(); n++) {
            const b = el('button', 'pdf-miniatura');
            b.type = 'button';
            b.dataset.p = n;
            b.draggable = true;
            b.setAttribute('aria-label', `Pagina ${opts.numero(n)}`);
            const f = el('span', 'pdf-miniatura-foglio');
            const w = F.vista.getPageView(n - 1) || v;
            f.style.aspectRatio = `${w.width} / ${w.height}`;
            b.append(f, el('span', 'pdf-miniatura-numero', opts.numero(n)));
            guarda.observe(b);
            lista.append(b);
          }
        } else for (const b of vicine) disegna(b).catch(() => {});
        segnaCorrente(true);
      }
      const paginaDi = (e) => { const b = e.target.closest && e.target.closest('.pdf-miniatura'); return b ? Number(b.dataset.p) : 0; };
      lista.addEventListener('click', (e) => { const p = paginaDi(e); if (p) F.vaiA(p); });
      lista.addEventListener('dragstart', (e) => { const p = paginaDi(e); if (p) opts.trascina(e, opts.paginaIntera(p)); });
      lista.addEventListener('contextmenu', (e) => { const p = paginaDi(e); if (p) { e.preventDefault(); opts.menuPagina(e, p, e.target.closest('.pdf-miniatura')); } });
      function segnaCorrente(scorri) {
        if (!nodo.isConnected) return;
        const p = F.corrente();
        const prima = lista.querySelector('.pdf-scelto');
        if (prima && Number(prima.dataset.p) === p && !scorri) return;
        if (prima) prima.classList.remove('pdf-scelto');
        const b = lista.children[p - 1];
        if (b) { b.classList.add('pdf-scelto'); b.scrollIntoView({ block: 'nearest' }); }
      }
      return { nodo, prepara, segnaCorrente, rigira: () => { for (const b of vicine) disegna(b).catch(() => {}); } };
    })();

    return {
      pannello, elenco, gira: giraDi, affianca,
      cerca(testo = '') { if (pannello.elencoAperto() === 'cerca') opts.cerca.apri(testo || opts.selezione()); else elenco('cerca', testo); },
      suPagina() { indice.segnaCorrente(); miniature.segnaCorrente(false); },
      rigira: () => miniature.rigira(),
    };
  }

  global.SN_PDF_COLONNA = { crea };
})(window);
