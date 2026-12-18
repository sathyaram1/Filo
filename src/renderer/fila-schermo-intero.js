// Disegna la fila delle schede a schermo intero (#2097) con lo stato che manda il main: icona, titolo, X, + e uscita.
// Non decide niente: i gesti tornano al main per id, i menu del tasto destro li apre la shell.
(() => {
  'use strict';
  const api = window.filaSchermoIntero;
  if (!api) return;
  const root = document.documentElement;
  const fila = document.getElementById('fila');
  const schede = document.getElementById('schede');
  const nuova = document.getElementById('nuova');
  const esci = document.getElementById('esci');
  const ICONS = window.SN_ICONS || {};
  const icona = (nome, px) => (typeof ICONS[nome] === 'function' ? ICONS[nome](px) : '');
  nuova.innerHTML = icona('plus', 16);
  esci.innerHTML = icona('restore', 14);
  let tema = 'system';
  let tokens = {};

  function applicaTema(t) {
    tema = (t && typeof t.theme === 'string' && t.theme) || 'system';
    tokens = (t && t.tokens && typeof t.tokens === 'object') ? t.tokens : {};
    const scuro = tema === 'dark' || (tema !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.snTheme = scuro ? 'dark' : 'light';
    try { window.SN_THEME_TOKENS?.applyToDocument(document, tokens); } catch (_) {}
  }
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applicaTema({ theme: tema, tokens })); } catch (_) {}

  function nomina(el, nome) {
    el.dataset.tip = nome;
    el.setAttribute('aria-label', nome);
  }

  function disegna(s) {
    const elenco = Array.isArray(s.schede) ? s.schede : [];
    const nomi = s.nomi || {};
    nomina(nuova, String(nomi.nuova || 'Nuova scheda'));
    nomina(esci, String(nomi.esci || ''));
    const frammento = document.createDocumentFragment();
    for (const t of elenco) {
      const el = document.createElement('div');
      el.className = 'tab' + (t.id === s.attiva ? ' active' : '');
      el.dataset.id = String(t.id);
      el.setAttribute('role', 'tab');
      el.setAttribute('aria-selected', t.id === s.attiva ? 'true' : 'false');
      let ico;
      if (t.carica) { ico = document.createElement('span'); ico.className = 'spinner'; }
      else if (/^data:image\//.test(String(t.icona || ''))) { ico = document.createElement('img'); ico.className = 'favicon'; ico.alt = ''; ico.src = t.icona; }
      else { ico = document.createElement('span'); ico.className = 'favicon senza-icona'; }
      const titolo = document.createElement('span');
      titolo.className = 'title';
      titolo.textContent = String(t.titolo || '');
      el.append(ico, titolo);
      if (!t.bloccata) {
        const x = document.createElement('button');
        x.className = 'close';
        x.innerHTML = icona('close', 12);
        nomina(x, String(nomi.chiudi || 'Chiudi'));
        el.append(x);
      }
      frammento.append(el);
    }
    schede.replaceChildren(frammento);
    const attiva = schede.querySelector('.tab.active');
    if (attiva) attiva.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  api.onStato((s) => {
    if (!s || typeof s !== 'object') return;
    applicaTema(s.tema);
    for (const [k, v] of Object.entries(s.vars || {})) {
      if (/^--sn-[a-z-]+$/.test(k) && /^[0-9.]+$/.test(String(v))) root.style.setProperty(k, String(v));
    }
    disegna(s);
    if (s.entra) {
      fila.style.animation = 'none';
      void fila.offsetWidth;
      fila.style.animation = '';
    }
  });

  const schedaDi = (t) => (t instanceof Element ? t.closest('.tab[data-id]') : null);

  // Si attiva alla pressione, come la fila della shell; la X e il clic centrale chiudono.
  schede.addEventListener('mousedown', (e) => {
    const tab = schedaDi(e.target);
    if (!tab || e.button !== 0 || e.target.closest('.close')) return;
    api.attiva(tab.dataset.id);
  });
  schede.addEventListener('click', (e) => {
    const x = e.target instanceof Element ? e.target.closest('.close') : null;
    const tab = schedaDi(e.target);
    if (x && tab) api.chiudi(tab.dataset.id);
  });
  schede.addEventListener('auxclick', (e) => {
    const tab = schedaDi(e.target);
    if (tab && e.button === 1) { e.preventDefault(); api.chiudi(tab.dataset.id, 'clic_centrale'); }
  });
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
    const T = window.SN_THEME_TOKENS;
    const ms = T && T.durataMs ? T.durataMs(T.effectiveValue('fumetto.ritardo', tokens)) : NaN;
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
    const el = e.target instanceof Element ? (e.target.closest('[data-tip]') || schedaDi(e.target)) : null;
    if (el === sopra) return;
    lascia();
    if (!el) return;
    sopra = el;
    const t = suggerimentoDi(el);
    if (!t) return;
    attesa = setTimeout(() => {
      const r = el.getBoundingClientRect();
      api.suggerimento(t, Math.round(r.left + r.width / 2 - 60), Math.round(r.bottom + 6));
    }, ritardo());
  });
  document.addEventListener('mouseleave', lascia);
  document.addEventListener('mousedown', lascia, true);

  window.SN_LINK_SU_SCHEDA?.ascolta(document, { fila, schede, nuova, manda: api.link });
})();
