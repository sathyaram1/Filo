// Pagina Sicurezza, la cronologia degli appunti (#256): la porta che c'è sempre, mentre il menu «Incolla» vive solo in
// un campo di testo. L'interruttore lo salva security.js; qui la lista, chi la pota e cosa ci entra (#2557).
// Prove: tests/clipboard-history-*.spec.mjs, tests/appunti-interruttore-e-nascoste.spec.mjs, tests/appunti-altri-programmi.spec.mjs.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const I18n = window.SN_I18N;
  const $ = (id) => document.getElementById(id);

  // Chiave ed etichetta le decide il modulo condiviso: la stessa regola vale nel menu e in chi tiene la cronologia.
  const Clip = window.SN_CLIPBOARD;
  const clipKey = (entry) => Clip.chiave(entry);
  const clipLabel = (entry) => Clip.etichetta(entry);

  let mostraAvviso = () => {};

  function showClipHint(text, isError) {
    const hint = $('sec-clip-hint');
    hint.textContent = text;
    hint.classList.toggle('sn-error', !!isError);
    mostraAvviso(hint, 2500);
  }

  // Quante voci vive mostra la ricerca, o null senza ricerca: la conferma di svuotare ne parla solo se c'è davvero.
  let clipVisibili = null;

  function applyClipFilter() {
    const q = ($('sec-clip-search').value || '').trim().toLowerCase();
    const righe = $('sec-clip-list').querySelectorAll('.sn-clip-item');
    let aSchermo = 0;
    let vive = 0;
    for (const r of righe) {
      const match = !q || (r.dataset.snSearch || '').includes(q);
      r.style.display = match ? '' : 'none';
      if (!match) continue;
      aSchermo++;
      if (!r.classList.contains('sn-clip-gone')) vive++;
    }
    clipVisibili = q ? vive : null;
    const nessuno = righe.length > 0 && aSchermo === 0;
    $('sec-clip-noresults').style.display = nessuno ? '' : 'none';
  }

  // Finché il puntatore è dentro la lista nessuna riga cambia posto: la voce tolta resta barrata, le liste nuove
  // aspettano. Ricompattando subito, il secondo clic di un doppio clic portava via la voce vicina.
  let vociCorrenti = [];      // quelle che la lista mostra: le voci in vista, e le nascoste se si è chiesto di vederle
  let nascoste = [];          // tolte dalla vista chiedendolo a Filo (#1257)
  let mostraNascoste = false;
  let inAttesa = null;
  let puntatoreDentro = false;

  function segnaTolta(row, scritta) {
    row.classList.add('sn-clip-gone');
    const copia = row.querySelector('.sn-clip-copy');
    copia.disabled = true;
    copia.title = scritta;
    for (const b of row.querySelectorAll('.sn-clip-remove')) {
      b.disabled = true;
      b.title = '';
    }
    row.querySelector('.sn-clip-togli').textContent = scritta;
  }

  function segnaSparite(entries) {
    const vive = new Map(entries.map((e) => [clipKey(e), e]));
    const aParte = new Set(nascoste.map(clipKey));
    for (const row of $('sec-clip-list').querySelectorAll('.sn-clip-item')) {
      if (row.classList.contains('sn-clip-gone')) continue;
      const e = vive.get(row.dataset.snKey);
      if (e) segnaNascosta(row, !!e.nascosta);
      else segnaTolta(row, I18n.t(aParte.has(row.dataset.snKey) ? 'security_clipboard_hidden' : 'security_clipboard_gone'));
    }
  }

  // Il posto di «Rimetti» resta anche dopo averlo premuto: «Rimuovi» accanto non scivola sotto il secondo clic.
  function segnaNascosta(row, si) {
    row.classList.toggle('sn-clip-hidden-item', si);
    const rimetti = row.querySelector('.sn-clip-rimetti');
    if (rimetti) rimetti.style.visibility = si ? '' : 'hidden';
  }

  // Sotto la lista e mai sopra: una riga in più in cima sposterebbe di nuovo tutto.
  function aggiornaAvvisoInAttesa() {
    const el = $('sec-clip-pending');
    const gia = disegnate();
    const nuove = inAttesa ? inAttesa.filter((e) => !gia.has(clipKey(e))).length : 0;
    el.textContent = !nuove ? '' : nuove === 1
      ? I18n.t('security_clipboard_pending_one')
      : I18n.t('security_clipboard_pending').replace('%d', String(nuove));
    el.style.display = nuove ? '' : 'none';
  }

  function disegnate() {
    const s = new Set();
    for (const row of $('sec-clip-list').querySelectorAll('.sn-clip-item')) s.add(row.dataset.snKey);
    return s;
  }

  // I controlli intorno dicono la verità sulle voci vere anche a lista ferma. Ma quello che sparisce non la sposta: la
  // ricerca (sopra) lascia il posto vuoto, e sotto si tiene l'altezza, o la pagina si accorcia e trascina le righe.
  function sincronizzaControlli(ferma) {
    const vuota = vociCorrenti.length === 0;
    const azioni = $('sec-clip-actions');
    const ricerca = $('sec-clip-search-row');
    if (ferma && vuota && !azioni.style.minHeight) azioni.style.minHeight = `${azioni.offsetHeight}px`;
    if (!ferma) azioni.style.minHeight = '';
    $('sec-clip-clear').style.display = vuota && !nascoste.length ? 'none' : '';
    const occhio = $('sec-clip-hidden-btn');
    occhio.style.display = nascoste.length ? '' : 'none';
    occhio.textContent = mostraNascoste ? I18n.t('security_clipboard_hidden_hide')
      : I18n.t('security_clipboard_hidden_show').replace('%d', String(nascoste.length));
    const tieniPosto = ferma && vuota && ricerca.style.display !== 'none';
    ricerca.style.visibility = tieniPosto ? 'hidden' : '';
    if (!tieniPosto) ricerca.style.display = vuota ? 'none' : '';
    if (vuota) $('sec-clip-noresults').style.display = 'none';
  }

  function aggiornaVuoto() {
    const tenuta = $('sec-clip-tieni').checked;
    $('sec-clip-empty').textContent = I18n.t(tenuta ? 'security_clipboard_empty' : 'security_clipboard_empty_off');
    $('sec-clip-scelta-riga').style.display = tenuta ? '' : 'none';
  }

  // Cosa entra nella cronologia: i valori e i tetti stanno in constants.js.
  const C = window.SN_CONST;
  const mostraScelta = (s) => { $('sec-clip-scelta').value = s && s.appuntiDa === C.APPUNTI_DA.FILO ? C.APPUNTI_DA.FILO : C.APPUNTI_DA.TUTTI; };

  function avvisoSalvato(testo, ms) {
    const hint = $('savedHint');
    hint.textContent = I18n.t(testo);
    mostraAvviso(hint, ms);
  }

  async function salvaScelta() {
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { appuntiDa: $('sec-clip-scelta').value } });
      if (r && r.ok === false) throw new Error('rifiutata');
      avvisoSalvato('options_saved', 1500);
    } catch (_) {
      avvisoSalvato('toast_save_failed', 4000);
      mostraScelta(await window.SN_STORAGE.getSettings());
    }
  }

  function renderClipboard(items, opts) {
    const list = $('sec-clip-list');
    const entries = Array.isArray(items) ? items : [];
    vociCorrenti = entries;
    aggiornaVuoto();
    const righe = [...list.querySelectorAll('.sn-clip-item')];
    if (puntatoreDentro && righe.length && !(opts && opts.forza)) {
      inAttesa = entries;
      segnaSparite(entries);
      aggiornaAvvisoInAttesa();
      applyClipFilter();
      sincronizzaControlli(true);
      return;
    }
    inAttesa = null;

    // Una lista identica non si ridisegna: l'avviso torna anche a chi ha chiesto la modifica, e rifarla azzererebbe
    // scorrimento e fuoco.
    const identica = righe.length > 0
      && righe.length === entries.length
      && !list.querySelector('.sn-clip-gone')
      && righe.every((r, i) => r.dataset.snKey === clipKey(entries[i])
        && r.classList.contains('sn-clip-hidden-item') === !!entries[i].nascosta);
    if (identica) {
      aggiornaAvvisoInAttesa();
      applyClipFilter();
      sincronizzaControlli();
      return;
    }

    list.textContent = '';
    const empty = entries.length === 0;
    $('sec-clip-empty').style.display = empty ? '' : 'none';
    list.style.display = empty ? 'none' : '';
    // La ricerca riparte da zero, o la prima cosa copiata dopo comparirebbe già filtrata via da una parola che non si vede.
    if (empty) $('sec-clip-search').value = '';

    // Con un'immagine in lista anche le righe di testo tengono il posto della miniatura: il bordo sinistro resta dritto.
    const conMiniature = entries.some((e) => e && e.type === 'image' && e.dataUrl);
    const conNascoste = entries.some((e) => e && e.nascosta);
    const daMostrare = [];

    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'sn-clip-item';
      const da = Clip.origine(entry);
      row.dataset.snSearch = `${clipLabel(entry)} ${da}`.toLowerCase();
      row.dataset.snKey = clipKey(entry);

      const copia = document.createElement('button');
      copia.type = 'button';
      copia.className = 'sn-clip-copy';
      copia.title = I18n.t('security_clipboard_copy_title');

      if (entry.type === 'image' && entry.dataUrl) {
        const thumb = document.createElement('img');
        thumb.className = 'sn-clip-thumb';
        thumb.alt = '';
        // Un'immagine che non si disegna prende l'iconcina di Filo, come nel menu «Incolla».
        thumb.addEventListener('error', () => {
          const icona = document.createElement('span');
          icona.className = 'sn-clip-thumb sn-clip-thumb-fallback';
          const svg = window.SN_ICONS && window.SN_ICONS.image;
          if (svg) icona.innerHTML = svg(16);
          else icona.textContent = '🖼';
          thumb.replaceWith(icona);
        });
        daMostrare.push({ dataUrl: entry.dataUrl, posto: thumb, metti: (src) => { thumb.src = src; } });
        copia.appendChild(thumb);
      } else if (conMiniature) {
        const spacer = document.createElement('span');
        spacer.className = 'sn-clip-spacer';
        copia.appendChild(spacer);
      }

      const label = clipLabel(entry);
      const text = document.createElement('span');
      text.className = 'sn-clip-text';
      text.textContent = label;
      text.title = label;
      copia.appendChild(text);
      if (da) {
        const dove = document.createElement('span');
        dove.className = 'sn-clip-da';
        dove.textContent = da;
        dove.title = I18n.t('security_clipboard_da').replace('%s', () => da);
        copia.appendChild(dove);
      }
      copia.addEventListener('click', () => copiaVoce(entry, row));
      row.appendChild(copia);

      // `detail === 0` = premuto con Invio o barra: solo allora il fuoco va rimesso da qualche parte.
      if (conNascoste) row.appendChild(tasto('sn-clip-rimetti', 'restore', (b, tastiera) => cambiaVoce({ type: MSG.RESTORE_CLIPBOARD_ENTRY, entry }, b, tastiera)));
      row.appendChild(tasto('sn-clip-togli', 'remove', (b, tastiera) => cambiaVoce({ type: MSG.REMOVE_CLIPBOARD_ENTRY, entry }, b, tastiera)));
      segnaNascosta(row, !!entry.nascosta);
      list.appendChild(row);
    }
    Clip.miniatureInFila(daMostrare);
    aggiornaAvvisoInAttesa();
    applyClipFilter();
    sincronizzaControlli();
  }

  function tasto(classe, chiave, fai) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `sn-clip-remove ${classe}`;
    b.textContent = I18n.t(`security_clipboard_${chiave}`);
    b.title = I18n.t(`security_clipboard_${chiave}_title`);
    b.addEventListener('click', (ev) => fai(b, ev.detail === 0));
    return b;
  }

  // Le righe su cui si può ancora agire: l'indice di una riga qui dentro resta confrontabile prima e dopo una rimozione.
  function righeVive() {
    return [...$('sec-clip-list').querySelectorAll('.sn-clip-item')]
      .filter((r) => r.style.display !== 'none' && !r.classList.contains('sn-clip-gone'));
  }

  function metti(el) {
    try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (__) {} }
  }

  // Dopo una rimozione da tastiera qualcosa sotto le dita resta sempre: la voce che ha preso quel posto, lo svuotamento,
  // la ricerca.
  function fuocoDopoRimozione(indice) {
    const righe = righeVive();
    if (righe.length) {
      const i = Math.min(Math.max(indice, 0), righe.length - 1);
      const b = righe[i].querySelector('.sn-clip-togli');
      if (b && !b.disabled) { metti(b); return; }
    }
    if ($('sec-clip-clear').style.display !== 'none') { metti($('sec-clip-clear')); return; }
    if ($('sec-clip-search-row').style.display !== 'none') metti($('sec-clip-search'));
  }

  // Rimette una voce negli appunti di sistema, con tutte le forme che aveva.
  async function copiaVoce(entry, row) {
    if (row && row.classList.contains('sn-clip-gone')) return;
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.RIMETTI_APPUNTO, entry }); } catch (_) {}
    const ok = !!(r && r.ok);
    showClipHint(I18n.t(ok ? 'security_clipboard_copied' : 'security_clipboard_fail'), !ok);
  }

  let ultima = { items: [], nascoste: [] };
  // Tutte nel loro posto nel tempo: una nascosta si riconosce accanto a quello che si era copiato intorno.
  function daMostrare() {
    if (!mostraNascoste || !nascoste.length) return ultima.items;
    return [...ultima.items, ...nascoste].sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  }
  function mostra(res, opts) {
    ultima = { items: Array.isArray(res.items) ? res.items : [], nascoste: Array.isArray(res.nascoste) ? res.nascoste : [] };
    nascoste = ultima.nascoste;
    if (!nascoste.length) mostraNascoste = false;
    renderClipboard(daMostrare(), opts);
  }

  async function loadClipboard() {
    let res = null;
    try { res = await chrome.runtime.sendMessage({ type: MSG.GET_CLIPBOARD_HISTORY }); } catch (_) {}
    mostra(res && res.ok ? res : {});
  }

  // Una voce tolta, o rimessa in vista. Il tasto premuto spento o sparito butta il fuoco sul corpo della pagina: chi
  // usa la tastiera lo ritrova sulla riga dopo, o sullo stesso tasto se non è riuscito.
  async function cambiaVoce(messaggio, btn, daTastiera) {
    const toglie = messaggio.type === MSG.REMOVE_CLIPBOARD_ENTRY;
    const indice = righeVive().findIndex((r) => r.contains(btn));
    const avevaFuoco = !!daTastiera && document.activeElement === btn;
    btn.disabled = true;
    let ok = false;
    try { ok = !!(await chrome.runtime.sendMessage(messaggio))?.ok; } catch (_) {}
    if (!ok) {
      btn.disabled = false;
      if (avevaFuoco) metti(btn);
      showClipHint(I18n.t('security_clipboard_fail'), true);
      return;
    }
    // Le scritture non rispondono con l'elenco (#589.4): la lista vera si rilegge.
    let dopo = null;
    try { dopo = await chrome.runtime.sendMessage({ type: MSG.GET_CLIPBOARD_HISTORY }); } catch (_) {}
    if (dopo && dopo.ok) mostra(dopo);
    else if (toglie) {
      const altre = (l) => l.filter((x) => clipKey(x) !== clipKey(messaggio.entry));
      mostra({ items: altre(ultima.items), nascoste: altre(nascoste) });
    }
    if (avevaFuoco && (!document.contains(btn) || btn.disabled || btn.style.visibility === 'hidden')) fuocoDopoRimozione(indice);
    showClipHint(I18n.t(toglie ? 'security_clipboard_removed' : 'security_clipboard_restored'), false);
  }

  // Non si annulla: conferma prima, col popup di Filo e il testo del menu «Incolla» (è la stessa azione).
  async function clearClipboard() {
    const btn = $('sec-clip-clear');
    const quante = ultima.items.length + nascoste.length;
    if (!quante) return;
    let text = Clip.testoConferma(quante, clipVisibili);
    if (nascoste.length && !mostraNascoste) {
      text += ` ${nascoste.length === 1 ? I18n.t('security_clipboard_hidden_confirm_one') : I18n.t('security_clipboard_hidden_confirm_n').replace('%d', String(nascoste.length))}`;
    }
    const ok = window.SN_CONFIRM_UI
      ? await window.SN_CONFIRM_UI.confirm({ title: I18n.t('menu_paste_clear'), text, okLabel: I18n.t('menu_paste_clear') })
      : window.confirm(text);
    if (!ok) return;
    btn.disabled = true;
    try {
      const res = await chrome.runtime.sendMessage({ type: MSG.CLEAR_CLIPBOARD_HISTORY, ancheNascoste: true });
      if (res && res.ok) {
        // Il ridisegno non aspetta il puntatore: la lista svuotata è la risposta a quello che l'utente ha chiesto.
        mostra({}, { forza: true });
        showClipHint(I18n.t('security_clipboard_cleared'), false);
      } else {
        showClipHint(I18n.t('security_clipboard_fail'), true);
      }
    } catch (_) {
      showClipHint(I18n.t('security_clipboard_fail'), true);
    } finally {
      btn.disabled = false;
    }
  }

  function titoli() {
    $('sec-clip-title').textContent = I18n.t('security_clipboard_title');
    $('sec-clip-tieni-label').textContent = I18n.t('security_clipboard_tieni');
    $('sec-clip-desc').textContent = I18n.t('security_clipboard_desc')
      .replace('%d', String(C.CLIPBOARD_HISTORY_MAX)).replace('%t', window.SN_NUMERI.byte(C.CLIPBOARD_HISTORY_MAX_BYTE))
      .replace('%m', window.SN_NUMERI.byte(C.CLIPBOARD_VOCE_MAX_BYTE));
    $('sec-clip-scelta-label').textContent = I18n.t('security_clipboard_scelta');
    $('sec-clip-noresults').textContent = I18n.t('security_clipboard_no_results');
    $('sec-clip-search').placeholder = I18n.t('security_clipboard_search');
    $('sec-clip-search').setAttribute('aria-label', I18n.t('security_clipboard_search'));
    $('sec-clip-clear').textContent = I18n.t('menu_paste_clear');
  }

  function init(deps) {
    mostraAvviso = deps.mostraAvviso;
    $('sec-clip-clear').addEventListener('click', clearClipboard);
    $('sec-clip-search').addEventListener('input', applyClipFilter);
    $('sec-clip-tieni').addEventListener('change', aggiornaVuoto);
    for (const v of [C.APPUNTI_DA.TUTTI, C.APPUNTI_DA.FILO]) $('sec-clip-scelta').append(new Option(I18n.t(`security_clipboard_scelta_${v}`), v));
    $('sec-clip-scelta').addEventListener('change', salvaScelta);
    chrome.runtime.onMessage.addListener((msg) => { if (msg && msg.type === MSG.SETTINGS_UPDATED && msg.settings) mostraScelta(msg.settings); });
    window.SN_STORAGE.getSettings().then(mostraScelta, () => {});
    $('sec-clip-hidden-btn').addEventListener('click', () => {
      mostraNascoste = !mostraNascoste;
      renderClipboard(daMostrare(), { forza: true });
    });
    const lista = $('sec-clip-list');
    lista.addEventListener('mouseenter', () => { puntatoreDentro = true; });
    lista.addEventListener('mouseleave', () => {
      puntatoreDentro = false;
      if (inAttesa || lista.querySelector('.sn-clip-gone')) renderClipboard(inAttesa || vociCorrenti, { forza: true });
    });
    // La cronologia cambia altrove (ogni copia, il menu «Incolla», Filo): una lista vecchia, dove si controlla cosa è
    // rimasto, è la bugia peggiore. Il visibilitychange è solo la rete: cambiare scheda in Filo non lo fa scattare.
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === MSG.CLIPBOARD_HISTORY_UPDATED) loadClipboard();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loadClipboard(); });
  }

  window.SN_SEC_APPUNTI = { titoli, init, carica: loadClipboard, aggiornaVuoto };
})();
