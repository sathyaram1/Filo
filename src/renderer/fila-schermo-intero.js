// La fila delle schede a schermo intero (#2097): la fila di sempre (fila-schede.js) in una vista sopra la pagina, con lo
// stato che manda il main. Non decide niente: i gesti tornano al main per id, i menu del tasto destro li apre la shell.
(() => {
  'use strict';
  const api = window.filaSchermoIntero;
  if (!api) return;
  const fila = document.getElementById('fila');
  const schede = document.getElementById('schede');
  const nuova = document.getElementById('nuova');
  const esci = document.getElementById('esci');
  const ICONS = window.SN_ICONS || {};
  const T = window.SN_THEME_TOKENS;
  const TabColor = window.SN_TAB_COLOR;
  nuova.innerHTML = ICONS.plus(16);
  esci.innerHTML = ICONS.restore(14);
  nuova.dataset.tip = window.SN_FILA_SCHEDE.nomeNuova();

  let tokens = {};
  let coloreSchede = TabColor.defaultParams();
  let temaApplicato = '';
  // Vero se qualcosa è cambiato: allora la fila si ridipinge tutta.
  function applicaTema(tema) {
    const chiave = JSON.stringify(tema || null);
    if (!tema || chiave === temaApplicato) return false;
    temaApplicato = chiave;
    tokens = tema.tokens && typeof tema.tokens === 'object' ? tema.tokens : {};
    T.applyToDocument(document, tokens, { shell: true });
    if (tema.tabColor && typeof tema.tabColor === 'object') coloreSchede = TabColor.clampParams(tema.tabColor);
    return true;
  }

  const FILA = window.SN_FILA_SCHEDE.crea({
    striscia: schede,
    azioni: { attiva: api.attiva, chiudi: api.chiudi, sblocca: api.sblocca, muta: api.muta, osserva: api.osserva },
    token: () => tokens,
    parametriColore: () => coloreSchede,
    // A ogni clic il fuoco torna subito alla pagina: qui perderlo non vuol dire che il tasto è stato rilasciato.
    rilascioAlBlur: false,
  });
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => FILA.render({ forza: true })); } catch (_) {}

  api.onStato((s) => {
    if (!s || typeof s !== 'object' || !s.snap) return;
    document.documentElement.toggleAttribute('data-incognito', false);
    if (s.incognito) document.documentElement.dataset.incognito = '1';
    esci.dataset.tip = String(s.esci || '');
    esci.setAttribute('aria-label', esci.dataset.tip);
    const forza = applicaTema(s.tema);
    if (s.entra) FILA.ricomincia();
    FILA.prendi(s.snap);
    FILA.render({ forza });
    if (s.entra) {
      fila.style.animation = 'none';
      void fila.offsetWidth;
      fila.style.animation = '';
    }
  });

  const schedaDi = (t) => (t instanceof Element ? t.closest('.tab[data-id]') : null);
  nuova.addEventListener('click', () => api.nuova());
  esci.addEventListener('click', () => api.esci());

  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const tab = schedaDi(e.target);
    const cosa = tab ? 'scheda' : nuova.contains(e.target) ? 'nuova' : 'fila';
    api.menu(cosa, tab ? tab.dataset.id : '', e.clientX, e.clientY);
  });

  // Il nome di un tasto, e il titolo intero di una scheda solo quando si vede tagliato.
  let attesa = null;
  let sopra = null;
  function ritardo() {
    const ms = T.durataMs(T.effectiveValue('fumetto.ritardo', tokens));
    return Number.isFinite(ms) ? ms : 350;
  }
  function suggerimentoDi(el) {
    if (el.matches('.tab')) {
      const t = el.querySelector('.title');
      return t && t.scrollWidth > t.clientWidth ? t.textContent : '';
    }
    return el.dataset.tip || '';
  }
  function lascia() {
    if (attesa) { clearTimeout(attesa); attesa = null; }
    if (sopra) api.suggerimento('', 0, 0);
    sopra = null;
  }
  document.addEventListener('mouseover', (e) => {
    const el = e.target instanceof Element ? e.target.closest('[data-tip]') : null;
    if (el === sopra) return;
    lascia();
    if (!el) return;
    sopra = el;
    attesa = setTimeout(() => {
      const t = el.isConnected ? suggerimentoDi(el) : '';
      if (!t) return;
      const r = el.getBoundingClientRect();
      api.suggerimento(t, Math.round(r.left + r.width / 2 - 60), Math.round(r.bottom + 6));
    }, ritardo());
  });
  document.addEventListener('mouseleave', lascia);
  document.addEventListener('mousedown', lascia, true);

  window.SN_LINK_SU_SCHEDA?.ascolta(document, { fila, schede, nuova, manda: api.link });
})();
