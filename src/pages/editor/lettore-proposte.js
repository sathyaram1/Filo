// Le proposte sopra la casella del lettore (#3493): al più tre, solo finché sono vere. Il nome dice cosa fanno, l'hover il
// risultato, un clic le applica, Ctrl+Z le toglie, il tasto destro le spegne per sempre.

(function (global) {
  'use strict';

  const MASSIMO = 3;

  // Un valore incollato con lo spazio in fondo: { da, a } dello spazio, o null. Conta solo dove il valore finisce lì (la
  // virgoletta che chiude, la fine della riga), e mai se con lui è arrivato un a capo: lì gli spazi sono del testo.
  function spazioInFondo(testo, da, a) {
    const incollato = testo.slice(da, a);
    if (!incollato.trim() || /\n/.test(incollato)) return null;
    const coda = /[ \t\u00a0]+$/.exec(incollato);
    if (!coda) return null;
    const dopo = testo[a];
    if (dopo !== undefined && !/["'`\n<]/.test(dopo)) return null;
    return { da: a - coda[0].length, a };
  }

  // `d`: { menu(e, voci), imposta(parziale), avviso }. Una proposta: { nome, hover, fa(), impostazione }.
  function crea(host, d) {
    const vive = new Map();
    let disegnate = '';

    function disegna() {
      const lista = [...vive.entries()].slice(0, MASSIMO);
      const firma = JSON.stringify(lista.map(([k, p]) => [k, p.nome, p.hover]));
      if (firma === disegnate) return;
      disegnate = firma;
      host.replaceChildren(...lista.map(([k, p]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cd-proposta';
        b.dataset.proposta = k;
        b.textContent = p.nome;
        b.title = p.hover;
        // Il fuoco resta dov'era: dopo il clic, Ctrl+Z deve togliere la proposta.
        b.addEventListener('mousedown', (e) => { if (e.button === 0) e.preventDefault(); });
        b.addEventListener('click', () => { const x = vive.get(k); vive.delete(k); disegna(); if (x) x.fa(); });
        b.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          d.menu(e, [['Non proporlo più', () => {
            vive.delete(k);
            disegna();
            d.imposta({ [p.impostazione]: false });
            d.avviso('Non lo propongo più.', { annulla: () => d.imposta({ [p.impostazione]: true }) });
          }, 'hide']]);
        });
        return b;
      }));
    }

    return {
      metti(chiave, p) { if (p) vive.set(chiave, p); else vive.delete(chiave); disegna(); },
      togliSe(fn) { for (const [k, p] of vive) if (fn(k, p)) vive.delete(k); disegna(); },
      attive: () => [...vive.keys()],
    };
  }

  global.SN_LETTORE_PROPOSTE = Object.freeze({ crea, spazioInFondo, MASSIMO });
})(typeof globalThis !== 'undefined' ? globalThis : this);
