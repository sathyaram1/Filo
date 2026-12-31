// Il copione che Filo esegue nel mondo isolato della scheda di Gmail per guidarla come una persona (#534): testo
// visibile, elementi per nome, clic costruiti. Un comando che invia non esiste: Invia lo preme sempre l'utente.
// Chi lo chiama: schedeAperte.js e postaGmail.js. Le altre pagine si guidano con motorePagina.js. Prove: tests/posta-gmail.spec.mjs.

function paginaGuidata() {
  'use strict';

  const VERSIONE = 7;
  if (window.__filoPagina && window.__filoPagina.versione === VERSIONE) return;

  const BLOCCHI = new Set(['block', 'flex', 'grid', 'list-item', 'table', 'table-row', 'table-caption', 'flow-root',
    'table-row-group', 'table-header-group', 'table-footer-group', 'inline-table']);
  const SALTA = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'FRAME', 'OBJECT', 'EMBED', 'CANVAS',
    'VIDEO', 'AUDIO', 'HEAD', 'SVG', 'MATH', 'LINK', 'META']);
  const EMAIL = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
  const INTERATTIVI = 'a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=menuitem],'
    + '[role=menuitemcheckbox],[role=menuitemradio],[role=tab],[role=option],[role=checkbox],[role=switch],[role=radio],'
    + '[role=textbox],[role=searchbox],[role=combobox],[role=row],[role=treeitem],[contenteditable=""],'
    + '[contenteditable="true"],[contenteditable="plaintext-only"]';
  const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const breve = (s, n) => {
    const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return t.length > n ? `${t.slice(0, n - 1)}…` : t;
  };
  function stile(el) { try { return getComputedStyle(el); } catch (_) { return null; } }

  // Fuori dalla pagina o ridotto a un punto: il trucco con cui si nasconde a chi guarda un testo per chi legge il codice.
  function nascostoAgliOcchi(el, cs) {
    if (cs.position !== 'absolute' && cs.position !== 'fixed') return false;
    if (/^rect\(\s*0(?:px)?[\s,]+0(?:px)?[\s,]+0(?:px)?[\s,]+0(?:px)?\s*\)$/.test(cs.clip || '')) return true;
    if (/inset\(\s*50%/.test(cs.clipPath || '')) return true;
    const r = el.getBoundingClientRect();
    // Un contenitore fisso grande zero che porta figli visibili (finestre, avvisi) non nasconde niente: conta il ritaglio.
    const ritaglia = /(hidden|clip)/.test(`${cs.overflow} ${cs.overflowX} ${cs.overflowY}`);
    if (r.width <= 1 && r.height <= 1) return ritaglia;
    return (r.width > 1 && r.right + window.scrollX <= 0) || (r.height > 1 && r.bottom + window.scrollY <= 0);
  }
  function mostrato(el) {
    const cs = stile(el);
    if (!cs) return false;
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
    if (cs.contentVisibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
    return !nascostoAgliOcchi(el, cs);
  }
  function testoLeggibile(el) {
    const cs = stile(el);
    if (!cs) return true;
    if (parseFloat(cs.fontSize) < 4) return false;
    const c = String(cs.color || '');
    return !(c === 'transparent' || /rgba\([^)]*,\s*0(?:\.0+)?\)$/.test(c));
  }
  function inVista(el) {
    try {
      if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true })) return false;
    } catch (_) {}
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = stile(el);
    return !!cs && !nascostoAgliOcchi(el, cs);
  }

  function valoreVisibile(el) {
    const tag = el.tagName.toUpperCase();
    if (tag === 'SELECT') {
      const o = el.selectedOptions && el.selectedOptions[0];
      return o ? breve(o.text, 200) : '';
    }
    const tipo = String(el.type || '').toLowerCase();
    if (tag === 'INPUT' && !/^(text|search|email|url|tel|number|date|time|datetime-local|month|week|)$/.test(tipo)) return '';
    return breve(el.value, 4000);
  }

  // Il testo come lo legge una persona: niente di nascosto, a capo dove la pagina va a capo.
  function testoDi(radice, max = 400000) {
    const pezzi = [];
    let n = 0;
    let visti = 0;
    const leggibili = new Map();
    const capo = () => {
      const u = pezzi[pezzi.length - 1];
      if (u !== undefined && u !== '\n') pezzi.push('\n');
    };
    const giro = (nodo, prof) => {
      if (n >= max || visti > 300000 || prof > 400 || !nodo) return;
      visti++;
      if (nodo.nodeType === 3) {
        const p = nodo.parentElement;
        if (p) {
          let ok = leggibili.get(p);
          if (ok === undefined) { ok = testoLeggibile(p); leggibili.set(p, ok); }
          if (!ok) return;
        }
        const t = nodo.nodeValue.replace(/[\s\u00a0]+/g, ' ');
        if (!t.trim()) {
          const u = pezzi[pezzi.length - 1];
          if (u && u !== '\n' && !u.endsWith(' ')) pezzi.push(' ');
          return;
        }
        pezzi.push(t);
        n += t.length;
        return;
      }
      if (nodo.nodeType === 11) { for (const c of nodo.childNodes) giro(c, prof + 1); return; }
      if (nodo.nodeType !== 1) return;
      const el = nodo;
      const tag = el.tagName.toUpperCase();
      if (SALTA.has(tag)) return;
      if (tag === 'BR') { capo(); return; }
      if (tag === 'SLOT') {
        const a = el.assignedNodes ? el.assignedNodes({ flatten: true }) : [];
        for (const c of (a.length ? a : el.childNodes)) giro(c, prof + 1);
        return;
      }
      if (!mostrato(el)) return;
      const d = (stile(el) || {}).display;
      const blocco = BLOCCHI.has(d);
      if (blocco) capo();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        const v = valoreVisibile(el);
        if (v) { pezzi.push(` ${v} `); n += v.length; }
        if (blocco) capo();
        return;
      }
      for (const c of (el.shadowRoot ? el.shadowRoot.childNodes : el.childNodes)) giro(c, prof + 1);
      if (blocco) capo();
      else if (d === 'table-cell') pezzi.push('  ');
    };
    giro(radice, 0);
    const testo = pezzi.join('').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{3,}/g, '  ').trim();
    return { testo, troncato: n >= max };
  }

  function tutti(sel, radice = document, out = [], prof = 0) {
    let lista = [];
    try { lista = radice.querySelectorAll(sel); } catch (_) {}
    for (const el of lista) out.push(el);
    if (prof < 6) {
      let tuttiEl = [];
      try { tuttiEl = radice.querySelectorAll('*'); } catch (_) {}
      for (const host of tuttiEl) if (host.shadowRoot) tutti(sel, host.shadowRoot, out, prof + 1);
    }
    return out;
  }

  function campo(el) {
    const tag = el.tagName.toUpperCase();
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') return /^(text|search|email|url|tel|number|)$/.test(String(el.type || '').toLowerCase());
    if (el.isContentEditable) return true;
    const r = el.getAttribute('role');
    return r === 'textbox' || r === 'searchbox';
  }
  function tipoDi(el) {
    const tag = el.tagName.toUpperCase();
    const r = el.getAttribute('role') || '';
    if (tag === 'INPUT' && /^(password|hidden|file)$/i.test(el.type || '')) return '';
    if (campo(el)) return 'campo';
    if ((tag === 'INPUT' && /^(checkbox|radio)$/i.test(el.type || ''))
      || /^(checkbox|switch|radio|menuitemcheckbox|menuitemradio)$/.test(r)) return 'casella';
    if (tag === 'SELECT' || r === 'option' || r === 'combobox') return 'scelta';
    if (r === 'row' || r === 'treeitem') return 'riga';
    if ((tag === 'A' && el.hasAttribute('href')) || r === 'link') return 'link';
    return 'pulsante';
  }
  function nomeDi(el) {
    let t = '';
    const ids = el.getAttribute('aria-labelledby');
    if (ids) {
      t = ids.split(/\s+/).map((id) => {
        const x = document.getElementById(id);
        return x ? (x.innerText || x.textContent || '') : '';
      }).join(' ');
    }
    const tag = el.tagName.toUpperCase();
    const scrivibile = tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
    if (!t.trim()) t = el.getAttribute('aria-label') || '';
    if (!t.trim() && el.labels && el.labels.length) t = el.labels[0].innerText || '';
    if (!t.trim() && tag === 'INPUT' && /^(submit|button|reset)$/i.test(el.type || '')) t = el.value || '';
    if (!t.trim() && scrivibile) t = el.getAttribute('placeholder') || el.getAttribute('aria-placeholder') || '';
    if (!t.trim() && !scrivibile) t = el.innerText || '';
    if (!t.trim()) t = el.getAttribute('title') || el.getAttribute('data-tooltip') || '';
    if (!t.trim()) {
      const img = el.querySelector && el.querySelector('img[alt]');
      if (img) t = img.getAttribute('alt') || '';
    }
    return breve(t, 160);
  }
  function leggiCampo(el) { return el.isContentEditable ? String(el.innerText || '') : String(el.value || ''); }

  function interattivi() {
    const visti = new Set();
    const out = [];
    for (const el of tutti(INTERATTIVI)) {
      if (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.getAttribute('aria-hidden') === 'true') continue;
      if (!tipoDi(el) || !inVista(el)) continue;
      const padre = el.parentElement && el.parentElement.closest(INTERATTIVI);
      if (padre && visti.has(padre) && tipoDi(padre) !== 'riga') continue;
      visti.add(el);
      out.push(el);
    }
    return out;
  }

  function moduloDiRicerca(form) {
    return form.getAttribute('role') === 'search' || !!form.closest('[role=search]')
      || !!form.querySelector('input[type=search],[role=searchbox]')
      || /\b(search|cerca|ricerca)\b/i.test(`${form.getAttribute('aria-label') || ''} ${form.getAttribute('action') || ''}`);
  }

  // Eventi del mouse costruiti, mai un gesto vero: una pagina non ci apre finestre né chiede permessi.
  function clic(el) {
    try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (_) {}
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const base = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, screenX: x, screenY: y, button: 0 };
    const P = (t, b) => { try { el.dispatchEvent(new PointerEvent(t, { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: b })); } catch (_) {} };
    const M = (t, b) => { try { el.dispatchEvent(new MouseEvent(t, { ...base, buttons: b })); } catch (_) {} };
    P('pointerover', 0); M('mouseover', 0); P('pointerdown', 1); M('mousedown', 1);
    try { if (typeof el.focus === 'function') el.focus({ preventScroll: true }); } catch (_) {}
    P('pointerup', 0); M('mouseup', 0); M('click', 0);
  }

  function scriviIn(el, testo, { inCima = false } = {}) {
    try { el.scrollIntoView({ block: 'center' }); } catch (_) {}
    try { el.focus({ preventScroll: true }); } catch (_) {}
    const sel = window.getSelection();
    if (el.isContentEditable) {
      const r = document.createRange();
      r.selectNodeContents(el);
      if (inCima) r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    } else if (typeof el.select === 'function') {
      try { el.select(); } catch (_) {}
    }
    let fatto = false;
    try { fatto = document.execCommand('insertText', false, testo); } catch (_) { fatto = false; }
    const pulito = (s) => norm(s).replace(/\s+/g, '');
    if (!fatto || !pulito(leggiCampo(el)).includes(pulito(testo))) {
      if (el.isContentEditable) {
        if (inCima) el.insertBefore(document.createTextNode(testo), el.firstChild);
        else el.textContent = testo;
      } else {
        const proto = el.tagName.toUpperCase() === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const d = Object.getOwnPropertyDescriptor(proto, 'value');
        if (d && d.set) d.set.call(el, testo); else el.value = testo;
      }
      try { el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: testo })); } catch (_) {}
      try { el.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
    }
    return leggiCampo(el);
  }

  let ultimoCambio = performance.now();
  let spia = null;
  function quiete() {
    if (!spia) {
      try {
        spia = new MutationObserver(() => { ultimoCambio = performance.now(); });
        spia.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      } catch (_) {}
    }
    return Math.round(performance.now() - ultimoCambio);
  }

  // Segni che in una pagina scrive più di un autore: chi la segna come fidata se lo sente dire.
  function segnaliAutori() {
    const campi = tutti('textarea,input,[contenteditable=""],[contenteditable="true"],[role=textbox]').filter((el) => campo(el) && inVista(el));
    const cosa = (el) => norm(`${nomeDi(el)} ${el.id || ''} ${el.getAttribute('name') || ''}`);
    const commenti = campi.some((el) => /(comment|rispond|reply|lascia un|aggiungi un|recension|review)/.test(cosa(el)));
    const editor = campi.some((el) => /(scrivi un post|crea (un )?post|nuovo post|new post|create post|start a post|write a post|a cosa stai pensando|what.s on your mind|what.s happening)/.test(cosa(el)))
      || interattivi().some((el) => /^(crea post|nuovo post|new post|create post|scrivi un post|tweet)$/.test(norm(nomeDi(el))));
    const nomi = new Set();
    for (const el of document.querySelectorAll('[rel~=author],[itemprop=author],[data-author],[class*=author],[class*=autore],[class*=username]')) {
      if (nomi.size > 30) break;
      if (!inVista(el)) continue;
      const t = norm((el.innerText || '').slice(0, 60));
      if (t) nomi.add(t);
    }
    return { commenti, editor, autori: nomi.size };
  }

  // ── posta: la casella di una scheda, guidata dai nomi che vede chi la usa ──────────────────────────────────
  const R = {
    rispondi: /^(rispondi|reply)$/,
    tutti: /^(rispondi a tutti|reply all|reply to all)$/,
    scrivi: /^(scrivi|compose|nuovo messaggio|new message)$/,
    arrivo: /^(posta in arrivo|in arrivo|inbox)\b/,
    inviati: /^(posta inviata|inviati|inviata|sent|sent mail)\b/,
    espandi: /^(espandi tutto|expand all)$/,
    cercaBtn: /^(cerca|cerca nella posta|search|search mail)$/,
    a: /^(a|destinatari|destinatari a|destinatario|to|recipients|to recipients)$/,
    oggetto: /^(oggetto|subject)$/,
    corpo: /(corpo del messaggio|message body|^corpo$|^messaggio$|^body$)/,
    daLeggere: /^(segna come da leggere|segna come non letto|segna come non letta|mark as unread)$/,
    menoRecenti: /^(meno recenti|precedenti|older)$/,
  };
  const emailIn = (s) => (String(s == null ? '' : s).match(EMAIL) || []).map((x) => x.toLowerCase());
  // Solo l'attributo che scrive Gmail: nomi mostrati, titoli e testo li sceglie chi manda la mail.
  function indirizziIn(radice) {
    return [...new Set([...radice.querySelectorAll('[email]')].flatMap((el) => emailIn(el.getAttribute('email'))))];
  }
  function conNome(re, radice, lista = null) {
    return (lista || interattivi()).filter((el) => (!radice || radice.contains(el)) && re.test(norm(nomeDi(el))));
  }
  // Il corpo di una mail può imitare ogni nome. Un comando di Gmail non è mai un link né manda un modulo: scartati
  // quelli, un clic su un'imitazione non fa niente.
  const comando = (el) => !el.form && !el.closest('a,label') && !el.isContentEditable;
  const nellaPosta = (el) => !!el.closest('[role=main],[role=dialog]');
  function restaQui(el) {
    const a = el.closest('a[href]');
    if (!a) return true;
    try { return new URL(a.href).origin === location.origin; } catch (_) { return false; }
  }
  function principale() {
    return [...document.querySelectorAll('[role=main]')].find(inVista) || document.querySelector('[role=main]') || document.body;
  }
  function campoRicerca() {
    const cand = tutti('input,textarea,[role=searchbox],[role=combobox]').filter((el) => campo(el) && inVista(el) && !nellaPosta(el));
    const per = (el) => /\b(cerca|search|ricerca)\b/.test(norm(nomeDi(el)));
    return cand.find((el) => el.closest('[role=search]') && per(el))
      || cand.find((el) => String(el.type || '').toLowerCase() === 'search')
      || cand.find(per) || null;
  }
  function cartellaDa(titolo) {
    const t = norm(titolo);
    if (/^(posta in arrivo|in arrivo|inbox)\b/.test(t)) return 'arrivo';
    if (/^(posta inviata|inviati|inviata|sent)\b/.test(t)) return 'inviati';
    if (/^(risultati|search results)\b/.test(t)) return 'ricerca';
    return '';
  }
  function account() {
    // «Oggetto - indirizzo - Gmail»: l'ultimo, perché un oggetto può contenere un indirizzo.
    const t = emailIn(document.title).pop();
    if (t) return t;
    for (const el of document.querySelectorAll('[aria-label]')) {
      const v = el.getAttribute('aria-label') || '';
      if (/account/i.test(v) && emailIn(v)[0]) return emailIn(v)[0];
    }
    return '';
  }
  function stato() {
    const ricerca = campoRicerca();
    const dentro = !!(ricerca && document.querySelector('[role=main]'));
    const els = dentro ? interattivi() : [];
    const conv = dentro && (conNome(R.rispondi, null, els).length > 0 || conNome(R.tutti, null, els).length > 0);
    return {
      dentro, vista: !dentro ? 'fuori' : (conv ? 'conversazione' : 'elenco'),
      account: account(), titolo: document.title, url: location.href, cartella: cartellaDa(document.title),
    };
  }

  function dataIn(radice) {
    for (const el of [radice, ...radice.querySelectorAll('[title],[aria-label]')]) {
      for (const k of ['title', 'aria-label']) {
        const v = el.getAttribute && el.getAttribute(k);
        if (v && v.length < 80 && /\d{1,2}[:/.\s]\d{1,2}|\d{4}/.test(v) && !/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(v)) return v.trim();
      }
    }
    return '';
  }
  function grassetto(c) {
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      const cs = stile(n.parentElement);
      return !!cs && (cs.fontWeight === 'bold' || parseInt(cs.fontWeight, 10) >= 600);
    }
    return false;
  }
  function dividi(c, t) {
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    let prima = '';
    let dopo = '';
    let trovato = false;
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement;
      if (p && !mostrato(p)) continue;
      const v = n.nodeValue;
      if (!trovato && prima.trim() && /^[\s\u00a0]*[-–—][\s\u00a0]/.test(v)) {
        trovato = true;
        dopo += v.replace(/^[\s\u00a0]*[-–—][\s\u00a0]*/, '');
        continue;
      }
      if (trovato) dopo += v; else prima += v;
    }
    if (trovato) return { oggetto: breve(prima, 300), anteprima: breve(dopo, 400) };
    const m = t.match(/^(.*?)\s[-–—]\s(.*)$/);
    return m ? { oggetto: breve(m[1], 300), anteprima: breve(m[2], 400) } : { oggetto: breve(t, 300), anteprima: '' };
  }
  function celleDi(r) {
    const c = [...r.querySelectorAll('[role=gridcell],[role=cell],td')].filter((x) => x.closest('[role=row]') === r);
    return c.length ? c : [...r.children];
  }
  // Il codice che Gmail dà a una discussione o a un messaggio: distingue due mail uguali in mittente, oggetto e minuto.
  function codiceDi(el, nome) {
    const x = el.closest(`[${nome}]`) || el.querySelector(`[${nome}]`);
    return x ? String(x.getAttribute(nome)).slice(0, 80) : '';
  }
  function firmaDi(d, r) { return norm([d.mittente, d.oggetto, d.data, codiceDi(r, 'data-legacy-thread-id')].filter(Boolean).join('|')); }
  function rigaDa(r, i) {
    const conTesto = celleDi(r).map((c) => ({ c, t: breve(testoDi(c, 4000).testo, 600) })).filter((x) => x.t);
    if (!conTesto.length) return null;
    const primo = conTesto[0];
    const ultimo = conTesto.length > 1 ? conTesto[conTesto.length - 1] : null;
    const resto = conTesto.slice(1, ultimo ? -1 : undefined).sort((a, b) => b.t.length - a.t.length);
    const mezzo = resto[0] || null;
    const { oggetto, anteprima } = mezzo ? dividi(mezzo.c, mezzo.t) : { oggetto: '', anteprima: '' };
    const indirizzi = indirizziIn(primo.c);
    const d = {
      i, mittente: breve(primo.t, 120), indirizzi, oggetto, anteprima,
      data: ultimo ? breve(dataIn(ultimo.c) || ultimo.t, 80) : '', nuovo: grassetto(primo.c),
    };
    d.firma = firmaDi(d, r);
    return { d, bersaglio: mezzo ? mezzo.c : r };
  }
  function righeVive(max = 100) {
    const rows = [...principale().querySelectorAll('[role=row]')]
      .filter((r) => !r.querySelector('[role=columnheader]') && inVista(r) && !r.closest('a,label,[role=listitem]'));
    const out = [];
    for (const r of rows) {
      if (out.length >= max) break;
      const x = rigaDa(r, out.length + 1);
      if (x) out.push(x);
    }
    return out;
  }
  function righe(max = 100) { return righeVive(max).map((x) => x.d); }
  function apriRiga(rif = {}) {
    const tutte = righeVive(200);
    let scelta = null;
    if (rif.firma) scelta = tutte.find((x) => x.d.firma === rif.firma);
    if (!scelta && rif.parole) {
      const p = norm(rif.parole).split(' ').filter(Boolean);
      scelta = tutte.find((x) => {
        const t = norm(`${x.d.mittente} ${x.d.indirizzi.join(' ')} ${x.d.oggetto} ${x.d.anteprima}`);
        return p.length && p.every((w) => t.includes(w));
      });
    }
    if (!scelta && rif.i) scelta = tutte[rif.i - 1];
    if (!scelta) return { ok: false };
    clic(scelta.bersaglio);
    return { ok: true, riga: scelta.d };
  }
  // I comandi di Gmail stanno sopra i messaggi, mai dentro uno.
  function premiSopra(re, radice) {
    const b = conNome(re, radice).find((el) => comando(el) && !el.closest('[role=listitem],[role=row]'));
    if (!b) return { ok: false };
    clic(b);
    return { ok: true };
  }
  const espandi = () => premiSopra(R.espandi, principale());
  const daLeggere = () => premiSopra(R.daLeggere, null);
  const menoRecenti = () => premiSopra(R.menoRecenti, null);
  // Il mittente apre il messaggio: se prima del suo indirizzo si legge già altro, quell'indirizzo può averlo scritto chi manda.
  function mittenteDi(it) {
    const el = it.querySelector('[email]');
    if (!el) return null;
    const w = document.createTreeWalker(it, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (el.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) return el;
      if (n.nodeValue.trim() && inVista(n.parentElement)) return null;
    }
    return el;
  }
  function conversazione() {
    const main = principale();
    const titoli = [...main.querySelectorAll('h1,h2,[role=heading]')].filter(inVista);
    const oggetto = titoli.length ? breve(testoDi(titoli[0], 600).testo, 300) : '';
    // I più esterni: un elenco dentro un messaggio l'ha scritto chi lo manda.
    const items = [...main.querySelectorAll('[role=listitem]')]
      .filter((x) => inVista(x) && !main.contains(x.parentElement.closest('[role=listitem]')));
    const messaggi = [];
    for (const it of items.slice(0, 100)) {
      const t = testoDi(it, 120000).testo;
      if (!t) continue;
      const nomeEl = mittenteDi(it);
      messaggi.push({
        mittente: breve(nomeEl ? (nomeEl.getAttribute('name') || nomeEl.innerText) : t.split('\n')[0], 120),
        indirizzo: (nomeEl && emailIn(nomeEl.getAttribute('email'))[0]) || '',
        data: breve(dataIn(it), 80),
        id: codiceDi(it, 'data-legacy-message-id'),
        testo: t,
      });
    }
    if (!messaggi.length) {
      const t = testoDi(main, 200000).testo;
      if (t) messaggi.push({ mittente: '', indirizzo: '', data: '', testo: t });
    }
    return { oggetto, messaggi };
  }
  function vaiA(cartella) {
    const re = cartella === 'inviati' ? R.inviati : R.arrivo;
    const b = conNome(re).find((el) => /^(link|pulsante|riga)$/.test(tipoDi(el)) && !nellaPosta(el) && restaQui(el));
    if (!b) return { ok: false };
    clic(b);
    return { ok: true, nome: nomeDi(b) };
  }
  function cerca(q) {
    const c = campoRicerca();
    if (!c) return { ok: false, motivo: 'nessuna-ricerca' };
    scriviIn(c, String(q || ''));
    const k = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true };
    try { c.dispatchEvent(new KeyboardEvent('keydown', k)); } catch (_) {}
    try { c.dispatchEvent(new KeyboardEvent('keypress', k)); } catch (_) {}
    try { c.dispatchEvent(new KeyboardEvent('keyup', k)); } catch (_) {}
    return { ok: true };
  }
  // Se l'Invio costruito non è bastato: il pulsante della lente, o il modulo di ricerca.
  function inviaRicerca() {
    const c = campoRicerca();
    const form = c && c.closest('form');
    const radice = (c && (c.closest('[role=search]') || form)) || null;
    const b = radice ? conNome(R.cercaBtn, radice).find((el) => !campo(el)) : null;
    if (b) { clic(b); return { ok: true, via: 'pulsante' }; }
    if (form && moduloDiRicerca(form) && typeof form.requestSubmit === 'function') {
      try { form.requestSubmit(); return { ok: true, via: 'modulo' }; } catch (_) {}
    }
    return { ok: false };
  }
  function area(el) { const r = el.getBoundingClientRect(); return r.width * r.height; }
  function campiBozza(radice) {
    const campi = tutti('input,textarea,[contenteditable=""],[contenteditable="true"],[role=textbox],[role=combobox]', radice)
      .filter((el) => inVista(el) && (campo(el) || el.getAttribute('role') === 'combobox'));
    // Gmail cambia l'etichetta del campo A fra versioni e lingue («Destinatari A», «A destinatari»): conta la parola, non Cc e Ccn.
    const a = campi.find((el) => {
      const n = norm(nomeDi(el));
      return R.a.test(n) || /^(destinatari|to\b)/.test(n) || (/\b(destinatari|destinatario|recipients)\b/.test(n) && !/\b(cc|ccn|bcc)\b/.test(n));
    });
    const oggetto = campi.find((el) => R.oggetto.test(norm(nomeDi(el))));
    const corpi = campi.filter((el) => el.isContentEditable);
    const corpo = corpi.find((el) => R.corpo.test(norm(nomeDi(el)))) || corpi.sort((x, y) => area(y) - area(x))[0] || null;
    return { a, oggetto, corpo };
  }
  // L'ultima bozza scritta da Filo, e quelle già aperte quando ha premuto Scrivi o Rispondi: in una bozza dell'utente,
  // che può avere un altro destinatario, non si scrive.
  let mia = null;
  let giaAperte = null;
  function bozze() {
    const dialoghi = [...document.querySelectorAll('[role=dialog]')].filter(inVista).reverse();
    const main = principale();
    return [...dialoghi.map((d) => ({ radice: d, dialogo: true, ...campiBozza(d) })), { radice: main, dialogo: false, ...campiBozza(main) }]
      .filter((x) => x.corpo && (x.dialogo || !x.corpo.closest('[role=dialog]')));
  }
  // `genere`: 'mia' la bozza di Filo ancora aperta, 'nuova' quella comparsa dopo Scrivi, 'risposta' quella dentro la
  // conversazione, o in una finestra comparsa dopo Rispondi.
  function bozzaAperta(genere) {
    const tutte = bozze();
    if (genere === 'mia') return tutte.find((x) => mia && x.corpo === mia.deref()) || null;
    const comparsa = (x) => !!giaAperte && !giaAperte.has(x.corpo);
    if (genere === 'risposta') return tutte.find((x) => !x.dialogo) || tutte.find(comparsa) || null;
    return tutte.find(comparsa) || null;
  }
  function apriBozza(b) {
    if (!b) return { ok: false };
    giaAperte = new WeakSet(bozze().map((x) => x.corpo));
    clic(b);
    return { ok: true };
  }
  function apriScrivi() {
    return apriBozza(conNome(R.scrivi).find((el) => comando(el) && !nellaPosta(el)));
  }
  function apriRisposta(aTutti) {
    return apriBozza(conNome(aTutti ? R.tutti : R.rispondi, principale()).filter(comando).pop());
  }
  function letturaBozza(genere) {
    const f = bozzaAperta(genere);
    if (!f) return { aperta: false };
    const destinatari = [];
    // Il riquadro della bozza, non la conversazione intorno: i mittenti dei messaggi sopra non sono destinatari.
    let intestazione = f.corpo.parentElement;
    for (let k = 0; intestazione && intestazione !== f.radice && k < 12; k++) {
      if (intestazione.querySelector('[email],[data-hovercard-id]') || (f.a && intestazione.contains(f.a))) break;
      intestazione = intestazione.parentElement;
    }
    intestazione = intestazione || f.radice;
    for (const el of intestazione.querySelectorAll('[email],[data-hovercard-id]')) {
      if (f.corpo && f.corpo.contains(el)) continue;
      for (const e of emailIn(`${el.getAttribute('email') || ''} ${el.getAttribute('data-hovercard-id') || ''}`)) if (!destinatari.includes(e)) destinatari.push(e);
    }
    if (f.a) for (const e of emailIn(leggiCampo(f.a))) if (!destinatari.includes(e)) destinatari.push(e);
    return {
      aperta: true, destinatari, oggetto: f.oggetto ? leggiCampo(f.oggetto) : '',
      testo: f.corpo ? String(f.corpo.innerText || '') : '',
    };
  }
  // `prima` è il testo che Filo aveva scritto in questa bozza: quello si sostituisce, quello dell'utente resta sotto.
  function compila({ genere = '', a = '', oggetto = '', testo = '', prima = '' } = {}) {
    const f = bozzaAperta(genere);
    if (!f) return { ok: false, motivo: 'nessuna-bozza' };
    mia = new WeakRef(f.corpo);
    // Nel registro del clic nelle pagine (motorePagina.js): finché la bozza è aperta ogni clic che può farla partire,
    // anche «Programma invio», chiede il sì.
    const S = window.__filoMotore || (window.__filoMotore = { rif: [null], di: new WeakMap() });
    S.scritti = [...(S.scritti || []).filter((r) => r.deref() !== f.corpo), mia];
    if (a) {
      if (!f.a) return { ok: false, motivo: 'nessun-destinatario' };
      // Una bozza ripresa ha già il destinatario fra le etichette: riscriverlo lo raddoppierebbe.
      const gia = [...f.radice.querySelectorAll('[email]')].some((x) => norm(x.getAttribute('email')) === norm(a));
      if (!gia) scriviIn(f.a, String(a));
    }
    if (oggetto && f.oggetto) scriviIn(f.oggetto, String(oggetto));
    if (testo) {
      const attuale = norm(f.corpo.innerText || '');
      if (!attuale) scriviIn(f.corpo, String(testo), { inCima: f.corpo.childNodes.length > 0 });
      else if (prima && attuale === norm(prima)) scriviIn(f.corpo, String(testo));
      else scriviIn(f.corpo, `${testo}\n\n`, { inCima: true });
    }
    return { ok: true };
  }

  window.__filoPagina = {
    versione: VERSIONE,
    quiete, segnaliAutori,
    posta: {
      stato, righe, apriRiga, espandi, daLeggere, menoRecenti, conversazione, vaiA, cerca, inviaRicerca,
      apriScrivi, apriRisposta, compila, letturaBozza, bozzaAperta: (genere) => {
        const f = bozzaAperta(genere);
        return f ? { a: !!f.a, dialogo: f.dialogo } : null;
      },
    },
  };
}

// Lo stesso mondo di motorePagina.js: la bozza scritta qui deve vederla il suo registro.
const MONDO = 1575;
const CODICE = `(${paginaGuidata.toString()})();`;

module.exports = { MONDO, CODICE };
