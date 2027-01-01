// La pagina di un documento Word o LibreOffice (#3494): lo carica, rimette ciò che l'utente ci aveva fatto e il punto in
// cui era, salva a ogni gesto. Gli strumenti stanno nei file accanto e parlano fra loro attraverso `D`.

(function () {
  'use strict';

  const MSG = window.SN_MSG.MSG;
  const id = new URLSearchParams(location.search).get('f') || '';
  const $ = (x) => document.getElementById(x);
  const tavolo = $('tavolo');
  const host = $('fogli');
  const statoEl = $('stato');
  const segna = $('segnapagina');
  const manda = (type, dati = {}) => { try { return Promise.resolve(chrome.runtime.sendMessage({ type, id, ...dati })).catch(() => null); } catch (_) { return Promise.resolve(null); } };
  const icona = (n, s = 16) => (window.SN_ICONS && window.SN_ICONS[n] ? window.SN_ICONS[n](s) : '');
  const LARGO = 'largo';

  const D = {
    id, MSG, manda, tavolo, host, icona, avviso, fumetto, viaFumetto, riquadro, vaiA, segui: [], pronto: false,
    haCampi: () => D.vuoti().length > 0,
    vuoti: () => D.campi.tutti().filter(({ P, c }) => c.vuoto && !D.campi.eFirma(P, c)),
    modificato: () => D.storia.cambiati().length > 0,
    fuori: () => (D.formato === 'odt' || /linux/i.test(navigator.platform) ? 'LibreOffice' : 'Word'),
  };
  window.__filoDocumento = D;

  // ── avvisi e riquadri ─────────────────────────────────────────────────────
  function avviso(testo, { azione = null, fa = null, durata } = {}) {
    const t = window.SN_POPUP && window.SN_POPUP.showToast(testo, { duration: durata || (azione ? 9000 : undefined) });
    if (!t || !azione) return t;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sn-msg-rimedio';
    b.textContent = azione;
    b.addEventListener('click', (e) => { e.stopPropagation(); t.close(); fa(); });
    t.el.append(b);
    return t;
  }
  let fumettoEl = null;
  function fumetto(r, contenuto, { fermo = false } = {}) {
    viaFumetto();
    const f = document.createElement('div');
    f.className = 'dc-fumetto';
    f.append(contenuto);
    f._fermo = fermo;
    f._nato = performance.now();
    document.body.append(f);
    const b = f.getBoundingClientRect();
    f.style.left = `${Math.max(8, Math.min(r.left, innerWidth - b.width - 60))}px`;
    f.style.top = `${r.bottom + 8 + b.height > innerHeight - 90 && r.top > b.height + 16 ? r.top - b.height - 8 : r.bottom + 8}px`;
    fumettoEl = f;
    return f;
  }
  function viaFumetto() { if (fumettoEl) { fumettoEl.remove(); fumettoEl = null; } }

  // Un riquadro sopra la pagina: Esc e il clic sul velo lo chiudono, e il cursore torna dov'era.
  function riquadro(contenuto, { nome = '', suChiusura = null, classe = '' } = {}) {
    const prima = D.scrittura && D.scrittura.selezione();
    const velo = document.createElement('div');
    velo.className = `dc-velo ${classe}`;
    contenuto.setAttribute('role', 'dialog');
    contenuto.setAttribute('aria-label', nome);
    contenuto.tabIndex = -1;
    velo.append(contenuto);
    document.body.append(velo);
    contenuto.focus();
    const chiudi = () => {
      if (!velo.isConnected) return;
      velo.remove();
      document.removeEventListener('keydown', suTasto, true);
      if (suChiusura) suChiusura();
      if (prima) D.scrittura.metti(prima.A, prima.B, { scorri: false }); else tavolo.focus({ preventScroll: true });
    };
    const suTasto = (e) => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); chiudi(); } };
    document.addEventListener('keydown', suTasto, true);
    velo.addEventListener('mousedown', (e) => { if (e.target === velo) chiudi(); });
    return { chiudi, velo };
  }

  // ── aprire ────────────────────────────────────────────────────────────────
  const FRASI = {
    ignoto: 'Filo non ha più questo documento nel suo elenco. Riaprilo dal file.',
    assente: 'Il file non c\'è più: forse è stato spostato o cancellato.',
    permessi: 'Il computer non lascia leggere questo file a Filo.',
    occupato: 'Il file è bloccato da un altro programma. Chiudilo lì e riprova.',
    grande: 'Il documento è troppo grande per aprirlo qui.',
    password: 'Il documento è protetto da una password, e Filo non sa ancora aprirlo. Col programma del computer puoi scriverla.',
    zip: 'Il file è rovinato, o non è un documento Word o LibreOffice.',
  };
  function errore(motivo, nome) {
    if (nome) document.title = nome;
    host.replaceChildren();
    const p = document.createElement('p');
    p.textContent = FRASI[motivo] || 'Non riesco ad aprire questo documento.';
    const fila = document.createElement('div');
    fila.className = 'dc-riq-fila';
    const tasto = (t, fa, pieno) => { const b = document.createElement('button'); b.type = 'button'; b.className = `dc-tasto${pieno ? ' pieno' : ''}`; b.textContent = t; b.addEventListener('click', fa); fila.append(b); };
    const conProgramma = !['ignoto', 'assente'].includes(motivo);
    if (conProgramma) tasto('Apri col programma del computer', async () => { const r = await manda(MSG.DOCUMENTO_APRI_FUORI); if (r && (r.frase || r.detto)) avviso(r.frase || r.detto); }, motivo === 'password' || motivo === 'grande');
    tasto('Riprova', () => location.reload());
    statoEl.replaceChildren(p, fila);
    statoEl.hidden = false;
  }

  async function leggiDocumento(bytes) {
    const zip = await window.SN_DOC_ZIP.apri(bytes);
    // Il formato lo dice il contenuto: un .docx rinominato in .odt si apre lo stesso.
    const odt = zip.voci.has('content.xml');
    D.formato = odt ? 'odt' : 'docx';
    D.zip = zip;
    return odt ? window.SN_DOC_ODT_MODIFICA.collega(await window.SN_DOC_ODT.apri(zip)) : window.SN_DOC_DOCX_MODIFICA.collega(await window.SN_DOC_DOCX.apri(zip));
  }

  async function avvia() {
    const attesa = setTimeout(() => { const r = document.createElement('div'); r.className = 'dc-rotella'; statoEl.replaceChildren(r); statoEl.hidden = false; }, 250);
    try {
      const r = await manda(MSG.DOCUMENTO_LEGGI);
      if (!r || !r.ok) { errore((r && r.motivo) || 'altro', r && r.nome); return; }
      Object.assign(D, { nome: r.nome, da: r.da, percorso: r.percorso, hash: r.hash });
      document.title = r.nome;
      const doc = await leggiDocumento(new Uint8Array(r.bytes));
      D.doc = doc;
      host.style.cssText += doc.cssBase();
      const s = r.stato || {};
      D.stato = { nonCampi: new Set(s.nonCampi || []), saputi: new Set(s.saputi || []), perse: s.perse || [], zoom: s.zoom || null, scritti: !!s.scritti };
      D.foglio = window.SN_DOC_FOGLIO.crea({
        doc, host, suPagina,
        campiDi: (P) => D.campi.campiDi(P), toccato: (P) => D.storia.cambiato(D.storia.gruppoDi(P)),
      });
      D.storia = window.SN_DOC_STORIA.crea({ doc, foglio: D.foglio, suCambio: (ns) => cambiato(ns) });
      D.campi = window.SN_DOC_CAMPI.crea({ doc, foglio: D.foglio, storia: D.storia, stato: D.stato });
      for (const [nome, b] of Object.entries(s.risorse || {})) doc.aggiungiRisorsa(nome, Uint8Array.fromBase64 ? Uint8Array.fromBase64(b) : Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
      const stesso = !s.hash || s.hash === r.hash;
      const esito = D.storia.riprendi(s, stesso);
      if (esito.rimesse) doc.rileggi();
      D.stato.perse.push(...esito.perse);
      D.scrittura = window.SN_DOC_SCRITTURA.crea({ doc, foglio: D.foglio, storia: D.storia, campi: D.campi, host, tavolo, pronto: () => D.pronto, su: { campo: (P, c) => D.scelte.apri(P, c), rifiuto: (P, c, muto) => D.scelte.rifiuta(P, c, muto), soloLetto } });
      D.scrittura.suTocco = (c) => { D.stato.scritti = true; if (D.stato.saputi.delete(c)) aggiorna(); };
      puntoVoluto = s.punto || null;
      host.contentEditable = 'true';
      host.setAttribute('data-si-conserva', '');
      window.addEventListener('resize', ridimensiona);
      zoom();
      const disegno = D.finito = D.foglio.disegna();
      tavolo.focus({ preventScroll: true });
      strumenti();
      window.SN_DOC_FILO.collega(D);
      await disegno;
      D.pronto = true;
      zoom();
      vaiAlPunto();
      D.scrittura.arrivate();
      if (!stesso) { salva(); D.salvaOra(); }
      if (r.sparito) avviso('Il file non è più dov\'era. Questa è la copia che Filo ha tenuto con le tue modifiche.', { durata: 9000 });
      else if (!stesso) raccontaCambio(esito);
      else if (D.stato.perse.length) raccontaPerse();
      D.segui.forEach((f) => f([]));
    } catch (e) {
      if (!(e && e.motivo)) console.warn('[Filo] documento', e);
      errore((e && e.motivo) || 'altro', D.nome);
    } finally { clearTimeout(attesa); if (D.doc) statoEl.hidden = true; }
  }

  // Ciò che si scrive dove Filo legge soltanto non sparisce in silenzio: si dice dove si cambia, e si apre lì.
  let fermoDetto = null;
  function soloLetto(el) {
    if (fermoDetto && fermoDetto.el.isConnected) return;
    const cosa = el.matches('.dc-testata, .dc-piede') ? ['La testata e il piè di pagina qui si leggono', 'si cambiano'] : el.matches('.dc-note') ? ['Le note qui si leggono', 'si cambiano'] : el.matches('tr') ? null : ['Questo riquadro qui si legge', 'si cambia'];
    fermoDetto = cosa
      ? avviso(`${cosa[0]} soltanto: ${cosa[1]} in ${D.fuori()}.`, { azione: `Apri in ${D.fuori()}`, fa: () => D.uscita.apriFuori() })
      : avviso('Questa riga è l\'intestazione della tabella, ripetuta: si cambia dove la tabella comincia.');
  }

  // ── il file cambiato fuori ────────────────────────────────────────────────
  const quante = (n, una, tante) => (n === 1 ? una : tante.replace('#', n));
  function raccontaCambio({ rimesse, perse }) {
    const t = `Il file è cambiato fuori da Filo.${rimesse ? ` ${quante(rimesse, 'Ho rimesso la tua modifica', 'Ho rimesso le tue # modifiche')}.` : ''}`;
    if (perse.length) raccontaPerse(t); else avviso(t);
  }
  function raccontaPerse(prima = '') {
    const n = D.stato.perse.length;
    avviso(`${prima ? `${prima} ` : ''}${quante(n, 'Una modifica non trova più il suo posto', '# modifiche non trovano più il loro posto')}.`, { azione: 'Vedi', durata: 20000, fa: mostraPerse });
  }
  function mostraPerse() {
    const r = document.createElement('div');
    r.className = 'dc-riq dc-perse';
    for (const p of D.stato.perse) {
      const d = document.createElement('div');
      const a = document.createElement('p');
      a.className = 'dc-perse-prima';
      a.textContent = p.prima || '—';
      const b = document.createElement('p');
      b.textContent = p.dopo || '—';
      d.append(a, b);
      r.append(d);
    }
    const fila = document.createElement('div');
    fila.className = 'dc-riq-fila';
    const v = document.createElement('button');
    v.type = 'button'; v.className = 'dc-tasto'; v.textContent = 'Non mi servono più';
    const c = document.createElement('button');
    c.type = 'button'; c.className = 'dc-tasto pieno'; c.textContent = 'Tienile';
    fila.append(v, c);
    r.append(fila);
    const q = riquadro(r, { nome: 'Modifiche senza posto' });
    v.addEventListener('click', () => { D.stato.perse = []; salva(); q.chiudi(); });
    c.addEventListener('click', q.chiudi);
  }

  // ── conservare ────────────────────────────────────────────────────────────
  let daSalvare = 0;
  let soloPunto = true;
  let avvisato = false;
  const inBase64 = (u) => { if (u.toBase64) return u.toBase64(); let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); };
  function ciòCheResta() {
    const risorse = {};
    for (const [n, r] of D.doc.risorse) risorse[n] = inBase64(r.dati);
    return {
      hash: D.hash, modificato: D.modificato() || D.stato.perse.length > 0, ...D.storia.salva(), risorse, punto: puntoOra() || puntoVoluto, zoom: D.stato.zoom,
      nonCampi: [...D.stato.nonCampi], saputi: [...D.stato.saputi], perse: D.stato.perse, scritti: D.stato.scritti,
    };
  }
  // Chiudere la scheda non dà eventi alla pagina: finché c'è da salvare il main aspetta, e avvisa con TAB_IN_VISTA.
  let inVolo = 0;
  let detto = false;
  let costo = 0;
  function sospeso() {
    const ora = !!daSalvare || inVolo > 0;
    if (ora === detto) return;
    detto = ora;
    manda(MSG.CASELLE_IN_SOSPESO, { inSospeso: ora });
  }
  async function salvaOra() {
    clearTimeout(daSalvare);
    daSalvare = 0;
    if (!D.doc || !D.storia) return;
    const solo = soloPunto;
    soloPunto = true;
    inVolo += 1;
    const da = performance.now();
    const stato = ciòCheResta();
    costo = performance.now() - da;
    const r = await manda(MSG.DOCUMENTO_SALVA, { stato, soloPunto: solo });
    inVolo -= 1;
    if ((r && r.ok) || solo) { if (r && r.ok) avvisato = false; sospeso(); return; }
    soloPunto = false;
    if (!avvisato) avviso(r && r.motivo === 'spazio' ? 'Il disco è pieno: le ultime modifiche non sono salvate. Fai un po\' di spazio.' : 'Non riesco a salvare le ultime modifiche. Riprovo fra poco.', { durata: 9000 });
    avvisato = true;
    daSalvare = setTimeout(salvaOra, 5000);
    sospeso();
  }
  // Il tempo parte dalla prima modifica, non dall'ultima: chi scrive senza fermarsi viene salvato lo stesso.
  function salva({ punto = false } = {}) {
    if (daSalvare && (punto || !soloPunto)) return;
    if (!punto) soloPunto = false;
    clearTimeout(daSalvare);
    daSalvare = setTimeout(salvaOra, soloPunto ? 900 : Math.max(350, costo * 20));
    sospeso();
  }
  D.salva = salva;
  D.salvaOra = salvaOra;
  async function vista(si) {
    if (!si) { if (daSalvare) salvaOra(); return; }
    if (!D.pronto) return;
    const r = await manda(MSG.DOCUMENTO_IMPRONTA);
    if (r && r.ok && r.hash !== D.hash) { await salvaOra(); location.reload(); }
  }
  addEventListener('pagehide', () => vista(false));
  document.addEventListener('visibilitychange', () => vista(document.visibilityState !== 'hidden'));
  addEventListener('focus', () => vista(true));
  try {
    chrome.runtime.onMessage.addListener((m) => {
      if (m && m.type === MSG.TAB_IN_VISTA) vista(!!m.inVista);
      if (m && m.type === MSG.DOCUMENTO_CAMBIATO && m.id === id && !daSalvare) location.reload();
    });
  } catch (_) {}

  let inRitardo = 0;
  function cambiato() {
    salva();
    clearTimeout(inRitardo);
    inRitardo = setTimeout(() => D.segui.forEach((f) => f()), 250);
  }
  // Ciò che cambia senza toccare il testo: un campo che non è un campo, un valore che adesso è dell'utente.
  function aggiorna(P = null) { if (P) D.foglio.ridisegna(P); salva(); D.segui.forEach((f) => f()); }
  D.aggiorna = aggiorna;
  let dettoSalvato = null;
  async function giaSalvato() {
    await salvaOra();
    if (daSalvare) return;
    if (dettoSalvato) dettoSalvato.close();
    dettoSalvato = avviso(D.modificato() ? 'Già salvato in Filo. Il file di partenza resta com\'era.' : 'Non hai cambiato niente.', { azione: 'Salva una copia', fa: () => D.uscita.apri(), durata: 5000 });
  }

  // ── il punto in cui si era ────────────────────────────────────────────────
  let puntoVoluto = null;
  const inVista = () => { const t = tavolo.getBoundingClientRect().top; return D.foglio.pagine.find((g) => g.getBoundingClientRect().bottom > t + 6) || null; };
  function puntoOra() {
    if (!D.pronto) return null;
    const t = tavolo.getBoundingClientRect().top;
    const g = inVista();
    for (const e of g ? g.querySelectorAll('.dc-corpo .dc-p') : []) {
      const r = e.getBoundingClientRect();
      const P = r.bottom > t && D.foglio.pDi(e);
      const n = P ? D.storia.gruppoDi(P) : -1;
      if (n >= 0) return { n, dy: Math.round((t - r.top) / scala()) };
    }
    return null;
  }
  // Mentre si disegna il punto può non esserci ancora: chi scorre nel frattempo ha già scelto dove stare.
  function vaiAlPunto() {
    const P = puntoVoluto && D.storia.paragrafi(puntoVoluto.n < D.storia.quanti() ? puntoVoluto.n : 0)[0];
    const e = P && D.foglio.elDi(P);
    if (!e) return;
    tavolo.scrollTop += e.getBoundingClientRect().top - tavolo.getBoundingClientRect().top + puntoVoluto.dy * scala();
    puntoVoluto = null;
  }
  for (const ev of ['wheel', 'keydown', 'pointerdown']) tavolo.addEventListener(ev, () => { puntoVoluto = null; }, { passive: true });

  function vaiA(P, a = 0, { cursore = true, lampo = false } = {}) {
    const e = D.foglio.elDi(P);
    if (!e) return;
    const r = D.scrittura.rettangolo({ P, a }) || e.getBoundingClientRect();
    const t = tavolo.getBoundingClientRect();
    if (r.top < t.top + 60 || r.bottom > t.bottom - 170) tavolo.scrollTop += r.top - t.top - t.height * 0.3;
    if (cursore) D.scrittura.metti({ P, a }, null, { scorri: false });
    if (lampo) { e.classList.remove('dc-lampo'); void e.offsetWidth; e.classList.add('dc-lampo'); setTimeout(() => e.classList.remove('dc-lampo'), 1900); }
  }

  function suPagina(_n, finito) { if (!finito) zoom(); vaiAlPunto(); statoEl.hidden = true; }

  // ── grandezza ─────────────────────────────────────────────────────────────
  const scala = () => D.foglio.scala();
  function zoom() {
    const w = (D.doc.sezioni[0] && D.doc.sezioni[0].w * 4 / 3) || 794;
    const largo = (tavolo.clientWidth - 44) / w;
    const z = D.stato.zoom === LARGO ? largo : D.stato.zoom || Math.min(1.25, largo);
    const v = Math.max(0.3, Math.min(4, z));
    if (Number(host.style.getPropertyValue('--dc-zoom')) !== v) host.style.setProperty('--dc-zoom', String(v));
    const g = D.foglio.pagine[0];
    if (g) D.foglio.scala(g.getBoundingClientRect().width / (g._sez.w * 4 / 3));
  }
  function conPunto(fa) { const p = puntoOra(); fa(); puntoVoluto = p; vaiAlPunto(); }
  let giroZoom = 0;
  function ridimensiona() { cancelAnimationFrame(giroZoom); giroZoom = requestAnimationFrame(() => { if (D.pronto) conPunto(zoom); }); }
  function mettiZoom(z) { conPunto(() => { D.stato.zoom = z; zoom(); }); salva({ punto: true }); }

  // ── scorrere: la pagina accanto alla barra ────────────────────────────────
  let spegni = 0;
  tavolo.addEventListener('scroll', () => {
    // Arrivare a un campo con Tab scorre il foglio e apre il suo riquadro già al posto giusto: quello scorrere non lo chiude.
    if (fumettoEl && performance.now() - fumettoEl._nato > 120) viaFumetto();
    if (!D.pronto) return;
    salva({ punto: true });
    const pagine = D.foglio.pagine;
    if (pagine.length < 2) return;
    const meta = tavolo.getBoundingClientRect().top + tavolo.clientHeight / 2;
    const g = pagine.find((x) => x.getBoundingClientRect().bottom > meta) || pagine[pagine.length - 1];
    segna.textContent = `pagina ${g._numero}${D.foglio.stimate() ? ' circa' : ''}`;
    segna.style.top = `${10 + (tavolo.clientHeight - 60) * tavolo.scrollTop / Math.max(1, tavolo.scrollHeight - tavolo.clientHeight)}px`;
    segna.classList.add('vista');
    clearTimeout(spegni);
    spegni = setTimeout(() => segna.classList.remove('vista'), 1100);
  }, { passive: true });

  // ── tasti che valgono in tutta la pagina ──────────────────────────────────
  // Anche col fuoco su uno strumento o su una proposta Ctrl+Z annulla la modifica: non riporta alla pagina di prima.
  document.documentElement.dataset.filoCtrlZ = 'pagina';
  document.addEventListener('keydown', (e) => {
    // Valgono appena c'è un foglio su cui scrivere, non quando le pagine sono arrivate tutte.
    if (!D.uscita || e.isComposing || document.querySelector('.dc-velo')) return;
    const altrove = e.target.closest && e.target.closest('input, textarea, .sn-sidebar');
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    const k = e.key.toLowerCase();
    if (ctrl && !altrove && (k === 'z' || k === 'y')) { e.preventDefault(); if (k === 'y' || e.shiftKey) D.scrittura.ripeti(); else D.scrittura.annulla(); return; }
    if (ctrl && k === 'f' && !e.shiftKey) { e.preventDefault(); D.cerca.apri(); return; }
    if (ctrl && k === 'p' && !e.shiftKey) { e.preventDefault(); stampa(); return; }
    // Non c'è niente da salvare a mano, ma chi lo fa per abitudine lo deve sapere, e forse cerca il file da mandare.
    if (ctrl && k === 's') { e.preventDefault(); if (e.shiftKey) D.uscita.apri(); else giaSalvato(); return; }
    if (e.key === 'Escape') {
      if (fumettoEl) { e.preventDefault(); viaFumetto(); return; }
      if (document.documentElement.classList.contains('dc-posa')) { e.preventDefault(); D.firma.smetti(); return; }
      if (document.activeElement === host) { getSelection().removeAllRanges(); tavolo.focus({ preventScroll: true }); }
    }
  });

  // ── ciò che si clicca sul foglio ──────────────────────────────────────────
  host.addEventListener('click', (e) => {
    const t = e.target.closest ? e.target : e.target.parentElement;
    const nota = t.closest('.dc-nota');
    if (nota) { fumetto(nota.getBoundingClientRect(), D.foglio.testoNota(nota.dataset.nota), { fermo: true }); e.stopPropagation(); return; }
    const detto = t.closest('[data-commenti]');
    if (detto && !fumettoEl) leggiCommento(detto);
    const link = t.closest('.dc-link');
    if (link) { e.preventDefault(); if (e.ctrlKey || e.metaKey) segui(link); }
    const img = t.closest('.dc-img');
    if (img && !img.classList.contains('dc-firma')) ingrandisci(img.cloneNode(), img.alt || 'Immagine');
  });
  const leggiCommento = (el, fermo = true) => fumetto(el.getBoundingClientRect(), D.foglio.testoCommenti(el.dataset.commenti.split('\n')), { fermo });
  host.addEventListener('beforeinput', () => viaFumetto());
  function segui(a) {
    if (a.href) { manda(MSG.OPEN_URL, { url: a.href }); return; }
    const q = [...host.querySelectorAll('.dc-ancora')].find((x) => x.dataset.nome === a.dataset.ancora);
    const P = q && D.foglio.pDi(q);
    if (P) { D.cerca.partenza(); vaiA(P, 0, { cursore: false, lampo: true }); }
  }
  function ingrandisci(nodo, nome) {
    const r = document.createElement('div');
    r.className = 'dc-grande';
    nodo.removeAttribute('style');
    r.append(nodo);
    const q = riquadro(r, { nome });
    if (nodo.nodeName === 'IMG') r.addEventListener('click', q.chiudi);
  }
  document.addEventListener('mousedown', (e) => { if (fumettoEl && !fumettoEl.contains(e.target)) viaFumetto(); }, true);

  // Passando su una nota il suo testo, sul segno nel margine com'era prima.
  let sopra = null;
  let timer = 0;
  host.addEventListener('mousemove', (e) => {
    if (e.buttons || (fumettoEl && fumettoEl._fermo)) return;
    const t = e.target.closest ? e.target : null;
    const nota = t && t.closest('.dc-nota');
    const cella = t && !nota && t.closest('.dc-pagina');
    const tocco = cella && [...(t.closest('.dc-corpo') || cella).querySelectorAll('.dc-toccato')].find((p) => { const r = p.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom && e.clientX < r.left && e.clientX > r.left - 26 * scala(); });
    const detto = t && !nota && !tocco && t.closest('[data-commenti]');
    const ora = nota || tocco || detto || null;
    if (ora === sopra) return;
    sopra = ora;
    clearTimeout(timer);
    viaFumetto();
    if (!ora) return;
    timer = setTimeout(() => {
      if (nota) { fumetto(nota.getBoundingClientRect(), D.foglio.testoNota(nota.dataset.nota)); return; }
      if (detto) { leggiCommento(detto, false); return; }
      const d = document.createElement('div');
      d.textContent = D.storia.originale(D.storia.gruppoDi(D.foglio.pDi(tocco))).testo.trim() || 'Qui non c\'era niente';
      const r = tocco.getBoundingClientRect();
      fumetto({ left: r.left, top: r.top, bottom: r.bottom }, d);
    }, 220);
  });

  // ── tasto destro ──────────────────────────────────────────────────────────
  const corto = (t, n = 60) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  function voci(target) {
    const t = target && (target.nodeType === 1 ? target : target.parentElement);
    if (!D.uscita || !t || !host.contains(t)) return [];
    const out = [];
    const v = (icon, label, onClick, elemento) => out.push({ type: 'item', icon: icona(icon), icona: icon, label, onClick, elemento });
    const cella = t.closest('td');
    const P = D.foglio.pDi(t) || (cella && cella.querySelectorAll('.dc-p').length === 1 ? D.foglio.pDi(cella.querySelector('.dc-p')) : null);
    const firma = t.closest('.dc-firma');
    if (firma && P) {
      v('zoom', 'Più grande', () => D.firma.scala(firma, 1.2), firma);
      v('shrink', 'Più piccola', () => D.firma.scala(firma, 1 / 1.2), firma);
      v('close', 'Togli la firma', () => D.firma.togli(firma), firma);
      return out;
    }
    const s = D.scrittura.selezione();
    const nodo = t.closest('.dc-campo');
    const campi = P ? D.campi.campiDi(P) : [];
    const c = nodo ? campi.find((x) => x.id === nodo._campo.id) : campi.find((x) => x.tipo === 'cella');
    if (c) {
      const el = nodo || D.foglio.elDi(P);
      if (D.pronto && window.SN_DOC_FILO.attivo()) v('question', 'Cosa devo scrivere qui?', () => window.SN_DOC_FILO.chiedi(`Cosa devo scrivere nel campo «${corto(D.campi.etichetta(P, c), 90) || 'che ho appena toccato'}» di questo documento?`), el);
      if (!c.vuoto) v('eraser', 'Svuota', () => D.scrittura.riempi([{ P, c, valore: '' }]), el);
      v('blocked', 'Non è un campo', () => { D.stato.nonCampi.add(c.id); aggiorna(P); avviso('Lo tratto come testo.', { azione: 'Annulla', fa: () => { D.stato.nonCampi.delete(c.id); aggiorna(P); } }); }, el);
    }
    if (s && !s.vuota) {
      v('bold', D.scrittura.haFormato('b') ? 'Togli il grassetto' : 'Grassetto', () => D.scrittura.formato('b'));
      v('italic', D.scrittura.haFormato('i') ? 'Togli il corsivo' : 'Corsivo', () => D.scrittura.formato('i'));
      v('underline', D.scrittura.haFormato('u') ? 'Togli la sottolineatura' : 'Sottolineato', () => D.scrittura.formato('u'));
    }
    const ns = !P ? [] : s && !s.vuota ? [...new Set(D.scrittura.fra(s.A.P, s.B.P).map(D.storia.gruppoDi))] : [D.storia.gruppoDi(P)];
    const miei = ns.filter((n) => n >= 0 && D.storia.cambiato(n));
    if (miei.length) {
      const prima = miei.length === 1 ? corto(D.storia.originale(miei[0]).testo) : '';
      v('undo', `Com'era prima${prima ? `: «${prima}»` : ''}`, () => { const l = D.storia.imposta(Object.fromEntries(miei.map((n) => [n, D.storia.originale(n).xml]))); if (l[0]) D.scrittura.metti({ P: l[0], a: 0 }); }, P && D.foglio.elDi(P));
    }
    const detto = t.closest('[data-commenti]');
    if (detto) v('discuss', 'Leggi il commento', () => leggiCommento(detto), detto);
    const tab = t.closest('.dc-tabella');
    if (tab && (!s || s.vuota)) {
      v('copy', 'Copia la tabella', () => copiaTabella(tab), tab);
      v('expand', 'Ingrandisci la tabella', () => ingrandisci(tab.cloneNode(true), 'Tabella'), tab);
    }
    if (t.closest('[data-apri-fuori]')) v('openTab', `Apri in ${D.fuori()}`, () => D.uscita.apriFuori());
    const link = t.closest('.dc-link');
    if (link) v('openTab', link.href ? 'Apri il link' : 'Vai al punto', () => segui(link), link);
    return out;
  }
  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  window.SN_VOCI_PAGINA.push(voci);
  async function copiaTabella(t) {
    const c = t.cloneNode(true);
    c.querySelectorAll('[class]').forEach((n) => n.removeAttribute('class'));
    const testo = [...t.rows].map((r) => [...r.cells].map((x) => x.innerText.trim().replace(/\s+/g, ' ')).join('\t')).join('\n');
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([c.outerHTML], { type: 'text/html' }), 'text/plain': new Blob([testo], { type: 'text/plain' }) })]);
      avviso('Tabella copiata.');
    } catch (_) { avviso('Non sono riuscito a copiare la tabella.'); }
  }

  // ── gli strumenti ─────────────────────────────────────────────────────────
  D.stampa = () => stampa();
  D.originale = () => originale();
  D.ingrandisci = () => { mettiZoom(D.stato.zoom === LARGO ? null : LARGO); D.colonna.aggiorna(); };
  async function stampa() {
    await D.finito;
    const r = await manda(MSG.DOCUMENTO_STAMPA);
    if (!r || (!r.ok && !r.annullata)) avviso('La stampa non è partita. Controlla che la stampante sia accesa e riprova.');
  }
  async function originale() {
    await D.finito;
    const ns = D.storia.cambiati();
    if (!ns.length) { avviso('Il documento è già com\'era.'); return; }
    D.storia.imposta(Object.fromEntries(ns.map((n) => [n, D.storia.originale(n).xml])));
    avviso('Tolte tutte le tue modifiche.', { azione: 'Annulla', fa: () => D.scrittura.annulla() });
  }
  function strumenti() {
    // La misura della pagina la usano la stampa e il PDF: senza, uscirebbero sul formato della stampante.
    const s = D.doc.sezioni[0];
    const st = document.createElement('style');
    st.textContent = `@page { size: ${s.w}pt ${s.h}pt; margin: 0 }`;
    document.head.append(st);
    D.cerca = window.SN_DOC_CERCA.crea(D);
    D.firma = window.SN_DOC_FIRMA.crea(D);
    D.scelte = window.SN_DOC_SCELTE.crea(D);
    D.uscita = window.SN_DOC_MANDA.crea(D);
    const z = (nome, v) => ({ label: nome, icona: D.stato.zoom === v ? 'check' : 'zoomPagina', onClick: () => mettiZoom(v) });
    const clic = (fa) => () => { fa(); D.colonna.aggiorna(); };
    D.colonna = window.SN_COLONNA_STRUMENTI.crea({
      app: 'documento', colonna: document.getElementById('colonna'), fianco: document.getElementById('fianco'),
      strumenti: {
        manda: { icona: 'share', clic: clic(() => D.uscita.apri()), destro: () => D.uscita.voci() },
        cerca: { icona: 'search', clic: clic(() => D.cerca.alterna()), acceso: () => D.cerca.aperta(), destro: () => D.cerca.voci() },
        firma: { icona: 'firma', clic: clic(() => D.firma.usa()), acceso: () => document.documentElement.classList.contains('dc-posa'), destro: () => D.firma.voci() },
        ingrandisci: { icona: 'zoomPagina', clic: clic(() => mettiZoom(D.stato.zoom === LARGO ? null : LARGO)), acceso: () => D.stato.zoom === LARGO, destro: () => [z('A tutta larghezza', LARGO), z('Automatico', null), z('75%', 0.75), z('100%', 1), z('150%', 1.5), z('200%', 2)] },
        stampa: { icona: 'stampa', clic: clic(stampa) },
        originale: { icona: 'history', clic: clic(originale) },
      },
    });
  }

  // ── tema ──────────────────────────────────────────────────────────────────
  async function tema() {
    try {
      const s = await window.SN_STORAGE.getSettings();
      if (window.SN_TASTI.usaScorciatoieFilo) window.SN_TASTI.usaScorciatoieFilo(s.scorciatoie);
      let t = s.theme || 'system';
      window.SN_PAGE_THEME = t;
      if (t === 'system') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      document.documentElement.dataset.snTheme = t;
    } catch (_) {}
  }
  try { chrome.runtime.onMessage.addListener((m) => { if (m && m.type === MSG.SETTINGS_UPDATED) tema(); }); } catch (_) {}
  tema();
  avvia();
})();
