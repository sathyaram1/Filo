// Elenco scaricamenti: cronologia persistita dal main, dal più recente.
// Clic sinistro = azione primaria, tasto destro = menu completo.
// Gli aggiornamenti live non portano contenuto: nessun percorso su disco va alle schede.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const Storage = window.SN_STORAGE;
  const ICONS = window.SN_ICONS || {};

  function $(id) { return document.getElementById(id); }

  let items = [];
  // Ogni elenco che arriva passa da qui, anche quello di una risposta: uno partito prima di una rilettura già applicata
  // non la riscrive (#2307.1). Una risposta senza elenco lascia quello che c'è.
  const ELENCO = window.SN_ELENCO_SCARICAMENTI;
  const statoElenco = ELENCO.crea();
  function applica(res) {
    if (res && Array.isArray(res.items) && ELENCO.lista(statoElenco, res)) items = Array.from(statoElenco.voci.values());
    render();
  }

  const isActive = (r) => !!r && r.state !== 'pending' && window.SN_AZIONI_SCARICAMENTO.nonFinito(r);

  const { peso: fmtBytes, percentuale: pct, statoAParole: stateLabel, frase, dettaglio } = window.SN_SCARICAMENTI_AVANZAMENTO;
  function formatDate(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleString('it-IT', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
      });
    } catch (_) { return ''; }
  }

  // Un errore letto qui si conta come nella barra delle schede, per chiave dell'elenco chiuso (#1461): mai il testo.
  function flashErrore(text, chiave) {
    try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.CONTATORI_EVENTO, misura: 'avviso', chiave })).catch(() => {}); } catch (_) {}
    globalThis.SN_MOTO.errore();
    flash(text);
  }
  // Tempi e puntatore come ogni altro avviso (#1289): nascosto non prende il puntatore, visibile sì.
  function flash(text, ms = 1800) {
    let el = $('dl-flash');
    if (!el) {
      el = document.createElement('div');
      el.id = 'dl-flash';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);'
        + 'background:var(--sn-fg);color:var(--sn-bg);padding:8px 14px;border-radius:8px;'
        + 'font-size:13px;z-index:9999;opacity:0;transition:opacity calc(.15s * var(--sn-motion, 1)) ease;pointer-events:none;'
        + 'max-width:70vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.title = text;
    el.dataset.visto = '1';
    el.style.pointerEvents = 'auto';
    requestAnimationFrame(() => { el.style.opacity = '1'; });
    window.SN_AVVISI.aTempo(el, ms, () => {
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      delete el.dataset.visto;
    });
  }

  // Una sola implementazione delle azioni, condivisa da bottoni e menu.
  async function reload() {
    applica(await chrome.runtime.sendMessage({ type: MSG.DOWNLOADS_LIST }));
  }

  // Il file di uno scaricamento concluso può sparire dopo (spostato, rinominato,
  // cestinato): il main se ne accorge guardando il disco e risponde
  // { ok:false, missing:true, error } con la frase da mostrare. La riga viene
  // ridisegnata subito come "non più disponibile", così l'utente non riprova.
  async function openFile(r, confirmed) {
    const res = await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_OPEN_FILE, id: r.id, confirmed: !!confirmed });
    if (!res || res.ok !== false) return;
    // #588 — è un programma: il main non lo apre finché non torna un sì. Il
    // popup lo chiede qui, con le parole che il main ha scritto per l'utente.
    if (res.needsConfirm) {
      const ok = window.SN_CONFIRM_UI
        ? await window.SN_CONFIRM_UI.confirm({ title: res.title, text: res.text, parti: res.parti, okLabel: 'Apri comunque' })
        : window.confirm(res.text);
      if (ok) await openFile(r, true);
      return;
    }
    flashErrore(res.error || 'Impossibile aprire il file', 'file_non_aperto');
    if (res.missing) reload();
  }

  // Risposta all'avviso "questo è un programma: scaricarlo?" (#588). La stessa
  // che offre la barra in alto: chi ha chiuso l'avviso la ritrova qui.
  async function confirmExe(r, allow) {
    const res = await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_CONFIRM, id: r.id, allow: !!allow });
    applica(res);
    // Due clic di fretta sulla stessa voce: la seconda risposta non ha più
    // niente a cui rispondere, e dirlo è meglio che confermare due volte.
    if (res && res.ok === false) { flash(res.error || 'Risposta non registrata'); return; }
    flash(allow ? 'Scaricamento avviato' : 'Programma non scaricato');
  }
  async function openFolder(r) {
    const res = await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_OPEN_FOLDER, id: r.id });
    if (!res) return;
    if (res.ok === false) { flashErrore(res.error || 'Cartella non disponibile', 'cartella_non_aperta'); if (res.missing) reload(); return; }
    // Cartella aperta ma senza il file dentro: dillo, invece di lasciarlo cercare.
    if (res.missing) { if (res.avviso) flashErrore(res.avviso, 'file_non_aperto'); reload(); }
  }
  async function copiaTesto(p, fatto) {
    try {
      await navigator.clipboard.writeText(p);
      flash(fatto, window.SN_AVVISI.CONFERMA_MS);
    } catch (_) {
      // Ripiego per contesti senza clipboard API.
      try {
        const ta = document.createElement('textarea');
        ta.value = p; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); ta.remove();
        flash(fatto, window.SN_AVVISI.CONFERMA_MS);
      } catch (e) { flash('Copia non riuscita'); }
    }
  }
  function copyPath(r) {
    if (!r.savePath) { flash('Percorso non disponibile'); return; }
    return copiaTesto(r.savePath, 'Percorso copiato');
  }
  function copiaLink(r) {
    if (!/^https?:/i.test(String(r.url || ''))) { flash('Collegamento non disponibile'); return; }
    return copiaTesto(r.url, 'Collegamento copiato');
  }
  async function redownload(r) {
    if (!window.SN_AZIONI_SCARICAMENTO.rifacibile(r)) { flash('Sorgente non disponibile per il ri-scaricamento'); return; }
    // Il main lo rifà nella sessione del file, e un video in streaming da chi l'aveva salvato (#2817.1).
    const res = await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_RISCARICA, id: r.id });
    if (res && res.ok === false) flashErrore(res.error || 'Ri-scaricamento non avviato', 'download_failed');
    else flash('Ri-scaricamento avviato');
    // Il nuovo download comparirà via broadcast; ricarichiamo comunque subito.
    setTimeout(reload, 150);
  }
  // #1287 — uno scaricamento fallito riparte nella stessa riga, dallo stesso indirizzo.
  async function riprova(r) {
    const res = await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_RIPROVA, id: r.id });
    applica(res);
    if (res && res.ok === false) flashErrore(res.error || 'Non sono riuscito a far ripartire lo scaricamento', 'download_failed');
  }
  // #4307 — il pulsante di uno fermo per una causa: la cartella per fare spazio, o la pagina del sito.
  async function rimedia(r) {
    const res = await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_RIMEDIA, id: r.id });
    applica(res);
    if (res && res.ok === false) flashErrore(res.error || 'Non sono riuscito ad aprirla', 'download_failed');
  }
  async function removeItem(r) {
    applica(await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_REMOVE, id: r.id }));
  }
  async function pause(r) {
    await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_PAUSE, id: r.id });
    reload();
  }
  async function resume(r) {
    await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_RESUME, id: r.id });
    reload();
  }
  async function cancel(r) {
    await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_CANCEL, id: r.id });
    reload();
  }

  // #950 — nome sensato: la voce c'è solo se Filo sa leggere quel file e ha un modello per farlo.
  const Rinomina = window.SN_RINOMINA_UI;
  let nomiDisponibili = false;
  function aggiornaDisponibilita() {
    if (!Rinomina) return;
    Rinomina.disponibile().then((v) => { nomiDisponibili = v; }).catch(() => {});
  }
  const rigaDi = (r) => Array.from(document.querySelectorAll('.dl-item')).find((x) => x.dataset.id === r.id);
  function daiNome(r) {
    const ancora = rigaDi(r);
    if (!Rinomina || !ancora) return;
    Rinomina.apri({ ancora, downloadId: r.id, nome: r.filename, suRinominato: reload, suRimesso: reload });
  }
  async function rimettiNome(r) {
    const res = await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_RIMETTI_NOME, id: r.id });
    if (res && res.ok) flash(res.cambiato ? `Il nome di prima era preso: ora è ${res.nome}` : `Nome di prima rimesso: ${res.nome}`);
    else flash((res && res.frase) || 'Non sono riuscito a rimettere il nome di prima');
    reload();
  }

  // ─── menu contestuale (tasto destro) — set completo di azioni ──────────────
  let openMenu = null;
  // Uno scorrimento finito prima dell'apertura non chiude il menu: la regola è quella del tasto destro (#2452, #2586).
  let scorsoDopo = () => true;
  function onMenuScroll(e) { if (scorsoDopo(e)) closeCtxMenu(); }
  function closeCtxMenu() {
    if (!openMenu) return;
    openMenu.remove();
    openMenu = null;
    document.removeEventListener('mousedown', onOutsideClick, true);
    document.removeEventListener('keydown', onMenuKeydown, true);
    window.removeEventListener('scroll', onMenuScroll, true);
    window.removeEventListener('resize', closeCtxMenu);
  }
  function onOutsideClick(e) { if (openMenu && !openMenu.contains(e.target)) closeCtxMenu(); }
  function onMenuKeydown(e) { if (e.key === 'Escape') closeCtxMenu(); }

  // Quali azioni e con che nome lo decide SN_AZIONI_SCARICAMENTO, come nel pannello degli scaricamenti (#2817.1).
  function fareRiga(r) {
    return {
      scarica: () => confirmExe(r, true),
      nonScaricare: () => confirmExe(r, false),
      riprendi: () => resume(r),
      pausa: () => pause(r),
      annulla: () => cancel(r),
      apriFile: () => openFile(r),
      apriCartella: () => openFolder(r),
      daiNome: () => daiNome(r),
      rimettiNome: () => rimettiNome(r),
      copiaPercorso: () => copyPath(r),
      copiaLink: () => copiaLink(r),
      riprova: () => riprova(r),
      riprovaAdesso: () => riprova(r),
      rimedia: () => rimedia(r),
      riscarica: () => redownload(r),
      rimuovi: () => removeItem(r),
    };
  }
  const legaRiga = (r, voci) => { const fai = fareRiga(r); return voci.filter((v) => fai[v.id]).map((v) => ({ ...v, fn: fai[v.id] })); };
  function menuActionsFor(r) {
    const rinominabile = !!(nomiDisponibili && Rinomina && Rinomina.tipoSupportato(r.filename));
    return legaRiga(r, window.SN_AZIONI_SCARICAMENTO.tasto(r, { rinominabile })).map((v) => [v.label, v.fn, v.verbo]);
  }

  function openCtxMenu(x, y, r, elemento) {
    closeCtxMenu();
    // A icone come il tasto destro di Filo (#2555); il riquadro qui sotto dove il menu di Filo non c'è.
    const I = window.SN_MENU_ICONS;
    if (I && I.apriVoci && I.apriVoci({ x, y, elemento, voci: menuActionsFor(r).map(([label, fn, verbo]) => ({ label, onClick: fn, verbo })) })) return;
    const menu = document.createElement('div');
    scorsoDopo = window.SN_MENU?.fotoDelloScorrimento?.(x, y, menu) || (() => true);
    menu.className = 'sn-select-pop dl-ctxmenu';
    menu.setAttribute('role', 'menu');
    for (const [label, fn] of menuActionsFor(r)) {
      const opt = document.createElement('div');
      opt.className = 'sn-select-option';
      opt.setAttribute('role', 'menuitem');
      opt.tabIndex = 0;
      opt.textContent = label;
      opt.addEventListener('click', () => { closeCtxMenu(); fn(); });
      opt.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); closeCtxMenu(); fn(); }
      });
      menu.appendChild(opt);
    }
    document.body.appendChild(menu);
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = `${Math.max(4, Math.min(x, vw - w - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, vh - h - 4))}px`;
    openMenu = menu;
    document.addEventListener('keydown', onMenuKeydown, true);
    setTimeout(() => {
      if (openMenu !== menu) return;
      document.addEventListener('mousedown', onOutsideClick, true);
      window.addEventListener('scroll', onMenuScroll, true);
      window.addEventListener('resize', closeCtxMenu);
    }, 0);
  }

  function renderItem(r) {
    const row = document.createElement('div');
    row.className = 'dl-item';
    row.dataset.state = r.state;
    // File non più al suo posto: la voce si attenua e perde «Apri file», prima ancora del clic.
    if (r.missing) row.dataset.missing = '1';
    if (r.causa) row.dataset.causa = r.causa;
    row.dataset.id = r.id;
    row.tabIndex = 0;
    row.setAttribute('role', 'listitem');

    const icon = document.createElement('div');
    icon.className = 'dl-icon';
    icon.innerHTML = typeof ICONS.download === 'function' ? ICONS.download(22) : '';
    globalThis.SN_MOTO.inCorso(icon, r.state === 'progressing');
    row.appendChild(icon);

    const name = document.createElement('div');
    name.className = 'dl-name';
    // #588 — la marca precede il nome: l'estensione sta in coda a un testo che
    // sceglie il sito, e non è lì che l'occhio guarda.
    if (r.exe) {
      const tag = document.createElement('span');
      tag.className = 'dl-tag';
      tag.textContent = 'Programma';
      name.appendChild(tag);
    }
    name.appendChild(document.createTextNode(r.filename || 'download'));
    name.title = r.nomeOriginale ? `${r.filename || ''}\nArrivato come: ${r.nomeOriginale}` : (r.filename || '');
    row.appendChild(name);

    const meta = document.createElement('div');
    meta.className = 'dl-meta';
    const p = pct(r);
    const detto = frase(r);
    if (detto && r.state !== 'progressing') {
      // #4307 — cosa aspetta, o cosa deve fare l'utente: la stessa frase della carta e dell'avviso.
      meta.textContent = detto;
      meta.title = dettaglio(r);
      if (r.causa) meta.classList.add('dl-perche');
    } else if (isActive(r)) {
      // #1488 — un video in streaming dice cosa sta facendo quando non sono byte del file («Unisco video e audio»).
      const stato = r.nota || detto || stateLabel(r);
      const base = p != null
        ? `${stato} · ${p}% · ${fmtBytes(r.receivedBytes)} / ${fmtBytes(r.totalBytes)}`
        : (r.receivedBytes ? `${stato} · ${fmtBytes(r.receivedBytes)} scaricati` : stato);
      let corsa = '';
      try { corsa = window.SN_SCARICAMENTI_AVANZAMENTO.velocitaEResto(r); } catch (_) {}
      meta.textContent = corsa ? `${base} · ${corsa}` : base;
    } else if (r.state === 'pending') {
      // Da quale sito arriva è la cosa su cui si decide: sta nella riga, non
      // solo nell'avviso che l'utente può aver già chiuso.
      let da = r.site ? ` · da ${r.site}` : '';
      try { const t = window.SN_ESEGUIBILI.provenienza(r.site, r.siteUncertain, r.servedBy, r.filename); da = t ? ` · ${t}` : ''; } catch (_) {}
      const solo = r.chiede === 'piuFile' ? ' · partito da solo, senza un tuo clic' : '';
      const fermati = r.fermati ? ` · altri ${r.fermati} fermati` : '';
      meta.textContent = `${stateLabel(r)}${da}${solo}${fermati} · ${formatDate(r.startedAt)}`;
    } else {
      const size = fmtBytes(r.totalBytes || r.receivedBytes);
      const label = r.missing ? 'Non più sul disco' : stateLabel(r);
      // Il perché di un salvataggio non riuscito resta sulla riga, per chi non ha visto l'avviso.
      if (r.state === 'interrupted' && r.nota) {
        meta.textContent = `${label} · ${r.nota} · ${formatDate(r.startedAt)}`;
        meta.classList.add('dl-perche');
      } else {
        meta.textContent = `${label} · ${size} · ${formatDate(r.startedAt)}`;
      }
    }
    row.appendChild(meta);

    if (isActive(r)) {
      const bar = document.createElement('div');
      bar.className = 'dl-bar';
      const fill = document.createElement('div');
      fill.className = 'dl-fill';
      if (p == null && r.state !== 'waiting') bar.classList.add('indeterminate');
      else fill.style.width = `${p || 0}%`;
      bar.appendChild(fill);
      row.appendChild(bar);
    } else if (r.savePath && !r.causa) {
      const path = document.createElement('div');
      path.className = 'dl-path';
      path.textContent = r.savePath;
      path.title = r.savePath;
      row.appendChild(path);
    }

    // Bottoni inline per scoprire le azioni senza tasto destro; il menu resta l'elenco completo.
    const actions = document.createElement('div');
    actions.className = 'dl-actions';
    const addBtn = (label, fn, indirizzo) => {
      const b = document.createElement('button');
      b.type = 'button';
      if (indirizzo) b.title = indirizzo;
      b.className = 'dl-btn';
      b.textContent = label;
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      actions.appendChild(b);
    };
    for (const v of legaRiga(r, window.SN_AZIONI_SCARICAMENTO.pulsanti(r))) addBtn(v.label, v.fn, v.indirizzo);
    row.appendChild(actions);

    // #588.8 — il file si trascina dalla sua riga dove serve: un campo per caricare file, la chat, il desktop.
    if (r.state === 'completed' && !r.missing) {
      row.draggable = true;
      row.dataset.trascina = '1';
      row.addEventListener('dragstart', (e) => {
        e.preventDefault();
        chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_TRASCINA, id: r.id }).then((res) => {
          if (res && res.ok === false) { flashErrore(res.error || 'Non sono riuscito a prendere il file', 'file_non_aperto'); if (res.missing) reload(); }
        }).catch(() => {});
      });
    }

    // Tasto destro = menu completo (centralità del tasto destro in Filo). La riga può restare in pagina a più
    // ridisegni (SN_RIGHE_VIVE): il menu si costruisce sulla voce di ADESSO, non su quella che l'ha creata.
    const attuale = () => items.find((x) => x.id === r.id) || r;
    // Clic sinistro = azione primaria: apre un file arrivato. Se non è più al suo posto Filo prima lo cerca (#473).
    if (r.state === 'completed') {
      row.addEventListener('click', () => openFile(attuale()));
    }
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openCtxMenu(e.clientX, e.clientY, attuale(), row);
    });
    // Tastiera: Invio/Spazio = primaria (apri se completato); Menu/Shift+F10 = menu.
    row.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && r.state === 'completed') {
        e.preventDefault(); openFile(attuale());
      } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        const rect = row.getBoundingClientRect();
        openCtxMenu(rect.left, rect.bottom, attuale(), row);
      }
    });
    return row;
  }

  function render() {
    const q = ($('search').value || '').trim().toLowerCase();
    const list = $('list');
    list.setAttribute('role', 'list');

    let filtered = items;
    if (q) {
      filtered = filtered.filter((r) => {
        const hay = [r.filename, r.nomeOriginale, r.url, r.savePath].filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q);
      });
    }

    const active = items.filter((r) => isActive(r) && r.state !== 'waiting').length;
    $('count').textContent = items.length
      ? (active ? `${items.length} in elenco · ${active} in corso` : `${items.length} in elenco`)
      : '';

    if (!filtered.length) {
      const empty = $('empty');
      empty.textContent = (items.length && q)
        ? 'Nessun download corrisponde alla ricerca.'
        : 'Non hai ancora scaricato nulla.';
      empty.hidden = false;
      list.textContent = '';
      return;
    }
    $('empty').hidden = true;

    if (window.SN_RIGHE_VIVE) window.SN_RIGHE_VIVE.riconcilia(list, filtered.map(renderItem), ':scope > .dl-actions');
    else list.replaceChildren(...filtered.map(renderItem));
  }

  let liveTimer = null;
  function scheduleReload() {
    clearTimeout(liveTimer);
    liveTimer = setTimeout(reload, 120);
  }

  async function load() {
    const settings = await Storage.getSettings();
    window.SN_PAGE_THEME = settings.theme;
    window.SN_PAGE_BOOTSTRAP.applyTheme(settings.theme);
    aggiornaDisponibilita();
    await reload();
    // Il tasto destro del pannello degli scaricamenti in alto porta qui, col riquadro aperto su quel file.
    const q = new URLSearchParams(location.search);
    const daRinominare = q.get('rinomina');
    if (daRinominare) {
      try { history.replaceState(null, '', location.pathname); } catch (_) {}
      const r = items.find((x) => x.id === daRinominare);
      if (r) daiNome(r);
    }
    // «Mostra negli Scaricamenti» dal pannello (#2097): la riga di quel file in vista, col fuoco.
    const daMostrare = q.get('mostra');
    if (daMostrare) {
      try { history.replaceState(null, '', location.pathname); } catch (_) {}
      const r = items.find((x) => x.id === daMostrare);
      const el = r && rigaDi(r);
      if (el) {
        el.scrollIntoView({ block: 'center' });
        if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
        el.focus({ preventScroll: true });
      }
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    load();
    $('search').addEventListener('input', render);
    $('clear').addEventListener('click', async () => {
      // Una voce in attesa di conferma NON è conclusa: "Svuota" non deve
      // promettere di toglierla (il main la tiene, e giustamente) (#588).
      const hasTerminal = items.some((r) => !isActive(r) && r.state !== 'pending');
      if (!hasTerminal) { flash('Nessun download concluso da rimuovere'); return; }
      const text = 'Rimuovere dall’elenco tutti i download conclusi? Quelli in corso restano.';
      const ok = window.SN_CONFIRM_UI
        ? await window.SN_CONFIRM_UI.confirm({ title: 'Svuota elenco', text, okLabel: 'Svuota' })
        : window.confirm(text);
      if (!ok) return;
      applica(await chrome.runtime.sendMessage({ type: MSG.DOWNLOADS_CLEAR }));
    });

    // Tornando qui dopo aver spostato o cancellato i file da fuori la lista va riletta: nessun
    // evento annuncia una cartella svuotata, e le voci resterebbero «aperibili».
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { scheduleReload(); aggiornaDisponibilita(); }
    });
    window.addEventListener('focus', () => { scheduleReload(); aggiornaDisponibilita(); });

    // Il main segnala ogni cambiamento senza contenuto: la lista si rilegge dal canale interno.
    if (chrome.runtime.onMessage && chrome.runtime.onMessage.addListener) {
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg && msg.type === MSG.DOWNLOADS_UPDATED) scheduleReload();
        // Il ritorno sulla scheda: in una scheda di Filo `visibilitychange`
        // non arriva, lo annuncia il main.
        if (msg && msg.type === MSG.TAB_IN_VISTA && msg.inVista) { scheduleReload(); aggiornaDisponibilita(); }
      });
    }
  });
})();
