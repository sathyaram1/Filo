// L'app Bluetooth della colonna destra della home (#2396): gli abbinati in vista, i nuovi che il computer vede (la ricerca
// parte da sola) e «Non in vista», ognuno con la sua gestione. Le righe degli abbinati e il loro menu li fa
// dashboard-sistema.js; cercare, abbinare e i codici li fa il main (bluetoothNuovi.js). Non tocca il DOM al caricamento.
(function (global) {
  'use strict';

  let d = null;
  let host = null;
  let aperta = false;
  let vista = null;
  let inserto = null;
  let titolo = null;
  let righe = null;
  let erroreNuovi = null;
  let pannelloCodice = null;
  let cercaOpt = null;
  let cercando = false;
  let giroRicerca = 0;
  let cercata = false;
  let spento = false;
  let nuovi = [];
  let firmaNuovi = '';
  let abbinando = null;
  let codiceAperto = null;

  const S = () => global.SN_DASH_SISTEMA;
  const P = () => global.SN_DASH_SIS_PEZZI;
  const ICONS = () => (d && d.ICONS) || global.SN_ICONS || {};
  const icona = (nome, px) => (typeof ICONS()[nome] === 'function' ? ICONS()[nome](px) : '');
  const el = (tag, cls, testo) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  };
  const AIUTO_NUOVI = 'Un dispositivo si fa vedere quando è pronto ad abbinarsi: di solito si tiene premuto il suo tasto del Bluetooth finché la luce lampeggia.';

  function init(deps) {
    d = deps;
    host = deps.host;
    if (!host) return;
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    if (!global.SN_VOCI_PAGINA.includes(vociMenu)) global.SN_VOCI_PAGINA.push(vociMenu);
    // Su e giù fra le righe, come nel riquadro; il campo del codice e quello di Rinomina tengono le loro frecce.
    host.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      const opzioni = [...host.querySelectorAll('.sn-select-option:not([aria-disabled="true"]):not([hidden])')].filter((o) => o.offsetParent);
      if (!opzioni.length) return;
      e.preventDefault();
      const i = opzioni.indexOf(document.activeElement.closest ? document.activeElement.closest('.sn-select-option') : null);
      opzioni[(i + (e.key === 'ArrowDown' ? 1 : -1) + opzioni.length) % opzioni.length].focus();
    });
  }

  // Il clic sulla voce della griglia: la colonna diventa l'app e la ricerca dei nuovi parte subito.
  function apri() {
    if (!host) return;
    if (!aperta) {
      aperta = true;
      global.SN_DASH_COLONNA.prendi('bluetooth', { host, chiudi, clicFuori: true });
      costruisci();
      cerca();
    }
    const x = host.querySelector('.dash-pannello-x');
    if (x) x.focus({ preventScroll: true });
  }

  function chiudi() {
    if (!aperta) return;
    aperta = false;
    const altra = global.SN_DASH_COLONNA.inCambio();
    // Chiusa mentre un dispositivo aspetta il codice: è un no, e l'abbinamento si ferma invece di aspettare un minuto.
    if (codiceAperto && codiceAperto.daRispondere) rispondi(codiceAperto.giro, false);
    nascondiCodice();
    S().lasciaColonna();
    host.replaceChildren();
    vista = null;
    inserto = null;
    global.SN_DASH_COLONNA.lascia('bluetooth');
    if (!altra && d.chat) d.chat.focus({ preventScroll: true });
  }

  function costruisci() {
    host.replaceChildren();
    const x = el('button', 'dash-pannello-x dash-bt-x');
    x.type = 'button';
    x.title = 'Chiudi';
    x.setAttribute('aria-label', 'Chiudi il Bluetooth');
    x.innerHTML = icona('close', 14);
    x.addEventListener('click', (e) => { e.preventDefault(); chiudi(); });
    inserto = el('div', 'dash-bt-nuovi');
    titolo = el('div', 'dash-sis-titolo dash-bt-titolo');
    titolo.title = AIUTO_NUOVI;
    pannelloCodice = el('div', 'dash-bt-codice');
    pannelloCodice.hidden = true;
    pannelloCodice.setAttribute('role', 'alert');
    righe = el('div', 'dash-bt-righe');
    erroreNuovi = el('div', 'dash-sis-errore');
    erroreNuovi.hidden = true;
    inserto.append(titolo, pannelloCodice, righe, erroreNuovi);
    host.append(x);
    vista = S().vistaInColonna(host, {
      inserto,
      decoraRiga: (opt) => conMenu(opt),
      // Riacceso il Bluetooth, i nuovi si cercano da soli; spento, quelli di prima non valgono più.
      radioCambiata: (acceso) => { if (acceso === true) cerca(); else if (acceso === false) { nuovi = []; spento = true; ridisegna(); } },
    });
    cercaOpt = P().creaOpzione('Cerca altri dispositivi', () => cerca(), 'dash-bt-cerca');
    cercaOpt.title = AIUTO_NUOVI;
    vista.comandi.insertBefore(cercaOpt, vista.elenco);
    ridisegna();
  }

  // ── Cercare ──

  async function cerca() {
    if (!aperta || cercando) return;
    cercando = true;
    const giro = ++giroRicerca;
    P().inAttesa(cercaOpt, true);
    ridisegnaTitolo();
    const r = await S().comanda({ cosa: 'bluetooth', cerca: true });
    if (giro !== giroRicerca) return;
    cercando = false;
    cercata = true;
    if (!aperta) return;
    P().inAttesa(cercaOpt, false);
    if (!r.ok) {
      S().mostraErrore(erroreNuovi, r);
      nuovi = [];
    } else {
      S().mostraErrore(erroreNuovi, null);
      spento = r.spento === true;
      nuovi = Array.isArray(r.nuovi) ? r.nuovi : [];
    }
    ridisegna();
  }

  // Il main ha dato un nome o un'icona nuova a uno dei nuovi: le righe si rifanno se cambia il dato, mai sotto un clic.
  function nuoviArrivati(lista) {
    if (!aperta || !Array.isArray(lista) || abbinando) return;
    const ci = new Set(nuovi.map((v) => v.indirizzo));
    nuovi = lista.filter((v) => ci.has(v.indirizzo));
    ridisegna();
  }

  function ridisegnaTitolo() {
    if (!titolo) return;
    const testo = spento ? 'Col Bluetooth spento non si vedono dispositivi nuovi'
      : nuovi.length ? 'Nuovi in vista'
        : cercando || !cercata ? 'Cerco dispositivi nuovi…' : 'Nessun dispositivo nuovo in vista';
    titolo.replaceChildren(document.createTextNode(testo));
    if (cercando) {
      const r = el('span', 'dash-sis-rotella dash-sis-aggiorno');
      r.setAttribute('aria-hidden', 'true');
      r.title = 'Cerco';
      titolo.appendChild(r);
    }
  }

  function ridisegna() {
    ridisegnaTitolo();
    if (!righe) return;
    const firma = JSON.stringify(nuovi.map((v) => [v.indirizzo, v.mostrato, v.icona]));
    if (firma === firmaNuovi && righe.childElementCount === nuovi.length) return;
    firmaNuovi = firma;
    righe.replaceChildren(...nuovi.map(rigaNuovo));
  }

  function rigaNuovo(v) {
    const nome = S().nomeDi(v);
    const opt = P().creaOpzione('', (o) => abbina(o, v), 'dash-sis-disp dash-bt-nuovo');
    const ico = el('span', 'dash-sis-disp-icona');
    ico.innerHTML = S().iconaDispositivo(v);
    const testo = el('span', 'dash-sis-disp-testo');
    testo.appendChild(el('span', 'dash-sis-disp-nome', nome));
    if (nome !== v.nome) testo.appendChild(el('span', 'dash-sis-disp-vero', v.nome));
    opt.append(ico, testo);
    opt.dataset.indirizzo = v.indirizzo || '';
    opt.setAttribute('aria-label', `${nome}${nome !== v.nome ? ` (${v.nome})` : ''}, nuovo`);
    opt.title = `Abbina e collega «${nome}»${nome !== v.nome ? `\n${v.nome}` : ''}`;
    opt._nuovo = v;
    S().trascinabile(opt, () => `${nome}${nome !== v.nome ? ` (${v.nome})` : ''}, Bluetooth nuovo da abbinare`);
    conMenu(opt);
    return opt;
  }

  // ── Abbinare ──

  async function abbina(opt, v) {
    if (abbinando) return;
    abbinando = { indirizzo: v.indirizzo, opt };
    P().inAttesa(opt, true);
    S().mostraErrore(erroreNuovi, null);
    const r = await S().comanda({ cosa: 'bluetooth', dispositivo: v.nome, indirizzo: v.indirizzo, abbina: true });
    abbinando = null;
    nascondiCodice();
    if (!aperta) return;
    P().inAttesa(opt, false);
    if (!r.ok) { S().mostraErrore(erroreNuovi, r); return; }
    nuovi = nuovi.filter((x) => x.indirizzo !== v.indirizzo);
    ridisegna();
    S().ricarica();
  }

  // Il dispositivo chiede un codice (anche per un abbinamento chiesto in chat): l'app lo mostra, e risponde da qui.
  function codice(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.fase === 'fine') {
      if (codiceAperto && codiceAperto.giro === msg.giro) nascondiCodice();
      // Abbinato altrove (la chat): l'elenco lo mostra fra gli abbinati, e non più fra i nuovi.
      if (aperta && msg.ok && !abbinando) { nuovi = nuovi.filter((x) => x.indirizzo !== msg.indirizzo); ridisegna(); S().ricarica(); }
      return;
    }
    if (msg.fase !== 'chiede' || !['ConfirmPinMatch', 'ProvidePin', 'DisplayPin'].includes(msg.tipo)) return;
    if (!aperta) {
      if (document.visibilityState !== 'visible') return;
      apri();
    }
    mostraCodice(msg);
  }

  function rispondi(giro, si, pin) {
    try { Promise.resolve(d.send({ type: d.MSG.SISTEMA_ABBINA_RISPOSTA, giro, si, ...(pin != null ? { pin } : {}) })).catch(() => {}); } catch (_) {}
  }

  const cifre = (pin) => String(pin || '').replace(/^(\d{3})(\d{3})$/, '$1 $2');

  function mostraCodice(msg) {
    if (!pannelloCodice) return;
    codiceAperto = { giro: msg.giro, daRispondere: msg.tipo !== 'DisplayPin' };
    const nome = String(msg.nome || 'il dispositivo');
    pannelloCodice.replaceChildren();
    pannelloCodice.dataset.tipo = msg.tipo;
    const frase = el('div', 'dash-bt-codice-frase');
    const valore = el('div', 'dash-bt-codice-valore', cifre(msg.pin));
    if (msg.tipo === 'ConfirmPinMatch') {
      frase.append(document.createTextNode('Il codice su '), el('b', '', nome), document.createTextNode(' è questo?'));
      const si = P().creaOpzione('Sì, è lo stesso', () => { rispondi(msg.giro, true); attesaCodice(); });
      const no = P().creaOpzione('No, annulla', () => { rispondi(msg.giro, false); nascondiCodice(); });
      pannelloCodice.append(frase, valore, si, no);
      pannelloCodice.hidden = false;
      si.focus({ preventScroll: true });
    } else if (msg.tipo === 'DisplayPin') {
      frase.append(document.createTextNode('Scrivi questo codice su '), el('b', '', nome), document.createTextNode(', poi Invio'));
      pannelloCodice.append(frase, valore);
      pannelloCodice.hidden = false;
    } else {
      frase.append(document.createTextNode('Scrivi il codice di '), el('b', '', nome));
      const campo = el('input', 'dash-bt-codice-campo');
      campo.type = 'text';
      campo.inputMode = 'numeric';
      campo.maxLength = 16;
      campo.autocomplete = 'off';
      campo.placeholder = 'di solito 0000';
      campo.setAttribute('aria-label', `Codice di ${nome}`);
      const vai = P().creaOpzione('Abbina', () => {
        const pin = campo.value.trim();
        if (!/^[0-9A-Za-z]{1,16}$/.test(pin)) { campo.focus(); campo.classList.add('dash-bt-codice-errato'); return; }
        rispondi(msg.giro, true, pin);
        attesaCodice();
      });
      campo.addEventListener('input', () => campo.classList.remove('dash-bt-codice-errato'));
      campo.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); vai.click(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); rispondi(msg.giro, false); nascondiCodice(); }
      });
      pannelloCodice.append(frase, campo, vai);
      pannelloCodice.hidden = false;
      campo.focus({ preventScroll: true });
    }
  }
  // Data la risposta, il riquadro resta finché il dispositivo non ha finito: dice che aspetta.
  function attesaCodice() {
    if (codiceAperto) codiceAperto.daRispondere = false;
    if (!pannelloCodice) return;
    pannelloCodice.replaceChildren(P().rigaAttesa('Abbino…'));
  }
  function nascondiCodice() {
    codiceAperto = null;
    if (!pannelloCodice) return;
    pannelloCodice.hidden = true;
    pannelloCodice.replaceChildren();
  }

  // ── Il menu della riga: gli stessi comandi del tasto destro, per chi non lo usa ──

  function conMenu(opt) {
    if (!opt || opt.querySelector('.dash-bt-piu')) return;
    const b = el('button', 'dash-bt-piu');
    b.type = 'button';
    b.title = 'Altro';
    b.setAttribute('aria-label', 'Altri comandi');
    b.innerHTML = icona('puntini', 16);
    const apriMenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const M = global.SN_MENU;
      const items = vociRiga(opt);
      if (!M || !items.length) return;
      const r = b.getBoundingClientRect();
      M.open({ x: r.left, y: r.bottom, items });
    };
    b.addEventListener('click', apriMenu);
    b.addEventListener('mousedown', (e) => e.stopPropagation());
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') apriMenu(e); else if (e.key !== 'Tab') e.stopPropagation(); });
    opt.appendChild(b);
  }

  function vociRiga(opt) {
    if (opt._riga) return S().vociRiga(opt);
    const v = opt._nuovo;
    if (!v) return [];
    const nome = S().nomeDi(v);
    const voce = (label, nomeIcona, fai) => ({ type: 'item', icon: icona(nomeIcona, 16), label, onClick: () => { Promise.resolve(fai()).catch(() => {}); } });
    return [
      voce('Abbina e collega', 'bluetooth', () => abbina(opt, v)),
      voce('Copia il nome', 'copy', () => navigator.clipboard.writeText(nome).catch(() => {})),
      voce('Cerca altri dispositivi', 'search', () => cerca()),
    ];
  }

  // Il tasto destro su una riga dei nuovi; quelle degli abbinati le serve dashboard-sistema.js.
  function vociMenu(target) {
    const e = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const opt = e && e.closest ? e.closest('.dash-bt-nuovo') : null;
    return opt && host && host.contains(opt) ? vociRiga(opt) : [];
  }

  global.SN_DASH_BLUETOOTH = { init, apri, chiudi, cerca, codice, nuoviArrivati, aperta: () => aperta };
})(typeof globalThis !== 'undefined' ? globalThis : self);
