// Le combinazioni di tasti delle icone del tasto destro (#2556), nello stesso elenco delle scorciatoie di Filo: qui si
// cambiano e si tolgono, si assegnano dal menu dell'icona o a parole. Lettura e controlli stanno in SN_COMBINAZIONI.

(function () {
  'use strict';

  const C = window.SN_COMBINAZIONI;
  let salvate = {};
  let ascolta = null;
  // Gli attrezzi di preferences.js: { box, mostraTasti, creaAttesa, modificatori, chiediTasti, prepara, altroAscolto, salva }.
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
    via.addEventListener('click', () => { ferma({ annulla: true }); salva(id, ''); });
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

  // I tasti già scritti sulla riga si tengono anche cliccando altrove subito: solo Esc lascia perdere (#2556).
  function ferma({ annulla = false } = {}) {
    if (!ascolta) return;
    const a = ascolta;
    ascolta = null;
    const premuta = a.reg.prendi();
    a.chiudi();
    const tasti = rigaDi(a.id) && rigaDi(a.id).querySelector('.sc-tasti');
    if (tasti) tasti.style.minWidth = '';
    disegna(salvate);
    if (premuta && !annulla) scegli(a.id, premuta);
  }

  // I tasti degli strumenti dell'Editor si leggono prima di decidere: presi da loro, il perché dice da chi.
  async function scegli(id, valore) {
    await di.prepara();
    const no = C.rifiuto(id, valore, salvate);
    if (no) { spiega(rigaDi(id), C.testoRifiuto(no)); return false; }
    await salva(id, valore);
    return true;
  }

  function avvia(id) {
    if (ascolta && ascolta.id === id) return;
    di.altroAscolto();
    ferma();
    // Letti adesso, i tasti degli strumenti dell'Editor si rifiutano appena premuti.
    di.prepara();
    const riga = rigaDi(id);
    if (!riga) return;
    const tasti = riga.querySelector('.sc-tasti');
    // Vuota, non tolta: senza, il fumetto del tasto comparirebbe in ascolto, sopra il motivo di un rifiuto.
    const attesa = () => { tasti.dataset.etichetta = ''; di.creaAttesa(tasti); };
    const reg = C.registratore({
      id, mappa: () => salvate,
      cambia: (t) => { spiega(riga, ''); delete tasti.dataset.etichetta; tasti.textContent = t; },
      fine: async (v) => {
        const no = (await di.prepara(), C.rifiuto(id, v, salvate));
        if (!ascolta || ascolta.reg !== reg) { if (!no) salva(id, v); return; }
        if (no) { attesa(); spiega(riga, C.testoRifiuto(no)); } else { ferma({ annulla: true }); salva(id, v); }
      },
      rifiuta: (r) => { attesa(); spiega(riga, C.testoRifiuto(r)); },
    });
    ascolta = {
      id, reg,
      chiudi: window.SN_ASCOLTO_TASTI.apri({
        chiedi: di.chiediTasti, tasto: (e) => reg.tasto(e), esci: () => ferma({ annulla: true }), fuori: () => ferma(),
      }),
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
    else if (valore && dopo[id] !== valore) spiega(rigaDi(id), C.testoRifiuto(C.rifiuto(id, valore, dopo)) || 'Questi tasti servono già ad altro: scegline altri.');
  }

  function voci(el) {
    const riga = el && el.closest ? el.closest('.sc-riga[data-combinazione]') : null;
    const c = riga ? C.lista(salvate).find((x) => x.id === riga.dataset.combinazione) : null;
    if (!c) return [];
    return [
      { type: 'item', label: `Cambia la combinazione di «${nome(c)}»`, onClick: () => avvia(c.id) },
      { type: 'item', label: `Togli ${c.etichetta}`, onClick: () => { ferma({ annulla: true }); salva(c.id, ''); } },
    ];
  }

  window.SN_PREF_COMBINAZIONI = {
    init(attrezzi) { di = attrezzi; },
    disegna, ferma, voci,
    salvate: () => salvate,
  };
})();
