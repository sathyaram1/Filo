// L'app Wi-Fi della colonna destra della home (#2400): la collegata, le conosciute in vista, le nuove (la password si
// scrive qui) e «Non in vista». Le righe delle reti le disegna anche per il riquadro rapido (riga()); ordine, nomi e
// icone li decide il main (retiWifi.js), collegarsi lo fa wifiSistema.js. Non tocca il DOM al caricamento.
(function (global) {
  'use strict';

  let d = null;
  let host = null;
  let aperta = false;
  let vista = null;
  let inserto = null;
  let titolo = null;
  let righe = null;
  let erroreNuove = null;
  let nuove = [];
  let firmaNuove = '';
  let spento = false;
  let rilettura = null;
  // La rete nuova a cui si sta scrivendo la password: il suo pannello resta finché non si chiude.
  let password = null;

  const S = () => global.SN_DASH_SISTEMA;
  const P = () => global.SN_DASH_SIS_PEZZI;
  const ICONS = () => (d && d.ICONS) || global.SN_ICONS || {};
  const icona = (nome, ...a) => (typeof ICONS()[nome] === 'function' ? ICONS()[nome](...a) : '');
  const el = (tag, cls, testo) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  };
  // La scansione appena chiesta (Windows, Linux) arriva qualche secondo dopo l'apertura: una seconda lettura la prende.
  const RILETTURA_MS = 4000;
  const AIUTO_NUOVE = 'Le reti che il computer vede adesso e non ha mai usato: un clic per collegarti';

  function init(deps) {
    d = deps;
    host = deps.host;
    if (!host) return;
    // Su e giù fra le righe, come nel riquadro; i campi (password, Rinomina) tengono le loro frecce.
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

  // Il clic sulla voce della rete: la colonna diventa l'app, le reti in vista sono già lette (o si leggono adesso).
  function apri() {
    if (!host) return;
    if (!aperta) {
      aperta = true;
      global.SN_DASH_COLONNA.prendi('wifi', { host, chiudi, clicFuori: true });
      costruisci();
    }
    const x = host.querySelector('.dash-pannello-x');
    if (x) x.focus({ preventScroll: true });
  }

  function chiudi() {
    if (!aperta) return;
    aperta = false;
    const altra = global.SN_DASH_COLONNA.inCambio();
    clearTimeout(rilettura);
    rilettura = null;
    password = null;
    daChiedere = null;
    S().lasciaColonna();
    host.replaceChildren();
    vista = null;
    inserto = null;
    firmaNuove = '';
    global.SN_DASH_COLONNA.lascia('wifi');
    if (!altra && d.chat) d.chat.focus({ preventScroll: true });
  }

  function costruisci() {
    host.replaceChildren();
    const x = el('button', 'dash-pannello-x dash-bt-x');
    x.type = 'button';
    x.title = 'Chiudi';
    x.setAttribute('aria-label', 'Chiudi il Wi-Fi');
    x.innerHTML = icona('close', 14);
    x.addEventListener('click', (e) => { e.preventDefault(); chiudi(); });
    inserto = el('div', 'dash-wifi-nuove');
    inserto.hidden = true;
    titolo = el('div', 'dash-sis-titolo dash-bt-titolo', 'Reti nuove');
    titolo.title = AIUTO_NUOVE;
    righe = el('div', 'dash-bt-righe');
    erroreNuove = el('div', 'dash-sis-errore');
    erroreNuove.hidden = true;
    inserto.append(titolo, righe, erroreNuove);
    host.append(x);
    nuove = [];
    spento = false;
    vista = S().vistaInColonna(host, {
      voce: 'rete',
      inserto,
      decoraRiga: (opt) => P().conMenu(opt, S().vociRiga),
      conElenco: elencoArrivato,
      // Spento il Wi-Fi le nuove non valgono più; riacceso, l'elenco si rilegge da sé e le riporta.
      radioCambiata: (acceso) => { if (acceso === false) { spento = true; nuove = []; ridisegnaNuove(); } },
    });
  }

  // Ogni elenco letto (anche ridecorato dal main): le nuove in vista. Un pannello della password aperto non si rifà.
  // `questo`: la vista che disegna. Il primo elenco (quello già letto all'apertura della home) arriva prima che
  // vistaInColonna ritorni: senza, le righe nuove nascerebbero senza vista e dopo un collegamento l'app non si rileggerebbe.
  function elencoArrivato(r, { aggiorno = false, questo = null } = {}) {
    if (!aperta) return;
    if (questo) vista = questo;
    spento = r.acceso === false;
    nuove = Array.isArray(r.nuove) ? r.nuove : [];
    ridisegnaNuove();
    passwordChiesta();
    if (!aggiorno && !rilettura) rilettura = setTimeout(() => { if (aperta) S().ricaricaVista(vista); }, RILETTURA_MS);
  }

  function ridisegnaNuove() {
    if (!righe) return;
    inserto.hidden = spento || !nuove.length;
    if (password && password.opt.isConnected) return;
    const firma = JSON.stringify(nuove.map((v) => [v.nome, v.mostrato, v.icona, v.tacche, v.protetta]));
    if (firma === firmaNuove && righe.childElementCount === nuove.length) return;
    firmaNuove = firma;
    righe.replaceChildren(...nuove.map((v) => riga(vista, v)));
  }

  // ── La riga di una rete: nel riquadro rapido come nell'app ──

  function iconaRete(v) {
    const k = typeof v.icona === 'string' && v.icona ? `rete${v.icona[0].toUpperCase()}${v.icona.slice(1)}` : 'reteAltro';
    return icona(typeof ICONS()[k] === 'function' ? k : 'reteAltro', 18);
  }

  function riga(questo, v) {
    const nome = S().nomeDi(v);
    // Col Wi-Fi spento nessuna rete è collegata, anche se la lettura è arrivata un attimo prima.
    const collegato = v.attiva === true && !(questo && questo.ultimo && questo.ultimo.wifi === false);
    // Il clic sulla collegata non ha niente da collegare: apre i comandi della rete, come il suo tasto destro.
    const opt = P().creaOpzione('', (o) => (collegato ? menuDi(o) : collega(o, questo, v)), `dash-sis-disp dash-wifi-rete${v.nuova ? ' dash-wifi-nuova' : ''}`);
    const ico = el('span', 'dash-sis-disp-icona');
    ico.innerHTML = iconaRete(v);
    const testo = el('span', 'dash-sis-disp-testo');
    testo.appendChild(el('span', 'dash-sis-disp-nome', nome));
    if (nome !== v.nome) testo.appendChild(el('span', 'dash-sis-disp-vero', v.nome));
    opt.append(ico, testo);
    // La forza del segnale e il lucchetto: si leggono a colpo d'occhio, la parola sta nell'hover.
    if (v.tacche || v.protetta) {
      const segno = el('span', 'dash-wifi-segno');
      if (v.tacche) segno.insertAdjacentHTML('beforeend', icona('reteSegnale', 15, v.tacche));
      if (v.protetta) segno.insertAdjacentHTML('beforeend', icona('lock', 11));
      segno.setAttribute('aria-hidden', 'true');
      opt.appendChild(segno);
    }
    const forza = v.tacche ? ['', 'segnale debole', 'segnale discreto', 'segnale buono', 'segnale pieno'][v.tacche] : '';
    const chiave = v.protetta ? 'con password' : v.sicurezza === 'aperta' ? 'aperta, senza password' : '';
    const dettagli = [forza, chiave].filter(Boolean).join(', ');
    opt.dataset.rete = v.nome;
    if (v.gruppo) opt.dataset.gruppo = v.gruppo;
    opt.setAttribute('aria-label', `${nome}${nome !== v.nome ? ` (${v.nome})` : ''}${collegato ? ', collegata' : v.nuova ? ', nuova' : ''}${dettagli ? `, ${dettagli}` : ''}`);
    opt.title = `${collegato ? 'Collegato a' : 'Collegati a'} «${nome}»${nome !== v.nome ? `\n${v.nome}` : ''}${dettagli ? `\n${dettagli[0].toUpperCase()}${dettagli.slice(1)}` : ''}`;
    if (collegato) opt.classList.add('dash-sis-attuale');
    opt._riga = { cosa: 'wifi', v, questo, collegato };
    opt._collega = () => collega(opt, questo, v);
    S().trascinabile(opt, () => `${nome}${nome !== v.nome ? ` (${v.nome})` : ''}, rete Wi-Fi${collegato ? ' collegata' : v.nuova ? ' nuova' : ''}`);
    if (questo && questo.decoraRiga) questo.decoraRiga(opt);
    return opt;
  }

  function menuDi(opt) {
    const M = global.SN_MENU;
    const items = S().vociRiga(opt);
    if (!M || !items.length) return;
    const r = opt.getBoundingClientRect();
    M.open({ x: r.left + 24, y: r.bottom, items });
  }

  // ── Collegarsi ──

  // Quali protezioni vogliono la password lo dice il main in ogni riga (retiWifi.js).
  const chiedePassword = (v) => v.chiedePassword === true;

  // Una conosciuta come dal riquadro; una nuova con la password chiesta qui, e l'errore accanto alle nuove.
  async function collega(opt, questo, v, pw) {
    if (!v.nuova) { S().esegui(opt, { cosa: 'wifi', rete: v.nome }, () => S().ricaricaVista(questo)); return; }
    // Una rete aziendale o col vecchio WEP non si configura da qui: il main lo dice, con le impostazioni del sistema.
    if (chiedePassword(v) && pw == null) { chiediPassword(opt, questo, v); return; }
    const dove = password && password.opt === opt ? password : null;
    const giro = vista;
    P().inAttesa(dove ? dove.vai : opt, true);
    S().mostraErrore(erroreNuove, null);
    const r = await S().comanda({ cosa: 'wifi', rete: v.nome, ...(pw != null ? { password: pw } : {}) });
    P().inAttesa(dove ? dove.vai : opt, false);
    // L'app chiusa (o riaperta) nel frattempo: riuscito lo dice la voce della rete, un rifiuto un avviso.
    if (!aperta || vista !== giro) {
      if (!r.ok) { try { global.SN_POPUP?.showToast?.([r.frase || P().NON_RISPOSTO, r.dove].filter(Boolean).join(' ')); } catch (_) {} }
      return;
    }
    if (r.ok) {
      chiudiPassword();
      S().ricaricaVista(questo);
      return;
    }
    if (r.servePassword && chiedePassword(v)) {
      if (!dove) chiediPassword(opt, questo, v);
      mostraErrorePassword(r);
      return;
    }
    S().mostraErrore(erroreNuove, r);
  }

  function chiediPassword(opt, questo, v) {
    if (password && password.opt === opt) { password.campo.focus(); return; }
    chiudiPassword();
    const nome = S().nomeDi(v);
    const pannello = el('div', 'dash-wifi-password');
    pannello.setAttribute('role', 'group');
    pannello.setAttribute('aria-label', `Password di ${nome}`);
    const frase = el('div', 'dash-bt-codice-frase');
    frase.append(document.createTextNode('La password di '), el('b', '', nome));
    const fila = el('div', 'dash-wifi-campo');
    const campo = el('input', 'dash-bt-codice-campo');
    campo.type = 'password';
    campo.autocomplete = 'off';
    campo.spellcheck = false;
    campo.setAttribute('aria-label', `Password di ${nome}`);
    // Vedere quello che si scrive: una password sbagliata per un tasto si trova prima di provarla.
    const occhio = el('button', 'dash-wifi-occhio');
    occhio.type = 'button';
    const mostra = (si) => {
      campo.type = si ? 'text' : 'password';
      occhio.innerHTML = icona(si ? 'eyeOff' : 'eye', 15);
      occhio.title = si ? 'Nascondi' : 'Mostra';
      occhio.setAttribute('aria-label', si ? 'Nascondi la password' : 'Mostra la password');
      occhio.setAttribute('aria-pressed', String(si));
    };
    mostra(false);
    occhio.addEventListener('click', (e) => { e.preventDefault(); mostra(campo.type === 'password'); campo.focus(); });
    fila.append(campo, occhio);
    const errore = el('div', 'dash-sis-errore');
    errore.hidden = true;
    // La regola della password (lunghezza, caratteri) è del main, che dice il motivo: qui solo «niente scritto».
    const vai = P().creaOpzione('Collegati', () => { if (campo.value) collega(opt, questo, v, campo.value); else campo.focus(); });
    campo.addEventListener('input', () => { campo.classList.remove('dash-bt-codice-errato'); errore.hidden = true; });
    campo.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); vai.click(); }
      else if (e.key === 'Escape') { e.preventDefault(); chiudiPassword(); opt.focus(); }
    });
    pannello.append(frase, fila, errore, vai);
    opt.after(pannello);
    password = { opt, pannello, campo, vai, errore };
    opt.setAttribute('aria-expanded', 'true');
    campo.focus({ preventScroll: true });
  }

  function mostraErrorePassword(r) {
    if (!password) return;
    S().mostraErrore(password.errore, r);
    password.campo.classList.add('dash-bt-codice-errato');
    password.campo.focus();
    password.campo.select();
  }

  function chiudiPassword() {
    if (!password) return;
    const { opt, pannello } = password;
    password = null;
    pannello.remove();
    opt.removeAttribute('aria-expanded');
    ridisegnaNuove();
  }

  // Una rete nuova chiesta a parole vuole la password: l'app si apre sul suo campo appena la riga c'è.
  let daChiedere = null;
  function chiediPasswordDi(rete) {
    apri();
    daChiedere = rete;
    passwordChiesta();
  }
  function passwordChiesta() {
    if (!daChiedere || !aperta || !righe) return;
    const opt = [...righe.children].find((o) => o.dataset && o.dataset.rete === daChiedere);
    if (!opt || !opt._collega) return;
    daChiedere = null;
    opt._collega();
  }

  global.SN_DASH_WIFI = { init, apri, chiudi, riga, chiediPasswordDi, aperta: () => aperta };
})(typeof globalThis !== 'undefined' ? globalThis : self);
