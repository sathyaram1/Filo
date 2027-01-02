// Sotto una risposta, ciò che è passato dal guardiano (#4500): i ricordi salvati, quelli da controllare, quelli fermati e
// gli indirizzi non aperti, in quest'ordine. Un gesto su un ricordo lo fa il main (MSG.FILO_RICORDO), che ridà la riga.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const { makeActivityRow, conRiquadri } = global.SN_DASH_ATT_RIGHE;
  const RA = global.SN_RIGHE_ATTIVITA;

  // Oltre queste righe dello stesso tipo, le altre stanno dietro «e altri N».
  const VISTE = 3;
  const QUADERNO = 'filo://quaderno/quaderno.html';

  let send = null;

  const elemento = (tag, classe, testo = '') => {
    const el = document.createElement(tag);
    el.className = classe;
    if (tag === 'button') el.type = 'button';
    if (testo) el.textContent = testo;
    return el;
  };
  const icona = (n) => (global.SN_ICONS && typeof global.SN_ICONS[n] === 'function' ? global.SN_ICONS[n](16) : '');
  const copia = (testo) => { navigator.clipboard.writeText(testo).catch(() => {}); };
  function premibile(el, fn) {
    el.tabIndex = 0;
    el.addEventListener('click', fn);
    el.addEventListener('keydown', (e) => {
      if (e.target !== el || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      fn();
    });
  }

  // ── Un ricordo ─────────────────────────────────────────────────────────────
  // I gesti di una riga com'è adesso: `tasto` è la parola sul bottone. La stessa lista fa i bottoni e il tasto destro.
  function gestiDi(r) {
    const o = r.a._output;
    const annulla = { tasto: 'Annulla', icona: 'undo', fai: () => gesto(r, 'annulla') };
    if (o.stato === 'attesa') {
      return [
        { tasto: o.mossa === 'dimentica' ? 'Dimentica' : 'Salva', icona: 'check', fai: () => gesto(r, 'salva') },
        { tasto: 'Lascia stare', icona: 'close', fai: () => gesto(r, 'lascia') },
        ...(o.mossa === 'dimentica' ? [] : [{ menu: 'Correggi e salva', icona: 'pencil', fai: () => correggi(r, 'salva') }]),
      ];
    }
    if (o.stato === 'bloccato') {
      const tasto = o.mossa === 'correggi' ? 'Cambialo lo stesso' : o.mossa === 'dimentica' ? 'Dimenticalo lo stesso' : 'Salvalo lo stesso';
      return r.aperta ? [{ tasto, icona: 'check', fai: () => gesto(r, 'salva') }] : [];
    }
    if (o.tolta === 'tardi') return [{ tasto: 'Apri nel Quaderno', icona: 'openTab', fai: () => nelQuaderno(r) }];
    if (o.tolta) return o.perSempre ? [] : [{ tasto: 'Rimetti', icona: 'redo', fai: () => gesto(r, 'rimetti') }];
    return [
      ...(o.mossa === 'dimentica' ? [] : [{ menu: 'Correggi', icona: 'pencil', fai: () => correggi(r, 'correggi') }]),
      annulla,
    ];
  }
  const nelQuaderno = (r) => { send({ type: MSG.OPEN_URL, url: `${QUADERNO}?riga=${encodeURIComponent(r.a._output.imparato.text)}`, via: 'chat' }).catch(() => {}); };

  async function gesto(r, cosa, testo = '') {
    if (r.inCorso) return false;
    r.inCorso = true;
    for (const b of r.el.querySelectorAll('button')) b.disabled = true;
    let x = null;
    try { x = await send({ type: MSG.FILO_RICORDO, chat: r.chat, id: RA.idRicordo(r.a._output), cosa, ...(testo ? { testo } : {}) }); } catch (_) { x = null; }
    r.inCorso = false;
    const a = x && x.ok ? global.SN_ESITO.azioneRiaperta(x.voce) : null;
    if (a) {
      r.a = a;
      r.aperta = false;
      r.scatola.disegna();
      r.el.querySelector('button')?.focus({ preventScroll: true });
      return true;
    }
    // Un rifiuto non è muto, e i tasti restano: il secondo clic riprova.
    for (const b of r.el.querySelectorAll('button')) b.disabled = false;
    const errore = r.el.querySelector('.dash-imparato-errore') || r.el.appendChild(elemento('span', 'dash-imparato-errore'));
    errore.textContent = (x && x.error && x.error !== 'bad_request' && x.error) || 'Non ci sono riuscito: riprova.';
    return false;
  }

  // Si corregge al posto della riga: Invio salva, Esc o uscire lasciano com'era.
  function correggi(r, cosa) {
    const campo = elemento('textarea', 'dash-imparato-campo');
    campo.rows = 1;
    campo.value = r.a._output.imparato.text;
    campo.setAttribute('aria-label', 'Correggi il ricordo');
    const adatta = () => { campo.style.height = 'auto'; campo.style.height = `${campo.scrollHeight}px`; };
    let finito = false;
    const chiudi = async (salva) => {
      if (finito) return;
      const nuovo = campo.value.replace(/\s+/g, ' ').trim();
      if (!salva || !nuovo || (cosa === 'correggi' && nuovo === r.a._output.imparato.text)) { finito = true; r.scatola.disegna(); return; }
      finito = true;
      if (!await gesto(r, cosa, nuovo)) finito = false;
    };
    campo.addEventListener('input', adatta);
    campo.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); chiudi(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); chiudi(false); }
    });
    campo.addEventListener('blur', () => { if (!r.inCorso) chiudi(false); });
    r.el.replaceChildren(r.el.firstChild, campo);
    r.el.draggable = false;
    adatta();
    campo.focus();
    campo.setSelectionRange(campo.value.length, campo.value.length);
  }

  const voceDi = (nome, testo) => {
    const p = elemento('div', 'dash-fermo-voce', nome ? `${nome}: ` : '');
    const q = elemento('span', 'dash-fermo-testo');
    conRiquadri(q, [{ citazione: testo, nuda: true }]);
    p.appendChild(q);
    return p;
  };
  // La riga di un blocco: chiusa dice cosa non è successo, aperta il testo esatto e il perché.
  function apribile(r, testa, corpo) {
    r.el.classList.add('dash-fermo');
    testa.classList.add('dash-fermo-testa');
    testa.setAttribute('role', 'button');
    testa.setAttribute('aria-expanded', String(!!r.aperta));
    premibile(testa, () => { r.aperta = !r.aperta; r.scatola.disegna(); r.el.querySelector('.dash-fermo-testa')?.focus({ preventScroll: true }); });
    if (!r.aperta) return;
    const dentro = elemento('div', 'dash-fermo-corpo');
    dentro.append(...corpo());
    r.el.appendChild(dentro);
  }

  function disegnaRicordo(r) {
    const o = r.a._output;
    const riga = RA.rigaLezioneImparata(r.a);
    const fatta = makeActivityRow(riga.icona, riga.parti || riga.text);
    const testo = fatta.children[1];
    testo.classList.add('dash-imparato-testo');
    r.el.className = 'dash-action-step dash-activity-row dash-imparato';
    r.el.dataset.stato = o.stato || 'salvato';
    r.el.classList.toggle('dash-imparato-tolto', o.tolta === 'si');
    r.el.title = o.stato === 'attesa' ? 'Il controllo automatico non risponde: lo rifaccio appena posso' : '';
    r.el.draggable = !o.stato;
    r.el.replaceChildren(...fatta.childNodes);
    const bottoni = () => gestiDi(r).filter((g) => g.tasto).map((g) => {
      const b = elemento('button', 'dash-action-btn', g.tasto);
      b.addEventListener('click', g.fai);
      return b;
    });
    if (o.stato === 'bloccato') {
      apribile(r, testo, () => [
        ...(o.prima ? [voceDi('Prima', o.prima)] : []),
        voceDi(o.mossa === 'correggi' ? 'Dopo' : o.mossa === 'dimentica' ? 'Da dimenticare' : '', o.imparato.text),
        elemento('div', 'dash-fermo-motivo', o.motivo || ''),
        ...bottoni(),
      ]);
      return;
    }
    testo.setAttribute('role', 'link');
    premibile(testo, () => nelQuaderno(r));
    r.el.append(...bottoni());
  }

  // ── Ciò che il guardiano ha fermato: gli indirizzi in una riga sola, ogni azione nella sua ───────────────────────────
  const motivoDi = (a) => a._output.motivo || '';
  const testoFermato = (a) => a._output.url || a._output.azione || global.SN_ACTION_LEVELS.describe(a);
  const testoTrascinato = (r) => r.fermati.map((a) => [testoFermato(a), motivoDi(a)].filter(Boolean).join('\n')).join('\n');
  // Il codice che il guardiano ha letto e fermato (#4503).
  const fileDi = (r) => (r.azione && r.fermati[0]._output.file) || '';
  function disegnaFermati(r) {
    const uno = r.fermati.length === 1 ? RA.riga(r.fermati[0]) : null;
    const fatta = makeActivityRow(r.azione ? uno.icona : 'LEGGI_PAGINA', uno ? uno.parti || uno.text : `Non ho aperto ${r.fermati.length} pagine`);
    r.el.className = 'dash-action-step dash-activity-row dash-imparato';
    r.el.dataset.stato = r.azione ? 'azione' : 'indirizzo';
    r.el.title = r.aperta ? '' : r.fermati.map(motivoDi).join('\n');
    r.el.draggable = true;
    r.el.replaceChildren(...fatta.childNodes);
    if (fileDi(r)) global.SN_DASH_ATT_FILE.nomeCheApre(r.el.querySelector('.dash-altrui'), fileDi(r));
    // Di un indirizzo solo il perché è già nella riga.
    apribile(r, r.el.children[1], () => r.fermati.flatMap((a) => [voceDi('', testoFermato(a)), ...(uno && !r.azione ? [] : [elemento('div', 'dash-fermo-motivo', motivoDi(a))])]));
  }

  // ── La scatola sotto la risposta ───────────────────────────────────────────
  const scatole = new WeakMap();
  const gruppoDi = (r) => (r.fermati ? 3 : ({ attesa: 1, bloccato: 2 })[r.a._output.stato] || 0);

  function creaScatola(chat) {
    const s = { el: elemento('div', 'dash-ricordi'), chat, righe: [], aperti: new Set() };
    s.disegna = () => {
      const nodi = [];
      for (const g of [0, 1, 2, 3]) {
        const del = s.righe.filter((r) => gruppoDi(r) === g);
        const viste = s.aperti.has(g) || del.length <= VISTE ? del : del.slice(0, VISTE);
        for (const r of viste) { (r.fermati ? disegnaFermati : disegnaRicordo)(r); nodi.push(r.el); }
        if (viste.length === del.length) continue;
        const altri = elemento('button', 'dash-ricordi-altri', `e altri ${del.length - viste.length}`);
        altri.addEventListener('click', () => { s.aperti.add(g); s.disegna(); });
        nodi.push(altri);
      }
      s.el.replaceChildren(...nodi);
    };
    s.metti = (azioni) => {
      for (const a of azioni) {
        if (RA.lezioneImparata(a)) {
          const id = RA.idRicordo(a._output);
          const gia = s.righe.find((r) => r.a && RA.idRicordo(r.a._output) === id);
          if (gia) gia.a = a; else s.righe.push({ a, chat, scatola: s, el: elemento('div', '') });
        } else {
          const azione = !a._output.url;
          let r = azione ? null : s.righe.find((x) => x.fermati && !x.azione);
          if (!r) { r = { fermati: [], azione, scatola: s, el: elemento('div', '') }; s.righe.push(r); }
          r.fermati.push(a);
        }
      }
      s.disegna();
    };
    scatole.set(s.el, s);
    return s;
  }
  // Cosa di una risposta sta qui e non fra le azioni.
  const suoi = (azioni) => {
    const l = Array.isArray(azioni) ? azioni : [];
    return [...l.filter((a) => RA.lezioneImparata(a)), ...RA.fermateRimaste(l)];
  };
  // → l'elemento da appendere alla risposta, o null se non c'è niente.
  function per(azioni, { chat = '' } = {}) {
    const miei = suoi(azioni);
    if (!miei.length) return null;
    const s = creaScatola(chat);
    s.metti(miei);
    return s.el;
  }
  const daVoci = (voci) => suoi((Array.isArray(voci) ? voci : []).map((v) => global.SN_ESITO.azioneRiaperta(v)));

  // I ricordi arrivati dal main sotto una risposta che c'è già.
  function aggiungi(bolla, voci, { chat = '' } = {}) {
    const c = bolla.querySelector('.dash-ricordi');
    if (c) { scatole.get(c).metti(daVoci(voci)); return; }
    const el = per(daVoci(voci), { chat });
    if (el) bolla.appendChild(el);
  }
  // Una riga cambiata altrove (il quaderno, un'altra scheda, il guardiano che risponde dopo) cambia dov'è.
  function sostituisci(radice, voci, { chat = '' } = {}) {
    const nuove = new Map(daVoci(voci).filter((a) => RA.lezioneImparata(a)).map((a) => [RA.idRicordo(a._output), a]));
    for (const el of radice.querySelectorAll('.dash-ricordi')) {
      const s = scatole.get(el);
      if (!s || s.chat !== chat) continue;
      let cambiata = false;
      for (const r of s.righe) {
        const a = r.a && nuove.get(RA.idRicordo(r.a._output));
        if (!a || r.inCorso || JSON.stringify(a._output) === JSON.stringify(r.a._output)) continue;
        r.a = a;
        cambiata = true;
      }
      if (cambiata) s.disegna();
    }
  }

  // ── Tasto destro e trascinamento ───────────────────────────────────────────
  function rigaDi(target) {
    const nodo = target && target.nodeType === 1 ? target : target && target.parentElement;
    const el = nodo && nodo.closest ? nodo.closest('.dash-ricordi .dash-imparato') : null;
    const s = el ? scatole.get(el.closest('.dash-ricordi')) : null;
    return s ? s.righe.find((r) => r.el === el) || null : null;
  }
  function vociMenu(target) {
    const r = rigaDi(target);
    if (!r) return [];
    const voce = (label, nome, onClick) => ({ type: 'item', icon: icona(nome), label, elemento: r.el, onClick });
    if (r.azione) {
      return [
        voce('Copia il testo', 'copy', () => copia(testoTrascinato(r))),
        ...(fileDi(r) ? [voce('Mostra nella cartella', 'openTab', () => global.SN_DASH_ATT_FILE.mostraNellaCartella(r.el, { percorso: fileDi(r) }))] : []),
      ];
    }
    if (r.fermati) {
      const uno = r.fermati.length === 1;
      return [
        voce(uno ? 'Copia l\'indirizzo' : 'Copia gli indirizzi', 'link', () => copia(r.fermati.map((a) => a._output.url).join('\n'))),
        voce(uno ? 'Copia il motivo' : 'Copia i motivi', 'copy', () => copia(r.fermati.map(motivoDi).join('\n'))),
      ];
    }
    const o = r.a._output;
    const chiusa = o.stato === 'bloccato' && !r.aperta;
    return [
      ...gestiDi(r).map((g) => voce(g.menu || g.tasto, g.icona, g.fai)),
      ...(!o.stato && o.tolta !== 'tardi' ? [voce('Apri nel Quaderno', 'openTab', () => nelQuaderno(r))] : []),
      ...(chiusa ? [] : [voce('Copia il testo', 'copy', () => copia(o.imparato.text))]),
    ];
  }

  function init(deps) {
    send = deps.send;
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    if (!global.SN_VOCI_PAGINA.includes(vociMenu)) global.SN_VOCI_PAGINA.push(vociMenu);
    document.addEventListener('dragstart', (e) => {
      const r = rigaDi(e.target);
      // Il nome di un file trascina il file.
      if (e.target.closest?.('.dash-nome-file')) return;
      if (!r || !e.dataTransfer || (r.a && r.a._output.stato)) return;
      e.dataTransfer.setData('text/plain', r.fermati ? testoTrascinato(r) : r.a._output.imparato.text);
      e.dataTransfer.effectAllowed = 'copy';
    });
  }

  global.SN_DASH_ATT_RICORDI = { init, per, aggiungi, sostituisci };
})(typeof globalThis !== 'undefined' ? globalThis : window);
