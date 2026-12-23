// Fa partire i content script di una pagina web dopo il suo primo disegno: prima, la pagina restava bianca per il tempo
// di caricarli. Un gesto dell'utente li vuole subito.
// Prova: tests/unit/appenaDisegnata.test.mjs

// Una pagina nascosta può non disegnare mai.
const SENZA_DISEGNO_MS = 250;
// `beforeinput`: incollato da un menu o dettato, il testo arriva senza un tasto, e chi sorveglia i campi deve vederli vuoti.
const GESTI = ['pointerdown', 'keydown', 'beforeinput', 'contextmenu', 'dragenter', 'touchstart'];

module.exports = function appenaDisegnata(finestra, { prepara = null, fai }) {
  let fatto = false;
  let partito = false;
  const adesso = () => {
    if (fatto) return;
    fatto = true;
    for (const g of GESTI) finestra.removeEventListener(g, adesso, true);
    fai();
  };
  const via = async () => {
    if (partito) return;
    partito = true;
    if (prepara) { try { await prepara(); } catch (_) {} }
    adesso();
  };
  for (const g of GESTI) finestra.addEventListener(g, adesso, { capture: true, passive: true });
  // Nascosta (una scheda che si prepara mentre il puntatore le sta sopra) non ha un disegno da proteggere, e il lavoro
  // rimandato o fatto a pezzi cadrebbe sul clic che la apre.
  if (finestra.document?.visibilityState === 'hidden') { adesso(); return adesso; }
  finestra.requestAnimationFrame(() => finestra.setTimeout(via, 0));
  finestra.setTimeout(via, SENZA_DISEGNO_MS);
  return adesso;
};
module.exports.GESTI = GESTI;
