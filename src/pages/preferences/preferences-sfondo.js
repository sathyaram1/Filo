// Preferenze → «Sfondo della home» (#2649): sceglie, cambia e toglie l'immagine del token `home.sfondo`.
// L'immagine la riduce SN_IMMAGINI_CHAT qui e la salva il main (src/main/services/sfondoHome.js); qui non si scrive niente.
// Prove: tests/sfondo-home.spec.mjs.
(function () {
  'use strict';

  const TOKEN = 'home.sfondo';
  const { MSG } = window.SN_MSG;
  const Tokens = window.SN_THEME_TOKENS;
  const $ = (id) => document.getElementById(id);
  const sezione = $('sec-sfondo-home');
  if (!sezione || !Tokens) return;
  const anteprima = $('sfondoHomeAnteprima');
  const scegli = $('sfondoHomeScegli');
  const togli = $('sfondoHomeTogli');
  const file = $('sfondoHomeFile');
  const errore = $('sfondoHomeErrore');

  function mostra(tokens) {
    const v = tokens && tokens[TOKEN];
    const rif = Tokens.validate(TOKEN, v) ? v : '';
    anteprima.hidden = !rif;
    anteprima.style.backgroundImage = rif ? `url("${rif}")` : '';
    togli.hidden = !rif;
    scegli.textContent = rif ? 'Cambia immagine' : 'Scegli un\'immagine';
  }

  function dici(frase) {
    errore.textContent = frase || '';
    errore.hidden = !frase;
  }

  function salvato() {
    const hint = $('sfondoHomeHint');
    hint.classList.add('sn-show');
    window.SN_AVVISI.aTempo(hint, 1200, () => hint.classList.remove('sn-show'));
  }

  let inCorso = false;
  async function usa(blob) {
    if (!blob || inCorso) return;
    inCorso = true;
    scegli.setAttribute('aria-busy', 'true');
    dici('');
    try {
      const dataUrl = await window.SN_IMMAGINI_CHAT.perLaChat(blob);
      if (!dataUrl) { dici('Questa immagine non si apre: prova con una foto JPEG, PNG o WebP.'); return; }
      const r = await chrome.runtime.sendMessage({ type: MSG.SFONDO_HOME_IMPOSTA, dataUrl }).catch(() => null);
      if (r && r.ok) { mostra({ [TOKEN]: r.rif }); salvato(); } else dici((r && r.frase) || 'Non sono riuscito a cambiare lo sfondo: riprova.');
    } finally {
      inCorso = false;
      scegli.removeAttribute('aria-busy');
    }
  }

  const apri = () => { file.value = ''; file.click(); };
  scegli.addEventListener('click', apri);
  anteprima.addEventListener('click', apri);
  file.addEventListener('change', () => usa(file.files && file.files[0]));
  togli.addEventListener('click', async () => {
    dici('');
    const r = await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { themeTokens: { [TOKEN]: null } }, tokenModifica: true }).catch(() => null);
    if (r && r.ok) { mostra(r.settings && r.settings.themeTokens); salvato(); } else dici('Non sono riuscito a togliere lo sfondo: riprova.');
  });

  // Un'immagine trascinata sulla sezione vale come scelta: dal computer o da un'altra scheda.
  const immagineDi = (dt) => [...((dt && dt.files) || [])].find((f) => /^image\//i.test(f.type));
  const conImmagine = (e) => [...((e.dataTransfer && e.dataTransfer.items) || [])].some((i) => i.kind === 'file' && /^image\//i.test(i.type));
  sezione.addEventListener('dragover', (e) => {
    if (!conImmagine(e)) return;
    e.preventDefault();
    sezione.classList.add('sfondo-home-sopra');
  });
  sezione.addEventListener('dragleave', (e) => { if (!sezione.contains(e.relatedTarget)) sezione.classList.remove('sfondo-home-sopra'); });
  sezione.addEventListener('drop', (e) => {
    const f = immagineDi(e.dataTransfer);
    sezione.classList.remove('sfondo-home-sopra');
    if (!f) return;
    e.preventDefault();
    e.stopPropagation();
    usa(f);
  });

  // Il tasto destro sulla sezione: le stesse azioni dei suoi bottoni, più Spiega e Chiedi come le altre voci delle Preferenze.
  function vociMenu(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    if (!el || !sezione.contains(el)) return [];
    const I = window.SN_ICONS || {};
    const icona = (n) => (typeof I[n] === 'function' ? I[n](16) : '');
    const voci = [{ type: 'item', icon: icona('image'), label: scegli.textContent, elemento: sezione, onClick: apri }];
    if (!togli.hidden) voci.push({ type: 'item', icon: icona('trash'), label: 'Togli lo sfondo', elemento: sezione, onClick: () => togli.click() });
    const M = window.SN_MENU_IMPOSTAZIONI;
    const S = window.SN_SIDEBAR;
    if (M && M.aiutoAcceso && M.aiutoAcceso() && S && typeof S.chiediDaPagina === 'function') {
      voci.push({ type: 'item', icon: icona('question'), label: 'Spiega cosa fa', elemento: sezione, onClick: () => S.chiediDaPagina('Cosa fa l\'impostazione «Sfondo della home»?', { invia: true }) });
      voci.push({ type: 'item', icon: icona('filoLogo'), label: 'Chiedi a Filo', elemento: sezione, onClick: () => S.chiediDaPagina('Sull\'impostazione «Sfondo della home»:') });
    }
    return voci;
  }
  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  if (!window.SN_VOCI_PAGINA.includes(vociMenu)) window.SN_VOCI_PAGINA.push(vociMenu);

  (async () => {
    try { const r = await chrome.storage.local.get('settings'); mostra(r && r.settings && r.settings.themeTokens); } catch (_) {}
  })();
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === MSG.SETTINGS_UPDATED && msg.settings) mostra(msg.settings.themeTokens);
  });
})();
