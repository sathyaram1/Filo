// Il documento di un file video parte e mostra i controlli del browser prima che il lettore di Filo ci sia (#3491): qui lo
// si tiene fermo e senza controlli finché il lettore non lo prende, o finché non si capisce che non arriva.

'use strict';

const ATTESA_MS = 4000;

module.exports = (document, { fermo = false } = {}) => {
  let attivo = true;
  let voleva = false;
  const suPlay = (e) => {
    if (!attivo || !e.target || typeof e.target.pause !== 'function') return;
    voleva = true;
    try { e.target.pause(); } catch (_) {}
  };
  document.addEventListener('play', suPlay, true);
  const foglio = new CSSStyleSheet();
  foglio.replaceSync('video { visibility: hidden !important; } html, body { background: #16120e !important; }');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, foglio];
  // `daSolo`: il lettore non c'è, il video torna al browser e parte come sarebbe partito.
  function lascia(daSolo = false) {
    if (!attivo) return;
    attivo = false;
    clearTimeout(tempo);
    document.removeEventListener('play', suPlay, true);
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((f) => f !== foglio);
    if (daSolo && voleva && !fermo) { try { Promise.resolve(document.querySelector('video').play()).catch(() => {}); } catch (_) {} }
  }
  const tempo = setTimeout(() => lascia(true), ATTESA_MS);
  return { lascia };
};
