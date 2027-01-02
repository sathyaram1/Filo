// L'avviso dell'ultimo minuto (#4308): mostra i secondi che manda il main. Qualunque gesto qui sopra vale «annulla».
(() => {
  const api = window.filoRiavvio;
  const $ = (id) => document.getElementById(id);
  let totale = 0;
  let tema = null;

  function applicaTema() {
    const t = (tema && typeof tema.theme === 'string' && tema.theme) || 'system';
    const scuro = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.snTheme = scuro ? 'dark' : 'light';
    try { window.SN_THEME_TOKENS?.applyToDocument(document, (tema && tema.tokens) || {}); } catch (_) {}
  }

  api.suStato((s) => {
    tema = s.tema || tema;
    applicaTema();
    const n = Number(s.secondi) || 0;
    totale = Math.max(totale, n);
    $('avviso').classList.toggle('annullato', !!s.annullato);
    const fra = n === 1 ? 'fra 1 secondo' : n ? `fra ${n} secondi` : 'adesso';
    $('frase').textContent = s.annullato ? 'Annullato' : `Il PC si riavvia ${fra}${s.aggiornamento ? ' per finire un aggiornamento' : ''}. Ritrovi tutto com’è.`;
    $('invito').textContent = 'Muovi il mouse per annullare.';
    $('buio').textContent = 'Lo schermo resterà scuro per qualche minuto: è normale.';
    $('resta').style.transform = `scaleX(${totale ? n / totale : 0})`;
  });

  // Il puntatore fermo sotto una finestra appena nata manda un primo movimento senza che nessuno l'abbia toccato.
  let dove = null;
  addEventListener('mousemove', (e) => {
    const qui = `${e.screenX},${e.screenY}`;
    if (dove !== null && dove !== qui) api.gesto();
    dove = qui;
  });
  for (const ev of ['keydown', 'mousedown', 'wheel', 'touchstart']) addEventListener(ev, () => api.gesto(), { passive: true });
  addEventListener('contextmenu', (e) => e.preventDefault());
})();
