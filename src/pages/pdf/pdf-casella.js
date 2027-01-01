// La riga in fondo al lettore PDF (#3490), casella e numero di pagina, e ciò che si fa col testo scelto: copiarlo pulito,
// trascinarlo con la sua pagina, mandarlo in chat. Le voci del tasto destro sul foglio stanno qui.

(function (global) {
  'use strict';

  const T = global.SN_TESTO_PDF;
  // Il testo della pagina davanti che accompagna una domanda: il documento intero lo legge Filo.
  const PAGINA_DAVANTI = 12000;
  const BRANO = 89000;
  const entro = (t, max) => (t.length <= max ? t : `${t.slice(0, max)}\n[Testo tagliato qui: è più lungo di ${max.toLocaleString('it-IT', { useGrouping: true })} caratteri. Il resto si legge nel documento.]`);
  const html = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // opts: { foglio, cerca, d, MSG, nome(), etichette(), soloFile(), numerazione(soloFile), avviso(t), strumenti() }
  function crea(opts) {
    const F = opts.foglio;
    const piede = document.getElementById('piede');
    const casella = document.getElementById('domanda');
    const numero = document.getElementById('numero');
    const scritto = document.getElementById('numeroScritto');
    const manda = (m) => chrome.runtime.sendMessage({ d: opts.d, ...m }).catch(() => null);
    const indirizzo = (p, t = '') => global.SN_DOC_PDF.indirizzo(opts.d, T.ancora(p, t));

    // ── le pagine come le chiama chi legge ──
    function detto(p) {
      const e = !opts.soloFile() && opts.etichette();
      return e && String(e[p - 1] || '').trim() ? String(e[p - 1]).trim() : String(p);
    }
    function scriviNumero() {
      const p = F.corrente();
      const n = detto(p);
      numero.textContent = n !== String(p) ? `${n} (file ${p})` : `${n} di ${F.quante()}`;
      numero.title = `Pagina ${p} di ${F.quante()}`;
      numero.setAttribute('aria-label', `${numero.title}: vai a un'altra pagina`);
    }
    function modifica(si) {
      numero.hidden = si;
      scritto.hidden = !si;
      if (si) { scritto.value = detto(F.corrente()); scritto.focus(); scritto.select(); }
    }
    numero.addEventListener('click', () => modifica(true));
    // Chi clicca due volte vuole scrivere un altro numero, non infilare cifre in quello che c'è.
    scritto.addEventListener('mousedown', (e) => { if (e.button === 0) { e.preventDefault(); scritto.select(); } });
    scritto.addEventListener('blur', () => modifica(false));
    scritto.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); modifica(false); F.vista.container.focus({ preventScroll: true }); }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const p = T.paginaDetta(scritto.value, F.quante(), opts.etichette(), opts.soloFile());
      if (!p) { opts.avviso(`Questo documento ha ${F.quante()} pagine: «${scritto.value.trim().slice(0, 20)}» non c'è.`); scritto.select(); return; }
      modifica(false);
      F.vaiA(p);
      F.vista.container.focus({ preventScroll: true });
    });
    numero.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const p = F.corrente();
      const voci = [];
      if (opts.etichette()) {
        voci.push(opts.soloFile() ? { label: 'Usa i numeri stampati sulle pagine', verbo: 'edit', onClick: () => opts.numerazione(false) }
          : { label: 'Usa i numeri del file, da 1 in poi', verbo: 'edit', onClick: () => opts.numerazione(true) });
      }
      apriMenu(e, [...voci, ...vociPagina(p)], numero);
    });
    numero.addEventListener('dragstart', (e) => trascina(e, paginaIntera(F.corrente())));

    // ── ciò che si porta fuori: sempre con la pagina, e la pagina riporta qui ──
    // Una promessa va bene: chi trascina una sezione non aspetta che il testo sia letto.
    function citazione(p, testo, chiave = '') {
      const dove = `p. ${detto(p)}`;
      const url = indirizzo(p, chiave || testo);
      return {
        titolo: `${opts.nome()}, ${dove}`, testo: `«${entro(testo, BRANO)}» ([${dove}](${url}))`, piano: `«${testo}» (${opts.nome()}, ${dove})`,
        html: `«${html(testo).replace(/\n/g, '<br>')}» (${html(opts.nome())}, <a href="${html(url)}">${html(dove)}</a>)`,
      };
    }
    function brano(titolo, p, leggi) {
      const dati = leggi().then((t) => ({ titolo, testo: `${entro(t, BRANO)}\n\n([p. ${detto(p)}](${indirizzo(p)}))` }));
      return { titolo, piano: titolo, html: `<a href="${html(indirizzo(p))}">${html(titolo)}</a>`, dati };
    }
    const pulito = async (p) => T.pulisciCopia((await F.capoversiDi(p)).normalize('NFKC'));
    const paginaIntera = (p) => brano(`${opts.nome()}, p. ${detto(p)}`, p, async () => (await pulito(p)) || 'Su questa pagina non c\'è testo: è un\'immagine.');
    // Il titolo di una sezione porta il testo che c'è fra lui e il titolo dopo.
    function daQuiAlPunto(v, fine) {
      if (!v.dove) return { titolo: v.testo, piano: v.testo, dati: Promise.resolve({ titolo: v.testo, testo: v.testo }) };
      return brano(v.testo, v.dove.p, async () => {
        const ultima = fine ? fine.dove.p : F.quante();
        const pezzi = [];
        for (let p = v.dove.p, lungo = 0; p <= ultima && lungo <= BRANO; p++) {
          const s = await F.capoversiDi(p);
          const inizio = p === v.dove.p ? posto(s, v) : 0;
          const taglio = fine && p === ultima ? posto(s, fine) : s.length;
          pezzi.push(s.slice(inizio, Math.max(inizio, taglio)));
          lungo += s.length;
        }
        return T.pulisciCopia(T.unisciPagine(pezzi).normalize('NFKC'));
      });
    }
    function posto(s, v) {
      if (v.dove.da !== undefined) return v.dove.da;
      const r = T.trova(T.normalizza(s), T.chiave(v.testo))[0];
      return r ? r.da : 0;
    }
    function trascina(e, cosa) {
      if (!e.dataTransfer || !cosa) return;
      e.dataTransfer.setData('text/plain', cosa.piano);
      if (cosa.html) e.dataTransfer.setData('text/html', cosa.html);
      global.SN_TRASCINO_INTERNO?.parte(e.dataTransfer, 'riferimento', cosa.dati || { titolo: cosa.titolo, testo: cosa.testo });
      e.dataTransfer.effectAllowed = 'copy';
    }
    async function inChat(cosa) {
      const rif = cosa.dati ? await cosa.dati : { titolo: cosa.titolo, testo: cosa.testo };
      const r = await manda({ type: opts.MSG.PDF_CHIEDI, riferimento: rif });
      if (r && r.ok === false) opts.avviso('La chat non si è aperta. Riprova.');
    }

    // ── il testo scelto ──
    // A schermo ci sono solo le pagine vicine: la selezione del documento sono i suoi due punti { n, i }, pagina e posto
    // nel suo testo, e quella che si vede li segue. Così arriva intera anche da pagine che non sono più disegnate.
    const carte = F.vista.viewer;
    let estremi = null;
    let capo = null;
    const prima = (a, b) => a.n < b.n || (a.n === b.n && a.i <= b.i);
    const inOrdine = () => (prima(estremi.a, estremi.f) ? { da: estremi.a, a: estremi.f } : { da: estremi.f, a: estremi.a });
    function puntoDi(nodo, offset) {
      const elemento = nodo && (nodo.nodeType === 3 ? nodo.parentElement : nodo);
      const pagina = elemento && elemento.closest('#carte .page');
      const n = pagina ? Number(pagina.dataset.pageNumber) : 0;
      if (!n || !F.disegnata(n)) return null;
      const i = nodo.nodeType === 3 ? F.indiceOra(n, nodo, offset) : -1;
      return { n, i: i >= 0 ? i : offset > 0 || elemento.closest('.endOfContent') ? Infinity : 0, vero: i >= 0 };
    }
    // Il documento intero, da qualunque strada arrivi «seleziona tutto»: comincia dalla prima parola disegnata e finisce
    // oltre le pagine.
    function eTutto(r) {
      if (document.body.classList.contains('pdf-seleziona') || r.comparePoint(carte, carte.childNodes.length) !== 0) return false;
      if (r.startContainer === carte && !r.startOffset) return true;
      if (carte.contains(r.endContainer)) return false;
      const primo = document.createTreeWalker(carte, NodeFilter.SHOW_TEXT, (x) => (x.data.trim() ? 1 : 3)).nextNode();
      return !primo || r.comparePoint(primo, 0) === 0;
    }
    function aggiornaEstremi() {
      const s = global.getSelection();
      if (!s || !s.rangeCount || s.isCollapsed) return;
      const r = s.getRangeAt(0);
      if (eTutto(r)) {
        estremi = { a: { n: 1, i: 0 }, f: { n: F.quante(), i: Infinity } };
        if (r.startContainer !== carte || r.endContainer !== carte) s.setBaseAndExtent(carte, 0, carte, carte.childNodes.length);
        return;
      }
      const lati = { a: puntoDi(s.anchorNode, s.anchorOffset), f: puntoDi(s.focusNode, s.focusOffset) };
      if (!estremi) { if (!lati.f || !(lati.a || capo)) return; estremi = { a: lati.a || capo, f: lati.f }; return; }
      // Una pagina uscita dallo schermo si porta via il punto preciso: vale l'ultimo saputo.
      for (const k of ['a', 'f']) if (lati[k] && (lati[k].vero || lati[k].n !== estremi[k].n)) estremi[k] = lati[k];
    }
    document.addEventListener('selectionchange', aggiornaEstremi);
    function dipingi() {
      const { da } = inOrdine();
      const lato = (q) => {
        const vero = F.nodoOra(q.n, q.i);
        const { div } = F.vista.getPageView(q.n - 1);
        return vero || [div, q === da ? 0 : div.childNodes.length];
      };
      global.getSelection().setBaseAndExtent(...lato(estremi.a), ...lato(estremi.f));
    }
    F.vista.container.addEventListener('mousedown', (e) => {
      if (e.button) return;
      const qui = F.puntoOra(e.clientX, e.clientY);
      if (e.shiftKey && (estremi || capo) && qui && qui.i >= 0) {
        // Da dove si era cliccato: il browser quel punto l'ha perso, col clic o con la pagina che non è più disegnata.
        e.preventDefault();
        estremi = { a: estremi ? estremi.a : capo, f: qui };
        dipingi();
        F.vista.container.focus({ preventScroll: true });
        return;
      }
      estremi = null;
      capo = qui && qui.i >= 0 ? qui : null;
      // In un testo giustificato ogni parola è un pezzo a sé: per il browser il triplo clic finirebbe lì.
      const riga = capo && e.detail === 3 && F.rigaOra(capo.n, capo.i);
      if (!riga) return;
      e.preventDefault();
      estremi = { a: { n: capo.n, i: riga[0] }, f: { n: capo.n, i: riga[1] } };
      dipingi();
      F.vista.container.focus({ preventScroll: true });
    }, true);
    F.bus.on('textlayerrendered', ({ pageNumber: n }) => {
      const s = global.getSelection();
      if (!estremi || !s.rangeCount || s.isCollapsed || document.body.classList.contains('pdf-seleziona')) return;
      if ((s.anchorNode !== carte || s.focusNode !== carte) && (n === estremi.a.n || n === estremi.f.n)) F.testoDi(n).then(() => { if (estremi && !global.getSelection().isCollapsed) dipingi(); }, () => {});
    });

    let ultima = { chiave: '', testo: '' };
    function daPuntoAPunto(da, a) {
      const pezzi = [];
      let manca = false;
      for (let n = da.n; n <= a.n; n++) {
        // Una pagina che non si riesce a leggere è vuota, non in attesa.
        const t = F.capoversiOra(n) ?? opts.cerca.testi[n - 1];
        if (t === undefined) manca = true;
        pezzi.push(t === undefined ? `[Pagina ${detto(n)}: il testo non è ancora stato letto]` : t.slice(n === da.n ? da.i : 0, n === a.n ? a.i : undefined));
      }
      const chiave = manca ? '' : `${da.n}:${da.i}:${a.n}:${a.i}`;
      if (!chiave || chiave !== ultima.chiave) ultima = { chiave, testo: T.pulisciCopia(T.unisciPagine(pezzi).normalize('NFKC')) };
      return ultima.testo ? { testo: ultima.testo, p: da.n, da, a, manca } : null;
    }
    // I due capi di una selezione tutta disegnata, sulle parole: il triplo clic finisce su un elemento, non in un testo.
    function capiDi(r) {
      const w = document.createTreeWalker(carte, NodeFilter.SHOW_TEXT, (x) => (r.intersectsNode(x) && x.parentElement.closest('.textLayer') ? 1 : 3));
      const primo = w.nextNode();
      let ultimo = primo;
      for (let x = primo; x; x = w.nextNode()) ultimo = x;
      const capo = (nodo, i) => { const n = Number(nodo.parentElement.closest('.page').dataset.pageNumber); return { n, i: F.indiceOra(n, nodo, i) }; };
      const capi = primo && [capo(primo, primo === r.startContainer ? r.startOffset : 0), capo(ultimo, ultimo === r.endContainer ? r.endOffset : ultimo.length)];
      return capi && capi.every((q) => q.i >= 0) ? capi : null;
    }
    function scelta() {
      // Ctrl+A e subito Ctrl+C: l'avviso della selezione cambiata arriva dopo la copia.
      aggiornaEstremi();
      const s = global.getSelection();
      if (!s || !s.rangeCount || s.isCollapsed) return null;
      const r = s.getRangeAt(0);
      if (!r.intersectsNode(carte)) return null;
      const nodo = r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer;
      const strato = nodo && nodo.closest && nodo.closest('.textLayer');
      if (estremi) {
        const { da, a } = inOrdine();
        let tutte = !!strato;
        for (let n = da.n; tutte && n <= a.n; n++) tutte = F.disegnata(n);
        if (!tutte) return daPuntoAPunto(da, a);
      }
      if (!strato) return null;
      const capi = capiDi(r);
      if (capi && capi.every((q) => F.capoversiOra(q.n) !== undefined)) return daPuntoAPunto(...capi);
      const testo = T.pulisciCopia(s.toString().normalize('NFKC'));
      return testo ? { testo, p: Number(strato.closest('.page').dataset.pageNumber) } : null;
    }
    // Un documento lungo appena aperto si sta ancora leggendo: chi può aspettare lo riceve intero.
    async function sceltaIntera() {
      const s = scelta();
      if (!s || !s.manca) return s;
      await opts.cerca.indicizza();
      return daPuntoAPunto(s.da, s.a);
    }
    // Il tasto destro di Filo, le sue spiegazioni e la lettura ad alta voce ricevono questo testo, non quello spezzato.
    global.SN_SELEZIONE_PAGINA = () => { const s = scelta(); return s ? s.testo : ''; };
    global.SN_SELEZIONE_PAGINA.intera = () => sceltaIntera().then((s) => (s ? s.testo : ''));
    document.addEventListener('copy', (e) => {
      const s = scelta();
      if (!s || !e.clipboardData) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (s.manca) sceltaIntera().then((x) => copiaTesto(x.testo));
      else e.clipboardData.setData('text/plain', s.testo);
    }, true);
    const citata = async () => { const s = await sceltaIntera(); const { titolo, testo } = citazione(s.p, s.testo); return { titolo, testo }; };
    F.vista.container.addEventListener('dragstart', (e) => {
      const s = scelta();
      if (s) trascina(e, { ...citazione(s.p, s.testo), dati: s.manca ? citata() : null });
    });

    // ── menu ──
    function apriMenu(e, voci, elemento = null) {
      global.SN_MENU_ICONS?.apriVoci({ x: e.clientX, y: e.clientY, voci, elemento });
    }
    const copiaTesto = (t, ricco) => {
      chrome.runtime.sendMessage({ type: opts.MSG.COPY_TEXT_TO_CLIPBOARD, text: t, ...(ricco ? { html: ricco } : {}) }).then((r) => opts.avviso(r && r.ok ? 'Copiato' : 'Non sono riuscito a copiare. Riprova.'), () => {});
    };
    const vociPagina = (p) => [
      { label: `Copia il testo di pagina ${detto(p)}`, onClick: async () => { const t = await pulito(p); if (t) copiaTesto(t); else opts.avviso('Su questa pagina non c\'è testo: è un\'immagine.'); } },
      { label: `Metti pagina ${detto(p)} in chat`, onClick: () => inChat(paginaIntera(p)) },
      { label: `Stampa solo la pagina ${detto(p)}`, onClick: () => opts.strumenti().stampa([p]) },
    ];
    const menuPagina = (e, p, nodo) => apriMenu(e, vociPagina(p), nodo);
    const menuPunto = (e, p, frase, nodo) => apriMenu(e, [
      { label: 'Copia la frase', onClick: () => { const c = citazione(p, frase); copiaTesto(c.piano, c.html); } },
      { label: 'Metti in chat', onClick: () => inChat(citazione(p, frase)) },
    ], nodo);

    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    global.SN_VOCI_PAGINA.push((target) => {
      if (!target.closest || !target.closest('#foglio') || target.closest('a[href]:not([href^="#"]), input, textarea, select')) return [];
      const voce = (label, onClick, verbo) => ({ type: 'item', label, onClick, ...(verbo ? { verbo } : {}) });
      const s = scelta();
      if (s) { const cosa = s.manca ? { dati: citata() } : citazione(s.p, s.testo); return [voce('Metti in chat', () => inChat(cosa))]; }
      const S = opts.strumenti();
      const voci = [
        voce('Cerca nel documento', () => S.cerca()), voce('Indice', S.indice), voce('Miniature', S.miniature), voce('Stampa', () => S.stampa()), voce('Salva una copia', S.copia),
        voce('Gira la vista', () => S.gira(1)), voce(F.due() ? 'Una pagina alla volta' : 'Due pagine affiancate', S.affianca, 'twoPages'),
      ];
      if (opts.locale()) voci.push(voce('Mostra nella cartella', () => manda({ type: opts.MSG.PDF_CARTELLA }).then((r) => { if (!r || !r.ok) opts.avviso('Il file non è più dove l\'avevi aperto.'); })));
      return voci;
    });

    // ── la casella ──
    // Lo chiede il main prima di chiudere Filo da solo (#4296).
    global.SN_MESSAGGIO_A_META = () => !!casella.value.trim();
    const chiave = `domanda-${opts.d}`;
    try { casella.value = sessionStorage.getItem(chiave) || ''; } catch (_) {}
    const cresci = () => { casella.style.height = 'auto'; casella.style.height = `${Math.min(140, casella.scrollHeight)}px`; piede.classList.toggle('pdf-scrive', !!casella.value.trim()); };
    casella.addEventListener('input', () => { cresci(); try { sessionStorage.setItem(chiave, casella.value); } catch (_) {} });
    // Ciò che si lascia qui resta selezionato, e la domanda scritta dopo lo cancellerebbe.
    casella.addEventListener('drop', () => setTimeout(() => {
      const fine = casella.selectionEnd;
      if (casella.selectionStart === fine) return;
      casella.setSelectionRange(fine, fine);
      if (!/^\s/.test(casella.value.slice(fine))) document.execCommand('insertText', false, ' ');
    }));
    casella.addEventListener('keydown', (e) => {
      if (e.key === 'Enter'&& !e.shiftKey && !e.isComposing) { e.preventDefault(); chiedi(); }
      if (e.key === 'Escape') { e.preventDefault(); casella.blur(); F.vista.container.focus({ preventScroll: true }); }
    });
    // Un clic nella casella non toglie la selezione: è di quella che spesso si chiede.
    let tenuta = null;
    casella.addEventListener('pointerdown', () => { tenuta = sceltaIntera(); });
    F.vista.container.addEventListener('pointerdown', () => { tenuta = null; document.body.classList.add('pdf-seleziona'); });
    for (const ev of ['pointerup', 'pointercancel', 'dragend']) global.addEventListener(ev, () => document.body.classList.remove('pdf-seleziona'), true);
    piede.addEventListener('submit', (e) => { e.preventDefault(); chiedi(); });
    let inInvio = false;
    async function chiedi() {
      const testo = casella.value.trim();
      if (!testo || inInvio) return;
      inInvio = true;
      const p = F.corrente();
      const s = (await sceltaIntera()) || (await tenuta);
      const davanti = entro(await pulito(p).catch(() => ''), PAGINA_DAVANTI);
      const righe = [`Ho davanti la pagina ${detto(p)}${detto(p) !== String(p) ? ` (la ${p} del file)` : ''} di ${F.quante()} di «${opts.nome()}».`];
      if (s) righe.push(`Ho selezionato, a pagina ${detto(s.p)}: «${entro(s.testo, PAGINA_DAVANTI)}»`);
      righe.push(davanti ? `Il testo di questa pagina:\n${davanti}` : 'Su questa pagina non c\'è testo: è un\'immagine.');
      righe.push(`([p. ${detto(p)}](${indirizzo(p)}))`);
      const r = await manda({ type: opts.MSG.PDF_CHIEDI, testo, riferimento: { titolo: `${opts.nome()}, p. ${detto(p)}`, testo: righe.join('\n\n') } });
      inInvio = false;
      if (!r || r.ok === false) { opts.avviso('La domanda non è partita: riprova con Invio.'); return; }
      casella.value = '';
      tenuta = null;
      try { sessionStorage.removeItem(chiave); } catch (_) {}
      cresci();
    }
    cresci();

    return { scriviNumero, detto, citazione, trascina, inChat, scelta, paginaIntera, daQuiAlPunto, menuPagina, menuPunto, apriMenu, copiaTesto, mostra: () => { piede.hidden = false; cresci(); scriviNumero(); } };
  }

  global.SN_PDF_CASELLA = { crea };
})(window);
