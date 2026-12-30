// Le pagine di «Aperti per dopo» dentro una risposta (dashboard-attivita.js): il bottone che le apre, l'icona del sito,
// l'Annulla di una tolta.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const { firmaDelBottone, ricordaIlBottone } = global.SN_DASH_ATT_ESITI;
  const { contaFineTrascinamento } = global.SN_DASH_ATT_FILE;
  const { pulito, salvateDaMostrare } = global.SN_RIGHE_ATTIVITA;

  let send = null;
  let iconaDelSito = () => Promise.resolve('');
  let apriProposta = () => {};

  // #845 — le pagine salvate che la risposta nomina: il clic fa quello della lista «Aperti per dopo» (la apre e la
  // toglie), il tasto destro ha le sue voci, e si trascinano come un link.
  async function apriSalvataDaChat(btn, p, { tieni = false } = {}) {
    if (btn.dataset.inCorso) return;
    btn.dataset.inCorso = '1';
    const msg = { type: MSG.APRI_PAGINA_SALVATA, id: p.id, tieni };
    let r = null;
    try { r = await send(msg); } catch (_) { r = null; }
    // Un indirizzo che la porta delle uscite vuole confermato si conferma qui, come i collegamenti della chat.
    if (r && r.conferma) {
      const Ui = window.SN_CONFIRM_UI;
      const ok = Ui ? await Ui.confirm({ title: 'Filo chiede conferma', text: String(r.conferma), parti: r.parti }) : window.confirm(String(r.conferma));
      r = null;
      if (ok) { try { r = await send({ ...msg, confermato: true }); } catch (_) { r = null; } }
      if (!ok) { delete btn.dataset.inCorso; return; }
    }
    delete btn.dataset.inCorso;
    // Già aperta da un'altra strada, o tolta dalla lista: resta un link, e si apre come gli altri della chat.
    if (!r || !r.ok) { apriProposta(p.url, btn); return; }
    if (!r.tolta) return;
    btn.classList.add('dash-salvata-aperta');
    btn.title = `Riapri ${p.title || p.url} · non è più in «Aperti per dopo»`;
  }
  // Il posto dell'icona resta finché il main la cerca; se non la trova resta il solo nome, e l'icona arriva quando una
  // scheda di quel sito la trova (#848), senza ridisegnare la riga. Il sito si legge come nel main: www.x.it è x.it.
  const sitoDi = (url) => {
    try {
      const u = new URL(String(url || ''));
      return /^https?:$/.test(u.protocol) ? u.host.replace(/^www\./, '') : '';
    } catch (_) { return ''; }
  };
  function iconaSitoEl(url) {
    const img = document.createElement('img');
    img.className = 'dash-action-favicon';
    img.alt = '';
    const sito = sitoDi(url);
    if (sito) img.dataset.sito = sito;
    img.onerror = () => { img.removeAttribute('src'); img.hidden = true; };
    iconaDelSito(url).then((dato) => {
      if (img.getAttribute('src')) return;
      if (dato) img.src = dato; else img.hidden = true;
    });
    return img;
  }
  function iconaDellaScheda(sito, dato) {
    if (typeof sito !== 'string' || !sito || typeof dato !== 'string' || !/^data:image\//i.test(dato)) return;
    for (const img of document.querySelectorAll('img.dash-action-favicon[data-sito]')) {
      if (img.dataset.sito !== sito || img.getAttribute('src')) continue;
      img.hidden = false;
      img.src = dato;
    }
  }

  function bottoneSalvata(p) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dash-action-btn dash-action-link-chip dash-salvata-btn';
    btn.draggable = true;
    btn.dataset.pageId = String(p.id || '');
    btn.dataset.url = String(p.url || '');
    btn.title = `Apri ${p.title || p.url} e toglila da «Aperti per dopo»`;
    btn.appendChild(iconaSitoEl(p.url));
    let sito = '';
    try { sito = new URL(p.url).hostname.replace(/^www\./, ''); } catch (_) {}
    const titolo = pulito(p.title) || sito || p.url;
    btn.appendChild(document.createTextNode(`↗ ${titolo.length > 70 ? `${titolo.slice(0, 69)}…` : titolo}`));
    btn.addEventListener('click', () => apriSalvataDaChat(btn, p));
    btn.addEventListener('dragstart', (e) => {
      if (!e.dataTransfer) return;
      e.dataTransfer.setData('text/uri-list', p.url);
      e.dataTransfer.setData('text/plain', p.url);
      e.dataTransfer.effectAllowed = 'copy';
      global.SN_GESTI?.marca(e.dataTransfer, 'pagina_salvata');
    });
    btn.addEventListener('dragend', (e) => contaFineTrascinamento(e, 'pagina_salvata'));
    const R = window.SN_RINOMINA_UI;
    const apriMenu = (e) => {
      if (!R || typeof R.menu !== 'function') return;
      e.preventDefault();
      const rect = btn.getBoundingClientRect();
      const x = e.type === 'contextmenu' && e.clientX ? e.clientX : rect.left;
      const y = e.type === 'contextmenu' && e.clientY ? e.clientY : rect.bottom;
      R.menu(x, y, [
        ['Apri', () => apriSalvataDaChat(btn, p)],
        ['Apri e tienila in lista', () => apriSalvataDaChat(btn, p, { tieni: true })],
        ['Copia link', () => { window.SN_ACTIONS.copyUrlToClipboard(p.url, p.title); }],
        ['Apri «Aperti per dopo»', () => send({ type: MSG.OPEN_HOME, highlight: p.id }).catch(() => {})],
      ], { ancora: btn });
    };
    btn.addEventListener('contextmenu', apriMenu);
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) apriMenu(e);
    });
    return btn;
  }
  function bottoniSalvate(a) {
    const pagine = salvateDaMostrare(a);
    if (!pagine.length) return null;
    const box = document.createElement('span');
    box.className = 'dash-salvate';
    for (const p of pagine) box.appendChild(bottoneSalvata(p));
    return box;
  }

  // «Annulla» dopo una pagina tolta a parole (#845.1): la rimette da dove la rimette la lista, le tolte di recente.
  function bottoneRimettiSalvata(a, chat = '') {
    const o = a && a._output;
    if (!o || !o.tolta || !o.id) return null;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dash-action-btn';
    // «Non c'è più» vale per quel clic e non si ricorda: risalvata e ritolta, la pagina torna fra le tolte, e ogni clic
    // riprova dall'indirizzo (#1282.3). Il `sparita` scritto nelle chat salvate prima non conta.
    let sparita = false;
    const mostra = () => {
      btn.textContent = o.rimessa ? '↺ Rimessa in lista' : sparita ? '↺ Questa pagina non c’è più' : '↺ Annulla';
      btn.title = sparita ? 'È stata tolta per sempre, o è uscita dalle «Tolte di recente». Se torna fra le tolte, premi di nuovo per rimetterla'
        : `Rimetti «${String(o.titolo || 'la pagina')}» in «Aperti per dopo»`;
      btn.disabled = !!o.rimessa;
    };
    mostra();
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true;
      const prima = firmaDelBottone(a);
      let r = null;
      try { r = await send({ type: MSG.RESTORE_SAVED_PAGE, id: o.id, url: String(o.url || '') }); } catch (_) { r = null; }
      if (r && (r.ok || r.sparita)) {
        sparita = !r.ok;
        if (r.ok) {
          o.rimessa = true;
          delete o.sparita;
          ricordaIlBottone(a, chat, prima);
        }
        mostra();
        return;
      }
      btn.disabled = false;
      btn.textContent = '↺ Annulla non riuscito: riprova';
    });
    return btn;
  }

  function init(deps) {
    send = deps.send;
    if (deps.iconaDelSito) iconaDelSito = deps.iconaDelSito;
    if (deps.apriProposta) apriProposta = deps.apriProposta;
  }

  global.SN_DASH_ATT_SALVATE = { init, iconaSitoEl, iconaDellaScheda, bottoniSalvate, bottoneRimettiSalvata };
})(typeof globalThis !== 'undefined' ? globalThis : window);
