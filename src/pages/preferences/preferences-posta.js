// Preferenze → la memoria della posta letta in sottofondo (#535): l'interruttore, gli avvisi aperti, le mail non lette,
// i tipi di avviso spenti e le mail lette, che si cercano e si cancellano. I testi vengono da mail: solo textContent.
// Cosa si vede lo decide services/postaAvvisi.js. Prova: tests/posta-giro.spec.mjs.
(function () {
  'use strict';

  const PEZZO = 100;
  let $ = null;
  let MSG = null;
  let cifre = null;
  let persist = null;
  let flashSaved = null;
  let salvaERiscrivi = null;
  let limitiDelCampo = null;

  let dati = null;
  let quante = PEZZO;

  const manda = async (cosa, altro = {}) => { try { return await chrome.runtime.sendMessage({ type: MSG.POSTA, cosa, ...altro }); } catch (_) { return null; } };
  const maiuscola = (s) => String(s || '').replace(/^./, (c) => c.toUpperCase());

  function errore(testo) {
    $('postaErrore').textContent = testo;
    $('postaErrore').hidden = !testo;
  }
  async function fai(cosa, altro, fatto = 'Fatto') {
    errore('');
    const r = await manda(cosa, altro);
    if (!r || !r.ok) { errore(`${maiuscola((r && r.error) || 'non è riuscito: riprova')}.`); return r; }
    if (fatto) { $('postaHint').textContent = r.detto || fatto; flashSaved('postaHint'); }
    return r;
  }

  const el = (tag, classe, testo) => {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (testo != null) n.textContent = testo;
    return n;
  };
  function tasto(testo, suClic, { classe = 'doc-rimetti', titolo = '', aria = '' } = {}) {
    const b = el('button', classe, testo);
    b.type = 'button';
    if (titolo) b.title = titolo;
    if (aria) b.setAttribute('aria-label', aria);
    b.addEventListener('click', async () => { b.disabled = true; try { await suClic(); } finally { b.disabled = false; } });
    return b;
  }
  const chiE = (r) => {
    const s = el('span', 'posta-chi', [(r.da.nome || r.da.indirizzo || 'mittente sconosciuto'), r.giorno].filter(Boolean).join(' · '));
    s.title = r.da.indirizzo || 'indirizzo sconosciuto';
    return s;
  };

  // Una riga che non è cambiata resta il suo nodo: il giro annuncia ogni mail, e l'elenco non deve ballare sotto il mouse.
  function posa(box, voci, costruisci) {
    const prima = new Map([...box.children].map((n) => [n.dataset.chiave, n]));
    const nodi = voci.map((v) => {
      const firma = JSON.stringify(v);
      const n = prima.get(v.id);
      if (n && n._firma === firma) return n;
      const nuovo = costruisci(v);
      nuovo.dataset.chiave = v.id;
      nuovo._firma = firma;
      return nuovo;
    });
    const vivi = new Set(nodi);
    for (const n of [...box.children]) if (!vivi.has(n)) n.remove();
    nodi.forEach((n, i) => { if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null); });
    box.hidden = !voci.length;
  }

  function riga(...pezzi) {
    const row = el('div', 'mem-riga');
    row.append(...pezzi);
    return row;
  }
  const azioni = (...tasti) => { const d = el('div', 'posta-azioni'); d.append(...tasti); return d; };

  const eAvviso = (r) => {
    const a = r.avviso;
    const t = el('div', 'mem-testo');
    t.append(chiE(r), el('div', '', [a.cosa, a.serve].filter(Boolean).join('\n')));
    const x = a.proposte[0];
    if (x) t.append(el('div', '', `Ti propongo: ${x.testo}`));
    const si = async () => {
      let confermato = false;
      if (x.digita) {
        confermato = await window.SN_CONFIRM_UI.confirmTyped({ title: 'Una proposta nata da una mail', text: `${x.testo}\n\nLa mail è di ${r.da.indirizzo || r.da.nome}.` }).catch(() => false);
        if (!confermato) return;
      }
      await fai('proposta', { id: r.id, proposta: x.id, si: true, confermato });
    };
    return riga(t, azioni(
      ...(x ? [tasto('Sì, fallo', si), tasto('No, grazie', () => fai('proposta', { id: r.id, proposta: x.id, si: false }))] : [tasto('Apri la mail', () => fai('apri', { id: r.id }, ''))]),
      tasto('×', () => fai('chiudi', { id: r.id }), { classe: 'mem-via', titolo: 'Chiudi l’avviso', aria: 'Chiudi l’avviso' }),
    ));
  };
  const eCaduta = (r) => {
    const t = el('div', 'mem-testo');
    t.append(chiE(r), el('div', '', `«${r.oggetto || 'senza oggetto'}» non letta da Filo: ${r.errore}`));
    return riga(t, azioni(tasto('Riprova', () => fai('riprova', { id: r.id }, 'La rileggo')),
      tasto('×', () => fai('togli', { id: r.id }), { classe: 'mem-via', titolo: 'Togli: non riprovo più', aria: 'Togli dall’elenco delle non lette' })));
  };
  const eZittita = (c) => riga(el('div', 'mem-testo', `Non ti segnalo più ${c.nome}: ne hai aperte ${c.seguite} su ${c.mostrate}.`),
    azioni(tasto('Riaccendi', () => fai('classe', { classe: c.classe, riaccendi: true }))));
  const eMail = (r) => {
    const t = el('div', 'mem-testo');
    t.append(chiE(r), tasto(r.oggetto || '(senza oggetto)', () => fai('apri', { id: r.id }, ''), { classe: 'posta-oggetto', titolo: 'Apri la mail' }), el('div', '', r.riassunto));
    if (r.fatti.length) {
      const ul = el('ul', 'posta-fatti');
      for (const f of r.fatti) ul.append(el('li', '', f.testo));
      t.append(ul);
    }
    return riga(t, tasto('×', () => fai('togli', { id: r.id }), { classe: 'mem-via', titolo: 'Dimentica questa mail', aria: `Dimentica la mail «${r.oggetto}»` }));
  };

  const semplice = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function filtrate() {
    const parole = semplice($('postaFiltro').value).split(/\s+/).filter(Boolean);
    if (!parole.length) return dati.voci;
    return dati.voci.filter((r) => {
      const t = semplice([r.da.nome, r.da.indirizzo, r.giorno, r.oggetto, r.riassunto, ...r.fatti.map((f) => f.testo)].join(' '));
      return parole.every((p) => t.includes(p));
    });
  }

  function disegna() {
    if (!dati) return;
    const stato = dati.lavora ? (maiuscola(dati.testo.replace(/^posta: /, '')) || 'Cerco le mail nuove…') : (dati.guasto ? `Il giro è fermo: ${dati.guasto}.` : '');
    $('postaStato').textContent = stato;
    $('postaStato').hidden = !stato;
    posa($('postaAvvisi'), dati.voci.filter((r) => r.avviso).map(({ id, da, giorno, avviso }) => ({ id, da, giorno, avviso })), eAvviso);
    posa($('postaCadute'), dati.nonLette, eCaduta);
    posa($('postaZittite'), dati.classi.filter((c) => c.zitta).map((c) => ({ ...c, id: c.classe })), eZittita);
    const voci = filtrate();
    const n = dati.voci.length;
    $('postaConto').textContent = n ? `(${voci.length === n ? cifre(n) : `${voci.length} di ${n}`})` : '';
    $('postaFiltro').hidden = !n;
    const box = $('postaVoci');
    box.querySelectorAll('.posta-altre, .sn-muted').forEach((x) => x.remove());
    posa(box, voci.slice(0, quante).map(({ avviso: _a, ...r }) => r), eMail);
    if (voci.length > quante) box.append(tasto(`Mostra altre ${Math.min(PEZZO, voci.length - quante)}`, () => { quante += PEZZO; disegna(); }, { classe: 'doc-rimetti posta-altre' }));
    if (!voci.length) { box.append(el('p', 'sn-muted', n ? 'Nessuna mail con queste parole.' : 'Nessuna mail letta, per ora: apri Gmail in una scheda ed entra, il resto lo fa Filo.')); box.hidden = false; }
    $('postaSvuota').hidden = !n && !dati.nonLette.length;
    $('postaVecchie').hidden = dati.vecchieFinite || !$('postaSottofondo').checked;
    $('postaVecchie').disabled = dati.lavora;
  }

  // Il tasto destro su una riga fa ciò che fa la riga, coi nomi scritti.
  function vociRiga(target) {
    const row = target && target.closest && target.closest('#sec-posta .mem-riga');
    const id = row && row.dataset.chiave;
    if (!id || !dati) return [];
    const box = row.parentElement.id;
    if (box === 'postaZittite') return [{ type: 'item', label: 'Riaccendi', verbo: 'switchOn', onClick: () => fai('classe', { classe: id, riaccendi: true }) }];
    if (box === 'postaCadute') return [{ type: 'item', label: 'Riprova', onClick: () => fai('riprova', { id }) }, { type: 'item', label: 'Togli', onClick: () => fai('togli', { id }) }];
    const r = dati.voci.find((v) => v.id === id);
    if (!r) return [];
    const testo = [`${r.da.nome} <${r.da.indirizzo}>, ${r.giorno}`, r.oggetto, r.riassunto, ...r.fatti.map((f) => `- ${f.testo}`)].join('\n');
    return [
      { type: 'item', label: 'Apri la mail', onClick: () => fai('apri', { id }, '') },
      { type: 'item', label: 'Copia il riassunto', onClick: async () => { await navigator.clipboard.writeText(testo); $('postaHint').textContent = 'Copiato'; flashSaved('postaHint'); } },
      box === 'postaAvvisi' ? { type: 'item', label: 'Chiudi l’avviso', onClick: () => fai('chiudi', { id }) }
        : { type: 'item', label: 'Dimentica questa mail', onClick: () => fai('togli', { id }) },
    ];
  }
  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  window.SN_VOCI_PAGINA.push(vociRiga);

  let giro = 0;
  async function carica() {
    const mio = ++giro;
    const r = await manda('pagina');
    if (mio !== giro || !r || !r.ok) return;
    dati = r;
    disegna();
  }

  async function svuota() {
    const n = dati ? dati.voci.length : 0;
    const ok = await window.SN_CONFIRM_UI.confirmTyped({
      title: 'Cancella la memoria della posta',
      text: `Filo dimentica ${n === 1 ? 'la mail che ha letto' : `le ${n} mail che ha letto`}, coi fatti e gli avvisi. In Gmail restano tutte, e Filo non le rilegge.`,
      okLabel: 'Cancella tutto',
    });
    if (ok) await fai('svuota', {}, 'Cancellata');
  }

  const parallelo = (v) => {
    const [min, max] = window.SN_CONST.POSTA_LIMITI.parallelo;
    const n = Math.round(Number(v));
    return Number.isFinite(n) && String(v).trim() !== '' ? Math.max(min, Math.min(max, n)) : window.SN_CONST.DEFAULT_SETTINGS.posta.parallelo;
  };
  function valoreDelCampo(k) {
    switch (k) {
      case 'posta.sottofondo': return $('postaSottofondo').checked;
      case 'posta.parallelo': return parallelo($('postaParallelo').value);
      default: return undefined;
    }
  }
  function valoreSalvato(s, k) {
    if (k === 'posta.sottofondo') return !(s.posta && s.posta.sottofondo === false);
    return k === 'posta.parallelo' ? parallelo((s.posta || {}).parallelo ?? '') : undefined;
  }

  window.SN_PREF_POSTA = {
    init(deps) { ({ $, MSG, cifre, flashSaved, persist, salvaERiscrivi, limitiDelCampo } = deps); },
    carica,
    valoreDelCampo(k) {
      switch (k) {
        case 'posta.sottofondo': return $('postaSottofondo').checked;
        case 'posta.parallelo': return parallelo($('postaParallelo').value);
        default: return undefined;
      }
    },
    valoreSalvato,
    riempi(settings, vuole) {
      if (vuole('posta.sottofondo')) { $('postaSottofondo').checked = valoreSalvato(settings, 'posta.sottofondo'); disegna(); }
      if (vuole('posta.parallelo')) $('postaParallelo').value = String(valoreSalvato(settings, 'posta.parallelo'));
    },
    ascolta() {
      limitiDelCampo('postaParallelo', window.SN_CONST.POSTA_LIMITI.parallelo);
      $('postaSottofondo').addEventListener('change', () => { persist(); disegna(); });
      salvaERiscrivi(['postaParallelo']);
      $('postaFiltro').addEventListener('input', () => { quante = PEZZO; disegna(); });
      $('postaVecchie').addEventListener('click', async () => {
        const r = await fai('vecchie', {}, '');
        if (r && r.ok) { $('postaHint').textContent = r.finite ? 'Le ha già lette tutte' : 'Comincio adesso'; flashSaved('postaHint'); carica(); }
      });
      $('postaSvuota').addEventListener('click', svuota);
    },
  };
})();
