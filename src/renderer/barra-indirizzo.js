// Il campo dell'indirizzo sopra la scheda (#1476.1): mostra e seleziona quello che il main gli manda. Dove si va, quando
// si chiude e chi ha la tastiera lo decide il main (src/main/barraIndirizzo.js).
(() => {
  'use strict';
  const api = window.barraIndirizzo;
  if (!api) return;
  const root = document.documentElement;
  const campo = document.getElementById('indirizzo');
  const scuroDiSistema = matchMedia('(prefers-color-scheme: dark)');
  let giro = 0;
  let mostrato = '';
  let tema = { theme: 'system', tokens: {} };

  function applicaTema(t, vars) {
    if (t && typeof t === 'object') tema = t;
    const scuro = tema.theme === 'dark' || (tema.theme !== 'light' && scuroDiSistema.matches);
    root.dataset.snTheme = scuro ? 'dark' : 'light';
    try { window.SN_THEME_TOKENS?.applyToDocument(document, tema.tokens || {}); } catch (_) {}
    for (const [k, v] of Object.entries(vars || {})) root.style.setProperty(k, String(v));
  }
  scuroDiSistema.addEventListener('change', () => applicaTema());

  function seleziona() {
    campo.focus();
    campo.select();
    // Un indirizzo lungo si guarda dall'inizio: lì c'è il sito.
    campo.scrollLeft = 0;
  }

  api.onStato((s) => {
    if (!s || typeof s !== 'object') return;
    giro = Number(s.giro) || 0;
    applicaTema(s.tema, s.vars);
    // L'indirizzo nuovo della pagina può incrociare la prima lettera battuta: vince la lettera.
    if (!s.apertura && campo.value !== mostrato) return;
    mostrato = typeof s.url === 'string' ? s.url : '';
    campo.value = mostrato;
    seleziona();
    if (s.apertura) {
      campo.classList.remove('entra');
      void campo.offsetWidth;
      campo.classList.add('entra');
    }
    api.pronta(giro);
  });
  api.onTema((d) => applicaTema(d && d.tema, d && d.vars));
  api.onSeleziona(seleziona);
  api.onSvuota(() => { campo.value = ''; });

  campo.addEventListener('input', () => api.usata(giro, true));
  campo.addEventListener('copy', () => api.usata(giro, false));
  campo.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    api.vai(giro, campo.value);
  });
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!e.isTrusted) return;
    api.menu(giro, e.clientX, e.clientY, campo.selectionEnd > campo.selectionStart);
  });
})();
