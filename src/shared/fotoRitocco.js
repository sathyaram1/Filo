// Il ritocco di una foto aperta (#2347): la sessione (sorgente, storia, anteprima, ritaglio sopra la foto, copia e
// salvataggio) e gli strumenti dell'app `foto` del pannello di destra. Le mosse sono dati in src/shared/fotoModifiche.js.
// Chi apre una foto dà dove mostrarla; l'originale non si tocca mai.

(function (global) {
  'use strict';

  const F = () => global.SN_FOTO_MODIFICHE;
  // L'anteprima non serve più fitta dello schermo; la copia esce sempre alla misura vera.
  const TETTO_ANTEPRIMA = 2400;

  const svg = (inner, n = 16) => (global.SN_ICONS_UTIL && global.SN_ICONS_UTIL.wrap ? global.SN_ICONS_UTIL.wrap(inner, { size: n }) : '');
  const daLibreria = (nome, n = 16) => (global.SN_ICONS && global.SN_ICONS[nome] ? global.SN_ICONS[nome](n) : '');
  const DISEGNI = {
    ruotaSx: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    ruotaDx: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
    specchiaH: '<path d="m3 7 5 5-5 5V7"/><path d="m21 7-5 5 5 5V7"/><path d="M12 3v2M12 9v2M12 15v2M12 21v-1"/>',
    specchiaV: '<path d="m7 3 5 5 5-5H7"/><path d="m7 21 5-5 5 5H7"/><path d="M3 12h2M9 12h2M15 12h2M21 12h-1"/>',
    ritaglia: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
    luce: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    colore: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  };
  function icona(nome, n = 16) {
    if (DISEGNI[nome]) return svg(DISEGNI[nome], n);
    return daLibreria({ filtri: 'filter', modifiche: 'undo', esporta: 'download', indietro: 'undo', avanti: 'redo', ripristina: 'retry', copia: 'copy' }[nome] || nome, n);
  }

  // Ogni pagina ha il suo avviso (opts.avviso); senza, il riquadro comune delle pagine di Filo.
  let avvisoPagina = null;
  const avviso = (t) => {
    try {
      if (avvisoPagina) avvisoPagina(t);
      else if (global.SN_POPUP && global.SN_POPUP.showToast) global.SN_POPUP.showToast(t);
    } catch (_) {}
  };

  // ── chi ascolta: gli strumenti del pannello restano gli stessi nodi, la sessione cambia sotto di loro ──
  let attiva = null;
  const ascoltatori = new Set();
  function annuncia() { for (const f of ascoltatori) { try { f(attiva); } catch (_) {} } }
  function ascolta(f) { ascoltatori.add(f); return () => ascoltatori.delete(f); }

  // Una foto del web incollata nell'Editor non si legge dalla pagina (il sito non lo permette): i byte li scarica il main.
  // La pagina legge da sé solo le copie locali (data:, blob:, filo:); il web passa dal main.
  async function byteDi(src) {
    if (/^(data|blob|filo):/i.test(src)) {
      const r = await fetch(src);
      if (!r.ok) throw new Error('foto non leggibile');
      return r.blob();
    }
    const MSG = global.SN_MSG && global.SN_MSG.MSG;
    if (!/^https?:/i.test(src) || !MSG || !MSG.IMAGE_BYTES) throw new Error('foto non leggibile');
    const r = await chrome.runtime.sendMessage({ type: MSG.IMAGE_BYTES, url: src });
    if (!r || !r.ok || !r.dataUrl) throw new Error('foto non leggibile');
    return (await fetch(r.dataUrl)).blob();
  }
  // Un SVG non diventa una bitmap da solo: passa da un <img>, che il canvas disegna allo stesso modo.
  async function daImmagine(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const im = new Image();
      im.src = url;
      await im.decode();
      return { width: im.naturalWidth || 300, height: im.naturalHeight || 150, im };
    } finally { setTimeout(() => URL.revokeObjectURL(url), 60000); }
  }
  async function caricaBitmap(src) {
    const blob = await byteDi(src);
    if (!/^image\//i.test(blob.type || '') && blob.type) throw new Error('non è una foto');
    let bitmap = null;
    try { bitmap = await createImageBitmap(blob); } catch (_) {
      const d = await daImmagine(blob);
      bitmap = d.im;
      bitmap.width = d.width;
      bitmap.height = d.height;
    }
    return { bitmap, tipo: blob.type || 'image/png' };
  }

  // La foto girata, specchiata, regolata e (se chiesto) ritagliata, su un canvas. `maxLato` la rimpicciolisce.
  function rendi(bitmap, s, { maxLato = 0, senzaRitaglio = false } = {}) {
    const M = F();
    const p = M.normalizza(s);
    const o = M.misureOrientate(bitmap.width, bitmap.height, p);
    const scala = maxLato ? Math.min(1, maxLato / Math.max(o.w, o.h)) : 1;
    const ow = Math.max(1, Math.round(o.w * scala));
    const oh = Math.max(1, Math.round(o.h * scala));
    const tela = document.createElement('canvas');
    tela.width = ow; tela.height = oh;
    const ctx = tela.getContext('2d');
    const posa = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.translate(ow / 2, oh / 2);
      ctx.scale(p.specchioH ? -1 : 1, p.specchioV ? -1 : 1);
      ctx.rotate((p.rot * Math.PI) / 180);
      const dw = bitmap.width * scala;
      const dh = bitmap.height * scala;
      ctx.drawImage(bitmap, -dw / 2, -dh / 2, dw, dh);
    };
    ctx.filter = M.filtroCanvas(p);
    posa();
    ctx.filter = 'none';
    const vel = M.velaturaCalore(p);
    if (vel) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = vel.colore;
      ctx.fillRect(0, 0, ow, oh);
      // La velatura non colora il trasparente: la forma resta quella della foto.
      ctx.globalCompositeOperation = 'destination-in';
      posa();
      ctx.globalCompositeOperation = 'source-over';
    }
    if (senzaRitaglio || !p.ritaglio) return tela;
    const r = p.ritaglio;
    const x = Math.round(r.x * ow);
    const y = Math.round(r.y * oh);
    const w = Math.max(1, Math.min(ow - x, Math.round(r.w * ow)));
    const h = Math.max(1, Math.min(oh - y, Math.round(r.h * oh)));
    const fuori = document.createElement('canvas');
    fuori.width = w; fuori.height = h;
    fuori.getContext('2d').drawImage(tela, x, y, w, h, 0, 0, w, h);
    return fuori;
  }

  const comeBlob = (tela, tipo) => new Promise((ok, no) => tela.toBlob((b) => (b ? ok(b) : no(new Error('foto non creata'))), tipo, 0.92));
  const comeDataUrl = (blob) => new Promise((ok, no) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result || ''));
    fr.onerror = () => no(fr.error);
    fr.readAsDataURL(blob);
  });

  // opts: { src, nome?, mostra(url, { ritaglio }) → la pagina mette l'anteprima dove si vede la foto,
  //         bersaglio() → l'elemento che mostra la foto (il ritaglio gli si posa sopra),
  //         salvaQui?(dataUrl, { originale }) → la foto modificata torna al suo posto (l'Editor), a ogni passo finito }
  function sessione(opts) {
    const M = F();
    let storia = M.storia(M.iniziale());
    let prova = null;
    let bitmap = null;
    let tipo = 'image/png';
    let chiusa = false;
    let urlAnteprima = '';
    let rendering = 0;
    let ritaglio = null;
    let overlay = null;
    let salvaTimer = null;
    const nome = String(opts.nome || '');
    if (typeof opts.avviso === 'function') avvisoPagina = opts.avviso;

    const stato = () => prova || M.corrente(storia);

    function mostra() {
      if (chiusa || !bitmap || rendering) return;
      rendering = requestAnimationFrame(async () => {
        rendering = 0;
        if (chiusa) return;
        // Senza modifiche si vede la foto vera, non una sua copia ridisegnata: '' vuol dire «rimetti l'originale».
        if (!ritaglio && M.eOriginale(stato())) {
          try { opts.mostra && opts.mostra('', { ritaglio: false }); } catch (_) {}
          return;
        }
        const lato = Math.min(TETTO_ANTEPRIMA, Math.round(Math.max(window.innerWidth, window.innerHeight) * (window.devicePixelRatio || 1)));
        const tela = rendi(bitmap, stato(), { maxLato: lato, senzaRitaglio: !!ritaglio });
        let blob = null;
        try { blob = await comeBlob(tela, 'image/png'); } catch (_) { return; }
        if (chiusa) return;
        const prima = urlAnteprima;
        urlAnteprima = URL.createObjectURL(blob);
        try { opts.mostra && opts.mostra(urlAnteprima, { ritaglio: !!ritaglio }); } catch (_) {}
        if (prima) setTimeout(() => URL.revokeObjectURL(prima), 2000);
        if (ritaglio) requestAnimationFrame(posaOverlay);
      });
    }

    // L'Editor tiene la foto modificata nel documento: si riscrive a gesto finito, non a ogni tacca di un cursore.
    function salvaAlPosto() {
      if (!opts.salvaQui || chiusa) return;
      clearTimeout(salvaTimer);
      salvaTimer = setTimeout(async () => {
        if (chiusa && !opts.salvaQui) return;
        try {
          const blob = await esporta();
          opts.salvaQui(await comeDataUrl(blob), { originale: M.eOriginale(M.corrente(storia)) });
        } catch (_) {}
      }, 120);
    }

    function cambiato({ salva = true } = {}) {
      mostra();
      if (salva) salvaAlPosto();
      if (attiva === api) annuncia();
    }

    function metti(s) {
      prova = null;
      const prima = storia;
      storia = M.aggiungi(storia, s);
      cambiato({ salva: storia !== prima });
    }
    function provaStato(s) { prova = M.normalizza(s); cambiato({ salva: false }); }
    function indietro() { prova = null; if (!M.puoIndietro(storia)) return; storia = M.indietro(storia); cambiato(); }
    function avanti() { prova = null; if (!M.puoAvanti(storia)) return; storia = M.avanti(storia); cambiato(); }
    function ripristina() { if (ritaglio) annullaRitaglio(); metti(M.iniziale()); }

    async function esporta() {
      if (!bitmap) throw new Error('foto non pronta');
      const t = M.tipoUscita(tipo);
      return comeBlob(rendi(bitmap, M.corrente(storia)), t);
    }

    async function copia() {
      try {
        const png = await comeBlob(rendi(bitmap, M.corrente(storia)), 'image/png');
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
        avviso('Foto copiata');
        return true;
      } catch (_) {
        avviso('Non sono riuscito a copiare la foto: riprova');
        return false;
      }
    }

    async function salvaCopia() {
      try {
        const blob = await esporta();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = M.nomeCopia(nome, blob.type);
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        return a.download;
      } catch (_) {
        avviso('Non sono riuscito a salvare la copia: riprova');
        return '';
      }
    }

    // ── il ritaglio: la foto intera girata, e sopra un riquadro con le maniglie ──
    function aspetto() {
      const o = M.misureOrientate(bitmap ? bitmap.width : 1, bitmap ? bitmap.height : 1, stato());
      return o.w / o.h;
    }
    function avviaRitaglio() {
      if (ritaglio || !bitmap) return;
      ritaglio = { r: stato().ritaglio || { x: 0, y: 0, w: 1, h: 1 }, prop: 'libera' };
      creaOverlay();
      cambiato({ salva: false });
    }
    function proporzione(id) {
      if (!ritaglio) avviaRitaglio();
      if (!ritaglio) return;
      const p = M.PROPORZIONI.find((x) => x.id === id) || M.PROPORZIONI[0];
      ritaglio.prop = p.id;
      if (p.r) ritaglio.r = M.conProporzione(ritaglio.r, p.r, aspetto(), 'centro');
      posaOverlay();
      if (attiva === api) annuncia();
    }
    function confermaRitaglio() {
      if (!ritaglio) return;
      const r = ritaglio.r;
      togliOverlay();
      ritaglio = null;
      metti(M.ritaglia(M.corrente(storia), r));
    }
    function annullaRitaglio() {
      if (!ritaglio) return;
      togliOverlay();
      ritaglio = null;
      cambiato({ salva: false });
    }
    function togliRitaglio() { if (ritaglio) annullaRitaglio(); metti(M.ritaglia(M.corrente(storia), null)); }

    function creaOverlay() {
      overlay = document.createElement('div');
      overlay.className = 'fr-ritaglio';
      overlay.innerHTML = '<div class="fr-riquadro" data-maniglia="sposta">'
        + ['n', 's', 'e', 'o', 'ne', 'no', 'se', 'so'].map((m) => `<span class="fr-maniglia fr-m-${m}" data-maniglia="${m}"></span>`).join('')
        + '</div>';
      overlay.addEventListener('pointerdown', inizia);
      overlay.addEventListener('dblclick', (e) => { e.preventDefault(); confermaRitaglio(); });
      document.body.appendChild(overlay);
      document.addEventListener('keydown', tastiRitaglio, true);
      window.addEventListener('resize', posaOverlay);
      posaOverlay();
    }
    function togliOverlay() {
      document.removeEventListener('keydown', tastiRitaglio, true);
      window.removeEventListener('resize', posaOverlay);
      if (overlay) overlay.remove();
      overlay = null;
    }
    function tastiRitaglio(e) {
      if (!ritaglio) return;
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); confermaRitaglio(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); annullaRitaglio(); }
    }
    function posaOverlay() {
      if (!overlay || !ritaglio) return;
      const b = opts.bersaglio && opts.bersaglio();
      const box = b ? b.getBoundingClientRect() : null;
      if (!box || !box.width) { overlay.hidden = true; return; }
      overlay.hidden = false;
      Object.assign(overlay.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
      const q = overlay.firstChild;
      const r = ritaglio.r;
      Object.assign(q.style, { left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });
    }
    function inizia(e) {
      const m = e.target && e.target.dataset && e.target.dataset.maniglia;
      if (!m || e.button !== 0 || !ritaglio) return;
      e.preventDefault();
      e.stopPropagation();
      const box = overlay.getBoundingClientRect();
      const r0 = { ...ritaglio.r };
      const x0 = e.clientX;
      const y0 = e.clientY;
      const p = M.PROPORZIONI.find((x) => x.id === ritaglio.prop);
      try { overlay.setPointerCapture(e.pointerId); } catch (_) {}
      const muovi = (ev) => {
        if (!ritaglio) return;
        ritaglio.r = M.trascinaRitaglio(r0, m, (ev.clientX - x0) / box.width, (ev.clientY - y0) / box.height, p ? p.r : 0, aspetto());
        posaOverlay();
      };
      const fine = () => {
        overlay && overlay.removeEventListener('pointermove', muovi);
        overlay && overlay.removeEventListener('pointerup', fine);
        overlay && overlay.removeEventListener('pointercancel', fine);
      };
      overlay.addEventListener('pointermove', muovi);
      overlay.addEventListener('pointerup', fine);
      overlay.addEventListener('pointercancel', fine);
    }

    // Annulla e Ripeti con la tastiera finché la foto è aperta: Ctrl+Z (Cmd+Z su Mac) non deve finire al foglio sotto.
    function tasti(e) {
      if (attiva !== api || e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target;
      if (t && t.closest && t.closest('input:not([type="range"]), textarea')) return;
      const k = String(e.key || '').toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); indietro(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); e.stopPropagation(); avanti(); }
    }
    document.addEventListener('keydown', tasti, true);

    function chiudi() {
      if (chiusa) return;
      if (ritaglio) annullaRitaglio();
      chiusa = true;
      document.removeEventListener('keydown', tasti, true);
      if (rendering) cancelAnimationFrame(rendering);
      if (urlAnteprima) setTimeout(() => URL.revokeObjectURL(urlAnteprima), 2000);
      if (attiva === api) { attiva = null; annuncia(); }
    }

    const api = {
      nome,
      stato, metti, prova: provaStato, indietro, avanti, ripristina,
      puoIndietro: () => M.puoIndietro(storia),
      puoAvanti: () => M.puoAvanti(storia),
      modificata: () => !M.eOriginale(M.corrente(storia)),
      pronta: () => !!bitmap,
      misure: () => (bitmap ? M.misureOrientate(bitmap.width, bitmap.height, stato()) : null),
      ritaglio: () => (ritaglio ? { ...ritaglio.r, prop: ritaglio.prop } : null),
      avviaRitaglio, proporzione, confermaRitaglio, annullaRitaglio, togliRitaglio,
      esporta, copia, salvaCopia,
      // La sessione torna davanti (l'Editor che riseleziona la stessa foto): ridisegna e riprende i tasti.
      riprendi() {
        if (chiusa) return;
        attiva = api;
        annuncia();
        mostra();
      },
      chiudi,
      chiusa: () => chiusa,
      // Rinuncia a mostrare e ai tasti senza perdere la storia: l'Editor la riprende quando la foto torna scelta.
      sospendi() {
        if (ritaglio) annullaRitaglio();
        if (attiva === api) { attiva = null; annuncia(); }
      },
      caricata: null,
    };
    attiva = api;
    api.caricata = caricaBitmap(opts.src).then((r) => {
      if (chiusa) return false;
      bitmap = r.bitmap;
      tipo = r.tipo;
      cambiato({ salva: false });
      return true;
    }).catch(() => {
      if (!chiusa) avviso('Non riesco a leggere questa foto: gli strumenti restano spenti. Riaprila per riprovare');
      return false;
    });
    annuncia();
    return api;
  }

  // ── gli strumenti del pannello ───────────────────────────────────────────
  function bottone(nomeIcona, titolo, fa, { testo = '', classe = '' } = {}) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `fr-tasto ${classe}`.trim();
    b.title = titolo;
    b.setAttribute('aria-label', titolo);
    b.innerHTML = `${nomeIcona ? icona(nomeIcona, 16) : ''}${testo ? '<span></span>' : ''}`;
    if (testo) b.querySelector('span').textContent = testo;
    b.addEventListener('click', () => { if (attiva) fa(attiva); });
    return b;
  }
  function riga(classe = '') {
    const d = document.createElement('div');
    d.className = `fr-riga ${classe}`.trim();
    return d;
  }
  // Ogni strumento si ridisegna da solo quando la sessione o il suo stato cambiano: spento senza una foto pronta.
  function vivo(host, aggiorna) {
    let visto = false;
    let smetti = null;
    const fai = () => {
      // Il pannello ha tolto il nodo (strumento levato, app cambiata): smette di ascoltare.
      if (host.isConnected) visto = true;
      else if (visto) { if (smetti) smetti(); return; }
      const s = attiva && attiva.pronta() ? attiva : null;
      host.classList.toggle('fr-spento', !s);
      for (const el of host.querySelectorAll('button, input')) el.disabled = !s;
      if (s) aggiorna(s);
    };
    smetti = ascolta(fai);
    fai();
  }

  function cursore(etichetta, campo) {
    const M = F();
    const w = document.createElement('label');
    w.className = 'fr-cursore';
    w.innerHTML = '<span class="fr-cursore-testa"><span class="fr-cursore-nome"></span><output class="fr-cursore-valore"></output></span><input type="range" min="-100" max="100" step="1" value="0">';
    w.querySelector('.fr-cursore-nome').textContent = etichetta;
    const input = w.querySelector('input');
    const out = w.querySelector('output');
    input.setAttribute('aria-label', etichetta);
    input.title = `${etichetta}: doppio clic per tornare a zero`;
    const scrivi = (v) => { out.textContent = v > 0 ? `+${v}` : String(v); };
    input.addEventListener('input', () => { if (attiva) attiva.prova(M.regola(attiva.stato(), campo, Number(input.value))); scrivi(Number(input.value)); });
    input.addEventListener('change', () => { if (attiva) attiva.metti(M.regola(attiva.stato(), campo, Number(input.value))); });
    input.addEventListener('dblclick', () => { if (attiva) attiva.metti(M.regola(attiva.stato(), campo, 0)); });
    return {
      el: w,
      aggiorna: (s) => {
        const v = s.stato()[campo];
        if (document.activeElement !== input || !input.matches(':active')) input.value = String(v);
        scrivi(v);
      },
    };
  }

  function disegnaOrienta(host) {
    const M = F();
    const r = riga('fr-quattro');
    r.append(
      bottone('ruotaSx', 'Ruota a sinistra', (s) => s.metti(M.ruota(s.stato(), -1))),
      bottone('ruotaDx', 'Ruota a destra', (s) => s.metti(M.ruota(s.stato(), 1))),
      bottone('specchiaH', 'Specchia in orizzontale', (s) => s.metti(M.capovolgi(s.stato(), 'h'))),
      bottone('specchiaV', 'Specchia in verticale', (s) => s.metti(M.capovolgi(s.stato(), 'v'))),
    );
    host.appendChild(r);
    vivo(host, () => {});
  }

  function disegnaRitaglia(host) {
    const M = F();
    const fermo = riga();
    const avvia = bottone('ritaglia', 'Ritaglia la foto', (s) => s.avviaRitaglio(), { testo: 'Ritaglia', classe: 'fr-largo' });
    const togli = bottone('', 'Torna alla foto intera', (s) => s.togliRitaglio(), { testo: 'Foto intera', classe: 'fr-largo fr-vuoto' });
    fermo.append(avvia, togli);
    const scelte = riga('fr-chips');
    const chips = M.PROPORZIONI.map((p) => {
      const c = bottone('', `Proporzione ${p.nome}`, (s) => s.proporzione(p.id), { testo: p.nome, classe: 'fr-chip' });
      c.dataset.prop = p.id;
      return c;
    });
    scelte.append(...chips);
    const fine = riga();
    fine.append(
      bottone('', 'Applica il ritaglio (Invio)', (s) => s.confermaRitaglio(), { testo: 'Applica', classe: 'fr-largo fr-pieno' }),
      bottone('', 'Lascia com\'era (Esc)', (s) => s.annullaRitaglio(), { testo: 'Annulla', classe: 'fr-largo fr-vuoto' }),
    );
    host.append(fermo, scelte, fine);
    vivo(host, (s) => {
      const r = s.ritaglio();
      fermo.hidden = !!r;
      scelte.hidden = !r;
      fine.hidden = !r;
      togli.hidden = !s.stato().ritaglio;
      for (const c of chips) c.classList.toggle('fr-scelto', !!r && r.prop === c.dataset.prop);
    });
  }

  function disegnaCursori(host, coppie) {
    const cs = coppie.map(([e, c]) => cursore(e, c));
    for (const c of cs) host.appendChild(c.el);
    vivo(host, (s) => { for (const c of cs) c.aggiorna(s); });
  }

  function disegnaFiltri(host) {
    const M = F();
    const r = riga('fr-filtri');
    const voci = M.FILTRI.map((f) => {
      const b = bottone('', f.id === 'nessuno' ? 'Senza filtro' : `Filtro ${f.nome.toLowerCase()}`, (s) => s.metti(M.filtra(s.stato(), f.id)), { testo: f.nome, classe: 'fr-filtro' });
      b.dataset.filtro = f.id;
      r.appendChild(b);
      return b;
    });
    host.appendChild(r);
    vivo(host, (s) => { const id = s.stato().filtro; for (const b of voci) b.classList.toggle('fr-scelto', b.dataset.filtro === id); });
  }

  function disegnaModifiche(host) {
    const r = riga('fr-tre');
    const ind = bottone('indietro', 'Annulla l\'ultima modifica', (s) => s.indietro());
    const ava = bottone('avanti', 'Rifai', (s) => s.avanti());
    const rip = bottone('ripristina', 'Torna alla foto originale (si annulla con Indietro)', (s) => s.ripristina(), { testo: 'Originale', classe: 'fr-largo' });
    r.append(ind, ava, rip);
    host.appendChild(r);
    vivo(host, (s) => {
      ind.disabled = !s.puoIndietro();
      ava.disabled = !s.puoAvanti();
      rip.disabled = !s.modificata();
    });
  }

  function disegnaEsporta(host) {
    const r = riga();
    r.append(
      bottone('copia', 'Copia la foto modificata', (s) => s.copia(), { testo: 'Copia', classe: 'fr-largo' }),
      bottone('esporta', 'Salva una copia: l\'originale resta com\'è', (s) => s.salvaCopia(), { testo: 'Salva copia', classe: 'fr-largo fr-pieno' }),
    );
    host.appendChild(r);
    vivo(host, () => {});
  }

  const ICONE_ELEMENTI = { orienta: 'ruotaDx', ritaglia: 'ritaglia', luce: 'luce', colore: 'colore', filtri: 'filtri', modifiche: 'modifiche', esporta: 'esporta' };
  function elementi() {
    const M = F();
    const zero = (campi) => () => (attiva ? [{ etichetta: 'Riporta a zero', fa: () => { let s = attiva.stato(); for (const c of campi) s = M.regola(s, c, 0); attiva.metti(s); } }] : []);
    const defs = {
      orienta: { disegna: disegnaOrienta },
      ritaglia: { disegna: disegnaRitaglia, voci: () => (attiva && attiva.stato().ritaglio ? [{ etichetta: 'Torna alla foto intera', fa: () => attiva.togliRitaglio() }] : []) },
      luce: { disegna: (h) => disegnaCursori(h, [['Luminosità', 'luce'], ['Contrasto', 'contrasto']]), voci: zero(['luce', 'contrasto']) },
      colore: { disegna: (h) => disegnaCursori(h, [['Saturazione', 'saturazione'], ['Calore', 'calore']]), voci: zero(['saturazione', 'calore']) },
      filtri: { disegna: disegnaFiltri, voci: () => (attiva ? [{ etichetta: 'Togli il filtro', fa: () => attiva.metti(M.filtra(attiva.stato(), 'nessuno')) }] : []) },
      modifiche: { disegna: disegnaModifiche },
      esporta: { disegna: disegnaEsporta },
    };
    for (const id of Object.keys(defs)) defs[id].icona = (n) => icona(ICONE_ELEMENTI[id], n);
    return defs;
  }

  // Ciò che appartiene al ritocco anche fuori dal pannello: il riquadro di ritaglio non chiude il pannello né la foto.
  const appartiene = (t) => !!(t && t.closest && t.closest('.fr-ritaglio'));

  global.SN_FOTO_RITOCCO = Object.freeze({
    sessione, elementi, appartiene, icona, rendi,
    attiva: () => attiva,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
