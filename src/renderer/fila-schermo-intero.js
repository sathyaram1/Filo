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
  window.SN_FILA_SCHEDE.cimaAiPulsanti(document);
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
    azioni: { attiva: api.attiva, chiudi: api.chiudi, sblocca: api.sblocca, muta: api.muta, ascolto: api.ascolto, osserva: api.osserva },
    token: () => tokens,
    parametriColore: () => coloreSchede,
    // A ogni clic il fuoco torna subito alla pagina: qui perderlo non vuol dire che il tasto è stato rilasciato.
    rilascioAlBlur: false,
  });
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => FILA.render({ forza: true })); } catch (_) {}

  api.onStato((s) => {
    if (!s || typeof s !== 'object' || !s.snap) return;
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
    const cosa = tab ? 'scheda' : nuova.contains(e.target) ? 'nuova' : window.SN_MENU_FILA.menuPer(e.target);
    api.menu(cosa, tab ? tab.dataset.id : '', e.clientX, e.clientY);
  });

  window.SN_NOMI_TASTI.collega(document, {
    mostra: api.suggerimento,
    nascondi: () => api.suggerimento('', 0, 0),
    token: () => tokens,
    // Il titolo intero di una scheda solo quando si vede tagliato: qui non c'è la carta dell'anteprima che lo dice.
    testo: (el) => {
      if (!el.matches('.tab')) return el.dataset.tip || '';
      const t = el.querySelector('.title');
      return t && t.scrollWidth > t.clientWidth ? t.textContent : '';
    },
  });

  window.SN_LINK_SU_SCHEDA?.ascolta(document, { fila, schede, nuova, manda: api.link });
})();
