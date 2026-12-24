// Gli strumenti della vista codice nel pannello di destra (#1435): riga e colonna, linguaggio, esegui, rientro, cerca
// e sostituisci, indietro e avanti. Parte di codice.html: lo stato (file, vista) lo possiede codice.js e qui si
// chiede con le funzioni di `init`. Il catalogo: src/shared/pannelliApp.js.

(function (global) {
  'use strict';

  let d = null;
  const ICONS = () => global.SN_ICONS || {};
  const icona = (nome, n = 16) => (ICONS()[nome] ? ICONS()[nome](n) : '');
  const L = () => global.SN_LINGUAGGI_CODICE;
  // Le ultime righe di quello che il comando scrive: oltre, si dice quante se ne sono tolte in testa.
  const USCITA_MAX = 200000;

  function pad(host, cls = '') {
    const p = document.createElement('div');
    p.className = `ed-mod-pad cd-el ${cls}`.trim();
    host.appendChild(p);
    return p;
  }

  function posizione(host) {
    const p = pad(host);
    p.innerHTML = '<div class="cd-el-dato" data-c="dove"></div>'
      + '<input type="text" inputmode="numeric" placeholder="Vai alla riga…" aria-label="Vai alla riga" data-c="vai" />';
    const dove = p.querySelector('[data-c="dove"]');
    const vai = p.querySelector('[data-c="vai"]');
    host._aggiorna = (pos) => {
      if (!pos) return;
      dove.textContent = `Riga ${pos.riga}, colonna ${pos.colonna}${pos.selezionati ? ` · ${pos.selezionati} selezionati` : ''}`;
      dove.title = `${pos.righe} righe in tutto`;
    };
    host._fuoco = () => { vai.focus(); vai.select(); };
    vai.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const n = parseInt(vai.value, 10);
        if (Number.isFinite(n)) { d.vista().vaiARiga(n); vai.value = ''; }
      } else if (e.key === 'Escape') { e.preventDefault(); vai.value = ''; d.vista().fuoco(); }
    });
    host._aggiorna(d.vista() && d.vista().posizione());
  }

  function lingua(host) {
    const p = pad(host);
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Linguaggio del file');
    sel.title = 'Decide i colori e il comando che esegue il file';
    p.appendChild(sel);
    const riempi = () => {
      const f = d.file();
      const auto = L().lingua(f.linguaRiconosciuta);
      const voci = Object.entries(L().LINGUE).sort((a, b) => a[1].nome.localeCompare(b[1].nome));
      sel.innerHTML = `<option value="">Riconosciuto: ${auto ? auto.nome : 'Testo'}</option>`
        + voci.map(([id, l]) => `<option value="${id}">${l.nome}</option>`).join('');
      sel.value = f.linguaScelta || '';
    };
    host._aggiorna = riempi;
    sel.addEventListener('change', () => d.cambiaLingua(sel.value));
    riempi();
  }

  function rientro(host) {
    const p = pad(host);
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Rientro');
    sel.title = 'Quello che scrive il tasto Tab, e il rientro di una riga nuova';
    p.appendChild(sel);
    const nomeDi = (u) => (u === '\t' ? 'Tab' : `${u.length} spazi`);
    const riempi = () => {
      const f = d.file();
      sel.innerHTML = `<option value="">Come nel file: ${nomeDi(f.rientroRiconosciuto)}</option>`
        + '<option value="2">2 spazi</option><option value="4">4 spazi</option><option value="8">8 spazi</option><option value="tab">Tab</option>';
      sel.value = f.rientroScelto || '';
    };
    host._aggiorna = riempi;
    sel.addEventListener('change', () => d.cambiaRientro(sel.value));
    riempi();
  }

  function cartellaDi(percorso) {
    const s = String(percorso || '');
    const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
    return i > 0 ? s.slice(0, i) : (i === 0 ? s.slice(0, 1) : '');
  }

  // Stesso motore e stesse conferme del terminale della home (dashboard-terminale.js): il comando lo decide l'utente,
  // i livelli di Filo dicono se chiedere prima.
  async function permesso(command, cwd, daFuori) {
    let v = null;
    try { v = await global.filo?.shellVaglia?.({ command, cwd, daFuori }); } catch (_) { v = null; }
    if (!v || !v.ok || v.risposta === 'si') return { via: true };
    if (v.risposta === 'no') return { via: false, no: v.no || 'Questo comando non lo lancio.' };
    const Ui = global.SN_CONFIRM_UI;
    const opts = { title: 'Filo chiede conferma', text: '', parti: Array.isArray(v.parti) ? v.parti : [], avviso: typeof v.avviso === 'string' ? v.avviso : '' };
    const ok = Ui ? await (v.digita ? Ui.confirmTyped(opts) : Ui.confirm(opts)) : global.confirm(command);
    if (!ok) { try { global.filo?.shellAnnulla?.(v.gettone); } catch (_) {} return { via: false }; }
    return { via: true, gettone: v.gettone };
  }

  function esegui(host) {
    const p = pad(host);
    p.innerHTML = '<input type="text" class="cd-comando" spellcheck="false" aria-label="Comando" data-c="cmd" />'
      + `<div class="cd-el-riga"><button type="button" data-c="via">${icona('play', 14)}<span>Esegui</span></button>`
      + '<span class="cd-esito" data-c="esito" aria-live="polite"></span></div>'
      + '<pre class="cd-uscita" data-c="out"></pre>';
    const cmd = p.querySelector('[data-c="cmd"]');
    const via = p.querySelector('[data-c="via"]');
    const esito = p.querySelector('[data-c="esito"]');
    const out = p.querySelector('[data-c="out"]');
    let corsa = null;
    let scritto = 0;
    // Solo un comando scritto qui a mano, o quello che propone Filo, si dichiara tale al main: uno incollato, o salvato
    // prima che il segno esistesse, resta non dichiarato, e per cancellare vuole la parola «conferma» (#1909.7).
    const testiDiAltri = global.SN_TESTO_DI_ALTRI.crea();
    let incollato = false;
    const riempi = () => {
      const f = d.file();
      cmd.value = f.comando || '';
      incollato = !f.comandoAMano;
      if (incollato) testiDiAltri.ricorda(cmd.value);
      cmd.placeholder = 'Il comando che esegue il file';
      cmd.title = `Parte dalla cartella del file: ${cartellaDi(f.percorso) || '-'}`;
    };
    host._aggiorna = () => { if (document.activeElement !== cmd) riempi(); };
    cmd.addEventListener('input', (e) => { incollato = testiDiAltri.dopoInput(e.inputType, cmd.value, incollato); });
    const salvaComando = () => d.cambiaComando(cmd.value, { aMano: !incollato });
    cmd.addEventListener('change', salvaComando);
    cmd.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); salvaComando(); parti(); } });
    const mostraVia = (inCorsa) => {
      via.innerHTML = inCorsa ? `${icona('close', 14)}<span>Ferma</span>` : `${icona('play', 14)}<span>Esegui</span>`;
    };
    const scrivi = (testo, errore) => {
      if (!testo) return;
      const span = document.createElement('span');
      if (errore) span.className = 'cd-err';
      span.textContent = testo;
      out.appendChild(span);
      scritto += testo.length;
      while (scritto > USCITA_MAX) {
        const vecchio = [...out.childNodes].find((n) => !(n.dataset && n.dataset.taglio));
        if (!vecchio || vecchio === span) break;
        scritto -= vecchio.textContent.length;
        vecchio.remove();
        if (!out.querySelector('[data-taglio]')) {
          const nota = document.createElement('span');
          nota.dataset.taglio = '1';
          nota.className = 'cd-el-nota';
          nota.textContent = `(si vedono le ultime ${USCITA_MAX.toLocaleString('it-IT', { useGrouping: true })} lettere)\n`;
          out.insertBefore(nota, out.firstChild);
        }
      }
      out.scrollTop = out.scrollHeight;
    };
    async function parti() {
      if (corsa) { try { corsa.abort(); } catch (_) {} return; }
      const command = cmd.value.trim();
      if (!command) { esito.textContent = 'Scrivi il comando che esegue il file.'; esito.className = 'cd-esito cd-male'; cmd.focus(); return; }
      if (!global.filo || typeof global.filo.shellExec !== 'function') { esito.textContent = 'Qui il terminale di Filo non c\'è.'; esito.className = 'cd-esito cd-male'; return; }
      const daFuori = incollato ? undefined : false;
      const f = d.file();
      // Il file si esegue com'è sullo schermo: prima si salva quello che manca.
      const salvo = await d.salvaSubito();
      if (!salvo) { esito.textContent = 'Il file non si è salvato: lo eseguo dopo.'; esito.className = 'cd-esito cd-male'; return; }
      const cwd = cartellaDi(f.percorso);
      const ok = await permesso(command, cwd, daFuori);
      if (!ok.via) { esito.textContent = ok.no || 'Non eseguito.'; esito.className = 'cd-esito cd-male'; return; }
      out.textContent = '';
      scritto = 0;
      esito.textContent = 'In corso…';
      esito.className = 'cd-esito';
      mostraVia(true);
      const finita = (testo, male) => { corsa = null; mostraVia(false); esito.textContent = testo; esito.className = `cd-esito${male ? ' cd-male' : ''}`; };
      corsa = global.filo.shellExec({
        command, cwd, gettone: ok.gettone, daFuori,
        onData: ({ chunk, stream }) => scrivi(chunk, stream === 'stderr'),
        onExit: ({ code }) => finita(code === 0 ? 'Finito.' : `Uscito con codice ${code}.`, code !== 0),
        onError: ({ message }) => { scrivi(`${message || 'Il comando non è partito.'}\n`, true); finita('Non partito.', true); },
      });
    }
    via.addEventListener('click', parti);
    host._esegui = parti;
    mostraVia(false);
    riempi();
  }

  function cerca(host) {
    const p = pad(host, 'ed-sr');
    p.innerHTML = '<div class="ed-sr-campo"><input type="text" placeholder="Cerca" data-sr="find" /><span class="ed-sr-count" data-sr="count"></span></div>'
      + '<input type="text" placeholder="Sostituisci" data-sr="repl" />'
      + '<div class="ed-sr-row"><button type="button" data-sr="prev">‹ Prec</button><button type="button" data-sr="next">Succ ›</button></div>'
      + '<div class="ed-sr-row"><button type="button" data-sr="one">Sostituisci</button><button type="button" data-sr="all">Tutto</button></div>';
    const trova = p.querySelector('[data-sr="find"]');
    const con = p.querySelector('[data-sr="repl"]');
    const conto = p.querySelector('[data-sr="count"]');
    const mostra = (r) => { conto.textContent = r && r.totale ? `${r.ora + 1}/${r.totale}` : (trova.value ? 'nessun risultato' : ''); };
    host._fuoco = () => {
      const sel = d.vista().selezione();
      if (sel.testo && !sel.testo.includes('\n')) trova.value = sel.testo;
      trova.focus();
      trova.select();
      if (trova.value) mostra(d.vista().trova(trova.value));
    };
    const fine = () => { trova.value = ''; d.vista().fineRicerca(); mostra(null); d.vista().fuoco(); };
    trova.addEventListener('input', () => mostra(d.vista().trova(trova.value)));
    trova.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); mostra(d.vista().vai(e.shiftKey ? -1 : 1)); } else if (e.key === 'Escape') { e.preventDefault(); fine(); }
    });
    con.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); fine(); } else if (e.key === 'Enter') { e.preventDefault(); mostra(d.vista().sostituisciUno(con.value)); } });
    p.querySelector('[data-sr="prev"]').addEventListener('click', () => mostra(d.vista().vai(-1)));
    p.querySelector('[data-sr="next"]').addEventListener('click', () => mostra(d.vista().vai(1)));
    p.querySelector('[data-sr="one"]').addEventListener('click', () => mostra(d.vista().sostituisciUno(con.value)));
    p.querySelector('[data-sr="all"]').addEventListener('click', () => {
      const n = d.vista().sostituisciTutti(con.value);
      mostra(d.vista().trova(trova.value));
      if (n) d.avviso(`${n} ${n === 1 ? 'sostituzione' : 'sostituzioni'}.`, { annulla: () => d.vista().annulla() });
    });
  }

  function tasto(host, nome, glifo, fa) {
    const p = pad(host, 'ed-fmt');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ed-fmt-btn ed-fmt-largo';
    b.title = nome;
    b.innerHTML = `<span class="ed-fmt-glifo">${glifo}</span><span class="ed-fmt-nome">${nome}</span>`;
    b.addEventListener('mousedown', (e) => { if (e.button === 0) e.preventDefault(); });
    b.addEventListener('click', fa);
    p.appendChild(b);
  }

  const ICONA = { posizione: 'list', lingua: 'globe', esegui: 'play', rientro: 'list', 'search-replace': 'search', undo: 'undo', redo: 'redo' };

  function elementi() {
    const disegni = {
      posizione,
      lingua,
      esegui,
      rientro,
      'search-replace': cerca,
      undo: (h) => tasto(h, 'Indietro', icona('undo', 16), () => d.vista().annulla()),
      redo: (h) => tasto(h, 'Avanti', icona('redo', 16), () => d.vista().ripeti()),
    };
    const out = {};
    for (const id of Object.keys(disegni)) out[id] = { disegna: disegni[id], icona: (n) => icona(ICONA[id], n), voci: () => [] };
    return out;
  }

  global.SN_CODICE_PANNELLO = Object.freeze({
    init(deps) { d = deps; return elementi(); },
    cartellaDi,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
