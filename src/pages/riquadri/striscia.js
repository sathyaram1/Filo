// La striscia del lavoro fuori da Filo (#782): mostra lo stato che manda il main e gli rimanda solo lo stop. I testi
// vengono da un'altra applicazione: si scrivono come testo, mai come markup.
(() => {
  const api = window.filoStriscia;
  const $ = (id) => document.getElementById(id);
  const striscia = $('striscia');
  const ferma = $('ferma');
  const stop = window.SN_ICONS && window.SN_ICONS.stop;
  ferma.innerHTML = typeof stop === 'function' ? stop(16) : '';
  ferma.title = 'Ferma';

  function applicaTema(t) {
    const tema = (t && typeof t.theme === 'string' && t.theme) || 'system';
    const scuro = tema === 'dark' || (tema !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.snTheme = scuro ? 'dark' : 'light';
    try { window.SN_THEME_TOKENS?.applyToDocument(document, (t && t.tokens) || {}); } catch (_) {}
  }

  let tema = null;
  function mostra(s) {
    tema = s.tema || tema;
    applicaTema(tema);
    const n = Number(s.passo) || 0;
    const testo = String(s.testo || '');
    const app = String(s.applicazione || '');
    const intero = app && !testo.includes(app) ? `${testo} · ${app}` : testo;
    striscia.classList.toggle('fermata', !!s.fermato);
    $('passo').textContent = s.fermato ? `Fermato al passo ${n}` : `Passo ${n}`;
    $('azione').textContent = intero;
    $('azione').title = intero;
    // Il tasto dello stop si legge senza passarci sopra: serve proprio quando si sta lavorando in un'altra finestra.
    const tasto = String(s.tasto || '');
    $('tasto').textContent = tasto;
    $('tasto').hidden = !tasto || !!s.fermato;
    ferma.title = tasto ? `Ferma · ${tasto}` : 'Ferma';
  }

  ferma.addEventListener('click', () => {
    striscia.classList.add('fermata');
    api.ferma();
  });
  api.suStato(mostra);
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applicaTema(tema)); } catch (_) {}
})();
