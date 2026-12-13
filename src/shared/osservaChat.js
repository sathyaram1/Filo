// Le app di messaggi osservate chat per chat (#2984), logica pura: i profili dei siti noti, lo script che legge la pagina,
// cosa dice di nuovo l'elenco delle chat, quali chat sono ammesse e come si dice da dove viene un messaggio. Niente DOM
// qui fuori dallo script, niente Electron: il giro lo fa src/main/services/osservaChat.js. Regole: tests/unit/osservaChat.test.mjs.
(function (global) {
  'use strict';

  const NOME_MAX = 120;
  const SCELTE_MAX = 200;
  // Quanti messaggi si leggono al più da una chat aperta per leggerli: oltre, sono i più recenti.
  const LEGGI_MAX = 20;
  // Quante anteprime per chat si ricordano: un «sta scrivendo…» che torna all'anteprima di prima non è un messaggio.
  const ANTEPRIME_VISTE = 30;
  // Le prime righe dell'elenco: una chat mai vista che compare lì con dei non letti è appena salita per un messaggio.
  const RIGHE_IN_CIMA = 6;

  // I siti noti, come dati: chi riconosce la pagina (host e un segno nel DOM), l'elenco delle chat, la chat aperta e i suoi
  // messaggi. Un profilo che non trova né chat né elenco vale come nessun profilo: la scheda si osserva come le altre.
  // Fuori dal suo host vale solo un segno che nessun altro sito ha; `soloSulSito` per i segni generici (un forum con
  // link «/t/» non è Messenger).
  const PROFILI = Object.freeze([
    {
      id: 'whatsapp', app: 'WhatsApp', host: ['web.whatsapp.com'], segno: '#pane-side',
      elenco: { riga: '#pane-side [role="listitem"], #pane-side [role="row"]', nome: 'span[title]', anteprima: 'span[title]',
        nonLetti: '[aria-label*="unread" i], [aria-label*="non lett" i]', scorre: '#pane-side' },
      aperta: '#main header span[title], #main header span[dir="auto"]',
      messaggi: { riga: '#main [data-pre-plain-text]', autoreAttr: 'data-pre-plain-text', testo: '.selectable-text', mio: '.message-out' },
    },
    {
      id: 'telegram-a', app: 'Telegram', host: ['web.telegram.org'], segno: '.chat-list .ListItem.Chat',
      elenco: { riga: '.chat-list .ListItem.Chat', nome: '.fullName', anteprima: '.last-message', nonLetti: '.ChatBadge:not(.pinned)', scorre: '.chat-list' },
      aperta: '.MiddleHeader .fullName',
      messaggi: { riga: '.messages-container .Message', autore: '.message-title-name, .sender-title', testo: '.text-content', mio: '.own' },
    },
    {
      id: 'telegram-k', app: 'Telegram', host: ['web.telegram.org'], segno: '.chatlist .chatlist-chat',
      elenco: { riga: '.chatlist .chatlist-chat', nome: '.peer-title', anteprima: '.row-subtitle, .dialog-subtitle',
        nonLetti: '.dialog-subtitle-badge-unread, .badge-unread', scorre: '.chatlist-container' },
      aperta: '.chat.active .top .peer-title',
      messaggi: { riga: '.chat.active .bubble[data-mid]', autore: '.name .peer-title, .colored-name', testo: '.translatable-message, .message', mio: '.is-out' },
    },
    {
      id: 'discord', app: 'Discord', host: ['discord.com'], soloSulSito: true, segno: '[data-list-item-id^="private-channels-"]',
      elenco: { riga: '[data-list-item-id^="private-channels-"]', nome: '[class*="name_"]', anteprima: '', nonLetti: '[class*="numberBadge"]' },
      aperta: 'section[aria-label] h1, [class*="titleWrapper"] h1',
      messaggi: { riga: 'ol[data-list-id="chat-messages"] > li[id^="chat-messages-"]', autore: '[id^="message-username-"]', testo: '[id^="message-content-"]', mio: '' },
    },
    {
      id: 'messenger', app: 'Messenger', host: ['messenger.com', 'facebook.com'], soloSulSito: true, segno: '[role="navigation"] a[href*="/t/"]',
      elenco: { riga: '[role="navigation"] a[href*="/t/"]', nome: 'span[dir="auto"]', anteprima: 'span[dir="auto"] ~ span, div[dir="auto"] + div span', nonLetti: '[aria-label*="unread" i], [aria-label*="non lett" i]' },
      aperta: '[role="main"] h2 span, [role="main"] h1 span',
      messaggi: { riga: '[role="main"] [role="row"]', autore: 'h4 span, h5 span', testo: 'div[dir="auto"]', mio: '' },
    },
  ]);

  // Un nome di chat come si confronta: la stessa chat scritta con un altro spazio, maiuscole o forma Unicode è la stessa.
  function norma(n) {
    return String(n == null ? '' : n).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  const pulito = (n) => String(n == null ? '' : n).replace(/\s+/g, ' ').trim().slice(0, NOME_MAX);

  // Gira nella pagina, nel mondo isolato: tutto quello che usa sta qui dentro (o arriva per argomento). `cmd.fai`:
  // 'leggi' → lo scatto (app, chat aperta, elenco, messaggi della chat aperta) o null; 'apri' → clic sulla riga di
  // `cmd.nome`, true se c'era; 'chiudi' → Esc, per tornare a nessuna chat aperta.
  function paginaChat(profili, cmd, normaFn) {
    const qsa = (root, sel) => { try { return sel ? Array.from(root.querySelectorAll(sel)) : []; } catch (_) { return []; } };
    const qs = (root, sel) => qsa(root, sel)[0] || null;
    const testo = (el) => (el ? String(el.innerText || el.textContent || '') : '').replace(/\s+/g, ' ').trim();
    const host = String(location.hostname || '').replace(/^www\./, '');
    const suo = (p) => p.host.some((h) => host === h || host.endsWith('.' + h));
    const P = cmd && cmd.id ? profili.find((p) => p.id === cmd.id)
      : profili.find((p) => suo(p) && qs(document, p.segno)) || profili.find((p) => !p.soloSulSito && qs(document, p.segno));
    if (!P) return null;
    const righe = () => { const l = qsa(document, P.elenco.riga); return l.filter((r) => !l.some((o) => o !== r && o.contains(r))); };
    const nomeDi = (r) => { const el = qs(r, P.elenco.nome); return el ? { el, nome: String(el.getAttribute('title') || testo(el)).trim() } : { el: null, nome: '' }; };
    if (cmd && cmd.fai === 'apri') {
      const r = righe().find((x) => normaFn(nomeDi(x).nome) === normaFn(cmd.nome));
      if (!r) return false;
      const bersaglio = nomeDi(r).el || r;
      for (const tipo of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
        const Ev = tipo.startsWith('pointer') && typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
        bersaglio.dispatchEvent(new Ev(tipo, { bubbles: true, cancelable: true, composed: true, button: 0, buttons: /down$/.test(tipo) ? 1 : 0 }));
      }
      return true;
    }
    if (cmd && cmd.fai === 'chiudi') {
      for (const tipo of ['keydown', 'keyup']) document.dispatchEvent(new KeyboardEvent(tipo, { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
      return true;
    }
    const scorre = P.elenco.scorre ? qs(document, P.elenco.scorre) : null;
    const inCima = !scorre || scorre.scrollTop < 30;
    const lista = righe().slice(0, 300).map((r, i) => {
      const { el: nomeEl, nome } = nomeDi(r);
      // L'anteprima è la riga intera sotto il nome (in un gruppo porta chi scrive), senza il numero dei non letti.
      let anteprima = '';
      let intera = true;
      const cand = qsa(r, P.elenco.anteprima).filter((el) => el !== nomeEl && !(nomeEl && (el.contains(nomeEl) || nomeEl.contains(el))));
      const el = cand[cand.length - 1];
      if (el) {
        let su = el;
        while (su.parentElement && su.parentElement !== r && r.contains(su.parentElement) && !(nomeEl && su.parentElement.contains(nomeEl))) su = su.parentElement;
        const copia = su.cloneNode(true);
        for (const b of qsa(copia, P.elenco.nonLetti)) b.remove();
        anteprima = String(copia.textContent || '').replace(/\s+/g, ' ').trim();
        // Un sito che accorcia l'anteprima a volte tiene il testo intero nel title.
        const pieno = String(el.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
        const corto = String(el.textContent || '').replace(/\s+/g, ' ').trim();
        if (pieno && corto && pieno !== corto && anteprima.includes(corto)) anteprima = anteprima.replace(corto, pieno);
        intera = !/(…|\.\.\.)$/.test(anteprima);
      }
      const badge = qs(r, P.elenco.nonLetti);
      const cifre = badge ? parseInt(testo(badge).replace(/\D+/g, ''), 10) : 0;
      const rett = r.getBoundingClientRect();
      return { nome, anteprima: anteprima.slice(0, 2000), intera, nonLetti: badge ? (cifre > 0 ? cifre : 1) : 0, y: rett.top, i };
    }).filter((x) => x.nome);
    const ordine = lista.slice().sort((a, b) => (a.y - b.y) || (a.i - b.i));
    const elenco = lista.map((x) => ({ nome: x.nome, anteprima: x.anteprima, intera: x.intera, nonLetti: x.nonLetti, alto: inCima && ordine.indexOf(x) < cmd.cima }));
    const apertaEl = qs(document, P.aperta);
    const aperta = apertaEl ? String(apertaEl.getAttribute('title') || testo(apertaEl)).trim() : '';
    let chi = '';
    const messaggi = qsa(document, P.messaggi.riga).slice(-200).map((m) => {
      const mio = !!P.messaggi.mio && !!(m.matches(P.messaggi.mio) || m.closest(P.messaggi.mio) || qs(m, P.messaggi.mio));
      let autore = '';
      if (P.messaggi.autoreAttr) {
        const a = /\]\s*([^:]+?):\s*$/.exec(String(m.getAttribute(P.messaggi.autoreAttr) || ''));
        autore = a ? a[1].trim() : '';
      } else autore = testo(qs(m, P.messaggi.autore));
      // Nei gruppi il nome sta sul primo messaggio di una serie: i seguenti sono suoi.
      if (autore) chi = autore;
      return { chi: autore || chi, testo: testo(qs(m, P.messaggi.testo) || m).slice(0, 2000), mio };
    }).filter((m) => m.testo);
    if (!elenco.length && !aperta) return null;
    return { profilo: P.id, app: P.app, aperta, elenco, messaggi };
  }

  // Il codice per executeJavaScriptInIsolatedWorld: la funzione qui sopra con i profili e il comando.
  function codice(cmd = { fai: 'leggi' }) {
    return `(${paginaChat.toString()})(${JSON.stringify(PROFILI)}, ${JSON.stringify({ ...cmd, cima: RIGHE_IN_CIMA })}, ${norma.toString()})`;
  }

  // La scelta dell'utente: tutte le chat, o quelle per nome. Vuota e non tutte = la prima chat che si aprirà.
  function scelta(s) {
    const tutte = !!(s && s.tutte === true);
    const visti = new Set();
    const chat = [];
    for (const n of (s && Array.isArray(s.chat) ? s.chat : [])) {
      const p = pulito(n);
      if (!p || visti.has(norma(p))) continue;
      visti.add(norma(p));
      chat.push(p);
      if (chat.length >= SCELTE_MAX) break;
    }
    return { tutte, chat: tutte ? [] : chat };
  }

  function ammessa(s, nome) {
    if (!nome) return false;
    if (s && s.tutte) return true;
    const k = norma(nome);
    return !!(s && Array.isArray(s.chat) && s.chat.some((c) => norma(c) === k));
  }

  // I nomi chiesti a parole («il gruppo del calcetto») diventano quelli dell'elenco: uguali, o contenuti in uno solo.
  // Quelli che l'elenco non ha restano come sono: la chat può essere più giù nella lista.
  function risolvi(richiesti, nomiElenco) {
    const elenco = (Array.isArray(nomiElenco) ? nomiElenco : []).map(pulito).filter(Boolean);
    return (Array.isArray(richiesti) ? richiesti : []).map((r) => {
      const k = norma(r);
      if (!k) return '';
      const uguale = elenco.find((n) => norma(n) === k);
      if (uguale) return uguale;
      const dentro = elenco.filter((n) => norma(n).includes(k));
      return dentro.length === 1 ? dentro[0] : pulito(r);
    }).filter(Boolean);
  }

  function cambia(s, op) {
    const ora = scelta(s);
    if (!op) return ora;
    if (op.modo === 'tutte') return { tutte: true, chat: [] };
    if (op.modo === 'aperta') return scelta({ chat: op.aperta ? [op.aperta] : [] });
    if (op.aggiungi) return ora.tutte ? ora : scelta({ chat: [...ora.chat, op.aggiungi] });
    if (op.togli) return scelta({ chat: ora.chat.filter((c) => norma(c) !== norma(op.togli)) });
    return ora;
  }

  const virgolette = (n) => `«${pulito(n)}»`;
  function elencoParole(lista) {
    if (lista.length <= 1) return lista.join('');
    return `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`;
  }

  function descrivi(s) {
    const v = scelta(s);
    if (v.tutte) return 'tutte le chat';
    if (!v.chat.length) return 'la prima chat che aprirai';
    return `${v.chat.length === 1 ? 'la chat' : 'le chat'} ${elencoParole(v.chat.map(virgolette))}`;
  }

  const SCRIVE = /(sta scrivendo|stanno scrivendo|sta registrando|is typing|are typing|typing|recording audio|scrive)\s*(…|\.\.\.)?$/i;

  // Cosa dice di nuovo l'elenco delle chat rispetto a quello di prima. `memoria` null = prima lettura: fa da base.
  // Nuovo è un contatore dei non letti salito, o un'anteprima mai vista in quella chat (un messaggio scritto dal
  // telefono non alza il contatore). La chat aperta la segue la sua conversazione, non l'elenco.
  function novitaDallElenco(memoria, elenco, { aperta = '', scelta: s = null } = {}) {
    const prima = memoria instanceof Map ? memoria : null;
    const dopo = new Map(prima || []);
    const novita = [];
    for (const r of Array.isArray(elenco) ? elenco : []) {
      const k = norma(r && r.nome);
      if (!k) continue;
      const v = prima && prima.get(k);
      const nonLetti = Math.max(0, Number(r.nonLetti) || 0);
      const anteprima = String(r.anteprima || '');
      const inScrittura = SCRIVE.test(anteprima);
      const viste = v ? v.viste.slice() : [];
      if (anteprima && !inScrittura && !viste.includes(anteprima)) { viste.push(anteprima); if (viste.length > ANTEPRIME_VISTE) viste.shift(); }
      dopo.set(k, { viste, nonLetti, anteprima: inScrittura && v ? v.anteprima : anteprima });
      if (!prima || k === norma(aperta) || !ammessa(s, r.nome)) continue;
      let nuovi = 0;
      if (v) {
        if (nonLetti > v.nonLetti) nuovi = nonLetti - v.nonLetti;
        else if (anteprima && !inScrittura && !v.viste.includes(anteprima)) nuovi = 1;
      } else if (r.alto && nonLetti > 0) nuovi = nonLetti;
      const daContatore = v ? nonLetti > v.nonLetti : nonLetti > 0;
      if (nuovi > 0) novita.push({ nome: pulito(r.nome), chiave: k, anteprima: inScrittura ? '' : anteprima, intera: r.intera !== false, nuovi, daContatore });
    }
    return { novita, memoria: dopo };
  }

  // Delle righe della chat aperta, quelle nuove che stanno dopo l'ultima già vista: un messaggio arriva in fondo, mentre
  // quelle che compaiono sopra sono la storia che la pagina carica scorrendo in su, o dopo aver aperto la chat.
  function inCoda(viste, righe) {
    const lista = Array.isArray(righe) ? righe : [];
    const qui = new Map();
    let ultimaVista = -1;
    const nuove = [];
    lista.forEach((r, i) => {
      const n = (qui.get(r) || 0) + 1;
      qui.set(r, n);
      if (n > ((viste && viste.get(r)) || 0)) nuove.push(i);
      else ultimaVista = i;
    });
    return nuove.filter((i) => i > ultimaVista).map((i) => lista[i]);
  }

  // L'anteprima basta se è un messaggio solo e si legge intero; altrimenti la chat si apre e si legge.
  function bastaLAnteprima(n) {
    return !!n && n.nuovi === 1 && n.intera && !!String(n.anteprima || '').trim();
  }

  // Le righe della chat aperta come le confronta l'osservatore: chi scrive e cosa.
  function riga(m) {
    const chi = m && m.mio ? 'Tu' : pulito(m && m.chi);
    const t = String((m && m.testo) || '').replace(/\s+/g, ' ').trim();
    return chi ? `${chi}: ${t}` : t;
  }

  // Dalla chat aperta per leggerla: gli ultimi `n` messaggi arrivati (quelli degli altri, se il contatore li ha
  // contati), o l'ultimo se il segno era un'anteprima nuova.
  function ultimi(messaggi, n, { daContatore = true } = {}) {
    const lista = Array.isArray(messaggi) ? messaggi : [];
    const k = Math.min(LEGGI_MAX, Math.max(1, Number(n) || 1));
    const scelti = daContatore ? lista.filter((m) => !m.mio) : lista;
    return scelti.slice(-k);
  }

  // Da dove viene il testo, per la bolla e per il modello: chi l'ha scritto e in quale chat.
  function provenienza({ chat = '', da = [] } = {}) {
    const c = pulito(chat);
    const chi = [...new Set((Array.isArray(da) ? da : [da]).map(pulito).filter(Boolean))];
    if (!c) return chi.length ? elencoParole(chi.slice(0, 4)) : '';
    if (!chi.length || (chi.length === 1 && norma(chi[0]) === norma(c))) return `chat ${virgolette(c)}`;
    const nomi = chi.length > 4 ? `${chi.slice(0, 3).join(', ')} e altri` : elencoParole(chi);
    return `${nomi} nella chat ${virgolette(c)}`;
  }

  // Chi scrive in un'anteprima di gruppo («Mario: arrivo»); in una chat a due è la chat stessa.
  function autoreAnteprima(anteprima, chat) {
    const m = /^([^:]{1,60}):\s+\S/.exec(String(anteprima || ''));
    return m ? m[1].trim() : pulito(chat);
  }

  global.SN_OSSERVA_CHAT = Object.freeze({
    PROFILI, LEGGI_MAX, RIGHE_IN_CIMA, NOME_MAX,
    norma, codice, scelta, ammessa, risolvi, cambia, descrivi, novitaDallElenco, inCoda, bastaLAnteprima, riga, ultimi,
    provenienza, autoreAnteprima,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
