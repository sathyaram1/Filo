// Una foto del documento scelta con un clic si modifica sul posto (#2347, #3489): le app della foto prendono il posto degli
// strumenti del testo, e fuori dalla foto tornano quelli. Il documento tiene originale e passi, ma nella pagina (e quindi in
// ciò che si copia) c'è solo la versione modificata. Il ritocco: src/shared/fotoRitocco.js.

(function (global) {
  'use strict';

  // Originale, passi e `resa` (lo stato che si vede nella pagina) per id, fuori dal DOM: un attributo finirebbe negli
  // appunti insieme alla foto, coi pixel coperti.
  const tenute = new Map();
  const sessioni = new WeakMap();
  const nuovoId = () => `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const SRC_OK = /^(data:image\/|https?:)/i;
  const M = () => global.SN_FOTO_MODIFICHE;
  const statoDi = (storia) => JSON.stringify(M().corrente(storia));

  // I byte dell'originale stanno nell'archivio di Filo, il documento ne tiene il nome: due copie di ogni foto dentro il
  // documento riempirebbero lo spazio del salvataggio immediato (editor.js, COLLECTION_KEY).
  const RIF = /^o:(f[a-z0-9]{6,24})$/;
  const CHIAVE = 'filo.editor.foto';
  const originali = new Map();
  let elenco = Promise.resolve();
  const archivio = () => (global.chrome && chrome.storage && chrome.storage.local) || null;
  const inElenco = (fa) => { elenco = elenco.then(fa).catch((e) => console.warn('[Filo] originali delle foto:', e)); return elenco; };
  function deposita(url) {
    if (!/^data:/i.test(url)) return url;
    const oid = nuovoId();
    originali.set(oid, url);
    inElenco(async () => {
      const a = archivio();
      await a.set({ [`${CHIAVE}.${oid}`]: url });
      const r = await a.get(CHIAVE);
      await a.set({ [CHIAVE]: { ...((r && r[CHIAVE]) || {}), [oid]: Date.now() } });
    });
    return `o:${oid}`;
  }
  async function byteOriginali(rif) {
    const m = RIF.exec(rif);
    if (!m) return rif;
    if (!originali.has(m[1])) {
      const k = `${CHIAVE}.${m[1]}`;
      const r = await archivio().get(k);
      if (!r || !SRC_OK.test(String(r[k] || ''))) throw new Error('originale non trovato');
      originali.set(m[1], String(r[k]));
    }
    return originali.get(m[1]);
  }
  // Via gli originali che nessun documento, versione o cestino nomina più. Quelli di oggi restano: un'altra scheda
  // dell'Editor può averne uno non ancora salvato.
  const UN_GIORNO = 24 * 60 * 60 * 1000;
  function pulisciOriginali(archivi) {
    return inElenco(async () => {
      const a = archivio();
      const mio = (await a.get(CHIAVE))[CHIAVE] || {};
      const vecchi = Object.keys(mio).filter((oid) => Date.now() - mio[oid] > UN_GIORNO);
      if (!vecchi.length) return;
      const chiavi = await archivi();
      if (!chiavi) return;
      const r = await a.get(chiavi);
      const testo = [...chiavi.map((k) => JSON.stringify(r[k]) || ''), ...Object.keys(localStorage).map((k) => localStorage.getItem(k))].join('\n');
      const via = vecchi.filter((oid) => !testo.includes(`o:${oid}`));
      if (!via.length) return;
      for (const oid of via) delete mio[oid];
      await a.set({ [CHIAVE]: mio });
      await a.remove(via.map((oid) => `${CHIAVE}.${oid}`));
    });
  }

  // Dal documento salvato alla pagina: l'attributo da mettere sull'<img>, o niente. L'id è sempre nuovo: un documento
  // duplicato o una versione di prima hanno gli stessi passi, ma da lì in poi vanno per conto loro.
  function daSalvata(attrs) {
    const f = attrs && attrs.foto;
    const originale = String((f && f.originale) || '');
    const storia = (SRC_OK.test(originale) || RIF.test(originale)) && M().storiaSalvata(f.storia);
    if (!storia) return '';
    const id = nuovoId();
    tenute.set(id, { originale, storia, resa: String(f.resa || '') });
    return id;
  }
  // Una foto incollata due volte, o in due documenti, porta lo stesso id: chi si modifica lascia agli altri i passi di prima.
  function separa(img) {
    const id = img.dataset.foto;
    for (const x of id ? document.querySelectorAll(`img[data-foto="${CSS.escape(id)}"]`) : []) {
      if (x === img) continue;
      const suo = nuovoId();
      tenute.set(suo, { ...tenute.get(id) });
      x.dataset.foto = suo;
    }
  }
  function conPassi(img, storia) {
    const t = tenute.get(img.dataset.foto || '');
    if (!t || t.ultima === storia) return;
    separa(img);
    t.ultima = storia;
    // Annullato tutto, i passi restano finché la pagina non mostra di nuovo la foto com'era.
    t.storia = storia.passi.length > 1 || (t.resa && t.resa !== statoDi(storia)) ? storia : null;
    if (t.storia) t.originale = deposita(t.originale);
  }
  function mostrata(img, storia) {
    const t = tenute.get(img.dataset.foto || '');
    if (!t) return;
    t.resa = statoDi(storia);
    if (storia.passi.length < 2) t.storia = null;
  }
  function daSalvare(img) {
    const s = sessioni.get(img);
    if (s && !s.chiusa()) conPassi(img, s.storia());
    const t = tenute.get(img.dataset.foto || '');
    return t && t.storia ? { originale: t.originale, storia: t.storia, resa: t.resa || '' } : null;
  }
  // Il documento lasciato subito dopo una copertura ha i passi ma ancora la foto di prima: riaprendolo la si rifà.
  const inCorso = new WeakSet();
  async function rimettiInPari(img, segnaCambio) {
    const t = tenute.get(img.dataset.foto || '');
    if (!t || !t.storia || inCorso.has(img) || sessioni.has(img) || t.resa === statoDi(t.storia)) return;
    inCorso.add(img);
    try {
      const { storia } = t;
      const stato = M().corrente(storia);
      const src = await byteOriginali(t.originale);
      const f = await global.SN_FOTO_RITOCCO.carica(src);
      const pari = M().eOriginale(stato) && !global.SN_FOTO_RITOCCO.diceDove(f);
      const r = pari ? null : await global.SN_FOTO_USCITA.esporta({ bitmap: f.bitmap, stato, blob: f.blob, meta: f.meta, tipo: f.tipo });
      const voluto = pari ? src : await dataUrl(r.blob);
      if (!img.isConnected || sessioni.has(img)) return;
      img.src = voluto;
      mostrata(img, storia);
      segnaCambio();
    } catch (e) { console.warn('[Filo] foto del documento da rifare:', e); } finally { inCorso.delete(img); }
  }
  const dataUrl = (blob) => new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result || ''));
    r.onerror = () => no(new Error('foto non leggibile'));
    r.readAsDataURL(blob);
  });

  // opts: { docEl, docWrap, pannello, editor: { elementi, extra } (com'era il pannello dell'Editor), segnaCambio(),
  //         avviso(t, opzioni), nome() }
  function init(opts) {
    const FR = global.SN_FOTO_RITOCCO;
    const { docEl, docWrap, pannello } = opts;
    if (!FR || !docEl || !pannello || typeof pannello.cambiaApp !== 'function') return null;
    let scelta = null;
    let sess = null;
    let spinta = null;

    // Le proposte della foto scelta stanno sotto di lei: qui la casella in fondo è quella dell'Aiuto.
    const sotto = document.createElement('div');
    sotto.className = 'ed-foto-sotto';
    sotto.hidden = true;
    document.body.appendChild(sotto);
    const proposte = global.SN_FOTO_PROPOSTE ? global.SN_FOTO_PROPOSTE.crea({
      dove: sotto, casella: false, barra: { comanda: (m) => app.barra.comanda(m), situazione: () => app.barra.situazione() },
    }) : null;
    const app = global.SN_FOTO_APP.crea({ cercaDati: () => (proposte ? proposte.cercaDati() : null) });
    app.collega(pannello);

    // ── nell'ordine in cui sono avvenuti: Ctrl+Z toglie il ritocco se dopo di lui il testo non è cambiato ──
    const fatti = [];
    const rifatti = [];
    function impronta() {
      const out = [];
      const w = document.createTreeWalker(docEl, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (n.nodeType === 1 && n.classList.contains('ed-collapse-toggle') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
      });
      for (let n = w.nextNode(); n; n = w.nextNode()) out.push(n.nodeType === 3 ? n.nodeValue : `<${n.tagName}${n.tagName === 'IMG' ? '' : n.getAttribute('style') || ''}>`);
      return out.join('');
    }
    function passo(img, delta) {
      const da = delta < 0 ? fatti : rifatti;
      const a = delta < 0 ? rifatti : fatti;
      if (delta === 0) { fatti.push({ img, impronta: impronta() }); rifatti.length = 0; return; }
      for (let n = Math.abs(delta); n > 0; n--) {
        const i = da.map((x) => x.img).lastIndexOf(img);
        a.push(i >= 0 ? da.splice(i, 1)[0] : { img, impronta: impronta() });
      }
    }
    // Vero se il passo da togliere (o da rifare) era di una foto.
    function annulla(verso) {
      const lista = verso === 'indietro' ? fatti : rifatti;
      while (lista.length && !lista[lista.length - 1].img.isConnected) lista.pop();
      const ultimo = lista[lista.length - 1];
      // Un documento riaperto non ricorda l'ordine: con la foto in mano e niente di più recente, il passo è il suo.
      const suo = ultimo ? (ultimo.impronta === impronta() ? ultimo.img : null) : (!fatti.length && !rifatti.length && scelta && !scritto ? scelta : null);
      if (!suo) return false;
      if (scelta !== suo) scegli(suo);
      if (!sess) return false;
      return verso === 'indietro' ? sess.indietro() : sess.avanti();
    }
    let scritto = false;
    docEl.addEventListener('input', () => { scritto = true; });

    function lascia() {
      if (!scelta) return;
      const img = scelta;
      scelta = null;
      img.classList.remove('ed-foto-scelta');
      if (sess) sess.sospendi();
      sess = null;
      sotto.hidden = true;
      if (spinta) { document.documentElement.style.removeProperty('--ed-spinta-foto'); spinta = null; }
      pannello.cambiaApp('editor', opts.editor.elementi, opts.editor.extra);
    }

    function scegli(img) {
      if (scelta === img) return;
      if (scelta) lascia();
      scelta = img;
      img.classList.add('ed-foto-scelta');
      let s = sessioni.get(img);
      if (s && !s.chiusa()) s.riprendi();
      else {
        separa(img);
        let t = tenute.get(img.dataset.foto || '');
        if (!t) {
          t = { originale: img.getAttribute('src') || '', storia: null, resa: '' };
          img.dataset.foto = nuovoId();
          tenute.set(img.dataset.foto, t);
        }
        s = FR.sessione({
          src: byteOriginali(t.originale),
          storia: t.storia,
          nome: img.getAttribute('alt') || (opts.nome ? opts.nome() : ''),
          avviso: opts.avviso,
          bersaglio: () => img,
          finestra: () => { const r = docWrap.getBoundingClientRect(); return { x: r.left, y: r.top, w: docWrap.clientWidth, h: r.height }; },
          campo: () => docWrap,
          // Mentre si ritaglia o si gira la foto ha già la forma che avrà: il testo si sistema una volta sola.
          // Finita la modifica la misura torna quella del file.
          misura: (w, h) => {
            const ferma = !s || s.ferma();
            Object.assign(img.style, { width: ferma ? '' : `${Math.round(w)}px`, aspectRatio: ferma ? '' : `${w} / ${h}` });
            posaSotto();
          },
          mostra: () => {},
          conserva: (storia) => {
            conPassi(img, storia);
            opts.segnaCambio();
          },
          // Nel documento va la foto finita, coi suoi byte: un indirizzo provvisorio morirebbe con la pagina.
          uscita: async ({ blob, originale, storia }) => {
            const mia = tenute.get(img.dataset.foto || '') || t;
            const voluto = originale && !FR.diceDove(s.foto()) ? await byteOriginali(mia.originale) : await dataUrl(blob);
            if (!img.isConnected) return;
            conPassi(img, storia);
            mostrata(img, storia);
            if (img.getAttribute('src') !== voluto) {
              img.src = voluto;
              try { await img.decode(); } catch (_) {}
              opts.segnaCambio();
            }
          },
          passo: (delta) => passo(img, delta),
          tocca: () => false,
          scoperti: () => (proposte ? proposte.scoperti() : null),
          esci: () => { if (pannello.aperto() && !pannello.tiene()) pannello.chiudi(); else lascia(); return true; },
        });
        sessioni.set(img, s);
      }
      sess = s;
      // Il pannello bloccato teneva stretto il foglio: resta così, o la riga che si stava leggendo salterebbe.
      if (pannello.tiene() && pannello.aperto()) {
        spinta = getComputedStyle(document.documentElement).getPropertyValue('--pd-spinta') || '0px';
        document.documentElement.style.setProperty('--ed-spinta-foto', spinta);
      }
      pannello.cambiaApp(global.SN_FOTO_APP.APP, app.definizioni, { ...app.extra, avviso: opts.avviso });
      sotto.hidden = false;
      posaSotto();
    }

    function posaSotto() {
      if (!scelta) return;
      const r = scelta.getBoundingClientRect();
      const w = docWrap.getBoundingClientRect();
      // Finché la foto si vede le sue proposte stanno nello schermo, anche se il suo fondo è più in basso.
      const y = Math.min(r.bottom + 6, w.bottom - sotto.offsetHeight - 10);
      sotto.style.visibility = r.bottom < w.top || r.top > w.bottom - 40 ? 'hidden' : '';
      Object.assign(sotto.style, { left: `${Math.max(8, r.left)}px`, top: `${y}px`, maxWidth: `${Math.max(240, w.right - r.left - 70)}px` });
    }
    const rivedi = () => { if (sess) { sess.ridisegna(); posaSotto(); } };
    docWrap.addEventListener('scroll', rivedi, { passive: true });
    window.addEventListener('resize', rivedi);
    new ResizeObserver(rivedi).observe(docEl);
    new ResizeObserver(posaSotto).observe(sotto);

    docEl.addEventListener('click', (e) => {
      const img = e.target && e.target.closest ? e.target.closest('img') : null;
      if (img && docEl.contains(img)) scegli(img);
    });
    // «Modifica» dal tasto destro sulla foto: si sceglie, e la modifica resta nel documento.
    docEl.addEventListener('filo-ritocca', (e) => {
      const img = e.target;
      if (!img || img.tagName !== 'IMG' || !docEl.contains(img)) return;
      e.preventDefault();
      scegli(img);
    });
    // Un clic altrove nel foglio, o una battuta, lasciano la foto: gli strumenti tornano quelli del testo.
    document.addEventListener('mousedown', (e) => {
      if (!scelta || e.button !== 0) return;
      const t = e.target;
      if (t === scelta || !t || !t.closest) return;
      if (t.closest('.pd-pannello, .pd-linguetta, .gp-elenco, .fc-box, .fr-piano, .ed-foto-sotto, .sn-menu, .pd-menu, .sn-sidebar, .ed-toasts')) return;
      lascia();
    }, true);
    docEl.addEventListener('keydown', (e) => {
      if (!scelta || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || /^(Shift|Control|Alt|Meta|Escape)$/.test(e.key)) return;
      // Canc sulla foto scelta la toglie dal documento, come fa ogni programma: si annulla come il testo.
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const img = scelta;
        lascia();
        const r = document.createRange();
        r.selectNode(img);
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        return;
      }
      lascia();
    });
    document.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || (sess && sess.ritaglio())) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
      const l = String(e.key || '').toLowerCase();
      const verso = l === 'z' ? (e.shiftKey ? 'avanti' : 'indietro') : l === 'y' ? 'avanti' : '';
      if (!verso || !annulla(verso)) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    FR.annullaCon((verso) => !(sess && sess.ritaglio()) && annulla(verso));
    // La foto se ne va dal documento (cancellata, documento cambiato): niente strumenti per una foto che non c'è.
    new MutationObserver(() => {
      if (scelta && !scelta.isConnected) lascia();
      for (const img of docEl.querySelectorAll('img[data-foto]')) rimettiInPari(img, opts.segnaCambio);
    }).observe(docEl, { childList: true, subtree: true });
    if (opts.archivi) pulisciOriginali(opts.archivi);

    // Chiesta all'Aiuto: la foto scelta, o l'unica del documento.
    if (proposte) {
      global.SN_FOTO_PROPOSTE.daChat(() => {
        if (!scelta) {
          const foto = [...docEl.querySelectorAll('img')];
          if (foto.length !== 1) return foto.length ? 'quale' : null;
          scegli(foto[0]);
          foto[0].scrollIntoView({ block: 'nearest' });
        }
        return proposte;
      });
    }

    return { scegli, lascia, annulla, scelta: () => scelta, sessione: () => sess };
  }

  global.SN_EDITOR_FOTO = Object.freeze({ init, daSalvata, daSalvare });
})(typeof globalThis !== 'undefined' ? globalThis : this);
