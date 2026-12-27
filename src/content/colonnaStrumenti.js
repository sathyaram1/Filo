// La colonna di icone dei lettori di Filo (#3491), gemella della barra di sinistra: pochi strumenti in vista, gli altri
// dietro il «+», trascinandoli si scambiano di posto. Non sa cosa fanno: glielo dice chi la usa, oggi il lettore video.
// Regole: patterns/il-lettore-video-e-la-scheda-del-video-vestita.md.

(function (global) {
  'use strict';

  const SCATTO_PX = 6;

  // `strumenti`: [{ id, nome, icona, tasto }]; `aspetto(id)` → { acceso, testo, icona, nome, nascosto } in questo momento;
  // `clic(id, bottone)`; `sposta(id, su)`; `radice`: lo strato chiuso, per sapere cosa c'è sotto il puntatore.
  function crea({ radice, strumenti, disposizione, aspetto, clic, sposta, cambiaAperta = () => {} }) {
    const Icone = global.SN_ICONS;
    const nodi = new Map();
    const colonna = document.createElement('div');
    colonna.className = 'lv-colonna';
    colonna.setAttribute('role', 'toolbar');
    colonna.setAttribute('aria-label', 'Strumenti');
    const altri = document.createElement('div');
    altri.className = 'lv-altri';
    altri.hidden = true;

    const icona = (classe = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `lv-icona ${classe}`.trim();
      return b;
    };

    const piu = icona('lv-piu');
    piu.innerHTML = Icone.plus(20);
    piu.setAttribute('aria-label', 'Altri strumenti');
    piu.setAttribute('aria-expanded', 'false');
    piu.dataset.tip = 'Altri strumenti';
    piu.addEventListener('click', (e) => { if (e.isTrusted) apri(altri.hidden); });

    // Il trascinamento è fatto col puntatore: un dragstart nato in uno strato chiuso di Filo non arriva ai suoi ascolti.
    let presa = null;
    const togliBersagli = () => { for (const n of [colonna, altri, piu, ...nodi.values()]) n.classList.remove('lv-bersaglio'); };
    function bersaglioSotto(e) {
      const n = radice.elementFromPoint(e.clientX, e.clientY);
      if (!n) return null;
      const b = n.closest('[data-strumento]');
      if (b) return { nodo: b, su: b.dataset.strumento };
      if (n.closest('.lv-piu')) return { nodo: piu, su: 'piu' };
      if (n.closest('.lv-altri')) return { nodo: altri, su: 'piu' };
      return n.closest('.lv-colonna') ? { nodo: colonna, su: 'vista' } : null;
    }
    function trascinabile(b, id) {
      b.addEventListener('pointerdown', (e) => {
        if (!e.isTrusted || e.button !== 0) return;
        presa = { id, b, x: e.clientX, y: e.clientY, mossa: false, su: null };
        b.setPointerCapture(e.pointerId);
      });
      b.addEventListener('pointermove', (e) => {
        if (!presa || presa.b !== b) return;
        const dx = e.clientX - presa.x;
        const dy = e.clientY - presa.y;
        if (!presa.mossa) {
          if (Math.hypot(dx, dy) < SCATTO_PX) return;
          presa.mossa = true;
          b.classList.add('lv-presa');
          apri(true);
        }
        b.style.translate = `${dx}px ${dy}px`;
        const sotto = bersaglioSotto(e);
        presa.su = sotto && sotto.su !== id ? sotto.su : null;
        togliBersagli();
        if (presa.su) sotto.nodo.classList.add('lv-bersaglio');
      });
      const fine = (e) => {
        if (!presa || presa.b !== b) return;
        const { mossa, su } = presa;
        presa = null;
        b.classList.remove('lv-presa');
        b.style.translate = '';
        togliBersagli();
        if (!mossa) return;
        // Il clic che segue il rilascio non accende lo strumento appena spostato.
        b.dataset.mosso = '1';
        setTimeout(() => { delete b.dataset.mosso; }, 0);
        if (e.type === 'pointerup' && su) sposta(id, su);
      };
      b.addEventListener('pointerup', fine);
      b.addEventListener('pointercancel', fine);
    }

    for (const s of strumenti) {
      const b = icona();
      b.dataset.strumento = s.id;
      b.addEventListener('click', (e) => { if (e.isTrusted && !b.dataset.mosso) clic(s.id, b); });
      trascinabile(b, s.id);
      nodi.set(s.id, b);
    }

    function disponi(d) {
      const di = (l) => l.map((id) => nodi.get(id)).filter(Boolean);
      const dietro = di(d.piu);
      colonna.replaceChildren(...di(d.vista), piu);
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
        const disegno = a.icona || s.icona;
        const firma = `${disegno}|${testo}`;
        if (b.dataset.firma !== firma) {
          b.dataset.firma = firma;
          if (testo) b.textContent = testo; else b.innerHTML = Icone[disegno](20);
        }
        b.hidden = !!a.nascosto;
        b.classList.toggle('lv-accesa', !!a.acceso);
        if (typeof a.acceso === 'boolean') b.setAttribute('aria-pressed', String(a.acceso));
        const nome = a.nome || s.nome;
        const tip = s.tasto ? `${nome} (${s.tasto})` : nome;
        if (b.dataset.tip !== tip) { b.dataset.tip = tip; b.setAttribute('aria-label', nome); }
      }
    }

    function apri(si) {
      const vuole = !!si && altri.childElementCount > 0;
      if (altri.hidden === !vuole) return;
      altri.hidden = !vuole;
      piu.setAttribute('aria-expanded', String(vuole));
      piu.classList.toggle('lv-accesa', vuole);
      cambiaAperta(vuole);
    }

    disponi(disposizione);
    return { colonna, altri, nodo: (id) => nodi.get(id) || null, disponi, aggiorna, apri, aperta: () => !altri.hidden };
  }

  global.SN_COLONNA_STRUMENTI = { crea };
})(typeof globalThis !== 'undefined' ? globalThis : self);
