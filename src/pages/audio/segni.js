// I segni del lettore audio (#3492): si mettono, si rinominano e si tolgono, ogni gesto con un solo Ctrl+Z. Si salva il
// segno cambiato e non l'elenco: lo stesso audio può essere aperto in due schede. Prove: tests/lettore-audio.spec.mjs.

(function (global) {
  'use strict';

  const L = global.SN_LETTORE_AUDIO;
  const NOME_MAX = 300;
  const BOZZA_MS = 500;

  // `su`: { lista(), cambia({ togli, metti }), pila, durata(), casa }
  function crea(su) {
    const gesto = (togli, metti) => su.pila.fai({ fa: () => su.cambia({ togli, metti }), disfa: () => su.cambia({ togli: metti, metti: togli }) });

    function segno(t, nome = null) {
      const gia = su.lista();
      let k = gia.length + 1;
      while (gia.some((s) => s.nome === `Segno ${k}`)) k++;
      const nuovo = { t: Math.round(t * 100) / 100, nome: nome === null ? `Segno ${k}` : String(nome).trim().slice(0, NOME_MAX) };
      if (nome !== null) { gesto([], [nuovo]); return nuovo; }
      su.cambia({ togli: [], metti: [nuovo] });
      nomina(nuovo, true);
      return nuovo;
    }

    // `nato`: segno e nome sono un gesto solo, un Ctrl+Z li toglie insieme.
    function nomina(s, nato = false) {
      su.casa.querySelector('.au-nome-segno')?.remove();
      const campo = document.createElement('input');
      campo.className = 'au-nome-segno';
      campo.value = s.nome;
      campo.maxLength = NOME_MAX;
      campo.setAttribute('aria-label', 'Nome del segno');
      su.casa.appendChild(campo);
      campo.style.left = `${Math.max(0, Math.min((s.t / (su.durata() || 1)) * su.casa.clientWidth, su.casa.clientWidth - 170))}px`;
      campo.focus();
      campo.select();
      let ora = s;
      let attesa = null;
      const scrivi = (nome) => {
        if (nome === ora.nome) return;
        const x = { t: s.t, nome };
        su.cambia({ togli: [ora], metti: [x] });
        ora = x;
      };
      let chiuso = false;
      const fine = (tieni) => {
        if (chiuso) return;
        chiuso = true;
        clearTimeout(attesa);
        campo.remove();
        scrivi((tieni && campo.value.trim()) || s.nome);
        if (nato || ora.nome !== s.nome) gesto(nato ? [] : [s], [ora]);
      };
      // Ciò che si scrive si salva da solo, anche chiudendo la scheda prima di Invio.
      campo.addEventListener('input', () => { clearTimeout(attesa); attesa = setTimeout(() => scrivi(campo.value.trim() || s.nome), BOZZA_MS); });
      for (const ev of ['pointerdown', 'click', 'contextmenu', 'dblclick']) campo.addEventListener(ev, (e) => e.stopPropagation());
      campo.addEventListener('blur', () => fine(true));
      campo.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') fine(true); if (e.key === 'Escape') fine(false); });
    }

    const togli = (s) => gesto([s], []);
    return {
      segno, togli,
      voci: (s) => [
        { label: 'Rinomina', icona: 'rename', onClick: () => nomina(s) },
        { label: 'Copia il minuto', icona: 'copy', onClick: () => global.SN_AUDIO_ATTREZZI.copia(`${s.nome} ${L.tempo(s.t)}`.trim()) },
        { label: 'Togli il segno', icona: 'remove', onClick: () => togli(s) },
      ],
    };
  }

  global.SN_AUDIO_SEGNI = { crea };
})(window);
