// Disegna la scheda «Porta qui le password» (#4261): domanda, passi, esito. Non decide niente e non vede mai una password:
// i gesti tornano al main con la fase in cui sono nati, e lì si rifanno i controlli.
(() => {
  'use strict';
  const api = window.portaPassword;
  if (!api) return;
  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);
  const CIFRATE = 'Scritte in un codice che si rilegge solo su questo computer e col tuo accesso.';
  let tema = 'system';
  let stato = { fase: '' };
  let disegnato = '';

  function applicaTema(t) {
    tema = (t && typeof t.theme === 'string' && t.theme) || 'system';
    const scuro = tema === 'dark' || (tema !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.snTheme = scuro ? 'dark' : 'light';
    try { window.SN_THEME_TOKENS?.applyToDocument(document, (t && t.tokens) || {}); } catch (_) {}
  }
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applicaTema({ theme: tema })); } catch (_) {}

  const fai = (nome, altro) => api.gesto({ fai: nome, fase: stato.fase, ...altro });
  function crea(tag, classe, testo) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (testo !== undefined) el.textContent = testo;
    return el;
  }
  // Solo un clic dell'utente vale: la scheda non si preme da uno script.
  function tasto(testo, classe, nome, altro) {
    const b = crea('button', classe, testo);
    b.type = 'button';
    b.addEventListener('click', (e) => { if (e.isTrusted) fai(nome, altro); });
    return b;
  }

  function righeDomanda(s) {
    const ultima = crea('div', 'riga');
    const em = crea('em', '', 'cifrate');
    em.title = CIFRATE;
    em.tabIndex = 0;
    ultima.append('Restano su questo computer, ', em, `. ${s.coda || ''}`);
    return [...s.righe.map((t) => crea('div', 'riga', t)), ultima];
  }

  function righeCorso(s) {
    const p = crea('div', 'passo');
    const r = crea('span', 'rotella');
    r.setAttribute('aria-hidden', 'true');
    p.append(r, crea('span', '', s.passo));
    return s.nota ? [p, crea('div', 'riga', s.nota)] : [p];
  }

  function righeConto(s) {
    return s.parti.map((x) => {
      const el = x.quali ? tasto(x.testo, 'riga conto', 'quali', { quali: x.quali }) : crea('div', 'riga', x.testo);
      if (x.titolo) el.title = x.titolo;
      return el;
    });
  }

  function scelta(x, i) {
    const b = tasto('', 'scelta', 'scelta', { i });
    b.setAttribute('role', 'checkbox');
    b.setAttribute('aria-checked', x.scelta ? 'true' : 'false');
    b.append(crea('span', '', x.testo));
    b.title = x.testo;
    return b;
  }

  function tasti(s) {
    if (s.fase === 'domanda') {
      const si = tasto('Portale qui', 'tasto pieno', 'si');
      si.disabled = !s.pronta;
      return [si, tasto('Non ora', 'tasto', 'no')];
    }
    if (s.fase === 'corso') {
      return [...(s.guida ? [tasto('Riapri la pagina', 'tasto', 'riapri'), tasto('Scegli il file', 'tasto', 'scegli')] : []), tasto('Annulla', `tasto${s.guida ? ' lontano' : ''}`, 'no')];
    }
    return [
      ...(s.riprova ? [tasto('Riprova', 'tasto pieno', 'riprova')] : []),
      tasto('Chiudi', 'tasto', 'no'),
      ...(s.cestina ? [tasto('Sposta nel cestino', 'tasto', 'cestina')] : []),
      ...(s.indietro ? [tasto('Annulla importazione', 'tasto lontano', 'indietro')] : []),
    ];
  }

  function disegna(s) {
    stato = s;
    applicaTema(s.tema);
    const chiave = JSON.stringify({ ...s, tema: 0 });
    if (chiave === disegnato) return;
    disegnato = chiave;
    const aFuoco = [...document.querySelectorAll('button')].indexOf(document.activeElement);
    $('testo').replaceChildren(...(s.fase === 'domanda' ? righeDomanda(s) : s.fase === 'corso' ? righeCorso(s) : righeConto(s)));
    const scelte = s.fase === 'domanda' ? s.scelte || [] : [];
    $('scelte').replaceChildren(...scelte.map(scelta));
    $('scelte').hidden = !scelte.length;
    $('tasti').replaceChildren(...tasti(s));
    const ora = aFuoco >= 0 && s.fase === 'domanda' ? document.querySelectorAll('button')[aFuoco] : null;
    if (ora) ora.focus();
    misura();
  }

  function misura() {
    const el = $('scheda');
    el.style.maxHeight = 'none';
    api.misura(Math.ceil(el.getBoundingClientRect().height));
    el.style.maxHeight = '';
  }

  api.onStato((s) => { if (s && typeof s === 'object' && s.fase) disegna(s); });
  // La larghezza arriva con la prima posa: il testo va a capo, e l'altezza cambia.
  window.addEventListener('resize', () => { if (stato.fase) misura(); });
  document.addEventListener('keydown', (e) => { if (e.isTrusted && e.key === 'Escape') { e.preventDefault(); fai('no'); } });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // Il file salvato altrove si può anche trascinare qui.
  const aspettaFile = () => stato.fase === 'corso' && stato.guida;
  document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.toggle('sopra', aspettaFile()); });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('sopra'); });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    document.body.classList.remove('sopra');
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (f && aspettaFile()) api.file(stato.fase, f);
  });
})();
