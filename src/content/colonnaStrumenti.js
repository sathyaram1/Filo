// La colonna di icone dei lettori di Filo (#3491), gemella della barra di sinistra: pochi strumenti in vista, gli altri
// dietro il «+», trascinandoli si scambiano di posto. Non sa cosa fanno: glielo dice chi la usa, oggi il lettore video.
// Cornice comune ai lettori: patterns/il-lettore-video-e-la-scheda-del-video-vestita.md.

(function (global) {
  'use strict';

  const TIPO = 'application/x-filo-strumento';

  // `strumenti`: [{ id, nome, icona, tasto }]; `aspetto(id)` → { acceso, testo, nota } in questo momento;
  // `clic(id, bottone)`, `voci(id)` → voci del menu del tasto destro, `menu(e, voci)`; `sposta(id, su)`, `rimetti()`.
  function crea({ strumenti, disposizione, aspetto, clic, voci, menu, sposta, rimetti, cambiaAperta = () => {} }) {
    const Icone = global.SN_ICONS;
    const nodi = new Map();
    const colonna = document.createElement('div');
    colonna.className = 'lv-colonna';
    colonna.setAttribute('role', 'toolbar');
    colonna.setAttribute('aria-label', 'Strumenti');
    const altri = document.createElement('div');
    altri.className = 'lv-altri';
    altri.hidden = true;
    let presa = '';

    for (const s of strumenti) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lv-icona';
      b.dataset.strumento = s.id;
      b.draggable = true;
      b.addEventListener('click', (e) => { if (e.isTrusted) clic(s.id, b); });
      b.addEventListener('contextmenu', (e) => {
        if (!e.isTrusted) return;
        e.preventDefault();
        e.stopPropagation();
        menu(e, voci(s.id));
      });
      b.addEventListener('dragstart', (e) => {
        presa = s.id;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData(TIPO, s.id);
        b.classList.add('lv-presa');
        apri(true);
      });
      b.addEventListener('dragend', () => { presa = ''; b.classList.remove('lv-presa'); togliBersagli(); });
      bersaglio(b, () => s.id);
      nodi.set(s.id, b);
    }

    const piu = document.createElement('button');
    piu.type = 'button';
    piu.className = 'lv-icona lv-piu';
    piu.innerHTML = Icone.plus(20);
    piu.setAttribute('aria-label', 'Altri strumenti');
    piu.dataset.tip = 'Altri strumenti';
    piu.addEventListener('click', (e) => { if (e.isTrusted) apri(altri.hidden); });
    piu.addEventListener('contextmenu', (e) => {
      if (!e.isTrusted) return;
      e.preventDefault();
      e.stopPropagation();
      menu(e, [{ type: 'item', label: 'Rimetti come all’inizio', onClick: rimetti }]);
    });
    bersaglio(piu, () => 'piu');
    bersaglio(colonna, () => 'vista');
    bersaglio(altri, () => 'piu');

    const togliBersagli = () => { for (const n of [colonna, altri, piu, ...nodi.values()]) n.classList.remove('lv-bersaglio'); };
    function bersaglio(el, dove) {
      const mio = (e) => presa && [...e.dataTransfer.types].includes(TIPO) && dove() !== presa;
      el.addEventListener('dragover', (e) => {
        if (!mio(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
        if (!el.classList.contains('lv-bersaglio')) { togliBersagli(); el.classList.add('lv-bersaglio'); }
      });
      el.addEventListener('drop', (e) => {
        if (!e.isTrusted || !mio(e)) return;
        e.preventDefault();
        e.stopPropagation();
        const id = presa;
        togliBersagli();
        sposta(id, dove());
      });
    }

    function disponi(d) {
      const dietro = d.piu.map((id) => nodi.get(id)).filter(Boolean);
      colonna.replaceChildren(...d.vista.map((id) => nodi.get(id)).filter(Boolean), piu);
      altri.replaceChildren(...dietro);
      piu.hidden = !dietro.length;
      if (!dietro.length) apri(false);
    }

    // Si riscrive solo ciò che è cambiato: le icone non devono battere ciglio a ogni istante del video.
    function aggiorna() {
      for (const s of strumenti) {
        const b = nodi.get(s.id);
        const a = aspetto(s.id) || {};
        const testo = a.testo || '';
        const icona = a.icona || s.icona;
        const firma = `${icona}|${testo}`;
        if (b.dataset.firma !== firma) {
          b.dataset.firma = firma;
          if (testo) b.textContent = testo; else b.innerHTML = Icone[icona](20);
        }
        b.classList.toggle('lv-accesa', !!a.acceso);
        if (a.premibile) b.setAttribute('aria-pressed', a.acceso ? 'true' : 'false');
        const nome = a.nome || s.nome;
        const tip = s.tasto ? `${nome} (${s.tasto})` : nome;
        if (b.dataset.tip !== tip) { b.dataset.tip = tip; b.setAttribute('aria-label', nome); }
      }
    }

    function apri(si) {
      const vuole = !!si && altri.childElementCount > 0;
      if (altri.hidden === !vuole) return;
      altri.hidden = !vuole;
      piu.setAttribute('aria-expanded', vuole ? 'true' : 'false');
      piu.classList.toggle('lv-accesa', vuole);
      cambiaAperta(vuole);
    }

    disponi(disposizione);
    aggiorna();
    return { colonna, altri, nodo: (id) => nodi.get(id) || null, disponi, aggiorna, apri, aperta: () => !altri.hidden };
  }

  global.SN_COLONNA_STRUMENTI = { crea };
})(typeof globalThis !== 'undefined' ? globalThis : self);
