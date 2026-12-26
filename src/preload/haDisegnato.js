// Il clic è stato dato quando il documento aveva già messo qualcosa a schermo? Lo chiede page-preload.js a ogni gesto:
// prima, il clic è per la pagina di prima (#3423.1). Regole: patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md.
'use strict';

const { qualcosaInVista } = require('./qualcosaInVista.js');

// Quanto Chromium tiene a schermo la pagina di prima se la nuova non disegna. Il main aspetta fin qui
// (services/permessiPagine.js); il preload guarda un po' di più, perché nasce prima che il main sappia dell'arrivo.
const PAGINA_DI_PRIMA_TENUTA_MS = 4000;
const GUARDA_PER_MS = PAGINA_DI_PRIMA_TENUTA_MS + 2000;
const FRA_DUE_SGUARDI_MS = 50;

// Conta quando il clic è stato dato, non quando arriva: mentre il sito esegue il suo codice il clic resta in fila, e a
// consegna fatta la pagina è già scritta. Quindi si tiene l'istante del primo disegno, guardando a ogni fotogramma:
// `requestAnimationFrame` parte solo quando Chromium può disegnare (c'è un corpo, i fogli di stile sono arrivati). Le voci
// di `performance` non si chiedono: `first-contentful-paint` la pagina se la scrive da sé, e quella vera scatta anche per
// un testo bianco su bianco.
function haDisegnato(win) {
  const adesso = () => win.performance.timeOrigin + win.performance.now();
  const visti = new WeakMap();
  // `w`: anche il documento che la pagina si scrive in un riquadro, che non ha un preload suo. Si richiama a ogni suo
  // documento: cambiandolo la finestra resta, ma i fotogrammi chiesti dal vecchio non arrivano più.
  const guarda = (w) => {
    if (!visti.has(w)) visti.set(w, { alle: Infinity });
    const stato = visti.get(w);
    if (stato.alle < Infinity) return;
    const fino = adesso() + GUARDA_PER_MS;
    let prossimo = 0;
    // Si guarda a stile già calcolato da Chromium: chiederlo prima lo farebbe calcolare a questo mondo, che non segue la
    // CSP della pagina, e gli sfondi che lei vieta verrebbero scaricati. L'osservatore nato per primo risponde per primo.
    const misura = new w.ResizeObserver(() => { misura.disconnect(); giro(); });
    const alFotogramma = () => w.requestAnimationFrame(() => {
      try {
        const html = w.document.documentElement;
        if (html) misura.observe(html);
        else if (adesso() < fino) alFotogramma();
      } catch (_) {}
    });
    const giro = () => {
      try {
        const ora = adesso();
        if (ora >= prossimo) {
          // Dopo il fotogramma, non dentro: quello che la pagina fa prima di finirlo tiene ancora a schermo il vecchio.
          if (qualcosaInVista(w)) {
            win.scheduler.postTask(() => { stato.alle = Math.min(stato.alle, adesso()); }, { priority: 'user-blocking' });
            return;
          }
          // Un documento grande e tutto nascosto non si ripercorre a ogni fotogramma.
          prossimo = adesso() + Math.max(FRA_DUE_SGUARDI_MS, 10 * (adesso() - ora));
        }
        if (ora < fino) w.requestAnimationFrame(giro);
      } catch (_) {}
    };
    try { w.requestAnimationFrame(giro); } catch (_) {}
  };
  const disegnatoAlle = (w) => visti.get(w)?.alle ?? Infinity;
  guarda(win);
  return {
    guarda,
    // Il documento in un riquadro scritto dalla pagina vale anche col disegno di chi lo contiene.
    clic(e) {
      // `timeStamp` parte dalla nascita del documento che ha ricevuto il clic, che in un riquadro è un'altra.
      const dato = e.currentTarget.performance.timeOrigin + e.timeStamp;
      return { disegnato: dato >= Math.min(disegnatoAlle(win), disegnatoAlle(e.currentTarget)), da: Math.max(0, adesso() - dato) };
    },
  };
}

module.exports = { haDisegnato, PAGINA_DI_PRIMA_TENUTA_MS };
