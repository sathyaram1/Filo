// Un riquadro incorporato che dorme (gli script di Filo partono al primo gesto) dice al main che il puntatore è su di
// lui: una combinazione di tasti delle icone (#2556) deve trovarlo anche se nessuno ci ha ancora cliccato.
// Svegliato, continua src/content/combinazioni.js, che da qui prende l'ultimo punto.

module.exports = function puntatoreNelRiquadro({ invia, sveglio }) {
  const qui = { dentro: false, x: 0, y: 0 };
  globalThis.__snPuntatoreNelRiquadro = qui;
  const sotto = (e) => /^i?frame$/i.test((e.target && e.target.tagName) || '');
  const passa = (e) => {
    if (sveglio() || !e.isTrusted) return;
    qui.x = e.clientX;
    qui.y = e.clientY;
    const dentro = !sotto(e);
    if (qui.dentro === dentro) return;
    qui.dentro = dentro;
    if (dentro) invia({ type: 'combinazioni_stato', puntatore: true });
  };
  const esce = (e) => {
    if (sveglio() || !e.isTrusted || e.relatedTarget || !qui.dentro) return;
    qui.dentro = false;
    invia({ type: 'combinazioni_stato', puntatore: false });
  };
  for (const t of ['mousemove', 'mouseover']) window.addEventListener(t, passa, { capture: true, passive: true });
  window.addEventListener('mouseout', esce, { capture: true, passive: true });
};
