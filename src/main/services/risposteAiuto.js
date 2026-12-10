// Le risposte che l'Aiuto ha dato a una scheda di un sito: la porta delle uscite giudica per lei solo un testo uscito
// da lì (un «fill», una correzione di «Valuta»), mai uno scelto dalla pagina, che ne farebbe un oracolo sui segreti
// letti altrove (#589.1). Prove: tests/unit/domandeDaiSiti.test.mjs.
'use strict';

const QUANTE = 20;
const DURATA_MS = 30 * 60 * 1000;

function ricorda(wc, testo) {
  if (!wc || typeof testo !== 'string' || !testo) return;
  const ora = Date.now();
  const elenco = (wc._filoRisposteAiuto || []).filter((r) => ora - r.alle < DURATA_MS);
  elenco.push({ testo, alle: ora });
  wc._filoRisposteAiuto = elenco.slice(-QUANTE);
}

// Il testo compare in una risposta recente, così com'è o come sta scritto dentro il JSON della risposta.
function proposto(wc, testo) {
  const t = String(testo || '');
  if (!wc || !t.trim()) return false;
  const nelJson = JSON.stringify(t).slice(1, -1);
  const ora = Date.now();
  return (wc._filoRisposteAiuto || []).some((r) => ora - r.alle < DURATA_MS && (r.testo.includes(t) || r.testo.includes(nelJson)));
}

module.exports = { ricorda, proposto, DURATA_MS };
