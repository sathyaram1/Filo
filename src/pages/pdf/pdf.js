// Il lettore PDF di Filo (#3490): apre il documento del suo indirizzo, dice cosa manca quando non può, ricorda dove si è
// arrivati. Le parti: pdf-foglio, pdf-cerca, pdf-rimandi, pdf-colonna, pdf-stampa, pdf-casella.
// Regole: patterns/un-pdf-e-una-pagina-di-filo-con-l-indirizzo-del-documento.md

(async function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const T = window.SN_TESTO_PDF;
  const $ = (id) => document.getElementById(id);
  const d = new URLSearchParams(location.search).get('d') || '';
  const foglio = $('foglio');
  const stato = $('stato');
  const avviso = (t, come) => window.SN_POPUP?.showToast?.(t, come);
  const chiedi = (type, m = {}) => chrome.runtime.sendMessage({ type, d, ...m }).catch(() => null);

  let info = null;
  let F = null;
  let cerca = null;
  let casella = null;
  let colonna = null;
  let stampa = null;
  let etichette = null;
  let soloFile = false;
  const letto = Promise.withResolvers();

  // Quello che Filo legge di questa pagina per la chat: il testo di ogni pagina, in ordine.
  window.SN_PDF = {
    // Quello che si copia, si condivide e si salva per dopo.
    indirizzo: '',
    // Se c'è un campo scritto: lo chiede il main prima di chiudere Filo da solo (#4296).
    compilato: () => !!F && !!F.doc && F.doc.annotationStorage.size > 0,
    async testo() {
      await letto.promise;
      return (await cerca.indicizza()).map((t) => String(t || '').normalize('NFKC'));
    },
    // Gli strumenti chiesti a parole (SN_DOC_PDF.COMANDI): chi li chiede li vuole accesi, non commutati.
    async strumento(cosa, { pagina = '', testo = '', verso = 'destra' } = {}) {
      if (!primaVista) return { ok: false, motivo: 'chiuso' };
      const p = pagina ? T.paginaDetta(pagina, F.quante(), etichette, soloFile) : 0;
      if (pagina && !p) return { ok: false, motivo: 'pagina', pagine: F.quante() };
      if (cosa === 'stampa') stampa.stampa(p ? [p] : null);
      else if (cosa === 'copia') return { ok: await stampa.copia() };
      else if (cosa === 'gira') colonna.gira(verso === 'sinistra' ? -1 : 1);
      else if (cosa === 'due_pagine' || cosa === 'una_pagina') { if (F.due() !== (cosa === 'due_pagine')) colonna.affianca(); }
      else if (cosa === 'miniature' || cosa === 'indice') { if (colonna.pannello.elencoAperto() !== cosa) colonna.elenco(cosa); }
      else if (cosa === 'cerca') {
        if (!T.chiave(testo)) return { ok: false, motivo: 'testo' };
        colonna.cerca(testo);
        return { ok: true, trovati: await cerca.quanti() };
      } else return { ok: false, motivo: 'cosa' };
      return { ok: true };
    },
  };

  // ── quando il documento non c'è, o non ancora ──
  function mostraStato(...pezzi) {
    const s = document.createElement('div');
    s.className = 'pdf-stato-dentro';
    s.append(...pezzi.filter(Boolean));
    stato.replaceChildren(s);
    stato.hidden = false;
  }
  function frase(t, spiega = null) {
    const p = document.createElement('p');
    p.append(spiega && window.SN_SPIEGAZIONI ? window.SN_SPIEGAZIONI.testoCon(document, t, spiega) : t);
    return p;
  }
  function bottone(t, fa) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pdf-bottone';
    b.textContent = t;
    b.addEventListener('click', fa);
    return b;
  }
  function errore(t, spiega) {
    letto.resolve();
    // Riprovare non fa tornare un documento che solo il sito sa rifare.
    if (t === ERRORI.perso) { mostraStato(frase(t, spiega)); return; }
    mostraStato(frase(t, spiega), bottone('Riprova', () => (info && !info.locale ? chiedi(MSG.PDF_RIPROVA) : location.reload())));
  }
  const ERRORI = {
    ignoto: 'Non trovo più questo documento: riaprilo da dove l\'avevi preso.',
    assente: 'Il file non è più dove l\'avevi aperto: è stato spostato, rinominato o cancellato.',
    perso: 'Questo documento l\'aveva preparato il sito, e Filo non ne ha più la copia: riaprilo dal sito.',
    illeggibile: 'Il computer non lascia leggere questo file: può essere aperto da un altro programma, o protetto.',
    fallito: 'Il documento non è sceso fino in fondo: la connessione si è interrotta.',
    rovinato: 'Questo file è rovinato, o non è davvero un PDF.',
  };

  let barra = null;
  function scende(r) {
    if (!barra) {
      barra = { p: document.createElement('progress'), t: document.createElement('span') };
      barra.t.className = 'pdf-ricevuti';
      mostraStato(frase(`Scarico «${info.nome}»`), barra.p, barra.t);
    }
    const kilo = (r.totale || r.ricevuti) < 1048576;
    const unita = kilo ? 'kB' : 'MB';
    const mega = (b) => (b / (kilo ? 1024 : 1048576)).toLocaleString('it-IT', { maximumFractionDigits: kilo ? 0 : 1, useGrouping: true });
    if (r.totale) { barra.p.max = r.totale; barra.p.value = r.ricevuti; } else barra.p.removeAttribute('value');
    barra.t.textContent = r.totale ? `${mega(r.ricevuti)} ${unita} di ${mega(r.totale)}` : r.ricevuti ? `${mega(r.ricevuti)} ${unita}` : '';
  }

  // La password si chiede qui finché non è giusta: chi l'ha sbagliata la corregge, non ricomincia.
  function password(usa, sbagliata) {
    const f = document.createElement('form');
    f.className = 'pdf-password';
    const i = document.createElement('input');
    i.type = 'password';
    i.autocomplete = 'off';
    i.setAttribute('aria-label', 'Password del documento');
    const b = document.createElement('button');
    b.className = 'pdf-bottone';
    b.textContent = 'Apri';
    f.append(i, b);
    f.addEventListener('submit', (e) => { e.preventDefault(); if (i.value) { b.disabled = true; usa(i.value); } });
    mostraStato(frase(sbagliata ? 'La password non è giusta. Controlla maiuscole e minuscole.' : `«${info.nome}» si apre con una password.`), f);
    i.focus();
  }

  // ── il punto da ricordare ──
  let quando = 0;
  let ricordata = '';
  function ricorda(subito = false) {
    clearTimeout(quando);
    const fai = () => {
      if (!F || !info || !info.impronta) return;
      const v = { ...F.vista_(), file: soloFile };
      const k = JSON.stringify(v);
      if (k === ricordata) return;
      ricordata = k;
      chiedi(MSG.PDF_RICORDA, { impronta: info.impronta, vista: v });
    };
    if (subito) fai(); else quando = setTimeout(fai, 600);
  }

  // Un punto dell'indirizzo: la pagina e, se c'è, la frase da ritrovare. Una frase che non è lì si cerca nel resto.
  async function vaiAlPunto(a, { salto = true } = {}) {
    if (!a) return;
    const cosa = T.chiave(a.t);
    const p = Math.max(1, Math.min(F.quante(), a.p || 1));
    if (a.nome && !cosa && await F.vaiAlNome(a.nome, { salto })) return;
    if (!cosa) { F.vaiA(p, null, null, { salto }); return; }
    const in_ = async (n) => { const t = (await F.testoDi(n)).testo; return T.trova(T.normalizza(t), cosa)[0] || null; };
    let n = p;
    let r = await in_(p);
    if (!r) {
      const testi = await cerca.indicizza();
      const ordine = testi.map((_, i) => i + 1).sort((x, y) => Math.abs(x - p) - Math.abs(y - p));
      for (const k of ordine) { const q = T.trova(cerca.normali[k - 1], cosa)[0]; if (q) { n = k; r = q; break; } }
    }
    const dove = await F.vaiA(r ? n : p, r ? r.da : null, r ? r.a : null, { salto });
    F.segna('pdf-arrivo', [dove]);
    // La frase l'ha scritta un modello: se il documento non ce l'ha, chi la controlla deve saperlo.
    if (!r) {
      const frase = `«${a.t.length > 90 ? `${a.t.slice(0, 90).trim()}…` : a.t}»`;
      avviso(cerca.normali[p - 1] && cerca.normali[p - 1].testo ? `Nel documento non trovo ${frase}` : `Questa pagina è un'immagine: non trovo ${frase}, controllala a occhio.`, { duration: 9000 });
    }
  }

  let aperto = false;
  let primaVista = false;
  async function apri() {
    if (aperto) return;
    aperto = true;
    info = (await chiedi(MSG.PDF_APRI)) || { ok: false, motivo: 'illeggibile' };
    if (info.nome) document.title = info.nome;
    window.SN_PDF.indirizzo = info.url || '';
    if (!info.ok) { errore(ERRORI[info.motivo] || ERRORI.illeggibile); return; }
    if (info.stato === 'scende') { aperto = false; scende(info); return; }
    if (info.stato === 'fallito') { errore(ERRORI.fallito); return; }

    const pezzi = await window.SN_PDF_FOGLIO.carica();
    const compito = pezzi.lib.getDocument({
      url: `filo://pdf/documento/${d}?k=${info.chiave}`, length: info.byte, rangeChunkSize: 262144, disableStream: true, disableAutoFetch: info.byte > 100e6,
      cMapUrl: 'filo://pdf/motore/cmaps/', cMapPacked: true, standardFontDataUrl: 'filo://pdf/motore/standard_fonts/', iccUrl: 'filo://pdf/motore/iccs/', wasmUrl: 'filo://pdf/motore/wasm/',
      useWorkerFetch: true, enableXfa: false, isEvalSupported: false,
      // «Vedi allegato B»: un collegamento a un documento accanto parte da dove sta questo.
      docBaseUrl: info.locale ? null : info.url,
    });
    compito.onPassword = (usa, perche) => password(usa, perche === pezzi.lib.PasswordResponses.INCORRECT_PASSWORD);
    let doc = null;
    try { doc = await compito.promise; } catch (e) {
      console.warn('[Filo] PDF non aperto:', e);
      errore(e && e.name === 'InvalidPDFException' ? ERRORI.rovinato : ERRORI.illeggibile);
      return;
    }
    const v = info.vista || {};
    const prima = T.leggiAncora(location.hash);
    soloFile = v.file === true;
    F = window.SN_PDF_FOGLIO.crea(pezzi, {
      foglio, carte: $('carte'),
      suPosto() { if (!primaVista) return; casella.scriviNumero(); colonna.suPagina(); ricorda(); },
      suStrato() {},
      suScarica: (dati, nome) => stampa.scarica(dati, nome),
      suVicino: info.locale && ((percorso) => chiedi(MSG.PDF_VICINO, { percorso })),
    });
    stampa = window.SN_PDF_STAMPA.crea({ foglio: F, d, MSG, nome: () => info.nome, avviso });
    const lista = { numero: (p) => casella.detto(p), citazione: (...a) => casella.citazione(...a), trascina: (...a) => casella.trascina(...a), menuPunto: (...a) => casella.menuPunto(...a) };
    cerca = window.SN_PDF_CERCA.crea({ foglio: F, ...lista });
    // Lo stesso documento a un altro punto, in una scheda sua: dai rimandi, dai collegamenti interni e dall'indice.
    const apriAParte = (dove, sfondo = false) => chiedi(MSG.PDF_A_PARTE, { dove, sfondo }).then((r) => { if (!r || !r.ok) avviso('La scheda non si è aperta: riprova.'); });
    const rimandi = window.SN_PDF_RIMANDI.crea({ foglio: F, cerca, etichette: () => etichette, numero: lista.numero, apriMenu: (...a) => casella.apriMenu(...a), apriAParte });
    casella = window.SN_PDF_CASELLA.crea({
      foglio: F, cerca, d, MSG, avviso, nome: () => info.nome, locale: () => info.locale, etichette: () => etichette, soloFile: () => soloFile,
      numerazione(si) { soloFile = si; casella.scriviNumero(); ricorda(); },
      strumenti: () => ({ cerca: colonna.cerca, indice: () => colonna.elenco('indice'), miniature: () => colonna.elenco('miniature'), stampa: stampa.stampa, copia: stampa.copia, gira: colonna.gira, affianca: colonna.affianca }),
    });
    colonna = window.SN_PDF_COLONNA.crea({
      foglio: F, cerca, rimandi, apriAParte, ...lista, stampa: stampa.stampa, copia: stampa.copia, scarica: stampa.scarica, selezione: () => { const s = casella.scelta(); return s && s.testo.length < 120 && !s.testo.includes('\n') ? s.testo : ''; },
      paginaIntera: casella.paginaIntera, daQuiAlPunto: casella.daQuiAlPunto, menuPagina: casella.menuPagina, apriMenu: casella.apriMenu, copiaTesto: casella.copiaTesto, inChat: casella.inChat,
      cambiata() { ricorda(); colonna.rigira(); },
    });

    F.apri(doc, prima ? { ...v, p: 0 } : v);
    await F.pronta;
    stato.hidden = true;
    primaVista = true;
    const ancora = T.leggiAncora(location.hash);
    etichette = T.etichetteUtili(await doc.getPageLabels().catch(() => null));
    casella.mostra();
    foglio.focus({ preventScroll: true });
    letto.resolve();
    if (ancora) vaiAlPunto(ancora, { salto: false });
    // La prima pagina prima di tutto: il resto del testo si legge quando è già a schermo.
    F.bus.on('pagerendered', () => { performance.mark('pdf-prima-pagina'); setTimeout(() => cerca.indicizza(), 150); }, { once: true });
    const meta = await doc.getMetadata().catch(() => null);
    if (!meta || !meta.info) return;
    if (meta.info.IsXFAPresent && !meta.info.IsAcroFormPresent) moduloVecchio();
    const r = meta.info.Title ? await chiedi(MSG.PDF_TITOLO, { titolo: meta.info.Title }) : null;
    if (r && r.nome) document.title = info.nome = r.nome;
  }

  // Un modulo che cambia mentre si scrive lo sa fare solo il programma che l'ha inventato.
  function moduloVecchio() {
    const b = document.createElement('div');
    b.className = 'pdf-lavoro';
    b.setAttribute('role', 'status');
    b.append('Questo modulo è di un vecchio tipo, che qui non si può compilare.');
    if (info.locale) b.append(bottone('Aprilo col programma del computer', () => { chiedi(MSG.PDF_PROGRAMMA).then((r) => { if (r && r.ok) b.remove(); else avviso('Sul computer non c\'è un programma che lo apre.'); }); }));
    b.append(bottone('Chiudi', () => b.remove()));
    document.body.append(b);
  }

  chrome.runtime.onMessage.addListener((m) => {
    if (!m || m.type !== MSG.PDF_AVVISO || m.d !== d) return;
    // Il documento non è ancora aperto: il punto chiesto adesso prende il posto di quello dell'indirizzo.
    if (m.tipo === 'vai' && !primaVista) history.replaceState(null, '', String(m.dove || '').replace(/^(?!#)/, '#'));
    else if (m.tipo === 'vai') vaiAlPunto(T.leggiAncora(m.dove));
    else if (m.tipo === 'stato' && !F) {
      if (m.stato === 'scende') { if (info) scende(m); } else if (m.stato === 'fallito') { aperto = true; errore(ERRORI.fallito); } else apri();
    }
  });
  window.addEventListener('hashchange', () => { if (primaVista) vaiAlPunto(T.leggiAncora(location.hash), { salto: false }); });
  window.addEventListener('pagehide', () => ricorda(true));

  document.addEventListener('keydown', (e) => {
    if (!F || e.defaultPrevented) return;
    const c = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (c && !e.altKey && !e.shiftKey && k === 'f') { e.preventDefault(); colonna.cerca(); }
    else if (c && !e.altKey && !e.shiftKey && k === 'p') { e.preventDefault(); stampa.stampa(); }
    else if (e.key === 'Escape' && colonna.pannello.elencoAperto() === 'cerca') {
      e.preventDefault();
      cerca.chiudi({ torna: true });
      colonna.pannello.chiudiElenco();
      foglio.focus({ preventScroll: true });
    } else if (e.key === 'Escape') F.segna('pdf-arrivo', []);
  });

  apri();
})();
