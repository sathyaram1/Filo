// Preferenze → «Sfondo della home» (#2649, #3498): sceglie, cambia e toglie l'immagine del token `home.sfondo`, a mano o a
// parole, e mostra il carosello. Qui non si scrive niente: src/main/services/handlers/sfondoHome.js.
// Prove: tests/sfondo-home.spec.mjs, tests/sfondo-a-parole.spec.mjs.
(function () {
  'use strict';

  const TOKEN = 'home.sfondo';
  const { MSG } = window.SN_MSG;
  const Tokens = window.SN_THEME_TOKENS;
  const Sfondo = window.SN_SFONDO_HOME;
  const Foto = window.SN_IMMAGINI_RISPOSTA;
  const Proposte = window.SN_SFONDO_PROPOSTE;
  const $ = (id) => document.getElementById(id);
  const sezione = $('sec-sfondo-home');
  if (!sezione || !Tokens) return;
  const anteprima = $('sfondoHomeAnteprima');
  const scegli = $('sfondoHomeScegli');
  const togli = $('sfondoHomeTogli');
  const file = $('sfondoHomeFile');
  const errore = $('sfondoHomeErrore');

  let attuale = '';
  function mostra(tokens) {
    const v = tokens && tokens[TOKEN];
    const rif = Tokens.validate(TOKEN, v) ? v : '';
    attuale = rif;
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

  async function manda(msg, seNo) {
    const r = await chrome.runtime.sendMessage(msg).catch(() => null);
    if (r && r.ok) return r;
    dici((r && r.frase) || seNo);
    return null;
  }

  // Un'immagine che Filo ha già (`voce`: una miniatura trascinata, una del carosello) non si ricodifica.
  async function usaVoce(voce) {
    dici('');
    if (!voce.sfondo && (voce.originale || voce.file)) aspetta('Prendo la foto a tutto schermo…');
    const r = await manda({ type: MSG.SFONDO_HOME_IMPOSTA, voce }, 'Non sono riuscito a cambiare lo sfondo: riprova.');
    if (!chiedendo) aspetta('');
    if (r && r.rif) { mostra({ [TOKEN]: r.rif }); salvato(); }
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
      const r = await manda({ type: MSG.SFONDO_HOME_IMPOSTA, dataUrl }, 'Non sono riuscito a cambiare lo sfondo: riprova.');
      if (r) { mostra({ [TOKEN]: r.rif }); salvato(); }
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

  // ── A parole ────────────────────────────────────────────────────────────

  const parole = $('sfondoHomeParole');
  const metti = $('sfondoHomeMetti');
  const stato = $('sfondoHomeStato');
  const proposte = $('sfondoHomeProposte');

  function aspetta(frase) {
    stato.replaceChildren();
    stato.hidden = !frase;
    if (!frase) return;
    const rotella = document.createElement('span');
    rotella.className = 'sn-rinomina-rotella';
    stato.append(rotella, frase);
  }
  function cosaFa(azione) {
    const attesa = window.SN_PREF_IMMAGINI.attesaSfondo();
    return {
      IMMAGINI_WEB: 'Cerco sul web…',
      GENERA_IMMAGINE: attesa ? `Disegno lo sfondo, di solito in ${attesa}…` : 'Disegno lo sfondo…',
      CERCA_FOTO: 'Guardo fra le tue foto…',
    }[azione.type] || 'Preparo il carosello…';
  }

  // Quello che si scrive resta anche se la pagina si ricarica o si chiude, finché non è diventato uno sfondo.
  const BOZZA = 'preferenze:sfondoHomeParole';
  function bozza(v) { try { if (v) localStorage.setItem(BOZZA, v); else localStorage.removeItem(BOZZA); } catch (_) {} }
  try { parole.value = parole.value || localStorage.getItem(BOZZA) || ''; } catch (_) {}
  parole.addEventListener('input', () => bozza(parole.value));

  let chiedendo = false;
  async function aParole(testo) {
    if (chiedendo || !testo) return;
    chiedendo = true;
    metti.disabled = true;
    let nota = '';
    dici('');
    const seNo = 'Non sono riuscito a mettere lo sfondo: riprova.';
    try {
      aspetta('Penso a dove prenderlo…');
      let r = await manda({ type: MSG.SFONDO_A_PAROLE, testo }, seNo);
      let confermata = false;
      while (r && r.azione) {
        aspetta(cosaFa(r.azione));
        r = await chrome.runtime.sendMessage({ type: MSG.SFONDO_A_PAROLE, testo, azione: r.azione, confermata }).catch(() => null);
        if (!r || !r.conferma) break;
        aspetta('');
        confermata = await window.SN_CONFIRM_UI.confirm({ title: 'Filo chiede conferma', text: r.conferma.testo, parti: r.conferma.parti, guardiano: r.conferma.guardiano });
        if (!confermata) return;
      }
      // Il primo passo ha già detto perché si è fermato.
      if (!r && !errore.hidden) return;
      if (!r || !r.ok) dici((r && r.frase) || seNo);
      if (!r) return;
      // Le immagini trovate restano da cliccare anche quando lo sfondo non è cambiato.
      if (r.ok || (r.immagini || []).length) proposte.innerHTML = Foto.html({ voci: (r.immagini || []).map((v) => ({ ...v, sfondo: true })) });
      if (!r.ok) return;
      nota = r.avviso || '';
      if (parole.value.trim() === testo) bozza('');
      salvato();
    } finally {
      aspetta('');
      if (nota) { stato.textContent = nota; stato.hidden = false; }
      chiedendo = false;
      metti.disabled = false;
    }
  }
  $('sfondoHomeRichiesta').addEventListener('submit', (e) => { e.preventDefault(); aParole(parole.value.trim()); });
  Foto.aggancia(proposte, { sfondo: Proposte.metti, apriPagina: (url) => window.open(url, '_blank', 'noopener') });
  Proposte.init();

  // ── Il carosello ────────────────────────────────────────────────────────

  const giro = $('sfondoHomeGiro');
  const elenco = $('sfondoHomeImmagini');
  $('sfondoHomeOgni').append(...Sfondo.OGNI.map((o) => new Option(o.nome, o.id)));

  const togliDalGiro = (src) => { dici(''); return manda({ type: MSG.SFONDO_CAROSELLO, fai: 'togli', src }, 'Non sono riuscito a toglierla dal carosello: riprova.'); };
  function voceDelGiro(i) {
    const div = document.createElement('div');
    div.className = 'sfondo-home-voce';
    div.dataset.src = i.src;
    const img = document.createElement('img');
    img.src = i.src;
    img.alt = i.titolo || 'Immagine del carosello';
    img.tabIndex = 0;
    img.setAttribute('role', 'button');
    img.dataset.tip = Foto.fumetto({ ...i, sfondo: true }) || 'Metti come sfondo';
    const metti = () => usaVoce({ ...i, sfondo: true });
    img.addEventListener('click', metti);
    img.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); metti(); }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); togliDalGiro(i.src); }
    });
    const via = document.createElement('button');
    via.type = 'button';
    via.textContent = '×';
    via.dataset.tip = 'Togli dal carosello';
    via.setAttribute('aria-label', 'Togli dal carosello');
    via.addEventListener('click', () => togliDalGiro(i.src));
    div.append(img, via);
    return div;
  }
  let disegnate = '';
  function mostraGiro(settings) {
    const g = Sfondo.giro(settings && settings.caroselloSfondo);
    giro.hidden = !g.immagini.length;
    const adesso = JSON.stringify(g.immagini);
    if (adesso !== disegnate) { disegnate = adesso; elenco.replaceChildren(...g.immagini.map(voceDelGiro)); }
    for (const v of elenco.children) v.firstChild.setAttribute('aria-pressed', String(v.dataset.src === Sfondo.sfondoDi(settings)));
    $('sfondoHomeFermo').textContent = Sfondo.inMoto(settings) ? ''
      : g.immagini.length < 2 ? 'Con una sola immagine lo sfondo non cambia.' : 'Fermo: lo sfondo di adesso non è fra queste. Clicca un\'immagine per ripartire.';
  }

  // ── Trascinamento ───────────────────────────────────────────────────────

  // Un'immagine trascinata sulla sezione vale come scelta: dal computer, da un'altra scheda o dalla chat.
  const immagineDi = (dt) => [...((dt && dt.files) || [])].find((f) => /^image\//i.test(f.type));
  const voceDi = (dt) => {
    const img = new DOMParser().parseFromString((dt && dt.getData('text/html')) || '', 'text/html').querySelector('img');
    const src = (img && img.getAttribute('src')) || '';
    return Tokens.eImmagine(src) ? Foto.voceDi(img) || { src } : null;
  };
  const conImmagine = (e) => [...((e.dataTransfer && e.dataTransfer.items) || [])].some((i) => (i.kind === 'file' && /^image\//i.test(i.type)) || i.type === 'text/html');
  sezione.addEventListener('dragover', (e) => {
    if (!conImmagine(e)) return;
    e.preventDefault();
    sezione.classList.add('sfondo-home-sopra');
  });
  sezione.addEventListener('dragleave', (e) => { if (!sezione.contains(e.relatedTarget)) sezione.classList.remove('sfondo-home-sopra'); });
  sezione.addEventListener('drop', (e) => {
    const f = immagineDi(e.dataTransfer);
    const voce = voceDi(e.dataTransfer);
    sezione.classList.remove('sfondo-home-sopra');
    if (!f && !voce) return;
    e.preventDefault();
    e.stopPropagation();
    if (voce) usaVoce(voce); else usa(f);
  });

  // ── Tasto destro ────────────────────────────────────────────────────────

  // Le stesse azioni dei bottoni della sezione, più Spiega e Chiedi come le altre voci delle Preferenze.
  function vociMenu(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    if (!el || !sezione.contains(el) || proposte.contains(el) || el === parole) return [];
    const I = window.SN_ICONS || {};
    const icona = (n) => (typeof I[n] === 'function' ? I[n](16) : '');
    const nelGiro = el.closest('.sfondo-home-voce');
    const voci = [];
    if (nelGiro) {
      const { src } = nelGiro.dataset;
      voci.push({ type: 'item', icon: icona('image'), label: 'Metti come sfondo', elemento: nelGiro, onClick: () => nelGiro.firstChild.click() });
      voci.push({ type: 'item', icon: icona('trash'), label: 'Togli dal carosello', elemento: nelGiro, onClick: () => togliDalGiro(src) });
    } else {
      voci.push({ type: 'item', icon: icona('image'), label: scegli.textContent, elemento: sezione, onClick: apri });
      if (attuale && ![...elenco.children].some((v) => v.dataset.src === attuale)) {
        voci.push({ type: 'item', icon: icona('plus'), label: 'Aggiungi al carosello', elemento: sezione, onClick: () => { dici(''); manda({ type: MSG.SFONDO_CAROSELLO, fai: 'aggiungi', voce: { src: attuale } }, 'Non sono riuscito ad aggiungerla al carosello: riprova.'); } });
      }
      if (!togli.hidden) voci.push({ type: 'item', icon: icona('trash'), label: 'Togli lo sfondo', elemento: sezione, onClick: () => togli.click() });
    }
    if (!giro.hidden) voci.push({ type: 'item', icon: icona('trash'), label: 'Svuota il carosello', elemento: sezione, onClick: () => { dici(''); manda({ type: MSG.SFONDO_CAROSELLO, fai: 'spegni' }, 'Non sono riuscito a svuotare il carosello: riprova.'); } });
    const M = window.SN_MENU_IMPOSTAZIONI;
    const S = window.SN_SIDEBAR;
    if (!nelGiro && M && M.aiutoAcceso && M.aiutoAcceso() && S && typeof S.chiediDaPagina === 'function') {
      voci.push({ type: 'item', icon: icona('question'), label: 'Spiega cosa fa', elemento: sezione, onClick: () => S.chiediDaPagina('Cosa fa l\'impostazione «Sfondo della home»?', { invia: true }) });
      voci.push({ type: 'item', icon: icona('filoLogo'), label: 'Chiedi a Filo', elemento: sezione, onClick: () => S.chiediDaPagina('Sull\'impostazione «Sfondo della home»:') });
    }
    return voci;
  }
  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  if (!window.SN_VOCI_PAGINA.includes(vociMenu)) window.SN_VOCI_PAGINA.push(vociMenu);

  const aggiorna = (settings) => { mostra(settings && settings.themeTokens); mostraGiro(settings); };
  (async () => {
    try { const r = await chrome.storage.local.get('settings'); aggiorna(r && r.settings); } catch (_) {}
  })();
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === MSG.SETTINGS_UPDATED && msg.settings) aggiorna(msg.settings);
  });
})();
