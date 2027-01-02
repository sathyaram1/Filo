// Gli strumenti del lettore nella colonna di destra (#1435, #3493): cerca, forma, esegui, cosa è cambiato, porta fuori e
// quelli dietro il «+». Lo stato (file, vista, forma) lo possiede codice.js e qui si chiede con le funzioni di `init`.
// La colonna: src/shared/colonnaStrumenti.js; il catalogo: src/shared/pannelliApp.js.

(function (global) {
  'use strict';

  let d = null;
  const ICONS = () => global.SN_ICONS || {};
  const icona = (nome, n = 16) => (ICONS()[nome] ? ICONS()[nome](n) : '');
  const L = () => global.SN_LINGUAGGI_CODICE;
  // Le ultime righe di quello che il comando scrive: oltre, si dice quante se ne sono tolte in testa.
  const USCITA_MAX = 200000;
  const ELENCO_MAX = 1000;
  const n = (x) => Number(x).toLocaleString('it-IT', { useGrouping: true });

  function pad(host, cls = '') {
    const p = document.createElement('div');
    p.className = `cd-el ${cls}`.trim();
    host.appendChild(p);
    return p;
  }
  function tasto(testo, fa, titolo) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cd-tasto';
    b.textContent = testo;
    if (titolo) b.title = titolo;
    b.addEventListener('click', fa);
    return b;
  }
  function scelta(host, { etichetta, titolo = '', voci, valore, suCambio }) {
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', etichetta);
    if (titolo) sel.title = titolo;
    for (const [v, t] of voci) { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); }
    sel.value = valore;
    sel.addEventListener('change', () => suCambio(sel.value));
    host.appendChild(sel);
    return sel;
  }

  // ── cerca ─────────────────────────────────────────────────────────────────
  const cercato = { testo: '', sostituisci: false, esatte: null };
  function cerca(host) {
    const p = pad(host);
    p.innerHTML = '<div class="cd-cerca-campo"><input type="text" placeholder="Cerca" aria-label="Cerca" data-sr="find" /><span class="cd-cerca-conto" data-sr="count" aria-live="polite"></span></div>'
      + '<div class="cd-el-riga"><button type="button" class="cd-tasto" data-sr="prev">‹ Prec</button><button type="button" class="cd-tasto" data-sr="next">Succ ›</button></div>'
      + '<div data-sr="con"></div><div class="cd-elenco" data-sr="elenco"></div>';
    const q = (x) => p.querySelector(`[data-sr="${x}"]`);
    const trova = q('find');
    const conto = q('count');
    const elenco = q('elenco');
    const nelTesto = document.activeElement === d.vista().textarea;
    let attesa = 0;

    const mostra = (r) => {
      conto.textContent = r && r.totale ? `${n(r.ora + 1)}/${n(r.totale)}` : (trova.value ? 'nessun risultato' : '');
      clearTimeout(attesa);
      attesa = setTimeout(righe, 60);
    };
    const vai = (passo) => { const r = d.vista().vai(passo); if (r.colpo) d.mostraNellaForma(r.colpo.s, r.colpo.e); mostra(r); };
    const chiedi = () => { cercato.testo = trova.value; mostra(d.vista().trova(trova.value, { esatte: cercato.esatte })); };

    // Le sole righe trovate, una volta ognuna: si leggono senza saltare nel file.
    function righe() {
      const v = d.vista();
      const { colpi, ora } = v.ricerca();
      const pezzi = document.createDocumentFragment();
      const testo = v.righe();
      let ultima = 0;
      let quante = 0;
      let oraEl = null;
      for (let k = 0; k < colpi.length && quante <= ELENCO_MAX; k++) {
        const riga = v.rigaDi(colpi[k].s);
        if (riga === ultima) { if (k === ora && pezzi.lastChild) oraEl = pezzi.lastChild; continue; }
        ultima = riga;
        if (++quante > ELENCO_MAX) break;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cd-voce';
        const col = colpi[k].s - v.inizioRiga(riga);
        const t = document.createElement('span');
        t.className = 'cd-voce-riga';
        const num = document.createElement('span');
        num.className = 'cd-voce-n';
        num.textContent = `${riga}  `;
        const da = Math.max(0, col - 24);
        t.append(num, `${da ? '…' : ''}${d.copriRiga(riga, testo[riga - 1]).slice(da, da + 160).trimStart()}`);
        b.appendChild(t);
        b.addEventListener('click', () => { const c = v.vaiAColpo(k); if (c) d.mostraNellaForma(c.s, c.e); mostra({ totale: colpi.length, ora: k }); });
        if (k === ora) oraEl = b;
        pezzi.appendChild(b);
      }
      elenco.replaceChildren(pezzi);
      if (oraEl) { oraEl.classList.add('cd-voce-ora'); oraEl.scrollIntoView({ block: 'nearest' }); }
      if (quante > ELENCO_MAX) {
        const nota = document.createElement('div');
        nota.className = 'cd-el-nota';
        nota.textContent = `Si vedono le prime ${n(ELENCO_MAX)} righe trovate.`;
        elenco.appendChild(nota);
      }
    }

    function conCosa() {
      const posto = q('con');
      posto.replaceChildren();
      if (!cercato.sostituisci) return;
      posto.className = 'cd-el';
      const con = document.createElement('input');
      con.type = 'text';
      con.placeholder = 'Sostituisci con';
      con.setAttribute('aria-label', 'Sostituisci con');
      con.dataset.sr = 'repl';
      const riga = document.createElement('div');
      riga.className = 'cd-el-riga';
      const uno = tasto('Sostituisci', () => { if (d.primaDiScrivere()) mostra(d.vista().sostituisciUno(con.value)); });
      uno.dataset.sr = 'one';
      const tutti = tasto('Tutto', () => {
        if (!d.primaDiScrivere()) return;
        const k = d.vista().sostituisciTutti(con.value);
        chiedi();
        if (k) d.avviso(`${n(k)} ${k === 1 ? 'sostituzione' : 'sostituzioni'}.`, { annulla: true });
      });
      tutti.dataset.sr = 'all';
      riga.append(uno, tutti);
      posto.append(con, riga);
      con.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); uno.click(); } else if (e.key === 'Escape') { e.preventDefault(); d.chiudi(); } });
    }

    trova.value = cercato.testo;
    trova.addEventListener('input', () => { chiedi(); const r = d.vista().ricerca(); if (r.ora >= 0) { const c = d.vista().vaiAColpo(r.ora); if (c) d.mostraNellaForma(c.s, c.e); } });
    trova.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); vai(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') { e.preventDefault(); d.chiudi(); }
    });
    q('prev').addEventListener('click', () => vai(-1));
    q('next').addEventListener('click', () => vai(1));
    conCosa();
    if (trova.value) chiedi();
    const apertura = () => {
      const sel = d.vista().selezione();
      if (sel.testo && !sel.testo.includes('\n') && nelTesto) { trova.value = sel.testo; chiedi(); }
      trova.focus();
      trova.select();
    };
    return {
      fuoco: apertura,
      aggiorna: () => { if (trova.value) { const r = d.vista().ricerca(); mostra({ totale: r.colpi.length, ora: r.ora }); } },
      dato: () => { conCosa(); if (trova.value) chiedi(); },
      chiudi: () => { clearTimeout(attesa); d.vista().fineRicerca(); if (nelTesto && d.vista().textarea.offsetParent) d.vista().fuoco(); },
    };
  }

  // ── forma ─────────────────────────────────────────────────────────────────
  const SEPARATORI = [[',', 'la virgola'], [';', 'il punto e virgola'], ['\t', 'la tabulazione'], ['|', 'la barra verticale']];
  const NOME_FORMA = { markdown: 'pagina', tabella: 'tabella', voci: 'voci', log: 'registro' };
  function opzioniTesto() {
    if (d.mostrata() && d.mostrata() !== 'log') return [];
    const m = d.modo();
    return [
      [m.aCapo ? 'Non mandare a capo le righe lunghe' : 'Manda a capo le righe lunghe', () => d.cambiaModo({ aCapo: !m.aCapo }), 'edit'],
      ...(d.file().codice ? [[m.numeri ? 'Nascondi i numeri di riga' : 'Mostra i numeri di riga', () => d.cambiaModo({ numeri: !m.numeri })]] : []),
    ];
  }
  const separatori = () => (d.mostrata() !== 'tabella' ? [] : SEPARATORI.filter(([s]) => s !== d.separatore())
    .map(([s, nome]) => [`Separa con ${nome}`, () => d.tieni({ separatore: s }, true), 'setAs']));

  // ── esegui ────────────────────────────────────────────────────────────────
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
    const opts = global.SN_CONFERMA_AZIONE.perComando({
      title: 'Filo chiede conferma', text: '', parti: Array.isArray(v.parti) ? v.parti : [], avviso: typeof v.avviso === 'string' ? v.avviso : '', guardiano: typeof v.guardiano === 'string' ? v.guardiano : '',
    });
    const ok = Ui ? await (v.digita ? Ui.confirmTyped(opts) : Ui.confirm(opts)) : global.confirm(command);
    if (!ok) { try { global.filo?.shellAnnulla?.(v.gettone); } catch (_) {} return { via: false }; }
    return { via: true, gettone: v.gettone };
  }

  function creaEsegui() {
    const p = document.createElement('div');
    p.className = 'cd-el';
    p.innerHTML = '<input type="text" class="cd-comando" spellcheck="false" aria-label="Comando" data-c="cmd" />'
      + '<div class="cd-el-riga"><button type="button" class="cd-tasto" data-c="via"></button>'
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
      if (document.activeElement === cmd) return;
      const f = d.file();
      cmd.value = f.comando || '';
      incollato = !f.comandoAMano;
      if (incollato) testiDiAltri.ricorda(cmd.value);
      cmd.placeholder = 'Il comando che esegue il file';
      cmd.title = `Parte dalla cartella del file: ${cartellaDi(f.percorso) || '-'}`;
    };
    cmd.addEventListener('input', (e) => { incollato = testiDiAltri.dopoInput(e.inputType, cmd.value, incollato); });
    const salvaComando = () => d.cambiaComando(cmd.value, { aMano: !incollato });
    cmd.addEventListener('change', salvaComando);
    cmd.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); salvaComando(); parti(); } });
    const mostraVia = (inCorsa) => {
      via.innerHTML = inCorsa ? `${icona('close', 14)}<span>Ferma</span>` : `${icona('play', 14)}<span>Esegui</span>`;
      d.aggiornaColonna();
    };
    const scrivi = (testo, errore) => {
      if (!testo) return;
      const span = document.createElement('span');
      if (errore) span.className = 'cd-err';
      span.textContent = testo;
      out.appendChild(span);
      scritto += testo.length;
      while (scritto > USCITA_MAX) {
        const vecchio = [...out.childNodes].find((x) => !(x.dataset && x.dataset.taglio));
        if (!vecchio || vecchio === span) break;
        scritto -= vecchio.textContent.length;
        vecchio.remove();
        if (!out.querySelector('[data-taglio]')) {
          const nota = document.createElement('span');
          nota.dataset.taglio = '1';
          nota.className = 'cd-el-nota';
          nota.textContent = `(si vedono le ultime ${n(USCITA_MAX)} lettere)\n`;
          out.insertBefore(nota, out.firstChild);
        }
      }
      out.scrollTop = out.scrollHeight;
    };
    const male = (t) => { esito.textContent = t; esito.className = 'cd-esito cd-male'; };
    async function parti() {
      if (corsa) { try { corsa.abort(); } catch (_) {} return; }
      const command = cmd.value.trim();
      if (!command) { male('Scrivi il comando che esegue il file.'); cmd.focus(); return; }
      if (!global.filo || typeof global.filo.shellExec !== 'function') { male('Qui il terminale di Filo non c\'è.'); return; }
      const daFuori = incollato ? undefined : false;
      const f = d.file();
      // Il file si esegue com'è sullo schermo: prima si salva quello che manca.
      const salvo = await d.salvaSubito();
      if (!salvo) { male('Il file non si è salvato: lo eseguo dopo.'); return; }
      const cwd = cartellaDi(f.percorso);
      const ok = await permesso(command, cwd, daFuori);
      if (!ok.via) { male(ok.no || 'Non eseguito.'); return; }
      out.textContent = '';
      scritto = 0;
      esito.textContent = 'In corso…';
      esito.className = 'cd-esito';
      const finita = (testo, brutta) => { corsa = null; mostraVia(false); esito.textContent = testo; esito.className = `cd-esito${brutta ? ' cd-male' : ''}`; };
      corsa = global.filo.shellExec({
        command, cwd, gettone: ok.gettone, daFuori,
        onData: ({ chunk, stream }) => scrivi(chunk, stream === 'stderr'),
        onExit: ({ code }) => finita(code === 0 ? 'Finito.' : `Uscito con codice ${code}.`, code !== 0),
        onError: ({ message }) => { scrivi(`${message || 'Il comando non è partito.'}\n`, true); finita('Non partito.', true); },
      });
      mostraVia(true);
    }
    via.addEventListener('click', parti);
    via.innerHTML = `${icona('play', 14)}<span>Esegui</span>`;
    riempi();
    return { el: p, riempi, inCorso: () => !!corsa };
  }
  // Un nodo solo, tolto e rimesso: chiudere il riquadro non ferma lo script e non ne perde l'uscita.
  let corsaEl = null;
  const esecutore = () => (corsaEl || (corsaEl = creaEsegui()));

  // ── porta fuori ───────────────────────────────────────────────────────────
  const conNumeri = (testo, da = 1) => { const r = testo.split('\n'); const w = String(da + r.length - 1).length; return r.map((x, i) => `${String(da + i).padStart(w)}  ${x}`).join('\n'); };
  function portaFuori(host) {
    const p = pad(host);
    const f = d.file();
    const file = document.createElement('div');
    file.className = 'cd-tasto cd-file-fuori';
    file.draggable = true;
    file.title = `${f.percorso}\nTrascinalo dove serve: esce com'è adesso`;
    file.innerHTML = `${icona('move', 16)}<span></span>`;
    file.querySelector('span').textContent = f.nome;
    file.addEventListener('mousedown', () => { d.salvaSubito(); });
    file.addEventListener('dragstart', (e) => { e.preventDefault(); d.manda({ type: d.MSG.CODICE_TRASCINA, id: f.id }); });
    const riga = document.createElement('div');
    riga.className = 'cd-el-riga';
    riga.append(tasto('Copia tutto', () => d.copia(d.vista().valore())), tasto('Salva una copia…', () => d.salvaCopia()));
    p.append(file, riga);
    const quanti = d.vista().segreti().length;
    if (quanti) {
      const nota = document.createElement('div');
      nota.className = 'cd-el-nota';
      nota.textContent = quanti === 1 ? 'Dentro c\'è una password o una chiave, ed esce com\'è.' : `Dentro ci sono ${n(quanti)} password o chiavi, ed escono come sono.`;
      p.append(nota, tasto('Copia senza password', () => d.copia(global.SN_SEGRETI_FILE.oscura(d.vista().valore()))));
    }
  }

  // ── gli altri, dietro il «+» ──────────────────────────────────────────────
  function posizione(host) {
    const p = pad(host);
    p.innerHTML = '<input type="text" inputmode="numeric" placeholder="Vai alla riga…" aria-label="Vai alla riga" data-c="vai" /><div class="cd-el-dato" data-c="dove"></div>';
    const vai = p.querySelector('[data-c="vai"]');
    const dove = p.querySelector('[data-c="dove"]');
    const aggiorna = () => {
      const pos = d.vista().posizione();
      dove.textContent = `Riga ${n(pos.riga)} di ${n(pos.righe)}, colonna ${n(pos.colonna)}${pos.selezionati ? ` · ${n(pos.selezionati)} selezionati` : ''}`;
    };
    vai.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const k = parseInt(vai.value.replace(/\D/g, ''), 10);
        if (Number.isFinite(k)) { d.vaiARiga(k); vai.value = ''; aggiorna(); }
      } else if (e.key === 'Escape') { e.preventDefault(); d.chiudi(); }
    });
    aggiorna();
    return { fuoco: () => { vai.focus(); vai.select(); }, aggiorna };
  }

  function lingua(host) {
    const f = d.file();
    const auto = L().lingua(f.linguaRiconosciuta);
    scelta(pad(host), {
      etichetta: 'Linguaggio del file', titolo: 'Decide i colori e il comando che esegue il file', valore: f.linguaScelta || '',
      voci: [['', `Riconosciuto: ${auto ? auto.nome : 'Testo'}`], ...Object.entries(L().LINGUE).map(([id, l]) => [id, l.nome]).sort((a, b) => a[1].localeCompare(b[1]))],
      suCambio: (v) => d.cambiaLingua(v),
    });
  }

  function rientro(host) {
    const f = d.file();
    const nomeDi = (u) => (u === '\t' ? 'Tab' : `${u.length} spazi`);
    scelta(pad(host), {
      etichetta: 'Rientro', titolo: 'Quello che scrive il tasto Tab, e il rientro di una riga nuova', valore: f.rientroScelto || '',
      voci: [['', `Come nel file: ${nomeDi(f.rientroRiconosciuto)}`], ['2', '2 spazi'], ['4', '4 spazi'], ['8', '8 spazi'], ['tab', 'Tab']],
      suCambio: (v) => d.cambiaRientro(v),
    });
  }

  function codifica(host) {
    const f = d.file().formato || {};
    const p = pad(host);
    scelta(p, {
      etichetta: 'Codifica', titolo: 'Come sono scritte le lettere accentate nel file', valore: `${f.codifica}${f.codifica === 'utf8' && f.bom ? '-bom' : ''}`,
      voci: [['utf8', 'UTF-8'], ['utf8-bom', 'UTF-8 con BOM'], ['utf16le', 'UTF-16'], ['latin1', 'Windows occidentale']],
      suCambio: (v) => d.cambiaFormato({ codifica: v.replace('-bom', ''), bom: v === 'utf8-bom' || v === 'utf16le' }),
    });
    scelta(p, {
      etichetta: 'A capo', titolo: 'Come il file segna la fine di ogni riga', valore: f.misti ? 'misti' : f.eol,
      voci: [...(f.misti ? [['misti', 'A capo di tipi diversi']] : []), ['\n', 'A capo di Linux e Mac'], ['\r\n', 'A capo di Windows'], ...(f.eol === '\r' ? [['\r', 'A capo dei vecchi Mac']] : [])],
      suCambio: (v) => { if (v !== 'misti') d.cambiaFormato({ eol: v, misti: undefined }); },
    });
  }

  function dimensione(host) {
    const p = pad(host, 'cd-el-riga');
    const dato = document.createElement('span');
    dato.className = 'cd-el-dato';
    const mostra = () => { dato.textContent = `${d.corpo()} px`; };
    p.append(tasto('A−', () => { d.cambiaCorpo(d.corpo() - 1); mostra(); }, 'Più piccolo'), dato, tasto('A+', () => { d.cambiaCorpo(d.corpo() + 1); mostra(); }, 'Più grande'));
    mostra();
  }

  function strumenti() {
    const T = global.SN_TASTI;
    const conTasto = (nome, combo) => (T && T.etichetta ? `${nome} (${T.etichetta(combo)})` : nome);
    return {
      'search-replace': {
        icona: 'search', hover: () => conTasto('Cerca', 'Ctrl+F'), riquadro: cerca,
        destro: () => [
          [cercato.sostituisci ? 'Nascondi «Sostituisci»' : 'Sostituisci', () => { cercato.sostituisci = !cercato.sostituisci; d.apri('search-replace', { dato: 1 }); }],
          [cercato.esatte ? 'Cerca senza badare alle maiuscole' : 'Cerca con le stesse maiuscole', () => { cercato.esatte = cercato.esatte ? null : true; d.apri('search-replace', { dato: 1 }); }],
        ],
      },
      forma: {
        icona: () => (d.mostrata() ? 'testoGrezzo' : 'readPage'),
        nome: () => (d.mostrata() ? 'Mostra come testo' : `Mostra come ${NOME_FORMA[d.tipo()] || 'testo'}`),
        hover: () => (d.mostrata() ? 'Mostra come testo' : `Mostra come ${NOME_FORMA[d.tipo()] || 'testo'}`),
        pronto: () => !!d.tipo(), clic: () => d.cambiaForma(),
        destro: () => [...separatori(), ...opzioniTesto()],
      },
      esegui: {
        icona: 'play', pronto: () => !!d.file().comando || !!corsaEl, acceso: () => !!corsaEl && corsaEl.inCorso(),
        hover: () => (corsaEl && corsaEl.inCorso() ? 'In corso…' : `Esegui: ${d.file().comando}`),
        riquadro: (host) => { const x = esecutore(); x.riempi(); host.appendChild(x.el); return { aggiorna: x.riempi }; },
        destro: () => [['Modifica il comando', () => { d.apri('esegui'); esecutore().el.querySelector('input').focus(); }]],
      },
      cambi: {
        icona: 'history', pronto: () => d.cambi.serve(), hover: () => (d.cambi.elenco().length ? `Cosa è cambiato: ${d.cambi.quanti()}` : 'Cosa è cambiato'),
        riquadro: (host, dato) => d.cambi.riquadro(host, dato), destro: () => d.cambi.destro(),
      },
      'porta-fuori': {
        icona: 'export', riquadro: portaFuori,
        destro: () => [
          ['Copia coi numeri di riga', () => d.copia(conNumeri(d.vista().valore()))],
          ...(d.apribileFuori() ? [['Apri con un altro programma', () => d.apriFuori()]] : []),
        ],
      },
      posizione: { icona: 'list', hover: () => conTasto('Vai alla riga', 'Ctrl+G'), riquadro: posizione },
      undo: { icona: 'undo', hover: () => conTasto('Indietro', 'Ctrl+Z'), pronto: () => d.vista().puoAnnullare(), clic: () => d.vista().annulla() },
      redo: { icona: 'redo', hover: () => conTasto('Avanti', 'Ctrl+Y'), pronto: () => d.vista().puoRipetere(), clic: () => d.vista().ripeti() },
      testo: { icona: 'zoomPagina', riquadro: dimensione, destro: opzioniTesto },
      lingua: { icona: 'palette', riquadro: lingua, destro: opzioniTesto },
      rientro: { icona: 'expand', riquadro: rientro, pronto: () => d.file().codice },
      codifica: { icona: 'globe', riquadro: codifica },
    };
  }

  global.SN_CODICE_PANNELLO = Object.freeze({ init(deps) { d = deps; return strumenti(); }, cartellaDi, conNumeri });
})(typeof globalThis !== 'undefined' ? globalThis : this);
