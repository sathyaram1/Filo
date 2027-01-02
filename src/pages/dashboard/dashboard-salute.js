// Il messaggio della salute del computer nella home (#4268): il suo pulsante, il corsivo coi dettagli, l'avanzamento. Il
// testo e lo stato li dà il main a ogni cambio (MSG.SALUTE_CAMBIATA); il riquadro è quello delle spiegazioni.
// Prova: tests/salute-computer.spec.mjs.
(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  let d = { send: async () => null, setBubbleText: () => {}, chiedi: () => {}, bubblesEl: null };
  const bolle = new Map(); // bolla → { salute, vista, chiede, ancora }

  const icona = (nome) => { const I = global.SN_ICONS; return I && typeof I[nome] === 'function' ? I[nome](16) : ''; };
  const S = () => global.SN_SALUTE;
  function el(tag, cls, testo) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  }
  const manda = (cosa, altro) => d.send({ type: MSG.SALUTE_COMPUTER, cosa, ...altro }).catch(() => null);

  // ── Il riquadro del corsivo ─────────────────────────────────────────────────
  function rigaDettaglio(id, x, { menu }) {
    const r = el('div', 'dash-salute-riga');
    Object.assign(r.dataset, { salute: id, voce: x.id, nome: x.nome, tipo: x.tipo || '', menu, motivo: x.motivo || '', spiega: x.spiega || '' });
    r.draggable = true;
    r.title = x.spiega || x.nome;
    r.append(el('span', 'dash-salute-nome', x.nome), el('span', 'dash-salute-motivo', x.motivo || ''), el('span', 'dash-salute-peso', x.peso == null ? '' : S().peso(x.peso)));
    return r;
  }
  const SI_LASCIA = ['proposta', 'lavoro', 'ferma'];
  const menuDi = (v, x) => x.menu || (x.torna ? 'rimetti' : v.tipo === 'proposta' && SI_LASCIA.includes(v.stato) && !x.esito ? 'lascia' : '');
  function dettagli(v) {
    const box = el('div', 'dash-salute-dettagli');
    Object.assign(box.dataset, { salute: v.id, tipo: v.tipo });
    if (v.tipo === 'bios') { box.append(el('div', '', v.spiega)); return box; }
    if (v.tipo === 'dubbio') box.append(rigaDettaglio(v.id, { id: v.voce, tipo: 'installatore', nome: v.nome, peso: v.peso }, { menu: '' }));
    box.append(...(v.righe || []).map((x) => rigaDettaglio(v.id, x, { menu: x.menu })));
    for (const g of v.gruppi || []) {
      const t = el('div', 'dash-salute-gruppo');
      t.append(el('span', 'dash-salute-nome', g.titolo), el('span', 'dash-salute-motivo', g.sorte), el('span', 'dash-salute-peso', g.peso == null ? '' : S().peso(g.peso)));
      box.append(t, ...g.righe.map((x) => rigaDettaglio(v.id, x, { menu: menuDi(v, x) })));
    }
    if ((v.lasciati || []).length) {
      const t = el('div', 'dash-salute-gruppo');
      t.append(el('span', 'dash-salute-nome', v.tipo === 'resoconto' ? 'Non fatto' : 'Lascio dove sono'));
      box.append(t, ...v.lasciati.map((x) => rigaDettaglio(v.id, x, { menu: x.menu || '' })));
    }
    const sotto = v.perche || (v.tipo !== 'resoconto' && v.alModello);
    if (sotto) box.append(el('div', 'dash-salute-modello', sotto));
    return box;
  }
  // Le parole fra asterischi diventano la spiegazione delle risposte di Filo; dentro ci vanno le righe, con i loro gesti.
  const conCorsivo = (t) => t.replace(/[{}|]/g, ' ').replace(/\*([^*]+)\*/, '{{$1|$1}}');
  function corsivo(bolla, v) {
    const tpl = bolla.querySelector(':scope > template.filo-spieghe');
    if (tpl) tpl.content.firstElementChild.replaceChildren(dettagli(v));
    // Il riquadro già aperto segue il piano: «Lascia questo» toglie la riga sotto gli occhi.
    for (const aperto of document.querySelectorAll('.filo-spiega-riquadro .dash-salute-dettagli')) {
      if (aperto.dataset.salute === v.id && aperto.dataset.tipo === v.tipo) aperto.replaceWith(dettagli(v));
    }
  }

  // ── Il pulsante ─────────────────────────────────────────────────────────────
  const DOPPIO_CLIC_MS = 700;
  const AZIONI = {
    proposta: ['Sistema tutto', 'sistema', 'Ricontrollo ogni voce prima di toccarla. Mentre usi il computer non lo riavvio.'],
    lavoro: ['Ferma', 'ferma', 'Finisco la voce in corso e mi fermo'],
    ferma: ['Continua', 'sistema', 'Riparto da dove mi sono fermato'],
    annullato: ['Rifai', 'rifai', 'Tolgo di nuovo quello che ho rimesso'],
  };
  function pulsanti(v) {
    if (v.tipo === 'dubbio') {
      if (v.stato === 'attesa') return [['Toglilo', 'dubbio', `Lo tengo da parte ${S().GIORNI_CUSTODIA} giorni`, { risposta: 'togli' }], ['Lascialo', 'dubbio', 'Resta dov\'è', { risposta: 'lascia' }]];
      return v.stato === 'tolto' ? [['Annulla', 'dubbio', 'Lo rimetto dov\'era', { risposta: 'annulla' }]] : [];
    }
    // Il BIOS a metà non si ferma: finché manca qualcosa, o mentre lavora, al posto del pulsante c'è scritto cosa.
    if (v.tipo === 'bios') return ['proposta', 'ferma'].includes(v.stato) && !v.manca ? [['Aggiorna e riavvia', 'sistema', 'Salva prima i lavori aperti: quando è pronto il computer si riavvia']] : [];
    if (v.stato === 'scelta') return [['Togli quelli scelti', 'scegli', 'Gli altri restano, e non te li chiedo più']];
    if (v.tipo === 'trovato') return v.pulsanti.map((b) => [b.nome, 'trovato', b.hover, { risposta: b.risposta }]);
    if (AZIONI[v.stato]) return [AZIONI[v.stato]];
    if (v.tipo !== 'resoconto') return [];
    return [...(v.riavvio ? [['Riavvia ora', 'riavvia', 'Salva prima i lavori aperti. Puoi anche farlo più tardi, quando spegni']] : []), ...(v.riprova ? [['Riprova', 'riprova', 'Rifaccio solo ciò che non è riuscito']] : []), ...(v.annulla ? [['Annulla', 'annulla', 'Rimetto file e programmi com\'erano']] : [])];
  }
  const quando = (ts) => new Date(ts).toLocaleString('it-IT', { ...(new Date(ts).toDateString() === new Date().toDateString() ? {} : { weekday: 'long' }), hour: '2-digit', minute: '2-digit' });
  function nota(v) {
    if (v.manca) return v.manca;
    if (v.rimandata) return `Te lo ripropongo: ${quando(v.rimandata)}.`;
    if (v.tipo === 'dubbio') return v.stato === 'tolto' ? 'Tolto.' : v.stato === 'lasciato' ? 'Lasciato dov\'è.' : '';
    if (v.tipo === 'trovato') return v.nota;
    if (v.stato === 'rilegge') return 'Ricontrollo il computer…';
    if (v.stato === 'rifiutata') return 'Lasciato stare.';
    const a = v.avanzamento;
    return a ? `${a.testo}${a.ora ? ` · ${a.ora}` : ''}${v.interrotto && v.stato === 'ferma' ? '. Filo si è chiuso prima della fine.' : ''}` : v.dopoAnnulla || '';
  }

  // I programmi dubbi: nessuno è già scelto, e finché non se ne sceglie uno il pulsante non si preme.
  function scelte(v) {
    const box = el('div', 'dash-salute-scelte');
    for (const x of v.scelte) {
      const r = el('label', 'dash-salute-riga');
      Object.assign(r.dataset, { salute: v.id, voce: x.id, nome: x.nome, tipo: 'programma', menu: '', motivo: x.motivo, spiega: x.spiega });
      r.draggable = true;
      r.title = x.spiega || x.nome;
      const c = el('input');
      Object.assign(c, { type: 'checkbox', value: x.id });
      r.append(c, el('span', 'dash-salute-nome', x.nome), el('span', 'dash-salute-motivo', x.motivo));
      box.append(r);
    }
    return box;
  }
  const scelti = (st) => [...(st.scelte ? st.scelte.querySelectorAll('input:checked') : [])].map((c) => c.value);

  function disegna(bolla) {
    const st = bolle.get(bolla);
    const v = st && st.vista;
    if (!v) return;
    const giu = d.bubblesEl && d.bubblesEl.scrollHeight - d.bubblesEl.scrollTop - d.bubblesEl.clientHeight < 40;
    const dettagliOra = JSON.stringify([v.testo, v.stato, v.gruppi, v.lasciati, v.spiega, v.righe]);
    const nuovi = st.dettagli !== dettagliOra;
    // Il testo si ridisegna solo se cambia: a ogni voce tolta cambiano le righe, e il riquadro aperto resta dov'è.
    if (v.testo && st.testo !== v.testo) {
      st.testo = v.testo;
      const resta = [...bolla.children].filter((n) => n.matches('.dash-msg-azioni'));
      d.setBubbleText(bolla, conCorsivo(v.testo));
      bolla.append(...resta);
      st.riga = null;
      st.scelte = null;
    }
    if (nuovi) { st.dettagli = dettagliOra; corsivo(bolla, v); }
    bolla.dataset.saluteStato = v.stato;
    // Lo stesso pulsante nello stesso punto: cambia nome, non nodo.
    if (!st.riga) {
      st.riga = el('div', 'dash-bubble-actions dash-salute-azioni');
      st.nota = el('span', 'dash-salute-nota');
      st.nota.setAttribute('role', 'status');
      st.riga.append(st.nota);
      const barra = bolla.querySelector(':scope > .dash-msg-azioni');
      if (barra) barra.before(st.riga); else bolla.append(st.riga);
    }
    if (v.scelte && !st.scelte) {
      st.scelte = scelte(v);
      st.scelte.addEventListener('change', () => { const b = st.riga.querySelector('button'); if (b) b.disabled = !scelti(st).length; });
      st.riga.before(st.scelte);
    } else if (!v.scelte && st.scelte) { st.scelte.remove(); st.scelte = null; }
    const voluti = pulsanti(v);
    const ci = [...st.riga.querySelectorAll('button')];
    voluti.forEach(([nome, cosa, hover, altro], i) => {
      let b = ci[i];
      if (!b) {
        b = el('button', 'dash-action-btn');
        b.type = 'button';
        b.addEventListener('click', () => premi(bolla, b));
        st.nota.before(b);
      }
      // Dove c'era il sì compare «Annulla», o «Elimina adesso»: il secondo di un doppio clic non deve prenderlo.
      if (v.tipo === 'trovato' && ci[i] && b.textContent !== nome) {
        b._attende = Date.now() + DOPPIO_CLIC_MS;
        setTimeout(() => { if (Date.now() >= b._attende) b.disabled = false; }, DOPPIO_CLIC_MS + 10);
      }
      b.textContent = nome;
      b.title = hover;
      b.disabled = (cosa === 'scegli' && !scelti(st).length) || Date.now() < (b._attende || 0);
      b._fa = [cosa, altro];
    });
    for (const b of ci.slice(voluti.length)) b.remove();
    st.nota.textContent = st.errore || nota(v);
    st.riga.hidden = !voluti.length && !st.nota.textContent;
    if (giu) d.bubblesEl.scrollTop = d.bubblesEl.scrollHeight;
  }

  async function premi(bolla, b) {
    const st = bolle.get(bolla);
    const [cosa, altro] = b._fa;
    b.disabled = true;
    st.errore = '';
    if (cosa === 'ferma') st.nota.textContent = 'Finisco questa voce e mi fermo…';
    const r = await manda(cosa, { id: st.salute.id, voce: st.salute.voce || '', ...altro, ...(cosa === 'scegli' ? { voci: scelti(st) } : {}) });
    if (!r || !r.ok) st.errore = `Non mi è riuscito${r && r.error ? `: ${r.error}` : ', riprova'}.`;
    else if (cosa === 'trovato' && r.testo) st.errore = r.testo;
    if (cosa === 'ferma' && r && r.ok) return;
    await rileggi(bolla);
  }

  async function rileggi(bolla) {
    const st = bolle.get(bolla);
    if (!st) return;
    if (st.chiede) { st.ancora = true; return; }
    st.chiede = true;
    const r = await manda('vista', { ...st.salute });
    st.chiede = false;
    if (r && r.ok && r.vista) { st.vista = r.vista; disegna(bolla); }
    if (st.ancora) { st.ancora = false; await rileggi(bolla); }
  }

  function monta(bolla, salute) {
    bolle.set(bolla, { salute: { id: salute.id, tipo: salute.tipo, voce: salute.voce || '' }, vista: null });
    bolla.classList.add('dash-salute', `dash-salute-${salute.tipo}`);
    rileggi(bolla);
  }

  // ── Tasto destro ────────────────────────────────────────────────────────────
  const SENZA_CARTELLA = ['avvio', 'programma', 'driver', 'windows', 'bios'];
  function vociMenu(target) {
    const e = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    if (!e) return [];
    const voce = (icon, label, onClick, elemento) => ({ type: 'item', icon: icona(icon), label, elemento, onClick });
    const riga = e.closest('.dash-salute-riga');
    if (riga) {
      const { salute: id, voce: v, nome, tipo, menu, motivo } = riga.dataset;
      const fai = async (cosa, altro) => {
        const r = await manda(cosa, { id, voce: v, ...altro });
        for (const [b, s] of bolle) if (b.isConnected && s.salute.id === id) s.errore = r && r.ok ? '' : `Non mi è riuscito${r && r.error ? `: ${r.error}` : ', riprova'}.`;
        await rileggiId(id);
      };
      if (menu === 'muta') return [];
      return [
        ...(menu === 'tieni' ? [voce('pin', 'Tieni questa', () => fai('trovato', { risposta: 'tieni' }), riga)] : []),
        ...(menu === 'indietro'? [voce('undo', 'Torna al driver di prima', () => fai('indietro'), riga)] : []),
        ...(menu === 'reinstalla' ? [voce('download', 'Reinstalla', () => d.chiedi(`Reinstalla «${nome}» dal suo sito ufficiale.`), riga)] : []),
        ...(menu === 'perche' ? [voce('help', 'Perché non è riuscito?', () => d.chiedi(`Perché «${nome}» non è andato a buon fine? Nel resoconto c'è scritto: ${motivo}.`), riga)] : []),
        ...(menu === 'lascia' ? [voce('pin', 'Lascia questo', () => fai('lascia'), riga)] : []),
        ...(menu === 'rimetti' ? [voce('undo', 'Rimetti', () => fai('annulla'), riga)] : []),
        ...(tipo && !SENZA_CARTELLA.includes(tipo) ?[voce('folder', 'Mostra nella cartella', () => fai('mostra'), riga)] : []),
        ...(['avvio', 'cache', 'resto', 'programma', 'driver', 'windows'].includes(tipo) ? [voce('help', 'Cos\'è?', () => d.chiedi(`Cos'è «${nome}» e a cosa mi serve?`), riga)] : []),
      ];
    }
    const bolla = e.closest('.dash-salute');
    const st = bolla && bolle.get(bolla);
    if (!st || !st.vista) return [];
    const { id, voce: dubbio } = st.salute;
    const dopo = (p) => p.then(() => rileggi(bolla));
    if (st.vista.stato === 'scelta') return [voce('blocked', 'Non chiedermelo più', () => dopo(manda('no', { id })))];
    if (['proposta', 'bios'].includes(st.salute.tipo) && st.vista.stato === 'proposta') {
      return [voce('close', 'Non adesso', () => dopo(manda('no', { id }))), voce('blocked', 'Non propormelo più', () => dopo(manda('no', { id, sempre: true })))];
    }
    if (st.salute.tipo === 'trovato') {
      const di = (risposta) => () => dopo(manda('trovato', { id, risposta }));
      return [
        ...(st.vista.stato === 'detto' ? [voce('pin', 'Lascia questo', di('lascia'))] : []),
        voce('blocked', `Non guardare più ${st.vista.argomento}`, di('mai')),
      ];
    }
    if (['ferma', 'superata'].includes(st.vista.stato) && st.vista.annulla) return [voce('undo', 'Rimetti tutto', () => dopo(manda('annulla', { id })))];
    if (st.salute.tipo === 'dubbio' && st.vista.stato === 'attesa') return [voce('blocked', 'Non chiedermelo più', () => dopo(manda('dubbio', { id, voce: dubbio, risposta: 'mai' })))];
    return [];
  }
  const rileggiId = (id) => Promise.all([...bolle.entries()].filter(([b, s]) => b.isConnected && (id === '*' || s.salute.id === id)).map(([b]) => rileggi(b)));

  function init(deps) {
    d = { ...d, ...deps };
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    if (!global.SN_VOCI_PAGINA.includes(vociMenu)) global.SN_VOCI_PAGINA.push(vociMenu);
    // Una riga trascinata in chat porta il suo nome e il peso, per parlarne.
    document.addEventListener('dragstart', (e) => {
      const r = e.target && e.target.nodeType === 1 && e.target.closest('.dash-salute-riga');
      if (!r || !e.dataTransfer) return;
      const { nome, tipo, motivo, spiega } = r.dataset;
      // Nella domanda sui programmi il peso non c'è.
      const peso = (r.querySelector('.dash-salute-peso') || {}).textContent;
      e.dataTransfer.setData('text/plain', `«${nome}»${peso ? `, ${peso}` : ''}${tipo === 'programma' && motivo ? `, ${motivo}` : spiega ? `. ${spiega}` : ''}`);
    });
    chrome.runtime.onMessage.addListener((m) => {
      if (!m || m.type !== MSG.SALUTE_CAMBIATA) return;
      for (const b of bolle.keys()) if (!b.isConnected) bolle.delete(b);
      rileggiId(m.id);
    });
  }

  global.SN_DASH_SALUTE = { init, monta, aggiorna: rileggi };
})(typeof globalThis !== 'undefined' ? globalThis : window);
