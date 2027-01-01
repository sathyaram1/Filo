// Disegna sotto il campo di un sito le righe che il main gli manda: email dell'account (#1124) e dati salvati (#1762). Non
// decide niente: la scelta e il tasto destro tornano al main, che riempie il campo e rifà i controlli. Mai una password qui.
(() => {
  'use strict';
  const api = window.propostaEmail;
  if (!api) return;
  const root = document.documentElement;
  const riquadro = document.getElementById('riquadro');
  let giro = 0;
  let tema = 'system';
  let disegnate = '';

  function applicaTema(t) {
    tema = (t && typeof t.theme === 'string' && t.theme) || 'system';
    const scuro = tema === 'dark' || (tema !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.snTheme = scuro ? 'dark' : 'light';
    try { window.SN_THEME_TOKENS?.applyToDocument(document, (t && t.tokens) || {}); } catch (_) {}
  }
  try {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applicaTema({ theme: tema }));
  } catch (_) {}

  // La larghezza che serve alle righe intere e l'altezza del riquadro: la vista si fa grande così.
  function misura() {
    riquadro.style.width = 'max-content';
    const w = Math.ceil(riquadro.getBoundingClientRect().width);
    riquadro.style.width = '';
    const h = Math.ceil(riquadro.getBoundingClientRect().height);
    api.misura(giro, w, h);
  }

  const pezzo = (classe, testo) => {
    const s = document.createElement('span');
    s.className = classe;
    s.textContent = testo;
    return s;
  };

  function riga(r) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'voce';
    b.dataset.tipo = r.tipo;
    b.tabIndex = -1;
    b.setAttribute('role', 'option');
    b.setAttribute('aria-label', [r.testo, r.dettaglio].filter(Boolean).join(', '));
    const ico = pezzo('ico', '');
    ico.setAttribute('aria-hidden', 'true');
    try { ico.innerHTML = window.SN_ICONS[r.icona](16); } catch (_) {}
    const testo = pezzo('testo', r.testo);
    if (r.tipo === 'email') { b.id = 'voce'; testo.id = 'email'; }
    b.append(ico, testo);
    if (r.dettaglio) b.append(pezzo('dettaglio', r.dettaglio));
    if (r.mai) {
      const x = pezzo('mai', '');
      x.title = r.mai;
      x.setAttribute('role', 'button');
      x.setAttribute('aria-label', r.mai);
      try { x.innerHTML = window.SN_ICONS.close(14); } catch (_) {}
      b.append(x);
    }
    return b;
  }

  const righe = () => Array.from(riquadro.children);

  api.onStato((s) => {
    if (!s || typeof s !== 'object') return;
    const n = Number(s.giro) || 0;
    if (n < giro) return;
    giro = n;
    applicaTema(s.tema);
    const lista = Array.isArray(s.righe) ? s.righe : [];
    // Si ridisegna solo se le righe cambiano: muovere l'evidenza non deve far tremare l'elenco.
    const chiave = JSON.stringify(lista);
    if (chiave !== disegnate) {
      disegnate = chiave;
      riquadro.replaceChildren(...lista.map(riga));
    }
    righe().forEach((b, i) => {
      const attiva = i === s.evidenziata;
      b.classList.toggle('attiva', attiva);
      b.setAttribute('aria-selected', attiva ? 'true' : 'false');
    });
    riquadro.hidden = !lista.length;
    const scelta = righe()[s.evidenziata];
    if (scelta) scelta.scrollIntoView({ block: 'nearest' });
    misura();
  });

  const indice = (e) => righe().indexOf(e.target.closest && e.target.closest('.voce'));

  riquadro.addEventListener('click', (e) => {
    const i = indice(e);
    if (!e.isTrusted || e.button !== 0 || i < 0) return;
    if (e.target.closest('.mai')) api.mai(giro, i); else api.scegli(giro, i);
  });
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const i = indice(e);
    if (e.isTrusted && i >= 0) api.menu(giro, e.clientX, e.clientY, i);
  });
})();
