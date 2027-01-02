// I pezzi del riquadro di sistema della home e dell'app Bluetooth della colonna (#874, #2396): la voce che si sceglie,
// l'attesa con la rotellina, l'errore che dice perché e apre le impostazioni. Non chiede niente al main da sé (chi la
// usa passa `send`), non decide le frasi (le scrive il main, comandiSistema.js e frasiSistema.js).
(function (global) {
  'use strict';

  // Le frasi d'errore le scrive il main; questa è solo per una risposta che non arriva.
  const NON_RISPOSTO = 'Filo non ha risposto: riprova.';

  function creaOpzione(testo, fn, cls = '') {
    const opt = document.createElement('div');
    opt.className = `sn-select-option${cls ? ` ${cls}` : ''}`;
    opt.setAttribute('role', 'menuitem');
    opt.tabIndex = 0;
    opt.textContent = testo;
    const vai = () => { if (opt.getAttribute('aria-disabled') !== 'true') fn(opt); };
    opt.addEventListener('click', vai);
    opt.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); vai(); }
    });
    return opt;
  }

  // Su e giù fra le voci che si vedono; un campo tiene le sue frecce.
  function frecce(e, dove) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (e.target && e.target.matches && e.target.matches('textarea, input:not([type="checkbox"])')) return;
    const opzioni = [...dove.querySelectorAll('.sn-select-option:not([aria-disabled="true"]):not([hidden])')].filter((o) => o.offsetParent);
    if (!opzioni.length) return;
    e.preventDefault();
    const f = document.activeElement;
    const i = opzioni.indexOf(f && f.closest ? f.closest('.sn-select-option') : null);
    opzioni[(i + (e.key === 'ArrowDown' ? 1 : -1) + opzioni.length) % opzioni.length].focus();
  }

  // Una voce del computer nella griglia: il disegno (l'ora, per l'orologio) e sotto il valore. `fa`: { apri, riquadro(punto),
  // passa, frase(), conta(come), gesto(ev) } di chi la tiene.
  function creaVoce(v, fa) {
    const el = document.createElement('div');
    el.className = 'dash-altro-app dash-sis-voce';
    el.dataset.voce = v;
    el.dataset.id = v;
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.draggable = true;
    el.hidden = true;
    const icona = document.createElement('span');
    icona.className = 'dash-sis-icona';
    const testo = document.createElement('span');
    testo.className = 'dash-sis-testo dash-altro-nome';
    el.append(icona, testo);
    if (fa.passa) el.addEventListener('pointerenter', fa.passa);
    el.addEventListener('click', () => { fa.conta('clic'); fa.apri(el); });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      fa.conta('tasto_destro');
      fa.riquadro(el, { x: e.clientX, y: e.clientY });
    });
    el.addEventListener('keydown', (e) => {
      const menu = e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10');
      if (!menu && e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      fa.conta('tastiera');
      if (menu) fa.riquadro(el);
      else fa.apri(el);
    });
    // Trascinata in una chat, la voce porta la sua frase: «Batteria al 42%, in carica».
    el.addEventListener('dragstart', (e) => {
      const frase = fa.frase();
      if (!frase || !e.dataTransfer) { e.preventDefault(); return; }
      e.dataTransfer.setData('text/plain', frase);
      e.dataTransfer.effectAllowed = 'copy';
      global.SN_GESTI?.marca(e.dataTransfer, 'voce_sistema');
    });
    // Presa da una chat, la voce è trascinata in chat; lasciata dove nessuno la prende, un trascinamento a vuoto.
    el.addEventListener('dragend', (e) => {
      const ev = global.SN_GESTI && global.SN_GESTI.fine(e, 'voce_sistema');
      if (ev) fa.gesto(ev);
      else if (global.SN_GESTI) fa.conta('trascina_in_chat');
    });
    return { el, icona, testo, chiaveIcona: null };
  }

  function inAttesa(opt, si) {
    if (!opt) return;
    opt.classList.toggle('dash-sis-occupato', si);
    if (si) opt.setAttribute('aria-disabled', 'true');
    else opt.removeAttribute('aria-disabled');
    if (si && !opt.querySelector('.dash-sis-rotella')) {
      const r = document.createElement('span');
      r.className = 'dash-sis-rotella';
      r.setAttribute('aria-hidden', 'true');
      opt.prepend(r);
    } else if (!si) {
      const r = opt.querySelector('.dash-sis-rotella');
      if (r) r.remove();
    }
    global.SN_MOTO.inCorso(opt, si);
  }

  function rigaAttesa(testo) {
    const attesa = document.createElement('div');
    attesa.className = 'dash-sis-attesa';
    const rot = document.createElement('span');
    rot.className = 'dash-sis-rotella';
    rot.setAttribute('aria-hidden', 'true');
    attesa.append(rot, document.createTextNode(testo));
    return attesa;
  }

  let send = null;
  let MSG = null;
  function init(deps) {
    send = deps.send;
    MSG = deps.MSG;
  }

  // Un comando non riuscito dice perché, e se manca un permesso apre il posto dove si concede.
  function mostraErrore(dove, r) {
    if (!dove) return;
    dove.replaceChildren();
    dove.hidden = !r;
    if (!r) return;
    global.SN_MOTO.errore();
    try { Promise.resolve(send({ type: MSG.CONTATORI_EVENTO, misura: 'avviso', chiave: 'comando_sistema_non_riuscito' })).catch(() => {}); } catch (_) {}
    const frase = document.createElement('div');
    frase.textContent = r.frase || NON_RISPOSTO;
    dove.appendChild(frase);
    if (r.dove) {
      const come = document.createElement('div');
      come.className = 'dash-sis-come';
      come.textContent = r.dove;
      dove.appendChild(come);
    }
    if (r.apri) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dash-sis-apri';
      b.textContent = 'Apri le impostazioni';
      b.addEventListener('click', () => { send({ type: MSG.SISTEMA_APRI_IMPOSTAZIONI, chiave: r.apri }).catch(() => {}); });
      dove.appendChild(b);
    }
  }

  // Al clic il riquadro sta sopra la voce, o sotto se sopra non c'è posto; al tasto destro parte dal puntatore.
  function posiziona(el, ancora, punto) {
    const { w, h } = global.SN_PUNTI_FINESTRA.misura(el);
    let x;
    let y;
    if (punto) {
      x = punto.x;
      y = punto.y + h > global.innerHeight - 4 ? punto.y - h : punto.y;
    } else {
      // Una voce che non si vede (tolta dalla griglia, o la sua colonna è nascosta) lascia il riquadro nell'angolo.
      const siVede = ancora.checkVisibility({ visibilityProperty: true });
      const r = siVede ? ancora.getBoundingClientRect() : { right: global.innerWidth - 12, top: 0, bottom: 6 };
      x = r.right - w;
      y = r.top - h - 6 >= 4 ? r.top - h - 6 : r.bottom + 6;
    }
    global.SN_PUNTI_FINESTRA.posa(el, x, y);
  }

  // Il menu di una riga delle app della colonna (#2396, #2400): i tre puntini con le stesse voci del suo tasto destro,
  // per chi non lo usa. `voci(opt)` le dà.
  function conMenu(opt, voci) {
    if (!opt || opt.querySelector('.dash-bt-piu')) return;
    const b = document.createElement('button');
    b.className = 'dash-bt-piu';
    b.type = 'button';
    b.title = 'Altro';
    b.setAttribute('aria-label', 'Altri comandi');
    const icone = global.SN_ICONS || {};
    b.innerHTML = typeof icone.puntini === 'function' ? icone.puntini(16) : '';
    const apriMenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const M = global.SN_MENU;
      const items = voci(opt);
      if (!M || !items.length) return;
      const r = b.getBoundingClientRect();
      M.open({ x: r.left, y: r.bottom, items });
    };
    b.addEventListener('click', apriMenu);
    b.addEventListener('mousedown', (e) => e.stopPropagation());
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') apriMenu(e); else if (e.key !== 'Tab') e.stopPropagation(); });
    opt.appendChild(b);
  }

  // Il nome e l'icona di un dispositivo li sceglie il main (dispositiviVicini.js); una rete ha solo il nome.
  const nomeDi = (v) => (typeof v.mostrato === 'string' && v.mostrato.trim() ? v.mostrato : v.nome);
  function iconaDispositivo(v) {
    const icone = global.SN_ICONS || {};
    const k = typeof v.icona === 'string' && v.icona ? `disp${v.icona[0].toUpperCase()}${v.icona.slice(1)}` : '';
    const f = icone[k] || icone.dispAltro || icone.bluetooth;
    return typeof f === 'function' ? f(18) : '';
  }

  // Radio accesa, spenta o null (non si sa) dalla descrizione della voce: l'unica risposta per la voce, il suo riquadro
  // e l'interruttore delle Impostazioni rapide (#1696.1). Collegati al Wi-Fi vuol dire acceso, anche da rileggere.
  function radioAccesa(voce, x) {
    if (!x) return null;
    if (voce === 'bluetooth') return x.ignoto ? null : !x.spento;
    if (x.wifi === true || (x.wifi == null && x.icona === 'wifi')) return true;
    return x.wifi === false ? false : null;
  }
  function etichettaRadioWifi(x) {
    const acceso = radioAccesa('rete', x);
    if (acceso === true) return 'Spegni il Wi-Fi';
    return acceso === false || x.offline ? 'Accendi il Wi-Fi' : null;
  }

  // Cosa fa l'Annulla di una riga di sistema nella chat, dal comando che la disfa.
  function fraseAnnulla(a) {
    if (a.cosa === 'volume') {
      // Tutto quello che il clic rimette: un «Annulla» che ne nomina metà sembra che lasci l'altra.
      const muto = a.muto === true ? 'muto' : '';
      const parti = [
        a.uscita && (a.uscita === 'predefinita' ? 'riporta sull\'uscita del computer' : `riporta l'audio su «${a.uscita}»`),
        a.microfono && `rimetti il microfono «${a.microfono}»`,
        a.livello != null ? `rimetti il volume ${global.SN_SISTEMA.alPercento(a.livello)}${muto && `, ${muto}`}` : muto && 'rimetti muto',
        a.muto === false && 'togli il muto',
      ].filter(Boolean).join(', ');
      return parti ? parti[0].toUpperCase() + parti.slice(1) : 'Annulla';
    }
    if (a.modalita) return `Rimetti ${global.SN_BATTERIA.nomeModalita(a.modalita).toLowerCase()}`;
    if (a.luminosita != null) return `Rimetti la luminosità al ${a.luminosita}%`;
    if (a.dimentica) return 'Dimentica il dispositivo';
    if (a.collega != null) return a.collega ? 'Ricollega' : 'Scollega';
    return a.acceso != null ? `${a.acceso ? 'Riaccendi' : 'Rispegni'} ${a.cosa === 'wifi' ? 'il Wi-Fi' : 'il Bluetooth'}` : 'Annulla';
  }

  // Su e giù fra le righe di un'app della colonna, come nel riquadro; campi e cursori tengono le loro frecce.
  function frecceFraRighe(host) {
    host.addEventListener('keydown', (e) => frecce(e, host));
  }

  global.SN_DASH_SIS_PEZZI = {
    init, NON_RISPOSTO, creaVoce, creaOpzione, frecce, inAttesa, rigaAttesa, mostraErrore, posiziona, conMenu,
    nomeDi, iconaDispositivo, radioAccesa, etichettaRadioWifi, fraseAnnulla, frecceFraRighe,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
