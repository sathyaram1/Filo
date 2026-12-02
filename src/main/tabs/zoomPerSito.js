// La memoria dello zoom per sito tenuta da Filo (#2767): host → livello, finché Filo resta aperto.
// Non zooma: il livello lo scrive il preload della scheda (src/preload/wheel-zoom.js), che è anche chi lo annota qui.
// Regole: patterns/lo-zoom-lo-tiene-filo-non-la-pagina.md.

function crea() {
  const livelli = new Map();
  return {
    // Anche il 100% si ricorda: chi riporta un sito alla dimensione reale lo ritrova così.
    ricorda(ospite, livello) {
      const n = Number(livello);
      if (!ospite || typeof ospite !== 'string' || !Number.isFinite(n)) return;
      livelli.set(ospite, n);
    },
    livello(ospite) {
      return ospite && livelli.has(ospite) ? livelli.get(ospite) : null;
    },
  };
}

// Le finestre normali ne hanno una sola; ogni finestra incognito se ne crea una, che muore con lei.
const normale = crea();

module.exports = { crea, normale };
