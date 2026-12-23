// Le combinazioni di tasti delle icone del tasto destro (#2556), nello stesso elenco delle scorciatoie di Filo: qui si
// cambiano e si tolgono, si assegnano dal menu dell'icona o a parole. Lettura e controlli stanno in SN_COMBINAZIONI.

(function () {
  'use strict';

  const C = window.SN_COMBINAZIONI;
  let salvate = {};
  let ascolta = null;
  // Gli attrezzi di preferences.js: { box, mostraTasti, creaAttesa, modificatori, chiediTasti, altroAscolto, salva }.
  let di = null;

  const righe = () => [...di.box.querySelectorAll('.sc-riga[data-combinazione]')];
  const rigaDi = (id) => righe().find((r) => r.dataset.combinazione === id) || null;

  // «Traduci» sta anche fra le scorciatoie di Filo: con lo stesso nome non si saprebbe quale delle due si cambia.
  function nome(c) {
    return window.SN_TASTI.AZIONI_FILO.some((a) => a.nome === c.nome) ? `${c.nome} (tasto destro)` : c.nome;
  }

  function spiega(riga, testo) {
    const err = riga && riga.querySelector('.sc-errore');
    if (!err) return;
    err.textContent = testo || '';
    err.hidden = !testo;
  }

  function mostraPassi(el, passi) {
    el.textContent = '';
    passi.forEach((p, i) => {
      if (i) {
        const poi = document.createElement('span');
        poi.className = 'sc-piu';
        poi.textContent = 'poi';
        el.appendChild(poi);
      }
      const uno = document.createElement('span');
      uno.className = 'sc-passo';
      di.mostraTasti(uno, C.inLettere({ passi: [p] }) ? p : window.SN_TASTI.etichettaFilo(p));
      el.appendChild(uno);
    });
  }

  function crea(id) {
    const riga = document.createElement('div');
    riga.className = 'sc-riga';
    riga.dataset.combinazione = id;
    const n = document.createElement('span');
    n.className = 'sc-nome';
    const tasti = document.createElement('button');
    tasti.type = 'button';
    tasti.className = 'sc-tasti';
    tasti.title = 'Cambia';
    tasti.addEventListener('click', () => avvia(id));
    tasti.addEventListener('blur', () => { if (ascolta && ascolta.id === id) ferma(); });
    const via = document.createElement('button');
    via.type = 'button';
    via.className = 'sc-ripristina';
    via.dataset.togli = '';
    via.title = 'Togli';
    via.textContent = '×';
    via.addEventListener('click', () => { ferma(); salva(id, ''); });
    const err = document.createElement('span');
    err.className = 'sc-errore';
    err.setAttribute('role', 'alert');
    err.hidden = true;
    riga.append(n, tasti, via, err);
    return riga;
  }

  // Le righe che restano non si ricreano: il clic può essere già cominciato su una di loro (#1265).
  function disegna(mappa) {
    salvate = { ...(mappa && typeof mappa === 'object' ? mappa : {}) };
    const lista = C.lista(salvate);
    for (const r of righe()) if (!lista.some((c) => c.id === r.dataset.combinazione)) r.remove();
    // Sotto le quattro di Filo.
    let prima = [...di.box.querySelectorAll('.sc-riga[data-azione]')].pop() || null;
    for (const c of lista) {
      const riga = rigaDi(c.id) || crea(c.id);
      const dopo = prima ? prima.nextElementSibling : di.box.firstElementChild;
      if (dopo !== riga) di.box.insertBefore(riga, dopo);
      prima = riga;
      if (ascolta && ascolta.id === c.id) continue;
      const n = riga.querySelector('.sc-nome');
      n.textContent = nome(c);
      n.title = window.SN_SPIEGAZIONI_AZIONI ? window.SN_SPIEGAZIONI_AZIONI.di(c.id.startsWith('@') ? { id: c.id.slice(1) } : { verbo: c.id }) : '';
      riga.classList.remove('sc-registra');
      const tasti = riga.querySelector('.sc-tasti');
      tasti.setAttribute('aria-label', `${nome(c)}: ${c.etichetta}. Premi per cambiarla`);
      if (tasti.dataset.etichetta !== c.etichetta) { mostraPassi(tasti, c.passi); tasti.dataset.etichetta = c.etichetta; }
      riga.querySelector('[data-togli]').setAttribute('aria-label', `Togli la combinazione di ${nome(c)}`);
    }
  }

  function ferma() {
    if (!ascolta) return;
    const a = ascolta;
    ascolta = null;
    a.chiudi();
    const tasti = rigaDi(a.id) && rigaDi(a.id).querySelector('.sc-tasti');
    if (tasti) tasti.style.minWidth = '';
    disegna(salvate);
  }

  function avvia(id) {
    if (ascolta && ascolta.id === id) return;
    di.altroAscolto();
    ferma();
    const riga = rigaDi(id);
    if (!riga) return;
    const tasti = riga.querySelector('.sc-tasti');
    const attesa = () => { delete tasti.dataset.etichetta; di.creaAttesa(tasti); };
    const reg = C.registratore({
      cambia: (t) => { delete tasti.dataset.etichetta; tasti.textContent = t; },
      fine: (v) => { const no = C.rifiuto(id, v, salvate); if (no) { attesa(); spiega(riga, C.testoRifiuto(no)); } else { ferma(); salva(id, v); } },
      rifiuta: (r) => { attesa(); spiega(riga, C.testoRifiuto(r)); },
    });
    const zitto = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
    const giu = (e) => {
      zitto(e);
      if (e.isComposing) return;
      const libero = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
      if (libero && (e.key === 'Escape' || e.key === 'Tab')) { ferma(); return; }
      reg.tasto(e);
    };
    const ctrlZ = document.documentElement.dataset.filoCtrlZ;
    // Ctrl+Z qui è un tasto da registrare, non «torna alla pagina di prima».
    document.documentElement.dataset.filoCtrlZ = 'pagina';
    window.addEventListener('keydown', giu, true);
    window.addEventListener('keyup', zitto, true);
    window.addEventListener('blur', ferma);
    di.chiediTasti(true);
    const rinnovo = setInterval(() => di.chiediTasti(true), 20000);
    ascolta = {
      id,
      chiudi() {
        reg.ferma();
        clearInterval(rinnovo);
        window.removeEventListener('keydown', giu, true);
        window.removeEventListener('keyup', zitto, true);
        window.removeEventListener('blur', ferma);
        if (ctrlZ === undefined) delete document.documentElement.dataset.filoCtrlZ;
        else document.documentElement.dataset.filoCtrlZ = ctrlZ;
        di.chiediTasti(false);
      },
    };
    tasti.style.minWidth = `${tasti.getBoundingClientRect().width}px`;
    riga.classList.add('sc-registra');
    spiega(riga, '');
    attesa();
    tasti.focus();
  }

  async function salva(id, valore) {
    if ((salvate[id] || '') === valore) return;
    const prima = salvate;
    disegna({ ...salvate, [id]: valore });
    const dopo = await di.salva({ [id]: valore });
    disegna(dopo || prima);
    if (!dopo) spiega(rigaDi(id), 'Non sono riuscito a salvarla: riprova.');
  }

  function voci(el) {
    const riga = el && el.closest ? el.closest('.sc-riga[data-combinazione]') : null;
    const c = riga ? C.lista(salvate).find((x) => x.id === riga.dataset.combinazione) : null;
    if (!c) return [];
    return [
      { type: 'item', label: `Cambia la combinazione di «${nome(c)}»`, onClick: () => avvia(c.id) },
      { type: 'item', label: `Togli ${c.etichetta}`, onClick: () => { ferma(); salva(c.id, ''); } },
    ];
  }

  window.SN_PREF_COMBINAZIONI = {
    init(attrezzi) { di = attrezzi; },
    disegna, ferma, voci,
    salvate: () => salvate,
  };
})();
